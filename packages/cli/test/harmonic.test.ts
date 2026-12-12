// design-rules pull and report (harmonic.ts): the pack a repo downloads is verified before anything is written, results are sent only with a token
// and carry no code, a failed send never changes the check's verdict, and the run's place comes from GitHub Actions.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeManifest, readPack, writePack } from '@higherwave/design-rules/pack'
import { runAsync } from '../src/cli.ts'
import { runInfo, type Fetch } from '../src/harmonic.ts'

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
