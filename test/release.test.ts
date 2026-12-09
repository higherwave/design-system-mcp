// The release folders apps pin: they must match what src/ builds to, and they must run as installed packages (inside node_modules, plain
// node, no type stripping), which is how an app uses them.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { releaseManifest } from '../scripts/build-release.ts'

const root = new URL('..', import.meta.url).pathname

test('the committed release folders match src/ (run npm run release:build after changing a package)', () => {
  const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', join(root, 'scripts/build-release.ts'), '--check'], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stdout + r.stderr)
})

test('a release manifest points at the built files and makes sibling packages peers', () => {
  const m = releaseManifest({
    name: '@higherwave/x', version: '1.0.0', type: 'module', files: ['src'],
    bin: { x: './src/bin.ts' }, exports: { '.': './src/index.ts', './pack': './src/pack.ts' },
    dependencies: { '@higherwave/design-rules': '1.0.0', zod: '^4' },
  })
  assert.deepEqual(m, {
    name: '@higherwave/x', version: '1.0.0', type: 'module',
    bin: { x: './bin.js' },
    exports: { '.': { types: './index.d.ts', default: './index.js' }, './pack': { types: './pack.d.ts', default: './pack.js' } },
    dependencies: { zod: '^4' },
    peerDependencies: { '@higherwave/design-rules': '1.0.0' },
  })
})

test('installed under node_modules, the released command runs with plain node against a pack built by the released code', () => {
  const app = mkdtempSync(join(tmpdir(), 'design-rules-release-app-'))
  for (const [pkg, name] of [['rules', 'design-rules'], ['cli', 'design-rules-cli']]) {
    const dest = join(app, 'node_modules', '@higherwave', name)
    mkdirSync(dest, { recursive: true })
    cpSync(join(root, 'packages', pkg, 'release'), dest, { recursive: true })
  }
  // Build the pack with the released pack.js, as an app's rules:sync does.
  const build = `import { registryFiles, writePack } from '@higherwave/design-rules/pack'
writePack(${JSON.stringify(join(app, 'pack'))}, registryFiles(${JSON.stringify(join(root, 'registry'))}), { name: 'Test', version: '1.0.0' })`
  writeFileSync(join(app, 'build.mjs'), build)
  const built = spawnSync(process.execPath, ['build.mjs'], { cwd: app, encoding: 'utf8' })
  assert.equal(built.status, 0, built.stderr)

  mkdirSync(join(app, 'src'))
  writeFileSync(join(app, 'src', 'Bad.tsx'), `export const Bad = () => <div style={{ color: '#ff00aa' }} />\n`)
  writeFileSync(join(app, 'design-rules.config.json'), JSON.stringify({ pack: 'pack' }))
  const bin = join(app, 'node_modules', '@higherwave', 'design-rules-cli', 'bin.js')
  const r = spawnSync(process.execPath, [bin, 'check', '--json'], { cwd: app, encoding: 'utf8' })
  assert.equal(r.status, 1, r.stderr)
  const out = JSON.parse(r.stdout)
  assert.equal(out.pack.name, 'Test')
  assert.ok(out.findings.some((f: { rule: string }) => f.rule === 'no-inline-hex-colors'))
})
