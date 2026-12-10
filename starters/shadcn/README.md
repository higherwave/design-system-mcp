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

## What Harmonic changed from shadcn's colours

shadcn's default colours miss WCAG 2 AA in three places. Harmonic checks every colour pair before a version of a design system is released,
so these were caught once, in the tokens, instead of on every page that uses them. The starter darkens three values; nothing else differs:

| Token | shadcn | Here | Why |
|---|---|---|---|
| `--muted-foreground` | `#737373` | `#6b6b6b` | Supporting text on a muted area was 4.35:1; text needs 4.5:1 (1.4.3). Now 4.89:1. |
| `--input` | `#e5e5e5` | `#8a8a8a` | The border of a field, checkbox, radio or switch track was 1.26:1 against the page; it needs 3:1 (1.4.11). Now 3.45:1. |
| `--ring` | `#a1a1a1` | `#171717` | Focus is a 1px border in the ring colour plus a 3px halo at half opacity; the halo was 1.5:1. Now the border is 17.9:1 and the halo 3.4:1. |

The dark theme (`tokens-dark.css`) had the same two non-text gaps: `--input` is `#6b6b6b` (was 15% white, 1.48:1) and `--ring` is `#d4d4d4`
(the halo was 1.85:1, now 3.9:1). A team that imports shadcn with its defaults sees these gaps listed in Harmonic's Import wizard, and cannot
release the version until they are fixed.

### Chart colours

shadcn ships five chart colours. Two are under 3:1 against the page (#ffb900 at 1.72:1, #fe9a00 at 2.13:1) and two of them look alike even
with full colour vision, so Harmonic would not release them. The starter has eight series colours (`--chart-1` to `--chart-8`) from
Tailwind's own 600 and 700 steps, ordered so that neighbouring series stay apart for colour-blind readers, plus a sequential and a diverging
scale and status colours. The dark theme keeps the same order, so a series keeps its colour in both. Every chart check passes in both
themes (`packages/rules/test/starter.test.ts`).

Charts are shadcn's own `chart.tsx` (ChartContainer, tooltip and legend, from the new-york-v4 registry; only its `cn` import is changed to
`@/lib/utils`) around Recharts, so the app needs `recharts`. Give each series `color: "var(--chart-N)"` in order, and keep Recharts'
`accessibilityLayer` on so tooltips open from the keyboard. The chart slots' mappings say how each part of the chart contract is drawn.

## Updating the components

They are shadcn's `new-york-v4` sources with `cn` imported from `@/lib/utils`. A test (`packages/rules/test/starter.test.ts`) checks the
allowlist matches the folder exactly, the barrel exports every file and the sources need nothing outside `package.json`. Add a component by
adding its file, its line in `index.ts` and its entries in `registry/components.json`.

shadcn/ui is MIT licensed: see `LICENSE-shadcn`.
