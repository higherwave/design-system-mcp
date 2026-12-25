import type { Snapshot } from './rendered.js';
export declare const COLLECT_SOURCE: string;
/** Anything with a puppeteer-style evaluate: a page from puppeteer or puppeteer-core, or a stand-in in a test. */
export type Readable = {
    evaluate(source: string): Promise<unknown>;
};
/** Reads the snapshot off an open page. */
export declare function collect(page: Readable): Promise<Snapshot>;
