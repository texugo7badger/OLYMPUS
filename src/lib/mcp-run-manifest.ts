/**
 * mcp-run-manifest.ts — v0.0.30 (#B3).
 *
 * THE SPECIMEN (AIME, 2026-10-31): the lane spawned 16 MCP servers / 107
 * tools for every hop, including tamp/serena/postgres/docker,
 * while the plan declared only four (chrome-devtools, context7, nakkas,
 * playwright). The unused fleet burned startup time and tool-schema tokens;
 * the broken ones poisoned the run log.
 *
 * A campaign manifest is the union of the plan's declared MCPs plus the
 * curated baseline. The lane's opencode.json is filtered to exactly that
 * set; everything else stays installed but disabled. The warm server reads
 * one small, healthy arsenal per lane.
 *
 * The manifest is scoped to a lane root and re-applied after every
 * ensureLaneConfig refresh (the refresh copies the root config over the
 * lane; without the re-apply the manifest would be wiped before each hop).
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { atomicWriteJson } from './atomic-json';
import { findOlympusRoot } from './opencode-spawn';

/** The curated baseline every lane keeps (39 tools measured 2026-11-01). */
export const BASELINE_MCPS = [
  'filesystem',
  'memory',
  'context7',
  'sequential-thinking',
  'olympus-craft',
] as const;

/**
 * Servers whose command is known-broken at v0.0.30. They stay installed but
 * are never enabled by a manifest until their definition is repaired:
 *   - tamp: the npm package has no executable ("could not determine
 *     executable to run");
 *   - serena: the mcp-compressor wrapper closes the initialize response.
 */
export const KNOWN_BROKEN_MCPS = new Set(['tamp', 'serena']);

/**
 * v0.0.91 — the DESIGN KIT. The AIME design hops declared `mcp: null`, so the
 * exact hops that had to create a logo/animation had no Nakkas, no Playwright
 * and no OriginKit. These are enabled for a design hop even when the plan did
 * not name them; they are local (or key-gated) and never the 16-server fleet.
 */
export const DESIGN_MCPS = ['nakkas', 'playwright'] as const;

/** Hops whose ids/prompts are design work, not just any Athena review. */
export const DESIGN_HOP_RE = /(^|[-_/])(design|hero|logo|landing|onboarding|motion|ui|card|nav|sakuga|clip)([-_/]|$)/i;

/**
 * v0.1.38 — ROLE-AWARE AUTOEQUIP.
 *
 * The root/app chat lane keeps the planner set (baseline + GitHub + Brave).
 * A hop gets the execution baseline plus only the role tools its god/task
 * needs. Playwright and Nakkas are execution/verification tools, not planner
 * tools: an Apollo hop can still declare them, and Athena/Dionysus get them
 * automatically for design/QA work.
 */
export const PLANNER_MCPS = ['github'] as const;
export const RESEARCH_MCPS = ['brave-search'] as const;
export const MAX_HOP_MCPS = 8;

const PLANNER_HOP_RE = /(^|[-_/])(plan|planner|architect|architecture|spec|roadmap|research|discovery|intake)([-_/]|$)/i;
const RESEARCH_RE = /(https?:\/\/|github\.com|gitlab\.com|\bissue\b|pull request|\bPR\b|library|documentation|\bdocs\b|research|compare|benchmark|latest|release|changelog|versão|versao)/i;
const BROWSER_RE = /(e2e|playwright|screenshot|visual|browser|pixel|render check|ui test|smoke test)/i;

export function isPlannerHop(hop: { id?: string; god?: string; prompt?: string; skills?: string[] }): boolean {
  if (String(hop?.god ?? '').toLowerCase() === 'apollo') return true;
  return PLANNER_HOP_RE.test(String(hop?.id ?? ''))
    || PLANNER_HOP_RE.test(String(hop?.prompt ?? '').slice(0, 400));
}

export function needsResearch(hop: { id?: string; god?: string; prompt?: string; skills?: string[] }): boolean {
  const text = `${hop?.id ?? ''} ${hop?.prompt ?? ''} ${(hop?.skills ?? []).join(' ')}`;
  return RESEARCH_RE.test(text);
}

export function needsBrowser(hop: { id?: string; god?: string; prompt?: string; skills?: string[] }): boolean {
  const god = String(hop?.god ?? '').toLowerCase();
  if (god === 'dionysus' || god === 'hermes') return true;
  const text = `${hop?.id ?? ''} ${hop?.prompt ?? ''} ${(hop?.skills ?? []).join(' ')}`;
  return BROWSER_RE.test(text);
}

export function isDesignHop(hop: { id?: string; god?: string; prompt?: string; skills?: string[]; mcp?: string | null; mcps?: string[] | null }): boolean {
  if (String(hop?.god ?? '').toLowerCase() === 'athena') return true;
  if (DESIGN_HOP_RE.test(String(hop?.id ?? ''))) return true;
  if (DESIGN_HOP_RE.test(String(hop?.prompt ?? '').slice(0, 400))) return true;
  const skills = Array.isArray(hop?.skills) ? hop.skills.join(' ') : '';
  return /impeccable|frontend-design|design-md|color-expert|motion-|gsap-|threejs|shader/i.test(skills);
}

/**
 * The per-HOP manifest: baseline + the hop's own declared MCP(s) + the design
 * kit when the hop is design work + git only in a git lane. This is the real
 * per-task activation; the campaign union remains the fallback for old callers.
 */
export function buildHopMcpManifest(
  hop: { id?: string; god?: string; prompt?: string; skills?: string[]; mcp?: string | null; mcps?: string[] | null },
  laneRoot?: string,
): string[] {
  const out: string[] = [];
  const add = (name: string | null | undefined) => {
    const n = typeof name === 'string' ? name.trim() : '';
    if (!n || KNOWN_BROKEN_MCPS.has(n) || out.includes(n)) return;
    out.push(n);
  };
  for (const name of BASELINE_MCPS) add(name);
  add(hop?.mcp ?? null);
  for (const name of hop?.mcps ?? []) add(name);
  // v0.1.38 — the planner keeps structured research (issues/PRs) and, when
  // the task actually asks for external evidence, Brave. Execution tools
  // (Playwright/Nakkas) stay out of the planner unless the hop declares them.
  if (isPlannerHop(hop)) {
    for (const name of PLANNER_MCPS) add(name);
    if (needsResearch(hop)) for (const name of RESEARCH_MCPS) add(name);
  }
  if (isDesignHop(hop)) {
    for (const name of DESIGN_MCPS) add(name);
    // OriginKit is a remote MCP with a free-key gate; enabling it without the
    // key produces a 401 on every call. The app exports the key to the walker.
    if (process.env.ORIGINKIT_API_KEY) add('originkit');
  } else if (needsBrowser(hop)) {
    // QA/integration verification, not a design hop: the browser is the tool.
    add('playwright');
  }
  if (laneRoot && existsSync(path.join(laneRoot, '.git'))) add('git');
  // Hard cap: a hop never grows the 16-server fleet back. The baseline and
  // the explicit/role tools come first; extras beyond the cap are dropped.
  return out.slice(0, MAX_HOP_MCPS);
}

/** v0.1.38 — the named entry point for a role profile (tests/UI). */
export function buildRoleMcpManifest(
  hop: { id?: string; god?: string; prompt?: string; skills?: string[]; mcp?: string | null; mcps?: string[] | null },
  laneRoot?: string,
): string[] {
  return buildHopMcpManifest(hop, laneRoot);
}

/** The per-lane manifest (campaign-scoped). */
const manifests = new Map<string, string[]>();

export function setRunMcpManifest(laneRoot: string, manifest: string[]): void {
  manifests.set(path.resolve(laneRoot), [...new Set(manifest.map(String))]);
}

export function getRunMcpManifest(laneRoot: string): string[] | null {
  return manifests.get(path.resolve(laneRoot)) ?? null;
}

export function clearRunMcpManifest(laneRoot: string): void {
  manifests.delete(path.resolve(laneRoot));
}

/**
 * Build the manifest from a validated plan. The plan's `hop.mcp` is the
 * strongest signal; the baseline is always present; `git` is added only
 * when the lane is a git repository (the AIME lane is not — its 12 git
 * tools failed on every run).
 */
export function buildRunMcpManifest(
  plan: { hops?: Array<{ mcp?: string | null; mcps?: string[] | null }> },
  laneRoot?: string,
): string[] {
  const out: string[] = [];
  const add = (name: string | null | undefined) => {
    const n = typeof name === 'string' ? name.trim() : '';
    if (!n || KNOWN_BROKEN_MCPS.has(n) || out.includes(n)) return;
    out.push(n);
  };
  for (const name of BASELINE_MCPS) add(name);
  for (const hop of plan?.hops ?? []) {
    add(hop?.mcp ?? null);
    for (const name of hop?.mcps ?? []) add(name);
  }
  if (laneRoot && existsSync(path.join(laneRoot, '.git'))) add('git');
  return out;
}

type McpGroup = { entries: Record<string, any>; native: boolean };

/** Locate legacy flat servers and native V2 servers without touching defaults. */
function mcpGroups(config: any): McpGroup[] {
  const mcp = config?.mcp;
  if (!mcp || typeof mcp !== 'object' || Array.isArray(mcp)) return [];
  const groups: McpGroup[] = [];
  const legacy: Record<string, any> = Object.create(null);
  for (const [name, entry] of Object.entries<any>(mcp)) {
    if (name === 'servers' || name === 'timeout') continue;
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) legacy[name] = entry;
  }
  if (Object.keys(legacy).length) groups.push({ entries: legacy, native: false });
  if (mcp.servers && typeof mcp.servers === 'object' && !Array.isArray(mcp.servers)) {
    groups.push({ entries: mcp.servers, native: true });
  }
  return groups;
}

function ownerAllows(entry: any): boolean {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
  if ('enabled' in entry && typeof entry.enabled !== 'boolean') return false;
  if ('disabled' in entry && typeof entry.disabled !== 'boolean') return false;
  return entry.enabled !== false && entry.disabled !== true;
}

/**
 * Filter a lane using the owner's separate, unfiltered config as the policy.
 * A previously filtered lane is not itself proof of the owner's preferences.
 * When no separate policy is supplied, the input config is its own policy.
 */
export function applyRunManifestToConfig(
  config: any,
  manifest: string[],
  ownerConfig: any = config,
): { enabled: string[]; changed: number } {
  const want = new Set(manifest.map(String));
  const owners = mcpGroups(ownerConfig);
  let changed = 0;
  const enabled: string[] = [];
  for (const group of mcpGroups(config)) {
    for (const [name, entry] of Object.entries<any>(group.entries)) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const policies = owners
        .filter((owner) => Object.prototype.hasOwnProperty.call(owner.entries, name))
        .map((owner) => owner.entries[name]);
      const next = want.has(name) && !KNOWN_BROKEN_MCPS.has(name)
        && policies.length > 0 && policies.every(ownerAllows);
      if (next && !enabled.includes(name)) enabled.push(name);
      let entryChanged = false;
      if (group.native) {
        if (entry.disabled !== !next) { entry.disabled = !next; entryChanged = true; }
        if ('enabled' in entry && entry.enabled !== next) { entry.enabled = next; entryChanged = true; }
      } else {
        if (entry.enabled !== next) { entry.enabled = next; entryChanged = true; }
        if ('disabled' in entry && entry.disabled !== !next) { entry.disabled = !next; entryChanged = true; }
      }
      if (entryChanged) changed++;
    }
  }
  return { enabled, changed };
}

/** Apply the manifest to the lane's opencode.json. Write only on change. */
export function applyRunManifestFile(
  laneRoot: string,
  manifest: string[],
  options: { policyPath?: string } = {},
): { ok: boolean; enabled: string[]; changed: number; error?: string } {
  const file = path.join(laneRoot, 'opencode.json');
  try {
    if (!existsSync(file)) return { ok: false, enabled: [], changed: 0, error: 'lane opencode.json is absent' };
    if (!lstatSync(file).isFile()) return { ok: false, enabled: [], changed: 0, error: 'lane opencode.json must be a regular file' };
    const policyPath = options.policyPath ?? path.join(findOlympusRoot(), 'opencode.json');
    if (existsSync(policyPath) && realpathSync(policyPath) === realpathSync(file)) {
      return { ok: false, enabled: [], changed: 0, error: 'refusing to filter the owner configuration' };
    }
    const config = JSON.parse(readFileSync(file, 'utf-8'));
    let ownerConfig: any = null;
    try {
      const parsed = JSON.parse(readFileSync(policyPath, 'utf-8'));
      if (parsed?.mcp && typeof parsed.mcp === 'object' && !Array.isArray(parsed.mcp)) ownerConfig = parsed;
    } catch { /* fail closed below */ }
    const result = applyRunManifestToConfig(config, manifest, ownerConfig ?? {});
    if (result.changed > 0) {
      atomicWriteJson(file, config);
    }
    if (!ownerConfig) return { ok: false, ...result, error: 'owner MCP configuration is unavailable' };
    return { ok: true, ...result };
  } catch (e: any) {
    return { ok: false, enabled: [], changed: 0, error: e?.message || String(e) };
  }
}
