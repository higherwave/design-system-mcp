// Reads a CSS colour in the forms design systems write them and gives #rrggbb: hex, rgb(), hsl(), a bare HSL triple ("222 47% 11%", how
// many Tailwind setups store colours), oklch() (how current shadcn writes them) and a few names. A translucent colour is laid over a backdrop
// (white unless given), since a token used as a fill is seen that way. Anything else is not a colour here: null.

export type ParsedColor = { hex: string; alpha: number }

const NAMED: Record<string, string> = { white: '#ffffff', black: '#000000', transparent: '#000000' }
const clamp01 = (n: number) => Math.min(1, Math.max(0, n))
const toHex = (r: number, g: number, b: number) => '#' + [r, g, b].map((c) => Math.round(clamp01(c) * 255).toString(16).padStart(2, '0')).join('')

/** A number or percentage; `scale` is what 100% means. */
function num(s: string, scale = 1): number | null {
  const m = s.trim().match(/^(-?\d*\.?\d+)(%)?$/)
  if (!m) return null
  return m[2] ? (Number(m[1]) / 100) * scale : Number(m[1])
}
function hue(s: string): number | null {
  const m = s.trim().match(/^(-?\d*\.?\d+)(deg|turn|rad)?$/)
  if (!m) return null
  const v = Number(m[1])
  return m[2] === 'turn' ? v * 360 : m[2] === 'rad' ? (v * 180) / Math.PI : v
}
/** "a b c / d", "a, b, c, d" or "a b c" -> parts and alpha. */
function parts(inner: string): { p: string[]; alpha: number } | null {
  const [main, slash] = inner.split('/')
  const p = main.trim().split(/[\s,]+/).filter(Boolean)
  let alpha = 1
  if (slash !== undefined) alpha = num(slash, 1) ?? NaN
  else if (p.length === 4) alpha = num(p.pop()!, 1) ?? NaN
  if (p.length !== 3 || Number.isNaN(alpha)) return null
  return { p, alpha: clamp01(alpha) }
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  return [f(0), f(8), f(4)]
}

function oklchToRgb(L: number, C: number, H: number): [number, number, number] {
  const a = C * Math.cos((H * Math.PI) / 180)
  const b = C * Math.sin((H * Math.PI) / 180)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const lin = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
  const enc = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)
  return lin.map(enc) as [number, number, number]
}

/** The colour as #rrggbb and its alpha, or null when the value is not a colour this reader knows. */
export function parseColor(raw: string): ParsedColor | null {
  const v = raw.trim().toLowerCase()
  if (NAMED[v]) return { hex: NAMED[v], alpha: v === 'transparent' ? 0 : 1 }
  const hex = v.match(/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/)
  if (hex) {
    let h = hex[1]
    if (h.length <= 4) h = [...h].map((c) => c + c).join('')
    return { hex: `#${h.slice(0, 6)}`, alpha: h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1 }
  }
  const fn = v.match(/^(rgba?|hsla?|oklch)\((.*)\)$/)
  const bareHsl = !fn && v.match(/^(-?\d*\.?\d+)(deg)?\s+(\d*\.?\d+)%\s+(\d*\.?\d+)%(\s*\/\s*[\d.]+%?)?$/)
  if (bareHsl) return parseColor(`hsl(${v})`)
  if (!fn) return null
  const pr = parts(fn[2])
  if (!pr) return null
  const { p, alpha } = pr
  if (fn[1].startsWith('rgb')) {
    const c = p.map((x) => num(x, 255))
    if (c.some((x) => x === null)) return null
    return { hex: toHex(c[0]! / 255, c[1]! / 255, c[2]! / 255), alpha }
  }
  if (fn[1].startsWith('hsl')) {
    const h = hue(p[0]), s = num(p[1], 1), l = num(p[2], 1)
    if (h === null || s === null || l === null) return null
    // Percentages read as fractions; a bare number for s and l means a percentage too.
    const frac = (x: number, str: string) => (str.trim().endsWith('%') ? x : x / 100)
    return { hex: toHex(...hslToRgb(((h % 360) + 360) % 360, frac(s, p[1]), frac(l, p[2]))), alpha }
  }
  const L = num(p[0], 1), C = num(p[1], 0.4), H = hue(p[2])
  if (L === null || C === null || H === null) return null
  return { hex: toHex(...oklchToRgb(p[0].trim().endsWith('%') ? L : L > 1 ? L / 100 : L, C, H)), alpha }
}

/** A colour as it is seen over `backdrop` (#rrggbb). Opaque colours come back unchanged. */
export function flatten(c: ParsedColor, backdrop = '#ffffff'): string {
  if (c.alpha >= 1) return c.hex
  const ch = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)
  const mix = [0, 1, 2].map((i) => (ch(c.hex, i) * c.alpha + ch(backdrop, i) * (1 - c.alpha)) / 255)
  return toHex(mix[0], mix[1], mix[2])
}
