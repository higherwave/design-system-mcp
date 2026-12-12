// design-rules init: sets a team's repo up for Harmonic's checks (step 3, 2026-12-11). It writes four things and is safe to run again:
//
//   design-rules.config.json     where the pack is, what to check. Created if missing; an existing file keeps every value it has and only
//                                gains the keys it lacks, so a team's own include/exclude/theme are never overwritten.
//   .mcp.json                    starts the local design-system MCP server for Claude Code. Other servers in the file are kept; an entry
//                                already named "design-rules" is left as it is.
//   CLAUDE.md                    a block between two markers that tells Claude Code to build pages from the tools and to validate them. Only
//                                the text between the markers is Harmonic's: it is replaced on every run, everything around it is kept.
//   .github/workflows/design-rules.yml   runs `design-rules report` (the check, and its results sent to Harmonic when the repo has a token) on every pull request. Written when missing, or when it is the one init
//                                wrote (it starts with the marker line); a workflow a team wrote by hand under that name is left alone.
//
// The pack is the committed copy of the released rules (decided 2026-12-11): it must already be in the repo and verify. Nothing is fetched,
// nothing leaves the machine. Answers which files were created, updated or left alone.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { DEFAULT_CONFIG } from '@higherwave/design-rules/config'
import { readPack, type Pack } from '@higherwave/design-rules/pack'
import { modeOf, SOURCE_RULE_IDS } from '@higherwave/design-rules'

export const BLOCK_START = '<!-- harmonic:design-rules:start (written by design-rules init; edits between these markers are replaced) -->'
export const BLOCK_END = '<!-- harmonic:design-rules:end -->'
export const WORKFLOW = '.github/workflows/design-rules.yml'
export const WORKFLOW_MARK = '# harmonic:design-rules (written by design-rules init; delete this line to keep your own changes)'
export const DEFAULT_PACK = 'design-rules/pack'

export type InitOptions = { pack?: string; include?: string[]; theme?: string; node?: string }
export type InitChange = { file: string; action: 'created' | 'updated' | 'unchanged' | 'kept'; note?: string }

const posix = (p: string) => p.split(sep).join('/')
const read = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8') : null)
const write = (file: string, text: string) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text) }
const jsonText = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`

/** The CLAUDE.md block: what governs the repo, how to build a page, how to check it, and which rules fail the build. */
export function claudeBlock(pack: Pack, packPath: string): string {
  const fallback = pack.profile.defaultMode ?? 'enforce'
  const enforced = SOURCE_RULE_IDS.filter((r) => modeOf(r, pack.profile.rules, fallback) === 'enforce')
  const warned = SOURCE_RULE_IDS.filter((r) => modeOf(r, pack.profile.rules, fallback) === 'warn')
  const modes = [
    enforced.length ? `- Enforced (a finding fails the pull request): ${enforced.join(', ')}.` : '- No rule is enforced yet: findings are reported and nothing fails.',
    warned.length ? `- Warned (reported, does not fail): ${warned.join(', ')}.` : '',
  ].filter(Boolean)
  return [
    BLOCK_START,
    '## Design system (Harmonic)',
    '',
    `This repo is governed by **${pack.profile.name}**, version ${pack.manifest.version} of its rules (pack ${pack.manifest.id.slice(0, 12)}), committed in \`${packPath}\`. Never edit that folder: a new release replaces it.`,
    '',
    'When you build or change a page:',
    '1. Call `list_page_patterns` and start from the closest one (`get_page_pattern` gives its slots, and the components and imports that fill each).',
    '2. Build from slots, not single components: `get_slot` gives a slot’s props, states, accessibility needs and its mapping. Use the mapping’s components and imports exactly. A slot that is not mapped yet: compose it from `list_components` and say so in the pull request.',
    '3. Use design tokens (`list_design_tokens`), never raw colours, px values or hand-set type.',
    '4. Call `validate_page` on every file you change, and fix what it finds, warned rules included. Then run `npx design-rules check`.',
    '',
    'Rule modes in this release:',
    ...modes,
    BLOCK_END,
  ].join('\n')
}

/** The workflow: install, then check on every pull request. Results upload comes with a repo token (step 3, task 5). */
export function workflowText(node = '22'): string {
  return `${WORKFLOW_MARK}
# Checks every pull request against the committed design rules. Only enforced rules fail the job; warned rules are listed in the log.
# Set the repo variable HARMONIC_URL and the secret DESIGN_RULES_TOKEN to send results to Harmonic's Checks.
name: Design rules
on:
  pull_request:
  push:
    branches: [main]
permissions:
  contents: read
jobs:
  design-rules:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '${node}'
          cache: npm
      - run: npm ci
      - name: Check pages against the design rules
        # report checks as check does and, when the repo has a Harmonic token, sends the results (rule ids, files, line numbers; no code).
        run: npx --no design-rules report
        env:
          HARMONIC_URL: \${{ vars.HARMONIC_URL }}
          DESIGN_RULES_TOKEN: \${{ secrets.DESIGN_RULES_TOKEN }}
`
}

/** Replaces Harmonic's block in a CLAUDE.md, or appends it. Text outside the markers is never touched. */
export function withBlock(existing: string | null, block: string): string {
  if (!existing) return `${block}\n`
  const start = existing.indexOf(BLOCK_START)
  const end = existing.indexOf(BLOCK_END)
  if (start >= 0 && end > start) return existing.slice(0, start) + block + existing.slice(end + BLOCK_END.length)
  return `${existing.replace(/\s*$/, '')}\n\n${block}\n`
}

export class InitError extends Error {}

export function init(cwd: string, o: InitOptions = {}): InitChange[] {
  const changes: InitChange[] = []
  const put = (rel: string, before: string | null, after: string, note?: string) => {
    if (before === after) return changes.push({ file: rel, action: 'unchanged' })
    write(join(cwd, rel), after)
    changes.push({ file: rel, action: before === null ? 'created' : 'updated', ...(note ? { note } : {}) })
  }

  // Config first: an existing config may already say where the pack is.
  const configFile = join(cwd, DEFAULT_CONFIG)
  const configText = read(configFile)
  let config: Record<string, unknown> = {}
  if (configText !== null) {
    try { config = JSON.parse(configText) } catch (e) { throw new InitError(`${DEFAULT_CONFIG} is not valid JSON: ${(e as Error).message}`) }
  }
  const packPath = posix(o.pack ?? (typeof config.pack === 'string' ? config.pack : DEFAULT_PACK))
  const packDir = resolve(cwd, packPath)
  if (!existsSync(packDir)) throw new InitError(`no rule pack at ${packPath}: commit the released pack there first (or pass --pack <dir>)`)
  const pack = readPack(packDir) // throws PackError with the reasons when it does not verify
  if (posix(relative(cwd, packDir)).startsWith('..')) throw new InitError(`the pack must be inside this repo, not ${packPath}`)

  const wanted: Record<string, unknown> = { pack: packPath, include: o.include?.length ? o.include : ['src'], ...(o.theme ? { theme: o.theme } : {}) }
  const merged = { ...config }
  for (const [k, v] of Object.entries(wanted)) if (!(k in merged)) merged[k] = v
  put(DEFAULT_CONFIG, configText, jsonText(merged))

  const mcpText = read(join(cwd, '.mcp.json'))
  let mcp: { mcpServers?: Record<string, unknown> } & Record<string, unknown> = {}
  if (mcpText !== null) {
    try { mcp = JSON.parse(mcpText) } catch (e) { throw new InitError(`.mcp.json is not valid JSON: ${(e as Error).message}`) }
  }
  const servers = { ...(mcp.mcpServers ?? {}) }
  if (!servers['design-rules']) servers['design-rules'] = { command: 'npx', args: ['--no', 'design-rules-mcp'] }
  put('.mcp.json', mcpText, jsonText({ ...mcp, mcpServers: servers }))

  const claude = read(join(cwd, 'CLAUDE.md'))
  put('CLAUDE.md', claude, withBlock(claude, claudeBlock(pack, packPath)))

  const wf = read(join(cwd, WORKFLOW))
  if (wf !== null && !wf.startsWith(WORKFLOW_MARK)) changes.push({ file: WORKFLOW, action: 'kept', note: 'written by hand, left as it is' })
  else put(WORKFLOW, wf, workflowText(o.node))
  return changes
}
