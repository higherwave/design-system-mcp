// design-rules pull and report (harmonic.ts): the pack a repo downloads is verified before anything is written, results are sent only with a token
// and carry no code, a failed send never changes the check's verdict, and the run's place comes from GitHub Actions.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeManifest, readPack, writePack } from '@higherwave/design-rules/pack'
import { runAsync } from '../src/cli.ts'
import { realExec, runInfo, type Exec, type Fetch } from '../src/harmonic.ts'

const PROFILE = { name: 'Acme', library: { package: '@carbon/react' }, tokens: { prefix: '--acme-', typeMixin: 'role', section: 'acme' }, components: { restricted: [] } }
const packFiles = (rules: Record<string, string> = {}) => ({
  'profile.json': JSON.stringify({ ...PROFILE, rules, defaultMode: 'warn' }),
  'components.json': JSON.stringify({ allowed: [{ name: 'Button' }] }),
  'tokens.json': JSON.stringify({ acme: { color: [], pxToSpace: { map: {} }, fromPrototype: { map: [] }, contrast: [] } }),
})
const DIRTY = `export const Bad = () => <div style={{ color: '#ff00aa' }}>Secret pricing</div>\n`

function repo(files: Record<string, string> = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'design-rules-harmonic-'))
  writePack(join(dir, 'pack'), packFiles({ 'no-inline-hex-colors': 'enforce' }), { name: 'Acme', version: 'old' })
  writeFileSync(join(dir, 'design-rules.config.json'), JSON.stringify({ pack: 'pack' }))
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(dir, name, '..'), { recursive: true })
    writeFileSync(join(dir, name), text)
  }
  return dir
}

/** A stand-in for Harmonic: records what it was sent and answers as told. */
function harmonic(answer: (url: string) => { status: number; body: unknown }) {
  const calls: { url: string; init?: Parameters<Fetch>[1] }[] = []
  const fetchFn: Fetch = async (url, init) => {
    // The look-up of a name before publishing answers "no such design" and is not counted: calls are what was sent.
    if (url.includes('/current-work/designs?')) return { ok: true, status: 200, text: async () => JSON.stringify({ designs: [] }) }
    calls.push({ url, init })
    const a = answer(url)
    return { ok: a.status < 300, status: a.status, text: async () => JSON.stringify(a.body) }
  }
  return { calls, fetchFn }
}
const ENV = { HARMONIC_URL: 'https://harmonic.example', DESIGN_RULES_TOKEN: 'hrm_test' }

test('pull writes the downloaded pack, exactly, once it verifies', async () => {
  const dir = repo()
  writeFileSync(join(dir, 'pack', 'mappings-stale.json'), '{}') // a file from before: pull must leave nothing behind that Harmonic did not send
  const files = packFiles({ 'no-inline-hex-colors': 'warn', 'no-raw-px': 'off' })
  const h = harmonic(() => ({ status: 200, body: { manifest: makeManifest(files, { name: 'Acme', version: 'harmonic-v3', source: { repo: null, commit: null } }), files } }))
  const r = await runAsync(['pull'], dir, ENV, h.fetchFn)
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /harmonic-v3/)
  assert.match(r.out, /0 enforced, 1 warned, 1 off/)
  assert.equal(h.calls[0].url, 'https://harmonic.example/api/v1/timbre/ci/pack')
  assert.equal(h.calls[0].init?.headers?.authorization, 'Bearer hrm_test')
  const pack = readPack(join(dir, 'pack'))
  assert.equal(pack.manifest.version, 'harmonic-v3')
  assert.equal(pack.profile.rules?.['no-raw-px'], 'off')
  assert.equal(existsSync(join(dir, 'pack', 'mappings-stale.json')), false)
})

test('pull refuses a pack that does not verify, and writes nothing', async () => {
  const dir = repo()
  const files = packFiles()
  const manifest = makeManifest(files, { name: 'Acme', version: 'harmonic-v3' })
  const h = harmonic(() => ({ status: 200, body: { manifest, files: { ...files, 'components.json': '{"allowed":[]}' } } }))
  const r = await runAsync(['pull'], dir, ENV, h.fetchFn)
  assert.equal(r.code, 2)
  assert.match(r.out, /not sound, nothing was written/)
  assert.equal(readPack(join(dir, 'pack')).manifest.version, 'old')
})

test('pull needs a token and an https address, and says what Harmonic refused', async () => {
  const dir = repo()
  const h = harmonic(() => ({ status: 401, body: { error: { message: 'That repo token is not valid.' } } }))
  assert.match((await runAsync(['pull'], dir, { HARMONIC_URL: ENV.HARMONIC_URL }, h.fetchFn)).out, /DESIGN_RULES_TOKEN/)
  assert.match((await runAsync(['pull'], dir, { ...ENV, HARMONIC_URL: 'http://harmonic.example' }, h.fetchFn)).out, /https/)
  const r = await runAsync(['pull'], dir, ENV, h.fetchFn)
  assert.equal(r.code, 2)
  assert.match(r.out, /That repo token is not valid\. \(401\)/)
})

test('report exits as check does, sends results only with a token, and a failed send changes nothing', async () => {
  const dir = repo({ 'src/Bad.tsx': DIRTY })
  const none = harmonic(() => ({ status: 201, body: {} }))
  const unsent = await runAsync(['report'], dir, {}, none.fetchFn)
  assert.equal(unsent.code, 1, 'the enforced rule fails')
  assert.match(unsent.out, /FAIL {2}src\/Bad\.tsx/)
  assert.match(unsent.out, /Results not sent to Harmonic: no DESIGN_RULES_TOKEN/)
  assert.equal(none.calls.length, 0)

  const h = harmonic(() => ({ status: 201, body: {} }))
  const sent = await runAsync(['report', '--branch', 'feature/cart', '--commit', 'a1b2c3d', '--pr', '42'], dir, ENV, h.fetchFn)
  assert.equal(sent.code, 1)
  assert.match(sent.out, /Results sent to Harmonic\./)
  assert.equal(h.calls[0].url, 'https://harmonic.example/api/v1/timbre/ci/results')
  const body = JSON.parse(h.calls[0].init!.body!)
  assert.deepEqual(body.run, { branch: 'feature/cart', commit: 'a1b2c3d', pullRequest: 42 })
  assert.deepEqual(body.results.findings.map((f: any) => [f.rule, f.mode, f.file]), [['no-inline-hex-colors', 'enforce', 'src/Bad.tsx'], ['no-inline-style', 'warn', 'src/Bad.tsx']])
  assert.ok(!h.calls[0].init!.body!.includes('Secret pricing') && !h.calls[0].init!.body!.includes('ff00aa'), 'no code leaves the machine')

  const down = harmonic(() => ({ status: 500, body: { error: { message: 'Something went wrong.' } } }))
  const failed = await runAsync(['report'], dir, ENV, down.fetchFn)
  assert.equal(failed.code, 1)
  assert.match(failed.out, /Results not sent to Harmonic: Something went wrong\. \(500\)/)
  const thrown = await runAsync(['report'], dir, ENV, async () => { throw new Error('network down') })
  assert.equal(thrown.code, 1)
  assert.match(thrown.out, /network down/)
})

test('the run is placed from GitHub Actions: the pull request, its head commit and branch', () => {
  const dir = mkdtempSync(join(tmpdir(), 'design-rules-event-'))
  writeFileSync(join(dir, 'event.json'), JSON.stringify({ pull_request: { number: 7, head: { sha: 'f'.repeat(40) } } }))
  assert.deepEqual(runInfo({}, { GITHUB_EVENT_PATH: join(dir, 'event.json'), GITHUB_HEAD_REF: 'feature/x', GITHUB_SHA: 'a'.repeat(40) }), { branch: 'feature/x', commit: 'f'.repeat(40), pullRequest: 7 })
  assert.deepEqual(runInfo({}, { GITHUB_REF_NAME: 'main', GITHUB_SHA: 'b'.repeat(40) }), { branch: 'main', commit: 'b'.repeat(40), pullRequest: null })
  assert.deepEqual(runInfo({}, {}), { branch: null, commit: null, pullRequest: null })
  assert.equal(readFileSync(join(dir, 'event.json'), 'utf8').length > 0, true)
})

// ---- design-rules publish (Current work, slice 4) ----

function built(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), 'design-rules-publish-'))
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(dir, 'dist', name, '..'), { recursive: true })
    writeFileSync(join(dir, 'dist', name), text)
  }
  return dir
}
const PUB = { HARMONIC_URL: 'https://harmonic.example', HARMONIC_PUBLISH_TOKEN: 'hcw_test' }
const DESIGN_ID = '3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90'
const published = (flags: unknown = []) => ({ design: { id: DESIGN_ID, name: 'Approval chain', versions: [{ id: 'v-2', number: 2, dataFlags: flags }] }, skipped: [] })

test('publish sends the built folder as the person, checks it, and prints what Harmonic found without failing on it', async () => {
  const dir = built({ 'index.html': '<h1>Hi</h1>', 'assets/app.css': 'h1{}', '.DS_Store': 'x' })
  const h = harmonic((url) =>
    url.endsWith('/check')
      ? { status: 201, body: { score: 80, errors: 1, warnings: 1, findings: [{ rule: 'img-alt', severity: 'error', count: 2, title: 'Images have alt text' }, { rule: 'x', severity: 'warning', count: 1 }] } }
      : { status: 201, body: published([{ kind: 'email', path: 'index.html', count: 1 }]) },
  )
  const r = await runAsync(['publish', 'dist', '--name', 'Approval chain', '--note', 'First pass'], dir, PUB, h.fetchFn)
  assert.equal(r.code, 0, r.out)
  assert.equal(h.calls[0].url, 'https://harmonic.example/api/v1/current-work/designs')
  assert.equal(h.calls[0].init?.headers?.authorization, 'Bearer hcw_test')
  const form = h.calls[0].init?.body as FormData
  assert.deepEqual([...form.keys()].sort(), ['file:assets/app.css', 'file:index.html', 'name', 'note'], 'hidden files are not sent')
  assert.equal(form.get('name'), 'Approval chain')
  assert.equal(h.calls[1].url, 'https://harmonic.example/api/v1/current-work/versions/v-2/check')
  assert.match(r.out, /sample content/)
  assert.match(r.out, /Warning: 1 email address in index\.html/)
  assert.match(r.out, /score 80, 1 error, 1 warning/)
  assert.match(r.out, /error {2}Images have alt text \(2\)/)
  assert.match(r.out, new RegExp(`Open it: https://harmonic\\.example/timbre/work/${DESIGN_ID}`))
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'harmonic-design.json'), 'utf8')), { url: PUB.HARMONIC_URL, design: DESIGN_ID, name: 'Approval chain' })
  assert.match(r.out, /Next version: design-rules publish dist --note/)
})

// A design that is there already, as GET /current-work/designs/:id answers it.
const existing = { id: DESIGN_ID, name: 'Approval chain', status: 'set_aside', owner: { name: 'Sam Lee' }, versions: [{ number: 1, uploadedBy: 'Sam Lee', createdAt: '2026-12-12T10:00:00Z' }] }
const withExisting = () => harmonic((url) => (url.endsWith(DESIGN_ID) ? { status: 200, body: existing } : { status: 201, body: published() }))

test('publish asks before it adds a version, and adds it only with the number that was asked about', async () => {
  const dir = built({ 'index.html': 'x' })
  const h = withExisting()
  const ask = await runAsync(['publish', 'dist', '--design', DESIGN_ID], dir, PUB, h.fetchFn)
  assert.equal(ask.code, 2)
  assert.match(ask.out, /Ask the person: add this as version 2 of "Approval chain" \(owner Sam Lee\)\?/)
  assert.match(ask.out, /1 version, the last uploaded 12 Dec 2026 by Sam Lee\. It is set aside\./)
  assert.match(ask.out, /--add-version 2/)
  const stale = await runAsync(['publish', 'dist', '--design', DESIGN_ID, '--add-version', '7'], dir, PUB, h.fetchFn)
  assert.equal(stale.code, 2)
  assert.equal(h.calls.filter((c) => c.init?.method === 'POST').length, 0, 'nothing was sent')

  const r = await runAsync(['publish', 'dist', '--design', DESIGN_ID, '--add-version', '2', '--harmonic-version', '3', '--no-check'], dir, PUB, h.fetchFn)
  assert.equal(r.code, 0, r.out)
  const sent = h.calls.filter((c) => c.init?.method === 'POST')
  assert.equal(sent.length, 1)
  assert.equal(sent[0].url, `https://harmonic.example/api/v1/current-work/designs/${DESIGN_ID}/versions`)
  const form = sent[0].init?.body as FormData
  assert.equal(form.get('harmonic_version'), '3')
  assert.equal(form.get('name'), null)

  // The folder remembers the design, so the next version needs no name; it is still asked about.
  const again = await runAsync(['publish', 'dist'], dir, PUB, h.fetchFn)
  assert.match(again.out, /This folder last published to "Approval chain"/)
  assert.equal(again.code, 2)
})

test('publishing a name that is taken asks about adding to that design', async () => {
  const calls: string[] = []
  const fetchFn: Fetch = async (url, init) => {
    calls.push(init?.method ?? 'GET')
    const body = url.includes('?') ? { designs: [{ id: DESIGN_ID, name: 'Approval chain', versions: 1, owner: { name: 'Sam Lee' } }, { id: 'x', name: 'Approval chain two', versions: 1, owner: null }] } : existing
    return { ok: true, status: 200, text: async () => JSON.stringify(body) }
  }
  const r = await runAsync(['publish', 'dist', '--name', 'approval   CHAIN'], built({ 'index.html': 'x' }), PUB, fetchFn)
  assert.equal(r.code, 2)
  assert.match(r.out, /"Approval chain" is already in Current work/)
  assert.match(r.out, /--add-version 2/)
  assert.deepEqual(calls, ['GET', 'GET'])
})

test('publish refuses before sending anything when it cannot be right, and reports a refusal or an unchecked version plainly', async () => {
  const h = harmonic(() => ({ status: 201, body: published() }))
  const cases: [string[], Record<string, string>, Record<string, string>, RegExp][] = [
    [['publish', 'dist', '--name', 'A'], { 'index.html': 'x' }, { HARMONIC_URL: 'https://harmonic.example' }, /HARMONIC_PUBLISH_TOKEN/],
    [['publish', 'dist'], { 'index.html': 'x' }, PUB, /--name/],
    [['publish', 'dist', '--name', 'A', '--design', DESIGN_ID], { 'index.html': 'x' }, PUB, /either/],
    [['publish', 'dist', '--name', 'A'], { 'page.html': 'x' }, PUB, /index\.html/],
    [['publish', 'dist', '--name', 'A'], { 'index.html': 'x', 'notes.docx': 'x' }, PUB, /notes\.docx/],
    [['publish', 'dist', '--name', 'A'], { 'index.html': 'x' }, { ...PUB, HARMONIC_URL: 'http://harmonic.example' }, /https/],
    [['publish', 'dist', '--design', 'nope'], { 'index.html': 'x' }, PUB, /id/],
  ]
  for (const [argv, files, env, msg] of cases) {
    const r = await runAsync(argv, built(files), env, h.fetchFn)
    assert.equal(r.code, 2, argv.join(' '))
    assert.match(r.out, msg)
  }
  assert.equal(h.calls.length, 0, 'nothing was sent')
  const big = built({ 'index.html': 'x', 'big.js': 'x'.repeat(4 * 1024 * 1024 + 1) })
  assert.match((await runAsync(['publish', 'dist', '--name', 'A'], big, PUB, h.fetchFn)).out, /4 MB/)

  const refused = harmonic(() => ({ status: 403, body: { error: { message: 'You can view Harmonic but not change it.' } } }))
  const r = await runAsync(['publish', 'dist', '--name', 'A'], built({ 'index.html': 'x' }), PUB, refused.fetchFn)
  assert.equal(r.code, 2)
  assert.match(r.out, /not published: You can view Harmonic but not change it\. \(403\)/)

  const noBrowser = harmonic((url) => (url.endsWith('/check') ? { status: 503, body: { error: { message: 'Checking a page is switched off on this deployment.' } } } : { status: 201, body: published() }))
  const u = await runAsync(['publish', 'dist', '--name', 'A'], built({ 'index.html': 'x' }), PUB, noBrowser.fetchFn)
  assert.equal(u.code, 0)
  assert.match(u.out, /Not checked: Checking a page is switched off/)
})

test('publish --source keeps the page\'s source with the version: text files only, never dependencies, hidden or build output', async () => {
  const dir = built({ 'index.html': '<h1>Hi</h1>' })
  for (const [name, text] of Object.entries({ 'src/main.tsx': 'export {}', 'src/page.scss': 'h1{}', 'src/logo.png': 'x', 'src/.env': 'S=1', 'src/node_modules/a/index.js': 'x', 'src/dist/out.js': 'x' })) {
    mkdirSync(join(dir, 'app', name, '..'), { recursive: true })
    writeFileSync(join(dir, 'app', name), text)
  }
  const h = harmonic(() => ({ status: 201, body: published() }))
  const r = await runAsync(['publish', 'dist', '--name', 'A', '--source', 'app/src', '--no-check'], dir, PUB, h.fetchFn)
  assert.equal(r.code, 0, r.out)
  const form = h.calls[0].init?.body as FormData
  assert.deepEqual([...form.keys()].filter((k) => k.startsWith('source:')).sort(), ['source:main.tsx', 'source:page.scss'])
  assert.match(r.out, /Source: 2 files/)
  assert.match(r.out, /Not kept: logo\.png/)
  const none = await runAsync(['publish', 'dist', '--name', 'A', '--source', 'missing'], dir, PUB, h.fetchFn)
  assert.equal(none.code, 2)
  assert.match(none.out, /missing is not a folder/)
})

// ---- design-rules handoff (Current work, slice 9b) ----

const b64 = (t: string) => Buffer.from(t).toString('base64')
const VERSION_ID = '9a1b2c3d-0000-4000-8000-00000000abcd'
const bundle = (over: Record<string, unknown> = {}) => ({
  design: { id: DESIGN_ID, name: 'Approval chain', versions: [] },
  version: { id: VERSION_ID, number: 2, harmonicVersion: 3, note: 'Second pass' },
  check: { score: 96, errors: 0, warnings: 2 },
  requirements: [{ title: 'Approvers see the chain' }],
  files: [{ path: 'index.html', base64: b64('<h1>Hi</h1>') }],
  source: [{ path: 'App.tsx', base64: b64('export const App = () => null') }],
  ...over,
})

/** A repository with a bare remote, so a push really happens; gh is a stand-in that records its call. */
function handoffRepo() {
  const root = mkdtempSync(join(tmpdir(), 'design-rules-handoff-'))
  const remote = join(root, 'remote.git')
  const work = join(root, 'work')
  const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' })
  mkdirSync(remote)
  git(remote, 'init', '-q', '--bare', '-b', 'main')
  mkdirSync(work)
  git(work, 'init', '-q', '-b', 'main')
  git(work, 'config', 'user.email', 'a@example.test')
  git(work, 'config', 'user.name', 'A')
  writeFileSync(join(work, 'README.md'), 'repo\n')
  git(work, 'add', '.')
  git(work, 'commit', '-q', '-m', 'first')
  git(work, 'remote', 'add', 'origin', remote)
  git(work, 'push', '-q', '-u', 'origin', 'main')
  const gh: string[][] = []
  const exec = (ghAnswer: { code: number; out: string }): Exec => (cmd, args, cwd) => (cmd === 'gh' ? (gh.push(args), ghAnswer) : realExec(cmd, args, cwd))
  return { work, remote, git, gh, exec }
}
const bundleServer = (b: unknown, status = 200) => harmonic((url) => (url.endsWith('/handoff') ? { status, body: b } : { status: 201, body: {} }))

test('handoff writes the final version onto a new branch, pushes it, opens the pull request and tells Harmonic, leaving the repo where it was', async () => {
  const r = handoffRepo()
  const h = bundleServer(bundle())
  const out = await runAsync(['handoff', VERSION_ID], r.work, PUB, h.fetchFn, r.exec({ code: 0, out: 'https://github.com/acme/app/pull/12\n' }))
  assert.equal(out.code, 0, out.out)
  assert.match(out.out, /Opened the pull request: https:\/\/github\.com\/acme\/app\/pull\/12/)
  assert.equal(r.git(r.work, 'rev-parse', '--abbrev-ref', 'HEAD').trim(), 'main')
  assert.equal(existsSync(join(r.work, 'design')), false, 'the working tree is back on the original branch')
  const files = r.git(r.work, 'ls-tree', '-r', '--name-only', 'harmonic/approval-chain-v2').trim().split('\n')
  assert.deepEqual(files.filter((f) => f.startsWith('design/')).sort(), ['design/approval-chain-v2/README.md', 'design/approval-chain-v2/built/index.html', 'design/approval-chain-v2/source/App.tsx'])
  const readme = r.git(r.work, 'show', 'harmonic/approval-chain-v2:design/approval-chain-v2/README.md')
  assert.match(readme, /Design system version: 3/)
  assert.match(readme, /score 96/)
  assert.match(readme, /Approvers see the chain/)
  assert.match(r.git(r.remote, 'branch', '--list'), /harmonic\/approval-chain-v2/)
  assert.equal(r.gh[0][0], 'pr')
  const told = h.calls.find((c) => c.url.endsWith('/handoffs'))!
  assert.match(String(told.init?.body), /"pullRequest":"https:\/\/github\.com\/acme\/app\/pull\/12"/)
  assert.equal((told.init?.headers as Record<string, string>).authorization, 'Bearer hcw_test')
})

test('handoff says plainly when gh is missing or the push fails, and refuses a clash or an unsafe path before writing anything', async () => {
  const r = handoffRepo()
  const noGh = await runAsync(['handoff', VERSION_ID], r.work, PUB, bundleServer(bundle()).fetchFn, r.exec({ code: 127, out: '' }))
  assert.equal(noGh.code, 0)
  assert.match(noGh.out, /gh, is not installed/)

  const again = await runAsync(['handoff', VERSION_ID, '--branch', 'harmonic/approval-chain-v2'], r.work, PUB, bundleServer(bundle()).fetchFn, r.exec({ code: 0, out: '' }))
  assert.equal(again.code, 2)
  assert.match(again.out, /already exists/)

  const evil = await runAsync(['handoff', VERSION_ID, '--branch', 'x1'], r.work, PUB, bundleServer(bundle({ source: [{ path: '../../outside.ts', base64: b64('x') }] })).fetchFn, r.exec({ code: 0, out: '' }))
  assert.equal(evil.code, 2)
  assert.match(evil.out, /not safe to write/)
  assert.equal(existsSync(join(r.work, '..', 'outside.ts')), false)

  const lonely = handoffRepo()
  lonely.git(lonely.work, 'remote', 'remove', 'origin')
  const noPush = await runAsync(['handoff', VERSION_ID], lonely.work, PUB, bundleServer(bundle()).fetchFn, lonely.exec({ code: 0, out: '' }))
  assert.equal(noPush.code, 2)
  assert.match(noPush.out, /Not pushed/)
  assert.match(lonely.git(lonely.work, 'branch', '--list'), /harmonic\/approval-chain-v2/)

  const notFinal = await runAsync(['handoff', VERSION_ID], r.work, PUB, bundleServer({ error: { message: 'Only a final version can be handed off.' } }, 409).fetchFn, r.exec({ code: 0, out: '' }))
  assert.match(notFinal.out, /not handed off: Only a final version can be handed off\. \(409\)/)
  const none = await runAsync(['handoff'], r.work, PUB, bundleServer(bundle()).fetchFn)
  assert.match(none.out, /say which version/)
  const outside = await runAsync(['handoff', VERSION_ID], mkdtempSync(join(tmpdir(), 'not-a-repo-')), PUB, bundleServer(bundle()).fetchFn)
  assert.match(outside.out, /inside the git repository/)
})
