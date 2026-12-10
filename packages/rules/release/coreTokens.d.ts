export type CoreTokenType = 'color' | 'font' | 'length' | 'number' | 'enum';
export type CoreToken = {
    id: string;
    type: CoreTokenType;
    default: string;
    /** Bounded numbers and lengths: the range a value may take. */
    min?: number;
    max?: number;
    unit?: string;
    options?: string[];
};
export declare const CORE_TOKENS: CoreToken[];
