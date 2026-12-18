/**
 * What a rule does when it finds something (Harmonic step 3, 2026-12-11). off: not checked. warn: reported, and the check still passes. enforce:
 * reported, and the check fails (a CI job goes red). 'error' is the older word for enforce and still reads as it.
 */
export type RuleMode = 'off' | 'warn' | 'enforce';
export declare const RULE_MODES: readonly RuleMode[];
/** A mode as a profile may write it: 'error' is read as enforce. Anything else unknown is refused by modeOf's callers, so it reads as the default. */
export type ProfileRuleMode = RuleMode | 'error';
/**
 * The mode a rule runs in (David, 2026-12-18: one flag per rule, warn or block, no off). It starts at Harmonic's flag for the rule (ruleSet.ts) and a team can only
 * tighten it: its own entry or the profile's default of enforce makes a warn rule enforce, and nothing makes an enforced rule warn. The older "off", and a warn
 * for a rule that blocks, are read as the rule's own flag. A rule the set does not know (not one of ours) blocks, as before modes existed.
 */
export declare function modeOf(rule: string, rules: Record<string, ProfileRuleMode> | undefined, fallback?: RuleMode): RuleMode;
export type Violation = {
    rule: string;
    /** warn or enforce: only an enforced violation fails the check. Set by validatePage. */
    mode?: Exclude<RuleMode, 'off'>;
    message: string;
    /** First few 1-based line numbers where the rule matched (comments are ignored). */
    lines?: number[];
};
export declare function stripComments(code: string): string;
export type ValidateOptions = {
    /** Component names allowed from '@carbon/react' (registry/components.json). Omit to skip the import check. */
    allowedComponents?: string[];
    /** Type role names (registry/tokens.json airtable.type.roles). Omit to skip the role() check. */
    typeRoles?: string[];
    /** The component library's package, for the import rules. Default '@carbon/react'; another design system names its own. */
    importFrom?: string;
    /** The design system's token prefix, for the messages. Default '--at-'. */
    tokenPrefix?: string;
    /** The Sass mixin that applies a type role: role('body-md'). Default 'role'. */
    typeMixin?: string;
    /** HTML elements that must come from a component instead. Default button, input, select, textarea, table. */
    rawElements?: string[];
    /** Components that exist in the library but this product has chosen not to use, each with the reason and what to use instead. */
    restrictedComponents?: {
        name: string;
        reason: string;
        instead?: string;
    }[];
    /** Layer token names, for the z-index message. */
    layerTokens?: string[];
    /** A name for the design system, for the messages. */
    designSystem?: string;
    /** Each rule's mode (off, warn, enforce; 'error' means enforce). A rule not named runs in defaultMode. */
    rules?: Record<string, ProfileRuleMode>;
    /** The mode of every rule the profile does not name: enforce tightens all of them. Otherwise each rule has Harmonic's own flag. */
    defaultMode?: RuleMode;
};
/** What a design-system profile declares (registry/profile.json). */
export type Profile = {
    name: string;
    library: {
        package: string;
    };
    tokens: {
        prefix: string;
        typeMixin: string;
        section: string;
    };
    components?: {
        restricted?: {
            name: string;
            reason: string;
            instead?: string;
        }[];
    };
    /** Each rule's mode; see RuleMode. An imported system starts with defaultMode warn, so nothing fails until a rule is promoted to enforce. */
    rules?: Record<string, ProfileRuleMode>;
    defaultMode?: RuleMode;
};
/**
 * The validator's options for a profile, its component list (components.json) and its tokens (tokens.json). `local` is what one app adds on
 * top: it may restrict more components, never loosen the company profile.
 */
export declare function optionsFromProfile(profile: Profile, components: {
    allowed: {
        name: string;
    }[];
    disallowed_raw_elements?: string[];
}, tokens: Record<string, any>, local?: {
    restricted?: {
        name: string;
        reason: string;
        instead?: string;
    }[];
}): ValidateOptions;
export declare function validatePage(source: string, options?: ValidateOptions): {
    pass: boolean;
    violations: Violation[];
};
/** Every rule validatePage applies to page source, by id, in the order a Rules screen lists them. */
export declare const SOURCE_RULE_IDS: readonly ['no-inline-hex-colors', 'no-color-functions', 'no-inline-style', 'no-raw-px', 'no-raw-type-values', 'type-role-unknown', 'heading-roles', 'no-numeric-z-index', 'no-raw-html-primitives', 'component-not-in-allowlist', 'component-restricted', 'no-whole-library-import', 'no-hand-rolled-side-panel', 'no-design-component-markup', 'a11y-clickable-non-interactive', 'a11y-icon-button-label', 'a11y-missing-alt'];
