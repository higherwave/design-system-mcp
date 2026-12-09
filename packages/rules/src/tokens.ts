// Keeps the token registry in step with the stylesheet that defines the tokens.
// Every token named in the registry must exist in the stylesheet; every exact entry in <section>.fromPrototype must map a hex to a token whose
// value is that hex (aliases followed); a token defined twice with different values fails; and every colour token the stylesheet defines must
// be in the registry, or it would be invisible to everyone who builds from the registry.
import { parseTokens, profileTokens, type TokenProfile } from './scss.ts'

export type TokensReport = { ok: boolean; problems: string[]; named: number; mapped: number }

export function checkTokens(scss: string, tokens: Record<string, any>, profile?: TokenProfile): TokensReport {
  const { prefix, section } = profileTokens(profile)
  const registry = tokens[section]
  const { defs, duplicates, resolve } = parseTokens(scss, prefix)

  const named = new Set<string>()
  const walk = (x: unknown) => {
    if (Array.isArray(x)) x.forEach(walk)
    else if (x && typeof x === 'object') {
      const o = x as Record<string, unknown>
      if (typeof o.token === 'string' && o.token.startsWith(prefix)) named.add(o.token)
      Object.entries(o).forEach(([k, v]) => { if (k !== 'fromPrototype') walk(v) })
    }
  }
  walk(registry)
  for (const tok of Object.values(registry.pxToSpace.map) as string[]) named.add(tok)

  const fromPrototype: { hex: string; token: string; exact?: boolean }[] = registry.fromPrototype.map
  const problems = [...duplicates]
  for (const t of [...named].sort()) if (!defs.has(t)) problems.push(`registry names ${t}, which theme.scss does not define`)
  for (const e of fromPrototype) {
    if (!defs.has(e.token)) { problems.push(`fromPrototype ${e.hex} -> ${e.token}: token not defined`); continue }
    if (e.exact && resolve(e.token) !== e.hex.toLowerCase()) problems.push(`fromPrototype ${e.hex} -> ${e.token}: theme.scss has ${resolve(e.token)}`)
  }
  const covered = new Set([...named, ...fromPrototype.map((e) => e.token)])
  const undocumented = [...defs.keys()].filter((t) => /^#/.test(resolve(t) ?? '') && !covered.has(t))
  problems.push(...undocumented.map((t) => `${t} is defined in theme.scss but is not in the registry: add it to ${section}.color with its use`))
  return { ok: problems.length === 0, problems, named: named.size, mapped: fromPrototype.length }
}
