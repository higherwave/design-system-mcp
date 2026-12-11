// The design-system MCP tools, defined once. The hosted server (app/api/mcp/route.ts) registers them over HTTP, reading registry/; the local
// server (stdio.ts) registers them on a developer's machine, reading a pinned rule pack. Same names, descriptions, inputs and answers, so
// Claude Code behaves the same against either. Tools that write somewhere (register_pattern opens a PR on our side) are not here: they stay
// hosted only, registered by the hosted route on top of these.
import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import { optionsFromProfile, slotsUsed, STARTER_PATTERNS, STARTER_SLOTS, validatePage, type PagePattern, type Profile, type Slot, type SlotMapping } from '@higherwave/design-rules'

export type Pattern = {
  id: string
  tags: string[]
  pageType: string
  componentsUsed: string[]
  sourceRepo: string
  sourcePath: string
  sourceUrl: string
  liveUrl: string | null
  description: string
  snippet: string | null
}

type Restriction = { name: string; reason: string; instead?: string }

/** What the tools answer from. The hosted server builds it from registry/, the local server from a pack plus the app's config. */
export type DesignData = {
  profile: Profile
  components: { allowed: { name: string }[]; disallowed_raw_elements?: string[] } & Record<string, unknown>
  tokens: Record<string, any>
  patterns: Pattern[]
  /** The app's own restrictions on top of the profile (design-rules.config.json). Local only; the hosted server has none. */
  localRestricted?: Restriction[]
  /** How this system fills each slot (the pack's mappings/). A slot with no mapping is "not mapped yet" here. */
  mappings?: SlotMapping[]
  /** Page patterns as arrangements of slots (the pack's page-patterns/). None: the starter patterns every system shares. */
  pagePatterns?: PagePattern[]
  /** The slot contracts. Default: the starter slots. */
  slots?: Slot[]
}

/** The tools every server offers, in the order they are registered. */
export const SHARED_TOOLS = [
  'list_design_tokens', 'get_design_system_profile', 'list_components', 'search_patterns', 'get_pattern',
  'list_slots', 'get_slot', 'list_page_patterns', 'get_page_pattern', 'validate_page',
] as const

// Slots and page patterns (Harmonic step 3, 2026-12-11): enough to build a page from the tools alone. A slot is a job-sized organism (a data
// table, a filter rail); its mapping says which of this system's components fill it, from where, and what it cannot do yet. A page pattern is an
// arrangement of slots. An agent picks a page pattern, reads each slot's mapping, composes the page from those components, then validates it.
const slotsOf = (d: DesignData) => d.slots ?? STARTER_SLOTS
const patternsOf = (d: DesignData) => (d.pagePatterns?.length ? d.pagePatterns : STARTER_PATTERNS)
const mappingOf = (d: DesignData, slot: string) => d.mappings?.find((m) => m.slot === slot) ?? null
const NOT_MAPPED = 'Not mapped in this design system yet: compose it from list_components, meet the slot\'s props, states and a11y, and say in the pull request that it had no mapping.'

/** One slot with how this system fills it: the contract (job, props, states, a11y) and the mapping, or a note that there is none. */
export function slotDetail(d: DesignData, id: string): { slot: Slot; mapping: SlotMapping | null; note: string | null } | null {
  const slot = slotsOf(d).find((s) => s.id === id)
  if (!slot) return null
  const mapping = mappingOf(d, id)
  return { slot, mapping, note: mapping ? (mapping.gaps.length ? `Mapped, with gaps: ${mapping.gaps.join('; ')}` : null) : NOT_MAPPED }
}

/** One page pattern with everything needed to build it here: its slots in place, and for each slot used, the components and imports that fill it. */
export function pagePatternDetail(d: DesignData, id: string) {
  const pattern = patternsOf(d).find((p) => p.id === id)
  if (!pattern) return null
  const used = slotsUsed(pattern)
  return {
    pattern,
    slots: used.map((sid) => {
      const m = mappingOf(d, sid)
      const slot = slotsOf(d).find((s) => s.id === sid)
      return { slot: sid, job: slot?.job ?? null, components: m?.components ?? [], gaps: m?.gaps ?? [], mapped: !!m, a11y: slot?.a11y ?? [] }
    }),
    unmapped: used.filter((sid) => !mappingOf(d, sid)),
  }
}

/** Patterns scored by how well they match: page type 3, each shared tag or component 1. Ties keep registry order. Deterministic. */
export function searchPatterns(patterns: Pattern[], query: { tags?: string[]; pageType?: string; componentsUsed?: string[] }): { pattern: Pattern; score: number }[] {
  return patterns
    .map((pattern) => {
      let score = 0
      if (query.pageType && pattern.pageType === query.pageType) score += 3
      if (query.tags) score += query.tags.filter((tag) => pattern.tags.includes(tag)).length
      if (query.componentsUsed) score += query.componentsUsed.filter((c) => pattern.componentsUsed.includes(c)).length
      return { pattern, score }
    })
    .filter((result) => result.score > 0)
    .sort((a, b) => b.score - a.score)
}

const text = (value: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }] })

/** Registers the shared tools. `load` is called on every tool call, so a server can re-read its data (the hosted one reads files each time). */
export function registerDesignTools(server: McpServer, load: () => DesignData): void {
  server.registerTool(
    'list_design_tokens',
    {
      title: 'List design tokens',
      description: 'Returns the design tokens (color, spacing, typography, layers) and how to consume them.',
    },
    async () => text(load().tokens),
  )

  server.registerTool(
    'get_design_system_profile',
    {
      title: 'Get the design-system profile',
      description: 'Returns the profile that governs this product: which design system (component package, token prefix, type mixin), which components it restricts and why, and which rules are switched off. Read it before generating code.',
    },
    async () => text(load().profile),
  )

  server.registerTool(
    'list_components',
    {
      title: 'List components',
      description: 'Returns the allowed component list with import paths and usage notes, and the components the profile restricts (with the reason and what to use instead).',
    },
    async () => {
      const d = load()
      return text({ ...d.components, restricted: [...(d.profile.components?.restricted ?? []), ...(d.localRestricted ?? [])] })
    },
  )

  server.registerTool(
    'search_patterns',
    {
      title: 'Search patterns',
      description: 'Deterministically search the pattern registry by tags, page type, and/or components used. Call this before generating a new page.',
      inputSchema: z.object({
        tags: z.array(z.string()).optional(),
        pageType: z.string().optional(),
        componentsUsed: z.array(z.string()).optional(),
      }),
    },
    async ({ tags, pageType, componentsUsed }) => text(searchPatterns(load().patterns, { tags, pageType, componentsUsed })),
  )

  server.registerTool(
    'get_pattern',
    {
      title: 'Get pattern',
      description: 'Fetch full detail (including source snippet) for one pattern by id.',
      inputSchema: z.object({ id: z.string() }),
    },
    async ({ id }) => {
      const pattern = load().patterns.find((p) => p.id === id)
      if (!pattern) return { content: [{ type: 'text' as const, text: `No pattern found with id "${id}"` }], isError: true }
      return text(pattern)
    },
  )

  server.registerTool(
    'list_slots',
    {
      title: 'List slots',
      description: 'Returns the slots: job-sized building blocks (a data table, a filter rail, a confirm dialog), each with the job it does, its group, the states it must show, and whether this design system maps it to components. Build pages from slots rather than from single components. Optionally filter by group.',
      inputSchema: z.object({ group: z.string().optional() }),
    },
    async ({ group }) => {
      const d = load()
      return text(slotsOf(d).filter((s) => !group || s.group === group).map((s) => {
        const m = mappingOf(d, s.id)
        return { id: s.id, job: s.job, group: s.group, states: s.states, mapped: !!m, gaps: m?.gaps.length ?? 0 }
      }))
    },
  )

  server.registerTool(
    'get_slot',
    {
      title: 'Get slot',
      description: 'Returns one slot: its contract (props, states, accessibility requirements) and how this design system fills it (the components and their import paths, how each prop and state is shown, and any gaps). Use the mapping’s components and imports exactly.',
      inputSchema: z.object({ id: z.string() }),
    },
    async ({ id }) => {
      const r = slotDetail(load(), id)
      if (!r) return { content: [{ type: 'text' as const, text: `No slot "${id}". Call list_slots for the ids.` }], isError: true }
      return text(r)
    },
  )

  server.registerTool(
    'list_page_patterns',
    {
      title: 'List page patterns',
      description: 'Returns the page-level patterns: whole pages (review a list, monitor performance) described as arrangements of slots, with the job each page does and the slots it uses. Start a new page from the closest one.',
    },
    async () => text(patternsOf(load()).map((p) => ({ id: p.id, title: p.title, job: p.job, slots: slotsUsed(p) }))),
  )

  server.registerTool(
    'get_page_pattern',
    {
      title: 'Get page pattern',
      description: 'Returns one page pattern: where each slot goes (header, main or aside, and what sits inside what), the props it is given, and for every slot used the components and imports that fill it in this design system. Build the page from these, then call validate_page.',
      inputSchema: z.object({ id: z.string() }),
    },
    async ({ id }) => {
      const r = pagePatternDetail(load(), id)
      if (!r) return { content: [{ type: 'text' as const, text: `No page pattern "${id}". Call list_page_patterns for the ids.` }], isError: true }
      return text(r)
    },
  )

  server.registerTool(
    'validate_page',
    {
      title: 'Validate page',
      description: 'Deterministically validate generated page code against this product’s design-system profile (tokens, allowed and restricted components, type roles, layers, basic a11y). Each violation has a mode: enforce fails the check (and CI), warn is reported only. Fix both. Call after generating, before committing.',
      inputSchema: z.object({ code: z.string() }),
    },
    async ({ code }) => {
      const d = load()
      return text(validatePage(code, optionsFromProfile(d.profile, d.components, d.tokens, { restricted: d.localRestricted ?? [] })))
    },
  )
}
