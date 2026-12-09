// Builds each package's release/ folder: plain JavaScript, type declarations and a package.json, ready to install anywhere (an app's vendor/
// folder today, a package registry later). Apps pin these folders (npm run rules:sync in the app), so the release folders are committed and
// CI fails when one is behind its src/ (npm test runs this with --check).
//
//   npm run release:build            rebuild packages/*/release from packages/*/src
//   npm run release:build -- --check exit 1 when a committed release/ differs from what src/ builds to
//
// Why JavaScript: Node does not strip TypeScript types from files under node_modules, and app servers (Vercel functions) should not have to
// compile someone else's TypeScript. In this repo the workspace still points at src/, so nothing here needs a build to run or test.
import { execFileSync } from 'node:child_process'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(import.meta.dirname, '..')
const packages = join(root, 'packages')
const check = process.argv.includes('--check')

type Manifest = {
  name: string
  version: string
  description?: string
  type?: string
  bin?: Record<string, string>
  exports?: Record<string, string>
  dependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
  files?: string[]
}

/** "./src/pack.ts" -> "./pack" (the release folder is the package root). */
const fromSrc = (p: string) => p.replace(/^\.\/src\//, './').replace(/\.ts$/, '')

/** The release package.json: the same package, pointing at the built files; sibling packages become peers (the app installs each one itself). */
export function releaseManifest(src: Manifest): Manifest {
  const deps = Object.entries(src.dependencies ?? {})
  const own = deps.filter(([name]) => name.startsWith('@higherwave/'))
  const out: Manifest = { name: src.name, version: src.version, ...(src.description ? { description: src.description } : {}), type: src.type ?? 'module' }
  if (src.bin) out.bin = Object.fromEntries(Object.entries(src.bin).map(([k, v]) => [k, `${fromSrc(v)}.js`]))
  if (src.exports) {
    out.exports = Object.fromEntries(Object.entries(src.exports).map(([k, v]) => [k, { types: `${fromSrc(v)}.d.ts`, default: `${fromSrc(v)}.js` }])) as never
  }
  const others = deps.filter(([name]) => !name.startsWith('@higherwave/'))
  if (others.length) out.dependencies = Object.fromEntries(others)
  if (own.length) out.peerDependencies = Object.fromEntries(own)
  return out
}

const walk = (dir: string): string[] =>
  readdirSync(dir).sort().flatMap((name) => (statSync(join(dir, name)).isDirectory() ? walk(join(dir, name)).map((f) => `${name}/${f}`) : [name]))

/** Builds every package's release into `out/<package>/`. */
function build(out: string) {
  const compiled = mkdtempSync(join(tmpdir(), 'design-rules-release-'))
  execFileSync(join(root, 'node_modules', '.bin', 'tsc'), ['-p', join(packages, 'tsconfig.release.json'), '--outDir', compiled], { stdio: 'inherit' })
  for (const pkg of readdirSync(packages).filter((p) => existsSync(join(packages, p, 'package.json'))).sort()) {
    const dest = join(out, pkg)
    rmSync(dest, { recursive: true, force: true })
    mkdirSync(dest, { recursive: true })
    cpSync(join(compiled, pkg, 'src'), dest, { recursive: true })
    const manifest = JSON.parse(readFileSync(join(packages, pkg, 'package.json'), 'utf8')) as Manifest
    writeFileSync(join(dest, 'package.json'), JSON.stringify(releaseManifest(manifest), null, 2) + '\n')
    for (const file of walk(dest)) {
      const path = join(dest, file)
      let text = readFileSync(path, 'utf8')
      // Declarations keep the source's "./x.ts" paths; the release has x.js and x.d.ts.
      if (file.endsWith('.d.ts')) text = text.replace(/(from\s+['"]\.{1,2}\/[^'"]+)\.ts(['"])/g, '$1.js$2')
      // ...and a command's shebang, which means nothing in a declaration file.
      if (file.endsWith('.d.ts')) text = text.replace(/^#!.*\n/, '')
      // A built command needs plain node, not type stripping.
      if (file.endsWith('.js') && text.startsWith('#!')) {
        text = text.replace(/^#!.*\n/, '#!/usr/bin/env node\n')
        writeFileSync(path, text)
        chmodSync(path, 0o755)
        continue
      }
      writeFileSync(path, text)
    }
  }
  rmSync(compiled, { recursive: true, force: true })
}

const pkgs = readdirSync(packages).filter((p) => existsSync(join(packages, p, 'package.json'))).sort()
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (!isMain) {
  // Imported (by a test, for releaseManifest): build nothing.
} else if (check) {
  const fresh = mkdtempSync(join(tmpdir(), 'design-rules-release-check-'))
  build(fresh)
  const stale: string[] = []
  for (const pkg of pkgs) {
    const committed = join(packages, pkg, 'release')
    const want = walk(join(fresh, pkg))
    const have = existsSync(committed) ? walk(committed) : []
    for (const f of new Set([...want, ...have])) {
      const a = existsSync(join(fresh, pkg, f)) ? readFileSync(join(fresh, pkg, f), 'utf8') : null
      const b = existsSync(join(committed, f)) ? readFileSync(join(committed, f), 'utf8') : null
      if (a !== b) stale.push(`packages/${pkg}/release/${f}`)
    }
  }
  rmSync(fresh, { recursive: true, force: true })
  if (stale.length) {
    console.log(`The release folders are behind src/ (${stale.length} files: ${stale.slice(0, 5).join(', ')}${stale.length > 5 ? ', ...' : ''}). Run: npm run release:build`)
    process.exit(1)
  }
  console.log(`Release folders match src/ for ${pkgs.join(', ')}`)
} else {
  const staging = mkdtempSync(join(tmpdir(), 'design-rules-release-out-'))
  build(staging)
  for (const pkg of pkgs) {
    const dest = join(packages, pkg, 'release')
    rmSync(dest, { recursive: true, force: true })
    cpSync(join(staging, pkg), dest, { recursive: true })
    console.log(`Built ${relative(root, dest)}`)
  }
  rmSync(staging, { recursive: true, force: true })
}
