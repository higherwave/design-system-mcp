// The design rules on the command line. Every command reads a rule pack (verified: a changed or incomplete pack is refused) and applies
// @higherwave/design-rules, so the terminal, CI and the MCP servers give the same answers.
//
//   design-rules check [paths...]      page source (.tsx .jsx .scss .css .html) under the paths, default "src"
//   design-rules tokens [theme.scss]   the pack's token registry against the stylesheet that defines the tokens
//   design-rules contrast [theme.scss] the pack's colour pairs against that stylesheet
//   design-rules pack                  verify the pack and say what it is
//
// Options: --pack <dir> (the pack folder), --config <file> (default design-rules.config.json), --json (results only: rule, file, line
// numbers and counts; never a line of the code, so the output can leave the machine). Exit code 0 = pass, 1 = a rule failed,
// 2 = the command could not run (bad arguments, no pack, a pack that fails verification).
//
// design-rules.config.json, at the app's root (paths in it are relative to it), all optional:
//   pack        the pack folder, when --pack is not given
//   include     folders or files to check, when no paths are given (default ["src"])
//   exclude     files to skip, such as the stylesheets that define the tokens (hex values are allowed there)
//   extensions  which files to check (default [".tsx", ".jsx", ".scss", ".css", ".html"])
//   theme       the stylesheet for tokens and contrast, when none is given
//   restricted  this app's own restricted components, on top of the pack's profile (it can restrict more, never allow more)
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, extname, join, relative, resolve, sep } from 'node:path'
import { checkContrast, checkTokens, validatePage, type Violation } from '@higherwave/design-rules'
import { optionsFromPack, PackError, readPack, type Pack } from '@higherwave/design-rules/pack'

export const DEFAULT_CONFIG = 'design-rules.config.json'
export const DEFAULT_EXTENSIONS = ['.tsx', '.jsx', '.scss', '.css', '.html']

export type Config = {
  pack?: string
  include?: string[]
  exclude?: string[]
  extensions?: string[]
  theme?: string
  restricted?: { name: string; reason: string; instead?: string }[]
}

/** One rule that failed in one file: what crosses a boundary when results are reported. No code, no message (messages quote the code). */
export type Finding = { rule: string; file: string; lines: number[]; count: number }

export type Result = { code: 0 | 1 | 2; out: string }

class UsageError extends Error {}

const USAGE = `Usage: design-rules <check|tokens|contrast|pack> [args] [--pack <dir>] [--config <file>] [--json]
  check [paths...]       page source under the paths (default: config "include", else src)
  tokens [theme.scss]    the token registry against the stylesheet (default: config "theme")
  contrast [theme.scss]  the colour pairs against the stylesheet (default: config "theme")
  pack                   verify the pack and print what it is`

function parseArgs(argv: string[]) {
  const flags: Record<string, string | true> = {}
  const rest: string[] = []
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--json' || a === '--help' || a === '-h') flags[a.replace(/^-+/, '')] = true
    else if (a === '--pack' || a === '--config') {
      if (!argv[i + 1] || argv[i + 1].startsWith('--')) throw new UsageError(`${a} needs a value`)
      flags[a.slice(2)] = argv[++i]
    } else if (a.startsWith('--')) throw new UsageError(`unknown option ${a}`)
    else rest.push(a)
  }
  return { flags, command: rest[0], args: rest.slice(1) }
}

/** The violation's count: rules that say "Found N" mean N matches; otherwise one per line it names, at least one. */
export function countOf(v: Violation): number {
  const n = v.message.match(/^Found (\d+)/)?.[1]
  return n ? Number(n) : Math.max(1, v.lines?.length ?? 0)
}

const toPosix = (p: string) => p.split(sep).join('/')

function walk(path: string): string[] {
  if (!existsSync(path)) throw new UsageError(`${path} does not exist`)
  if (!statSync(path).isDirectory()) return [path]
  return readdirSync(path).sort().flatMap((name) => (name === 'node_modules' || name.startsWith('.') ? [] : walk(join(path, name))))
}

/** Runs one command. Never exits the process and never prints: the caller does both, so it can be tested and embedded. */
export function run(argv: string[], cwd = process.cwd()): Result {
  let json = false
  try {
    const { flags, command, args } = parseArgs(argv)
    json = flags.json === true
    if (flags.help || !command) return { code: flags.help ? 0 : 2, out: USAGE }

    const configFile = resolve(cwd, typeof flags.config === 'string' ? flags.config : DEFAULT_CONFIG)
    if (typeof flags.config === 'string' && !existsSync(configFile)) throw new UsageError(`no config file at ${configFile}`)
    const config: Config = existsSync(configFile) ? JSON.parse(readFileSync(configFile, 'utf8')) : {}
    // Paths in the config are relative to it; paths on the command line are relative to where the command runs.
    const root = existsSync(configFile) ? dirname(configFile) : cwd
    const packDir = typeof flags.pack === 'string' ? resolve(cwd, flags.pack) : config.pack ? resolve(root, config.pack) : undefined
    if (!packDir) throw new UsageError('no rule pack: pass --pack <dir> or set "pack" in design-rules.config.json')
    const pack = readPack(packDir)
    const about = { name: pack.manifest.name, version: pack.manifest.version, id: pack.manifest.id }
    const header = `Rules: ${about.name} ${about.version} (pack ${about.id.slice(0, 12)})\n`

    if (command === 'pack') {
      const m = pack.manifest
      if (json) return { code: 0, out: JSON.stringify({ pack: about, source: m.source ?? null, files: Object.keys(m.files).length, patterns: pack.patterns.length }, null, 2) }
      const src = m.source?.repo ? `\nFrom ${m.source.repo}${m.source.commit ? ` @ ${m.source.commit.slice(0, 7)}` : ''}` : ''
      return { code: 0, out: `${header}${Object.keys(m.files).length} files, ${pack.patterns.length} patterns, verified${src}` }
    }

    if (command === 'check') return check(pack, config, root, cwd, args, json, about, header)

    if (command === 'tokens' || command === 'contrast') {
      if (args.length > 1) throw new UsageError(`${command} takes one stylesheet`)
      const theme = args[0] ? resolve(cwd, args[0]) : config.theme ? resolve(root, config.theme) : undefined
      if (!theme) throw new UsageError(`${command} needs a stylesheet: design-rules ${command} <theme.scss>, or set "theme" in design-rules.config.json`)
      if (!existsSync(theme)) throw new UsageError(`${theme} does not exist`)
      const scss = readFileSync(theme, 'utf8')
      const file = toPosix(relative(cwd, theme))
      if (command === 'tokens') {
        const r = checkTokens(scss, pack.tokens, pack.profile)
        // Problems name tokens and their colour values (design-system data the registry holds too), never other lines of the stylesheet.
        if (json) return { code: r.ok ? 0 : 1, out: JSON.stringify({ pack: about, file, ok: r.ok, named: r.named, mapped: r.mapped, problems: r.problems }, null, 2) }
        const out = r.ok ? `${header}${file}: all ${r.named} named tokens defined, ${r.mapped} prototype mappings agree` : `${header}${file}:\n${r.problems.map((p) => `  ${p}`).join('\n')}`
        return { code: r.ok ? 0 : 1, out }
      }
      const r = checkContrast(scss, pack.tokens, pack.profile)
      if (json) return { code: r.ok ? 0 : 1, out: JSON.stringify({ pack: about, file, ok: r.ok, passing: r.passing, total: r.total, known: r.known.length, problems: r.problems }, null, 2) }
      const known = r.known.length ? `\nKnown and accepted (${r.known.length}):\n${r.known.map((k) => `  ${k}`).join('\n')}` : ''
      const out = r.ok ? `${header}${file}: ${r.passing} of ${r.total} pairs pass${known}` : `${header}${file}:\n${r.problems.map((p) => `  ${p}`).join('\n')}${known}`
      return { code: r.ok ? 0 : 1, out }
    }

    throw new UsageError(`unknown command "${command}"`)
  } catch (e) {
    if (e instanceof PackError || e instanceof UsageError || e instanceof SyntaxError) {
      const problems = e instanceof PackError ? e.problems : [e.message]
      if (json) return { code: 2, out: JSON.stringify({ error: problems }, null, 2) }
      return { code: 2, out: e instanceof UsageError ? `design-rules: ${e.message}\n\n${USAGE}` : `design-rules: ${e.message}` }
    }
    throw e
  }
}

function check(pack: Pack, config: Config, root: string, cwd: string, args: string[], json: boolean, about: object, header: string): Result {
  const targets = args.length ? args.map((a) => resolve(cwd, a)) : (config.include ?? ['src']).map((p) => resolve(root, p))
  const extensions = new Set((config.extensions ?? DEFAULT_EXTENSIONS).map((e) => e.toLowerCase()))
  const exclude = new Set((config.exclude ?? []).map((p) => resolve(root, p)))
  const files = [...new Set(targets.flatMap(walk))]
    .filter((p) => extensions.has(extname(p).toLowerCase()) && !exclude.has(p))
    .map((p) => ({ abs: p, file: toPosix(relative(cwd, p)) }))
    .sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0))
  if (!files.length) throw new UsageError(`no files to check under ${targets.map((t) => toPosix(relative(cwd, t)) || '.').join(', ')}`)

  const options = optionsFromPack(pack, { restricted: config.restricted ?? [] })
  const lines: string[] = []
  const findings: Finding[] = []
  let failed = 0
  for (const { abs, file } of files) {
    const r = validatePage(readFileSync(abs, 'utf8'), options)
    if (r.pass) { lines.push(`  pass  ${file}`); continue }
    failed++
    lines.push(`  FAIL  ${file}`)
    for (const v of r.violations) {
      findings.push({ rule: v.rule, file, lines: v.lines ?? [], count: countOf(v) })
      lines.push(`          ${v.rule} (lines ${v.lines?.join(', ')}): ${v.message}`)
    }
  }
  const code = failed ? 1 : 0
  if (json) {
    const byRule: Record<string, number> = {}
    for (const f of findings) byRule[f.rule] = (byRule[f.rule] ?? 0) + f.count
    return { code, out: JSON.stringify({ pack: about, files: files.length, passed: files.length - failed, failed, byRule, findings }, null, 2) }
  }
  return { code, out: `${header}\n${lines.join('\n')}\n\n${files.length - failed} of ${files.length} files pass` }
}
