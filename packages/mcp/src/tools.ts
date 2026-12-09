// The design-system MCP tools, defined once. The hosted server (app/api/mcp/route.ts) registers them over HTTP, reading registry/; the local
// server (stdio.ts) registers them on a developer's machine, reading a pinned rule pack. Same names, descriptions, inputs and answers, so
// Claude Code behaves the same against either. Tools that write somewhere (register_pattern opens a PR on our side) are not here: they stay
// hosted only, registered by the hosted route on top of these.
import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import { optionsFromProfile, validatePage, type Profile } from '@higherwave/design-rules'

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
}

/** The tools every server offers, in the order they are registered. */
export const SHARED_TOOLS = ['list_design_tokens', 'get_design_system_profile', 'list_components', 'search_patterns', 'get_pattern', 'validate_page'] as const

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
    'validate_page',
    {
      title: 'Validate page',
      description: 'Deterministically validate generated page code against this product’s design-system profile (tokens, allowed and restricted components, type roles, layers, basic a11y). Call after generating, before committing.',
      inputSchema: z.object({ code: z.string() }),
    },
    async ({ code }) => {
      const d = load()
      return text(validatePage(code, optionsFromProfile(d.profile, d.components, d.tokens, { restricted: d.localRestricted ?? [] })))
    },
  )
}
