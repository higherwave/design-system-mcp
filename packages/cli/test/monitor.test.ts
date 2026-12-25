// design-rules monitor (monitor.ts): signed-in pages read from a team's own CI. What matters: only plain facts and a chosen name are sent (never an address, page words or a
// credential), a page the runner was sent away from is not reported as if it were the page, and the login script's own words never reach the output.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runAsync } from '../src/cli.ts'
import type { Fetch } from '../src/harmonic.ts'
import type { Browser, BrowserPage, Launch } from '../src/monitor.ts'

const PASSWORD = 'hunter2-test-password'
const ENV = { HARMONIC_URL: 'https://harmonic.example', DESIGN_RULES_TOKEN: 'hrm_test', TEST_ACCOUNT_PASSWORD: PASSWORD, TEST_ACCOUNT_EMAIL: 'reader@acme.test' }
const FACTS = {
  page: { lang: true, title: true, main: true, h1: 1 }, texts: [{ sel: 'p', fg: '#0f172a', bg: '#ffffff', size: 16, bold: false, family: 'inter' }], colors: [{ value: '#0f172a', uses: 1 }],
  fonts: [{ family: 'inter', uses: 1 }], inlineStyles: 0, images: { total: 0, missingAlt: [] }, controls: [], headings: [1], fakeControls: [], truncated: false, fields: [], focus: [],
}

/** A browser that is not one: remembers what it was told, answers the page reader with FACTS, and sends some addresses to a sign-in page. */
function fakeBrowser(opts: { awayFrom?: string[] } = {}) {
  const log: string[] = []
  let at = ''
  const page: BrowserPage = {
    async setViewport(v) { log.push(`viewport ${v.width}`) },
    async goto(url) { log.push(`goto ${url}`); at = opts.awayFrom?.includes(url) ? 'https://login.acme.test/sign-in?next=x' : url },
    url: () => at,
    async evaluate() { return FACTS },
  }
  const asked: string[] = []
  let made = 0
  const browser: Browser = {
    // The first page is the signed-in one; a second one (the dark theme) asks for the dark colour scheme before it opens anything.
    newPage: async () => (made++ === 0 ? page : { ...page, async emulateMediaFeatures(f) { asked.push(...f.map((x) => `${x.name}=${x.value}`)) }, async evaluateOnNewDocument() { asked.push('dark class') }, async goto(url) { log.push(`dark goto ${url}`); at = url } }),
    close: async () => { log.push('closed') },
  }
  const launch: Launch = async () => browser
  return { launch, log, page, asked }
}
function repo(config: unknown, login?: string) {
  const dir = mkdtempSync(join(tmpdir(), 'design-rules-monitor-'))
  writeFileSync(join(dir, 'design-rules.monitor.json'), JSON.stringify(config))
  if (login !== undefined) { mkdirSync(join(dir, 'scripts')); writeFileSync(join(dir, 'scripts', 'login.mjs'), login) }
  return dir
}
function harmonic(status = 201) {
  const calls: { url: string; body: string; auth?: string }[] = []
  const fetchFn: Fetch = async (url, init) => {
    calls.push({ url, body: String(init?.body), auth: init?.headers?.authorization })
    const sent = JSON.parse(String(init?.body))
    return { ok: status < 300, status, text: async () => JSON.stringify(status < 300 ? { pages: sent.pages.map((p: any) => ({ name: p.name, width: p.width, score: 90, errors: 0, warnings: 2 })) } : { error: { message: 'No.' } }) }
  }
  return { calls, fetchFn }
}
const PAGES = [{ name: 'Orders, signed in', url: 'https://app.acme.test/orders?account=4417', width: 1280 }, { name: 'Settings', url: 'https://app.acme.test/settings' }]
const LOGIN = `export default async ({ page, env }) => { await page.goto('https://app.acme.test/login'); globalThis.__typed = [env.TEST_ACCOUNT_EMAIL, env.TEST_ACCOUNT_PASSWORD] }\n`

test('reads each page after the login script, sends facts and names only, and prints scores', async () => {
  const dir = repo({ login: 'scripts/login.mjs', pages: PAGES }, LOGIN)
  const b = fakeBrowser()
  const h = harmonic()
  const r = await runAsync(['monitor', '--branch', 'main', '--commit', 'a1b2c3d4'], dir, ENV, h.fetchFn, undefined, b.launch)
  assert.equal(r.code, 0)
  assert.deepEqual((globalThis as any).__typed, ['reader@acme.test', PASSWORD], 'the login script was given the account from the environment')
  assert.deepEqual(b.log, ['goto https://app.acme.test/login', 'viewport 1280', 'goto https://app.acme.test/orders?account=4417', 'viewport 1280', 'goto https://app.acme.test/settings', 'closed'])
  assert.equal(h.calls.length, 1)
  assert.equal(h.calls[0].url, 'https://harmonic.example/api/v1/timbre/ci/monitor')
  assert.equal(h.calls[0].auth, 'Bearer hrm_test')
  const sent = JSON.parse(h.calls[0].body)
  assert.deepEqual(sent.pages.map((p: any) => [p.name, p.width]), [['Orders, signed in', 1280], ['Settings', 1280]])
  assert.deepEqual(sent.run, { branch: 'main', commit: 'a1b2c3d4' })
  assert.match(r.out, /Orders, signed in: reported, score 90 \(0 errors, 2 warnings\)/)
})

test('nothing sent or printed carries a credential, a page address or the account', async () => {
  const dir = repo({ login: 'scripts/login.mjs', pages: PAGES }, LOGIN)
  const h = harmonic()
  const r = await runAsync(['monitor'], dir, ENV, h.fetchFn, undefined, fakeBrowser().launch)
  for (const text of [h.calls[0].body, r.out]) {
    assert.ok(!text.includes(PASSWORD), 'the password')
    assert.ok(!text.includes('reader@acme.test'), 'the account')
    assert.ok(!text.includes('app.acme.test'), 'a page address')
    assert.ok(!text.includes('4417'), 'a value from an address')
  }
  assert.ok(!h.calls[0].body.includes('hrm_test'), 'the repo token goes in the header only')
})

test('a login script that fails says what kind of error and never what it said; nothing is sent', async () => {
  const dir = repo({ login: 'scripts/login.mjs', pages: PAGES }, `export default async () => { throw new TypeError('wrong password ${PASSWORD} for reader@acme.test') }\n`)
  const h = harmonic()
  const r = await runAsync(['monitor'], dir, ENV, h.fetchFn, undefined, fakeBrowser().launch)
  assert.equal(r.code, 2)
  assert.match(r.out, /login script failed \(TypeError\)/)
  assert.ok(!r.out.includes(PASSWORD) && !r.out.includes('reader@acme.test'))
  assert.equal(h.calls.length, 0)
})

test('a page that sent the runner to a sign-in page is not reported (it goes stale, never looks clean), and the exit code says so', async () => {
  const dir = repo({ pages: PAGES })
  const h = harmonic()
  const r = await runAsync(['monitor'], dir, ENV, h.fetchFn, undefined, fakeBrowser({ awayFrom: ['https://app.acme.test/orders?account=4417'] }).launch)
  assert.equal(r.code, 1)
  assert.match(r.out, /Orders, signed in: not reported, the runner was sent to a sign-in page/)
  assert.deepEqual(JSON.parse(h.calls[0].body).pages.map((p: any) => p.name), ['Settings'])
  assert.ok(!r.out.includes('login.acme.test') && !r.out.includes('app.acme.test'))
  const none = harmonic()
  const all = await runAsync(['monitor'], dir, ENV, none.fetchFn, undefined, fakeBrowser({ awayFrom: PAGES.map((p) => p.url) }).launch)
  assert.equal(all.code, 1)
  assert.equal(none.calls.length, 0, 'nothing to report, nothing sent')
})

test('--dry-run reads the pages and sends nothing, and needs no token', async () => {
  const dir = repo({ pages: PAGES })
  const h = harmonic()
  const r = await runAsync(['monitor', '--dry-run'], dir, {}, h.fetchFn, undefined, fakeBrowser().launch)
  assert.equal(r.code, 0)
  assert.equal(h.calls.length, 0)
  assert.match(r.out, /Settings: read .* not sent \(--dry-run\)/)
})

test('the monitor file and the settings are checked before a browser is opened', async () => {
  let opened = 0
  const launch: Launch = async () => { opened++; throw new Error('should not open') }
  const h = harmonic()
  const run = (config: unknown, env = ENV) => runAsync(['monitor'], repo(config), env, h.fetchFn, undefined, launch)
  assert.match((await run({ pages: [] })).out, /needs a "pages" list/)
  assert.match((await run({ pages: [{ name: 'https://app.acme.test/x', url: 'https://app.acme.test/x' }] })).out, /name the page, do not use its address/)
  assert.match((await run({ pages: [{ name: 'A', url: 'http://app.acme.test/x' }] })).out, /must start with https/)
  assert.match((await run({ pages: [{ name: 'A', url: 'https://app.acme.test/x', width: 800 }] })).out, /1280 or 1024/)
  assert.match((await run({ pages: [{ name: 'A', url: 'https://a.test/x' }, { name: 'A', url: 'https://a.test/y' }] })).out, /listed twice/)
  assert.match((await run({ pages: PAGES }, { HARMONIC_URL: 'https://harmonic.example' })).out, /no repo token/)
  assert.match((await run({ pages: PAGES }, { DESIGN_RULES_TOKEN: 'hrm_x' })).out, /no Harmonic address/)
  assert.equal(opened, 0)
  const missing = await runAsync(['monitor'], mkdtempSync(join(tmpdir(), 'design-rules-monitor-')), ENV, h.fetchFn, undefined, launch)
  assert.equal(missing.code, 2)
  assert.match(missing.out, /no monitor file/)
})

test('Harmonic refusing the report is an error with its own words, not a pass', async () => {
  const dir = repo({ pages: PAGES })
  const r = await runAsync(['monitor'], dir, ENV, harmonic(401).fetchFn, undefined, fakeBrowser().launch)
  assert.equal(r.code, 2)
  assert.match(r.out, /did not take the report: No\. \(401\)/)
})

test('"dark": true also reads the page in the dark theme, from a second page that shares the sign-in, and reports it as a dark page', async () => {
  const dir = repo({ login: 'scripts/login.mjs', pages: [{ name: 'Orders', url: 'https://app.acme.test/orders', dark: true }, { name: 'Settings', url: 'https://app.acme.test/settings' }] }, LOGIN)
  const b = fakeBrowser()
  const h = harmonic()
  const r = await runAsync(['monitor'], dir, ENV, h.fetchFn, undefined, b.launch)
  assert.equal(r.code, 0)
  assert.deepEqual(b.asked, ['prefers-color-scheme=dark', 'dark class'])
  assert.ok(b.log.includes('dark goto https://app.acme.test/orders'))
  assert.ok(!b.log.includes('dark goto https://app.acme.test/settings'), 'only the page that asks for it')
  const sent = JSON.parse(h.calls[0].body).pages
  assert.deepEqual(sent.map((p: any) => [p.name, p.scheme ?? 'light']), [['Orders', 'light'], ['Orders', 'dark'], ['Settings', 'light']])
  assert.ok(!h.calls[0].body.includes('app.acme.test'), 'still no address')
  const bad = repo({ pages: [{ name: 'Orders', url: 'https://app.acme.test/orders', dark: 'yes' }] })
  assert.match((await runAsync(['monitor', '--dry-run'], bad, ENV, h.fetchFn, undefined, b.launch)).out, /"dark" is true or false/)
})
