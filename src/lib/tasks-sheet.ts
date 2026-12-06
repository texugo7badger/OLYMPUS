/**
 * tasks-sheet.ts — W-D2+D3 (v0.0.6 MISSION-CONTROL-TRUE): the TASK SHEET
 * data layer, extracted from the /api/olympus/tasks route so a fixture lane
 * can test the join. The route is a thin shell.
 *
 * Joins the hop runtime's own artifacts into the per-god task lists the
 * Parthenon cards and the drill-down modal render:
 *   - <lane>/dispatch-plan.json        — the DAG (hops: id, god, prompt,
 *     artifacts, verify, budgetTokens)
 *   - <lane>/.olympus-hop-state.json   — completed[] + parked + inFlight[]
 *     (W-D2: the RUNNING ground truth — written at every launch/settle)
 *   - <lane>/.olympus-hop-telemetry.jsonl — per-hop: ts, tokens in/out,
 *     duration, retries, status + the child's OWN reasoning + id
 *   - the vault's 06_Activity_Feed/live.jsonl — the files each god touched
 *     inside the hop's time window (tool_call events carry meta.file).
 *
 * The ACTIVE lane: the most recently updated dispatch-plan.json under the
 * vault's 02_Projects (or lane=<absolute path> to pin one).
 *
 * W-D3: stats.projectedRemainingMs — the whole-project time projection. The
 * honest model is the CRITICAL PATH: hops of the same god serialize on the
 * pool lane (MAX_HOP_PER_POOL=1), so per-god expected time = the sum of
 * that god's remaining hops' expected durations (running hops count down
 * their elapsed), and the projection is the MAX across gods — never a flat
 * divide-by-3 that pretends same-pool hops parallelize.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import fs from 'fs';
import os from 'node:os';
import path from 'path';
import { getVaultRoot } from './vault-root';
import { getProviderInfo } from './olympus';
import { readWalkLock } from './hop-runtime/walk-lock';
import { balancePlan } from './hop-runtime/plan-balance';
import { hopSpeed } from './token-speed';
import { patrolLane } from './atlas-patrol';
import { buildCampaignHealth, type CampaignHealth } from './campaign-health';
import { buildEtaModel, type EtaConfidence } from './eta';
import { readLaneHealth } from './lane-health';
import { findRecoverableCampaign } from './campaign-recovery';

/** The walker's concurrency law (the projection's honesty bound). */
const MAX_HOP_CONCURRENCY = 4;
/** No median yet: the fallback expected duration (5 min — the house's own
 *  observed hop class, hop-runtime.test.mjs fixtures + the ORBITAL medians). */
const DEFAULT_EXPECTED_MS = 300_000;

export interface TaskFile {
  file: string;
  tool: string;
  ts: string;
}

export interface TaskRecord {
  id: string;
  god: string;
  promptExcerpt: string;
  artifacts: string[];
  verify: unknown;
  budgetTokens: number | null;
  /** v0.0.32 — the BUILD this task ran with (skills ≤3, MCPs ≤3, demigods ≤5). */
  skill?: string | null;
  mcp?: string | null;
  skills?: string[];
  mcps?: string[];
  demigods?: string[];
  status: string;
  parkedReason?: string | null;
  ts?: string;
  /** W-D2: when this hop STARTED (the inFlight ground truth — running hops
   *  have no settled telemetry row, so this is the timer's only source). */
  startedAt?: string;
  /** v0.0.64 — the last tool the running hop called (live feed). */
  lastTool?: string | null;
  /** true while the values come from the live feed, not the settle row. */
  live?: boolean;
  /** v0.0.64 — THE BUILD USED: the god's live model, the active strategy and
   *  the registry build the hop matches (god + skills/MCPs/demigods). */
  model?: string | null;
  strategy?: string | null;
  buildName?: string | null;
  buildMatch?: 'declared' | 'matched' | null;
  talent?: { temperature?: number; speed?: string; budgetTokens?: number; quality?: string } | null;
  /** v0.0.98 — the BUILD's own loadout, shown even when the hop declares none. */
  buildModel?: string | null;
  buildSkills?: string[];
  buildMcps?: string[];
  buildDemigods?: string[];
  /** v0.0.98 — lane health + the last park/recovery for this hop. */
  laneStatus?: string | null;
  laneRetryUntil?: string | null;
  attempts?: number;
  lastPark?: { reason: string; failureClass: string | null; error: string | null; ts: string } | null;
  recovery?: { kind: string; message: string; ts: string } | null;
  /** v0.0.98 — live tool counts and the settled output tail. */
  tools?: Array<{ tool: string; count: number }>;
  toolCount?: number;
  outputTail?: string | null;
  tokensIn?: number | null;
  tokensOut?: number | null;
  durationMs?: number;
  /** v0.0.87 — measured output tok/s (settled hops only). */
  tokensPerSec?: number | null;
  retriesAbsorbed?: number;
  reasoning?: string | null;
  sessionId?: string | null;
  files: TaskFile[];
  progress?: number;
  /** W-D5: the derived $ cost for this hop (tokens x the active strategy's
   *  per-1M rates — the honest $0 on free tiers). Null before any telemetry. */
  estimatedCostUsd?: number | null;
}

/** #184: one live demigod card (the Parthenon's per-demigod record). */
export interface DemigodLive {
  id: string;
  ts: string;
  /** running = dispatched, no outcome yet; done/error = finalize verdict. */
  status: 'running' | 'done' | 'error';
  task: string;
  skill: string | null;
  mcp: string | null;
  tokensOut: number;
  durationMs: number | null;
  dispatchId: string | null;
  /** v0.0.87 — measured output tok/s when the dispatch settled. */
  tokensPerSec?: number | null;
}

export interface TasksSheet {
  lane: string;
  project: string;
  updatedAt: string;
  /** v0.1.11 — this sheet came from a recovered live/parked campaign. */
  recovered?: boolean;
  tasks: TaskRecord[];
  gods: Record<string, { total: number; completed: number; running: number; lost?: number; tokensIn: number; tokensOut: number; demigods: DemigodLive[] }>;
  stats: {
    total: number;
    completed: number;
    parked: number;
    running: number;
    lost: number;
    pending: number;
    tokensIn: number;
    tokensOut: number;
    /** W-D3: the whole-project remaining wall-time projection (the critical
     *  path across gods; ms). 0 when nothing remains. v0.0.91: this is now
     *  the p50 of the honest band (parks + design loops included). */
    projectedRemainingMs: number;
    /** v0.0.91 — the honest band: p50/p90 + confidence + park rate. */
    eta50Ms: number;
    eta90Ms: number;
    etaNextVisibleMs: number;
    etaConfidence: EtaConfidence;
    etaParkRate: number;
    etaBasis: string;
    /** v0.1.0 — the PROJECT design review (root file), with provenance. */
    designScore: number | null;
    /** The file the score came from (root vs frontdoor), for the tooltip. */
    designSource: string | null;
    /** The project review's floor/target/date and the page fallback score. */
    designFloor: number | null;
    designTarget: number | null;
    designReviewedAt: string | null;
    designPageScore: number | null;
    /** v0.0.91 — cost/quality economics: measured tokens and list value. */
    estimatedCostUsd: number;
    tokensPerCompletedHop: number;
    costPerCompletedHop: number | null;
  };
  /** v0.0.87 — Atlas's deterministic patrol of the lane (parked + stuck). */
  atlasPatrol?: {
    summary: string;
    parked: number;
    stuck: number;
    verdict: string | null;
    hopId: string | null;
    nextLane: string | null;
  };
  /** v0.0.88 — the one-line answer to "is it going well?". */
  campaignHealth?: CampaignHealth;
}

function safeJson<T>(p: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf-8')) as T;
  } catch {
    return fallback;
  }
}

/** The most recently updated lane (or the explicit pin). */
function findActiveLane(projectsDir: string, pin?: string | null): { lane: string; updatedAt: string } | null {
  // v0.1.25 — an EXPLICIT lane must never fall back to the newest campaign.
  // The tab-smoke specimen: a project with no plan showed AIME's 8/9 health
  // because the pin had no dispatch-plan and the loop picked the newest lane.
  // A real existing directory is the lane; a missing plan is an empty sheet.
  if (pin && typeof pin === 'string' && pin.startsWith('/') && fs.existsSync(pin)) {
    const plan = path.join(pin, 'dispatch-plan.json');
    let updatedAt = '';
    try { updatedAt = fs.statSync(plan).mtime.toISOString(); } catch { /* no plan */ }
    return { lane: pin, updatedAt };
  }
  let best: { lane: string; updatedAt: string } | null = null;
  let entries: string[] = [];
  try { entries = fs.readdirSync(projectsDir); } catch { return null; }
  for (const name of entries) {
    const plan = path.join(projectsDir, name, 'dispatch-plan.json');
    try {
      const st = fs.statSync(plan);
      if (!best || st.mtimeMs > new Date(best.updatedAt).getTime()) {
        best = { lane: path.join(projectsDir, name), updatedAt: st.mtime.toISOString() };
      }
    } catch { /* no plan here */ }
  }
  return best;
}

/** Feed tool_call rows with a file, per god, inside [fromMs, toMs]. */
function filesInWindow(feedPath: string, god: string, fromMs: number, toMs: number): TaskFile[] {
  let raw = '';
  try {
    const size = fs.statSync(feedPath).size;
    if (size > 2 * 1024 * 1024) {
      const fh = fs.openSync(feedPath, 'r');
      const buf = Buffer.alloc(Math.min(size, 2 * 1024 * 1024));
      fs.readSync(fh, buf, 0, buf.length, Math.max(0, size - buf.length));
      fs.closeSync(fh);
      raw = buf.toString('utf-8');
      raw = raw.slice(raw.indexOf('\n') + 1);
    } else {
      raw = fs.readFileSync(feedPath, 'utf-8');
    }
  } catch { return []; }
  const out: TaskFile[] = [];
  const seen = new Set<string>();
  for (const line of raw.trim().split('\n').filter(Boolean).slice(-8000)) {
    let ev: any;
    try { ev = JSON.parse(line); } catch { continue; }
    if (ev?.action !== 'tool_call') continue;
    if (String(ev?.god || '').toLowerCase() !== god) continue;
    const meta = ev?.meta && typeof ev.meta === 'object' ? ev.meta : {};
    const file = meta.file;
    if (typeof file !== 'string' || !file) continue;
    let t = 0;
    try { t = new Date(ev.ts).getTime(); } catch { continue; }
    if (!Number.isFinite(t) || t < fromMs || t > toMs) continue;
    const key = `${meta.tool || ''}:${file}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ file, tool: String(meta.tool || 'tool'), ts: String(ev.ts) });
  }
  return out;
}

/**
 * v0.0.64 — LIVE HOP STATS. The feed is written while the hop runs (the
 * tool.execute.after hook), so the task sheet can show REAL tokens/files
 * before the settle row exists. Tokens here are a LOWER BOUND (tool-call
 * level, the provider's step totals land at settle) — labelled as such in
 * the modal, never presented as the final bill.
 */
function liveStatsInWindow(
  feedPath: string,
  god: string,
  fromMs: number,
  toMs: number,
): { tokensIn: number; tokensOut: number; files: TaskFile[]; lastTool: string | null; tools: Record<string, number>; toolCount: number } {
  let raw = '';
  try {
    const size = fs.statSync(feedPath).size;
    const take = Math.min(size, 2 * 1024 * 1024);
    const fh = fs.openSync(feedPath, 'r');
    const buf = Buffer.alloc(take);
    fs.readSync(fh, buf, 0, take, Math.max(0, size - take));
    fs.closeSync(fh);
    raw = buf.toString('utf-8');
    if (size > take) raw = raw.slice(raw.indexOf('\n') + 1);
  } catch { return { tokensIn: 0, tokensOut: 0, files: [], lastTool: null, tools: {}, toolCount: 0 }; }
  const key = String(god || '').toLowerCase();
  let tokensIn = 0, tokensOut = 0, lastTool: string | null = null;
  const files: TaskFile[] = [];
  const seen = new Set<string>();
  const tools: Record<string, number> = {};
  let toolCount = 0;
  for (const line of raw.trim().split('\n').filter(Boolean).slice(-12000)) {
    let ev: any;
    try { ev = JSON.parse(line); } catch { continue; }
    if (ev?.action !== 'tool_call') continue;
    const meta = ev?.meta && typeof ev.meta === 'object' ? ev.meta : {};
    const agent = String(meta.agent || ev?.god || '').toLowerCase();
    if (agent !== key) continue;
    let t = 0;
    try { t = new Date(ev.ts).getTime(); } catch { continue; }
    if (!Number.isFinite(t) || t < fromMs || t > toMs) continue;
    const tk = meta.tokens;
    if (tk && typeof tk === 'object') {
      if (typeof tk.input === 'number' && Number.isFinite(tk.input)) tokensIn += tk.input;
      if (typeof tk.output === 'number' && Number.isFinite(tk.output)) tokensOut += tk.output;
    }
    lastTool = String(meta.tool || 'tool');
    toolCount += 1;
    tools[lastTool] = (tools[lastTool] ?? 0) + 1;
    const file = meta.file;
    if (typeof file === 'string' && file) {
      const fkey = `${meta.tool || ''}:${file}`;
      if (!seen.has(fkey)) {
        seen.add(fkey);
        files.push({ file, tool: String(meta.tool || 'tool'), ts: String(ev.ts) });
      }
    }
  }
  return { tokensIn, tokensOut, files, lastTool, tools, toolCount };
}

/**
 * Live demigod dispatches per god — the PARALLELISM-OF-PARALLELISM surface.
 * #184: each record joins the dispatch (task/skill/MCP) with its outcome
 * (status/tokens/duration) by dispatch_id, so parallel demigods under one
 * god render as distinct live cards instead of bare chips.
 */
function demigodsByGod(feedPath: string, now: number): Record<string, DemigodLive[]> {
  const demigods: Record<string, DemigodLive[]> = {};
  try {
    const raw = fs.readFileSync(feedPath, 'utf-8');
    const cutoff = now - 30 * 60 * 1000;
    const lines = raw.trim().split('\n').filter(Boolean).slice(-4000);
    const outcomes = new Map<string, any>();
    for (const line of lines) {
      try {
        const ev = JSON.parse(line);
        if (ev?.action === 'dispatch_outcome' && ev?.dispatch_id) outcomes.set(String(ev.dispatch_id), ev);
      } catch { /* skip */ }
    }
    const seen = new Set<string>();
    for (const line of lines) {
      let ev: any;
      try { ev = JSON.parse(line); } catch { continue; }
      const act = String(ev?.action || '');
      if (act !== 'dispatch' && act !== 'symphony-dispatch') continue;
      const god = String(ev?.god || '').toLowerCase();
      const dg = ev?.demigod ?? ev?.meta?.demigod;
      if (!dg || typeof dg !== 'string') continue;
      let t = 0;
      try { t = new Date(ev.ts).getTime(); } catch { continue; }
      if (!Number.isFinite(t) || t < cutoff) continue;
      const dispatchId = ev?.dispatch_id ?? ev?.signature_id ?? null;
      const key = `${god}:${dispatchId ?? dg}:${ev.ts}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const outcome = dispatchId ? outcomes.get(String(dispatchId)) : null;
      const verdict = String(outcome?.outcome || '');
      const list = (demigods[god] ||= []);
      list.push({
        id: dg,
        ts: String(ev.ts),
        status: verdict === 'success' ? 'done' : verdict === 'failure' || verdict === 'failed' ? 'error' : 'running',
        task: String(ev?.task_signature || ev?.msg || '').slice(0, 160),
        skill: ev?.skill_equipped ?? ev?.meta?.skill ?? null,
        mcp: ev?.mcp_enabled ?? ev?.meta?.mcp ?? null,
        tokensOut: Number(outcome?.tokens_used?.output) || 0,
        durationMs: typeof outcome?.duration_ms === 'number' ? outcome.duration_ms : null,
        dispatchId: dispatchId ? String(dispatchId) : null,
        tokensPerSec: (() => {
          const out = Number(outcome?.tokens_used?.output) || 0;
          const ms = Number(outcome?.duration_ms) || 0;
          return out > 0 && ms > 0 ? out / (ms / 1000) : null;
        })(),
      });
    }
    for (const list of Object.values(demigods)) list.sort((a, b) => a.ts < b.ts ? 1 : -1);
  } catch { /* decorative */ }
  return demigods;
}

/**
 * Build the task sheet. opts: the lane pin (or the newest plan under
 * projectsDir), the feed path, and `now` (the test seam — production passes
 * nothing and gets Date.now()).
 */
/**
 * v0.0.64 — THE BUILD SNAPSHOT.
 *
 * The hop plan carries god/demigods/skills/MCPs but NOT the model, the
 * strategy or the Talent Studio build. This resolves them from the live
 * files: the god's model in opencode.json, the active strategy id, and the
 * registry build with the best god+skills/MCPs overlap (seed + user).
 * "matched" is honest: the hop did not declare a build, it fits one.
 */
function buildSnapshot(god: string, hop: any): {
  model: string | null; strategy: string | null;
  buildName: string | null; buildMatch: 'declared' | 'matched' | null;
  talent: { temperature?: number; speed?: string; budgetTokens?: number; quality?: string } | null;
  buildModel: string | null; buildSkills: string[]; buildMcps: string[]; buildDemigods: string[];
} {
  const root = process.env.OLYMPUS_ROOT || process.cwd();
  const home = process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
  let model: string | null = null;
  let strategy: string | null = null;
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(root, 'opencode.json'), 'utf-8'));
    const m = cfg?.agent?.[god]?.model;
    if (typeof m === 'string' && m) model = m;
  } catch { /* no config */ }
  try {
    const st = JSON.parse(fs.readFileSync(path.join(home, 'active-strategy.json'), 'utf-8'));
    if (typeof st?.strategy === 'string') strategy = st.strategy;
  } catch { /* no strategy file */ }

  let builds: any[] = [];
  try {
    builds = builds.concat(JSON.parse(fs.readFileSync(path.join(home, 'design-builds.json'), 'utf-8'))?.builds ?? []);
  } catch { /* no user builds */ }
  try {
    // The seed registry is pure data; import lazily to keep this module light.
    const { SEED_DESIGN_BUILDS } = require('./design-builds') as typeof import('./design-builds');
    builds = builds.concat(SEED_DESIGN_BUILDS);
  } catch { /* no seeds */ }

  const skills = new Set([...(Array.isArray(hop?.skills) ? hop.skills : []), ...(hop?.skill ? [hop.skill] : [])].map((x: any) => String(x).toLowerCase()));
  const mcps = new Set([...(Array.isArray(hop?.mcps) ? hop.mcps : []), ...(hop?.mcp ? [hop.mcp] : [])].map((x: any) => String(x).toLowerCase()));
  const declared = typeof hop?.buildId === 'string' ? hop.buildId : (typeof hop?.build === 'string' ? hop.build : null);
  let best: any = null;
  let bestScore = 0;
  for (const b of builds) {
    if (!b || String(b.god || '').toLowerCase() !== god) continue;
    let score = 1;
    for (const sk of b.skills ?? []) if (skills.has(String(sk).toLowerCase())) score += 2;
    for (const mc of b.mcps ?? []) if (mcps.has(String(mc).toLowerCase())) score += 2;
    if (declared && (b.id === declared || b.name === declared)) score += 10;
    if (score > bestScore) { bestScore = score; best = b; }
  }
  if (!best) return { model, strategy, buildName: null, buildMatch: null, talent: null, buildModel: null, buildSkills: [], buildMcps: [], buildDemigods: [] };
  const matched = declared && (best.id === declared || best.name === declared);
  return {
    model,
    strategy,
    buildName: String(best.name || best.id || ''),
    buildMatch: matched ? 'declared' : (bestScore > 1 ? 'matched' : null),
    talent: best.params ?? null,
    buildModel: typeof best.model === 'string' ? best.model : null,
    buildSkills: Array.isArray(best.skills) ? best.skills.map(String) : [],
    buildMcps: Array.isArray(best.mcps) ? best.mcps.map(String) : [],
    buildDemigods: Array.isArray(best.demigods) ? best.demigods.map(String) : [],
  };
}

export function buildTasksSheet(opts: {
  lane?: string | null;
  projectsDir?: string;
  feedPath?: string;
  now?: number;
}): TasksSheet {
  const vaultRoot = getVaultRoot();
  const projectsDir = opts.projectsDir ?? path.join(vaultRoot, '02_Projects');
  const feedPath = opts.feedPath ?? path.join(vaultRoot, '06_Activity_Feed', 'live.jsonl');
  const now = opts.now ?? Date.now();

  // v0.1.7 — a clean boot with no active project must not inherit the most
  // recently updated campaign from the vault. The Parthenon starts empty.
  const activeSlug = (() => {
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus'), 'active-project.json'), 'utf-8'));
      return typeof raw?.slug === 'string' && raw.slug ? raw.slug : null;
    } catch { return null; }
  })();
  const active = findActiveLane(projectsDir, opts.lane);
  const empty: TasksSheet = {
    lane: '', project: '', updatedAt: '',
    tasks: [], gods: {},
    stats: {
      total: 0, completed: 0, parked: 0, running: 0, lost: 0, pending: 0,
      tokensIn: 0, tokensOut: 0, projectedRemainingMs: 0,
      eta50Ms: 0, eta90Ms: 0, etaNextVisibleMs: 0,
      etaConfidence: 'low', etaParkRate: 0, etaBasis: 'no campaign', designScore: null, designSource: null,
      designFloor: null, designTarget: null, designReviewedAt: null, designPageScore: null,
      estimatedCostUsd: 0, tokensPerCompletedHop: 0, costPerCompletedHop: null,
    },
    atlasPatrol: undefined,
  };
  if (!opts.lane && !activeSlug) {
    const recovered = findRecoverableCampaign();
    if (!recovered) return empty;
    // A live/parked campaign remains visible after a restart.
    const recoveredPlan = path.join(recovered.lane, 'dispatch-plan.json');
    if (!fs.existsSync(recoveredPlan)) return empty;
    const recoveredSheet = buildTasksSheet({ ...opts, lane: recovered.lane });
    return { ...recoveredSheet, recovered: true };
  }
  if (!active) return empty;
  const lane = active.lane;

  const rawPlan = safeJson<any>(path.join(lane, 'dispatch-plan.json'), { hops: [] });
  // v0.0.86 — the walker REBALANCES the plan in memory (Athena over 40% moves
  // a hop to another god), but the plan on disk keeps the declared god. The
  // Parthenon attributed f2-flip-fix to Athena while the walker ran it as
  // Persephone. The sheet applies the same deterministic balance so the card
  // names the EXECUTING god, matching the inFlight state.
  const plan = Array.isArray(rawPlan?.hops) ? balancePlan(rawPlan as any).plan : rawPlan;
  const state = safeJson<any>(path.join(lane, '.olympus-hop-state.json'), { completed: [], parked: null, inFlight: [] });
  const completed: string[] = Array.isArray(state.completed) ? state.completed : [];
  const inFlight: Array<{ hopId: string; startedAt: string }> = Array.isArray(state.inFlight) ? state.inFlight : [];
  const parks: Record<string, any> = state.parks && typeof state.parks === 'object' ? state.parks : {};
  // v0.0.30 — running != lost. The 30-minute heuristic below marked a dead
  // walker's hop as "running" for half an hour. The lock is the liveness
  // evidence; when it is dead, the inFlight records are LOST, not running.
  const lock = readWalkLock(lane);

  // Telemetry: the LAST row per hop wins for task rendering, but the ETA
  // model needs EVERY row (parks + retries are the signal, not noise).
  const telemetry = new Map<string, any>();
  const telemetryRows: any[] = [];
  try {
    const raw = fs.readFileSync(path.join(lane, '.olympus-hop-telemetry.jsonl'), 'utf-8');
    for (const line of raw.trim().split('\n').filter(Boolean)) {
      try {
        const row = JSON.parse(line);
        telemetryRows.push(row);
        if (row?.hop) telemetry.set(String(row.hop), row);
      } catch { /* skip */ }
    }
  } catch { /* no telemetry yet */ }

  // The per-god median hop duration (the honest ETA source: the lane's own
  // completed hops) + the global fallback.
  const durationsByGod = new Map<string, number[]>();
  for (const r of telemetry.values()) {
    if (r?.status !== 'completed' || !r?.god || typeof r.durationMs !== 'number') continue;
    const list = durationsByGod.get(String(r.god).toLowerCase()) || [];
    list.push(r.durationMs);
    durationsByGod.set(String(r.god).toLowerCase(), list);
  }
  const median = (arr: number[]): number => {
    if (!arr.length) return 0;
    const s = [...arr].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  };
  const globalMedian = median([...durationsByGod.values()].flat());
  const expectedFor = (god: string): number =>
    median(durationsByGod.get(god) || []) || globalMedian || DEFAULT_EXPECTED_MS;

  const inFlightByHop = new Map(inFlight.map((f) => [String(f?.hopId), f]));

  // W-D5: the derived $ per hop — the active strategy's per-1M rates over
  // this hop's tokens (the honest $0 on free tiers; the GO plan's real
  // rates when it rides). Strategy-aware via getProviderInfo.
  let costRates: { input: number; output: number } | null = null;
  try {
    costRates = getProviderInfo().cost_per_1m_tokens;
  } catch { costRates = null; }
  const deriveCost = (tokensIn: number | null | undefined, tokensOut: number | null | undefined): number | null => {
    if (tokensIn == null && tokensOut == null) return null;
    if (!costRates) return null;
    const usd = ((tokensIn ?? 0) / 1e6) * costRates.input + ((tokensOut ?? 0) / 1e6) * costRates.output;
    return Math.round(usd * 10000) / 10000;
  };

  const tasks: TaskRecord[] = (Array.isArray(plan.hops) ? plan.hops : []).map((h: any) => {
    const tel = telemetry.get(String(h?.id)) || null;
    const isCompleted = completed.includes(String(h?.id));
    const parkRec = parks[String(h?.id)] ?? (state.parked?.hopId === h?.id ? state.parked : null);
    const isParked = !!parkRec;
    // W-D2: the RUNNING ground truth — the walker's inFlight record. This
    // kills the fresh-first-hop lie (no telemetry row yet, the old 30-min
    // window never fired) and lights the timer + progress bar.
    const startRec = inFlightByHop.get(String(h?.id)) ?? null;
    let status = 'pending';
    if (isCompleted) status = 'completed';
    // v0.0.86 — the live inFlight record wins over a stale park: a retried
    // hop is running, not blocked. A dead walker still reports lost.
    else if (startRec && lock.alive) status = 'running';
    else if (isParked) status = 'parked';
    else if (startRec) status = 'lost';
    const startedAt = (status === 'running' || status === 'lost') && startRec ? String(startRec.startedAt) : undefined;
    const prompt = typeof h?.prompt === 'string' ? h.prompt : '';
    // v0.0.64 — RUNNING HOPS HAVE REAL DATA: the feed is live while the hop
    // runs, so tokens/files/lastTool come from the window startedAt→now.
    const live = status === 'running' && startedAt
      ? liveStatsInWindow(feedPath, String(h?.god || '').toLowerCase(), new Date(startedAt).getTime(), now + 60_000)
      : null;
    const snap = buildSnapshot(String(h?.god ?? 'apollo').toLowerCase(), h);
    const laneEntry = snap.model ? readLaneHealth().lanes[snap.model] : null;
    const park = state?.parks?.[String(h?.id ?? '')] ?? null;
    const recoveryRows = (() => {
      try {
        return fs.readFileSync(path.join(lane, '.olympus-recovery.jsonl'), 'utf-8').trim().split('\n').slice(-300)
          .map((l) => { try { return JSON.parse(l); } catch { return null; } })
          .filter((r) => r && r.hopId === String(h?.id ?? '') && r.action === 'retry');
      } catch { return []; }
    })();
    const lastRecovery = recoveryRows.length ? recoveryRows[recoveryRows.length - 1] : null;
    const tail = typeof tel?.outputTail === 'string' ? tel.outputTail : null;
    const tailTools = (() => {
      if (!tail) return [] as Array<{ tool: string; count: number }>;
      const counts: Record<string, number> = {};
      for (const m of tail.matchAll(/"tool"\s*:\s*"([^"]+)"/g)) counts[m[1]] = (counts[m[1]] ?? 0) + 1;
      return Object.entries(counts).map(([tool, count]) => ({ tool, count })).sort((a, b) => b.count - a.count).slice(0, 12);
    })();
    const files: TaskFile[] = tel
      ? filesInWindow(
          feedPath,
          String(h?.god || '').toLowerCase(),
          new Date(tel.ts).getTime() - (tel.durationMs || 0),
          new Date(tel.ts).getTime() + 60_000,
        )
      : (live?.files ?? []);
    const t: TaskRecord = {
      id: String(h?.id ?? ''),
      god: String(h?.god ?? 'apollo').toLowerCase(),
      promptExcerpt: prompt.slice(0, 240),
      artifacts: Array.isArray(h?.artifacts) ? h.artifacts.map(String) : [],
      verify: h?.verify ?? null,
      budgetTokens: typeof h?.budgetTokens === 'number' ? h.budgetTokens : null,
      skill: typeof h?.skill === 'string' ? h.skill : (Array.isArray(h?.skills) ? String(h.skills[0]) : null),
      mcp: typeof h?.mcp === 'string' ? h.mcp : (Array.isArray(h?.mcps) ? String(h.mcps[0]) : null),
      skills: Array.isArray(h?.skills) ? h.skills.map(String).slice(0, 3) : (typeof h?.skill === 'string' ? [h.skill] : []),
      mcps: Array.isArray(h?.mcps) ? h.mcps.map(String).slice(0, 3) : (typeof h?.mcp === 'string' ? [h.mcp] : []),
      demigods: Array.isArray(h?.demigods) ? h.demigods.map(String).slice(0, 5) : (typeof h?.demigod === 'string' ? [h.demigod] : []),
      status,
      parkedReason: isParked ? (parkRec?.reason ?? null) : null,
      ts: tel?.ts,
      startedAt,
      tokensIn: tel?.tokensIn ?? (live ? live.tokensIn : null),
      tokensOut: tel?.tokensOut ?? (live ? live.tokensOut : null),
      durationMs: tel?.durationMs ?? (status === 'running' && startedAt ? Math.max(0, now - new Date(startedAt).getTime()) : undefined),
      lastTool: live?.lastTool ?? null,
      live: Boolean(live),
      ...snap,
      laneStatus: laneEntry?.status ?? null,
      laneRetryUntil: laneEntry?.retryUntil ? new Date(laneEntry.retryUntil).toISOString() : null,
      attempts: recoveryRows.length,
      lastPark: park ? { reason: String(park.reason ?? ''), failureClass: park.failureClass ?? park.errorClass ?? null, error: park.error ?? null, ts: String(park.ts ?? '') } : null,
      recovery: lastRecovery ? { kind: String(lastRecovery.kind ?? ''), message: String(lastRecovery.message ?? ''), ts: String(lastRecovery.ts ?? '') } : null,
      tools: live
        ? Object.entries(live.tools).map(([tool, count]) => ({ tool, count })).sort((a, b) => b.count - a.count).slice(0, 12)
        : (Array.isArray((tel as any)?.tools) && (tel as any).tools.length ? (tel as any).tools : tailTools),
      toolCount: live
        ? live.toolCount
        : (Array.isArray((tel as any)?.tools) && (tel as any).tools.length
          ? (tel as any).tools.reduce((n: number, t: any) => n + Number(t?.count ?? 0), 0)
          : tailTools.reduce((n, t) => n + t.count, 0)),
      outputTail: tail,
      retriesAbsorbed: tel?.retriesAbsorbed ?? 0,
      reasoning: tel?.reasoning ?? null,
      sessionId: tel?.sessionId ?? null,
      files,
      estimatedCostUsd: deriveCost(tel?.tokensIn, tel?.tokensOut),
      tokensPerSec: tel && status === 'completed'
        ? hopSpeed(String(h?.id ?? ''), String(h?.god ?? ''), status, tel.tokensOut, tel.durationMs)?.outTokPerSec ?? null
        : null,
    };
    if (isCompleted) t.progress = 100;
    else if (status === 'running') {
      // Running: elapsed vs the god's median — honest, telemetry-derived,
      // capped (a slow hop never fakes 100%).
      const startMs = startedAt ? new Date(startedAt).getTime() : now;
      const expected = expectedFor(t.god);
      const elapsed = Math.max(0, now - startMs);
      t.progress = Math.min(95, Math.max(3, Math.round((elapsed / Math.max(expected, 60_000)) * 100)));
    }
    return t;
  });

  // v0.0.30 — the 30-minute heuristic is GONE. A telemetry row's timestamp
  // is not process evidence. Running comes from inFlight + a live walk lock;
  // a dead lock marks the hop lost (above), never a fake "running".

  const demigods = demigodsByGod(feedPath, now);

  const gods: TasksSheet['gods'] = {};
  for (const t of tasks) {
    const g = (gods[t.god] ||= { total: 0, completed: 0, running: 0, tokensIn: 0, tokensOut: 0, demigods: [] });
    g.total++;
    if (t.status === 'completed') g.completed++;
    if (t.status === 'running') g.running++;
    if (t.status === 'lost') g.lost = (g.lost || 0) + 1;
    g.tokensIn += t.tokensIn ?? 0;
    g.tokensOut += t.tokensOut ?? 0;
    g.demigods = demigods[t.god] || [];
  }

  // v0.0.91 — the honest ETA band. The v0.0.30 critical-path shape is
  // preserved (same-pool hops serialize; max across gods), but parks and
  // design loops are now part of the model instead of a silent omission.
  const eta = buildEtaModel({
    hops: tasks.map((t) => ({
      id: t.id,
      god: t.god,
      status: t.status,
      startedAt: t.startedAt,
      designGate: /design[-_]?(review|gate)/i.test(t.id) || /design-score:/.test(JSON.stringify(t.verify ?? '')),
    })),
    telemetry: telemetryRows,
    now,
  });
  const projectedRemainingMs = eta.eta50Ms;

  // v0.1.0 — ONE PROJECT SCORE, WITH PROVENANCE. The root design-review.json
  // is the project/generation contract; evidence/frontdoor/design-review.json
  // is a PAGE review. The old "latest measuredAt wins" compared a dated page
  // file (7.8) with an undated project file (8.88) and showed 7.8 — two
  // numbers, no source. Root wins; the page score is only a fallback.
  const rootReview = safeJson<any>(path.join(lane, 'design-review.json'), null);
  const frontdoorReview = safeJson<any>(path.join(lane, 'evidence/frontdoor/design-review.json'), null);
  const designReview = rootReview ?? frontdoorReview;
  const designSource = rootReview
    ? 'design-review.json'
    : frontdoorReview
      ? 'evidence/frontdoor/design-review.json'
      : null;
  const designScore = typeof designReview?.overall === 'number' ? designReview.overall : null;
  const designTarget = typeof designReview?.target === 'number' ? designReview.target : null;
  const designFloor = typeof designReview?.floor === 'number' ? designReview.floor : null;
  const designReviewedAt = typeof designReview?.reviewedAt === 'string'
    ? designReview.reviewedAt
    : typeof designReview?.measuredAt === 'string' ? designReview.measuredAt : null;
  const frontdoorScore = typeof frontdoorReview?.overall === 'number' ? frontdoorReview.overall : null;

  const completedCount = tasks.filter(t => t.status === 'completed').length;
  const tokensInTotal = tasks.reduce((n, t) => n + (t.tokensIn ?? 0), 0);
  const tokensOutTotal = tasks.reduce((n, t) => n + (t.tokensOut ?? 0), 0);
  const estimatedCostUsd = Math.round(tasks.reduce((n, t) => n + (t.estimatedCostUsd ?? 0), 0) * 10000) / 10000;
  const tokensPerCompletedHop = completedCount > 0
    ? Math.round((tokensInTotal + tokensOutTotal) / completedCount)
    : 0;
  const costPerCompletedHop = completedCount > 0 && estimatedCostUsd > 0
    ? Math.round((estimatedCostUsd / completedCount) * 10000) / 10000
    : null;

  const stats: TasksSheet['stats'] = {
    total: tasks.length,
    completed: completedCount,
    parked: tasks.filter(t => t.status === 'parked').length,
    running: tasks.filter(t => t.status === 'running').length,
    lost: tasks.filter(t => t.status === 'lost').length,
    pending: tasks.filter(t => t.status === 'pending').length,
    tokensIn: tokensInTotal,
    tokensOut: tokensOutTotal,
    projectedRemainingMs,
    eta50Ms: eta.eta50Ms,
    eta90Ms: eta.eta90Ms,
    etaNextVisibleMs: eta.nextVisibleMs,
    etaConfidence: eta.confidence,
    etaParkRate: eta.parkRate,
    etaBasis: eta.basis,
    designScore,
    designSource,
    designFloor,
    designTarget,
    designReviewedAt,
    designPageScore: frontdoorScore,
    estimatedCostUsd,
    tokensPerCompletedHop,
    costPerCompletedHop,
  };
  void MAX_HOP_CONCURRENCY; // documented bound — the model itself is per-god serial

  // v0.0.87 — Atlas's deterministic opinion travels with the same sheet the
  // Parthenon already polls (no extra fetch, no hidden model turn).
  const patrol = (() => { try { return patrolLane(lane); } catch { return null; } })();
  const first = patrol ? (patrol.parked[0] ?? patrol.stuck[0] ?? null) : null;
  return {
    lane,
    project: path.basename(lane),
    updatedAt: active.updatedAt,
    tasks,
    gods,
    stats,
    ...(patrol ? {
      atlasPatrol: {
        summary: patrol.summary,
        parked: patrol.parked.length,
        stuck: patrol.stuck.length,
        verdict: first?.verdict ?? null,
        hopId: first?.hopId ?? null,
        nextLane: first?.nextLane ?? null,
      },
    } : {}),
    campaignHealth: (() => {
      try {
        return buildCampaignHealth(lane, {
          etaMs: stats.projectedRemainingMs,
          eta50Ms: stats.eta50Ms,
          eta90Ms: stats.eta90Ms,
          etaConfidence: stats.etaConfidence,
          parkRate: stats.etaParkRate,
        });
      } catch { return undefined; }
    })(),
  };
}
