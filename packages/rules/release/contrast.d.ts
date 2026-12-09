import { type TokenProfile } from './scss.js';
/** WCAG contrast ratio between two #rrggbb colours, 1 to 21. Anything else counts as black. */
export declare function contrastRatio(a: string, b: string): number;
export type ContrastPair = {
    fg: string;
    bg: string;
    min: number;
    use?: string;
    known?: string;
};
export type ContrastReport = {
    ok: boolean;
    problems: string[];
    known: string[];
    passing: number;
    total: number;
};
/** Checks every pair in the registry against the token values a stylesheet defines. */
export declare function checkContrast(scss: string, tokens: Record<string, any>, profile?: TokenProfile): ContrastReport;
