import { z } from 'zod'
import { createMcpHandler, withMcpAuth } from 'mcp-handler'
import type { AuthInfo } from '@modelcontextprotocol/server'
import { registerDesignTools } from '@higherwave/design-rules-mcp'
import { loadDesignData, type Pattern } from '../../../lib/registry'
import { openRegisterPatternPR } from '../../../lib/githubWrite'

export const runtime = 'nodejs'

const handler = createMcpHandler(
  (server) => {
    // The read and validate tools are shared with the local server (design-rules-mcp), so both answer alike.
    registerDesignTools(server, loadDesignData)

    // Hosted only: it writes to the registry repo on our side.
    server.registerTool(
      'register_pattern',
      {
        title: 'Register pattern',
        description: 'Open a PR adding a newly built page to the pattern registry, so future searches can match against it.',
        inputSchema: z.object({
          id: z.string(),
          tags: z.array(z.string()),
          pageType: z.string(),
          componentsUsed: z.array(z.string()),
          sourceRepo: z.string(),
          sourcePath: z.string(),
          sourceUrl: z.string(),
          liveUrl: z.string().nullable().optional(),
          description: z.string(),
          snippet: z.string().nullable().optional(),
        }),
      },
      async (input) => {
        const pattern: Pattern = {
          ...input,
          liveUrl: input.liveUrl ?? null,
          snippet: input.snippet ?? null,
        }
        try {
          const pr = await openRegisterPatternPR(pattern)
          return { content: [{ type: 'text', text: `Opened PR #${pr.number}: ${pr.url}` }] }
        } catch (err) {
          return {
            content: [{ type: 'text', text: `Failed to open PR: ${(err as Error).message}` }],
            isError: true,
          }
        }
      },
    )
  },
  { serverInfo: { name: 'design-system-mcp', version: '0.1.0' } },
)

const verifyToken = async (
  _req: Request,
  bearerToken?: string,
): Promise<AuthInfo | undefined> => {
  const expected = process.env.MCP_SHARED_TOKEN
  if (!expected || !bearerToken || bearerToken !== expected) return undefined
  return {
    token: bearerToken,
    scopes: ['governance'],
    clientId: 'design-system-client',
  }
}

const authHandler = withMcpAuth(handler, verifyToken, {
  required: true,
})

export { authHandler as GET, authHandler as POST, authHandler as DELETE }
