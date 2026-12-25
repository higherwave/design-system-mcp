// Rendered-page rules, pack 1.0: what a page is checked against once a browser has drawn it. A rule is a pure function of a "snapshot" (facts a browser read off the page: colors,
// sizes, names, never the words on it), so the same rule gives the same answer in a test, in a check and in a dry run over pages already checked. Reading the snapshot needs a
// browser and is the app's job; nothing here opens a page.
//
// These are the rules every workspace gets and none can switch off (owners add their own from TEMPLATES). Each carries its reason and its fix, because a rule people cannot
// understand gets worked around. They help find problems that matter for accessibility; passing them is evidence, never a claim that a page is "compliant".
import { contrastRatio } from './contrast.js';
import { flagFor } from './ruleSet.js';
export const RULE_PACK = '1.3';
const RENDERED_RULES = [
    { id: 'text-contrast', title: 'Text is readable against its background', severity: 'error', reason: 'Low-contrast text is hard or impossible to read for many people, in bright light, and on poor screens. WCAG asks for 4.5 to 1 (3 to 1 for large text).', fix: 'Use a text and background pair from the design system, which are checked at release.', appliesTo: 'Every piece of text on a plain background' },
    { id: 'image-alt', title: 'Images have a text alternative', severity: 'error', reason: 'A screen reader announces an image with no alternative as its file name, or skips it. An empty alt marks a purely decorative image and is fine.', fix: 'Add alt text that says what the image shows, or alt="" when it is only decoration.', appliesTo: 'Every image' },
    { id: 'control-name', title: 'Links, buttons and fields have a name', severity: 'error', reason: 'A control with no name is announced as just "button" or "edit text", so a person using a screen reader or voice control cannot tell what it does.', fix: 'Give it visible text, a label, or an aria-label that says what it does.', appliesTo: 'Every link, button and field' },
    { id: 'page-language', title: 'The page says what language it is in', severity: 'error', reason: 'Screen readers choose a voice and pronunciation from the page language.', fix: 'Set the lang attribute on the html element, like lang="en".', appliesTo: 'The page' },
    { id: 'off-palette-color', title: 'Colors come from the design system', severity: 'warning', reason: 'A color that is not a design-system color will not follow a brand change, a dark theme or a contrast fix, and it multiplies over time.', fix: 'Use a design-system color token instead of a one-off value.', appliesTo: 'Every color the page paints with' },
    { id: 'off-palette-font', title: 'Text uses the design-system typeface', severity: 'warning', reason: 'A different typeface looks like a different product and will not follow a change to the system font.', fix: 'Use the design-system font family.', appliesTo: 'Every piece of text' },
    { id: 'inline-style', title: 'Styles are not written inline', severity: 'warning', reason: 'A style written on the element bypasses the design system, cannot be themed, and is easy to copy into the next page.', fix: 'Move the style into a class that uses the design-system tokens.', appliesTo: 'Every element' },
    { id: 'real-controls', title: 'Controls are real buttons and links', severity: 'warning', reason: 'A clickable div has no keyboard support, no focus behavior and no role unless each is rebuilt by hand, which is where accessibility is usually lost.', fix: 'Use a button for an action and a link for a destination.', appliesTo: 'Anything clickable' },
    { id: 'target-size', title: 'Controls are large enough to hit', severity: 'warning', reason: 'A small target is hard to tap or click for people with limited dexterity, on touch screens and with a tremor. WCAG 2.2 asks for at least 24 by 24 pixels.', fix: 'Make the control at least 24 by 24 pixels, or leave space around it.', appliesTo: 'Every control that is not a link inside a line of text' },
    { id: 'heading-order', title: 'Headings go in order', severity: 'warning', reason: 'People who move by headings rely on the levels to understand the page. A jump from a heading 2 to a heading 4 hides a level.', fix: 'Do not skip heading levels, and start the page with a heading 1.', appliesTo: 'Every heading' },
    { id: 'page-structure', title: 'The page has a title and a main area', severity: 'warning', reason: 'A title names the page in a tab and to a screen reader; a main landmark lets people skip straight to the content.', fix: 'Add a title element and wrap the page content in a main element.', appliesTo: 'The page' },
    { id: 'non-text-contrast', title: 'Field borders, switches, focus marks and chart marks can be seen', severity: 'warning', reason: 'A field whose border blends into the page, or a control with no visible focus mark, cannot be found by people with low vision or by anyone using the keyboard. WCAG 2.2 asks for 3 to 1 for the parts of a control that show where it is and for the focus indicator.', fix: 'Give a text field a border (or a fill) at least 3 to 1 against what it sits on, and a visible focus outline at least 3 to 1. Use the design system\'s input-border and ring tokens.', appliesTo: 'page' },
    // Charts (pack 1.1): what the chart contract asks of every chart slot, checked on the drawn page.
    { id: 'chart-text-alternative', title: 'Charts have a name and a text alternative', severity: 'error', reason: 'A chart is a picture of numbers. Without a name and a written summary or the same numbers as a table, a screen reader announces "image" or reads a jumble of axis labels, and the finding is lost.', fix: 'Name the chart (aria-labelledby its title) and give it a one-sentence summary (aria-describedby) or a "Show as table" view.', appliesTo: 'Every chart' },
    { id: 'chart-legend', title: 'Series are not told apart by colour alone', severity: 'warning', reason: 'About one man in twelve does not see some colours apart, and colours vanish in print and high-contrast modes. A chart with two or more colours needs words that say which is which.', fix: 'Add a legend whose entries name each series, or label each series on the chart.', appliesTo: 'Every chart drawn in two or more colours' },
    { id: 'bars-from-zero', title: 'Bars start at zero', severity: 'warning', reason: 'People compare bars by their length. When the axis starts above zero, a small difference looks large and the chart misleads, even when every number on it is right.', fix: 'Start the value axis at zero, or show the values as a line or dots, which do not need a zero.', appliesTo: 'Every bar chart' },
    { id: 'pie-slices', title: 'Pies have five slices at most', severity: 'warning', reason: 'Angles are hard to compare, and past five slices the small ones cannot be read or told apart; their colours run out too.', fix: 'Fold the smallest parts into "Other", or show the parts as sorted bars.', appliesTo: 'Every pie and donut chart' },
];
/** The core rules. Each one's severity comes from the one rule set (ruleSet.ts): block is an error, warn is a warning. */
export const CORE_RULES = RENDERED_RULES.map((r) => ({ ...r, severity: flagFor(r.id) === 'block' ? 'error' : 'warning' }));
const MAX_EXAMPLES = 5;
const LARGE_PX = 24;
const LARGE_BOLD_PX = 18.66;
const finding = (rule, severity, hits) => (hits.length ? { rule, severity, count: hits.length, examples: [...new Set(hits)].slice(0, MAX_EXAMPLES) } : null);
const firstFamily = (f) => f.split(',')[0].trim().replace(/^["']|["']$/g, '').toLowerCase();
const GENERIC_FONT = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-[a-z-]+|inherit|initial|unset|-apple-system|blinkmacsystemfont)$/;
/**
 * Runs the core rules over a snapshot. `palette` is the colors of the workspace's design system (lowercase #rrggbb) and `fontFamily` its typeface; the score is 100 less
 * what each failing rule costs: an error costs 15 and a warning 5, plus a point (two for an error) for each further instance, up to five. It is a way to compare and to watch a page
 * improve, not a grade: the findings are the point.
 */
export function evaluate(snap, palette, fontFamily, extra = {}) {
    const found = [];
    const sev = (id) => (flagFor(id, extra.flags) === 'block' ? 'error' : 'warning');
    const allowed = new Set(palette.map((c) => c.toLowerCase()));
    const contrast = snap.texts.flatMap((t) => {
        if (t.bg === null)
            return [];
        const large = t.size >= LARGE_PX || (t.bold && t.size >= LARGE_BOLD_PX);
        const needs = large ? 3 : 4.5;
        const ratio = contrastRatio(t.fg, t.bg);
        return ratio < needs ? [`${t.sel}: ${Math.round(ratio * 10) / 10} to 1, needs ${needs}`] : [];
    });
    found.push(finding('text-contrast', sev('text-contrast'), contrast));
    found.push(finding('image-alt', sev('image-alt'), snap.images.missingAlt));
    found.push(finding('control-name', sev('control-name'), snap.controls.filter((c) => !c.named).map((c) => c.sel)));
    found.push(snap.page.lang ? null : { rule: 'page-language', severity: sev('page-language'), count: 1, examples: ['html'] });
    const offColors = snap.colors.filter((c) => !allowed.has(c.value.toLowerCase()));
    found.push(offColors.length ? { rule: 'off-palette-color', severity: sev('off-palette-color'), count: offColors.length, examples: [...offColors].sort((a, b) => b.uses - a.uses).slice(0, MAX_EXAMPLES).map((c) => `${c.value} (${c.uses} uses)`) } : null);
    const wanted = firstFamily(fontFamily);
    const offFonts = snap.fonts.filter((f) => f.family !== wanted && !GENERIC_FONT.test(f.family));
    found.push(offFonts.length ? { rule: 'off-palette-font', severity: sev('off-palette-font'), count: offFonts.length, examples: offFonts.slice(0, MAX_EXAMPLES).map((f) => `${f.family} (${f.uses} uses)`) } : null);
    found.push(snap.inlineStyles ? { rule: 'inline-style', severity: sev('inline-style'), count: snap.inlineStyles, examples: [`${snap.inlineStyles} elements have a style attribute`] } : null);
    found.push(finding('real-controls', sev('real-controls'), snap.fakeControls));
    found.push(finding('target-size', sev('target-size'), snap.controls.filter((c) => !c.inline && (c.w < 24 || c.h < 24)).map((c) => `${c.sel}: ${Math.round(c.w)} by ${Math.round(c.h)}`)));
    const jumps = [];
    let prev = 0;
    for (const level of snap.headings) {
        if (level > prev + 1)
            jumps.push(prev === 0 ? `starts at heading ${level}` : `heading ${prev} to heading ${level}`);
        prev = level;
    }
    found.push(finding('heading-order', sev('heading-order'), jumps));
    const structure = [...(snap.page.title ? [] : ['no title']), ...(snap.page.main ? [] : ['no main area']), ...(snap.page.h1 === 0 ? ['no heading 1'] : [])];
    found.push(finding('page-structure', sev('page-structure'), structure));
    const NON_TEXT = 3;
    const edges = (snap.fields ?? []).flatMap((f) => {
        if (f.around === null)
            return [];
        const best = Math.max(f.edge ? contrastRatio(f.edge, f.around) : 1, f.fill ? contrastRatio(f.fill, f.around) : 1);
        return best < NON_TEXT ? [`${f.sel}: ${f.edge || f.fill ? `border or fill ${Math.round(best * 10) / 10} to 1` : 'no border or fill'}, needs ${NON_TEXT}`] : [];
    });
    const rings = (snap.focus ?? []).flatMap((f) => {
        if (f.ring === null)
            return [`${f.sel}: no visible focus mark`];
        if (f.around === null)
            return [];
        const ratio = contrastRatio(f.ring, f.around);
        return ratio < NON_TEXT ? [`${f.sel}: ${f.change ? 'focus colour change' : 'focus ring'} ${Math.round(ratio * 10) / 10} to 1, needs ${NON_TEXT}`] : [];
    });
    const toggles = (snap.toggles ?? []).flatMap((t) => {
        if (t.around === null)
            return [];
        const best = Math.max(t.edge ? contrastRatio(t.edge, t.around) : 1, t.fill ? contrastRatio(t.fill, t.around) : 1);
        const state = t.on === null ? '' : t.on ? ', on' : ', off';
        return best < NON_TEXT ? [`${t.sel} (${t.kind}${state}): ${t.edge || t.fill ? `border or fill ${Math.round(best * 10) / 10} to 1` : 'no border or fill'}, needs ${NON_TEXT}`] : [];
    });
    const marks = (snap.charts ?? []).flatMap((c) => {
        if (!c.around || !c.markColours)
            return [];
        const weak = c.markColours.filter((m) => contrastRatio(m, c.around) < NON_TEXT);
        return weak.length ? [`${c.sel}: ${weak.length === 1 ? `a mark in ${weak[0]}` : `${weak.length} mark colours (${weak.slice(0, 3).join(', ')})`} below ${NON_TEXT} to 1 on the chart background`] : [];
    });
    found.push(finding('non-text-contrast', sev('non-text-contrast'), [...edges, ...rings, ...toggles, ...marks]));
    const charts = snap.charts ?? [];
    found.push(finding('chart-text-alternative', sev('chart-text-alternative'), charts.flatMap((c) => (!c.named || !c.alternative ? [`${c.sel}: ${[!c.named && 'no name', !c.alternative && 'no summary or table'].filter(Boolean).join(', ')}`] : []))));
    found.push(finding('chart-legend', sev('chart-legend'), charts.flatMap((c) => (c.colours >= 2 && c.legend === 0 ? [`${c.sel}: ${c.colours} colours and no legend`] : []))));
    found.push(finding('bars-from-zero', sev('bars-from-zero'), charts.flatMap((c) => (c.bars && c.bars.count >= 2 && c.bars.base !== null && c.bars.base !== 0 ? [`${c.sel}: bars start at ${c.bars.base}`] : []))));
    found.push(finding('pie-slices', sev('pie-slices'), charts.flatMap((c) => (c.slices > 5 ? [`${c.sel}: ${c.slices} slices`] : []))));
    for (const rule of extra.custom ?? []) {
        if (rule.enabled === false || (rule.product !== null && rule.product !== extra.product))
            continue;
        found.push(runCustom(rule, snap));
    }
    const findings = found.filter((f) => !!f);
    const counted = findings;
    const cost = counted.reduce((n, f) => n + (f.severity === 'error' ? 15 + Math.min(f.count - 1, 5) * 2 : 5 + Math.min(f.count - 1, 5)), 0);
    return {
        findings,
        errors: counted.filter((f) => f.severity === 'error').length,
        warnings: counted.filter((f) => f.severity === 'warning').length,
        score: Math.max(0, 100 - cost),
    };
}
export const TEMPLATES = [
    { id: 'min-text-size', title: 'Smallest text size', description: 'Text must be at least this size.', params: [{ key: 'px', label: 'Smallest size (px)', type: 'number', min: 8, max: 48, default: 14, help: 'Text drawn smaller than this is flagged.' }] },
    { id: 'min-contrast', title: 'Stricter contrast', description: 'Text must meet a higher contrast than the core rule asks for.', params: [{ key: 'ratio', label: 'Contrast needed (to 1)', type: 'number', min: 3, max: 21, default: 7, help: 'WCAG AAA asks for 7 to 1 for body text.' }] },
    { id: 'min-target-size', title: 'Larger touch targets', description: 'Controls must be at least this large.', params: [{ key: 'px', label: 'Smallest side (px)', type: 'number', min: 24, max: 96, default: 44, help: 'Controls narrower or shorter than this are flagged. Links inside a line of text are exempt.' }] },
    { id: 'max-inline-styles', title: 'Limit inline styles', description: 'A page may have at most this many elements with an inline style.', params: [{ key: 'n', label: 'Most allowed', type: 'number', min: 0, max: 1000, default: 0, help: 'Zero means none.' }] },
    { id: 'one-h1', title: 'One main heading', description: 'A page has exactly one heading 1.', params: [] },
    { id: 'allowed-fonts', title: 'Allowed typefaces', description: 'Text may use only these typefaces (plus generic families like sans-serif).', params: [{ key: 'fonts', label: 'Typefaces', type: 'list', default: ['inter'], help: 'One name per line or separated by commas, like Inter.' }] },
    { id: 'deny-colors', title: 'Forbidden colors', description: 'These colors must not appear on the page.', params: [{ key: 'colors', label: 'Colors', type: 'list', default: ['#ff0000'], help: 'Six-digit hex colors, like #ff0000.' }] },
];
const HEXC = /^#[0-9a-f]{6}$/i;
/** Whether the parameters suit the template, with them tidied; otherwise what to tell the person. */
export function checkRuleParams(template, raw) {
    const t = TEMPLATES.find((x) => x.id === template);
    if (!t)
        return { ok: false, reason: 'Choose one of the templates.', field: 'template' };
    const given = (raw && typeof raw === 'object' ? raw : {});
    const out = {};
    for (const p of t.params) {
        const v = given[p.key];
        if (p.type === 'number') {
            const n = typeof v === 'number' ? v : Number(v);
            if (v === undefined || v === '' || !Number.isFinite(n))
                return { ok: false, reason: `${p.label}: enter a number.`, field: p.key };
            if ((p.min !== undefined && n < p.min) || (p.max !== undefined && n > p.max))
                return { ok: false, reason: `${p.label}: use a number from ${p.min} to ${p.max}.`, field: p.key };
            out[p.key] = n;
        }
        else {
            const items = (Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[\n,]/) : []).map((x) => String(x).trim()).filter(Boolean);
            if (!items.length || items.length > 20)
                return { ok: false, reason: `${p.label}: give between 1 and 20.`, field: p.key };
            if (template === 'deny-colors') {
                const bad = items.find((c) => !HEXC.test(c));
                if (bad)
                    return { ok: false, reason: `"${bad}" is not a color. Use six hexadecimal digits, like #ff0000.`, field: p.key };
                out[p.key] = [...new Set(items.map((c) => c.toLowerCase()))];
            }
            else {
                if (items.some((x) => !/^[A-Za-z0-9 ._'-]{1,60}$/.test(x)))
                    return { ok: false, reason: `${p.label}: use plain typeface names.`, field: p.key };
                out[p.key] = [...new Set(items.map((x) => x.toLowerCase()))];
            }
        }
    }
    return { ok: true, params: out };
}
/** One owner's rule over one snapshot: a finding, or null when the page passes. */
export function runCustom(rule, snap) {
    const num = (k) => Number(rule.params[k]);
    const list = (k) => rule.params[k] ?? [];
    let hits = [];
    switch (rule.template) {
        case 'min-text-size':
            hits = snap.texts.filter((t) => t.size < num('px')).map((t) => `${t.sel}: ${Math.round(t.size * 10) / 10}px, needs ${num('px')}px`);
            break;
        case 'min-contrast':
            hits = snap.texts.flatMap((t) => (t.bg !== null && contrastRatio(t.fg, t.bg) < num('ratio') ? [`${t.sel}: ${Math.round(contrastRatio(t.fg, t.bg) * 10) / 10} to 1, needs ${num('ratio')}`] : []));
            break;
        case 'min-target-size':
            hits = snap.controls.filter((c) => !c.inline && (c.w < num('px') || c.h < num('px'))).map((c) => `${c.sel}: ${Math.round(c.w)} by ${Math.round(c.h)}`);
            break;
        case 'max-inline-styles':
            hits = snap.inlineStyles > num('n') ? [`${snap.inlineStyles} elements have an inline style (at most ${num('n')})`] : [];
            break;
        case 'one-h1':
            hits = snap.page.h1 === 1 ? [] : [snap.page.h1 === 0 ? 'no heading 1' : `${snap.page.h1} heading 1s`];
            break;
        case 'allowed-fonts': {
            const ok = new Set(list('fonts').map((f) => f.toLowerCase()));
            hits = snap.fonts.filter((f) => !ok.has(f.family) && !GENERIC_FONT.test(f.family)).map((f) => `${f.family} (${f.uses} uses)`);
            break;
        }
        case 'deny-colors': {
            const bad = new Set(list('colors').map((c) => c.toLowerCase()));
            hits = snap.colors.filter((c) => bad.has(c.value.toLowerCase())).map((c) => `${c.value} (${c.uses} uses)`);
            break;
        }
    }
    if (!hits.length)
        return null;
    return { rule: `custom:${rule.id}`, title: rule.name, severity: rule.severity, count: hits.length, examples: [...new Set(hits)].slice(0, MAX_EXAMPLES) };
}
