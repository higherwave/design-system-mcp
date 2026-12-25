// The design rules on the command line. Every command reads a rule pack (verified: a changed or incomplete pack is refused) and applies
// @higherwave/design-rules, so the terminal, CI and the MCP servers give the same answers.
//
//   design-rules check [paths...]      page source (.tsx .jsx .scss .css .html) under the paths, default "src"
//   design-rules tokens [theme.scss]   the pack's token registry against the stylesheet that defines the tokens
//   design-rules contrast [theme.scss] the pack's colour pairs against that stylesheet
//   design-rules pack                  verify the pack and say what it is
//   design-rules init [paths...]       set a repo up for the checks: config, .mcp.json, a CLAUDE.md block, a CI workflow (see init.ts)
//   design-rules pull                  download this workspace's rule pack from Harmonic, verify it and write it, to commit (see harmonic.ts)
//   design-rules report [paths...]     check, print, and send the results (results only) to Harmonic when DESIGN_RULES_TOKEN is set
//   design-rules publish <folder>      publish a built page to Harmonic's Current work as a design or a new version of one (see harmonic.ts)
//   design-rules import                read a design system on this machine into a Harmonic import file (no pack needed): token files
//                                      (--tokens, repeatable), an installed package (--package) and/or a folder of components (--folder with
//                                      --import-base); --map core=--source-token and --set core=value fix what the names cannot say. The
//                                      file (--out, default harmonic-import.json) holds results only: token values, component names and
//                                      import paths, problems. Exit 1 when it still has problems, so a person fixes them before uploading.
//
// Options: --pack <dir> (the pack folder), --config <file> (default design-rules.config.json), --json (results only: rule, file, line
// numbers and counts; never a line of the code, so the output can leave the machine). Exit code 0 = pass (warned rules included), 1 = an enforced rule failed,
// 2 = the command could not run (bad arguments, no pack, a pack that fails verification).
//
// Settings come from the app's design-rules.config.json (pack, include, exclude, extensions, theme, restricted): see
// @higherwave/design-rules/config.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join, relative, resolve, sep } from 'node:path';
import { buildImportFile, checkChartColours, checkContrast, checkTokens, importProblems, importTokens, validatePage } from '@higherwave/design-rules';
import { readFolderInventory, readPackageInventory } from '@higherwave/design-rules/inventory';
import { optionsFromPack, PackError, readPack, readPackFiles, slotReport } from '@higherwave/design-rules/pack';
import { ConfigError, loadAppConfig } from '@higherwave/design-rules/config';
import { init, InitError } from './init.js';
import { compare, CompareError } from './compare.js';
import { handoff, HarmonicError, publish, pull, realExec, send } from './harmonic.js';
import { monitor } from './monitor.js';
export const DEFAULT_EXTENSIONS = ['.tsx', '.jsx', '.scss', '.css', '.html'];
class UsageError extends Error {
}
const USAGE = `Usage: design-rules <check|report|monitor|tokens|contrast|pack|import|init|pull|publish|handoff|compare> [args] [--pack <dir>] [--config <file>] [--json]
  check [paths...]       page source under the paths (default: config "include", else src)
  tokens [theme.scss]    the token registry against the stylesheet (default: config "theme")
  contrast [theme.scss]  the colour pairs against the stylesheet (default: config "theme")
  pack                   verify the pack and print what it is
  import                 read a design system into a Harmonic import file (results only, no code):
                           --tokens <file> (repeatable)  --package <name or dir>  --folder <dir> --import-base <path>
                           --map <core>=<--token>  --set <core>=<value>  --out <file> (default harmonic-import.json)
  init [paths...]        set this repo up for the checks (safe to run again): config, .mcp.json, a CLAUDE.md block, a CI workflow;
                           --pack <dir> (default design-rules/pack, the committed release)  --theme <file>  --node <version>
  monitor                open the signed-in pages in design-rules.monitor.json with your own login script and a read-only test account, read them, and send
                           what was read (no words, no addresses) to Harmonic; --dry-run sends nothing; --monitor <file> names another file
  pull                   download this workspace's rule pack from Harmonic into the pack folder, to commit
                           needs DESIGN_RULES_TOKEN (a repo token) and HARMONIC_URL (or --url)
  report [paths...]      check, then send the results (no code) to Harmonic when DESIGN_RULES_TOKEN is set;
                           exits as check does  --url <address>  --branch <name>  --commit <sha>  --pr <number>
  publish <folder>       publish a built page (index.html at its top) to Current work in Harmonic, then check it there;
                           --name "<design>", --design <id>, or neither for this folder's last design;
                           --add-version <n> (the person's yes to adding to an existing design)  --source <folder> (keep the page's source for the handoff)
                           --note "<what changed>"  --harmonic-version <n>  --no-check  --url <address>
                           needs HARMONIC_PUBLISH_TOKEN (your own, made in Harmonic) and HARMONIC_URL
  compare <picture.png> <render.png>
                         how close a screenshot of your page is to the picture it should match, overall and by region (no dependencies,
                         nothing leaves your machine); exits 1 below --threshold (default 90)
  handoff <version id>   in the repo that will build it: pull a final version (React source and built page) from Current work onto a new
                           branch, push it and open a pull request, with your own git and GitHub (gh) login;
                           --branch <name>  --dir <folder>  --base <branch>  --draft  --no-pr  --url <address>
                           needs HARMONIC_PUBLISH_TOKEN and HARMONIC_URL`;
const REPEATABLE = ['--tokens', '--map', '--set'];
const VALUED = ['--pack', '--config', '--package', '--folder', '--import-base', '--out', '--theme', '--node', '--url', '--branch', '--commit', '--pr', '--monitor', '--name', '--design', '--note', '--harmonic-version', '--add-version', '--source', '--dir', '--base', '--threshold'];
function parseArgs(argv) {
    const flags = {};
    const lists = {};
    const rest = [];
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--json' || a === '--help' || a === '-h' || a === '--no-check' || a === '--no-pr' || a === '--draft' || a === '--dry-run')
            flags[a.replace(/^-+/, '')] = true;
        else if (VALUED.includes(a) || REPEATABLE.includes(a)) {
            if (!argv[i + 1] || argv[i + 1].startsWith('--'))
                throw new UsageError(`${a} needs a value`);
            if (REPEATABLE.includes(a))
                (lists[a.slice(2)] ??= []).push(argv[++i]);
            else
                flags[a.slice(2)] = argv[++i];
        }
        else if (a.startsWith('--'))
            throw new UsageError(`unknown option ${a}`);
        else
            rest.push(a);
    }
    return { flags, lists, command: rest[0], args: rest.slice(1) };
}
/** core=value pairs from --map or --set. */
function pairs(list, flag) {
    const out = {};
    for (const p of list ?? []) {
        const at = p.indexOf('=');
        if (at < 1 || at === p.length - 1)
            throw new UsageError(`--${flag} takes <core token>=<value>, not "${p}"`);
        out[p.slice(0, at)] = p.slice(at + 1);
    }
    return out;
}
/** design-rules import: reads token files and components on this machine and writes the results file. Nothing is run; nothing leaves. */
function importCommand(flags, lists, cwd, json) {
    const tokenFiles = (lists.tokens ?? []).map((f) => resolve(cwd, f));
    if (!tokenFiles.length && !flags.package && !flags.folder)
        throw new UsageError('import needs something to read: --tokens <file>, --package <name or dir> or --folder <dir>');
    if (flags.folder && !flags['import-base'])
        throw new UsageError('--folder needs --import-base, the path pages import its components from (for example @/components/ui)');
    for (const f of tokenFiles)
        if (!existsSync(f) || statSync(f).isDirectory())
            throw new UsageError(`${f} is not a file`);
    const tokens = tokenFiles.length
        ? { files: tokenFiles.map((f) => basename(f)), result: importTokens(tokenFiles.map((f) => ({ name: basename(f), text: readFileSync(f, 'utf8') })), { map: pairs(lists.map, 'map'), set: pairs(lists.set, 'set') }) }
        : undefined;
    const inventories = [];
    if (typeof flags.package === 'string') {
        const dir = existsSync(resolve(cwd, flags.package, 'package.json')) ? resolve(cwd, flags.package) : resolve(cwd, 'node_modules', flags.package);
        if (!existsSync(join(dir, 'package.json')))
            throw new UsageError(`cannot find the package ${flags.package}: install it, or give its folder`);
        inventories.push(readPackageInventory(dir));
    }
    if (typeof flags.folder === 'string') {
        const dir = resolve(cwd, flags.folder);
        if (!existsSync(dir) || !statSync(dir).isDirectory())
            throw new UsageError(`${dir} is not a folder`);
        inventories.push(readFolderInventory(dir, flags['import-base']));
    }
    const file = buildImportFile({ tokens, inventories });
    const problems = importProblems(file);
    const out = resolve(cwd, typeof flags.out === 'string' ? flags.out : 'harmonic-import.json');
    writeFileSync(out, `${JSON.stringify(file, null, 2)}\n`);
    const code = problems.length ? 1 : 0;
    const rel = toPosix(relative(cwd, out));
    const where = rel && !rel.startsWith('..') ? rel : out;
    const found = file.tokens ? Object.values(file.tokens.core) : [];
    // The chart colours as Harmonic will judge them: errors stop a release there, warnings are only said. The file itself is unchanged.
    const charts = file.tokens ? checkChartColours(Object.fromEntries(Object.entries(file.tokens.core).map(([id, v]) => [id, v.value]))) : [];
    const chartErrors = charts.filter((c) => c.level === 'error' && !c.pass);
    const chartWarnings = charts.filter((c) => c.level === 'warning' && !c.pass);
    const summary = {
        file: where,
        tokens: file.tokens ? { read: file.tokens.read, found: found.filter((v) => v.how !== 'default').length, defaults: found.filter((v) => v.how === 'default').length } : null,
        components: file.components.map((c) => ({ from: c.from, count: c.items.filter((i) => i.kind === 'component').length })),
        system: file.system,
        chartColours: file.tokens ? { errors: chartErrors.map((c) => c.id), warnings: chartWarnings.map((c) => c.id) } : null,
        problems,
    };
    if (json)
        return { code, out: JSON.stringify(summary, null, 2) };
    const lines = [`Wrote ${where}`];
    if (summary.tokens)
        lines.push(`Tokens: ${summary.tokens.read} read; ${summary.tokens.found} core tokens found, ${summary.tokens.defaults} left at the core default`);
    for (const c of summary.components)
        lines.push(`Components: ${c.count} from ${c.from}`);
    if (file.tokens) {
        lines.push(chartErrors.length ? `Chart colours: ${chartErrors.length} to fix before Harmonic will release them:\n${chartErrors.map((c) => `  ${c.label}: ${c.detail}`).join('\n')}` : `Chart colours: every check that blocks a release passes${chartWarnings.length ? ` (${chartWarnings.length} to note: ${chartWarnings.map((c) => c.label.toLowerCase()).join(', ')})` : ''}`);
    }
    if (file.system)
        lines.push(`Recognised as ${file.system === 'carbon' ? 'Harmonic' : 'the shadcn/ui starter'}: Harmonic offers its slot mappings`);
    lines.push(problems.length ? `Fix before uploading:\n${problems.map((p) => `  ${p}`).join('\n')}` : 'No problems: upload it in Harmonic, Import.');
    return { code, out: lines.join('\n') };
}
/** The violation's count: rules that say "Found N" mean N matches; otherwise one per line it names, at least one. */
export function countOf(v) {
    const n = v.message.match(/^Found (\d+)/)?.[1];
    return n ? Number(n) : Math.max(1, v.lines?.length ?? 0);
}
const toPosix = (p) => p.split(sep).join('/');
function walk(path) {
    if (!existsSync(path))
        throw new UsageError(`${path} does not exist`);
    if (!statSync(path).isDirectory())
        return [path];
    return readdirSync(path).sort().flatMap((name) => (name === 'node_modules' || name.startsWith('.') ? [] : walk(join(path, name))));
}
/** Runs one command. Never exits the process and never prints: the caller does both, so it can be tested and embedded. */
export function run(argv, cwd = process.cwd()) {
    let json = false;
    try {
        const { flags, lists, command, args } = parseArgs(argv);
        json = flags.json === true;
        if (flags.help || !command)
            return { code: flags.help ? 0 : 2, out: USAGE };
        // Init writes the repo's setup from its committed pack; it reads the pack itself (see init.ts).
        if (command === 'init') {
            const changes = init(cwd, { pack: flags.pack, include: args, theme: flags.theme, node: flags.node });
            if (json)
                return { code: 0, out: JSON.stringify({ changes }, null, 2) };
            return { code: 0, out: `${changes.map((c) => `  ${c.action.padEnd(9)} ${c.file}${c.note ? ` (${c.note})` : ''}`).join('\n')}\n\nThis repo is set up for the design rules. Commit these files; restart Claude Code to load the MCP server.` };
        }
        // Compare reads two PNGs and nothing else (slice 11).
        if (command === 'compare')
            return compare(cwd, args, flags);
        // Import reads a team's own system, so it needs no pack.
        if (command === 'import') {
            if (args.length)
                throw new UsageError(`import takes options only, not "${args[0]}"`);
            return importCommand(flags, lists, cwd, json);
        }
        const { config, root, packDir } = loadAppConfig(cwd, { config: flags.config, pack: flags.pack });
        if (!packDir)
            throw new UsageError('no rule pack: pass --pack <dir> or set "pack" in design-rules.config.json');
        const pack = readPack(packDir);
        const about = { name: pack.manifest.name, version: pack.manifest.version, id: pack.manifest.id };
        const header = `Rules: ${about.name} ${about.version} (pack ${about.id.slice(0, 12)})\n`;
        if (command === 'pack') {
            const m = pack.manifest;
            const slots = slotReport(readPackFiles(packDir));
            const code = slots.problems.length ? 1 : 0;
            if (json)
                return { code, out: JSON.stringify({ pack: about, source: m.source ?? null, files: Object.keys(m.files).length, patterns: pack.patterns.length, slots: { mapped: slots.mapped, unmapped: slots.unmapped, withGaps: slots.withGaps, problems: slots.problems } }, null, 2) };
            const src = m.source?.repo ? `\nFrom ${m.source.repo}${m.source.commit ? ` @ ${m.source.commit.slice(0, 7)}` : ''}` : '';
            const mapped = `\nSlots: ${slots.mapped.length} mapped (${slots.withGaps.length} with gaps), ${slots.unmapped.length} not mapped`;
            const bad = slots.problems.length ? `\nSlot data problems:\n${slots.problems.map((p) => `  ${p}`).join('\n')}` : '';
            return { code, out: `${header}${Object.keys(m.files).length} files, ${pack.patterns.length} patterns, verified${src}${mapped}${bad}` };
        }
        if (command === 'check')
            return check(pack, config, root, cwd, args, json, about, header);
        if (command === 'tokens' || command === 'contrast') {
            if (args.length > 1)
                throw new UsageError(`${command} takes one stylesheet`);
            const theme = args[0] ? resolve(cwd, args[0]) : config.theme ? resolve(root, config.theme) : undefined;
            if (!theme)
                throw new UsageError(`${command} needs a stylesheet: design-rules ${command} <theme.scss>, or set "theme" in design-rules.config.json`);
            if (!existsSync(theme))
                throw new UsageError(`${theme} does not exist`);
            const scss = readFileSync(theme, 'utf8');
            const file = toPosix(relative(cwd, theme));
            if (command === 'tokens') {
                const r = checkTokens(scss, pack.tokens, pack.profile);
                // Problems name tokens and their colour values (design-system data the registry holds too), never other lines of the stylesheet.
                if (json)
                    return { code: r.ok ? 0 : 1, out: JSON.stringify({ pack: about, file, ok: r.ok, named: r.named, mapped: r.mapped, problems: r.problems }, null, 2) };
                const out = r.ok ? `${header}${file}: all ${r.named} named tokens defined, ${r.mapped} prototype mappings agree` : `${header}${file}:\n${r.problems.map((p) => `  ${p}`).join('\n')}`;
                return { code: r.ok ? 0 : 1, out };
            }
            const r = checkContrast(scss, pack.tokens, pack.profile);
            if (json)
                return { code: r.ok ? 0 : 1, out: JSON.stringify({ pack: about, file, ok: r.ok, passing: r.passing, total: r.total, known: r.known.length, problems: r.problems }, null, 2) };
            const known = r.known.length ? `\nKnown and accepted (${r.known.length}):\n${r.known.map((k) => `  ${k}`).join('\n')}` : '';
            const out = r.ok ? `${header}${file}: ${r.passing} of ${r.total} pairs pass${known}` : `${header}${file}:\n${r.problems.map((p) => `  ${p}`).join('\n')}${known}`;
            return { code: r.ok ? 0 : 1, out };
        }
        throw new UsageError(`unknown command "${command}"`);
    }
    catch (e) {
        if (e instanceof PackError || e instanceof UsageError || e instanceof ConfigError || e instanceof InitError || e instanceof CompareError) {
            const problems = e instanceof PackError ? e.problems : [e.message];
            if (json)
                return { code: 2, out: JSON.stringify({ error: problems }, null, 2) };
            return { code: 2, out: e instanceof UsageError ? `design-rules: ${e.message}\n\n${USAGE}` : `design-rules: ${e.message}` };
        }
        throw e;
    }
}
function check(pack, config, root, cwd, args, json, about, header) {
    const targets = args.length ? args.map((a) => resolve(cwd, a)) : (config.include ?? ['src']).map((p) => resolve(root, p));
    const extensions = new Set((config.extensions ?? DEFAULT_EXTENSIONS).map((e) => e.toLowerCase()));
    const exclude = new Set((config.exclude ?? []).map((p) => resolve(root, p)));
    const files = [...new Set(targets.flatMap(walk))]
        .filter((p) => extensions.has(extname(p).toLowerCase()) && !exclude.has(p))
        .map((p) => ({ abs: p, file: toPosix(relative(cwd, p)) }))
        .sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
    if (!files.length)
        throw new UsageError(`no files to check under ${targets.map((t) => toPosix(relative(cwd, t)) || '.').join(', ')}`);
    const options = optionsFromPack(pack, { restricted: config.restricted ?? [] });
    const lines = [];
    const findings = [];
    let failed = 0;
    let warned = 0;
    for (const { abs, file } of files) {
        const r = validatePage(readFileSync(abs, 'utf8'), options);
        // A file FAILs on an enforced rule; a file with only warned rules is a WARN and still passes (rule modes, Harmonic step 3).
        if (!r.violations.length) {
            lines.push(`  pass  ${file}`);
            continue;
        }
        if (r.pass)
            warned++;
        else
            failed++;
        lines.push(`  ${r.pass ? 'WARN' : 'FAIL'}  ${file}`);
        for (const v of r.violations) {
            const mode = v.mode ?? 'enforce';
            findings.push({ rule: v.rule, mode, file, lines: v.lines ?? [], count: countOf(v) });
            lines.push(`          ${mode === 'warn' ? '(warn) ' : ''}${v.rule} (lines ${v.lines?.join(', ')}): ${v.message}`);
        }
    }
    const code = failed ? 1 : 0;
    if (json) {
        const byRule = {};
        for (const f of findings)
            byRule[f.rule] = (byRule[f.rule] ?? 0) + f.count;
        const modes = Object.fromEntries([...new Set(findings.map((f) => f.rule))].sort().map((rule) => [rule, findings.find((f) => f.rule === rule).mode]));
        return { code, out: JSON.stringify({ pack: about, files: files.length, passed: files.length - failed, failed, warned, byRule, modes, findings }, null, 2) };
    }
    const note = warned ? ` (${warned} with warnings only)` : '';
    return { code, out: `${header}\n${lines.join('\n')}\n\n${files.length - failed} of ${files.length} files pass${note}` };
}
/**
 * Runs one command, including the two that talk to Harmonic (pull, report). Like run(), it never exits or prints. env and fetch are passed in so the
 * commands can be tested without a network.
 */
export async function runAsync(argv, cwd = process.cwd(), env = process.env, fetchFn = globalThis.fetch, exec = realExec, launch) {
    let parsed;
    try {
        parsed = parseArgs(argv);
    }
    catch {
        return run(argv, cwd);
    }
    const { flags, command } = parsed;
    if (flags.help)
        return run(argv, cwd);
    if (command === 'pull') {
        try {
            return await pull(cwd, flags, env, fetchFn);
        }
        catch (e) {
            if (e instanceof HarmonicError || e instanceof ConfigError || e instanceof PackError)
                return { code: 2, out: `design-rules: ${e instanceof PackError ? e.problems.join('; ') : e.message}` };
            return { code: 2, out: `design-rules: could not reach Harmonic: ${e.message}` };
        }
    }
    if (command === 'publish') {
        try {
            return await publish(cwd, parsed.args[0], flags, env, fetchFn);
        }
        catch (e) {
            if (e instanceof HarmonicError)
                return { code: 2, out: `design-rules: ${e.message}` };
            return { code: 2, out: `design-rules: could not reach Harmonic: ${e.message}` };
        }
    }
    if (command === 'handoff') {
        try {
            return await handoff(cwd, parsed.args[0], flags, env, fetchFn, exec);
        }
        catch (e) {
            if (e instanceof HarmonicError)
                return { code: 2, out: `design-rules: ${e.message}` };
            return { code: 2, out: `design-rules: could not reach Harmonic: ${e.message}` };
        }
    }
    if (command === 'monitor') {
        try {
            return await monitor(cwd, flags, env, fetchFn, launch);
        }
        catch (e) {
            if (e instanceof HarmonicError)
                return { code: 2, out: `design-rules: ${e.message}` };
            return { code: 2, out: `design-rules: could not reach Harmonic: ${e.message}` };
        }
    }
    if (command === 'report') {
        const at = argv.indexOf('report');
        const asCheck = [...argv.slice(0, at), 'check', ...argv.slice(at + 1)].filter((a) => a !== '--json');
        const json = run([...asCheck, '--json'], cwd);
        if (json.code === 2)
            return flags.json ? json : run(asCheck, cwd);
        const line = await send(JSON.parse(json.out), flags, env, fetchFn);
        if (flags.json)
            return { code: json.code, out: json.out };
        return { code: json.code, out: `${run(asCheck, cwd).out}\n\n${line}` };
    }
    return run(argv, cwd);
}
