export declare const RULE_PACK = "1.3";
export type Severity = 'error' | 'warning';
export type TextFact = {
    sel: string;
    fg: string;
    bg: string | null;
    size: number;
    bold: boolean;
    family: string;
};
export type ControlFact = {
    sel: string;
    tag: string;
    kind: 'link' | 'button' | 'field';
    named: boolean;
    w: number;
    h: number;
    inline: boolean;
};
/** A chart the browser found on the page (a chart library's drawing, or an SVG of bars on one baseline or of pie slices; a canvas from a chart library). */
export type ChartFact = {
    sel: string;
    /** It has a name: aria-label, aria-labelledby, an SVG title, or the caption of the figure it is in. */
    named: boolean;
    /** It has a written summary or the same numbers as a table: aria-describedby, an SVG desc, a figure caption long enough to be a summary (40 characters or
     *  more), or a table or a "table" control beside it. */
    alternative: boolean;
    /** How many distinct colours its marks are drawn in (greys, black and white left out: those are axes, gridlines and labels). */
    colours: number;
    /** How many legend entries name its series (text inside an element marked as a legend). */
    legend: number;
    /** Its bars, when it draws them: how many, and the value its axis shows where the bars start (null when no axis label sits there). */
    bars: {
        count: number;
        base: number | null;
    } | null;
    /** How many slices, when it draws a pie or donut. */
    slices: number;
    /** The colours its marks (bars, areas, lines, slices) are drawn in, and what the chart sits on (pack 1.3). Missing in older snapshots. */
    markColours?: string[];
    around?: string | null;
};
/** A text field's edge as the browser drew it. `edge` is the strongest visible border (blended over what is behind it), `fill` its own background when it has one; `around` is what the field sits on.
 *  A field wrapped in a box that draws the border counts that box's edge. Null: nothing visible, or `around` is a picture and cannot be measured. */
export type FieldEdgeFact = {
    sel: string;
    edge: string | null;
    fill: string | null;
    around: string | null;
};
/** What showed when a control was given the keyboard focus: the colour of its outline, shadow ring or new border, or null when nothing changed. `around` is what it sits on. The browser's own two-tone ring is not
 *  recorded (it shows on any background). */
export type FocusFact = {
    sel: string;
    ring: string | null;
    around: string | null; /** True when only the background changed: `ring` is the focused colour and `around` the unfocused one. */
    change?: boolean;
};
/** A checkbox, radio or switch a team draws itself (the browser's own drawing is not read): the strongest border or its own fill in the state it is in (`on`), against what it sits on (pack 1.3). */
export type ToggleFact = {
    sel: string;
    kind: 'checkbox' | 'radio' | 'switch';
    on: boolean | null;
    edge: string | null;
    fill: string | null;
    around: string | null;
};
export type Snapshot = {
    page: {
        lang: boolean;
        title: boolean;
        main: boolean;
        h1: number;
    };
    /** Text on the page with the colors it is drawn in. `bg` is null where the background is a picture or gradient, which cannot be measured. */
    texts: TextFact[];
    /** Every color the page paints with (text, background, border) and how many times. */
    colors: {
        value: string;
        uses: number;
    }[];
    /** The first font family of each piece of text and how many times. */
    fonts: {
        family: string;
        uses: number;
    }[];
    inlineStyles: number;
    images: {
        total: number;
        missingAlt: string[];
    };
    controls: ControlFact[];
    headings: number[];
    /** Things made to act like controls without being one (a div with a click handler or a button role). */
    fakeControls: string[];
    /** True when the page had more than the snapshot keeps, so the counts are a floor. */
    truncated: boolean;
    /** Charts on the page. Missing in snapshots taken before rule pack 1.1: the chart rules then find nothing rather than guess. */
    charts?: ChartFact[];
    /** Text fields, and the first controls given the keyboard focus (pack 1.2). Missing in older snapshots: the non-text rule then finds nothing rather than guess. */
    fields?: FieldEdgeFact[];
    focus?: FocusFact[];
    /** Checkboxes, radios and switches (pack 1.3). */
    toggles?: ToggleFact[];
};
export type RuleDef = {
    id: string;
    title: string;
    severity: Severity;
    reason: string;
    fix: string;
    appliesTo: string;
};
/** The core rules. Each one's severity comes from the one rule set (ruleSet.ts): block is an error, warn is a warning. */
export declare const CORE_RULES: RuleDef[];
/** `title` is set for an owner's rule (a core rule's title is looked up by its id). Every finding counts: a rule is never set aside (retired 2026-12-18). */
export type Finding = {
    rule: string;
    severity: Severity;
    count: number;
    examples: string[];
    title?: string;
};
export type CheckResult = {
    findings: Finding[];
    errors: number;
    warnings: number;
    score: number;
};
/**
 * Runs the core rules over a snapshot. `palette` is the colors of the workspace's design system (lowercase #rrggbb) and `fontFamily` its typeface; the score is 100 less
 * what each failing rule costs: an error costs 15 and a warning 5, plus a point (two for an error) for each further instance, up to five. It is a way to compare and to watch a page
 * improve, not a grade: the findings are the point.
 */
export declare function evaluate(snap: Snapshot, palette: string[], fontFamily: string, extra?: Extra): CheckResult;
export type Param = {
    key: string;
    label: string;
    type: 'number' | 'list';
    min?: number;
    max?: number;
    default: number | string[];
    help: string;
};
export type Template = {
    id: string;
    title: string;
    description: string;
    params: Param[];
};
export declare const TEMPLATES: Template[];
export type CustomRule = {
    id: string;
    name: string;
    template: string;
    params: Record<string, number | string[]>;
    severity: Severity;
    product: string | null;
    enabled?: boolean;
};
/** `flags`: a team's own flags by rule id; a team can only tighten a rule (warn to block), see flagFor. */
export type Extra = {
    custom?: CustomRule[];
    product?: string | null;
    flags?: Record<string, string>;
};
/** Whether the parameters suit the template, with them tidied; otherwise what to tell the person. */
export declare function checkRuleParams(template: string, raw: unknown): {
    ok: true;
    params: Record<string, number | string[]>;
} | {
    ok: false;
    reason: string;
    field: string;
};
/** One owner's rule over one snapshot: a finding, or null when the page passes. */
export declare function runCustom(rule: CustomRule, snap: Snapshot): Finding | null;
