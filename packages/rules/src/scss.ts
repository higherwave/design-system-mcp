// Reads the token definitions out of a stylesheet: `--prefix-name: value;`, line comments ignored, the last definition winning as in the cascade.
// Shared by the token check and the contrast check so the two can never read a stylesheet differently.

export type TokenProfile = { tokens: { prefix: string; section: string } }
/** A profile without a tokens block means the original layer's prefix and section. */
export const profileTokens = (profile?: TokenProfile) => profile?.tokens ?? { prefix: '--at-', section: 'airtable' }

export function tokenPattern(prefix: string): string {
  return `(${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[a-z0-9-]+)`
}

export function parseTokens(scss: string, prefix: string) {
  const TOKEN_RE = tokenPattern(prefix)
  const text = scss.replace(/\/\/.*$/gm, '')
  const defs = new Map<string, string>()
  // A token defined twice with different values is a mistake: which one a page gets depends on file order, and the registry can only describe one of them.
  const duplicates: string[] = []
  for (const m of text.matchAll(new RegExp(`${TOKEN_RE}\\s*:\\s*([^;]+);`, 'g'))) {
    const value = m[2].trim()
    const before = defs.get(m[1])
    if (before !== undefined && before.toLowerCase() !== value.toLowerCase()) duplicates.push(`${m[1]} is defined twice, as ${before} and ${value}`)
    defs.set(m[1], value)
  }
  const alias = new RegExp(`^var\\(${TOKEN_RE}\\)$`)
  /** The token's value with aliases such as var(--at-x) followed, lower-cased; undefined when missing or circular. */
  const resolve = (token: string, seen = new Set<string>()): string | undefined => {
    const v = defs.get(token)
    if (v === undefined || seen.has(token)) return undefined
    const a = v.match(alias)
    return a ? resolve(a[1], new Set([...seen, token])) : v.toLowerCase()
  }
  /** The token's value when it resolves to a plain #rrggbb colour. */
  const hexOf = (token: string): string | undefined => {
    const v = resolve(token)
    return v !== undefined && /^#[0-9a-f]{6}$/.test(v) ? v : undefined
  }
  return { defs, duplicates, resolve, hexOf }
}
