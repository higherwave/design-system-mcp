import type { CoreValue, TokenFormat, TokenImport } from './importTokens.js';
import type { Inventory } from './inventory.js';
export declare const IMPORT_FILE_FORMAT = 1;
export declare const KNOWN_SYSTEMS: readonly ['carbon', 'shadcn'];
export type KnownSystem = (typeof KNOWN_SYSTEMS)[number];
export type ImportComponent = {
    name: string;
    import: string;
    kind: 'component' | 'hook' | 'other';
    status: 'stable' | 'preview';
};
export type ImportFile = {
    harmonicImport: typeof IMPORT_FILE_FORMAT;
    tokens: {
        files: string[];
        formats: TokenFormat[];
        read: number;
        core: Record<string, CoreValue>;
        dark?: Record<string, CoreValue>;
        problems: string[];
        notes: string[];
    } | null;
    components: {
        source: 'package' | 'folder';
        from: string;
        items: ImportComponent[];
        problems: string[];
    }[];
    system: KnownSystem | null;
};
/** Which known system a set of inventories is: Carbon when its React package is read, shadcn when a folder declares most of shadcn's components. */
export declare function recogniseSystem(inventories: {
    source: string;
    from: string;
    components: {
        name: string;
    }[];
}[]): KnownSystem | null;
/** The results file for what was read: token results and inventories, with file contents and declaring files left out. */
export declare function buildImportFile(input: {
    tokens?: {
        files: string[];
        result: TokenImport;
    };
    inventories?: Inventory[];
}): ImportFile;
/** Everything the file still needs a person to fix: token and inventory problems. Empty = it can be used with no hand fixes. */
export declare const importProblems: (f: ImportFile) => string[];
/** A results file as the hosted app may keep it, or the reasons it is refused (the file is then not used at all). */
export declare function readImportFile(data: unknown): {
    file: ImportFile;
    problems: [];
} | {
    file: null;
    problems: string[];
};
