// WCAG 2.2 contrast, and the check that the colour pairs a design system tells people to use together are readable.
// The pairs are in the token registry (<section>.contrast): text on its background needs 4.5:1 (3:1 for large text and for the borders of
// controls). A pair marked `known` fails today and is a decision for the design owner; it is listed, not hidden, and it stops
// failing the check only while it stays marked. A `known` pair that has since been fixed is a problem too: remove the mark.
import { parseTokens, profileTokens, type TokenProfile } from './scss.ts'

const HEX = /^#([0-9a-f]{6})$/i
const channel = (c: number) => {
  const s = c / 255
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}
const luminance = (hex: string) => {
  const m = HEX.exec(hex)
  if (!m) return 0
  const n = parseInt(m[1], 16)
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255)
}
/** WCAG contrast ratio between two #rrggbb colours, 1 to 21. Anything else counts as black. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

export type ContrastPair = { fg: string; bg: string; min: number; use?: string; known?: string }
export type ContrastReport = { ok: boolean; problems: string[]; known: string[]; passing: number; total: number }

/** Checks every pair in the registry against the token values a stylesheet defines. */
export function checkContrast(scss: string, tokens: Record<string, any>, profile?: TokenProfile): ContrastReport {
  const { prefix, section } = profileTokens(profile)
  const pairs: ContrastPair[] = tokens[section]?.contrast ?? []
  const { hexOf } = parseTokens(scss, prefix)
  const problems: string[] = []
  const known: string[] = []
  let passing = 0
  for (const p of pairs) {
    const fg = hexOf(p.fg), bg = hexOf(p.bg)
    if (!fg || !bg) { problems.push(`${p.fg} on ${p.bg}: a token is not a plain hex colour in theme.scss`); continue }
    const r = contrastRatio(fg, bg)
    const pass = r >= p.min
    if (pass && p.known) problems.push(`${p.fg} on ${p.bg} now passes (${r.toFixed(2)}:1): remove "known" from the registry`)
    else if (!pass && !p.known) problems.push(`${p.fg} on ${p.bg}: ${r.toFixed(2)}:1, needs ${p.min}:1 (${p.use})`)
    else if (!pass && p.known) known.push(`${p.fg} on ${p.bg} is ${r.toFixed(2)}:1, needs ${p.min}:1 (${p.use}). ${p.known}`)
    else passing++
  }
  return { ok: problems.length === 0, problems, known, passing, total: pairs.length }
}
