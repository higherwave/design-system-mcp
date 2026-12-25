// Token import: reads a design system's tokens, as DTCG JSON, CSS custom properties (CSS or SCSS) or a Tailwind v4 @theme, into the core
// tokens (coreTokens.ts), so the rest of Harmonic sees one vocabulary whatever the system calls things.
//
// How a core token is found, in order:
//   0. set       the design-system owner gave the value itself (options.set): what a system says by convention, not in a token, such as
//                Carbon's square corners (radius 0)
//   1. mapped    the design-system owner named the source token for it (options.map)
//   2. found     a source token goes by one of its usual names, in shadcn, Carbon, Tailwind or Material words (CANDIDATES); a colour is only
//                taken if text stays readable on it (a "muted" that is really a text colour is passed over for the next candidate)
//   3. derived   from a core token already found (a missing secondary-foreground is the foreground)
//   4. default   the core default, said so in the result
// Several files can be read together (a stylesheet and the file that points another system's names at it); later definitions win.
//
// Nothing here runs a team's code: a Tailwind v3 config is JavaScript, so it is refused with the way to read it on the team's machine.
// Deterministic: the same files give the same result.
import { flatten, parseColor } from './color.ts'
import { contrastRatio } from './contrast.ts'
import { CORE_TOKENS, type CoreToken } from './coreTokens.ts'

export type TokenSource = { name: string; text: string }
export type TokenFormat = 'dtcg' | 'css' | 'tailwind'
export type CoreValue = { value: string; how: 'set' | 'mapped' | 'found' | 'derived' | 'default'; from: string | null; note?: string }
export type TokenImport = {
  formats: TokenFormat[]
  /** How many tokens the sources define. */
  read: number
  core: Record<string, CoreValue>
  /** What stops the import being used as it is (an unreadable file, a mapped token that is missing). Empty = usable with no hand fixes. */
  problems: string[]
  /** What a person should know but need not fix (defaults used, a dark theme left out, a translucent colour flattened). */
  notes: string[]
  /** The dark theme's colours, only those the sources set for it (a .dark block, a dark media query). Empty when the sources have none. */
  dark: Record<string, CoreValue>
}

/** Usual names for each core token, most specific first. Matched against source names after their prefix (--cds-, --at-, color.) is set aside. */
export const CANDIDATES: Record<string, string[]> = {
  background: ['background', 'bg', 'surface'],
  foreground: ['foreground', 'text-primary', 'on-background', 'text', 'ink'],
  primary: ['primary', 'interactive', 'button-primary', 'background-brand', 'brand'],
  'primary-foreground': ['primary-foreground', 'on-primary', 'text-on-color'],
  secondary: ['secondary', 'layer-01', 'layer', 'surface-variant'],
  'secondary-foreground': ['secondary-foreground', 'on-secondary'],
  muted: ['muted', 'layer-01', 'layer', 'surface-soft', 'surface-variant'],
  'muted-foreground': ['muted-foreground', 'text-secondary', 'on-surface-variant'],
  accent: ['accent', 'layer-hover-01', 'layer-hover', 'background-hover', 'surface-hover'],
  'accent-foreground': ['accent-foreground', 'on-accent'],
  destructive: ['destructive', 'danger', 'error', 'support-error', 'button-danger-primary'],
  'destructive-foreground': ['destructive-foreground', 'on-error', 'on-danger'],
  border: ['border', 'border-subtle-01', 'border-subtle', 'outline-variant', 'hairline'],
  'input-border': ['input', 'input-border', 'border-strong-01', 'border-strong', 'outline'],
  ring: ['ring', 'focus', 'focus-ring'],
  link: ['link', 'link-primary', 'link-01', 'text-link', 'hyperlink'],
  'font-sans': ['font-sans', 'font-family-sans', 'font-family-sans-serif', 'font-text', 'font-body', 'font-family'],
  radius: ['radius', 'radius-md', 'border-radius', 'radius-lg'],
  'font-size-base': ['font-size-base', 'text-base', 'body-font-size', 'font-size-md'],
  'spacing-base': ['spacing', 'spacing-base', 'space-unit', 'spacing-02', 'space-xxs'],
  'type-scale': ['type-scale', 'font-scale'],
  density: ['density'],
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((n) => [`chart-${n}`, [`chart-${n}`, `chart-categorical-${n}`, `categorical-${n}`, `data-viz-${n}`, `viz-${n}`, `series-${n}`]])),
  'chart-sequential-low': ['chart-sequential-low', 'sequential-low', 'chart-sequential-1'],
  'chart-sequential-high': ['chart-sequential-high', 'sequential-high'],
  'chart-diverging-negative': ['chart-diverging-negative', 'diverging-negative', 'chart-diverging-low'],
  'chart-diverging-neutral': ['chart-diverging-neutral', 'diverging-neutral', 'chart-diverging-mid', 'diverging-mid'],
  'chart-diverging-positive': ['chart-diverging-positive', 'diverging-positive', 'chart-diverging-high'],
  'status-good': ['status-good', 'status-success', 'support-success', 'success', 'positive'],
  'status-warning': ['status-warning', 'support-warning', 'warning', 'caution'],
  'status-bad': ['status-bad', 'status-error', 'support-error', 'danger', 'critical'],
}

/** When nothing goes by a usual name: which core token stands in. */
const DERIVED: Record<string, string> = {
  'secondary-foreground': 'foreground', 'accent-foreground': 'foreground', 'destructive-foreground': 'primary-foreground',
  secondary: 'muted', muted: 'secondary', accent: 'muted', 'input-border': 'border', ring: 'primary', link: 'primary', border: 'input-border',
  'status-bad': 'destructive',
}

/** A surface must keep the foreground readable on it, and a secondary text colour readable on the background; a candidate that does not is the wrong kind of token. */
const READABLE: Record<string, { against: string; min: number }> = {
  secondary: { against: 'foreground', min: 3 }, muted: { against: 'foreground', min: 3 }, accent: { against: 'foreground', min: 3 },
  'muted-foreground': { against: 'background', min: 3 }, foreground: { against: 'background', min: 3 }, link: { against: 'background', min: 3 },
}

/** Prefixes set aside before matching names; a prefix most of a file's tokens share is set aside too. */
const KNOWN_PREFIXES = ['cds', 'color', 'colors', 'tw', 'sys-color', 'md-sys-color', 'ref']

/** Which reader a file needs, or a problem when it is one Harmonic will not read. */
export function detectFormat(source: TokenSource): TokenFormat | { problem: string } {
  const name = source.name.toLowerCase()
  if (/\.(c|m)?(js|ts)$/.test(name)) return { problem: `${source.name} is JavaScript (a Tailwind v3 config?). Harmonic never runs a team's code: read it on your own machine and import the result, or export the theme as CSS variables or DTCG JSON.` }
  if (name.endsWith('.json')) return 'dtcg'
  if (/@theme\b/.test(source.text)) return 'tailwind'
  if (/\.(s?css|less)$/.test(name) || /--[a-z0-9-]+\s*:/i.test(source.text)) return 'css'
  return { problem: `${source.name}: not DTCG JSON, CSS variables or a Tailwind v4 @theme` }
}

type Raw = { name: string; value: string; file: string; dark?: boolean }

/** Custom properties from a stylesheet: those in :root, html, :host, @theme and SCSS mixins. A dark block (.dark, [data-theme=dark], a dark media query) is read apart, as the dark theme. */
function readCss(source: TokenSource, notes: string[]): Raw[] {
  const text = source.text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:"'])\/\/[^\n]*/g, '$1')
  const out: Raw[] = []
  const stack: { selector: string; read: boolean; dark: boolean }[] = []
  let buffer = ''
  const alternates = new Set<string>()
  void alternates
  for (const ch of text) {
    if (ch === '{') {
      const selector = buffer.trim().split(/[;}]/).pop()!.trim()
      const themeBlock = /^(:root|html|:host|body)\b|^@theme\b|^@mixin\b|^:root\s*,/.test(selector)
      const alternate = /\bdark\b/i.test(selector) // .dark, [data-theme='dark'], (prefers-color-scheme: dark)
      const inDark = alternate || stack.some((x) => x.dark)
      // Dark values live in .dark / [data-theme=dark] blocks, or in :root inside a dark media query.
      const darkRead = inDark && (alternate ? !/^@media/.test(selector) : themeBlock) && !/^@media/.test(selector)
      if (alternate) alternates.add(selector.replace(/\s+/g, ' '))
      stack.push({ selector, read: inDark ? darkRead : themeBlock, dark: inDark })
      buffer = ''
    } else if (ch === '}') {
      flushDecls(buffer, stack[stack.length - 1]?.read ?? false, stack[stack.length - 1]?.dark ?? false)
      stack.pop()
      buffer = ''
    } else if (ch === ';') {
      flushDecls(buffer + ';', stack[stack.length - 1]?.read ?? false, stack[stack.length - 1]?.dark ?? false)
      buffer = ''
    } else buffer += ch
  }
  function flushDecls(chunk: string, read: boolean, dark: boolean) {
    if (!read) return
    const m = chunk.trim().match(/^(--[A-Za-z0-9_-]+)\s*:\s*([\s\S]*?);?$/)
    if (m) out.push({ name: m[1].slice(2), value: m[2].trim().replace(/\s+/g, ' '), file: source.name, ...(dark ? { dark: true } : {}) })
  }
  return out
}

/** Tokens from DTCG JSON: groups nest, $type is inherited, {group.token} is an alias. */
function readDtcg(source: TokenSource, problems: string[]): Raw[] {
  let json: unknown
  try { json = JSON.parse(source.text) } catch (e) { problems.push(`${source.name} is not valid JSON: ${(e as Error).message}`); return [] }
  const out: Raw[] = []
  const walk = (node: any, path: string[], type: string | undefined) => {
    if (!node || typeof node !== 'object') return
    const t = node.$type ?? type
    if ('$value' in node) { out.push({ name: path.join('-'), value: dtcgValue(node.$value, t, path), file: source.name }); return }
    for (const [k, v] of Object.entries(node)) if (!k.startsWith('$')) walk(v, [...path, k], t)
  }
  walk(json, [], undefined)
  return out
}

function dtcgValue(v: any, type: string | undefined, path: string[]): string {
  if (typeof v === 'string') {
    const alias = v.match(/^\{([^}]+)\}$/)
    return alias ? `var(--${alias[1].split('.').join('-')})` : v
  }
  if (typeof v === 'number') return type === 'dimension' ? `${v}px` : String(v)
  if (Array.isArray(v)) return v.map((x) => (/\s/.test(String(x)) ? `'${x}'` : String(x))).join(', ')
  if (v && typeof v === 'object') {
    if (typeof v.hex === 'string') return v.alpha !== undefined && v.alpha < 1 ? `${v.hex}${Math.round(v.alpha * 255).toString(16).padStart(2, '0')}` : v.hex
    if (Array.isArray(v.components) && (v.colorSpace === 'srgb' || !v.colorSpace)) return `rgb(${v.components.map((c: number) => c * 255).join(' ')}${v.alpha !== undefined ? ` / ${v.alpha}` : ''})`
    if ('value' in v && 'unit' in v) return `${v.value}${v.unit}`
  }
  return `unreadable:${path.join('.')}`
}

const kebab = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/[._\s]+/g, '-').toLowerCase()

export function importTokens(sources: TokenSource[], options: { map?: Record<string, string>; set?: Record<string, string> } = {}): TokenImport {
  const problems: string[] = []
  const known = new Set(CORE_TOKENS.map((t) => t.id))
  for (const [kind, given] of [['map', options.map], ['set', options.set]] as const) {
    for (const id of Object.keys(given ?? {})) if (!known.has(id)) problems.push(`${kind} names ${id}, which is not a core token`)
  }
  const notes: string[] = []
  const formats: TokenFormat[] = []
  const raws: Raw[] = []
  for (const s of sources) {
    const f = detectFormat(s)
    if (typeof f !== 'string') { problems.push(f.problem); continue }
    if (!formats.includes(f)) formats.push(f)
    raws.push(...(f === 'dtcg' ? readDtcg(s, problems) : readCss(s, notes)))
  }
  // Later definitions win, as in a browser. The dark theme's are kept apart.
  const defs = new Map<string, Raw>()
  const darkDefs = new Map<string, Raw>()
  for (const r of raws) (r.dark ? darkDefs : defs).set(kebab(r.name), { ...r, name: kebab(r.name) })

  // A prefix that most names share (--at-, --brand-) is set aside like the known ones.
  const firsts = new Map<string, number>()
  for (const n of defs.keys()) { const f = n.split('-')[0]; firsts.set(f, (firsts.get(f) ?? 0) + 1) }
  const dominant = [...firsts.entries()].filter(([, c]) => c >= 5 && c >= defs.size * 0.2).map(([p]) => p)
  const prefixes = [...KNOWN_PREFIXES, ...dominant].sort((a, b) => b.length - a.length)
  const bare = (n: string) => { for (const p of prefixes) if (n.startsWith(`${p}-`)) return n.slice(p.length + 1); return n }
  const byBare = new Map<string, string[]>()
  for (const n of defs.keys()) { const b = bare(n); byBare.set(b, [...(byBare.get(b) ?? []), n]) }

  /** A token's final value: var() followed (with its fallback), cycles caught. */
  const resolve = (name: string, seen: string[] = []): string | null => {
    const d = defs.get(name)
    if (!d) return null
    if (seen.includes(name)) { problems.push(`${d.file}: --${[...seen, name].join(' -> --')} refers back to itself`); return null }
    const m = d.value.match(/^var\(\s*--([A-Za-z0-9_-]+)\s*(?:,\s*([\s\S]+))?\)$/)
    if (!m) return d.value
    return resolve(kebab(m[1]), [...seen, name]) ?? (m[2]?.trim() ?? null)
  }

  const core: Record<string, CoreValue> = {}
  const order = ['background', 'foreground', ...CORE_TOKENS.map((t) => t.id).filter((id) => id !== 'background' && id !== 'foreground')]
  const byId = new Map(CORE_TOKENS.map((t) => [t.id, t]))
  const bg = () => core.background?.value ?? '#ffffff'

  for (const id of order) {
    const token = byId.get(id)!
    const stated = options.set?.[id]
    if (stated !== undefined) {
      const v = convert(token, stated, bg())
      if (v) { core[id] = { value: v.value, how: 'set', from: null, ...(v.note ? { note: v.note } : {}) }; continue }
      problems.push(`${id} is set to "${stated}", which is not a ${token.type}`)
    }
    const mapped = options.map?.[id]
    if (mapped) {
      const name = kebab(mapped.replace(/^--/, ''))
      const value = resolve(name)
      const v = value === null ? null : convert(token, value, bg())
      if (v) { core[id] = { value: v.value, how: 'mapped', from: `--${name}`, ...(v.note ? { note: v.note } : {}) }; continue }
      problems.push(value === null ? `${id} is mapped to --${name}, which the files do not define` : `${id} is mapped to --${name}, whose value "${value}" is not a ${token.type}`)
    }
    let picked: CoreValue | null = null
    for (const cand of CANDIDATES[id] ?? []) {
      for (const name of [cand, ...(byBare.get(cand) ?? [])].filter((n, i, a) => a.indexOf(n) === i && defs.has(n))) {
        const value = resolve(name)
        const v = value === null ? null : convert(token, value, bg())
        if (!v) continue
        const rule = READABLE[id]
        if (rule && token.type === 'color' && core[rule.against] && contrastRatio(v.value, core[rule.against].value) < rule.min) {
          notes.push(`--${name} was not taken as ${id}: ${core[rule.against].value} on ${v.value} would be unreadable, so it is not that kind of token`)
          continue
        }
        picked = { value: v.value, how: 'found', from: `--${name}`, ...(v.note ? { note: v.note } : {}) }
        break
      }
      if (picked) break
    }
    if (!picked && DERIVED[id] && core[DERIVED[id]]) picked = { value: core[DERIVED[id]].value, how: 'derived', from: DERIVED[id] }
    if (!picked) picked = { value: token.default, how: 'default', from: null }
    core[id] = picked
  }
  // Chart colours are said apart: many systems have none yet, and a list of sixteen would hide the page tokens that are missing.
  const isChart = (id: string) => /^(chart|status)-/.test(id)
  const defaulted = order.filter((id) => core[id].how === 'default' && !isChart(id))
  if (defaulted.length) notes.push(`Not in these files, so Harmonic's defaults are used: ${defaulted.join(', ')}`)
  const chartDefaults = order.filter((id) => core[id].how === 'default' && isChart(id))
  if (chartDefaults.length) notes.push(`Chart colours not in these files, so Harmonic's default ones are used: ${chartDefaults.join(', ')}`)
  for (const [id, v] of Object.entries(core)) if (v.note) notes.push(`${id}: ${v.note}`)
  // The dark theme: colours only, and only where the sources set a dark value (a name redefined in a dark block). A var() in a dark block follows the dark layer first, then the light one.
  const dark: Record<string, CoreValue> = {}
  if (darkDefs.size) {
    const resolveDark = (name: string, seen: string[] = []): string | null => {
      const d = darkDefs.get(name) ?? defs.get(name)
      if (!d || seen.includes(name)) return null
      const m = d.value.match(/^var\(\s*--([A-Za-z0-9_-]+)\s*(?:,\s*([\s\S]+))?\)$/)
      if (!m) return d.value
      return resolveDark(kebab(m[1]), [...seen, name]) ?? (m[2]?.trim() ?? null)
    }
    for (const id of order) {
      const token = byId.get(id)!
      if (token.type !== 'color') continue
      const names = [options.map?.[id] ? kebab(options.map[id].replace(/^--/, '')) : null, ...(CANDIDATES[id] ?? []).flatMap((c) => [c, ...(byBare.get(c) ?? []), ...[...darkDefs.keys()].filter((k) => bare(k) === c)])].filter((n): n is string => !!n)
      for (const name of [...new Set(names)].filter((n) => darkDefs.has(n))) {
        const value = resolveDark(name)
        const v = value === null ? null : convert(token, value, dark.background?.value ?? '#000000')
        if (!v) continue
        dark[id] = { value: v.value, how: options.map?.[id] ? 'mapped' : 'found', from: `--${name}`, ...(v.note ? { note: v.note } : {}) }
        break
      }
    }
    notes.push(Object.keys(dark).length ? `Dark theme: ${Object.keys(dark).length} colours set by the files (${Object.keys(dark).join(', ')}); the rest use Harmonic's dark defaults` : 'The files have a dark theme, but none of its names match a core token; Harmonic\'s dark defaults are used')
  }
  return { formats, read: defs.size, core: Object.fromEntries(CORE_TOKENS.map((t) => [t.id, core[t.id]])), problems, notes, dark }
}

/** A raw value as the core token's type wants it, or null when it is not that kind of value. */
function convert(token: CoreToken, raw: string, backdrop: string): { value: string; note?: string } | null {
  const v = raw.trim()
  switch (token.type) {
    case 'color': {
      const c = parseColor(v)
      if (!c) return null
      return c.alpha < 1 ? { value: flatten(c, backdrop), note: `translucent (${v}), seen over ${backdrop}` } : { value: c.hex }
    }
    case 'font':
      return /^[A-Za-z'"]/.test(v) && !/^var\(/.test(v) ? { value: v } : null
    case 'length':
    case 'number': {
      const px = toPx(v)
      if (px === null) return null
      if (token.id === 'type-scale') return inRange(token, Number(v))
      return inRange(token, px, token.type === 'length' ? 'px' : '')
    }
    case 'enum':
      return token.options?.includes(v) ? { value: v } : null
  }
}

function toPx(v: string): number | null {
  const m = v.match(/^(-?\d*\.?\d+)(px|rem|em)?$/)
  if (!m) return null
  return m[2] === 'rem' || m[2] === 'em' ? Number(m[1]) * 16 : Number(m[1])
}

function inRange(token: CoreToken, n: number, unit = ''): { value: string; note?: string } {
  const r = (x: number) => String(Math.round(x * 1000) / 1000)
  if (token.min !== undefined && n < token.min) return { value: `${r(token.min)}${unit}`, note: `${r(n)}${unit} is below the range Harmonic allows (${token.min} to ${token.max}); ${r(token.min)}${unit} is used` }
  if (token.max !== undefined && n > token.max) return { value: `${r(token.max)}${unit}`, note: `${r(n)}${unit} is above the range Harmonic allows (${token.min} to ${token.max}); ${r(token.max)}${unit} is used` }
  return { value: `${r(n)}${unit}` }
}
