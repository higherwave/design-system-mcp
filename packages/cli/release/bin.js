#!/usr/bin/env node
// The design-rules command. All the work is in cli.ts; this only prints and sets the exit code.
import { run } from './cli.js';
const { code, out } = run(process.argv.slice(2));
(code === 2 ? process.stderr : process.stdout).write(out + '\n');
process.exitCode = code;
