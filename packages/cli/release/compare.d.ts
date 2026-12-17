export declare class CompareError extends Error {
}
export type Raster = {
    width: number;
    height: number; /** RGB, 3 bytes a pixel, transparent pixels flattened on white. */
    rgb: Uint8Array;
};
export declare function decodePng(buf: Buffer, name?: string): Raster;
export type Comparison = {
    closeness: number;
    regions: {
        name: string;
        closeness: number;
    }[];
    note: string | null;
};
/** How close the render is to the picture, overall and in a 3 by 4 map of regions. The render is scaled to the picture's width first. */
export declare function compareRasters(picture: Raster, render: Raster): Comparison;
export declare function compare(cwd: string, args: string[], flags: Record<string, string | true>): {
    code: 0 | 1 | 2;
    out: string;
};
