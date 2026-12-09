// Builds a rule pack (packages/rules/src/pack.ts) from this repo's registry/ folder.
//   npm run pack:build                                   -> dist/pack, version "dev-<commit>"
//   npm run pack:build -- --version 1.4.0 --out /some/dir
// The folder it writes is what checkers are pointed at and what apps pin. It is rebuilt from scratch each time.
import { execFileSync } from 'node:child_process'
import { readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { registryFiles, writePack } from '@higherwave/design-rules/pack'

const root = resolve(import.meta.dirname, '..')
const args = process.argv.slice(2)
const flag = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)

let commit: string | null = null
try { commit = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim() } catch { /* not a git checkout */ }
const out = resolve(flag('--out') ?? join(root, 'dist', 'pack'))
const version = flag('--version') ?? `dev-${commit ? commit.slice(0, 7) : 'local'}`

const files = registryFiles(join(root, 'registry'))

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const repo = String(pkg.repository?.url ?? '').match(/github\.com\/([^/]+\/[^/.]+)/)?.[1] ?? null
const name = JSON.parse(files['profile.json']).name as string

rmSync(out, { recursive: true, force: true })
const manifest = writePack(out, files, { name, version, source: { repo, commit } })
console.log(`Rule pack "${manifest.name}" ${manifest.version} (id ${manifest.id.slice(0, 12)}): ${Object.keys(manifest.files).length} files in ${out}`)
