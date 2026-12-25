import type { Result } from './cli.js';
export type Fetch = (url: string, init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string | FormData;
}) => Promise<{
    ok: boolean;
    status: number;
    text(): Promise<string>;
}>;
type Env = Record<string, string | undefined>;
export declare class HarmonicError extends Error {
}
export declare function address(flags: Record<string, string | true>, env: Env): string;
/** What Harmonic answered when it refused, in its own words when it gave them. */
export declare function refusal(res: {
    status: number;
    text(): Promise<string>;
}): Promise<string>;
export declare function pull(cwd: string, flags: Record<string, string | true>, env: Env, fetchFn: Fetch): Promise<Result>;
/** Where the run happened: flags first, then GitHub Actions' own settings and event. */
export declare function runInfo(flags: Record<string, string | true>, env: Env): {
    branch: string | null;
    commit: string | null;
    pullRequest: number | null;
};
/** Sends one check's --json output. Answers a line to print; never throws for a failed send. */
export declare function send(results: unknown, flags: Record<string, string | true>, env: Env, fetchFn: Fetch): Promise<string>;
export declare const PUBLISH_LIMIT_BYTES: number;
export declare const PUBLISH_LIMIT_FILES = 500;
export declare const SOURCE_LIMIT_FILES = 300;
export declare const SOURCE_LIMIT_BYTES: number;
/** The files of a built folder, as paths inside it. Hidden files and folders (.DS_Store, .git) are left out, as Harmonic would. */
export declare function folderFiles(dir: string): {
    path: string;
    bytes: number;
}[];
/** A source folder's files: hidden files, dependencies, build output and lockfiles are never walked into. Returns what is kept and what is left out. */
export declare function sourceFiles(dir: string): {
    keep: {
        path: string;
        bytes: number;
    }[];
    left: string[];
};
/** The project folder's memory of the design it publishes to. Holds no secret, so it is committed with the project. */
export declare const DESIGN_FILE = "harmonic-design.json";
export declare function publish(cwd: string, folder: string | undefined, flags: Record<string, string | true>, env: Env, fetchFn: Fetch): Promise<{
    code: 0 | 2;
    out: string;
}>;
/** Runs a program (git, gh) in a folder. Injected in tests. */
export type Exec = (cmd: string, args: string[], cwd: string) => {
    code: number;
    out: string;
};
export declare const realExec: Exec;
export declare function handoff(cwd: string, versionId: string | undefined, flags: Record<string, string | true>, env: Env, fetchFn: Fetch, exec?: Exec): Promise<{
    code: 0 | 2;
    out: string;
}>;
export {};
