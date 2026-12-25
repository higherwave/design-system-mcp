// The one rule set (David, 2026-12-18). A rule is one thing with one flag, whether it is read off a rendered page (a prototype, a watched page) or off a page's
// source (a repo, CI, the MCP server's validate_page): the two engines are detectors for the same rules, so a design cannot pass one check and fail the other.
//
//   flag     warn: reported, and the page may still go on, with the warning shown. block: refused (at upload and at promotion) and fails a CI check. There is no Off.
//   default  Harmonic sets each rule's flag, and leans toward block: the accessibility rules block. A team may only TIGHTEN a rule (warn to block), never loosen one.
//   group    how a Rules screen finds a rule: accessibility, colors and type, spacing and layout, components, charts.
//
// Ids: where a rendered rule exists its id is the rule's id; a source rule that checks the same thing is an alias of it (`source`). Ids that stored data
// already uses (a pack's profile, a repo's modes, an earlier check's findings) keep reading: `unifiedIdOf` takes either engine's id.

export type Flag = 'warn' | 'block'
export const FLAGS: readonly Flag[] = ['warn', 'block']
export type RuleGroup = 'accessibility' | 'colors-and-type' | 'spacing-and-layout' | 'components' | 'charts'
export const RULE_GROUPS: readonly { id: RuleGroup; title: string; says: string }[] = [
  { id: 'accessibility', title: 'Accessibility', says: 'People using a keyboard, a screen reader or low vision can read and use the page.' },
  { id: 'colors-and-type', title: 'Colors and type', says: 'Colors and type come from the design system, so a brand change or a dark theme reaches every page.' },
  { id: 'spacing-and-layout', title: 'Spacing and layout', says: 'Spacing, sizes and layers come from the system, not from one-off values.' },
  { id: 'components', title: 'Components', says: 'Pages are built from the system’s own parts, which are already checked.' },
  { id: 'charts', title: 'Charts', says: 'A chart can be read without seeing its colors, and does not mislead.' },
]

/** Where a rule can be detected: a rendered page, the page's code, or both. */
export type AppliesTo = 'page' | 'code' | 'both'

export type UnifiedRule = {
  id: string
  title: string
  reason: string
  fix: string
  group: RuleGroup
  /** Harmonic's flag for the rule. */
  flag: Flag
  appliesTo: AppliesTo
  /** The source-engine rule ids that detect it in code (the older ids stay readable). */
  source: readonly string[]
}

const r = (id: string, group: RuleGroup, flag: Flag, appliesTo: AppliesTo, source: string[], title: string, reason: string, fix: string): UnifiedRule => ({ id, group, flag, appliesTo, source, title, reason, fix })

export const RULE_SET: readonly UnifiedRule[] = [
  // Accessibility: block, except the newest (non-text-contrast starts as warn for one release, 2026-12-24).
  r('text-contrast', 'accessibility', 'block', 'page', [], 'Text is readable against its background', 'Low-contrast text is hard or impossible to read for many people, in bright light, and on poor screens. WCAG asks for 4.5 to 1 (3 to 1 for large text).', 'Use a text and background pair from the design system, which are checked at release.'),
  r('image-alt', 'accessibility', 'block', 'both', ['a11y-missing-alt'], 'Images have a text alternative', 'A screen reader announces an image with no alternative as its file name, or skips it. An empty alt marks a purely decorative image and is fine.', 'Add alt text that says what the image shows, or alt="" when it is only decoration.'),
  r('control-name', 'accessibility', 'block', 'both', ['a11y-icon-button-label'], 'Links, buttons and fields have a name', 'A control with no name is announced as just "button" or "edit text", so a person using a screen reader or voice control cannot tell what it does.', 'Give it visible text, a label, or an aria-label that says what it does.'),
  r('page-language', 'accessibility', 'block', 'page', [], 'The page says what language it is in', 'Screen readers choose a voice and pronunciation from the page language.', 'Set the lang attribute on the html element, like lang="en".'),
  r('real-controls', 'accessibility', 'block', 'both', ['a11y-clickable-non-interactive'], 'Controls are real buttons and links', 'A clickable div has no keyboard support, no focus behavior and no role unless each is rebuilt by hand, which is where accessibility is usually lost.', 'Use a button for an action and a link for a destination.'),
  r('target-size', 'accessibility', 'block', 'page', [], 'Controls are large enough to hit', 'A small target is hard to tap or click for people with limited dexterity, on touch screens and with a tremor. WCAG 2.2 asks for at least 24 by 24 pixels.', 'Make the control at least 24 by 24 pixels, or leave space around it.'),
  r('heading-order', 'accessibility', 'block', 'page', [], 'Headings go in order', 'People who move by headings rely on the levels to understand the page. A jump from a heading 2 to a heading 4 hides a level.', 'Do not skip heading levels, and start the page with a heading 1.'),
  r('page-structure', 'accessibility', 'block', 'page', [], 'The page has a title and a main area', 'A title names the page in a tab and to a screen reader; a main landmark lets people skip straight to the content.', 'Add a title element and wrap the page content in a main element.'),
  r('non-text-contrast', 'accessibility', 'warn', 'page', [], 'Field borders, switches, focus marks and chart marks can be seen', 'A field, checkbox or switch whose edge blends into the page, a control with no visible focus mark, or a chart mark that fades into its background cannot be found or read by people with low vision or by anyone using the keyboard. WCAG 2.2 asks for 3 to 1 for the parts of a control that show where it is and what state it is in, for the focus indicator, and for graphics needed to understand the content.', 'Give a text field, checkbox, radio or switch a border (or a fill) at least 3 to 1 against what it sits on, a visible focus outline (or a background change) at least 3 to 1, and draw chart marks at least 3 to 1 against the chart background. Use the design system\'s input-border and ring tokens.'),
  // Colors and type.
  r('off-palette-color', 'colors-and-type', 'warn', 'both', ['no-inline-hex-colors', 'no-color-functions'], 'Colors come from the design system', 'A color that is not a design-system color will not follow a brand change, a dark theme or a contrast fix, and it multiplies over time.', 'Use a design-system color token instead of a one-off value.'),
  r('off-palette-font', 'colors-and-type', 'warn', 'page', [], 'Text uses the design-system typeface', 'A different typeface looks like a different product and will not follow a change to the system font.', 'Use the design-system font family.'),
  r('no-raw-type-values', 'colors-and-type', 'warn', 'code', ['no-raw-type-values'], 'Type is set by a type role', 'Hand-set font sizes and line heights make every page a little different.', 'Use a type role from the design system instead of a font size or line height.'),
  r('type-role-unknown', 'colors-and-type', 'block', 'code', ['type-role-unknown'], 'Type roles exist in the design system', 'A role the system does not have breaks the build after the check has passed.', 'Use a type role the design system lists.'),
  r('heading-roles', 'colors-and-type', 'warn', 'code', ['heading-roles'], 'Headings use heading type roles', 'A heading set in body type reads as body text, and the page loses its outline.', 'Set a heading in a heading type role.'),
  // Spacing and layout.
  r('inline-style', 'spacing-and-layout', 'warn', 'both', ['no-inline-style'], 'Styles are not written inline', 'A style written on the element bypasses the design system, cannot be themed, and is easy to copy into the next page.', 'Move the style into a class that uses the design-system tokens.'),
  r('no-raw-px', 'spacing-and-layout', 'warn', 'code', ['no-raw-px'], 'Spacing and sizes use tokens, not px', 'Raw pixel values drift from the spacing scale and do not grow with text size.', 'Use a spacing or size token.'),
  r('no-numeric-z-index', 'spacing-and-layout', 'warn', 'code', ['no-numeric-z-index'], 'Layers use layer tokens', 'Numbered z-index values fight each other; layer tokens keep menus over panels.', 'Use a layer token instead of a number.'),
  // Components.
  r('component-not-in-allowlist', 'components', 'block', 'code', ['component-not-in-allowlist'], 'Only components the system allows', 'Components outside the allowlist have not been checked against the design system.', 'Use a component from the design system’s list, or ask for the new one to be added.'),
  r('component-restricted', 'components', 'block', 'code', ['component-restricted'], 'Restricted components are not used', 'The team chose an alternative for these, and says why.', 'Use the alternative the design system names.'),
  r('no-whole-library-import', 'components', 'block', 'code', ['no-whole-library-import'], 'The library is imported by name', 'A whole-library or deep import skips the allowlist.', 'Import the components you use by name.'),
  r('no-design-component-markup', 'components', 'block', 'code', ['no-design-component-markup'], 'No prototype markup left in the code', 'Prototype bindings in shipped code mean the page was not finished.', 'Remove the prototype bindings and use the design system’s components.'),
  r('no-raw-html-primitives', 'components', 'warn', 'code', ['no-raw-html-primitives'], 'Buttons, fields and tables come from the library', 'A hand-made button or table loses the library’s keyboard and screen reader support.', 'Use the library’s button, field or table.'),
  r('no-hand-rolled-side-panel', 'components', 'warn', 'code', ['no-hand-rolled-side-panel'], 'Side panels use the system’s panel', 'A hand-built panel misses focus handling and the close behaviour people expect.', 'Use the design system’s side panel.'),
  // Charts.
  r('chart-text-alternative', 'charts', 'block', 'page', [], 'Charts have a name and a text alternative', 'A chart is a picture of numbers. Without a name and a written summary or the same numbers as a table, a screen reader announces "image" or reads a jumble of axis labels, and the finding is lost.', 'Name the chart (aria-labelledby its title) and give it a one-sentence summary (aria-describedby) or a "Show as table" view.'),
  r('chart-legend', 'charts', 'warn', 'page', [], 'Series are not told apart by colour alone', 'About one man in twelve does not see some colours apart, and colours vanish in print and high-contrast modes. A chart with two or more colours needs words that say which is which.', 'Add a legend whose entries name each series, or label each series on the chart.'),
  r('bars-from-zero', 'charts', 'warn', 'page', [], 'Bars start at zero', 'People compare bars by their length. When the axis starts above zero, a small difference looks large and the chart misleads, even when every number on it is right.', 'Start the value axis at zero, or show the values as a line or dots, which do not need a zero.'),
  r('pie-slices', 'charts', 'warn', 'page', [], 'Pies have five slices at most', 'Angles are hard to compare, and past five slices the small ones cannot be read or told apart; their colours run out too.', 'Fold the smallest parts into "Other", or show the parts as sorted bars.'),
]

const BY_ID = new Map(RULE_SET.map((x) => [x.id, x]))
const ALIAS = new Map(RULE_SET.flatMap((x) => [[x.id, x.id] as const, ...x.source.map((s) => [s, x.id] as const)]))

/** The rule an engine's id belongs to (a rendered id, a source id, or the rule's own id); undefined for an id that is not in the set (an owner's own rule). */
export const unifiedIdOf = (engineId: string): string | undefined => ALIAS.get(engineId)
export const ruleFor = (id: string): UnifiedRule | undefined => BY_ID.get(unifiedIdOf(id) ?? id)

/** The flag a rule has after a team's choices: Harmonic's, or block if the team chose block. A team can only tighten, so a team's warn on a blocking rule changes nothing, and anything that is not warn or block (the old "off") is ignored. */
export function flagFor(ruleId: string, teamFlags?: Record<string, string>): Flag {
  const rule = ruleFor(ruleId)
  const base: Flag = rule?.flag ?? 'block'
  const mine = teamFlags?.[ruleId] ?? teamFlags?.[rule?.id ?? ''] ?? rule?.source.map((s) => teamFlags?.[s]).find((x) => x)
  return base === 'block' || mine === 'block' || mine === 'enforce' || mine === 'error' ? 'block' : 'warn'
}
