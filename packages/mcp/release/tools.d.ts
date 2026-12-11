import type { McpServer } from '@modelcontextprotocol/server';
import { type PagePattern, type Profile, type Slot, type SlotMapping } from '@higherwave/design-rules';
export type Pattern = {
    id: string;
    tags: string[];
    pageType: string;
    componentsUsed: string[];
    sourceRepo: string;
    sourcePath: string;
    sourceUrl: string;
    liveUrl: string | null;
    description: string;
    snippet: string | null;
};
type Restriction = {
    name: string;
    reason: string;
    instead?: string;
};
/** What the tools answer from. The hosted server builds it from registry/, the local server from a pack plus the app's config. */
export type DesignData = {
    profile: Profile;
    components: {
        allowed: {
            name: string;
        }[];
        disallowed_raw_elements?: string[];
    } & Record<string, unknown>;
    tokens: Record<string, any>;
    patterns: Pattern[];
    /** The app's own restrictions on top of the profile (design-rules.config.json). Local only; the hosted server has none. */
    localRestricted?: Restriction[];
    /** How this system fills each slot (the pack's mappings/). A slot with no mapping is "not mapped yet" here. */
    mappings?: SlotMapping[];
    /** Page patterns as arrangements of slots (the pack's page-patterns/). None: the starter patterns every system shares. */
    pagePatterns?: PagePattern[];
    /** The slot contracts. Default: the starter slots. */
    slots?: Slot[];
};
/** The tools every server offers, in the order they are registered. */
export declare const SHARED_TOOLS: readonly ['list_design_tokens', 'get_design_system_profile', 'list_components', 'search_patterns', 'get_pattern', 'list_slots', 'get_slot', 'list_page_patterns', 'get_page_pattern', 'validate_page'];
/** One slot with how this system fills it: the contract (job, props, states, a11y) and the mapping, or a note that there is none. */
export declare function slotDetail(d: DesignData, id: string): {
    slot: Slot;
    mapping: SlotMapping | null;
    note: string | null;
} | null;
/** One page pattern with everything needed to build it here: its slots in place, and for each slot used, the components and imports that fill it. */
export declare function pagePatternDetail(d: DesignData, id: string): {
    pattern: PagePattern;
    slots: {
        slot: string;
        job: string | null;
        components: {
            name: string;
            import: string;
        }[];
        gaps: string[];
        mapped: boolean;
        a11y: string[];
    }[];
    unmapped: string[];
} | null;
/** Patterns scored by how well they match: page type 3, each shared tag or component 1. Ties keep registry order. Deterministic. */
export declare function searchPatterns(patterns: Pattern[], query: {
    tags?: string[];
    pageType?: string;
    componentsUsed?: string[];
}): {
    pattern: Pattern;
    score: number;
}[];
/** Registers the shared tools. `load` is called on every tool call, so a server can re-read its data (the hosted one reads files each time). */
export declare function registerDesignTools(server: McpServer, load: () => DesignData): void;
export {};
