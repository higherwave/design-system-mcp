export type TokenProfile = {
    tokens: {
        prefix: string;
        section: string;
    };
};
/** A profile without a tokens block means the original layer's prefix and section. */
export declare const profileTokens: (profile?: TokenProfile) => {
    prefix: string;
    section: string;
};
export declare function tokenPattern(prefix: string): string;
export declare function parseTokens(scss: string, prefix: string): {
    defs: Map<string, string>;
    duplicates: string[];
    resolve: (token: string, seen?: Set<string>) => string | undefined;
    hexOf: (token: string) => string | undefined;
};
