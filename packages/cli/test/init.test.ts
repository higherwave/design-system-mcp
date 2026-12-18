// design-rules init (Harmonic step 3): writes the config, .mcp.json, a CLAUDE.md block and a CI workflow from the committed pack; a second run
// changes nothing; a team's own settings, servers, notes and hand-written workflow are kept.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writePack } from '@higherwave/design-rules/pack'
import { run } from '../src/cli.ts'
import { BLOCK_END, BLOCK_START, WORKFLOW, WORKFLOW_MARK } from '../src/init.ts'

const PROFILE = { name: 'Acme', library: { package: '@carbon/react' }, tokens: { prefix: '--acme-', typeMixin: 'role', section: 'acme' }, components: { restricted: [] }, defaultMode: 'warn', rules: { 'no-inline-hex-colors': 'enforce' } }
function repo(pack = 'design-rules/pack') {
  const dir = mkdtempSync(join(tmpdir(), 'design-rules-init-'))
  writePack(join(dir, pack), {
    'profile.json': JSON.stringify(PROFILE),
    'components.json': JSON.stringify({ allowed: [{ name: 'Button' }] }),
    'tokens.json': JSON.stringify({ acme: { color: [] } }),
  }, { name: 'Acme', version: '3', source: null as never })
  mkdirSync(join(dir, 'src'))
  writeFileSync(join(dir, 'src', 'Bad.tsx'), `export const Bad = () => <div style={{ color: '#ff00aa' }}>x</div>\n`)
  return dir
}
const text = (dir: string, f: string) => readFileSync(join(dir, f), 'utf8')

test('init writes the four files, and the check it sets up fails only on the enforced rule', () => {
  const dir = repo()
  const r = run(['init', '--json'], dir)
  assert.equal(r.code, 0, r.out)
  const changes = JSON.parse(r.out).changes
  assert.deepEqual(changes.map((c: any) => [c.file, c.action]), [['design-rules.config.json', 'created'], ['.mcp.json', 'created'], ['CLAUDE.md', 'created'], [WORKFLOW, 'created']])
  assert.deepEqual(JSON.parse(text(dir, 'design-rules.config.json')), { pack: 'design-rules/pack', include: ['src'] })
  assert.deepEqual(JSON.parse(text(dir, '.mcp.json')).mcpServers['design-rules'], { command: 'npx', args: ['--no', 'design-rules-mcp'] })
  const claude = text(dir, 'CLAUDE.md')
  assert.ok(claude.startsWith(BLOCK_START) && claude.includes(BLOCK_END))
  assert.match(claude, /governed by \*\*Acme\*\*, version 3/)
  assert.match(claude, /Enforced \(a finding fails the pull request\): no-inline-hex-colors, type-role-unknown, .*a11y-missing-alt\./)
  assert.match(claude, /get_page_pattern/)
  assert.ok(text(dir, WORKFLOW).startsWith(WORKFLOW_MARK))
  assert.match(text(dir, WORKFLOW), /npx --no design-rules report/)
  assert.match(text(dir, WORKFLOW), /DESIGN_RULES_TOKEN: \$\{\{ secrets\.DESIGN_RULES_TOKEN \}\}/, 'the token comes from a secret')

  const check = run(['check', '--json'], dir)
  assert.equal(check.code, 1, 'hex colours are enforced')
  assert.equal(JSON.parse(check.out).modes['no-inline-style'], 'warn')
})

test('running init again changes nothing', () => {
  const dir = repo()
  run(['init'], dir)
  const again = JSON.parse(run(['init', '--json'], dir).out).changes
  assert.ok(again.every((c: any) => c.action === 'unchanged'), JSON.stringify(again))
})

test('a team\'s own config, servers, notes and workflow are kept', () => {
  const dir = repo()
  writeFileSync(join(dir, 'design-rules.config.json'), JSON.stringify({ include: ['app'], exclude: ['app/theme.css'] }))
  writeFileSync(join(dir, '.mcp.json'), JSON.stringify({ mcpServers: { other: { command: 'other-server' } } }))
  writeFileSync(join(dir, 'CLAUDE.md'), `# Our notes\n\nUse pnpm.\n\n${BLOCK_START}\nold text\n${BLOCK_END}\n\n## After\nKeep me.\n`)
  mkdirSync(join(dir, '.github', 'workflows'), { recursive: true })
  writeFileSync(join(dir, WORKFLOW), 'name: Ours\n')
  const changes = JSON.parse(run(['init', '--json'], dir).out).changes
  assert.deepEqual(JSON.parse(text(dir, 'design-rules.config.json')), { include: ['app'], exclude: ['app/theme.css'], pack: 'design-rules/pack' })
  assert.deepEqual(Object.keys(JSON.parse(text(dir, '.mcp.json')).mcpServers), ['other', 'design-rules'])
  const claude = text(dir, 'CLAUDE.md')
  assert.match(claude, /^# Our notes\n\nUse pnpm\./)
  assert.match(claude, /## After\nKeep me\./)
  assert.ok(!claude.includes('old text'))
  assert.equal(claude.split(BLOCK_START).length, 2, 'one block')
  assert.equal(text(dir, WORKFLOW), 'name: Ours\n')
  assert.deepEqual(changes.find((c: any) => c.file === WORKFLOW), { file: WORKFLOW, action: 'kept', note: 'written by hand, left as it is' })
})

test('init needs the committed pack, and refuses one that does not verify', () => {
  const dir = mkdtempSync(join(tmpdir(), 'design-rules-init-'))
  const none = run(['init'], dir)
  assert.equal(none.code, 2)
  assert.match(none.out, /no rule pack at design-rules\/pack/)
  const bad = repo('rules')
  writeFileSync(join(bad, 'rules', 'tokens.json'), '{"changed":true}')
  assert.equal(run(['init', '--pack', 'rules'], bad).code, 2)
})
