/** What a prop takes. `records` is a list of free-form rows (a table's rows, keyed by its columns); `action` is the label of something the app wires. */
export type PropSpec = {
    type: 'text' | 'number' | 'boolean' | 'date' | 'action' | 'records';
    required?: boolean;
    description: string;
} | {
    type: 'enum';
    values: string[];
    required?: boolean;
    description: string;
} | {
    type: 'list';
    of: Record<string, PropSpec>;
    required?: boolean;
    description: string;
};
/** The states a slot can be asked to show. A mapping must be able to show every state its slot lists. */
export declare const SLOT_STATES: readonly ['default', 'empty', 'loading', 'error', 'many', 'selected', 'expanded', 'disabled', 'open', 'closed', 'dirty', 'saving', 'done'];
export type SlotState = (typeof SLOT_STATES)[number];
/** Slots are grouped by the job a person is doing on the page. */
export declare const SLOT_GROUPS: readonly ['orient', 'find-and-compare', 'understand', 'decide-and-approve', 'create-and-edit', 'collaborate-and-administer', 'states'];
export type SlotGroup = (typeof SLOT_GROUPS)[number];
export type Slot = {
    id: string;
    /** The job it does, in a person's words. */
    job: string;
    group: SlotGroup;
    props: Record<string, PropSpec>;
    states: SlotState[];
    /** What any mapping must do for people using a keyboard, a screen reader or reduced motion. Checked by review, and by rules where a rule can. */
    a11y: string[];
    /** True when a pattern may place other slots inside this one (a panel, a wizard step). */
    children?: boolean;
    /** Where the Design system catalog lists it: the Slots section unless it shows data (key figures, charts). */
    section?: SlotSection;
    /** True for a chart: it carries the whole chart contract (CHART_CONTRACT) as well as its own props, states and requirements. */
    chart?: boolean;
};
export declare const SLOT_SECTIONS: readonly ['slots', 'data-visualization'];
export type SlotSection = (typeof SLOT_SECTIONS)[number];
/** What every chart shares, whatever it draws: a title and a written summary, the units, its series and rows (the same rows draw the
 *  "Show as table" view), and the states it shows in place of the plot. A chart slot adds its own props to these (chartSlot). */
export declare const CHART_CONTRACT: {
    props: Record<string, PropSpec>;
    states: SlotState[];
    a11y: string[];
};
/** A chart slot: its own props, states and requirements on top of the whole chart contract. */
export declare function chartSlot(slot: Omit<Slot, 'chart' | 'section'>): Slot;
/** How one design system fills one slot. Data only: the code that renders it lives with the system, never in a pack. */
export type SlotMapping = {
    slot: string;
    /** The system's components composed to fill the slot, by name and import path: the library's package, or a path in the app from its root
     *  (src/components/RightPanel) for the app's own components. */
    components: {
        name: string;
        import: string;
    }[];
    /** Slot prop -> how it reaches the components (a component prop, or a short note). Every required prop is here. */
    props: Record<string, string>;
    /** Slot state -> how the system shows it. Every state the slot lists is here. */
    states: Partial<Record<SlotState, string>>;
    /** What the system cannot show yet, in words; an empty list means a full fit. */
    gaps: string[];
    /** Who confirmed the mapping; null until someone has. */
    confirmedBy: string | null;
};
/** A value bound to the page's data (fixtures in a preview, the real API once wired), by a dotted path. */
export type DataBinding = {
    $data: string;
};
export type PropValue = string | number | boolean | null | DataBinding | PropValue[] | {
    [key: string]: PropValue;
};
export type PatternNode = {
    slot: string;
    /** Where on the page: the main column (default), a header band or a side column. */
    area?: 'header' | 'main' | 'aside';
    props?: Record<string, PropValue>;
    /** Slots placed inside this one; only where the slot allows children. */
    children?: PatternNode[];
};
export type PagePattern = {
    id: string;
    /** The job the page does. */
    job: string;
    title: string;
    slots: PatternNode[];
};
/** Everything wrong with a set of slot definitions. Empty = sound. */
export declare function validateSlots(slots: Slot[]): string[];
/** Everything wrong with a page pattern, given the slots it may use. Empty = it can render in any system that maps those slots. */
export declare function validatePattern(pattern: PagePattern, slots: Slot[]): string[];
/** Everything wrong with one mapping, given the slots and, when known, the library's package and allowlist (a component imported from the
 *  library must be allowed, or code built from the mapping would fail the source rules). Empty = the mapping is complete; it can still
 *  have gaps, which say where it falls short in words. */
export declare function validateMapping(mapping: SlotMapping, slots: Slot[], library?: {
    package: string;
    allowed: string[];
}): string[];
/** A system's mappings together: each one's problems, a slot mapped twice, and which of the slots are not mapped yet. */
export declare function checkMappings(mappings: SlotMapping[], slots: Slot[], library?: {
    package: string;
    allowed: string[];
}): {
    problems: string[];
    mapped: string[];
    unmapped: string[];
};
/** The slot ids a pattern uses, in first-use order (children included): what a system must map before the pattern renders there. */
export declare function slotsUsed(pattern: PagePattern): string[];
/**
 * A pattern with its data filled in: every { $data } binding replaced by the value at its path in `data` (fixtures in a preview, the real
 * API's answer once wired), then checked against the slot contracts, so a binding to data that is missing or the wrong shape is a problem
 * in words, never a blank or broken drawing. The pattern itself is not changed.
 */
export declare function bindPattern(pattern: PagePattern, data: Record<string, unknown>, slots: Slot[]): {
    pattern: PagePattern;
    problems: string[];
};
