export type Violation = {
    rule: string;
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
    /** Rules a profile switches off. Everything else is on. */
    rules?: Record<string, 'off' | 'error'>;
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
    rules?: Record<string, 'off' | 'error'>;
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
