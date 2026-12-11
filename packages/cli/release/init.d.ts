import { type Pack } from '@higherwave/design-rules/pack';
export declare const BLOCK_START = "<!-- harmonic:design-rules:start (written by design-rules init; edits between these markers are replaced) -->";
export declare const BLOCK_END = "<!-- harmonic:design-rules:end -->";
export declare const WORKFLOW = ".github/workflows/design-rules.yml";
export declare const WORKFLOW_MARK = "# harmonic:design-rules (written by design-rules init; delete this line to keep your own changes)";
export declare const DEFAULT_PACK = "design-rules/pack";
export type InitOptions = {
    pack?: string;
    include?: string[];
    theme?: string;
    node?: string;
};
export type InitChange = {
    file: string;
    action: 'created' | 'updated' | 'unchanged' | 'kept';
    note?: string;
};
/** The CLAUDE.md block: what governs the repo, how to build a page, how to check it, and which rules fail the build. */
export declare function claudeBlock(pack: Pack, packPath: string): string;
/** The workflow: install, then check on every pull request. Results upload comes with a repo token (step 3, task 5). */
export declare function workflowText(node?: string): string;
/** Replaces Harmonic's block in a CLAUDE.md, or appends it. Text outside the markers is never touched. */
export declare function withBlock(existing: string | null, block: string): string;
export declare class InitError extends Error {
}
export declare function init(cwd: string, o?: InitOptions): InitChange[];
