export declare const CATEGORICAL: readonly ['chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5', 'chart-6', 'chart-7', 'chart-8'];
export declare const SEQUENTIAL: readonly ['chart-sequential-low', 'chart-sequential-high'];
export declare const DIVERGING: readonly ['chart-diverging-negative', 'chart-diverging-neutral', 'chart-diverging-positive'];
export declare const STATUS: readonly ['status-good', 'status-warning', 'status-bad'];
export declare const CHART_TOKENS: string[];
export declare const CHART_THRESHOLDS: {
    markContrast: number;
    cvdTarget: number;
    cvdFloor: number;
    normalFloor: number;
    /** OKLCH lightness band for series colours, by the page they sit on. */
    band: Record<'light' | 'dark', [number, number]>;
    chromaFloor: number;
    /** A sequential scale must span at least this much OKLab lightness, or its steps cannot be told apart. */
    sequentialRange: number;
    /** A diverging midpoint above this OKLCH chroma reads as a colour, not grey. */
    neutralChroma: number;
};
export type ChartCheck = {
    id: string;
    label: string;
    level: 'error' | 'warning';
    pass: boolean;
    /** What was measured, in words, with the worst case named. */
    detail: string;
    /** The tokens the result is about: a failing check points at these. */
    tokens: string[];
};
/** Machado, Oliveira & Fernandes (2009), severity 1.0, applied in linear RGB. */
declare const MACHADO: {
    protan: number[][];
    deutan: number[][];
    tritan: number[][];
};
export type Vision = 'normal' | keyof typeof MACHADO;
/** OKLab distance x100 between two colours as a reader with this vision sees them. */
export declare function deltaE(a: string, b: string, vision?: Vision): number;
/** OKLCH lightness and chroma. */
export declare function lightnessChroma(hex: string): {
    l: number;
    c: number;
};
/** Every chart-colour check over the values in force (core names to hex). The page is `background`; a dark page uses the dark lightness band. */
export declare function checkChartColours(values: Record<string, string>): ChartCheck[];
/** The checks that stop a release, in words. */
export declare function chartBlockers(checks: ChartCheck[]): string[];
export {};
