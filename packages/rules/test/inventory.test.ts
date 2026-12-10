// Component inventory: a package from its declarations (every export form a real library uses), a folder from its sources, the comparison
// with an allowlist, and, when they are installed beside this repo, real @carbon/react against the registry and Signal Flow's own components.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { compareWithAllowlist, inventoryFromPackage, readFolderInventory, readPackageInventory } from '@higherwave/design-rules/inventory'

const fixture = (p: string) => new URL(`./fixtures/${p}`, import.meta.url).pathname
const app = process.env.APP_ROOT ?? new URL('../../../../apptest1', import.meta.url).pathname
const row = (i: { name: string; import: string; kind: string; status: string }) => `${i.name} ${i.kind} ${i.status} ${i.import}`

test('a package: export * chains, default-as re-exports, local export lists and declarations are read; types and namespaces are not components', () => {
  const inv = readPackageInventory(fixture('ui-package'))
  assert.equal(inv.from, '@acme/ui@2.3.0')
  assert.deepEqual(inv.problems, [], 'a side-effect import is not an export, so it is not followed')
  assert.deepEqual(inv.components.map(row), [
    'Button component stable @acme/ui',
    'ButtonSkeleton component stable @acme/ui',
    'ClassPrefix component stable @acme/ui',
    'DataTable component stable @acme/ui',
    'FeatureFlags component stable @acme/ui',
    'Table component stable @acme/ui',
    'TableSelectRow component stable @acme/ui',
    'unstable_FeatureFlags component preview @acme/ui',
    'unstable_PageSelector component preview @acme/ui',
    'unstable_Pagination component preview @acme/ui',
    'unstable_useFeatureFlag hook preview @acme/ui',
    'useFeatureFlag hook stable @acme/ui',
  ])
  assert.ok(!inv.components.some((c) => /Props$|ThemeTokens|Card/.test(c.name)), 'type exports and export * as namespaces are left out')
})

test('a package without declarations is not run to find out: the inventory says so', () => {
  const inv = inventoryFromPackage({ 'lib/index.js': 'module.exports = {}' }, { name: 'untyped-ui', types: 'lib/index.d.ts' })
  assert.deepEqual(inv.components, [])
  assert.match(inv.problems[0], /has no type declarations at lib\/index\.d\.ts: the inventory reads declarations, never runs the package/)
})

test('a folder: each component imported from its own file, hooks marked, barrels, tests and type exports left out', () => {
  const inv = readFolderInventory(fixture('shadcn-ui'), '@/components/ui/')
  assert.equal(inv.from, '@/components/ui')
  assert.deepEqual(inv.components.map(row), [
    'Button component stable @/components/ui/button',
    'Card component stable @/components/ui/card',
    'CardHeader component stable @/components/ui/card',
    'CardTitle component stable @/components/ui/card',
    'Dialog component stable @/components/ui/dialog',
    'DialogTitle component stable @/components/ui/dialog',
    'buttonVariants other stable @/components/ui/button',
    'useIsMobile hook stable @/components/ui/hooks/use-mobile',
  ])
})

test('compared with an allowlist: what is allowed but not offered, and what is offered but not allowed (stable components only)', () => {
  const inv = readPackageInventory(fixture('ui-package'))
  assert.deepEqual(compareWithAllowlist(inv, [{ name: 'Button' }, { name: 'DataTabel' }, { name: 'Table' }]), {
    missing: ['DataTabel'],
    notListed: ['ButtonSkeleton', 'ClassPrefix', 'DataTable', 'FeatureFlags', 'TableSelectRow'],
  })
})

test('real @carbon/react: every component the registry allows is offered, read without a problem (when Signal Flow is installed beside this repo)', (t) => {
  const carbon = `${app}/node_modules/@carbon/react`
  if (!existsSync(`${carbon}/package.json`)) return t.skip('@carbon/react is not installed beside this repo')
  const inv = readPackageInventory(carbon)
  assert.deepEqual(inv.problems, [])
  const allowed = JSON.parse(readFileSync(new URL('../../../registry/components.json', import.meta.url), 'utf8')).allowed
  assert.deepEqual(compareWithAllowlist(inv, allowed).missing, [])
  assert.ok(inv.components.filter((c) => c.kind === 'component').length > 200)
})

test('Signal Flow\'s own organisms are found in its components folder (when it is beside this repo)', (t) => {
  if (!existsSync(`${app}/src/components`)) return t.skip('Signal Flow is not beside this repo')
  const inv = readFolderInventory(`${app}/src/components`, '@/components')
  assert.ok(inv.components.some((c) => c.name === 'RightPanel' && c.import === '@/components/RightPanel'))
})
