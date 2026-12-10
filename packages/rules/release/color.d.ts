export type ParsedColor = {
    hex: string;
    alpha: number;
};
/** The colour as #rrggbb and its alpha, or null when the value is not a colour this reader knows. */
export declare function parseColor(raw: string): ParsedColor | null;
/** A colour as it is seen over `backdrop` (#rrggbb). Opaque colours come back unchanged. */
export declare function flatten(c: ParsedColor, backdrop?: string): string;
