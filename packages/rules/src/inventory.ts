// Component inventory: which components a design system offers, read from its code without running any of it.
//   a package  its type declarations (package.json "types"), following export * and export { } from chains, the way a team installs it
//              (@carbon/react, @mui/material, a company's own package)
//   a folder   source files that define components (shadcn's components/ui, a team's own organisms), each imported from its own path
// A name exported as a type only is not a component. Names with an unstable_ or preview__ prefix are kept, marked "preview", under the name
// a team would import. Deterministic: the same files give the same list, sorted by name.
//
// The reading is pure (files in, list out); readPackageInventory and readFolderInventory only gather the files.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, posix, sep } from 'node:path'

export type InventoryItem = {
  name: string
  /** What a page writes: import { name } from '<import>'. */
  import: string
  kind: 'component' | 'hook' | 'other'
  status: 'stable' | 'preview'
  /** The file that declares it, relative to the package or folder. */
  file: string
}

export type Inventory = {
  source: 'package' | 'folder'
  /** The package name and version, or the folder's import base. */
  from: string
  components: InventoryItem[]
  problems: string[]
}

type Files = Record<string, string>

const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"])\/\/[^\n]*/g, '$1')
const baseName = (name: string) => name.replace(/^(unstable|preview)_+/i, '')
const kindOf = (name: string): InventoryItem['kind'] => (/^use[A-Z0-9]/.test(baseName(name)) ? 'hook' : /^[A-Z]/.test(baseName(name)) ? 'component' : 'other')
const statusOf = (name: string): InventoryItem['status'] => (/^(unstable|preview)_/i.test(name) ? 'preview' : 'stable')

/** Resolves './x' from `from` to a file in `files`: x.d.ts, x.ts, x.tsx, then x/index.* */
function resolveModule(files: Files, from: string, spec: string): string | null {
  const base = posix.normalize(posix.join(posix.dirname(from), spec)).replace(/\.(js|mjs|cjs|jsx)$/, '')
  for (const c of [base, `${base}.d.ts`, `${base}.ts`, `${base}.tsx`, `${base}/index.d.ts`, `${base}/index.ts`, `${base}/index.tsx`]) if (c in files && !c.endsWith('/')) return c
  return null
}

/** The value names a module exports (types left out), with the file that declares each. `follow` = whether export ... from is followed. */
function exportsOf(files: Files, file: string, follow: boolean, problems: string[], seen = new Set<string>()): Map<string, string> {
  const out = new Map<string, string>()
  if (seen.has(file)) return out
  seen.add(file)
  const text = stripComments(files[file] ?? '')
  const add = (name: string, at = file) => { if (name && name !== 'default' && !out.has(name)) out.set(name, at) }
  const reexport = (spec: string) => {
    if (!spec.startsWith('.')) return null
    const target = resolveModule(files, file, spec)
    if (!target) problems.push(`${file}: cannot find '${spec}'`)
    return target
  }
  // export * from './x'   (export * as NS from './x' is a namespace, not a component: skipped)
  for (const m of text.matchAll(/export\s+\*\s+from\s+['"]([^'"]+)['"]/g)) {
    if (!follow) continue
    const target = reexport(m[1])
    if (target) for (const [n, at] of exportsOf(files, target, follow, problems, seen)) add(n, at)
  }
  // export { a, b as c, type T, default as D } [from './x']
  for (const m of text.matchAll(/export\s+(type\s+)?\{([^}]*)\}\s*(?:from\s+['"]([^'"]+)['"])?/g)) {
    if (m[1]) continue
    if (m[3] && !follow) continue
    const target = m[3] ? reexport(m[3]) : null
    const theirs = target ? exportsOf(files, target, follow, problems, seen) : null
    for (const part of m[2].split(',').map((p) => p.trim()).filter(Boolean)) {
      if (/^type\s/.test(part)) continue
      const [local, alias] = part.split(/\s+as\s+/).map((s) => s.trim())
      const name = alias ?? local
      if (name === 'default') continue
      add(name, theirs?.get(local) ?? target ?? file)
    }
  }
  // export [declare] const|let|function|class X
  for (const m of text.matchAll(/export\s+(?:declare\s+)?(?:default\s+)?(?:async\s+)?(?:const|let|var|function\*?|class)\s+([A-Za-z_$][\w$]*)/g)) add(m[1])
  return out
}

function toItems(names: Map<string, string>, importOf: (file: string) => string): InventoryItem[] {
  return [...names.entries()]
    .map(([name, file]) => ({ name, import: importOf(file), kind: kindOf(name), status: statusOf(name), file }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
}

/** A package's components from its type declarations. `files` holds the package's files by path (forward slashes) from its root. */
export function inventoryFromPackage(files: Files, packageJson: { name: string; version?: string; types?: string; typings?: string }): Inventory {
  const problems: string[] = []
  const entry = (packageJson.types ?? packageJson.typings ?? 'index.d.ts').replace(/^\.\//, '')
  if (!(entry in files)) return { source: 'package', from: packageJson.name, components: [], problems: [`${packageJson.name} has no type declarations at ${entry}: the inventory reads declarations, never runs the package`] }
  const names = exportsOf(files, entry, true, problems)
  return { source: 'package', from: `${packageJson.name}${packageJson.version ? `@${packageJson.version}` : ''}`, components: toItems(names, () => packageJson.name), problems }
}

/** A folder's components, each imported from its own file: `importBase` + the path without its extension (shadcn: "@/components/ui"). */
export function inventoryFromFolder(files: Files, importBase: string): Inventory {
  const problems: string[] = []
  const names = new Map<string, string>()
  const sources = Object.keys(files).filter((f) => /\.(tsx?|jsx?)$/.test(f) && !/\.(test|spec|stories)\.[jt]sx?$/.test(f) && !f.endsWith('.d.ts')).sort()
  // Barrels (export ... from) are not followed: a component belongs to the file that declares it.
  for (const f of sources) for (const [n, at] of exportsOf(files, f, false, problems)) if (!names.has(n)) names.set(n, at)
  const base = importBase.replace(/\/$/, '')
  return { source: 'folder', from: base, components: toItems(names, (file) => `${base}/${file.replace(/(\/index)?\.(tsx?|jsx?)$/, '')}`), problems }
}

/** Compares an inventory with an allowlist (components.json): names allowed but not offered (removed, misspelt) and components offered but not allowed. */
export function compareWithAllowlist(inv: Inventory, allowed: { name: string }[]): { missing: string[]; notListed: string[] } {
  const offered = new Set(inv.components.filter((c) => c.kind === 'component').map((c) => c.name))
  const listed = new Set(allowed.map((a) => a.name))
  return {
    missing: [...listed].filter((n) => !offered.has(n)).sort(),
    notListed: [...offered].filter((n) => !listed.has(n) && statusOf(n) === 'stable').sort(),
  }
}

const walk = (root: string, rel = ''): string[] =>
  readdirSync(join(root, rel)).sort().flatMap((name) => {
    if (name === 'node_modules' || name.startsWith('.')) return []
    const r = rel ? `${rel}/${name}` : name
    return statSync(join(root, r)).isDirectory() ? walk(root, r) : [r]
  })

/** Reads an installed package (its folder, with package.json) and lists its components. Only declaration files are read. */
export function readPackageInventory(packageDir: string): Inventory {
  const pkg = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'))
  const files: Files = {}
  for (const f of walk(packageDir)) if (f.endsWith('.d.ts')) files[f] = readFileSync(join(packageDir, f), 'utf8')
  return inventoryFromPackage(files, pkg)
}

/** Reads a folder of component sources and lists their components, imported as `importBase`/<file>. */
export function readFolderInventory(folder: string, importBase: string): Inventory {
  const files: Files = {}
  for (const f of walk(folder)) if (/\.(tsx?|jsx?)$/.test(f)) files[f.split(sep).join('/')] = readFileSync(join(folder, f), 'utf8')
  return inventoryFromFolder(files, importBase)
}

