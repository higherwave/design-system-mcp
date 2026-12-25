var __rewriteRelativeImportExtension = (this && this.__rewriteRelativeImportExtension) || function (path, preserveJsx) {
    if (typeof path === "string" && /^\.\.?\//.test(path)) {
        return path.replace(/\.(tsx)$|((?:\.d)?)((?:\.[^./]+?)?)\.([cm]?)ts$/i, function (m, tsx, d, ext, cm) {
            return tsx ? preserveJsx ? ".jsx" : ".js" : d && (!ext || !cm) ? m : (d + ext + "." + cm.toLowerCase() + "js");
        });
    }
    return path;
};
// design-rules monitor: the pages behind a sign-in, checked from the team's own CI (drift monitoring, slice 5).
//
// Harmonic's own browser cannot sign in to a team's product, and should not. So the team's runner opens each page here, signed in as a READ-ONLY TEST ACCOUNT, reads it with the same page
// reader Harmonic uses, and sends only what that reader returns: colours, sizes, whether things have names. Never the words on the page, its address, or anything about the account.
// Harmonic works the findings out itself, with the workspace's rules, and shows the page on Monitoring marked as run by CI.
//
// design-rules.monitor.json (committed; holds no secret):
//   { "login": "scripts/harmonic-login.mjs",                      optional: a module whose default export is async ({ page, env }) => { ... } that signs in
//     "pages": [ { "name": "Orders, signed in", "url": "https://app.example.com/orders", "width": 1280, "dark": true } ] }
// "dark": true also opens the page in the dark theme (the browser asks for the dark colour scheme and the page gets a dark class) and reports it as a second page, held to the dark theme.
// The login script takes the test account's credentials from env (the team's own secret store); this command never reads, prints or sends them. The page address is used to open the
// page and goes no further: Harmonic is given the name. Settings as for report: HARMONIC_URL (or --url) and DESIGN_RULES_TOKEN. --dry-run reads the pages and sends nothing.
// A page that cannot be opened, or that sent the runner back to a sign-in page, is not reported (so it goes stale in Harmonic rather than looking clean) and the exit code is 1.
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { collect } from '@higherwave/design-rules';
import { address, HarmonicError, refusal, runInfo } from './harmonic.js';
// A plain string, not a function: a build tool may rewrite a function so that it fails inside the page.
const DARK_CLASS = `(() => { const add = () => document.documentElement && document.documentElement.classList.add('dark'); add(); document.addEventListener('DOMContentLoaded', add) })()`;
const PAGES_MAX = 25;
const OPEN_MS = 30_000;
const SIGN_IN = /(^|[\/?#=&_.-])(log-?in|sign-?in|sso|auth|authorize|oauth)([\/?#=&_.-]|$)/i;
function readConfig(cwd, flags) {
    const file = resolve(cwd, typeof flags.monitor === 'string' ? flags.monitor : 'design-rules.monitor.json');
    if (!existsSync(file))
        throw new HarmonicError(`no monitor file: ${typeof flags.monitor === 'string' ? flags.monitor : 'design-rules.monitor.json'} (see the README: it lists the pages and, optionally, a login script)`);
    let raw;
    try {
        raw = JSON.parse(readFileSync(file, 'utf8'));
    }
    catch {
        throw new HarmonicError('the monitor file is not valid JSON');
    }
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.pages) || raw.pages.length === 0)
        throw new HarmonicError('the monitor file needs a "pages" list with at least one page');
    if (raw.pages.length > PAGES_MAX)
        throw new HarmonicError(`watch up to ${PAGES_MAX} signed-in pages from one runner`);
    const names = new Set();
    const pages = raw.pages.map((p, i) => {
        const at = `pages[${i}]`;
        if (typeof p?.name !== 'string' || !p.name.trim() || p.name.length > 160)
            throw new HarmonicError(`${at}: give a "name" (up to 160 characters)`);
        if (p.name.includes('://'))
            throw new HarmonicError(`${at}: the name is shown in Harmonic; name the page, do not use its address`);
        if (typeof p.url !== 'string' || !/^https:\/\//.test(p.url) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(p.url))
            throw new HarmonicError(`${at}: "url" must start with https:// (or be a localhost address)`);
        const width = p.width ?? 1280;
        if (width !== 1280 && width !== 1024)
            throw new HarmonicError(`${at}: "width" is 1280 or 1024`);
        const key = `${p.name.trim()}@${width}`;
        if (names.has(key))
            throw new HarmonicError(`${at}: "${p.name}" is listed twice at ${width}`);
        names.add(key);
        if (p.dark !== undefined && typeof p.dark !== 'boolean')
            throw new HarmonicError(`${at}: "dark" is true or false`);
        return { name: p.name.trim(), url: p.url, width, ...(p.dark ? { dark: true } : {}) };
    });
    if (raw.login !== undefined && typeof raw.login !== 'string')
        throw new HarmonicError('"login" is the path of a script');
    return { login: raw.login, pages, ...(typeof raw.browser === 'string' ? { browser: raw.browser } : {}) };
}
/** The team's own puppeteer (or puppeteer-core), from the repo being checked: this tool brings no browser of its own. */
export const defaultLaunch = (cwd) => async (opts) => {
    const req = createRequire(join(cwd, 'package.json'));
    let lib = null;
    for (const name of ['puppeteer', 'puppeteer-core']) {
        try {
            lib = req(name);
            break;
        }
        catch { /* try the next */ }
    }
    if (!lib)
        throw new HarmonicError('no browser library: add puppeteer (or puppeteer-core with CHROME_PATH) to this repo, for example: npm i -D puppeteer');
    const executablePath = opts.executablePath;
    if (!executablePath && !lib.executablePath?.())
        throw new HarmonicError('no browser: set CHROME_PATH (or "browser" in the monitor file) when you use puppeteer-core');
    return lib.launch({ headless: true, ...(executablePath ? { executablePath } : {}), args: process.env.CI ? ['--no-sandbox'] : [] });
};
export async function monitor(cwd, flags, env, fetchFn, launch = defaultLaunch(cwd)) {
    const dry = flags['dry-run'] === true;
    const token = env.DESIGN_RULES_TOKEN;
    if (!dry && !token)
        throw new HarmonicError('no repo token: set DESIGN_RULES_TOKEN (an owner makes one in Harmonic), or use --dry-run');
    const base = dry && !env.HARMONIC_URL && typeof flags.url !== 'string' ? '' : address(flags, env);
    const config = readConfig(cwd, flags);
    const lines = [];
    const pages = [];
    let notReported = 0;
    const browser = await launch({ executablePath: config.browser ?? env.CHROME_PATH });
    try {
        const page = await browser.newPage();
        // Stated, so the result never depends on the runner machine's own setting.
        await page.emulateMediaFeatures?.([{ name: 'prefers-color-scheme', value: 'light' }]);
        if (config.login) {
            const file = isAbsolute(config.login) ? config.login : resolve(cwd, config.login);
            if (!existsSync(file))
                throw new HarmonicError(`the login script ${config.login} is not there`);
            let run;
            try {
                run = (await import(__rewriteRelativeImportExtension(pathToFileURL(file).href))).default;
            }
            catch (e) {
                throw new HarmonicError(`the login script ${config.login} could not be loaded (${e.name})`);
            }
            if (typeof run !== 'function')
                throw new HarmonicError('the login script must export a function as its default: export default async ({ page, env }) => { ... }');
            try {
                await run({ page, env });
            }
            catch (e) {
                // What the script says may quote the account, so only the kind of error is printed.
                throw new HarmonicError(`the login script failed (${e.name}); run it on its own to see why. Nothing was reported.`);
            }
        }
        // The dark theme is read in a second page of the same browser (so the sign-in carries over): it asks for the dark colour scheme and gets a dark class as soon as the document exists.
        let darkPage = null;
        const dark = async () => {
            if (darkPage)
                return darkPage;
            darkPage = await browser.newPage();
            await darkPage.emulateMediaFeatures?.([{ name: 'prefers-color-scheme', value: 'dark' }]);
            await darkPage.evaluateOnNewDocument?.(DARK_CLASS);
            return darkPage;
        };
        for (const p of config.pages) {
            for (const scheme of p.dark ? ['light', 'dark'] : ['light']) {
                const label = scheme === 'dark' ? `${p.name} (dark theme)` : p.name;
                try {
                    const pg = scheme === 'dark' ? await dark() : page;
                    await pg.setViewport({ width: p.width, height: 900 });
                    await pg.goto(p.url, { waitUntil: 'networkidle2', timeout: OPEN_MS });
                    const landed = pg.url();
                    let sentAway = false;
                    try {
                        const a = new URL(p.url), b = new URL(landed);
                        sentAway = a.origin !== b.origin || (!SIGN_IN.test(a.pathname) && SIGN_IN.test(b.pathname));
                    }
                    catch {
                        sentAway = true;
                    }
                    if (sentAway) {
                        lines.push(`${label}: not reported, the runner was sent to a sign-in page (is the test account signed in?)`);
                        notReported++;
                        continue;
                    }
                    pages.push({ name: p.name, width: p.width, ...(scheme === 'dark' ? { scheme: 'dark' } : {}), snapshot: await collect(pg) });
                }
                catch {
                    lines.push(`${label}: not reported, the page could not be opened`);
                    notReported++;
                }
            }
        }
    }
    finally {
        await browser.close().catch(() => undefined);
    }
    if (dry) {
        lines.unshift(...pages.map((p) => `${p.scheme === 'dark' ? `${p.name} (dark theme)` : p.name}: read (${p.snapshot.texts?.length ?? 0} pieces of text), not sent (--dry-run)`));
        return { code: notReported ? 1 : 0, out: lines.join('\n') };
    }
    if (pages.length) {
        const info = runInfo(flags, env);
        const res = await fetchFn(`${base}/api/v1/timbre/ci/monitor`, {
            method: 'POST',
            headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
            body: JSON.stringify({ run: { branch: info.branch, commit: info.commit }, pages }),
        });
        if (!res.ok)
            throw new HarmonicError(`Harmonic did not take the report: ${await refusal(res)}`);
        const got = JSON.parse(await res.text());
        lines.unshift(...got.pages.map((p) => `${p.scheme === 'dark' ? `${p.name} (dark theme)` : p.name}: reported, score ${p.score} (${p.errors} errors, ${p.warnings} warnings)`));
    }
    return { code: notReported || !pages.length ? 1 : 0, out: lines.join('\n') };
}
