// An app's own settings for every local checker (the design-rules command, the local MCP server): design-rules.config.json at the app's root.
// Paths in it are relative to the file. All fields are optional:
//   pack        the rule pack folder
//   include     folders or files to check (default ["src"])
//   exclude     files to skip, such as the stylesheets that define the tokens (hex values are allowed there)
//   extensions  which files to check (default [".tsx", ".jsx", ".scss", ".css", ".html"])
//   theme       the stylesheet that defines the tokens, for the token and contrast checks
//   restricted  this app's own restricted components, on top of the pack's profile (it can restrict more, never allow more)
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
export const DEFAULT_CONFIG = 'design-rules.config.json';
export class ConfigError extends Error {
}
/** Reads the app's config. `flags.config` names a file that must exist; without it the default file is optional. */
export function loadAppConfig(cwd, flags = {}) {
    const file = resolve(cwd, flags.config ?? DEFAULT_CONFIG);
    const exists = existsSync(file);
    if (flags.config && !exists)
        throw new ConfigError(`no config file at ${file}`);
    let config = {};
    if (exists) {
        try {
            config = JSON.parse(readFileSync(file, 'utf8'));
        }
        catch (e) {
            throw new ConfigError(`${file} is not valid JSON: ${e.message}`);
        }
    }
    const root = exists ? dirname(file) : cwd;
    const packDir = flags.pack ? resolve(cwd, flags.pack) : config.pack ? resolve(root, config.pack) : undefined;
    return { config, root, packDir };
}
