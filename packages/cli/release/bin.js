#!/usr/bin/env node
// The design-rules command. All the work is in cli.ts; this only prints and sets the exit code.
import { runAsync } from './cli.js';
const { code, out } = await runAsync(process.argv.slice(2));
(code === 2 ? process.stderr : process.stdout).write(out + '\n');
process.exitCode = code;
