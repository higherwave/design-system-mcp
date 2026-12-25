// The two things a repo does with Harmonic (step 3, task 5), with a repo token an owner made in Harmonic:
//
//   design-rules pull     download this workspace's rule pack (its design system's pack, with the modes set in Harmonic in the profile), verify it,
//                         and write it into the pack folder, to commit. The rules reach a repo as a committed copy: CI never fetches them.
//   design-rules report   run the check as `check` does, print it, and send the results (the --json output: rule ids, file paths, line numbers,
//                         modes and counts; never a message or a line of code) with where it ran. The exit code is the check's own: a failed
//                         send is reported and never changes it.
//
// Settings: HARMONIC_URL (or --url) is the Harmonic address; DESIGN_RULES_TOKEN is the repo token (a secret, never a flag, so it stays out of logs
// and shell history). Without a token, report only checks and says nothing was sent. In GitHub Actions the branch, commit and pull request come
// from the run; --branch, --commit and --pr set them anywhere else.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { verifyPack, writePack, type PackManifest } from '@higherwave/design-rules/pack'
import { loadAppConfig } from '@higherwave/design-rules/config'
import type { Result } from './cli.ts'

export type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string | FormData }) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>
type Env = Record<string, string | undefined>

export class HarmonicError extends Error {}

export function address(flags: Record<string, string | true>, env: Env): string {
  const url = (typeof flags.url === 'string' ? flags.url : env.HARMONIC_URL)?.replace(/\/+$/, '')
  if (!url) throw new HarmonicError('no Harmonic address: set HARMONIC_URL or pass --url')
  if (!/^https:\/\//.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url)) throw new HarmonicError('the Harmonic address must start with https://')
  return url
}

/** What Harmonic answered when it refused, in its own words when it gave them. */
export async function refusal(res: { status: number; text(): Promise<string> }): Promise<string> {
  const body = await res.text().catch(() => '')
  try {
    const msg = JSON.parse(body)?.error?.message
    if (typeof msg === 'string') return `${msg} (${res.status})`
  } catch { /* not JSON */ }
  return `Harmonic answered ${res.status}`
}

export async function pull(cwd: string, flags: Record<string, string | true>, env: Env, fetchFn: Fetch): Promise<Result> {
  const token = env.DESIGN_RULES_TOKEN
  if (!token) throw new HarmonicError('no repo token: set DESIGN_RULES_TOKEN (an owner makes one in Harmonic)')
  const url = address(flags, env)
  const { packDir } = loadAppConfig(cwd, { config: flags.config as string | undefined, pack: flags.pack as string | undefined })
  if (!packDir) throw new HarmonicError('no pack folder: pass --pack <dir> or set "pack" in design-rules.config.json (design-rules init does)')
  const res = await fetchFn(`${url}/api/v1/timbre/ci/pack`, { headers: { authorization: `Bearer ${token}` } })
  if (!res.ok) throw new HarmonicError(`could not download the pack: ${await refusal(res)}`)
  const got = JSON.parse(await res.text()) as { manifest: PackManifest; files: Record<string, string> }
  const problems = verifyPack(got.manifest, got.files)
  if (problems.length) throw new HarmonicError(`the downloaded pack is not sound, nothing was written:\n${problems.map((p) => `  ${p}`).join('\n')}`)
  // The pack folder becomes exactly what was downloaded: a mapping or pattern Harmonic dropped must not linger.
  if (existsSync(packDir)) rmSync(packDir, { recursive: true, force: true })
  const written = writePack(packDir, got.files, { name: got.manifest.name, version: got.manifest.version, ...(got.manifest.source ? { source: got.manifest.source } : {}) })
  if (written.id !== got.manifest.id) throw new HarmonicError('the pack written does not match the one downloaded')
  const profile = JSON.parse(got.files['profile.json'])
  const modes = Object.values((profile.rules ?? {}) as Record<string, string>)
  const count = (m: string) => modes.filter((x) => (m === 'enforce' ? x === 'enforce' || x === 'error' : x === m)).length
  return {
    code: 0,
    out: `Wrote ${got.manifest.name} ${got.manifest.version} (pack ${got.manifest.id.slice(0, 12)}): ${Object.keys(got.files).length} files.\nRules: ${count('enforce')} enforced, ${count('warn')} warned, ${count('off')} off.\nCommit the pack folder; CI checks against the committed copy.`,
  }
}

/** Where the run happened: flags first, then GitHub Actions' own settings and event. */
export function runInfo(flags: Record<string, string | true>, env: Env): { branch: string | null; commit: string | null; pullRequest: number | null } {
  let event: any = null
  try { if (env.GITHUB_EVENT_PATH) event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8')) } catch { /* no event file */ }
  const pr = typeof flags.pr === 'string' ? Number(flags.pr) : Number(event?.pull_request?.number ?? env.GITHUB_REF?.match(/^refs\/pull\/(\d+)\//)?.[1] ?? NaN)
  const commit = typeof flags.commit === 'string' ? flags.commit : event?.pull_request?.head?.sha ?? env.GITHUB_SHA ?? null
  const branch = typeof flags.branch === 'string' ? flags.branch : env.GITHUB_HEAD_REF || env.GITHUB_REF_NAME || null
  return { branch: branch || null, commit: commit && /^[0-9a-f]{7,64}$/.test(commit) ? commit : null, pullRequest: Number.isInteger(pr) && pr > 0 ? pr : null }
}

/** Sends one check's --json output. Answers a line to print; never throws for a failed send. */
export async function send(results: unknown, flags: Record<string, string | true>, env: Env, fetchFn: Fetch): Promise<string> {
  const token = env.DESIGN_RULES_TOKEN
  if (!token) return 'Results not sent to Harmonic: no DESIGN_RULES_TOKEN.'
  let url: string
  try { url = address(flags, env) } catch (err) { return `Results not sent to Harmonic: ${(err as Error).message}.` }
  try {
    const res = await fetchFn(`${url}/api/v1/timbre/ci/results`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ run: runInfo(flags, env), results }),
    })
    return res.ok ? 'Results sent to Harmonic.' : `Results not sent to Harmonic: ${await refusal(res)}.`
  } catch (err) {
    return `Results not sent to Harmonic: ${(err as Error).message}.`
  }
}

// ---- design-rules publish (Harmonic Current work, slice 4) ----------------------------------------------------------------------------------
//
//   design-rules publish <folder> --name "<design>"        a new design in Current work, from a built static folder (index.html at its top)
//   design-rules publish <folder>                          a new version of the design this project folder published to last
//   design-rules publish <folder> --design <id>            a new version of a design that is there already
//     --add-version <n>  the person's yes to adding version n to a design that is there already (a name belongs to one design, so without it
//                        publish stops and prints the question to ask them)
//     --source <folder>  also keep the page's source (React, styles, JSON, text) with the version, never served, for the handoff pull request
//     --note "<what changed>"  --harmonic-version <n> (default: the latest released)  --no-check (skip the rendered check)  --url <address>
//
// Settings: HARMONIC_URL (or --url) and HARMONIC_PUBLISH_TOKEN, a person's own publish token made in Harmonic under Current work (a secret, never
// a flag). The version is that person's. Harmonic scans the files for personal data and checks the page in its browser; both warn and never
// block, so the exit code is 0 once the version is up, whatever they found, and 2 when it could not be published.

export const PUBLISH_LIMIT_BYTES = 4 * 1024 * 1024
export const PUBLISH_LIMIT_FILES = 500
export const SOURCE_LIMIT_FILES = 300
export const SOURCE_LIMIT_BYTES = 1024 * 1024
/** The source files Harmonic keeps (text only); other files in the folder (images, lockfiles) are left out and said so. */
const SOURCE_EXT = new Set(['.tsx', '.ts', '.jsx', '.js', '.mjs', '.cjs', '.css', '.scss', '.json', '.md', '.html', '.svg', '.txt', '.yml', '.yaml'])
const SOURCE_SKIP_NAMES = new Set(['node_modules', 'dist', 'build', 'coverage', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock'])
const TYPES: Record<string, string> = {
  '.html': 'text/html', '.htm': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.map': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.txt': 'text/plain',
}
const KIND_WORDS: Record<string, [string, string]> = { email: ['email address', 'email addresses'], phone: ['phone number', 'phone numbers'], 'card-number': ['card number', 'card numbers'], secret: ['key or secret', 'keys or secrets'] }

/** The files of a built folder, as paths inside it. Hidden files and folders (.DS_Store, .git) are left out, as Harmonic would. */
export function folderFiles(dir: string): { path: string; bytes: number }[] {
  const out: { path: string; bytes: number }[] = []
  const walk = (d: string) => {
    for (const name of readdirSync(d).sort()) {
      if (name.startsWith('.')) continue
      const full = join(d, name)
      const st = statSync(full)
      if (st.isDirectory()) walk(full)
      else if (st.isFile()) out.push({ path: relative(dir, full).split(sep).join('/'), bytes: st.size })
    }
  }
  walk(dir)
  return out
}

/** A source folder's files: hidden files, dependencies, build output and lockfiles are never walked into. Returns what is kept and what is left out. */
export function sourceFiles(dir: string): { keep: { path: string; bytes: number }[]; left: string[] } {
  const keep: { path: string; bytes: number }[] = []
  const left: string[] = []
  const walk = (d: string) => {
    for (const name of readdirSync(d).sort()) {
      if (name.startsWith('.') || SOURCE_SKIP_NAMES.has(name)) continue
      const full = join(d, name)
      const st = statSync(full)
      if (st.isDirectory()) walk(full)
      else if (st.isFile()) {
        const path = relative(dir, full).split(sep).join('/')
        if (SOURCE_EXT.has(name.slice(name.lastIndexOf('.')).toLowerCase())) keep.push({ path, bytes: st.size })
        else left.push(path)
      }
    }
  }
  walk(dir)
  return { keep, left }
}

/** The project folder's memory of the design it publishes to. Holds no secret, so it is committed with the project. */
export const DESIGN_FILE = 'harmonic-design.json'
const sameName = (a: string, b: string) => a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase()

type Existing = { id: string; name: string; status: string; owner: { name: string } | null; versions: { number: number; uploadedBy: string | null; createdAt: string }[] }

function rememberedDesign(cwd: string, url: string): { id: string; name: string } | null {
  try {
    const got = JSON.parse(readFileSync(join(cwd, DESIGN_FILE), 'utf8')) as { url?: unknown; design?: unknown; name?: unknown }
    return got.url === url && typeof got.design === 'string' && /^[0-9a-f-]{36}$/i.test(got.design) ? { id: got.design, name: typeof got.name === 'string' ? got.name : '' } : null
  } catch {
    return null
  }
}

/** The design a publish would add to, or null for a new one. */
async function existingDesign(cwd: string, url: string, token: string, name: string, design: string, fetchFn: Fetch): Promise<{ design: Existing; how: 'name' | 'folder' | 'id' } | null> {
  const get = async (path: string) => {
    const res = await fetchFn(`${url}/api/v1/current-work/designs${path}`, { headers: { authorization: `Bearer ${token}` } })
    if (!res.ok) throw new HarmonicError(`not published: ${await refusal(res)}`)
    return JSON.parse(await res.text())
  }
  if (design) return { design: await get(`/${design}`) as Existing, how: 'id' }
  if (name) {
    const found = (await get(`?status=all&q=${encodeURIComponent(name.replace(/\s+/g, ' '))}`) as { designs: { id: string; name: string; versions: number; owner: { name: string } | null }[] }).designs.filter((d) => sameName(d.name, name))
    if (!found.length) return null
    // Only names taken before a name had to be its own.
    if (found.length > 1) throw new HarmonicError(`more than one design is named "${found[0].name}"; say which with --design <id>:\n${found.map((d) => `  ${d.id}  ${d.versions} versions, owner ${d.owner?.name ?? 'nobody'}`).join('\n')}`)
    return { design: await get(`/${found[0].id}`) as Existing, how: 'name' }
  }
  const last = rememberedDesign(cwd, url)
  if (!last) throw new HarmonicError('give --name "<design>" (this folder has not published one yet) or --design <id> of one already in Current work')
  const res = await fetchFn(`${url}/api/v1/current-work/designs/${last.id}`, { headers: { authorization: `Bearer ${token}` } })
  if (res.status === 404) throw new HarmonicError(`the design this folder published to${last.name ? ` ("${last.name}")` : ''} is no longer in Current work; give --name "<design>"`)
  if (!res.ok) throw new HarmonicError(`not published: ${await refusal(res)}`)
  return { design: JSON.parse(await res.text()) as Existing, how: 'folder' }
}

/** What to ask the person before a version is added: the design, whose it is, and where it stands. */
function askFirst(found: { design: Existing; how: 'name' | 'folder' | 'id' }, next: number): string {
  const d = found.design
  const last = d.versions[0]
  const when = new Date(last.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  const lead = { name: `"${d.name}" is already in Current work.`, folder: `This folder last published to "${d.name}".`, id: `That design is "${d.name}".` }[found.how]
  return [
    `Not published yet. ${lead}`,
    `  Owner: ${d.owner?.name ?? 'nobody'}. ${d.versions.length} ${d.versions.length === 1 ? 'version' : 'versions'}, the last uploaded ${when}${last.uploadedBy ? ` by ${last.uploadedBy}` : ''}.${d.status === 'set_aside' ? ' It is set aside.' : ''}`,
    `Ask the person: add this as version ${next} of "${d.name}" (owner ${d.owner?.name ?? 'nobody'})?`,
    `  Yes: run the same command again with --add-version ${next}`,
    '  No, it is a different design: run it with --name "<another name>"',
  ].join('\n')
}

type PublishedVersion = { id: string; number: number; dataFlags: { kind: string; path: string; count: number }[] | null }
type CheckAnswer = { score: number; errors: number; warnings: number; findings: { rule: string; severity: string; count: number; title?: string }[] }

export async function publish(cwd: string, folder: string | undefined, flags: Record<string, string | true>, env: Env, fetchFn: Fetch): Promise<{ code: 0 | 2; out: string }> {
  const token = env.HARMONIC_PUBLISH_TOKEN
  if (!token) throw new HarmonicError('no publish token: set HARMONIC_PUBLISH_TOKEN (make your own in Harmonic, under Current work)')
  const url = address(flags, env)
  if (!folder) throw new HarmonicError('say which folder to publish: design-rules publish <folder> --name "<design>"')
  const name = typeof flags.name === 'string' ? flags.name.trim() : ''
  let design = typeof flags.design === 'string' ? flags.design.trim() : ''
  if (name && design) throw new HarmonicError('give either --name "<design>" or --design <id> of one already in Current work, not both')
  if (name.length > 160) throw new HarmonicError('keep the name to 160 characters')
  if (design && !/^[0-9a-f-]{36}$/i.test(design)) throw new HarmonicError('--design takes the id from the design\'s address in Harmonic')
  const note = typeof flags.note === 'string' ? flags.note.trim() : ''
  if (note.length > 500) throw new HarmonicError('keep the note to 500 characters')
  const pin = typeof flags['harmonic-version'] === 'string' ? flags['harmonic-version'] : ''
  if (pin && !/^[1-9]\d*$/.test(pin)) throw new HarmonicError('--harmonic-version is the number of a released design system version')

  const dir = resolve(cwd, folder)
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new HarmonicError(`${folder} is not a folder`)
  const files = folderFiles(dir)
  if (!files.some((f) => f.path === 'index.html')) throw new HarmonicError(`${folder} needs an index.html at its top (publish the built folder, for example dist)`)
  const odd = files.filter((f) => !TYPES[f.path.slice(f.path.lastIndexOf('.')).toLowerCase()])
  if (odd.length) throw new HarmonicError(`only the files of a built web page can be published; not: ${odd.slice(0, 5).map((f) => f.path).join(', ')}${odd.length > 5 ? ` and ${odd.length - 5} more` : ''}`)
  const total = files.reduce((n, f) => n + f.bytes, 0)
  if (files.length > PUBLISH_LIMIT_FILES) throw new HarmonicError(`a version can hold up to ${PUBLISH_LIMIT_FILES} files; this folder has ${files.length}`)
  if (total > PUBLISH_LIMIT_BYTES) throw new HarmonicError(`a version can be up to 4 MB; this folder is ${(total / 1024 / 1024).toFixed(1)} MB`)

  // The source folder (optional): kept with the version for the handoff pull request, never served.
  let source: { keep: { path: string; bytes: number }[]; left: string[] } | null = null
  let sourceDir = ''
  const sourceFlag = typeof flags.source === 'string' ? flags.source : ''
  if (flags.source !== undefined) {
    if (!sourceFlag) throw new HarmonicError('--source takes the page\'s source folder, for example --source src')
    sourceDir = resolve(cwd, sourceFlag)
    if (!existsSync(sourceDir) || !statSync(sourceDir).isDirectory()) throw new HarmonicError(`${sourceFlag} is not a folder`)
    source = sourceFiles(sourceDir)
    const sourceTotal = source.keep.reduce((n, f) => n + f.bytes, 0)
    if (!source.keep.length) throw new HarmonicError(`${sourceFlag} has no source files Harmonic keeps (TypeScript, JavaScript, styles, JSON, Markdown, HTML, SVG, text)`)
    if (source.keep.length > SOURCE_LIMIT_FILES) throw new HarmonicError(`the source can hold up to ${SOURCE_LIMIT_FILES} files; ${sourceFlag} has ${source.keep.length}`)
    if (sourceTotal > SOURCE_LIMIT_BYTES) throw new HarmonicError(`the source can be up to 1 MB; ${sourceFlag} is ${(sourceTotal / 1024 / 1024).toFixed(1)} MB`)
    if (total + sourceTotal > PUBLISH_LIMIT_BYTES) throw new HarmonicError(`a version can be up to 4 MB, source included; this is ${((total + sourceTotal) / 1024 / 1024).toFixed(1)} MB`)
  }

  // A version added to a design that is there already waits for the person's yes, tied to the number they were asked about.
  const found = await existingDesign(cwd, url, token, name, design, fetchFn)
  if (found) {
    const next = found.design.versions[0].number + 1
    if (flags['add-version'] !== String(next)) return { code: 2, out: askFirst(found, next) }
    design = found.design.id
  }

  const form = new FormData()
  if (!design) form.append('name', name)
  if (note) form.append('note', note)
  if (pin) form.append('harmonic_version', pin)
  for (const f of files) {
    const type = TYPES[f.path.slice(f.path.lastIndexOf('.')).toLowerCase()]
    form.append(`file:${f.path}`, new Blob([readFileSync(join(dir, f.path))], { type }), f.path.split('/').pop())
  }
  if (source) for (const f of source.keep) form.append(`source:${f.path}`, new Blob([readFileSync(join(sourceDir, f.path))], { type: 'text/plain' }), f.path.split('/').pop())
  const lines = ['Current work is for sample content. Do not publish customer or confidential data.']
  const res = await fetchFn(`${url}/api/v1/current-work/designs${design ? `/${design}/versions` : ''}`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form })
  if (!res.ok) throw new HarmonicError(`not published: ${await refusal(res)}`)
  const got = JSON.parse(await res.text()) as { design: { id: string; name: string; versions: PublishedVersion[] }; skipped: string[] }
  const v = got.design.versions[0]
  lines.push(`Published ${got.design.name}, version ${v.number} (${files.length} files, ${(total / 1024).toFixed(0)} KB).`)
  if (source) lines.push(`Source: ${source.keep.length} ${source.keep.length === 1 ? 'file' : 'files'}, ${(source.keep.reduce((n, f) => n + f.bytes, 0) / 1024).toFixed(0)} KB, kept with the version (never served).${source.left.length ? ` Not kept: ${source.left.slice(0, 5).join(', ')}${source.left.length > 5 ? ` and ${source.left.length - 5} more` : ''}.` : ''}`)
  if (got.skipped?.length) lines.push(`Left out: ${got.skipped.join(', ')}.`)
  for (const f of v.dataFlags ?? []) {
    const [one, many] = KIND_WORDS[f.kind] ?? [f.kind, f.kind]
    lines.push(`Warning: ${f.count} ${f.count === 1 ? one : many} in ${f.path}. Replace with sample content before you share it.`)
  }

  if (flags['no-check'] !== true) {
    const c = await fetchFn(`${url}/api/v1/current-work/versions/${v.id}/check`, { method: 'POST', headers: { authorization: `Bearer ${token}` } })
    if (c.ok) {
      const r = JSON.parse(await c.text()) as CheckAnswer
      lines.push(`Check: score ${r.score}, ${r.errors} ${r.errors === 1 ? 'error' : 'errors'}, ${r.warnings} ${r.warnings === 1 ? 'warning' : 'warnings'}.`)
      for (const f of r.findings.filter((x) => x.severity !== 'pass').slice(0, 8)) lines.push(`  ${f.severity}  ${f.title ?? f.rule}${f.count > 1 ? ` (${f.count})` : ''}`)
      if (r.errors) lines.push('Fix the errors before review; moving it to review with errors asks for a confirmation.')
    } else {
      lines.push(`Not checked: ${await refusal(c)}. Check it from its page in Harmonic.`)
    }
  }
  lines.push(`Open it: ${url}/timbre/work/${got.design.id}`)
  try {
    writeFileSync(join(cwd, DESIGN_FILE), `${JSON.stringify({ url, design: got.design.id, name: got.design.name }, null, 2)}\n`)
    lines.push(`This folder now publishes to "${got.design.name}" (${DESIGN_FILE}; commit it with the project). Next version: design-rules publish ${folder} --note "<what changed>"`)
  } catch {
    lines.push(`Next version: design-rules publish ${folder} --design ${got.design.id} --note "<what changed>"`)
  }
  return { code: 0, out: lines.join('\n') }
}


// ---- design-rules handoff (Current work, slice 9b) ----
// Runs in the customer's repo, as the person: their git, their GitHub login (`gh`). Harmonic only hands over the files of a final version and
// is told afterwards which branch and pull request they went into.

/** Runs a program (git, gh) in a folder. Injected in tests. */
export type Exec = (cmd: string, args: string[], cwd: string) => { code: number; out: string }
export const realExec: Exec = (cmd, args, cwd) => {
  try {
    return { code: 0, out: execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }
  } catch (e) {
    const err = e as { status?: number; code?: string; stdout?: string; stderr?: string }
    return { code: typeof err.status === 'number' ? err.status : 127, out: `${err.stdout ?? ''}${err.stderr ?? ''}` }
  }
}

type Bundle = {
  design: { id: string; name: string }
  version: { id: string; number: number; harmonicVersion: number | null; note: string | null }
  check: { score: number; errors: number; warnings: number } | null
  requirements: { title: string }[]
  files: { path: string; base64: string }[]
  source: { path: string; base64: string }[]
}

const safePath = (p: string) => !!p && !p.startsWith('/') && !p.includes('\\') && !p.split('/').some((x) => x === '..' || x === '' || x === '.')
const slugOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'design'

function handoffReadme(b: Bundle, url: string): string {
  const lines = [
    `# ${b.design.name}, version ${b.version.number}`,
    '',
    'A design handed off from Harmonic. It is a starting point for the engineers who build it, not production code.',
    '',
    `- Design in Harmonic: ${url}/timbre/work/versions/${b.version.id}`,
    `- Design system version: ${b.version.harmonicVersion ?? 'not pinned'}`,
    b.check ? `- Design check: score ${b.check.score}, ${b.check.errors} ${b.check.errors === 1 ? 'error' : 'errors'}, ${b.check.warnings} ${b.check.warnings === 1 ? 'warning' : 'warnings'}` : '- Design check: not run',
    ...(b.version.note ? [`- Note from the designer: ${b.version.note}`] : []),
    '',
    '## What is here',
    '',
    '- `source/`: the page\'s React source, as the designer wrote it.',
    '- `built/`: the built page, to open in a browser and compare with.',
  ]
  if (b.requirements.length) lines.push('', '## Requirements this design answers', '', ...b.requirements.map((r) => `- ${r.title}`))
  lines.push('', 'The design was made with sample content: replace it with real data and the real services when you build it.', '')
  return lines.join('\n')
}

export async function handoff(cwd: string, versionId: string | undefined, flags: Record<string, string | true>, env: Env, fetchFn: Fetch, exec: Exec = realExec): Promise<{ code: 0 | 2; out: string }> {
  const token = env.HARMONIC_PUBLISH_TOKEN
  if (!token) throw new HarmonicError('no publish token: set HARMONIC_PUBLISH_TOKEN (make your own in Harmonic, under Current work)')
  const url = address(flags, env)
  if (!versionId || !/^[0-9a-f-]{36}$/i.test(versionId)) throw new HarmonicError('say which version: design-rules handoff <version id> (the Hand off button on the version in Harmonic shows the command)')
  const top = exec('git', ['rev-parse', '--show-toplevel'], cwd)
  if (top.code !== 0) throw new HarmonicError('run this inside the git repository the design is handed off to')
  const root = top.out.trim()

  const res = await fetchFn(`${url}/api/v1/current-work/versions/${versionId}/handoff`, { headers: { authorization: `Bearer ${token}` } })
  if (!res.ok) throw new HarmonicError(`not handed off: ${await refusal(res)}`)
  const b = JSON.parse(await res.text()) as Bundle
  const bad = [...b.files, ...b.source].find((f) => !safePath(f.path))
  if (bad) throw new HarmonicError(`Harmonic sent a file path that is not safe to write (${bad.path}); nothing was written`)

  const slug = slugOf(b.design.name)
  const dirFlag = typeof flags.dir === 'string' ? flags.dir.replace(/^\.?\/+|\/+$/g, '') : `design/${slug}-v${b.version.number}`
  if (!safePath(dirFlag)) throw new HarmonicError('--dir must be a folder inside the repository, for example design/approval-chain')
  const branch = typeof flags.branch === 'string' ? flags.branch : `harmonic/${slug}-v${b.version.number}`
  if (exec('git', ['check-ref-format', '--branch', branch], root).code !== 0) throw new HarmonicError(`${branch} is not a usable branch name`)
  if (exec('git', ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`], root).code === 0) throw new HarmonicError(`the branch ${branch} already exists here; pick another with --branch`)
  const target = join(root, dirFlag)
  if (existsSync(target)) throw new HarmonicError(`${dirFlag} already exists in this repository; pick another folder with --dir`)

  const back = exec('git', ['rev-parse', '--abbrev-ref', 'HEAD'], root).out.trim()
  const from = back === 'HEAD' ? exec('git', ['rev-parse', 'HEAD'], root).out.trim() : back
  const must = (r: { code: number; out: string }, what: string) => { if (r.code !== 0) throw new HarmonicError(`${what} failed: ${r.out.trim().split('\n').slice(-3).join(' ')}`) }
  must(exec('git', ['switch', '-c', branch], root), 'creating the branch')
  const lines: string[] = []
  try {
    const put = (rel: string, body: Buffer | string) => { const f = join(target, rel); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, body) }
    for (const f of b.source) put(`source/${f.path}`, Buffer.from(f.base64, 'base64'))
    for (const f of b.files) put(`built/${f.path}`, Buffer.from(f.base64, 'base64'))
    const readme = handoffReadme(b, url)
    put('README.md', readme)
    must(exec('git', ['add', '--', dirFlag], root), 'staging the files')
    const message = `Hand off ${b.design.name}, version ${b.version.number}, from Harmonic`
    must(exec('git', ['commit', '-m', message, '--', dirFlag], root), 'committing')
    lines.push(`Wrote ${b.source.length} source ${b.source.length === 1 ? 'file' : 'files'} and ${b.files.length} built ${b.files.length === 1 ? 'file' : 'files'} to ${dirFlag}/ on the branch ${branch}.`)
    if (!b.source.length) lines.push('This version has no source (it was published without --source): the built page only.')

    const push = exec('git', ['push', '-u', 'origin', branch], root)
    let pr: string | null = null
    if (push.code !== 0) {
      lines.push(`Not pushed (${push.out.trim().split('\n').slice(-1)[0] || 'git push failed'}). The commit is on the branch ${branch}; push it with your own login.`)
    } else {
      lines.push(`Pushed ${branch}.`)
      if (flags['no-pr'] !== true) {
        const args = ['pr', 'create', '--head', branch, '--title', message, '--body', readme, ...(flags.draft === true ? ['--draft'] : []), ...(typeof flags.base === 'string' ? ['--base', flags.base] : [])]
        const made = exec('gh', args, root)
        const found = made.out.match(/https:\/\/\S+\/pull\/\d+/)
        if (made.code === 0 && found) { pr = found[0]; lines.push(`Opened the pull request: ${pr}`) }
        else lines.push(`Could not open the pull request (${made.code === 127 ? 'the GitHub command line, gh, is not installed' : made.out.trim().split('\n').slice(-1)[0] || 'gh failed'}). Open one from ${branch} on GitHub.`)
      }
    }
    // Tell Harmonic where it went. A failure here never undoes the handoff.
    const told = await fetchFn(`${url}/api/v1/current-work/versions/${versionId}/handoffs`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ branch, ...(pr ? { pullRequest: pr } : {}), pushed: push.code === 0 }) }).catch(() => null)
    lines.push(told?.ok ? 'Harmonic has recorded the handoff.' : 'Harmonic could not be told about the handoff; it is still in your repository.')
    return { code: push.code === 0 ? 0 : 2, out: lines.join('\n') }
  } finally {
    exec('git', ['switch', from.length ? from : '-'], root)
  }
}
