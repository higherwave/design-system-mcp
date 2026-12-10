// Chart colours: the checks every design system's data-visualization colours must pass before a version is released.
//
// Four jobs, each with its own tokens (core names, coreTokens.ts):
//   categorical  chart-1 ... chart-8, assigned to series in that order, never cycled (identity)
//   sequential   chart-sequential-low -> chart-sequential-high, one hue light to dark on a light page (magnitude)
//   diverging    chart-diverging-negative, -neutral (a grey midpoint), -positive (which side of a baseline)
//   status       status-good, status-warning, status-bad (reserved meaning, always shown with an icon and a label)
//
// The method: distances are Euclidean in OKLab x100 ("delta E"); colour blindness is simulated with Machado, Oliveira and Fernandes (2009)
// at severity 1.0 in linear RGB, judged for protanopia and deuteranopia (tritanopia is reported). Thresholds follow that model:
// neighbouring series 8 or more (6 to 8 only with secondary encoding, which the chart contract requires), and 15 or more for full colour
// vision. Marks need 3:1 against the page (WCAG 1.4.11).
//
// What blocks a release (level "error"): a mark under 3:1, neighbouring series under 6 for colour-blind readers or under 15 for anyone, a
// sequential scale with too little range, diverging poles that look alike. What is only said (level "warning"): neighbours between 6 and 8,
// series outside the lightness band or too grey to name, a midpoint that is not grey, status colours that look alike without their icons.
// Pure and deterministic, so the CLI, the hosted app and tests give the same answers.
import { parseColor } from './color.ts'
import { contrastRatio } from './contrast.ts'

export const CATEGORICAL = ['chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5', 'chart-6', 'chart-7', 'chart-8'] as const
export const SEQUENTIAL = ['chart-sequential-low', 'chart-sequential-high'] as const
export const DIVERGING = ['chart-diverging-negative', 'chart-diverging-neutral', 'chart-diverging-positive'] as const
export const STATUS = ['status-good', 'status-warning', 'status-bad'] as const
export const CHART_TOKENS: string[] = [...CATEGORICAL, ...SEQUENTIAL, ...DIVERGING, ...STATUS]

export const CHART_THRESHOLDS = {
  markContrast: 3,
  cvdTarget: 8,
  cvdFloor: 6,
  normalFloor: 15,
  /** OKLCH lightness band for series colours, by the page they sit on. */
  band: { light: [0.43, 0.78], dark: [0.48, 0.7] } as Record<'light' | 'dark', [number, number]>,
  chromaFloor: 0.1,
  /** A sequential scale must span at least this much OKLab lightness, or its steps cannot be told apart. */
  sequentialRange: 0.3,
  /** A diverging midpoint above this OKLCH chroma reads as a colour, not grey. */
  neutralChroma: 0.05,
}

export type ChartCheck = {
  id: string
  label: string
  level: 'error' | 'warning'
  pass: boolean
  /** What was measured, in words, with the worst case named. */
  detail: string
  /** The tokens the result is about: a failing check points at these. */
  tokens: string[]
}

// Colour science ------------------------------------------------------------------------------------------------------------------------

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
function linearRgb(hex: string): [number, number, number] {
  const c = parseColor(hex)
  const h = (c?.hex ?? '#000000').slice(1)
  return [0, 2, 4].map((i) => toLinear(parseInt(h.slice(i, i + 2), 16) / 255)) as [number, number, number]
}
function oklab([r, g, b]: [number, number, number]): [number, number, number] {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}
/** Machado, Oliveira & Fernandes (2009), severity 1.0, applied in linear RGB. */
const MACHADO = {
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
}
export type Vision = 'normal' | keyof typeof MACHADO
const clamp = (x: number) => Math.min(1, Math.max(0, x))
function seen(hex: string, vision: Vision): [number, number, number] {
  const rgb = linearRgb(hex)
  if (vision === 'normal') return oklab(rgb)
  const m = MACHADO[vision]
  return oklab(m.map((row) => clamp(row[0] * rgb[0] + row[1] * rgb[1] + row[2] * rgb[2])) as [number, number, number])
}
/** OKLab distance x100 between two colours as a reader with this vision sees them. */
export function deltaE(a: string, b: string, vision: Vision = 'normal'): number {
  const [x, y] = [seen(a, vision), seen(b, vision)]
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) * 100
}
/** OKLCH lightness and chroma. */
export function lightnessChroma(hex: string): { l: number; c: number } {
  const [l, a, b] = oklab(linearRgb(hex))
  return { l, c: Math.hypot(a, b) }
}

// The checks ------------------------------------------------------------------------------------------------------------------------------

const r1 = (n: number) => Math.round(n * 10) / 10
const r2 = (n: number) => Math.round(n * 100) / 100

/** Every chart-colour check over the values in force (core names to hex). The page is `background`; a dark page uses the dark lightness band. */
export function checkChartColours(values: Record<string, string>): ChartCheck[] {
  const page = values.background ?? '#ffffff'
  const mode: 'light' | 'dark' = lightnessChroma(page).l < 0.5 ? 'dark' : 'light'
  const v = (id: string) => values[id]
  const out: ChartCheck[] = []
  const push = (c: ChartCheck) => out.push(c)
  const series = CATEGORICAL.filter((id) => v(id))
  const pairs = series.slice(1).map((id, i) => [series[i], id] as const)

  const low = series.map((id) => ({ id, ratio: contrastRatio(v(id), page) })).filter((s) => s.ratio < CHART_THRESHOLDS.markContrast)
  push({
    id: 'series-contrast', label: 'Series colours against the page', level: 'error', pass: !low.length, tokens: low.length ? low.map((s) => s.id) : series,
    detail: low.length ? `${low.map((s) => `${s.id} ${r2(s.ratio)}:1`).join(', ')}; marks need 3:1 (WCAG 1.4.11)` : `All ${series.length} at 3:1 or more`,
  })

  const cvd = pairs.map(([a, b]) => {
    const [p, d] = [deltaE(v(a), v(b), 'protan'), deltaE(v(a), v(b), 'deutan')]
    return { a, b, worst: Math.min(p, d), vision: p <= d ? 'protanopia' : 'deuteranopia' }
  })
  const worstCvd = cvd.reduce((w, x) => (x.worst < w.worst ? x : w), cvd[0])
  if (worstCvd) {
    const blocked = worstCvd.worst < CHART_THRESHOLDS.cvdFloor
    const short = worstCvd.worst < CHART_THRESHOLDS.cvdTarget
    const say = `${worstCvd.a} and ${worstCvd.b}: ${r1(worstCvd.worst)} for ${worstCvd.vision}`
    push({ id: 'series-cvd', label: 'Neighbouring series for colour-blind readers', level: 'error', pass: !blocked, tokens: blocked ? [worstCvd.a, worstCvd.b] : series, detail: blocked ? `${say}; needs 6 at least, 8 to stand on colour alone` : `Closest pair ${say}` })
    if (!blocked) push({ id: 'series-cvd-target', label: 'Neighbouring series without labels', level: 'warning', pass: !short, tokens: short ? [worstCvd.a, worstCvd.b] : series, detail: short ? `${say}; under 8, so these two rely on the legend and labels the chart contract requires` : 'Every pair is 8 or more apart' })
  }

  const normal = pairs.map(([a, b]) => ({ a, b, d: deltaE(v(a), v(b)) })).reduce((w, x) => (!w || x.d < w.d ? x : w), null as null | { a: string; b: string; d: number })
  if (normal) {
    const pass = normal.d >= CHART_THRESHOLDS.normalFloor
    push({ id: 'series-normal', label: 'Neighbouring series for every reader', level: 'error', pass, tokens: pass ? series : [normal.a, normal.b], detail: `${pass ? 'Closest pair' : 'Too alike:'} ${normal.a} and ${normal.b}: ${r1(normal.d)}${pass ? '' : '; needs 15'}` })
  }

  const [lo, hi] = CHART_THRESHOLDS.band[mode]
  const offBand = series.filter((id) => { const l = lightnessChroma(v(id)).l; return l < lo || l > hi })
  push({ id: 'series-lightness', label: 'Series lightness', level: 'warning', pass: !offBand.length, tokens: offBand.length ? offBand : series, detail: offBand.length ? `${offBand.map((id) => `${id} ${r2(lightnessChroma(v(id)).l)}`).join(', ')}; outside ${lo} to ${hi} on a ${mode} page, so it stands out or fades next to the others` : `All inside ${lo} to ${hi}` })
  const grey = series.filter((id) => lightnessChroma(v(id)).c < CHART_THRESHOLDS.chromaFloor)
  push({ id: 'series-chroma', label: 'Series colour strength', level: 'warning', pass: !grey.length, tokens: grey.length ? grey : series, detail: grey.length ? `${grey.map((id) => `${id} ${r2(lightnessChroma(v(id)).c)}`).join(', ')}; under 0.10 it reads as grey and is hard to name` : 'Every series reads as a colour' })

  if (v('chart-sequential-low') && v('chart-sequential-high')) {
    const ratio = contrastRatio(v('chart-sequential-high'), page)
    const range = Math.abs(lightnessChroma(v('chart-sequential-low')).l - lightnessChroma(v('chart-sequential-high')).l)
    const problems = [ratio < 3 ? `the high end is ${r2(ratio)}:1 against the page, needs 3:1` : '', range < CHART_THRESHOLDS.sequentialRange ? `the two ends are only ${r2(range)} apart in lightness, needs ${CHART_THRESHOLDS.sequentialRange}` : ''].filter(Boolean)
    push({ id: 'sequential', label: 'Sequential scale', level: 'error', pass: !problems.length, tokens: [...SEQUENTIAL], detail: problems.length ? `${problems.join('; ')}` : `High end ${r2(ratio)}:1, a lightness range of ${r2(range)}` })
  }

  if (DIVERGING.every((id) => v(id))) {
    const [neg, mid, pos] = DIVERGING.map(v)
    const weak = (['chart-diverging-negative', 'chart-diverging-positive'] as const).filter((id) => contrastRatio(v(id), page) < 3)
    const apart = Math.min(deltaE(neg, pos, 'protan'), deltaE(neg, pos, 'deutan'))
    const problems = [weak.length ? `${weak.join(' and ')} under 3:1 against the page` : '', apart < CHART_THRESHOLDS.cvdTarget ? `the two sides are ${r1(apart)} apart for colour-blind readers, needs 8` : ''].filter(Boolean)
    push({ id: 'diverging', label: 'Diverging scale', level: 'error', pass: !problems.length, tokens: problems.length ? ['chart-diverging-negative', 'chart-diverging-positive'] : [...DIVERGING], detail: problems.length ? problems.join('; ') : `The two sides are ${r1(apart)} apart for colour-blind readers` })
    const c = lightnessChroma(mid).c
    push({ id: 'diverging-neutral', label: 'Diverging midpoint', level: 'warning', pass: c <= CHART_THRESHOLDS.neutralChroma, tokens: ['chart-diverging-neutral'], detail: c <= CHART_THRESHOLDS.neutralChroma ? 'A grey, so neither side owns the middle' : `Chroma ${r2(c)}: it reads as a colour, so the middle looks like one side` })
  }

  if (STATUS.every((id) => v(id))) {
    const weak = (['status-good', 'status-bad'] as const).filter((id) => contrastRatio(v(id), page) < 3)
    push({ id: 'status-contrast', label: 'Status colours against the page', level: 'error', pass: !weak.length, tokens: weak.length ? [...weak] : ['status-good', 'status-bad'], detail: weak.length ? `${weak.map((id) => `${id} ${r2(contrastRatio(v(id), page))}:1`).join(', ')}; needs 3:1. Warning may be lighter: it always comes with an icon and a label` : 'Good and bad at 3:1 or more; warning always comes with an icon and a label' })
    const apart = Math.min(deltaE(v('status-good'), v('status-bad'), 'protan'), deltaE(v('status-good'), v('status-bad'), 'deutan'))
    push({ id: 'status-cvd', label: 'Good and bad for colour-blind readers', level: 'warning', pass: apart >= CHART_THRESHOLDS.cvdTarget, tokens: ['status-good', 'status-bad'], detail: apart >= CHART_THRESHOLDS.cvdTarget ? `${r1(apart)} apart` : `${r1(apart)} apart: they rely on their icons and labels, which status always carries` })
  }
  return out
}

/** The checks that stop a release, in words. */
export function chartBlockers(checks: ChartCheck[]): string[] {
  return checks.filter((c) => c.level === 'error' && !c.pass).map((c) => `${c.label}: ${c.detail}.`)
}
