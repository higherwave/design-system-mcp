// The two things a repo does with Harmonic (step 3, task 5), with a repo token an owner made in Harmonic:
//
//   design-rules pull     download this workspace's rule pack (its design system's pack, with the modes set in Harmonic in the profile), verify it,
//                         and write it into the pack folder, to commit. The rules reach a repo as a committed copy: CI never fetches them.
//   design-rules report   run the check as `check` does, print it, and send the results (the --json output: rule ids, file paths, line numbers,
//                         modes and counts; never a message or a line of code) with where it ran. The exit code is the check's own: a failed
//                         send is reported and never changes it.
//
// Settings: HARMONIC_URL (or --url) is the Harmonic address; DESIGN_RULES_TOKEN is the repo token (a secret, never a flag, so it stays out of logs
// and shell history). Without a token, report only checks and says nothing was sent. In GitHub Actions the branch, commit and pull request come
// from the run; --branch, --commit and --pr set them anywhere else.
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { verifyPack, writePack, type PackManifest } from '@higherwave/design-rules/pack'
import { loadAppConfig } from '@higherwave/design-rules/config'
import type { Result } from './cli.ts'

export type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>
type Env = Record<string, string | undefined>

export class HarmonicError extends Error {}

function address(flags: Record<string, string | true>, env: Env): string {
  const url = (typeof flags.url === 'string' ? flags.url : env.HARMONIC_URL)?.replace(/\/+$/, '')
  if (!url) throw new HarmonicError('no Harmonic address: set HARMONIC_URL or pass --url')
  if (!/^https:\/\//.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url)) throw new HarmonicError('the Harmonic address must start with https://')
  return url
}

/** What Harmonic answered when it refused, in its own words when it gave them. */
async function refusal(res: { status: number; text(): Promise<string> }): Promise<string> {
  const body = await res.text().catch(() => '')
  try {
    const msg = JSON.parse(body)?.error?.message
    if (typeof msg === 'string') return `${msg} (${res.status})`
  } catch { /* not JSON */ }
  return `Harmonic answered ${res.status}`
}

export async function pull(cwd: string, flags: Record<string, string | true>, env: Env, fetchFn: Fetch): Promise<Result> {
  const token = env.DESIGN_RULES_TOKEN
  if (!token) throw new HarmonicError('no repo token: set DESIGN_RULES_TOKEN (an owner makes one in Harmonic)')
  const url = address(flags, env)
  const { packDir } = loadAppConfig(cwd, { config: flags.config as string | undefined, pack: flags.pack as string | undefined })
  if (!packDir) throw new HarmonicError('no pack folder: pass --pack <dir> or set "pack" in design-rules.config.json (design-rules init does)')
  const res = await fetchFn(`${url}/api/v1/timbre/ci/pack`, { headers: { authorization: `Bearer ${token}` } })
  if (!res.ok) throw new HarmonicError(`could not download the pack: ${await refusal(res)}`)
  const got = JSON.parse(await res.text()) as { manifest: PackManifest; files: Record<string, string> }
  const problems = verifyPack(got.manifest, got.files)
  if (problems.length) throw new HarmonicError(`the downloaded pack is not sound, nothing was written:\n${problems.map((p) => `  ${p}`).join('\n')}`)
  // The pack folder becomes exactly what was downloaded: a mapping or pattern Harmonic dropped must not linger.
  if (existsSync(packDir)) rmSync(packDir, { recursive: true, force: true })
  const written = writePack(packDir, got.files, { name: got.manifest.name, version: got.manifest.version, ...(got.manifest.source ? { source: got.manifest.source } : {}) })
  if (written.id !== got.manifest.id) throw new HarmonicError('the pack written does not match the one downloaded')
  const profile = JSON.parse(got.files['profile.json'])
  const modes = Object.values((profile.rules ?? {}) as Record<string, string>)
  const count = (m: string) => modes.filter((x) => (m === 'enforce' ? x === 'enforce' || x === 'error' : x === m)).length
  return {
    code: 0,
    out: `Wrote ${got.manifest.name} ${got.manifest.version} (pack ${got.manifest.id.slice(0, 12)}): ${Object.keys(got.files).length} files.\nRules: ${count('enforce')} enforced, ${count('warn')} warned, ${count('off')} off.\nCommit the pack folder; CI checks against the committed copy.`,
  }
}

/** Where the run happened: flags first, then GitHub Actions' own settings and event. */
export function runInfo(flags: Record<string, string | true>, env: Env): { branch: string | null; commit: string | null; pullRequest: number | null } {
  let event: any = null
  try { if (env.GITHUB_EVENT_PATH) event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8')) } catch { /* no event file */ }
  const pr = typeof flags.pr === 'string' ? Number(flags.pr) : Number(event?.pull_request?.number ?? env.GITHUB_REF?.match(/^refs\/pull\/(\d+)\//)?.[1] ?? NaN)
  const commit = typeof flags.commit === 'string' ? flags.commit : event?.pull_request?.head?.sha ?? env.GITHUB_SHA ?? null
  const branch = typeof flags.branch === 'string' ? flags.branch : env.GITHUB_HEAD_REF || env.GITHUB_REF_NAME || null
  return { branch: branch || null, commit: commit && /^[0-9a-f]{7,64}$/.test(commit) ? commit : null, pullRequest: Number.isInteger(pr) && pr > 0 ? pr : null }
}

/** Sends one check's --json output. Answers a line to print; never throws for a failed send. */
export async function send(results: unknown, flags: Record<string, string | true>, env: Env, fetchFn: Fetch): Promise<string> {
  const token = env.DESIGN_RULES_TOKEN
  if (!token) return 'Results not sent to Harmonic: no DESIGN_RULES_TOKEN.'
  let url: string
  try { url = address(flags, env) } catch (err) { return `Results not sent to Harmonic: ${(err as Error).message}.` }
  try {
    const res = await fetchFn(`${url}/api/v1/timbre/ci/results`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ run: runInfo(flags, env), results }),
    })
    return res.ok ? 'Results sent to Harmonic.' : `Results not sent to Harmonic: ${await refusal(res)}.`
  } catch (err) {
    return `Results not sent to Harmonic: ${(err as Error).message}.`
  }
}
