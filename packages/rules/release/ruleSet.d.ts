export type Flag = 'warn' | 'block';
export declare const FLAGS: readonly Flag[];
export type RuleGroup = 'accessibility' | 'colors-and-type' | 'spacing-and-layout' | 'components' | 'charts';
export declare const RULE_GROUPS: readonly {
    id: RuleGroup;
    title: string;
    says: string;
}[];
/** Where a rule can be detected: a rendered page, the page's code, or both. */
export type AppliesTo = 'page' | 'code' | 'both';
export type UnifiedRule = {
    id: string;
    title: string;
    reason: string;
    fix: string;
    group: RuleGroup;
    /** Harmonic's flag for the rule. */
    flag: Flag;
    appliesTo: AppliesTo;
    /** The source-engine rule ids that detect it in code (the older ids stay readable). */
    source: readonly string[];
};
export declare const RULE_SET: readonly UnifiedRule[];
/** The rule an engine's id belongs to (a rendered id, a source id, or the rule's own id); undefined for an id that is not in the set (an owner's own rule). */
export declare const unifiedIdOf: (engineId: string) => string | undefined;
export declare const ruleFor: (id: string) => UnifiedRule | undefined;
/** The flag a rule has after a team's choices: Harmonic's, or block if the team chose block. A team can only tighten, so a team's warn on a blocking rule changes nothing, and anything that is not warn or block (the old "off") is ignored. */
export declare function flagFor(ruleId: string, teamFlags?: Record<string, string>): Flag;
