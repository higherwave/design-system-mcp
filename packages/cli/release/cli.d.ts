import { type Violation } from '@higherwave/design-rules';
import { type AppConfig } from '@higherwave/design-rules/config';
import { type Exec, type Fetch } from './harmonic.js';
import { type Launch } from './monitor.js';
export declare const DEFAULT_EXTENSIONS: string[];
export type Config = AppConfig;
/** One rule that failed in one file: what crosses a boundary when results are reported. No code, no message (messages quote the code). */
export type Finding = {
    rule: string;
    mode: 'warn' | 'enforce';
    file: string;
    lines: number[];
    count: number;
};
export type Result = {
    code: 0 | 1 | 2;
    out: string;
};
/** The violation's count: rules that say "Found N" mean N matches; otherwise one per line it names, at least one. */
export declare function countOf(v: Violation): number;
/** Runs one command. Never exits the process and never prints: the caller does both, so it can be tested and embedded. */
export declare function run(argv: string[], cwd?: string): Result;
/**
 * Runs one command, including the two that talk to Harmonic (pull, report). Like run(), it never exits or prints. env and fetch are passed in so the
 * commands can be tested without a network.
 */
export declare function runAsync(argv: string[], cwd?: string, env?: Record<string, string | undefined>, fetchFn?: Fetch, exec?: Exec, launch?: Launch): Promise<Result>;
