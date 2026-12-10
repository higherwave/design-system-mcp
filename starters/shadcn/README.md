# Tailwind + shadcn/ui starter

A design system for a team that does not have one: Tailwind v4, shadcn/ui's components (the ones the 18 first-release slots need) and
shadcn's neutral theme. It is also the second system every slot is mapped to, beside Carbon.

    registry/             the rule pack's source: profile, allowlist (components.json) and token registry (tokens.json)
    src/styles/           tokens.css (light), tokens-dark.css (dark, the same names), globals.css (hands them to Tailwind)
    src/components/ui/    the components, with index.ts so pages import from one path
    src/lib/utils.ts      cn(), which the components use
    package.json          what the files need in the app

## Using it

Copy `src/` into the app, point the `@/` alias at it, add the dependencies in `package.json`, and import `src/styles/globals.css` once.
Pages import components from one path, which the allowlist check reads:

    import { Button, Table, Sheet } from "@/components/ui"

Build the pack with the `design-rules` command (or `writePack(registryFiles("starters/shadcn/registry"))`) and check the theme:

    design-rules tokens src/styles/tokens.css --pack <pack>
    design-rules contrast src/styles/tokens.css --pack <pack>

## Decisions left to the design owner

The colours are shadcn's as it ships them. Three pairs miss WCAG and are marked `known` in `registry/tokens.json`, so the contrast check
lists them instead of failing:

- `--muted-foreground` on `--muted`: 4.35:1, needs 4.5:1 (`#6b6b6b` passes)
- `--input` on `--background`, the border of a field: 1.26:1, needs 3:1 (`#8a8a8a` passes)
- `--ring` on `--background`, the focus ring: 2.58:1, needs 3:1 (`#8a8a8a` passes)

Change the value in `tokens.css`, then remove `known` from the pair; the check fails while a fixed pair is still marked.

## Updating the components

They are shadcn's `new-york-v4` sources with `cn` imported from `@/lib/utils`. A test (`packages/rules/test/starter.test.ts`) checks the
allowlist matches the folder exactly, the barrel exports every file and the sources need nothing outside `package.json`. Add a component by
adding its file, its line in `index.ts` and its entries in `registry/components.json`.

shadcn/ui is MIT licensed: see `LICENSE-shadcn`.
