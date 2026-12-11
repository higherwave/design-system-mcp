// The shared MCP tools and the local stdio server: same tools and answers from a pack as the hosted server gives from registry/, the
// app's own restrictions applied locally, write tools absent, and a bad pack refused before the server starts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writePack } from '@higherwave/design-rules/pack'
import { registerDesignTools, searchPatterns, SHARED_TOOLS, type DesignData, type Pattern } from '../src/tools.ts'

const repo = (path: string) => new URL(`../../../${path}`, import.meta.url).pathname
const registryText = (name: string) => readFileSync(repo(`registry/${name}`), 'utf8')
const patternFiles = () => readdirSync(repo('registry/patterns')).filter((f) => f.endsWith('.json')).sort()
const mappingFiles = () => readdirSync(repo('registry/mappings')).filter((f) => f.endsWith('.json')).sort()
const bin = new URL('../src/stdio.ts', import.meta.url).pathname
const DIRTY = `import { Tabs } from '@carbon/react'\nexport const Bad = () => <div style={{ color: '#ff00aa' }}><Tabs /></div>\n`

/** The hosted server's data, read from registry/ the way lib/registry.ts reads it. */
function registryData(): DesignData {
  return {
    profile: JSON.parse(registryText('profile.json')),
    components: JSON.parse(registryText('components.json')),
    tokens: JSON.parse(registryText('tokens.json')),
    patterns: patternFiles().map((f) => JSON.parse(registryText(`patterns/${f}`)) as Pattern),
    mappings: mappingFiles().map((f) => JSON.parse(registryText(`mappings/${f}`))),
  }
}

/** An app folder holding a pack built from registry/, and a config. */
function app(config: Record<string, unknown> = { pack: 'pack' }) {
  const dir = mkdtempSync(join(tmpdir(), 'design-rules-mcp-'))
  const files: Record<string, string> = {}
  for (const name of ['profile.json', 'components.json', 'tokens.json']) files[name] = registryText(name)
  for (const f of patternFiles()) files[`patterns/${f}`] = registryText(`patterns/${f}`)
  for (const f of mappingFiles()) files[`mappings/${f}`] = registryText(`mappings/${f}`)
  writePack(join(dir, 'pack'), files, { name: 'Test pack', version: '9.9.9' })
  writeFileSync(join(dir, 'design-rules.config.json'), JSON.stringify(config))
  return dir
}

type Handler = (args: Record<string, unknown>) => Promise<{ content: { text: string }[]; isError?: boolean }>
/** Registers the tools on a stand-in server and returns the handlers by name, in registration order. */
function handlers(load: () => DesignData): Map<string, Handler> {
  const got = new Map<string, Handler>()
  registerDesignTools({ registerTool: (name: string, _def: unknown, cb: Handler) => got.set(name, cb) } as never, load)
  return got
}

/** Talks to the stdio server: newline-delimited JSON-RPC on stdin and stdout. */
function connect(cwd: string, args: string[] = []) {
  const child = spawn(process.execPath, ['--experimental-strip-types', '--no-warnings', bin, ...args], { cwd, stdio: ['pipe', 'pipe', 'pipe'] })
  let buffer = ''
  let stderr = ''
  const waiting = new Map<number, (msg: any) => void>()
  child.stderr.on('data', (d) => { stderr += d })
  child.stdout.on('data', (d) => {
    buffer += d
    let nl
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl)
      buffer = buffer.slice(nl + 1)
      if (!line.trim()) continue
      const msg = JSON.parse(line)
      if (msg.id !== undefined) waiting.get(msg.id)?.(msg)
    }
  })
  let next = 1
  const request = (method: string, params: object = {}) =>
    new Promise<any>((resolve, reject) => {
      const id = next++
      const timer = setTimeout(() => reject(new Error(`no answer to ${method}; stderr: ${stderr}`)), 10_000)
      waiting.set(id, (msg) => { clearTimeout(timer); msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result) })
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
    })
  const notify = (method: string) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method }) + '\n')
  return { request, notify, close: () => child.kill(), stderr: () => stderr }
}

test('every shared tool answers the same from a pack as from registry/', async () => {
  const fromRegistry = handlers(registryData)
  const dir = app()
  const { readPack } = await import('@higherwave/design-rules/pack')
  const pack = readPack(join(dir, 'pack'))
  const fromPack = handlers(() => ({ profile: pack.profile, components: pack.components, tokens: pack.tokens, patterns: pack.patterns as Pattern[], mappings: pack.mappings, pagePatterns: pack.pagePatterns }))
  assert.deepEqual([...fromRegistry.keys()], [...SHARED_TOOLS])
  assert.deepEqual([...fromPack.keys()], [...SHARED_TOOLS])
  const someId = registryData().patterns[0].id
  const calls: [string, Record<string, unknown>][] = [
    ['list_design_tokens', {}], ['get_design_system_profile', {}], ['list_components', {}],
    ['search_patterns', { tags: ['table', 'list'], pageType: 'list' }], ['get_pattern', { id: someId }], ['get_pattern', { id: 'nope' }],
    ['list_slots', {}], ['list_slots', { group: 'find-and-compare' }], ['get_slot', { id: 'data-table' }], ['get_slot', { id: 'nope' }],
    ['list_page_patterns', {}], ['get_page_pattern', { id: 'review-a-list' }], ['get_page_pattern', { id: 'nope' }],
    ['validate_page', { code: DIRTY }],
  ]
  for (const [name, args] of calls) assert.deepEqual(await fromPack.get(name)!(args), await fromRegistry.get(name)!(args), name)
})

test('the local server serves the shared tools over stdio, applies the app\'s restrictions, and has no write tools', async () => {
  const dir = app({ pack: 'pack', restricted: [{ name: 'Tabs', reason: 'This app uses the step rail.', instead: 'SideNav' }] })
  const s = connect(dir)
  try {
    const init = await s.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } })
    assert.equal(init.serverInfo.name, 'design-rules')
    s.notify('notifications/initialized')
    const { tools } = await s.request('tools/list')
    assert.deepEqual(tools.map((t: { name: string }) => t.name), [...SHARED_TOOLS])
    assert.ok(!tools.some((t: { name: string }) => t.name === 'register_pattern'))

    const checked = await s.request('tools/call', { name: 'validate_page', arguments: { code: DIRTY } })
    const result = JSON.parse(checked.content[0].text)
    assert.equal(result.pass, false)
    const rules = result.violations.map((v: { rule: string }) => v.rule)
    assert.ok(rules.includes('no-inline-hex-colors'))
    assert.ok(rules.includes('component-restricted'), 'the app config restricts Tabs')

    const components = JSON.parse((await s.request('tools/call', { name: 'list_components', arguments: {} })).content[0].text)
    assert.ok(components.restricted.some((r: { name: string }) => r.name === 'Tabs'))
    const missing = await s.request('tools/call', { name: 'get_pattern', arguments: { id: 'no-such-pattern' } })
    assert.equal(missing.isError, true)
    assert.match(s.stderr(), /serving Test pack 9\.9\.9 \(pack [0-9a-f]{12}\)/)
  } finally {
    s.close()
  }
})

test('a pack that fails verification, or no pack at all, stops the server with the reasons (exit 2)', () => {
  const dir = app()
  writeFileSync(join(dir, 'pack', 'tokens.json'), '{}')
  const run = (args: string[], cwd = dir) => spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', bin, ...args], { cwd, encoding: 'utf8', input: '' })
  const tampered = run([])
  assert.equal(tampered.status, 2)
  assert.match(tampered.stderr, /tokens\.json has changed since the pack was made/)
  const none = run([], mkdtempSync(join(tmpdir(), 'design-rules-mcp-empty-')))
  assert.equal(none.status, 2)
  assert.match(none.stderr, /no rule pack/)
  assert.match(run(['--verbose']).stderr, /unexpected argument --verbose/)
})

test('search_patterns scores page type 3, each tag or component 1, and drops non-matches', () => {
  const p = (id: string, pageType: string, tags: string[], componentsUsed: string[]) => ({ id, pageType, tags, componentsUsed } as Pattern)
  const ranked = searchPatterns([p('a', 'list', ['x'], []), p('b', 'detail', ['x', 'y'], ['Button']), p('c', 'form', [], [])], { pageType: 'list', tags: ['x', 'y'], componentsUsed: ['Button'] })
  assert.deepEqual(ranked.map((r) => [r.pattern.id, r.score]), [['a', 4], ['b', 3]])
})

// Building a page from the tools alone (Harmonic step 3): a page pattern names its slots, and each slot used comes with this system's components and imports.
test('a page pattern comes with the components and imports that fill each of its slots; an unmapped slot says so', async () => {
  const h = handlers(registryData)
  const call = async (name: string, args: Record<string, unknown> = {}) => JSON.parse((await h.get(name)!(args)).content[0].text)
  const patterns = await call('list_page_patterns')
  assert.ok(patterns.some((p: any) => p.id === 'review-a-list' && p.slots.includes('bulk-action-table')))
  const page = await call('get_page_pattern', { id: 'review-a-list' })
  const table = page.slots.find((s: any) => s.slot === 'bulk-action-table')
  assert.equal(table.mapped, true)
  assert.ok(table.components.length && table.components.every((c: any) => typeof c.name === 'string' && typeof c.import === 'string'))
  assert.deepEqual(page.unmapped, [])

  const slots = await call('list_slots')
  assert.ok(slots.every((s: any) => typeof s.mapped === 'boolean'))
  const slot = await call('get_slot', { id: 'filter-rail' })
  assert.equal(slot.slot.id, 'filter-rail')
  assert.ok(slot.mapping.components.length)

  // A system with no mappings: every slot says it is not mapped, and the page lists them.
  const bare = handlers(() => ({ ...registryData(), mappings: [] }))
  const bareSlot = JSON.parse((await bare.get('get_slot')!({ id: 'data-table' })).content[0].text)
  assert.equal(bareSlot.mapping, null)
  assert.match(bareSlot.note, /Not mapped in this design system yet/)
  const barePage = JSON.parse((await bare.get('get_page_pattern')!({ id: 'review-a-list' })).content[0].text)
  assert.ok(barePage.unmapped.includes('bulk-action-table'))
})

test('validate_page gives each violation its mode, and passes when only warned rules are found', async () => {
  const warnAll = handlers(() => ({ ...registryData(), profile: { ...registryData().profile, defaultMode: 'warn' } }))
  const r = JSON.parse((await warnAll.get('validate_page')!({ code: DIRTY })).content[0].text)
  assert.equal(r.pass, true)
  assert.ok(r.violations.length && r.violations.every((v: any) => v.mode === 'warn'))
  const enforced = JSON.parse((await handlers(registryData).get('validate_page')!({ code: DIRTY })).content[0].text)
  assert.equal(enforced.pass, false)
  assert.ok(enforced.violations.every((v: any) => v.mode === 'enforce'))
})
