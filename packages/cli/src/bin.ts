#!/usr/bin/env -S node --experimental-strip-types --no-warnings
// The design-rules command. All the work is in cli.ts; this only prints and sets the exit code.
import { runAsync } from './cli.ts'

const { code, out } = await runAsync(process.argv.slice(2))
;(code === 2 ? process.stderr : process.stdout).write(out + '\n')
process.exitCode = code
