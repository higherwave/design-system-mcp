export type TokenSource = {
    name: string;
    text: string;
};
export type TokenFormat = 'dtcg' | 'css' | 'tailwind';
export type CoreValue = {
    value: string;
    how: 'set' | 'mapped' | 'found' | 'derived' | 'default';
    from: string | null;
    note?: string;
};
export type TokenImport = {
    formats: TokenFormat[];
    /** How many tokens the sources define. */
    read: number;
    core: Record<string, CoreValue>;
    /** What stops the import being used as it is (an unreadable file, a mapped token that is missing). Empty = usable with no hand fixes. */
    problems: string[];
    /** What a person should know but need not fix (defaults used, a dark theme left out, a translucent colour flattened). */
    notes: string[];
    /** The dark theme's colours, only those the sources set for it (a .dark block, a dark media query). Empty when the sources have none. */
    dark: Record<string, CoreValue>;
};
/** Usual names for each core token, most specific first. Matched against source names after their prefix (--cds-, --at-, color.) is set aside. */
export declare const CANDIDATES: Record<string, string[]>;
/** Which reader a file needs, or a problem when it is one Harmonic will not read. */
export declare function detectFormat(source: TokenSource): TokenFormat | {
    problem: string;
};
export declare function importTokens(sources: TokenSource[], options?: {
    map?: Record<string, string>;
    set?: Record<string, string>;
}): TokenImport;
