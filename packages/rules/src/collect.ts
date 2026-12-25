// The page reader: the facts a rendered check needs, read off a page a browser has drawn (see Snapshot in rendered.ts). The function runs INSIDE the page, so it is kept as plain text: a
// build tool that adds helpers to a function (the usual cause of "__name is not defined" in a browser) cannot touch it. It reads colors, sizes, roles and names; it never returns the
// words on the page, an address or anything typed into a field. Harmonic's own browser and a team's runner (design-rules monitor) both read pages with exactly this text.
import type { Snapshot } from './rendered.ts'

export const COLLECT_SOURCE = String.raw`(() => {
  const LIMIT = 3000
  let truncated = false
  const hex2 = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')
  const parse = (c) => {
    const m = /^rgba?\(([^)]+)\)$/.exec(c || '')
    if (!m) return null
    const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(parseFloat)
    if (p.length < 3 || p.some((x) => Number.isNaN(x))) return null
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }
  }
  const over = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 })
  const toHex = (c) => '#' + hex2(c.r) + hex2(c.g) + hex2(c.b)
  const sel = (el) => {
    let s = el.tagName.toLowerCase()
    if (el.id) s += '#' + el.id
    else if (typeof el.className === 'string' && el.className.trim()) s += '.' + el.className.trim().split(/\s+/)[0]
    return s.slice(0, 60)
  }
  // The color behind an element: the nearest opaque background, with translucent layers blended over what is under them. A picture or gradient behind it means "unknown".
  const bgOf = (el) => {
    const layers = []
    for (let n = el; n; n = n.parentElement) {
      const cs = getComputedStyle(n)
      if (cs.backgroundImage && cs.backgroundImage !== 'none') return null
      const c = parse(cs.backgroundColor)
      if (c && c.a > 0) {
        layers.push(c)
        if (c.a === 1) break
      }
    }
    let under = { r: 255, g: 255, b: 255, a: 1 }
    for (let i = layers.length - 1; i >= 0; i--) under = layers[i].a === 1 ? layers[i] : over(layers[i], under)
    return toHex(under)
  }
  const visible = (el, cs) => {
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0
  }
  const nameOf = (el) => {
    const t = (s) => (s || '').replace(/\s+/g, ' ').trim()
    if (t(el.getAttribute('aria-label'))) return true
    const by = el.getAttribute('aria-labelledby')
    if (by && by.split(/\s+/).some((id) => { const n = document.getElementById(id); return n && t(n.textContent) })) return true
    if (el.labels && [...el.labels].some((l) => t(l.textContent))) return true
    if (t(el.getAttribute('title'))) return true
    const type = (el.getAttribute('type') || '').toLowerCase()
    if (el.tagName === 'INPUT' && ['button', 'submit', 'reset'].includes(type)) return !!t(el.getAttribute('value'))
    if (el.tagName === 'INPUT' && type === 'image') return !!t(el.getAttribute('alt'))
    if (t(el.textContent)) return true
    return [...el.querySelectorAll('img[alt], svg[aria-label], [aria-label]')].some((n) => t(n.getAttribute('alt') || n.getAttribute('aria-label')))
  }
  const NATIVE = new Set(['A', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'SUMMARY', 'LABEL', 'OPTION'])
  const texts = []
  const colors = new Map()
  const fonts = new Map()
  const images = { total: 0, missingAlt: [] }
  const controls = []
  const headings = []
  const fakeControls = []
  const fieldEls = []
  const toggleEls = []
  const focusEls = []
  let inlineStyles = 0
  const addColor = (c) => { if (c && c.a > 0) { const h = toHex(c); colors.set(h, (colors.get(h) || 0) + 1) } }
  const all = [...document.querySelectorAll('body, body *')]
  if (all.length > LIMIT) truncated = true
  for (const el of all.slice(0, LIMIT)) {
    if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'].includes(el.tagName)) continue
    const cs = getComputedStyle(el)
    if (!visible(el, cs)) continue
    if ((el.getAttribute('style') || '').trim()) inlineStyles++
    const ownText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
    if (ownText) {
      const fg = parse(cs.color)
      const bg = bgOf(el)
      if (fg) {
        const under = bg ? parse('rgb(' + [1, 3, 5].map((i) => parseInt(bg.slice(i, i + 2), 16)).join(',') + ')') : null
        const solid = fg.a < 1 && under ? over(fg, under) : fg
        texts.push({ sel: sel(el), fg: toHex(solid), bg, size: parseFloat(cs.fontSize), bold: parseInt(cs.fontWeight, 10) >= 700, family: cs.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, '').toLowerCase() })
        addColor(solid)
        const f = cs.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, '').toLowerCase()
        fonts.set(f, (fonts.get(f) || 0) + 1)
      }
    }
    const bgc = parse(cs.backgroundColor)
    if (bgc && bgc.a > 0) addColor(bgc.a < 1 ? over(bgc, parse('rgb(255,255,255)')) : bgc)
    if (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none') addColor(parse(cs.borderTopColor))
    const tag = el.tagName
    if (tag === 'IMG') {
      images.total++
      if (!el.hasAttribute('alt') && el.getAttribute('role') !== 'presentation' && el.getAttribute('role') !== 'none') images.missingAlt.push(sel(el))
    }
    if (/^H[1-6]$/.test(tag)) headings.push(Number(tag[1]))
    else if (el.getAttribute('role') === 'heading') headings.push(Number(el.getAttribute('aria-level')) || 2)
    const role = el.getAttribute('role')
    const isField = (tag === 'INPUT' && !['hidden', 'button', 'submit', 'reset', 'image'].includes((el.getAttribute('type') || '').toLowerCase())) || tag === 'SELECT' || tag === 'TEXTAREA'
    const isButton = tag === 'BUTTON' || (tag === 'INPUT' && ['button', 'submit', 'reset', 'image'].includes((el.getAttribute('type') || '').toLowerCase())) || role === 'button'
    const isLink = (tag === 'A' && el.hasAttribute('href')) || role === 'link'
    if (isField || isButton || isLink) {
      const r = el.getBoundingClientRect()
      controls.push({ sel: sel(el), tag: tag.toLowerCase(), kind: isField ? 'field' : isButton ? 'button' : 'link', named: nameOf(el), w: r.width, h: r.height, inline: tag === 'A' && cs.display === 'inline' })
      if (focusEls.length < 60 && !el.disabled && el.tabIndex >= 0) focusEls.push(el)
      const type = (el.getAttribute('type') || 'text').toLowerCase()
      if (isField && !['checkbox', 'radio', 'range', 'file', 'color'].includes(type) && fieldEls.length < 60) fieldEls.push(el)
    }
    if (!NATIVE.has(tag) && (role === 'button' || role === 'link' || el.hasAttribute('onclick'))) fakeControls.push(sel(el))
  }
  // Charts: a chart library's drawing, or an SVG of bars on one baseline or of pie slices (a canvas from a chart library too). Facts only: whether it is
  // named and has a text alternative, how many colours its marks use, its legend entries, its bars and the number at their base, its slices.
  const charts = []
  const txt = (s) => (s || '').replace(/\s+/g, ' ').trim()
  const numberOf = (s) => {
    const t = txt(s).replace(/−/g, '-')
    if (!/^-?[$€£]?\s*-?\d[\d,]*(\.\d+)?\s*(%|k|m|bn)?$/i.test(t)) return null
    const v = parseFloat(t.replace(/[^\d.\-]/g, ''))
    return Number.isFinite(v) ? v : null
  }
  const greyish = (c) => Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) < 24
  const chartSel = (el) => (el.tagName.toLowerCase() + (el.id ? '#' + el.id : (el.getAttribute('class') || '').trim() ? '.' + (el.getAttribute('class') || '').trim().split(/\s+/)[0] : '')).slice(0, 60)
  const BOX = 'figure, [role="figure"], section, article, .chart-holder, .recharts-wrapper, [class*="card"], [class*="Card"]'
  const boxOf = (el) => (el.parentElement && el.parentElement.closest(BOX)) || el.parentElement
  const idsText = (n, attr) => { const by = n.getAttribute(attr); return !!by && by.split(/\s+/).some((id) => { const x = document.getElementById(id); return !!x && !!txt(x.textContent) }) }
  const holders = (el) => [el, el.closest('figure, [role="figure"], [role="img"]')].filter(Boolean)
  const caption = (el) => { const f = el.closest('figure'); const c = f && f.querySelector('figcaption'); return c ? txt(c.textContent) : '' }
  const named = (el) => holders(el).some((n) => !!txt(n.getAttribute('aria-label')) || idsText(n, 'aria-labelledby')) || !!caption(el) || [...el.children].some((c) => c.tagName.toLowerCase() === 'title' && !!txt(c.textContent))
  // A text alternative: a description it points to, an SVG desc, a caption long enough to be a summary, or a table (or a control that shows one) beside it.
  const alternative = (el, box) => holders(el).some((n) => idsText(n, 'aria-describedby')) || caption(el).length >= 40
    || [...el.children].some((c) => c.tagName.toLowerCase() === 'desc' && !!txt(c.textContent))
    || (!!box && (!!box.querySelector('table') || [...box.querySelectorAll('button, [role="tab"], a')].some((b) => /table/i.test(txt(b.textContent)))))
  const legendOf = (box) => {
    if (!box) return 0
    let most = 0
    for (const l of box.querySelectorAll('[class*="legend" i], [aria-label*="legend" i], [data-testid*="legend" i]')) {
      const entries = [...l.querySelectorAll('*')].filter((n) => [...n.childNodes].some((c) => c.nodeType === 3 && txt(c.textContent) && numberOf(c.textContent) === null)).length
      most = Math.max(most, entries)
    }
    return most
  }
  const shown = (m) => { const cs = getComputedStyle(m); return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) !== 0 }
  const NOT_A_MARK = /backdrop|background|grid|clip|hover|highlight|ruler|zoom|brush|cursor/i
  const factsOf = (svg) => {
    const r0 = svg.getBoundingClientRect()
    const marks = [...svg.querySelectorAll('rect, path, circle, ellipse, polygon, polyline')].filter((m) => !m.closest('defs, clipPath, mask, pattern, marker') && shown(m))
    const colours = new Set()
    const markColours = new Set()
    const bars = []
    const arcs = []
    let lines = 0
    for (const m of marks) {
      const cs = getComputedStyle(m)
      const r = m.getBoundingClientRect()
      const cls = m.getAttribute('class') || ''
      const fill = parse(cs.fill)
      const stroke = parse(cs.stroke)
      const filled = !!fill && fill.a > 0 && parseFloat(cs.fillOpacity) > 0.2
      if (filled && r.width * r.height >= 16 && !greyish(fill)) { colours.add(toHex(fill)); if (!NOT_A_MARK.test(m.getAttribute('class') || '') && !(r.width >= r0.width * 0.9 && r.height >= r0.height * 0.9)) markColours.add(toHex(fill)) }
      if (stroke && stroke.a > 0 && parseFloat(cs.strokeWidth) >= 1.5 && !greyish(stroke)) { colours.add(toHex(stroke)); markColours.add(toHex(stroke)) }
      if (NOT_A_MARK.test(cls)) continue
      const tag = m.tagName.toLowerCase()
      const big = r.width >= r0.width * 0.9 && r.height >= r0.height * 0.9
      if (filled && !big && r.width >= 2 && r.height >= 2 && (tag === 'rect' || /bar|rectangle/i.test(cls))) bars.push(r)
      else if (filled && tag === 'path' && /[Aa]/.test(m.getAttribute('d') || '') && r.width * r.height >= 100) arcs.push(r)
      else if (!filled && stroke && stroke.a > 0 && !greyish(stroke) && (tag === 'path' || tag === 'polyline') && r.width >= 100) lines++
    }
    // Bars share a baseline: the bottom edge (upright bars) or the left edge (bars across). The larger group wins.
    const group = (key) => { const g = new Map(); for (const b of bars) { const k = Math.round(key(b)); g.set(k, [...(g.get(k) || []), b]) } return [...g].sort((a, b) => b[1].length - a[1].length)[0] }
    const down = group((b) => b.bottom)
    const across = group((b) => b.left)
    const upright = !!down && (!across || down[1].length >= across[1].length)
    const best = upright ? down : across
    const texts = [...svg.querySelectorAll('text')].map((t) => ({ v: numberOf(t.textContent), r: t.getBoundingClientRect() })).filter((t) => t.v !== null)
    let barFact = null
    if (best && best[1].length >= 2) {
      const set = best[1]
      const base = best[0]
      let pick = null
      if (upright) {
        const left = Math.min(...set.map((b) => b.left)), right = Math.max(...set.map((b) => b.right))
        for (const t of texts) {
          const d = Math.abs((t.r.top + t.r.bottom) / 2 - base)
          if (d <= 8 && (t.r.right <= left + 2 || t.r.left >= right - 2) && (!pick || d < pick.d)) pick = { v: t.v, d }
        }
      } else {
        const bottom = Math.max(...set.map((b) => b.bottom))
        for (const t of texts) {
          const d = Math.abs((t.r.left + t.r.right) / 2 - base)
          if (d <= 12 && t.r.top >= bottom - 2 && (!pick || d < pick.d)) pick = { v: t.v, d }
        }
      }
      barFact = { count: set.length, base: pick ? pick.v : null }
    }
    const slices = barFact ? 0 : arcs.length
    return { colours: colours.size, markColours: [...markColours].slice(0, 12), bars: barFact, slices, lines, numbers: texts.length }
  }
  const LIB = '.chart-holder, .cds--cc--chart-wrapper, .recharts-wrapper, .highcharts-container, .apexcharts-canvas, [_echarts_instance_]'
  for (const svg of document.querySelectorAll('svg')) {
    if (charts.length >= 50) break
    if (svg.parentElement && svg.parentElement.closest('svg')) continue
    const r = svg.getBoundingClientRect()
    if (r.width < 160 || r.height < 100 || !shown(svg)) continue
    const f = factsOf(svg)
    const isChart = !!svg.closest(LIB) || (f.bars && f.bars.count >= 3) || f.slices >= 2 || (f.lines >= 1 && f.numbers >= 3)
    if (!isChart) continue
    const box = boxOf(svg)
    charts.push({ sel: chartSel(svg), named: named(svg), alternative: alternative(svg, box), colours: f.colours, legend: legendOf(box), bars: f.bars, slices: f.slices, markColours: f.markColours, around: bgOf(svg) })
  }
  for (const c of document.querySelectorAll('canvas')) {
    if (charts.length >= 50) break
    const r = c.getBoundingClientRect()
    if (r.width < 160 || r.height < 100 || !shown(c)) continue
    if (!c.closest(LIB) && !/chart/i.test((c.getAttribute('class') || '') + ' ' + (c.parentElement ? c.parentElement.getAttribute('class') || '' : '')) && c.getAttribute('role') !== 'img') continue
    const box = boxOf(c)
    charts.push({ sel: chartSel(c), named: named(c), alternative: alternative(c, box) || !!txt(c.textContent), colours: 0, legend: legendOf(box), bars: null, slices: 0 })
  }
  // Text fields and focus (rule non-text-contrast). A field's edge: its strongest visible border, or its own fill, against what it sits on. A box wrapped tightly round the field that draws the border
  // counts as the field's edge. Focus: each of the first controls is given the keyboard focus once, with transitions off so the ring is read at once, then the focus is put back.
  const solidOn = (c, under) => (c && c.a > 0 ? (c.a < 1 && under ? over(c, under) : c) : null)
  const hexRgb = (h) => (h ? parse('rgb(' + [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(',') + ')') : null)
  const aroundOf = (el) => (el.parentElement ? bgOf(el.parentElement) : '#ffffff')
  const edgeFacts = (el, aroundHex, pseudo) => {
    const under = hexRgb(aroundHex)
    let best = null
    let bestRatio = 0
    const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b) }
    const ratioOf = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
    for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
      const cs = getComputedStyle(el, pseudo || null)
      if (!(parseFloat(cs['border' + side + 'Width']) >= 1) || cs['border' + side + 'Style'] === 'none' || cs['border' + side + 'Style'] === 'hidden') continue
      const c = solidOn(parse(cs['border' + side + 'Color']), under)
      if (!c) continue
      const r = under ? ratioOf(c, under) : 0
      if (!best || r > bestRatio) { best = c; bestRatio = r }
    }
    const fill = solidOn(parse(getComputedStyle(el, pseudo || null).backgroundColor), under)
    // A fill the same as what is behind it sets nothing apart.
    return { edge: best ? toHex(best) : null, fill: fill && toHex(fill) !== aroundHex ? toHex(fill) : null }
  }
  const fields = []
  for (const el of fieldEls) {
    const around = aroundOf(el)
    let { edge, fill } = edgeFacts(el, around)
    if (!edge && !fill && el.parentElement) {
      const rect = el.getBoundingClientRect()
      for (let box = el.parentElement, n = 0; box && box !== document.body && n < 2; box = box.parentElement, n++) {
        const br = box.getBoundingClientRect()
        if (br.width > rect.width + 24 || br.height > rect.height + 24) break
        const w = edgeFacts(box, box.parentElement ? bgOf(box.parentElement) : '#ffffff')
        if (w.edge || w.fill) { edge = w.edge; fill = w.fill; break }
      }
    }
    fields.push({ sel: sel(el), edge, fill, around })
  }
  // Checkboxes, radios and switches (WCAG 1.4.11): the shape that shows the control, in the state it is in. The browser's own drawing is fine and not read (appearance auto); a control a team draws
  // itself is read from the element, or, for a hidden input with a styled label, from the label's ::before. Like a field: its strongest border or its own fill, against what it sits on.
  // A hidden input (the usual way to draw a custom box) is skipped by the main pass, so these are found on their own.
  for (const el of document.querySelectorAll('input[type="checkbox"], input[type="radio"], [role="switch"], [role="checkbox"], [role="radio"]')) {
    if (toggleEls.length >= 60) break
    const kind = el.getAttribute('role') === 'switch' ? 'switch' : el.getAttribute('role') === 'radio' || (el.tagName === 'INPUT' && el.type === 'radio') ? 'radio' : 'checkbox'
    toggleEls.push({ el, kind })
  }
  const toggles = []
  for (const t of toggleEls) {
    const el = t.el
    const cs = getComputedStyle(el)
    const input = el.tagName === 'INPUT'
    const r = el.getBoundingClientRect()
    const visible = r.width >= 10 && r.height >= 10 && shown(el) && parseFloat(cs.opacity) !== 0
    const own = !input || cs.appearance === 'none' || cs.webkitAppearance === 'none'
    let source = null
    let pseudo
    if (visible && own) source = el
    else if (input && !visible) {
      const label = el.labels && el.labels[0]
      if (label) { const ps = getComputedStyle(label, '::before'); if (ps.content !== 'none' && parseFloat(ps.width) >= 10) { source = label; pseudo = '::before' } }
    }
    if (!source) continue
    const around = aroundOf(source)
    const f = edgeFacts(source, around, pseudo)
    const on = input ? !!el.checked : el.getAttribute('aria-checked') === 'true' ? true : el.getAttribute('aria-checked') === 'false' ? false : null
    toggles.push({ sel: sel(el), kind: t.kind, on, edge: f.edge, fill: f.fill, around })
  }
  const focus = []
  const was = document.activeElement
  for (const el of focusEls) {
    const prior = el.style.getPropertyValue('transition')
    const priorPri = el.style.getPropertyPriority('transition')
    const before = getComputedStyle(el)
    const b = { outline: before.outlineStyle + before.outlineWidth + before.outlineColor, shadow: before.boxShadow, border: before.borderTopColor + before.borderTopWidth, bg: before.backgroundColor }
    el.style.setProperty('transition', 'none', 'important')
    try { el.focus({ preventScroll: true }) } catch (e) { continue }
    if (document.activeElement !== el) { el.style.removeProperty('transition'); if (prior) el.style.setProperty('transition', prior, priorPri); continue }
    const cs = getComputedStyle(el)
    const around = aroundOf(el)
    const under = hexRgb(around)
    let ring = null
    let browserRing = false
    if (cs.outlineStyle === 'auto') browserRing = true
    else if (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) { const c = solidOn(parse(cs.outlineColor), under); ring = c ? toHex(c) : null }
    if (!ring && !browserRing && cs.boxShadow !== 'none' && cs.boxShadow !== b.shadow) {
      const m = /rgba?\([^)]+\)/.exec(cs.boxShadow)
      const c = m ? solidOn(parse(m[0]), under) : null
      if (c) ring = toHex(c)
    }
    if (!ring && !browserRing && (cs.borderTopColor + cs.borderTopWidth) !== b.border && parseFloat(cs.borderTopWidth) > 0) { const c = solidOn(parse(cs.borderTopColor), under); if (c) ring = toHex(c) }
    // A change of background alone counts as a focus mark when it is a change you can see: the focused colour is read against the unfocused one.
    let shift = null
    if (!ring && !browserRing && cs.backgroundColor !== b.bg) {
      const now = solidOn(parse(cs.backgroundColor), under)
      const was0 = solidOn(parse(b.bg), under) || under
      if (now && was0) { ring = toHex(now); shift = toHex(was0) }
    }
    el.style.removeProperty('transition')
    if (prior) el.style.setProperty('transition', prior, priorPri)
    if (!browserRing) focus.push({ sel: sel(el), ring, around: shift || around, ...(shift ? { change: true } : {}) })
    if (!el.getAttribute('style')) el.removeAttribute('style')
  }
  try { if (document.activeElement && document.activeElement !== was) document.activeElement.blur() } catch (e) { /* nothing to put back */ }
  const root = document.documentElement
  return {
    page: { lang: !!(root.getAttribute('lang') || '').trim(), title: !!(document.title || '').trim(), main: !!document.querySelector('main, [role="main"]'), h1: document.querySelectorAll('h1').length },
    texts: texts.slice(0, 800),
    colors: [...colors].map(([value, uses]) => ({ value, uses })),
    fonts: [...fonts].map(([family, uses]) => ({ family, uses })),
    inlineStyles,
    images,
    controls: controls.slice(0, 800),
    headings: headings.slice(0, 400),
    fakeControls: [...new Set(fakeControls)].slice(0, 200),
    truncated: truncated || texts.length > 800 || controls.length > 800,
    charts,
    fields: fields.slice(0, 60),
    toggles: toggles.slice(0, 60),
    focus: focus.slice(0, 60),
  }
})()`

/** Anything with a puppeteer-style evaluate: a page from puppeteer or puppeteer-core, or a stand-in in a test. */
export type Readable = { evaluate(source: string): Promise<unknown> }

/** Reads the snapshot off an open page. */
export async function collect(page: Readable): Promise<Snapshot> {
  return (await page.evaluate(COLLECT_SOURCE)) as Snapshot
}
