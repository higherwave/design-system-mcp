# design-system-mcp

An MCP server that governs a Carbon-based design system for Claude Code: which components are allowed, the design tokens,
registered page patterns, and a validator that checks generated pages against the rules. It is brand-neutral code; the brand
lives in `registry/` (data), so a company forks this repo and replaces that data.

## What is where

| Path | What |
| --- | --- |
| `registry/components.json` | The allowlist of Carbon components, and the raw HTML elements the validator forbids |
| `registry/tokens.json` | The design tokens (colors, type, spacing) as data the server can answer questions about |
| `registry/patterns/*.json` | Registered page patterns, each with a snippet that must pass the validator |
| `packages/rules/` | `@higherwave/design-rules`, the rules every checker shares: source rules (`validatePage`, `optionsFromProfile`), the token check (`checkTokens`), contrast (`checkContrast`, `contrastRatio`) and rendered-page rules (`evaluate`, `CORE_RULES`, `TEMPLATES`). No dependencies |
| `packages/rules/src/pack.ts` | `@higherwave/design-rules/pack`: the rule pack format (a folder of profile, components, tokens and patterns with a `pack.json` manifest: format, name, version, an id computed from the files, and a sha256 per file). `readPack` refuses a pack that is not exactly what was released |
| `packages/cli/` | `@higherwave/design-rules-cli`, the `design-rules` command: `check [paths...]` (page source), `tokens [theme.scss]`, `contrast [theme.scss]` and `pack` (verify and describe), all against a verified pack (`--pack <dir>` or `"pack"` in the app's `design-rules.config.json`). `--json` gives results only (rule, file, line numbers, counts; never the code). Exit 0 pass, 1 a rule failed, 2 could not run. The config can also set `include`, `exclude`, `extensions`, `theme` and `restricted` (see the top of `packages/cli/src/cli.ts`) |
| `packages/rules/src/config.ts` | `@higherwave/design-rules/config`: reads an app's `design-rules.config.json` (pack, include, exclude, extensions, theme, restricted) the same way for every local checker |
| `packages/mcp/` | `@higherwave/design-rules-mcp`: the read and validate MCP tools defined once (`registerDesignTools`, `SHARED_TOOLS`), used by the hosted route here, and the `design-rules-mcp` command, which serves them over stdio from a pinned pack on a developer's machine (no network, no token). Add it to an app's `.mcp.json` as `{ "command": "npx", "args": ["design-rules-mcp"] }`; the app's `restricted` components apply on top of the pack. `register_pattern` stays hosted only |
| `scripts/build-release.ts` | `npm run release:build`: compiles each package to plain JavaScript, type declarations and a `package.json` in `packages/<name>/release/`, which apps pin (`npm run rules:sync` in the app). Committed; `npm test` fails when a release folder is behind its `src/` |
| `scripts/build-pack.ts` | `npm run pack:build [-- --version 1.4.0 --out dir]`: builds a pack from `registry/` (default `dist/pack`, not committed) |
| `lib/validateRules.ts` | A copy of `packages/rules/src/source.ts` kept at the path apps pin today (see below); a test keeps it identical |
| `app/api/mcp/route.ts` | The MCP endpoint (bearer-token protected) with its tools |
| `lib/githubWrite.ts`, `lib/repoSettings.ts` | `register_pattern`: opens a pull request that adds a pattern file |
| `scripts/check-tokens.mjs` | Checks `tokens.json` against an app's `theme.scss`: `node scripts/check-tokens.mjs <theme.scss> [tokens.json]` |

## Settings (Vercel environment variables)

| Name | Purpose |
| --- | --- |
| `MCP_SHARED_TOKEN` | The bearer token Claude Code sends. Treat it like a password |
| `GITHUB_TOKEN` | A fine-grained token limited to this one repo (contents and pull requests: write), used by `register_pattern` |
| `GITHUB_OWNER`, `GITHUB_REPO` | Optional. Which repo `register_pattern` writes to. Both or neither. If unset, the repository Vercel built from is used, then the `repository` URL in `package.json`, so a fork needs no code change |

## Using the validator from an app

An app does not need a checkout of this repo. It keeps a pinned copy of `lib/validateRules.ts` and `registry/components.json`
under `vendor/design-rules/` (with `registry/tokens.json` and `scripts/check-tokens.mjs`, so the token drift check runs there too) and refreshes it with its `rules:sync` script (see the app's README). To publish a new rule, merge
it here, then run `rules:sync` in each app and commit the result.

## Commands

    npm run dev            # MCP server on :3000
    npm test               # registry and validator tests
    # The design system itself is data: registry/profile.json (docs/PROFILE.md)
    npm run check:tokens   # compare tokens.json with an app's theme.scss (also fails on a token defined twice)
    npm run check:contrast # the colour pairs in tokens.json (airtable.contrast) meet WCAG contrast
