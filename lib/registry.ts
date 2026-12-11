import fs from 'node:fs'
import path from 'node:path'
import type { DesignData, Pattern } from '@higherwave/design-rules-mcp'

export type { Pattern }

const REGISTRY_ROOT = path.join(process.cwd(), 'registry')
const readJson = (name: string) => JSON.parse(fs.readFileSync(path.join(REGISTRY_ROOT, name), 'utf-8'))

export function loadTokens(): unknown {
  return readJson('tokens.json')
}

export function loadProfile(): unknown {
  return readJson('profile.json')
}

export function loadComponents(): unknown {
  return readJson('components.json')
}

export function loadPatterns(): Pattern[] {
  const dir = path.join(REGISTRY_ROOT, 'patterns')
  return fs
    .readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .map((file) => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf-8')) as Pattern)
}

/** How the registry's system fills each slot (registry/mappings). */
export function loadMappings(): NonNullable<DesignData['mappings']> {
  const dir = path.join(REGISTRY_ROOT, 'mappings')
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf-8')))
}

/** Everything the shared MCP tools answer from, read fresh from registry/ on each call (so a merged registry change is live at once). */
export function loadDesignData(): DesignData {
  return {
    profile: loadProfile() as DesignData['profile'],
    components: loadComponents() as DesignData['components'],
    tokens: loadTokens() as DesignData['tokens'],
    patterns: loadPatterns(),
    mappings: loadMappings(),
  }
}
