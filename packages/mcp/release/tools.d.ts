import type { McpServer } from '@modelcontextprotocol/server';
import { type Profile } from '@higherwave/design-rules';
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
};
/** The tools every server offers, in the order they are registered. */
export declare const SHARED_TOOLS: readonly ['list_design_tokens', 'get_design_system_profile', 'list_components', 'search_patterns', 'get_pattern', 'validate_page'];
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
