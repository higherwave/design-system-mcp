import type { Result } from './cli.js';
export type Fetch = (url: string, init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
}) => Promise<{
    ok: boolean;
    status: number;
    text(): Promise<string>;
}>;
type Env = Record<string, string | undefined>;
export declare class HarmonicError extends Error {
}
export declare function pull(cwd: string, flags: Record<string, string | true>, env: Env, fetchFn: Fetch): Promise<Result>;
/** Where the run happened: flags first, then GitHub Actions' own settings and event. */
export declare function runInfo(flags: Record<string, string | true>, env: Env): {
    branch: string | null;
    commit: string | null;
    pullRequest: number | null;
};
/** Sends one check's --json output. Answers a line to print; never throws for a failed send. */
export declare function send(results: unknown, flags: Record<string, string | true>, env: Env, fetchFn: Fetch): Promise<string>;
export {};
