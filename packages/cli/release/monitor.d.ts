import { type Readable } from '@higherwave/design-rules';
import { type Fetch } from './harmonic.js';
import type { Result } from './cli.js';
type Env = Record<string, string | undefined>;
export type BrowserPage = Readable & {
    setViewport(v: {
        width: number;
        height: number;
    }): Promise<unknown>;
    goto(url: string, o: {
        waitUntil: string;
        timeout: number;
    }): Promise<unknown>;
    url(): string;
    emulateMediaFeatures?(f: {
        name: string;
        value: string;
    }[]): Promise<unknown>;
    evaluateOnNewDocument?(source: string): Promise<unknown>;
};
export type Browser = {
    newPage(): Promise<BrowserPage>;
    close(): Promise<unknown>;
};
export type Launch = (opts: {
    executablePath?: string;
}) => Promise<Browser>;
export type MonitorConfig = {
    login?: string;
    pages: {
        name: string;
        url: string;
        width: 1280 | 1024;
        dark?: boolean;
    }[];
    browser?: string;
};
/** The team's own puppeteer (or puppeteer-core), from the repo being checked: this tool brings no browser of its own. */
export declare const defaultLaunch: (cwd: string) => Launch;
export declare function monitor(cwd: string, flags: Record<string, string | true>, env: Env, fetchFn: Fetch, launch?: Launch): Promise<Result>;
export {};
