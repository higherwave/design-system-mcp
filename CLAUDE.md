@AGENTS.md

# design-system-mcp: working notes

This repo is the kit: brand-neutral code that governs a Carbon-based design system for Claude Code. The brand is data in `registry/`.
`README.md` has the layout and settings.

## Rules

- The rules live in one package, `packages/rules` (`@higherwave/design-rules`): source rules (`src/source.ts`), the token and contrast
  checks, and the rendered-page rules. The hosted MCP app and every future checker (command-line tool, local MCP server, CI runner) use it,
  so they cannot disagree. Keep every rule deterministic (same input, same result) and the package free of dependencies.
- A rule pack (`packages/rules/src/pack.ts`) is data only: profile, components, tokens, patterns and a manifest. Never put code in one; the
  checker that applies it is the package. Changing the pack layout means a new `PACK_FORMAT`, so old checkers refuse it instead of misreading it.
- The `design-rules` command (`packages/cli`) only reads a pack and calls the package; it holds no rules of its own. Its `--json` output is
  what may later leave a team's machine: `check` gives rule ids, file paths, line numbers and counts, never messages (they quote the code);
  `tokens` and `contrast` name tokens and colour values only.
- The MCP tools that read or validate are defined once, in `packages/mcp/src/tools.ts`: the hosted route and the local stdio server
  (`design-rules-mcp`) both register them, so change a tool there, never in `app/api/mcp/route.ts`. Tools that write anything (today
  `register_pattern`) are hosted only and stay out of the shared list.
- Changed anything in `packages/*/src`? Run `npm run release:build` and commit the `release/` folders with it: apps install those (plain
  JavaScript, since Node will not strip types under `node_modules`), and `test/release.test.ts` fails when they are behind.
- Slots (`packages/rules/src/starterSlots.ts`) are a contract every pattern and mapping depends on: add slots and optional props, never
  rename an id, remove a prop or make one required. Every starter pattern must pass `validatePattern` (a test checks).
- `coreTokens.ts` must match the hosted app's list (Signal Flow `server/timbre-core.ts`); a test compares them when the app is checked
  out. Token import never runs a team's code, and a token it cannot place is a stated default or a problem, never a silent guess.
- Chart colours (`chartColours.ts`) follow one method: OKLab distance x100, Machado 2009 at severity 1.0 in linear RGB, the thresholds in
  `CHART_THRESHOLDS`. Change a threshold only with a test and a note of why; Signal Flow's release check and the CLI both read it. A chart
  slot is made with `chartSlot` so it carries the whole chart contract; `validateSlots` refuses one that drops any part of it.
- The import results file (`importFile.ts`) is the only thing about a team's system that leaves their machine: results only (values, names,
  import paths, problems), never file contents. A new field needs a place in `readImportFile`, which refuses anything it does not know.
- Slot mappings (`registry/mappings/`, `starters/shadcn/registry/mappings/`) are drafts until a person confirms them: never fill in
  `confirmedBy` yourself. A mapping's library components must be in that system's allowlist (add a real export to `components.json` if a
  slot needs it), every required prop and every slot state is covered, and what does not fit is a gap in words, not left out.
- `starters/shadcn` is a starter teams copy, not part of this app (tsconfig leaves it out). Its allowlist must list exactly the components
  in its folder and its registry must agree with `tokens.css` (`packages/rules/test/starter.test.ts`). Keep its components shadcn's own
  sources; a colour that fails contrast is changed by the design owner or stays marked `known`, never quietly dropped from the pairs.
- A new or changed rule needs a test (`test/validate.test.ts` for source rules, `packages/rules/test/` for the others), and every pattern snippet in `registry/patterns/` must still pass.
- Changing `registry/tokens.json`? The app's `theme.scss` must agree: CI checks it against the app named by the repository variable
  `APP_REPO` (`npm run check:tokens -- <theme.scss>` locally). Where the app deliberately differs from the
  prototype, keep the prototype's value as an `"exact": false` entry with a note.
- Nothing company-specific goes into `lib/` or `app/`: the GitHub repo comes from settings (`lib/repoSettings.ts`), the brand from
  `registry/`.

## Before you push

    npm test && npx tsc --noEmit && npm run build

Every push to `main` deploys. After merging a rule change, run `npm run rules:sync` in each app that pins the rules and commit the result.
