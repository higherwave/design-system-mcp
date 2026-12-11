// A rule pack: one released version of a design system's rules data, as a folder that any checker (MCP server, command-line tool, CI runner)
// can be pointed at. The pack is DATA only (profile, components, tokens, patterns); the code that applies it is this package, installed
// separately. So a pack can be pinned, copied and verified on its own, and nothing executable ever travels with it.
//
//   pack.json            the manifest: format, name, version, id, where it came from, and a sha256 of every file
//   profile.json         which design system governs the product (library, token prefix, restricted components, rules)
//   components.json      the allowlist of components
//   tokens.json          the design tokens, as data
//   patterns/*.json      registered page patterns, as source snippets in this system (optional)
//   page-patterns/*.json page patterns as arrangements of slots, which render in any system that maps them (optional; slots.ts)
//   mappings/*.json      how this system fills each slot (optional; slots.ts)
//
// `version` is the producer's name for the release (a design-system version number, a tag). `id` is computed from the files, so two
// packs with the same id hold the same bytes, whatever they are called. Lives apart from index.ts because it reads files (node:fs).
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { optionsFromProfile, RULE_MODES, type Profile, type ValidateOptions } from './source.ts'
import { checkMappings, validatePattern, type PagePattern, type SlotMapping } from './slots.ts'
import { STARTER_SLOTS } from './starterSlots.ts'

export const PACK_FORMAT = 1
export const MANIFEST = 'pack.json'
export const REQUIRED_FILES = ['profile.json', 'components.json', 'tokens.json'] as const

export type PackManifest = {
  format: number
  name: string
  version: string
  /** sha256 over the sorted file list and each file's hash: the pack's identity. */
  id: string
  source?: { repo?: string | null; commit?: string | null }
  files: Record<string, { sha256: string; bytes: number }>
}

export type Pack = {
  manifest: PackManifest
  profile: Profile
  components: { allowed: { name: string }[]; disallowed_raw_elements?: string[] } & Record<string, unknown>
  tokens: Record<string, any>
  patterns: unknown[]
  pagePatterns: PagePattern[]
  mappings: SlotMapping[]
}

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')
const packId = (files: PackManifest['files']) =>
  sha256(Object.keys(files).sort().map((name) => `${name}\0${files[name].sha256}\n`).join(''))

/** The manifest for a set of files (name -> text). Names are paths inside the pack, with forward slashes. */
export function makeManifest(files: Record<string, string>, meta: { name: string; version: string; source?: PackManifest['source'] }): PackManifest {
  const entries: PackManifest['files'] = {}
  for (const name of Object.keys(files).sort()) entries[name] = { sha256: sha256(files[name]), bytes: Buffer.byteLength(files[name]) }
  return { format: PACK_FORMAT, name: meta.name, version: meta.version, id: packId(entries), ...(meta.source ? { source: meta.source } : {}), files: entries }
}

/** Everything wrong with a pack: an unknown format, a missing, extra or changed file, or an id that does not match its files. Empty = sound. */
export function verifyPack(manifest: PackManifest, files: Record<string, string>): string[] {
  const problems: string[] = []
  if (manifest.format !== PACK_FORMAT) problems.push(`pack format ${manifest.format} is not one this checker reads (it reads format ${PACK_FORMAT}): update the checker`)
  for (const need of REQUIRED_FILES) if (!(need in manifest.files)) problems.push(`the pack has no ${need}`)
  for (const [name, want] of Object.entries(manifest.files)) {
    if (!(name in files)) problems.push(`${name} is listed in ${MANIFEST} but missing`)
    else if (sha256(files[name]) !== want.sha256) problems.push(`${name} has changed since the pack was made (checksum differs)`)
  }
  for (const name of Object.keys(files)) if (!(name in manifest.files)) problems.push(`${name} is in the pack folder but not in ${MANIFEST}`)
  if (packId(manifest.files) !== manifest.id) problems.push(`the pack id does not match its file list`)
  return problems
}

const listFiles = (dir: string, base = ''): string[] =>
  readdirSync(join(dir, base), { withFileTypes: true }).flatMap((e) => {
    const rel = base ? `${base}/${e.name}` : e.name
    return e.isDirectory() ? listFiles(dir, rel) : [rel]
  })

/** Reads every file of a pack folder except the manifest. */
export function readPackFiles(dir: string): Record<string, string> {
  return Object.fromEntries(listFiles(dir).filter((f) => f !== MANIFEST).sort().map((f) => [f, readFileSync(join(dir, f), 'utf8')]))
}

export class PackError extends Error {
  problems: string[]
  constructor(dir: string, problems: string[]) {
    super(`The rule pack in ${dir} cannot be used:\n${problems.map((p) => `  ${p}`).join('\n')}`)
    this.problems = problems
  }
}

/** Reads and verifies a pack folder. Throws PackError rather than check anything against a pack that is not exactly what was released. */
export function readPack(dir: string): Pack {
  const manifestFile = join(dir, MANIFEST)
  if (!existsSync(manifestFile)) throw new PackError(dir, [`no ${MANIFEST}: this is not a rule pack folder`])
  const manifest = JSON.parse(readFileSync(manifestFile, 'utf8')) as PackManifest
  const files = readPackFiles(dir)
  const problems = verifyPack(manifest, files)
  if (problems.length) throw new PackError(dir, problems)
  const json = (name: string) => JSON.parse(files[name])
  const folder = (name: string) => Object.keys(files).filter((f) => f.startsWith(`${name}/`) && f.endsWith('.json')).sort().map(json)
  const modeProblems = profileModeProblems(json('profile.json'))
  if (modeProblems.length) throw new PackError(dir, modeProblems)
  return { manifest, profile: json('profile.json'), components: json('components.json'), tokens: json('tokens.json'), patterns: folder('patterns'), pagePatterns: folder('page-patterns'), mappings: folder('mappings') }
}

/** A rule mode a profile cannot mean is refused, not read as the default: "warning" must not quietly become enforce, nor "enforced" warn. */
export function profileModeProblems(profile: Pick<Profile, 'rules' | 'defaultMode'>): string[] {
  const allowed = [...RULE_MODES, 'error']
  const problems: string[] = []
  if (profile.defaultMode !== undefined && !RULE_MODES.includes(profile.defaultMode)) problems.push(`profile.json: defaultMode "${profile.defaultMode}" is not one of ${RULE_MODES.join(', ')}`)
  for (const [rule, mode] of Object.entries(profile.rules ?? {})) {
    if (!allowed.includes(mode as string)) problems.push(`profile.json: rule ${rule} has mode "${mode}", not one of ${RULE_MODES.join(', ')}`)
  }
  return problems
}

/** The source-rule options a pack describes, with an app's own extra restrictions on top (it can restrict more, never allow more). */
export function optionsFromPack(pack: Pack, local: Parameters<typeof optionsFromProfile>[3] = {}): ValidateOptions {
  return optionsFromProfile(pack.profile, pack.components, pack.tokens, local)
}

/** What a pack's slot data says: its mappings checked against the starter slots and its own allowlist, its page patterns against the
 *  slots, and which slots it has not mapped yet. Works on the files before they are a pack, so a build can refuse bad data. */
export function slotReport(files: Record<string, string>): { problems: string[]; mapped: string[]; unmapped: string[]; withGaps: string[] } {
  const json = (name: string) => JSON.parse(files[name])
  const folder = (name: string) => Object.keys(files).filter((f) => f.startsWith(`${name}/`) && f.endsWith('.json')).sort().map((f) => ({ file: f, data: json(f) }))
  const profile = json('profile.json') as Profile
  const allowed = (json('components.json').allowed as { name: string }[]).map((a) => a.name)
  const mappings = folder('mappings')
  const r = checkMappings(mappings.map((m) => m.data as SlotMapping), STARTER_SLOTS, { package: profile.library.package, allowed })
  const problems = [...r.problems]
  for (const m of mappings) if (`mappings/${(m.data as SlotMapping).slot}.json` !== m.file) problems.push(`${m.file}: names the slot ${(m.data as SlotMapping).slot}; name the file after it`)
  for (const p of folder('page-patterns')) problems.push(...validatePattern(p.data as PagePattern, STARTER_SLOTS).map((x) => `${p.file}: ${x}`))
  const withGaps = mappings.filter((m) => (m.data as SlotMapping).gaps?.length).map((m) => (m.data as SlotMapping).slot)
  return { problems, mapped: r.mapped, unmapped: r.unmapped, withGaps }
}

/** The optional folders of JSON files a pack can carry. */
export const PACK_FOLDERS = ['patterns', 'page-patterns', 'mappings'] as const

/** A registry folder's pack files: the required files and the optional folders' *.json, as pack paths -> text. What a pack is built from. */
export function registryFiles(registryDir: string): Record<string, string> {
  const files: Record<string, string> = {}
  for (const name of REQUIRED_FILES) {
    const path = join(registryDir, name)
    if (!existsSync(path)) throw new PackError(registryDir, [`the registry has no ${name}`])
    files[name] = readFileSync(path, 'utf8')
  }
  for (const folder of PACK_FOLDERS) {
    const dir = join(registryDir, folder)
    if (existsSync(dir)) for (const f of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) files[`${folder}/${f}`] = readFileSync(join(dir, f), 'utf8')
  }
  return files
}

/** Writes a pack folder: the files and their manifest. */
export function writePack(dir: string, files: Record<string, string>, meta: Parameters<typeof makeManifest>[1]): PackManifest {
  const manifest = makeManifest(files, meta)
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true })
    writeFileSync(join(dir, name), text)
  }
  writeFileSync(join(dir, MANIFEST), JSON.stringify(manifest, null, 2) + '\n')
  return manifest
}
