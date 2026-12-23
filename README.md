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
| `registry/mappings/*.json` | How Carbon (as Signal Flow uses it) fills each of the 18 starter slots: components, how each prop and state reaches them, gaps in words, and who confirmed it (null until a person does). One file per slot, named for it |
| `packages/rules/` | `@higherwave/design-rules`, the rules every checker shares: source rules (`validatePage`, `optionsFromProfile`), the token check (`checkTokens`), contrast (`checkContrast`, `contrastRatio`) and rendered-page rules (`evaluate`, `CORE_RULES`, `TEMPLATES`). No dependencies |
| `packages/rules/src/pack.ts` | `@higherwave/design-rules/pack`: the rule pack format (a folder of profile, components, tokens and patterns with a `pack.json` manifest: format, name, version, an id computed from the files, and a sha256 per file). `readPack` refuses a pack that is not exactly what was released |
| `packages/cli/` | `@higherwave/design-rules-cli`, the `design-rules` command: `check [paths...]` (page source), `tokens [theme.scss]`, `contrast [theme.scss]` and `pack` (verify and describe), all against a verified pack, plus `import` (no pack: reads a team's token files, an installed package and/or a folder of components on their machine into a Harmonic import file, `--tokens`, `--package`, `--folder --import-base`, `--map`, `--set`, `--out`; exit 1 while it has problems) (`--pack <dir>` or `"pack"` in the app's `design-rules.config.json`). `--json` gives results only (rule, file, line numbers, counts; never the code). Exit 0 pass, 1 a rule failed, 2 could not run. The config can also set `include`, `exclude`, `extensions`, `theme` and `restricted` (see the top of `packages/cli/src/cli.ts`) |
| `packages/rules/src/slots.ts`, `starterSlots.ts` | Slots (reusable organisms with a job, a props contract, required states and accessibility requirements), page patterns that arrange slots and render in any system that maps them, `validatePattern`, `bindPattern` (fills a pattern's `$data` bindings and checks the result against the slot contracts), `validateMapping` and `checkMappings` (every required prop and every state covered, library components allowed), and the 18 first-release starter slots plus the `review-a-list` pattern. A pack can carry a system's `page-patterns/` and `mappings/` as data |
| `packages/rules/src/importTokens.ts`, `coreTokens.ts`, `color.ts` | Token import: DTCG JSON, CSS custom properties (CSS or SCSS) or a Tailwind v4 `@theme`, read into the core tokens (`primary`, `muted`, `radius`...) by a value the owner states (Carbon's square corners: `set: { radius: '0' }`), the owner's map, usual names (shadcn, Carbon, Tailwind, Material), derivation or a stated default. A candidate is passed over when text would be unreadable on it. Colours in hex, `rgb()`, `hsl()`, bare HSL channels or `oklch()`. JavaScript (a Tailwind v3 config) is refused, never run |
| `packages/rules/src/inventory.ts` | `@higherwave/design-rules/inventory`: a design system's components, read without running anything: from a package's type declarations (following `export *` and `export { } from`; type-only exports and namespaces left out; `unstable_`/`preview__` names marked preview) or a folder of sources (each imported from its own file). `compareWithAllowlist` shows what is allowed but not offered, and offered but not allowed |
| `packages/rules/src/importFile.ts` | The import results file `design-rules import` writes on a team's machine and Harmonic's import wizard takes: core token values (value, how, source token name), component names and import paths, problems and notes, file names; never code. `recogniseSystem` (Carbon by its React package, shadcn by its part names), `importProblems`, and `readImportFile`, the strict reader the hosted app uses (wrong shape, size or anything but plain design data refuses the whole file; the system is worked out again, never taken on the file's word) |
| `packages/rules/src/chartColours.ts` | The chart colour checks (`checkChartColours`) for the 16 chart tokens in the core set: series `chart-1` to `chart-8`, a sequential and a diverging scale, and status colours. OKLab distance with the Machado 2009 colour-blindness simulation: errors (a mark under 3:1, neighbouring series under 6 for colour-blind readers or under 15 for anyone, a flat sequential scale, diverging sides that look alike) stop a release in Harmonic; warnings (neighbours 6 to 8, lightness and colour-strength bands, a midpoint that is not grey, good and bad alike without their icons) are only said. `design-rules import` prints the same verdict. The chart contract every chart slot carries (`CHART_CONTRACT`, `chartSlot`: title, summary, units, series, rows, the table alternative, empty, loading and error) is in `slots.ts` |
| `packages/rules/src/config.ts` | `@higherwave/design-rules/config`: reads an app's `design-rules.config.json` (pack, include, exclude, extensions, theme, restricted) the same way for every local checker |
| `starters/shadcn/` | The Tailwind + shadcn/ui starter: a design system for teams without one, and the second system every slot is mapped to. Registry (profile, allowlist, tokens), tokens in plain CSS (light and dark), shadcn's components (MIT) imported from one path, `@/components/ui`, and its 18 slot mappings (`registry/mappings/`). shadcn's colours with its three WCAG 2 AA gaps fixed (muted text, field borders, the focus ring; its README says what changed and why), so every pair passes in both themes |
| `packages/mcp/` | `@higherwave/design-rules-mcp`: the read and validate MCP tools defined once (`registerDesignTools`, `SHARED_TOOLS`), used by the hosted route here, and the `design-rules-mcp` command, which serves them over stdio from a pinned pack on a developer's machine (no network, no token). Add it to an app's `.mcp.json` as `{ "command": "npx", "args": ["design-rules-mcp"] }`; the app's `restricted` components apply on top of the pack. `register_pattern` stays hosted only |
| `scripts/build-release.ts` | `npm run release:build`: compiles each package to plain JavaScript, type declarations and a `package.json` in `packages/<name>/release/`, which apps pin (`npm run rules:sync` in the app). Committed; `npm test` fails when a release folder is behind its `src/` |
| `scripts/build-pack.ts` | `npm run pack:build [-- --version 1.4.0 --out dir --from starters/shadcn/registry]`: builds a pack from `registry/` (default `dist/pack`, not committed). Refuses slot data with a problem (`slotReport`); `design-rules pack` prints the same slot summary |
| `app/api/mcp/route.ts` | The MCP endpoint (bearer-token protected) with its tools |
| `lib/githubWrite.ts`, `lib/repoSettings.ts` | `register_pattern`: opens a pull request that adds a pattern file |

## Settings (Vercel environment variables)

| Name | Purpose |
| --- | --- |
| `MCP_SHARED_TOKEN` | The bearer token Claude Code sends. Treat it like a password |
| `GITHUB_TOKEN` | A fine-grained token limited to this one repo (contents and pull requests: write), used by `register_pattern` |
| `GITHUB_OWNER`, `GITHUB_REPO` | Optional. Which repo `register_pattern` writes to. Both or neither. If unset, the repository Vercel built from is used, then the `repository` URL in `package.json`, so a fork needs no code change |

## Using the validator from an app

An app does not need a checkout of this repo. Its `rules:sync` script pins, from one commit here, the built `release/` folders of
`packages/rules` and `packages/cli` (installed as `file:` dependencies) and a rule pack built from `registry/`, all under
`vendor/design-rules/` (see the app's README). Its checks are then the `design-rules` command. To publish a new rule, merge it here (with
`npm run release:build` if a package changed), then run `rules:sync` in each app and commit the result.

### Rule modes, page building and setting a repo up (Harmonic step 3)

- **Rule modes.** Each rule in a profile is `off`, `warn` (reported, the check still passes) or `enforce` (fails the check and CI);
  `defaultMode` covers the rules a profile does not name, and is `enforce` when unset, so existing apps are unchanged. `error` is read as
  `enforce`. A pack with any other word is refused. `design-rules check` marks warned files `WARN` and exits 1 only on enforced findings;
  `--json` gives each finding its `mode` and a `modes` map.
- **Slots and page patterns over MCP.** `list_slots`, `get_slot`, `list_page_patterns` and `get_page_pattern` give an agent everything to
  build a page from the tools alone: the pattern's slots in place, and for each slot the components and imports that fill it in this
  system (or a note that it is not mapped yet).
- **`design-rules init`** sets a team's repo up from its committed pack (default `design-rules/pack`): `design-rules.config.json`,
  `.mcp.json`, a marked block in `CLAUDE.md` and `.github/workflows/design-rules.yml`. Safe to run again: a team's own settings, servers,
  notes and a hand-written workflow are kept.
- **A repo and Harmonic** (`packages/cli/src/harmonic.ts`). An owner makes a repo token in Harmonic. `design-rules pull` downloads the
  workspace's pack (its design system's pack with the modes set in Harmonic), verifies it and writes it into the pack folder, to commit:
  CI always checks against the committed copy. `design-rules report` runs the check, prints it, and sends the `--json` results (rule ids,
  files, line numbers, modes, counts; never code) with the branch, commit and pull request; it exits as `check` does, and a failed send
  only prints a line. Settings: `HARMONIC_URL` (or `--url`, https only) and the secret `DESIGN_RULES_TOKEN`; the workflow `init` writes
  passes both from the repo's variables and secrets, and without a token it only checks.
- **Publishing to Current work** (`publish` in `packages/cli/src/harmonic.ts`). `design-rules publish <folder> --name "<design>"` (or
  `--design <id>` for a new version; `--note`, `--harmonic-version`, `--no-check`) sends a built static folder (index.html at its top, web
  files only, up to 4 MB and 500 files) to Harmonic's Current work as the person whose publish token it is (`HARMONIC_PUBLISH_TOKEN`, made
  by that person in Harmonic, with `HARMONIC_URL`), then asks Harmonic to check the page in its browser. It prints the personal-data warnings
  and the check's findings, and exits 0 once the version is up whatever they say (warn, never block); 2 when it could not publish.
  `--source <folder>` also sends the page's React source (text files only, up to 300 files and 1 MB; hidden files, `node_modules`, `dist`, `build`, coverage and lockfiles are left out). Harmonic scans it for personal data, counts it toward the workspace allowance, keeps it with the version and never serves it.
- **Building from a picture** (`compare` in `packages/cli/src/compare.ts`). `design-rules compare <picture.png> <render.png>` (`--threshold`, default 90) tells Claude Code how close a screenshot of its page is to the picture it should match, overall and in a 3 by 4 map of regions, and exits 1 below the threshold. It is the render-and-compare loop: build, screenshot, compare, correct, repeat. PNG only, no dependencies, nothing leaves the machine; the render is scaled to the picture's width first.
- **Handing a final version to engineering** (`handoff` in `packages/cli/src/harmonic.ts`). `design-rules handoff <version id>` (`--branch`, `--dir`, `--base`, `--draft`, `--no-pr`), run inside the repository that will build the design, pulls a *final* version's built files and React source from Harmonic (same `HARMONIC_PUBLISH_TOKEN` and `HARMONIC_URL`), writes them under `design/<name>-v<n>/` (`source/`, `built/`, and a README with the design system version, check and requirements) on a new branch, pushes it and opens the pull request with `gh`, using the person's own git and GitHub login; Harmonic holds no GitHub credential. It then tells Harmonic the branch and pull request and returns to the branch it started on. Paths from the bundle are checked before anything is written. When the workspace requires it, only a version with an approved production request can be handed off.

## Commands

    npm run dev            # MCP server on :3000
    npm test               # registry and validator tests
    # The design system itself is data: registry/profile.json (docs/PROFILE.md)
    # The table style every table slot follows: docs/TABLES.md
    npm run check:tokens -- <theme.scss>    # the registry, built as a pack, against an app's stylesheet (also fails on a token defined twice)
    npm run check:contrast -- <theme.scss>  # the registry's colour pairs (airtable.contrast) meet WCAG contrast in that stylesheet
