// The design rules, as one package: what an app, the MCP server, a command-line tool and a CI runner all check against, so they can never disagree.
//   source     rules over page source (TSX, SCSS, HTML): validatePage, and optionsFromProfile to turn a design-system profile into its options
//   tokens     the token registry against the stylesheet that defines the tokens
//   contrast   WCAG contrast, and the registry's colour pairs against that stylesheet
//   rendered   rules over a snapshot of a page a browser has drawn
//   collect    the page reader that takes the snapshot: one text, run inside the page by Harmonic's browser and by a team's runner
//   import     tokens from DTCG, CSS variables or Tailwind v4 read into the core tokens (coreTokens.ts)
//   slots      slots and page patterns (the vocabulary every design system maps), with the starter slots and patterns
// Every rule is deterministic: the same input gives the same result, everywhere.
export * from './source.ts'
export * from './tokens.ts'
export * from './contrast.ts'
export * from './rendered.ts'
export { COLLECT_SOURCE, collect, type Readable } from './collect.ts'
export * from './ruleSet.ts'
export * from './slots.ts'
export * from './starterSlots.ts'
export * from './coreTokens.ts'
export * from './importTokens.ts'
export * from './importFile.ts'
export * from './chartColours.ts'
export { parseColor, flatten, type ParsedColor } from './color.ts'
export { parseTokens, profileTokens, type TokenProfile } from './scss.ts'
