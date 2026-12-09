import { type TokenProfile } from './scss.js';
export type TokensReport = {
    ok: boolean;
    problems: string[];
    named: number;
    mapped: number;
};
export declare function checkTokens(scss: string, tokens: Record<string, any>, profile?: TokenProfile): TokensReport;
