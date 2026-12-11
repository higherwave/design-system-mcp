#!/usr/bin/env -S node --experimental-strip-types --no-warnings
// The local design-system MCP server: the shared tools (tools.ts) served over stdio from a pinned rule pack, on a developer's machine.
// Nothing leaves the machine: no network, no account, no token. Claude Code starts it from the app's .mcp.json:
//
//   { "mcpServers": { "design-system": { "command": "npx", "args": ["design-rules-mcp"] } } }
//
// The pack comes from --pack <dir> or "pack" in the app's design-rules.config.json (--config <file> names another), which can also add
// the app's own restricted components. The pack is verified once at start: a changed or incomplete pack stops the server with the reasons
// (on stderr; stdout is the protocol). After npm run rules:sync, restart the server to pick up the new pack.
import { McpServer } from '@modelcontextprotocol/server'
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio'
import { readPack } from '@higherwave/design-rules/pack'
import { loadAppConfig } from '@higherwave/design-rules/config'
import { registerDesignTools, type DesignData, type Pattern } from './tools.ts'

const USAGE = 'design-rules-mcp [--pack <dir>] [--config <file>]'

/** --pack and --config, each with a value; anything else is refused rather than ignored. */
function parseArgs(argv: string[]): { pack?: string; config?: string } {
  const out: { pack?: string; config?: string } = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if ((a === '--pack' || a === '--config') && argv[i + 1] && !argv[i + 1].startsWith('--')) out[a.slice(2) as 'pack' | 'config'] = argv[++i]
    else throw new Error(`unexpected argument ${a}: ${USAGE}`)
  }
  return out
}

let data: DesignData
let about: string
try {
  const { config, packDir } = loadAppConfig(process.cwd(), parseArgs(process.argv.slice(2)))
  if (!packDir) throw new Error('no rule pack: pass --pack <dir> or set "pack" in design-rules.config.json')
  const pack = readPack(packDir)
  data = { profile: pack.profile, components: pack.components, tokens: pack.tokens, patterns: pack.patterns as Pattern[], localRestricted: config.restricted ?? [], mappings: pack.mappings, pagePatterns: pack.pagePatterns }
  about = `${pack.manifest.name} ${pack.manifest.version} (pack ${pack.manifest.id.slice(0, 12)})`
} catch (e) {
  process.stderr.write(`design-rules-mcp: ${(e as Error).message}\n`)
  process.exit(2)
}

const server = new McpServer({ name: 'design-rules', version: '0.1.0' })
registerDesignTools(server, () => data)
await server.connect(new StdioServerTransport())
process.stderr.write(`design-rules-mcp: serving ${about}\n`)
