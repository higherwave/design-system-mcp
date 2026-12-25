// The core tokens, release 1.0: the names every design system is read into, whatever it calls them (primary, muted, radius...). Previews,
// slot mappings and contrast pairs speak this vocabulary, so a system imported from DTCG, CSS variables or Tailwind looks the same to them.
// The hosted app keeps the same list (server/timbre-core.ts in Signal Flow, with tiers and descriptions); a test keeps the two in step.

export type CoreTokenType = 'color' | 'font' | 'length' | 'number' | 'enum'

export type CoreToken = {
  id: string
  type: CoreTokenType
  default: string
  /** Bounded numbers and lengths: the range a value may take. */
  min?: number
  max?: number
  unit?: string
  options?: string[]
}

const color = (id: string, def: string): CoreToken => ({ id, type: 'color', default: def })

export const CORE_TOKENS: CoreToken[] = [
  color('background', '#ffffff'),
  color('foreground', '#0f172a'),
  color('primary', '#2563eb'),
  color('primary-foreground', '#ffffff'),
  color('secondary', '#f1f5f9'),
  color('secondary-foreground', '#0f172a'),
  color('muted', '#f1f5f9'),
  color('muted-foreground', '#475569'),
  color('accent', '#f1f5f9'),
  color('accent-foreground', '#0f172a'),
  color('destructive', '#dc2626'),
  color('destructive-foreground', '#ffffff'),
  color('border', '#e2e8f0'),
  color('input-border', '#7d8ba0'), // 3.46:1 on the background: a field's border must be seen (WCAG 1.4.11)
  color('ring', '#2563eb'),
  color('link', '#2563eb'), // text links: 4.5:1 on the background (WCAG 1.4.3). A system with no link colour is read with its primary (importTokens)
  // Data visualization (chartColours.ts checks them). Defaults are Carbon's: its categorical order, blue sequential, red-cyan diverging
  // and support colours. Series take chart-1 to chart-8 in order.
  color('chart-1', '#6929c4'),
  color('chart-2', '#1192e8'),
  color('chart-3', '#005d5d'),
  color('chart-4', '#9f1853'),
  color('chart-5', '#fa4d56'),
  color('chart-6', '#570408'),
  color('chart-7', '#198038'),
  color('chart-8', '#002d9c'),
  color('chart-sequential-low', '#d0e2ff'),
  color('chart-sequential-high', '#002d9c'),
  color('chart-diverging-negative', '#da1e28'),
  color('chart-diverging-neutral', '#e0e0e0'),
  color('chart-diverging-positive', '#0072c3'),
  color('status-good', '#198038'),
  color('status-warning', '#f1c21b'),
  color('status-bad', '#da1e28'),
  { id: 'font-sans', type: 'font', default: 'Inter, system-ui, sans-serif' },
  { id: 'radius', type: 'length', default: '8px', min: 0, max: 16, unit: 'px' },
  { id: 'density', type: 'enum', default: 'comfortable', options: ['compact', 'comfortable', 'spacious'] },
  { id: 'font-size-base', type: 'number', default: '16', min: 14, max: 18, unit: 'px' },
  { id: 'type-scale', type: 'number', default: '1.2', min: 1.1, max: 1.333 },
  { id: 'spacing-base', type: 'number', default: '4', min: 3, max: 6, unit: 'px' },
]
