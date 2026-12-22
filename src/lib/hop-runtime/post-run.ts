/**
 * post-run.ts — #117/#120 (PLANO-MASTER-1 B3/B6): the PRODUCT FLOW walks the
 * plan — gated by the user's approval.
 *
 * B3: after a successful turn, the flow looks for a plan in the project's
 * lane and WALKS it inside the stream — small hops, deterministic verify,
 * park-on-exhaustion with the resume contract PRINTED, and a completion
 * line that tells the truth (walked/parked — never "completed" over unwalked
 * hops).
 *
 * B6 (#120): a FRESH plan opens the HITL approval gate BEFORE the walk —
 * the SAME gate the Pantheon toast polls (5s) and the terminal question
 * render; approve/abort resolve it from EITHER surface (no state
 * bifurcation; 's'/'n' in the terminal resolve the same record via
 * resolvePlanWalkAnswer). A RESUMED walk skips the gate: its approval
 * already happened for this campaign. The hop narration now carries the
 * POOL (the god's live model lane) beside WHO and WHERE, and the product
 * flow (publishActivity opt-in) publishes every hop event to the durable
 * activity feed — the Pantheon's cross-session surface (#85's foundation).
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { isHibernating, readHibernationPlan } from '@/lib/hibernation';
import { existsSync, readFileSync, writeFileSync, unlinkSync, mkdirSync, statSync } from 'node:fs';
import { collectCampaignFiles, collectRepoHygiene, renderFilesMarkdown, summarizeCampaignFiles } from './walk-report';
import { forecastWalk, actualWalkCost } from './cost-forecast';
import { resolveStrategyGods } from '@/lib/model-strategies';
import { readGoPlan } from '@/lib/go-usage';
import { readStrategyState } from '@/lib/strategy-state';

/**
 * W-S PLAN-SANITIZE (the 23:32 specimen — 'Bad control character in
 * string literal'): model-written plans carry raw control characters
 * (literal line breaks) inside JSON string values; JSON.parse refuses
 * them and the walk died 4x in a row on a mechanically-repairable file.
 * The repair: a string-aware pass — inside a string literal, every raw
 * control character (including newlines) becomes its \\uXXXX escape;
 * outside strings, whitespace stays untouched (legal JSON).
 */
export function sanitizePlanJson(raw: string): string {
  let out = '';
  let inString = false;
  let escaped = false;
  for (const ch of raw) {
    if (escaped) {
      out += ch;
      escaped = false;
      continue;
    }
    if (inString && ch === '\\') {
      out += ch;
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      out += ch;
      continue;
    }
    if (inString && ch.charCodeAt(0) < 0x20) {
      out += '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0');
      continue;
    }
    out += ch;
  }
  return out;
}

/** The hop state read, failure-safe (a corrupt state file never blocks a
 *  walk — it degrades to fresh). */
function readHopStateSafe(laneRoot: string): { completed?: string[]; parked?: { hopId: string } | null; updatedAt?: string } | null {
  try {
    return JSON.parse(readFileSync(hopStatePath(laneRoot), 'utf-8'));
  } catch {
    return null;
  }
}

/**
 * W-U PLAN-NORMALIZE: the free planner writes near-canonical plans with
 * translated enum values and invented verify checks — 'determinístico'
 * instead of 'deterministic' (the 01:55 specimen: the schema refused 4/4
 * hops on an ACCENT) and 'design-score:7' (an unsupported check class).
 * The normalize pass folds the enums accent-insensitively and demotes
 * unsupported checks to file-exists:<first-artifact> (loudly — every
 * demotion is returned for the caller to narrate; the artifact-existence
 * verification stays real).
 */
export function normalizePlanForWalk(plan: any): { plan: any; notes: string[] } {
  const notes: string[] = [];
  const norm = (v: unknown): string | undefined => {
    const s = String(v ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (s.includes('determin')) return 'deterministic';
    if (s === 'llm') return 'llm';
    return undefined;
  };
  const SUPPORTED = /^(file-exists:|file-contains:|file-omits:|build$|lint$|design-score:)/;
  if (Array.isArray(plan?.hops)) {
    for (const hop of plan.hops) {
      if (hop?.verify?.review !== undefined) {
        const folded = norm(hop.verify.review);
        if (folded && hop.verify.review !== folded) {
          notes.push(`hop '${hop.id}': review '${hop.verify.review}' folded to '${folded}'`);
          hop.verify.review = folded;
        }
      }
      if (Array.isArray(hop?.verify?.checks)) {
        const fixed: string[] = [];
        for (const check of hop.verify.checks) {
          const c = String(check ?? '');
          if (SUPPORTED.test(c)) { fixed.push(c); continue; }
          const artifact = Array.isArray(hop?.artifacts) && hop.artifacts[0] ? String(hop.artifacts[0]) : `${hop.id}.html`;
          const demoted = `file-exists:${artifact}`;
          notes.push(`hop '${hop.id}': check '${c}' is not a supported class — demoted to '${demoted}'`);
          fixed.push(demoted);
        }
        hop.verify.checks = fixed;
      }
    }
  }
  return { plan, notes };
}

/**
 * W-U PLAN-HARVEST: extract a dispatch plan from the planner's turn text.
 * The free planner NARRATES complete, valid plans in chat (fenced or bare)
 * and then fails to call the write tool — four turns in a row on the 01:56
 * specimen, each claiming "REESCREVENDO EM DISCO" with the file's mtime
 * frozen. The harvest finds the outermost JSON object carrying "hops",
 * sanitizes it (the control-character repair), normalizes it (the enum
 * folding), and returns the STRICT text — the caller writes it to disk so
 * the mtime tells the truth again. Returns null when the text carries no
 * plan-shaped JSON.
 */
export function harvestPlanFromTurnText(turnText: string): { strict: string; notes: string[] } | null {
  if (!turnText || turnText.length < 20) return null;
  // The candidate windows: fenced ```json blocks first, then any brace
  // substring carrying "hops". The outermost-object scan is bounded (the
  // plans are <32KB; the turn text <2MB).
  const candidates: string[] = [];
  for (const m of turnText.matchAll(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/g)) candidates.push(m[1]);
  for (let i = turnText.indexOf('{"version"'); i >= 0; i = turnText.indexOf('{"version"', i + 1)) {
    let depth = 0;
    for (let j = i; j < Math.min(turnText.length, i + 200_000); j++) {
      if (turnText[j] === '{') depth++;
      else if (turnText[j] === '}') { depth--; if (depth === 0) { candidates.push(turnText.slice(i, j + 1)); break; } }
    }
  }
  for (const cand of candidates) {
    try {
      const parsed = JSON.parse(sanitizePlanJson(cand));
      if (!Array.isArray(parsed?.hops) || parsed.hops.length === 0) continue;
      const { plan, notes } = normalizePlanForWalk(parsed);
      return { strict: JSON.stringify(plan, null, 2), notes };
    } catch { /* next candidate */ }
  }
  return null;
}
import { join } from 'node:path';
import { walkPlan, resolveGodModelLane, readHopTelemetry, type HopDispatcher, type HopWalkEvent } from './walker';
import { acquireWalkLock, readWalkLock } from './walk-lock';
import { loadArsenal } from './arsenal';
import { buildOvernightDigest, buildWaveReports, writeOvernightDigest } from './overnight';
import { hopStatePath, loadHopState, saveHopState } from './hop-state';
import { contractGate } from '../design-contract';
import { createGate, getPendingGates, listGates, resolveGate } from '@/lib/hitl-gates';
import { appendActivity } from '@/lib/activity-feed';
import { patrolLane, patrolFinding } from '@/lib/atlas-patrol';
import { blockLoopHop, blockedLoopHops, clearLoopHop, markLoopNotified, seedLoopGuardFromTelemetry } from './loop-guard';
import { isVerificationHop } from './verification-hop';
import { planQaRepair } from './qa-repair';
import { readOptIn } from '@/lib/atlas-warden';
import { appendGodInbox } from '@/lib/god-inbox';
import { decideRecovery, applyRecovery, readRecoveries as readRecoveryRows } from './recovery';
import { applyNextPlan, readNextPlan, stagePlanRewriteIfWalking } from './plan-generation';
import { publishHopEvent } from './hop-events';
import { planStages, publishVisibleStage } from '../visible-thinking-store';
import { refreshMissionBenchmarks } from '../mission-benchmarks';

export const DISPATCH_PLAN_FILENAME = 'dispatch-plan.json';

/** #120: the HITL phase key for the plan-walk approval gate. */
const PLAN_WALK_PHASE = 'plan-walk';

/** The SSE bridge shape (the route's send()). */
export type WalkSend = (ev: Record<string, unknown>) => void;

export interface PostRunWalkOutcome {
  /** false = no plan on disk / an invalid plan (the honest skip — most
   *  turns are not planning turns and must not invent narration). */
  walked: boolean;
  reason?: string;
  completed: number;
  total: number;
  parked: { hopId: string; reason: string } | null;
  /** The honest completion line (empty on the honest skip). */
  summaryLine: string;
  /** #120: a fresh plan awaiting the user's approval — the gate BOTH the
   *  Pantheon toast and the terminal question resolve. */
  awaitingApproval?: { gate: { id: string; approvalPrompt: string } };
}

function fmt(n: number | null | undefined): string {
  return typeof n === 'number' && Number.isFinite(n) ? String(n) : '?';
}

function bridgeEvent(ev: HopWalkEvent, laneRoot: string, send?: WalkSend, publishActivity?: boolean, turnId?: string): void {
  // #120 (B6b): the POOL — the god's live model lane from the repo config.
  // WHO the god + WHERE the lane + WHICH pool: the three-part narration.
  const pool = resolveGodModelLane(ev.god);
  // v0.0.87 — the applied/strategy lane is known at start; the ACTUAL lane is
  // only known after the dispatcher/failover, so a done event names it.
  const actualLane = (ev as { lane?: string }).lane ?? null;
  const poolNote = actualLane ? ` · lane ${actualLane}` : pool ? ` · strategy lane ${pool}` : '';
  const ts = new Date().toISOString();
  const campaignId = (ev as { campaignId?: string }).campaignId ?? null;
  const project = laneRoot.split(/[\\/]/).filter(Boolean).pop() ?? null;
  let msg = '';
  if (ev.type === 'hop_start') {
    msg = `Hop '${ev.hop}' started — god ${ev.god}${poolNote}, lane ${laneRoot}`;
    if (send) send({ type: 'hop_start', hop: ev.hop, god: ev.god, pool, lane: laneRoot, artifacts: ev.artifacts, arsenal: (ev as { arsenal?: string[] }).arsenal, skill: (ev as { skill?: string }).skill, mcp: (ev as { mcp?: string }).mcp, demigod: (ev as { demigod?: string }).demigod, msg, ts });
  } else if (ev.type === 'hop_heartbeat') {
    msg = `Hop '${ev.hop}' running — god ${ev.god}${poolNote}, ${Math.round(ev.elapsedMs / 1000)}s (the spawn works; the next event lands on completion)`;
    if (send) send({ type: 'log', msg, ts });
  } else if (ev.type === 'hop_done') {
    msg = `Hop '${ev.hop}' GREEN — god ${ev.god}${poolNote}, ${Math.round(ev.durationMs / 1000)}s, ${fmt(ev.tokensIn)} in / ${fmt(ev.tokensOut)} out`;
    if (send) send({ type: 'hop_done', hop: ev.hop, god: ev.god, pool, actualLane, lane: laneRoot, durationMs: ev.durationMs, tokensIn: ev.tokensIn, tokensOut: ev.tokensOut, msg, ts });
  } else if (ev.type === 'hop_parked') {
    const errHead = (ev.error || '').slice(0, 160);
    msg = `Hop '${ev.hop}' PARKED (${ev.reason}) — god ${ev.god}${poolNote}${errHead ? `: ${errHead}` : ''}`;
    if (send) send({ type: 'hop_parked', hop: ev.hop, god: ev.god, pool, lane: laneRoot, reason: ev.reason, error: ev.error ?? null, errorClass: ev.errorClass ?? null, msg, ts });
  } else {
    // v0.0.86 — campaign_end / hop_verify / future event types are NOT parks.
    // The old `else` formatted every unknown event as "Hop 'undefined' PARKED
    // (undefined)" — three of them appeared at every walk start.
    const unknown = ev as { type?: string };
    if (send) send({ type: 'log', msg: `campaign ${unknown.type === 'campaign_end' ? 'end' : unknown.type ?? 'event'}`, ts });
    return;
  }
  // v0.0.24 (#227): the single hop stream — every live surface replays this.
  publishHopEvent({
    type: ev.type === 'hop_start' ? 'hop_start' : ev.type === 'hop_done' ? 'hop_done' : ev.type === 'hop_heartbeat' ? 'hop_heartbeat' : 'hop_parked',
    campaignId,
    project,
    lane: laneRoot,
    hop: ev.hop,
    god: ev.god,
    artifacts: (ev as { artifacts?: string[] }).artifacts ?? null,
    skill: (ev as { skill?: string }).skill ?? null,
    mcp: (ev as { mcp?: string }).mcp ?? null,
    demigod: (ev as { demigod?: string }).demigod ?? null,
    transport: (ev as { transport?: 'warm' | 'spawn' }).transport ?? null,
    elapsedMs: ev.type === 'hop_heartbeat' ? ev.elapsedMs : null,
    durationMs: ev.type === 'hop_done' ? ev.durationMs : null,
    tokensIn: ev.type === 'hop_done' ? ev.tokensIn : null,
    tokensOut: ev.type === 'hop_done' ? ev.tokensOut : null,
    reason: ev.type === 'hop_parked' ? ev.reason : null,
    error: ev.type === 'hop_parked' ? (ev.error ?? null) : null,
    errorClass: ev.type === 'hop_parked' ? (ev.errorClass ?? null) : null,
  });

  // v0.1.52 — the visible-thinking lane. One safe event per stage boundary;
  // never the prompt or the model's reasoning. The UI's Simple/Advanced modes
  // render the same seven blocks.
  if (publishActivity && campaignId) {
    const base = {
      project,
      turnId,
      campaignId,
      ts,
    } as const;
    if (ev.type === 'hop_start') {
      publishVisibleStage({
        ...base,
        stage: 'work',
        status: 'active',
        summary: 'A hop started.',
        detail: [`Declared artifacts: ${ev.artifacts?.length ?? 0}`],
        tags: ['SOURCE'],
        ts,
      });
    } else if (ev.type === 'hop_done') {
      const seconds = Math.round(ev.durationMs / 1000);
      publishVisibleStage({
        ...base,
        stage: 'work',
        status: 'done',
        summary: `A hop completed in ${seconds}s.`,
        detail: [`tokens: ${fmt(ev.tokensIn)} in / ${fmt(ev.tokensOut)} out`],
        tags: ['MEASURED'],
        ts,
      });
      publishVisibleStage({
        ...base,
        stage: 'verify',
        status: 'done',
        summary: 'The walker accepted the latest completed hop.',
        detail: ['Source: hop_done after verifyHopDeterministic.'],
        tags: ['MEASURED'],
        ts,
      });
    } else if (ev.type === 'hop_parked') {
      publishVisibleStage({
        ...base,
        stage: 'work',
        status: 'blocked',
        summary: 'A hop was parked.',
        tags: ['MEASURED'],
        ts,
      });
      publishVisibleStage({
        ...base,
        stage: 'verify',
        status: ev.reason === 'verify-failed' ? 'blocked' : 'pending',
        summary: ev.reason === 'verify-failed' ? 'Hop verification failed.' : 'No verification result for the parked hop.',
        tags: ['MEASURED'],
        ts,
      });
    }
  }

  // #120 (B6d): the OPT-IN durable publish — the product flow opts in so
  // the hop states reach the activity feed (ANY terminal + the auditor can
  // see who is walking what, across sessions — #85's foundation). Fixtures
  // omit it; the real vault is never polluted by test hops.
  if (publishActivity) {
    try {
      // #MINITASK (2026-10-24): carry the arsenal the god commands (its
      // demigod roster) so the Recent Activity / God Intelligence panels
      // can answer "which skill/MCP/subagent is this minitask using" instead
      // of showing skill: null. The real per-dispatch skill/mcp arrive later
      // via the symphony-dispatch episodes; this is the AVAILABLE arsenal.
      const arsenal = ev.type === 'hop_start'
        ? loadArsenal(ev.god).map((d) => d.id)
        : undefined;
      appendActivity({
        god: ev.god,
        action: 'hop',
        project: project ?? undefined,
        msg,
        meta: {
          campaignId,
          project,
          hop: ev.hop,
          lane: laneRoot,
          pool,
          artifacts: (ev as { artifacts?: string[] }).artifacts,
          arsenal: arsenal ?? null,
        },
      });
    } catch { /* the feed write never breaks the walk */ }
  }
}

/**
 * The honest completion line. A walked plan names the lane; a parked plan
 * names the hop + the reason and PRINTS the 1-line resume contract. It never
 * says "Task completed" over unwalked hops — that line was the UAT's lie.
 */
export function buildWalkSummaryLine(opts: {
  completed: number;
  total: number;
  parked: { hopId: string; reason: string } | null;
  laneRoot: string;
  slug: string;
  /** W-D3: the projected remaining wall-time for the parked walk's
   *  remaining hops (the tasks sheet's critical-path model) — the RESUME
   *  contract carries a time expectation, honestly derived. */
  projectedRemainingMs?: number;
}): string {
  if (opts.parked) {
    const eta = typeof opts.projectedRemainingMs === 'number' && opts.projectedRemainingMs > 0
      ? ` ~${opts.projectedRemainingMs >= 60_000
          ? `${Math.round(opts.projectedRemainingMs / 60_000)} min`
          : `${Math.round(opts.projectedRemainingMs / 1000)}s`} of projected work left (the lane's own medians).`
      : '';
    return [
      `Plan parked at hop '${opts.parked.hopId}' (${opts.parked.reason}) — ${opts.completed}/${opts.total} hops done.${eta}`,
      `RESUME: send any prompt in '${opts.slug}' — the walk resumes from disk (.olympus-hop-state.json); nothing is lost.`,
    ].join(' ');
  }
  return `The plan is walked: ${opts.completed}/${opts.total} hops GREEN — the deliverables are on disk at ${opts.laneRoot}.`;
}

function planHopCount(plan: unknown): number {
  return Array.isArray((plan as { hops?: unknown[] })?.hops) ? (plan as { hops: unknown[] }).hops.length : 0;
}

function planGods(plan: unknown): string {
  const hops = Array.isArray((plan as { hops?: unknown[] })?.hops) ? (plan as { hops: Array<{ god?: unknown }> }).hops : [];
  return [...new Set(hops.map((h) => String(h?.god ?? '?')))].join(', ');
}

/**
 * The post-run seam: look for a plan in the lane; walk it (resuming from the
 * state file when one exists); narrate the hops live; return the truth.
 * A FRESH plan opens the HITL approval gate first (#120) — the walk is
 * WITHHELD until the user approves. Never throws into the turn's close
 * path — the caller wraps non-fatally.
 */
/**
 * v0.0.98 — THE BLOCKED GATE IS NOT THE FAILURE. When the walk ends on
 * `blocked-dependencies`, the real parks live in the state's `parks` map and
 * `quarantined` list. Recover those recoverable hops (tool-budget, verify,
 * quota, transport, timeout, script) and hand their ids to the walker; the
 * gate is never retried blindly. Returns the ids + the longest quota wait.
 */
export function recoverBlockedDependencies(laneRoot: string, plan: any): { ids: string[]; waitMs: number } {
  const state = loadHopState(laneRoot);
  const ids: string[] = [];
  let waitMs = 0;
  if (!state) return { ids, waitMs };
  const quarantined = new Set(state.quarantined ?? []);
  const recoverable = new Set(['tool-budget', 'verify-failed', 'provider-quota', 'transport', 'timeout', 'script', 'lane-exhausted']);
  for (const park of Object.values(state.parks ?? {}) as any[]) {
    if (!park || park.kind === 'blocked' || !park.hopId) continue;
    if (!quarantined.has(park.hopId)) continue;
    const cls = String(park.failureClass ?? park.errorClass ?? '');
    if (!recoverable.has(cls)) continue;
    const hop = (plan?.hops ?? []).find((h: any) => String(h?.id) === park.hopId);
    if (!hop) continue;
    const finding = patrolFinding(laneRoot, hop, park);
    const decision = decideRecovery(laneRoot, finding, { allowQaRetry: true });
    if (decision.action !== 'retry') continue;
    applyRecovery(laneRoot, finding, decision);
    ids.push(park.hopId);
    if (decision.kind === 'wait-quota') waitMs = Math.max(waitMs, decision.delayMs);
  }
  return { ids, waitMs };
}

export async function maybeWalkThePlan(opts: {
  turnId?: string;
  slug: string;
  laneRoot: string;
  /** The SSE bridge (the route's send). Omitted in fixtures that assert the return only. */
  send?: WalkSend;
  /** Injected dispatcher (fixtures). Defaults to the live spawn dispatcher. */
  dispatcher?: HopDispatcher;
  /** #120: the conversation id riding the gate record (routing + audit). */
  sessionId?: string;
  /** #U1d (UAT-2-FIX): when the caller expects a plan (the classification
   *  said needsPlanning), the no-plan case is NOT silent — the honest note
   *  names the expected path so a plan-in-the-wrong-place surfaces in
   *  seconds (the 16:29 specimen sat invisible for 27 minutes). */
  expectPlan?: boolean;
  /** W-S TURN-SETTLE: a probe wired by the route — true while the planning
   *  turn is still ALIVE server-side. The walk waits for it to settle
   *  before reading the plan (the v2 prompt resolves a step early). */
  turnStillAlive?: () => Promise<boolean>;
  /** W-U PLAN-HARVEST: the planning turn's text. When the free planner
   *  NARRATES the plan instead of writing it (the 01:56 specimen: four
   *  turns of "REESCREVENDO... RE-AÇÃO IMEDIATA" with the file's mtime
   *  frozen), the walk extracts the JSON plan from this buffer and writes
   *  it to disk itself — the model's prose IS the deliverable. */
  turnText?: string;
  /** #120 (B6d): publish hop events to the durable activity feed. The
   *  product flow opts in; fixtures never touch the real vault. */
  publishActivity?: boolean;
  /** W-T PLAN-FRESHNESS: the planning turn's start (epoch ms). When a plan
   *  is EXPECTED and the file on disk predates the turn, the model ECHOED
   *  a plan but never WROTE one (the 00:53 specimen: the walk consumed the
   *  stale plan from a prior session while the new one existed only in the
   *  model's chat text). The stale file never answers a planning turn. */
  turnStartedAt?: number;
  /** #211 OVERNIGHT: the run is unattended (the #51 flag). The plan-walk
   *  gate auto-approves (logged honestly), parks auto-resume within the
   *  bounded budget, and the morning digest + live.jsonl wave rows land
   *  when the campaign settles. */
  unattended?: boolean;
  /** #211: internal resume counter — bounds the auto-resume chain. */
  overnightAttempt?: number;
  /** v0.0.98 — retry specific quarantined dependencies (the real parks
   *  behind a blocked gate), never the gate itself. */
  retryHopIds?: string[];
  /** v0.0.85 — a machine resume keeps the quarantine (never re-runs the
   *  hops that just parked). The human's resume leaves it false. */
  keepQuarantine?: boolean;
  /** v0.0.84 edit — the overnight auto-resume retries ONLY the last parked hop. */
  retryParkedHop?: boolean;
}): Promise<PostRunWalkOutcome> {
  // v0.0.29 — A LIVE CAMPAIGN OWNS THE LANE; CHAT STAYS OPEN. The lock check
  // used to run only AFTER the plan read + the stale-plan refusal, so any
  // message sent during a walk could be rejected with "the plan predates this
  // turn" and the user got no answer (the 2026-10-31 23:17 specimen: a live
  // b1 hop + a 4-minute Apollo turn that ended in a refusal, chat dead).
  // If another walker holds a LIVE lock, this turn must not touch the plan
  // and must not refuse: report the campaign on the log channel and return,
  // so the assistant's answer still reaches the terminal.
  // v0.0.88 — a rewrite is staged even when the campaign is PARKED (no live
  // lock): the frozen generation stays the one the user resumes; the new
  // plan waits for an explicit apply. This is the enforcement behind the
  // CAMPAIGN CONTEXT steering law.
  const stagedBefore = stagePlanRewriteIfWalking(opts.laneRoot);
  if (stagedBefore.staged && stagedBefore.diff) {
    opts.send?.({
      type: 'log',
      msg: `Plan rewrite staged: +${stagedBefore.diff.added.length} / -${stagedBefore.diff.removed.length} / ~${stagedBefore.diff.changed.length} hops — the active generation stays; apply it at a boundary from the Parthenon.`,
      ts: new Date().toISOString(),
    });
  }
  const liveLock = readWalkLock(opts.laneRoot);
  if (liveLock.holder && liveLock.alive) {
    const who = liveLock.holder;
    // v0.0.88 — a planner rewrite is STAGED, never written over a live plan.
    const staged = stagePlanRewriteIfWalking(opts.laneRoot);
    const stagedNote = staged.staged && staged.diff
      ? ` Plan rewrite staged: +${staged.diff.added.length} / -${staged.diff.removed.length} / ~${staged.diff.changed.length} hops; the live walk stays on its frozen generation and the next plan waits for a boundary.`
      : '';
    const msg = `Campaign already walking this lane (pid ${who.pid}, plan '${who.slug}', started ${who.startedAt}) — no second walk; chat stays available.${stagedNote} Follow the hops in God Intelligence.`;
    opts.send?.({ type: 'log', msg, ts: new Date().toISOString() });
    return { walked: false, reason: 'already-walking', completed: 0, total: 0, parked: null, summaryLine: msg };
  }

  // W-P/W-S TURN-SETTLE (the 23:31 specimen — the walk raced the planner):
  // the v2 prompt resolves after the FIRST step while Apollo's turn KEEPS
  // RUNNING server-side (the plan write lands minutes later). The old
  // walk-check fired on the plan that was already on disk — walking the
  // STALE plan while the NEW one was mid-write, corrupting the campaign
  // state into hybrids ("12/5 hops GREEN"). The cure: the walk waits for
  // the turn to SETTLE server-side before it reads any plan.
  if (opts.turnStillAlive) {
    const SETTLE_MS = Number(process.env.OLYMPUS_TURN_SETTLE_MS || 150_000);
    const t0 = Date.now();
    let narratedAt = 0;
    try {
      while (await opts.turnStillAlive()) {
        if (Date.now() - t0 >= SETTLE_MS) break;
        if (Date.now() - narratedAt >= 15_000) {
          narratedAt = Date.now();
          opts.send?.({ type: 'log', msg: `⏳ the planning turn is still running server-side — the walk waits for it to settle (bound ${Math.round((SETTLE_MS - (Date.now() - t0)) / 1000)}s left)`, ts: new Date().toISOString() });
        }
        await new Promise((r) => setTimeout(r, 3_000));
      }
    } catch { /* the probe failing = settle now — the walk proceeds */ }
  }

  // v0.0.98-17 — THE GENERATION BOUNDARY IS AUTOMATIC. The 2026-11-24
  // specimen: the walk settled on gen 46 with gen 47 staged; nothing applied
  // it, so the night froze. With no live walk, a staged next generation is
  // applied HERE, at the boundary, before the plan is read. A planning turn
  // still alive is allowed to settle first (the wait above), so its write is
  // not raced. The UI Apply button remains for an explicit early apply.
  {
    const next = readNextPlan(opts.laneRoot);
    if (next.plan) {
      const applied = applyNextPlan(opts.laneRoot);
      if (applied.applied) {
        const from = next.plan.parentGeneration ?? null;
        const to = applied.generation ?? next.plan.generation ?? null;
        opts.send?.({
          type: 'log',
          msg: `Generation ${from ?? '?'} → ${to ?? '?'} applied at the walk boundary (${next.plan.hops?.length ?? 0} hops). The next generation starts now.`,
          ts: new Date().toISOString(),
        });
        try {
          appendActivity({
            god: 'atlas', action: 'milestone', project: opts.slug,
            msg: `Generation ${from ?? '?'} → ${to ?? '?'} applied at the boundary — the walk continues on the new plan.`,
            meta: { kind: 'generation-applied', from, to, lane: opts.laneRoot, hops: next.plan.hops?.length ?? 0 },
          });
        } catch { /* best effort */ }
      }
    }
  }

  const planPath = join(opts.laneRoot, DISPATCH_PLAN_FILENAME);
  // W-P PLAN-WAIT (the 2026-10-21 20:11 specimen): the v2 prompt resolves
  // after the FIRST step while the planner's plan write lands in a LATER
  // step — the walk-check raced the write and told the user "no plan,
  // resend" 80 seconds BEFORE the plan arrived on disk. The grace window:
  // when a plan is EXPECTED and absent, poll for it (the planner is still
  // writing) before declaring the honest no-plan.
  if (!existsSync(planPath) && opts.expectPlan) {
    const PLAN_WAIT_MS = Number(process.env.OLYMPUS_PLAN_WAIT_MS || 120_000);
    const t0 = Date.now();
    let narratedAt = 0;
    while (!existsSync(planPath) && Date.now() - t0 < PLAN_WAIT_MS) {
      await new Promise((r) => setTimeout(r, 2_000));
      if (Date.now() - narratedAt >= 15_000) {
        narratedAt = Date.now();
        opts.send?.({ type: 'log', msg: `⏳ waiting for dispatch-plan.json — the planner is still writing (grace window ${Math.round((PLAN_WAIT_MS - (Date.now() - t0)) / 1000)}s left)`, ts: new Date().toISOString() });
      }
    }
    if (existsSync(planPath)) {
      opts.send?.({ type: 'log', msg: `dispatch-plan.json landed after ${Math.round((Date.now() - t0) / 1000)}s (the post-turn write) — proceeding to the walk check.`, ts: new Date().toISOString() });
    }
  }
  if (!existsSync(planPath)) {
    // W-U PLAN-HARVEST: no plan on disk, but the planner may have NARRATED
    // one in its turn text — harvest it before the honest no-plan fires
    // (the free planner's write-tool gap is cured by extraction).
    if (opts.expectPlan && opts.turnText) {
      const harvested = harvestPlanFromTurnText(opts.turnText);
      if (harvested) {
        try {
          mkdirSync(opts.laneRoot, { recursive: true });
          writeFileSync(planPath, harvested.strict, 'utf-8');
          opts.send?.({ type: 'log', msg: `Plan HARVESTED from the planner's turn text — the narrated JSON is now dispatch-plan.json on disk${harvested.notes.length ? ` (${harvested.notes.join('; ')})` : ''}.`, ts: new Date().toISOString() });
        } catch { /* the write failure falls to the honest no-plan */ }
      }
    }
    if (!existsSync(planPath)) {
      // #U1d (UAT-2-FIX): the honest no-plan — when a plan was EXPECTED, the
      // silence is a lie by omission (the 16:29 specimen: the planner wrote
      // elsewhere; the walk skipped silently; "Task completed" printed over
      // a 25-hop plan that would never walk). The note names the expected
      // path so the wrong-place plan surfaces in seconds.
      if (opts.expectPlan) {
        const msg = `No dispatch-plan.json found at ${planPath} — this task was classified as needing a plan, so NOTHING will walk. If the plan was written elsewhere, move it to that exact path and resend any prompt.`;
        opts.send?.({ type: 'walk_summary', completed: 0, total: 0, parked: null, msg, ts: new Date().toISOString() });
        return { walked: false, reason: 'no-plan-expected', completed: 0, total: 0, parked: null, summaryLine: msg };
      }
      return { walked: false, reason: 'no plan', completed: 0, total: 0, parked: null, summaryLine: '' };
    }
  }
  let plan: unknown;
  try {
    // W-U PLAN-NORMALIZE (the 01:55 specimen): the fresh write carried
    // 'determinístico' (the translated enum — the schema refused 4/4
    // hops) and 'design-score:7' (an unsupported check class). Every plan,
    // disk or harvested, passes the folding before the schema sees it.
    const rawPlan = JSON.parse(sanitizePlanJson(readFileSync(planPath, 'utf-8')));
    const norm = normalizePlanForWalk(rawPlan);
    plan = norm.plan;
    if (norm.notes.length > 0) {
      opts.send?.({ type: 'log', msg: `Plan normalized: ${norm.notes.join('; ')}.`, ts: new Date().toISOString() });
    }
  } catch (e) {
    const msg = `dispatch-plan.json is unparseable in '${opts.slug}' — the walk is refused: ${e instanceof Error ? e.message : String(e)}. Ask Apollo to rewrite the plan as STRICT JSON (no raw line breaks inside string values — escape them as \\n).`;
    opts.send?.({ type: 'walk_summary', completed: 0, total: 0, parked: null, msg, ts: new Date().toISOString() });
    return { walked: false, reason: 'plan-unparseable', completed: 0, total: 0, parked: null, summaryLine: msg };
  }
  // W-T PLAN-FRESHNESS (the 00:53 specimen — the echo without the write):
  // a PLANNING turn whose plan file predates the turn never delivered. The
  // old walk consumed the stale plan from a prior session (complete with
  // its retired hop ids and malformed checks) while the new scope lived
  // only in the model's chat text. The honest refusal names the gap; the
  // stale file never answers a planning turn. Resumes are safe: a resume
  // prompt is short (classified planning=no) so expectPlan is false.
  if (opts.expectPlan && typeof opts.turnStartedAt === 'number') {
    try {
      const mtimeMs = statSync(planPath).mtimeMs;
      if (mtimeMs < opts.turnStartedAt - 2_000) {
        // W-U PLAN-HARVEST (the 01:56 specimen — the narration loop): the
        // free planner NARRATED a complete plan four turns in a row while
        // the file's mtime stayed frozen. The harvest writes the narrated
        // JSON to disk — the prose IS the deliverable — and the walk
        // proceeds on the FRESH file instead of refusing.
        let harvestedNow = false;
        if (opts.turnText) {
          const harvested = harvestPlanFromTurnText(opts.turnText);
          if (harvested) {
            try {
              writeFileSync(planPath, harvested.strict, 'utf-8');
              harvestedNow = true;
              opts.send?.({ type: 'log', msg: `Plan HARVESTED from the planner's turn text (the file was narrated, never written — the 01:56 loop class) — dispatch-plan.json is now fresh on disk${harvested.notes.length ? ` (${harvested.notes.join('; ')})` : ''}.`, ts: new Date().toISOString() });
            } catch { /* the write failure falls to the refusal */ }
          }
        }
        if (!harvestedNow) {
          const msg = `The plan on disk PREDATES this turn (written ${new Date(mtimeMs).toISOString()}, the turn started ${new Date(opts.turnStartedAt).toISOString()}) — Apollo described a plan but did not WRITE dispatch-plan.json. The stale plan was NOT walked. Resend the ask with the words: escreva o dispatch-plan.json em disco, sobrescrevendo.`;
          opts.send?.({ type: 'walk_summary', completed: 0, total: 0, parked: null, msg, ts: new Date().toISOString() });
          return { walked: false, reason: 'plan-not-written', completed: 0, total: 0, parked: null, summaryLine: msg };
        }
      }
    } catch { /* absent plan falls to the no-plan branch */ }
  }
  // A plan may have been harvested or replaced during the freshness check.
  // Validate the final bytes before touching campaign state or asking for approval.
  if (!opts.dispatcher) {
    try {
      const raw = JSON.parse(sanitizePlanJson(readFileSync(planPath, 'utf-8')));
      plan = normalizePlanForWalk(raw).plan;
      if ((plan as { laneRoot?: string })?.laneRoot !== opts.laneRoot) {
        const msg = 'Plan directory differs from the selected project. No hops dispatched.';
        opts.send?.({ type: 'walk_summary', completed: 0, total: 0, parked: null, msg, ts: new Date().toISOString() });
        return { walked: false, reason: 'plan-unparseable', completed: 0, total: 0, parked: null, summaryLine: msg };
      }
    } catch (e) {
      const msg = `dispatch-plan.json became unparseable in '${opts.slug}' — no hops dispatched: ${e instanceof Error ? e.message : String(e)}`;
      opts.send?.({ type: 'walk_summary', completed: 0, total: 0, parked: null, msg, ts: new Date().toISOString() });
      return { walked: false, reason: 'plan-unparseable', completed: 0, total: 0, parked: null, summaryLine: msg };
    }
  }
  // W-S THE STATE MACHINE (the 23:31 specimen — the hybrid "12/5 hops
  // GREEN"): the old resume doctrine keyed on the STATE FILE's existence —
  // so a NEW plan on a lane with ANY prior state resumed blindly: old
  // completed ids from retired plans leaked into the new walk's counts, a
  // fully-walked plan re-echoed "GREEN" at a fresh prompt, and no gate
  // ever opened for genuinely new scope. The plan-to-state relation
  // decides:
  //   - parked hop ∈ plan            → RESUME (re-run the parked + rest; the
  //                                     approval already happened)
  //   - every plan hop already done  → STALE-COMPLETE (the honest echo — a
  //                                     fresh prompt needs a fresh plan)
  //   - completed ∩ plan == ∅        → FRESH (reset the state; the #120 gate
  //                                     opens)
  //   - partial overlap              → RESUME (same plan, some done)
  const stateExists = existsSync(hopStatePath(opts.laneRoot));
  const planIds = new Set<string>(Array.isArray((plan as any)?.hops) ? (plan as any).hops.map((h: any) => String(h?.id ?? '')) : []);
  const priorState = stateExists ? readHopStateSafe(opts.laneRoot) : null;
  const priorCompleted = new Set<string>(priorState?.completed ?? []);
  const priorParkedId = priorState?.parked?.hopId ?? null;
  const allPlanHopsDone = planIds.size > 0 && [...planIds].every((id) => priorCompleted.has(id)) && !priorParkedId;
  const anyPlanHopDone = [...planIds].some((id) => priorCompleted.has(id));
  let resume = stateExists && (priorParkedId ? planIds.has(priorParkedId) : anyPlanHopDone);
  if (stateExists && allPlanHopsDone) {
    // STALE-COMPLETE: the previous plan is fully walked and this turn wrote
    // no replacement — never the liar's "walked N/N GREEN" for a NEW ask.
    const msg = `The previous plan is already fully walked (${planIds.size}/${planIds.size} GREEN, ${priorState?.updatedAt ?? 'earlier'}) and no NEW plan was written this turn. This prompt's NEW work needs a fresh dispatch-plan.json — resend the ask (the word 're-plan' or 'TRABALHO NOVO' guarantees Apollo writes one) or delete ${planPath} and resend.`;
    opts.send?.({ type: 'walk_summary', completed: planIds.size, total: planIds.size, parked: null, msg, ts: new Date().toISOString() });
    return { walked: false, reason: 'stale-complete', completed: planIds.size, total: planIds.size, parked: null, summaryLine: msg };
  }
  if (stateExists && !resume) {
    // FRESH plan on a lane with unrelated state: reset the campaign memory
    // (retired ids must not leak into the new counts — the "12/5" hybrid).
    try { unlinkSync(hopStatePath(opts.laneRoot)); } catch { /* best-effort */ }
  }
  // v0.0.98-9.1 — THE AUTONOMY WINDOW IS A CONTRACT. `opts.unattended` is an
  // explicit caller permission (the night-shift switch / a detached walk);
  // a stale hibernation marker or a supervisor's `autoResume: true` is NOT.
  // The window (readHibernationPlan rejects expiry) or the warden's explicit
  // opt-in is the other permission. The AIME specimen resumed all morning
  // after its 8h window expired.
  const autonomyWindow = readHibernationPlan();
  const autoResumeWindow = Boolean(autonomyWindow?.autoResume);
  const explicitOptIn = (() => { try { return readOptIn(opts.slug); } catch { return false; } })();
  const unattendedLane = Boolean(opts.unattended) || autoResumeWindow || explicitOptIn;
  if (!resume) {
    const total = planHopCount(plan);
    const gates = listGates().filter((g) => g.phase === PLAN_WALK_PHASE && g.targetFile === planPath);
    const existing = gates.length > 0 ? gates[gates.length - 1] : null;
    if (!existing || existing.decision === null) {
      const approvalPrompt = `Plan ready: ${total} hops, gods: ${planGods(plan)}, lane: ${opts.laneRoot}. Approve the walk? (the Pantheon toast, or answer 's' / 'n' here)`;
      const gate = existing ?? createGate({
        phase: PLAN_WALK_PHASE,
        action: 'Walk the plan',
        approvalPrompt,
        sessionId: opts.sessionId ?? 'unknown',
        god: 'apollo',
        targetFile: planPath,
      });
      // #211 OVERNIGHT AUTO-QUEUE: no human is at the keyboard tonight —
      // the gate approves itself, LOUDLY (the record carries who approved
      // and why; the night log gets a row). An attended run still waits.
      if (!unattendedLane) {
        return {
          walked: false, reason: 'awaiting-approval',
          completed: 0, total, parked: null,
          summaryLine: gate.approvalPrompt,
          awaitingApproval: { gate: { id: gate.id, approvalPrompt: gate.approvalPrompt } },
        };
      }
      resolveGate(gate.id, 'approve', 'auto-approved — unattended overnight run (no human at the keyboard)');
      opts.send?.({ type: 'log', msg: `[OVERNIGHT] plan-walk gate auto-approved — unattended mode is on (gate ${gate.id}); walking ${total} hops without user input.`, ts: new Date().toISOString() });
      try {
        appendActivity({
          god: 'atlas', action: 'milestone', project: opts.slug,
          msg: `[OVERNIGHT] auto-approved the plan walk (${total} hops, gods: ${planGods(plan)}) — unattended run, no human input.`,
          meta: { kind: 'overnight-auto-approve', gate: gate.id, lane: opts.laneRoot, hops: total },
        });
      } catch { /* the night log never breaks the walk */ }
    }
    if (existing?.decision === 'abort') {
      const msg = `Plan walk ABORTED by your earlier decision — the plan stays on disk at ${planPath}; delete it or ask for a replan to start over.`;
      opts.send?.({ type: 'walk_summary', completed: 0, total, parked: null, msg, ts: new Date().toISOString() });
      return { walked: false, reason: 'plan-aborted', completed: 0, total, parked: null, summaryLine: msg };
    }
    // approved ('approve' | 'patch') — the walk proceeds below.
  }
  // v0.0.91 — THE DESIGN CONTRACT GATE. A lane that has a refactor/rescue
  // contract with a pending P0 page or P0 unknown does not walk: the user's
  // decisions come first. A lane without a contract keeps the old behaviour.
  const contractCheck = contractGate(opts.laneRoot);
  if (contractCheck.enforce && !contractCheck.ok) {
    const msg = `Design contract incomplete — the plan is refused: ${contractCheck.reasons.join('; ')}. Resolve the P0 decisions in the Athena design studio (Contract tab), then resume.`;
    opts.send?.({ type: 'walk_summary', completed: 0, total: planHopCount(plan), parked: null, msg, ts: new Date().toISOString() });
    return { walked: false, reason: 'design-contract-incomplete', completed: 0, total: planHopCount(plan), parked: null, summaryLine: msg };
  }
  // v0.0.98-9.1 — SEED THE LOOP GUARD BEFORE THE LOCK. The live specimen
  // (15 qa-glow-local parks) predates the guard file; a manual resume must
  // see the same evidence the warden does. A new plan generation ignores
  // these entries by design.
  try {
    seedLoopGuardFromTelemetry(opts.laneRoot, Number((plan as any)?.generation ?? 1), (plan as any)?.createdAt);
  } catch { /* evidence */ }

  // #ONE-CAMPAIGN (the AIME specimen, 2026-10-24): five concurrent walks of
  // the same hop. The lock is taken HERE — the walk itself is the long
  // section that must never run twice on one lane — and released in the
  // finally below, so a throwing walk still frees the lane.
  // v0.0.98-9.1 — THE CAMPAIGN ID IS STABLE ACROSS RESUMES. The old lock
  // generated a new cmp_… on every recursive/warden resume, so the per-hop
  // recovery budget reset and qa-glow-local ran 15 times. Reuse the state's
  // campaign while the plan generation is unchanged.
  const lockState = loadHopState(opts.laneRoot);
  const planGeneration = Number((plan as any)?.generation ?? 1);
  const stableCampaign = lockState && Number(lockState.generation) === planGeneration && lockState.campaignId
    ? lockState.campaignId
    : undefined;
  const lock = acquireWalkLock(opts.laneRoot, { slug: opts.slug, sessionId: opts.sessionId, ...(stableCampaign ? { campaignId: stableCampaign } : {}) });
  if (!lock.ok && lock.reason === 'held') {
    const who = lock.holder;
    const msg =
      `A campaign is already walking this lane${who ? ` (pid ${who.pid}, plan '${who.slug}', started ${who.startedAt})` : ''} — `
      + `this send did NOT open a second walk. Follow the hops in the God Intelligence panel, `
      + `or wait for the current campaign to finish before resending. If it looks stuck, the lock expires on its own after 5 min without a heartbeat.`;
    const lockTotal = planHopCount(plan);
    opts.send?.({ type: 'walk_summary', completed: 0, total: lockTotal, parked: null, msg, ts: new Date().toISOString() });
    return { walked: false, reason: 'already-walking', completed: 0, total: lockTotal, parked: null, summaryLine: msg };
  }
  // Beat while the walk runs so a long campaign never looks stale.
  const lockBeat = lock.ok ? setInterval(() => lock.heartbeat(), 60_000) : null;
  const campaignId = lock.ok ? lock.holder.campaignId : undefined;
  publishHopEvent({
    type: 'campaign_start',
    campaignId: campaignId ?? null,
    project: opts.slug,
    lane: opts.laneRoot,
    total: planHopCount(plan),
  });
  // v0.1.52 — plan + budget blocks are emitted once at campaign start, from
  // the declared plan (SOURCE: a ceiling, never an invoice).
  const scope = {project: opts.slug, campaignId, turnId: opts.turnId};
  if (opts.publishActivity && campaignId) {
    for (const event of planStages(plan)) publishVisibleStage({...scope, ...event});
    publishVisibleStage({...scope, stage:'outcome', status:'pending', summary:'Walk started. Awaiting results.', tags:['SOURCE']});
  }
  let result: Awaited<ReturnType<typeof walkPlan>>;
  try {
    result = await walkPlan({
      plan,
      dispatcher: opts.dispatcher,
      resume,
      keepQuarantine: opts.keepQuarantine,
      retryParkedHop: opts.retryParkedHop,
      ...(opts.retryHopIds?.length ? { retryHopIds: opts.retryHopIds } : {}),
      campaignId: lock.ok ? lock.holder.campaignId : undefined,
      unattended: Boolean(opts.unattended || isHibernating()),
      onEvent: (ev) => bridgeEvent(ev, opts.laneRoot, opts.send, opts.publishActivity, opts.turnId),
    });
  } catch (e) {
    if (lockBeat) clearInterval(lockBeat);
    if (lock.ok) lock.release();
    if (opts.publishActivity && campaignId) publishVisibleStage({...scope, stage:'outcome', status:'blocked', summary:'Walk refused.', tags:['SOURCE']});
    const msg = `the plan in '${opts.slug}' is invalid — the walk is refused: ${e instanceof Error ? e.message : String(e)}`;
    opts.send?.({ type: 'walk_summary', completed: 0, total: 0, parked: null, msg, ts: new Date().toISOString() });
    return { walked: false, reason: 'plan-invalid', completed: 0, total: 0, parked: null, summaryLine: msg };
  }
  // The walk itself is done — release the lane NOW (the summary/verdict below
  // must not hold the lock: they are narration, not a campaign).
  if (lockBeat) clearInterval(lockBeat);
  if (lock.ok) lock.release();
  const totalHops = planHopCount(plan);
  // W-S PLAN-SCOPED TRUTH: the counts answer THIS plan — completed ids
  // from retired plans never inflate the number (the "12/5" hybrid).
  const completed = result.completed.filter((id) => planIds.has(id)).length;
  const parked = result.parked ? { hopId: result.parked.hopId, reason: result.parked.reason } : null;
  publishHopEvent({
    type: 'campaign_end',
    campaignId: campaignId ?? null,
    project: opts.slug,
    lane: opts.laneRoot,
    total: totalHops,
    completed,
    reason: parked?.reason ?? null,
  });
  // v0.1.52 — the outcome block. Honest: a parked campaign never reads "done".
  if (opts.publishActivity && campaignId) {
    const done = completed === totalHops && totalHops > 0 && !parked;
    publishVisibleStage({
      ...scope,
      stage: 'outcome',
      status: done ? 'done' : 'blocked',
      summary: `Walk ${done ? 'complete' : parked ? 'parked' : 'incomplete'}: ${completed}/${totalHops} hops completed.`,
      tags: ['MEASURED', 'SOURCE'],
    });
  }
  try { refreshMissionBenchmarks(); } catch { /* private benchmark snapshots never block a walk */ }
  // W-D3: the parked summary carries the projected remaining time — the
  // tasks sheet's critical-path model over the same lane artifacts.
  let projectedRemainingMs: number | undefined;
  try {
    const { buildTasksSheet } = await import('../tasks-sheet');
    projectedRemainingMs = buildTasksSheet({ lane: opts.laneRoot }).stats.projectedRemainingMs || undefined;
  } catch { /* the projection never breaks the summary */ }

  // W-D6 (v0.0.6 MISSION-CONTROL-TRUE): ATLAS THE ORCHESTRATOR, the missing
  // half of W2-1 — on a PARK, the orchestrator lane gets the failure context
  // and produces a bounded verification verdict (what failed, the likely
  // cause, the resume recommendation). Deterministic checks stay first and
  // free; this fires ONLY on park (rare, bounded — one Atlas call, never on
  // healthy walks). Non-fatal by contract: a verdict failure never touches
  // the summary.
  let atlasVerdict: string | null = null;
  let atlasFinding: import('@/lib/atlas-patrol').PatrolFinding | null = null;
  if (parked) {
    // v0.0.88 — THE VERDICT IS DETERMINISTIC AND INSTANT. The old call was a
    // full hop dispatch raced against 120s; it always timed out in a heavy
    // campaign and the dispatcher kept running in the background (a leak).
    // The patrol already reads the state/telemetry/lanes and names the action.
    try {
      const report = patrolLane(opts.laneRoot);
      atlasFinding = report.parked[0] ?? report.stuck[0] ?? null;
      atlasVerdict = atlasFinding
        ? `${atlasFinding.verdict.toUpperCase()} (${atlasFinding.failureClass}) — ${atlasFinding.recommendation}`
        : report.summary;
      try {
        writeFileSync(
          join(opts.laneRoot, '.olympus-atlas-verdict.md'),
          `# Atlas verification verdict — ${new Date().toISOString()}\n\n${report.summary}\n\n` +
            (atlasFinding ? `- hop: ${atlasFinding.hopId}\n- class: ${atlasFinding.failureClass}\n- lane: ${atlasFinding.lane ?? 'unknown'}\n- next: ${atlasFinding.nextLane ?? 'none'}\n- verdict: ${atlasFinding.verdict}\n- action: ${atlasFinding.recommendation}\n` : '') + '\n',
          'utf-8',
        );
      } catch { /* the file is best-effort */ }
      opts.send?.({ type: 'atlas_verdict', msg: atlasVerdict, parked, finding: atlasFinding, ts: new Date().toISOString() });
      // Deep think is opt-in and NEVER blocks the summary.
      if (process.env.OLYMPUS_ATLAS_DEEP === '1' && atlasFinding) {
        void import('@/lib/atlas-patrol').then(({ askAtlas: deep }) => deep(opts.laneRoot, atlasFinding!)).catch(() => { /* optional */ });
      }
    } catch { /* the verdict never breaks the summary */ }
  }

  const summaryLine = [
    buildWalkSummaryLine({ completed, total: totalHops, parked, laneRoot: opts.laneRoot, slug: opts.slug, projectedRemainingMs }),
    atlasVerdict ? ` Atlas verdict: ${atlasVerdict.split('\n')[0].slice(0, 160)}…` : '',
  ].join('');
  opts.send?.({ type: 'walk_summary', completed, total: totalHops, parked, msg: summaryLine, ts: new Date().toISOString() });

  // #DESIGN-INTELLIGENCE D3: THE SELF-CORRECTION LOOP — when the walk
  // parks on a design-review hop (score < threshold), the machine reads
  // the review's fixInstructions and generates targeted fix hops. This is
  // the anti-AI-slop mechanism: the machine CRITIQUES its own output and
  // REPAIRS it. Max 2 design iterations (the third parks honest for the
  // human's judgment).
  if (parked && parked.reason === 'verify-failed' && parked.hopId.includes('design-review')) {
    const reviewPath = join(opts.laneRoot, 'design-review.json');
    try {
      const review = JSON.parse(readFileSync(reviewPath, 'utf-8'));
      if (Array.isArray(review.fixInstructions) && review.fixInstructions.length > 0 && (review._designIterations || 0) < 2) {
        // v0.1.0 — THE REPAIR KEEPS THE PROJECT'S OWN GATE. The old repair
        // re-review hardcoded 7, so an 8-floor project accepted 7.8 on the
        // second pass (the AIME "7.8 vs 8.88" specimen). Read the parked
        // gate's threshold; fall back to the review's floor, then 7.
        let gateThreshold = 7;
        try {
          const planOnDisk = JSON.parse(readFileSync(join(opts.laneRoot, DISPATCH_PLAN_FILENAME), 'utf-8'));
          const parkedHop = (planOnDisk?.hops ?? []).find((h: any) => String(h?.id) === String(parked.hopId));
          const spec = (parkedHop?.verify?.checks ?? []).find((c: string) => String(c).startsWith('design-score:'));
          if (spec) {
            const n = Number.parseFloat(String(spec).slice('design-score:'.length));
            if (Number.isFinite(n)) gateThreshold = n;
          }
        } catch { /* the review floor below is the fallback */ }
        if (typeof review.floor === 'number' && Number.isFinite(review.floor)) gateThreshold = review.floor;
        const iterations = (review._designIterations || 0) + 1;
        const fixHops = review.fixInstructions.slice(0, 5).map((fix: string, i: number) => ({
          id: `design-fix-${iterations}-${i + 1}`,
          god: 'athena',
          prompt: `DESIGN FIX (iteration ${iterations}): ${fix}. Read the current file(s), apply the fix, write back. The design tokens are in globals.css — respect them.`,
          artifacts: [],
          verify: { review: 'deterministic', checks: [] },
          budgetTokens: 4096,
        }));
        // Append the fix hops + a re-review hop to the plan
        const planObj = JSON.parse(readFileSync(join(opts.laneRoot, DISPATCH_PLAN_FILENAME), 'utf-8')) as { hops: Array<Record<string, unknown>> };
        const completedIds = new Set(result.completed);
        planObj.hops = planObj.hops.filter((h) => !completedIds.has(h.id as string));
        planObj.hops.push(...fixHops);
        planObj.hops.push({
          id: `design-review-${iterations}`,
          god: 'athena',
          prompt: `DESIGN REVIEW (iteration ${iterations}): Re-read the key components and re-score. Write design-review.json with the SAME structure (scores, overall, issues, fixInstructions) plus floor:${gateThreshold}, target:${gateThreshold + 1}, reviewedAt (ISO date). The gate is ${gateThreshold}; a score below it is a real fail.`,
          artifacts: ['design-review.json'],
          verify: { review: 'deterministic', checks: ['file-exists:design-review.json', `design-score:${gateThreshold}`] },
          budgetTokens: 4096,
        });
        review._designIterations = iterations;
        writeFileSync(reviewPath, JSON.stringify(review, null, 2));
        writeFileSync(join(opts.laneRoot, DISPATCH_PLAN_FILENAME), JSON.stringify(planObj, null, 2));
        // Clear the parked hop state so the resume picks up the fix hops
        saveHopState(opts.laneRoot, {
          version: 1,
          completed: [...completedIds].filter((id) => id !== parked.hopId),
          parked: null,
          updatedAt: new Date().toISOString(),
        });
        opts.send?.({ type: 'log', msg: `Design review failed (score ${review.overall} < ${gateThreshold}) — self-correcting with ${fixHops.length} fix hops (iteration ${iterations} of 2, gate ${gateThreshold}).`, ts: new Date().toISOString() });
        // Recurse: walk the fix hops + re-review
        const fixResult = await maybeWalkThePlan({ ...opts, expectPlan: true });
        return fixResult;
      }
    } catch { /* the self-correction never breaks the summary */ }
  }

  // #QA-REPAIR (v0.0.98-9.1): A FAILED QA GATE SCHEDULES A REPAIR, NEVER A
  // BLIND RE-RUN. The qa-glow-local specimen re-ran the same 7-check prompt
  // 15 times while the evidence named the upstream defect. The repair is
  // bounded to 2 cycles; after that the hop is BLOCKED and the campaign
  // stops with the evidence.
  const parkedDetail: any = result.parked ?? null;
  if (parkedDetail
    && (String(parkedDetail.reason ?? '') === 'verify-failed'
      || String(parkedDetail.failureClass ?? parkedDetail.errorClass ?? '') === 'tool-budget'
      || String(parkedDetail.reason ?? '').startsWith('dispatch-failed:tool-budget'))) {
    try {
      const planOnDisk = JSON.parse(sanitizePlanJson(readFileSync(planPath, 'utf-8'))) as any;
      const qaHop = Array.isArray(planOnDisk?.hops)
        ? planOnDisk.hops.find((h: any) => String(h?.id) === String(parkedDetail.hopId))
        : null;
      if (qaHop && isVerificationHop(qaHop)) {
        const outcome = planQaRepair({
          laneRoot: opts.laneRoot,
          plan: planOnDisk,
          qaHop,
          failureClass: String(parkedDetail.failureClass ?? parkedDetail.errorClass ?? (parkedDetail.reason === 'verify-failed' ? 'verify-failed' : 'tool-budget')),
          error: parkedDetail.error ?? null,
        });
        if (outcome.status === 'repaired') {
          // The plan is a NEW generation: the loop count for the QA hop starts
          // fresh, because the upstream evidence changed. The repair counter
          // (not the loop guard) is the 2-cycle cap.
          try { clearLoopHop(opts.laneRoot, parkedDetail.hopId); } catch { /* evidence */ }
          opts.send?.({ type: 'log', msg: `[VERIFY REPAIR] ${outcome.reason}`, ts: new Date().toISOString() });
          try {
            appendActivity({
              god: 'atlas', action: 'recovery', project: opts.slug,
              msg: `QA repair scheduled: ${outcome.reason}`,
              meta: { kind: 'qa-repair', hop: parkedDetail.hopId, fix: outcome.fixHop?.id ?? null, cycle: outcome.cycles ?? null, generation: outcome.generation ?? null, lane: opts.laneRoot },
            });
          } catch { /* best effort */ }
          return maybeWalkThePlan({ ...opts, expectPlan: true });
        }
        if (outcome.status === 'blocked') {
          const generation = Number(planOnDisk?.generation ?? 1);
          blockLoopHop(opts.laneRoot, parkedDetail.hopId, generation, String(parkedDetail.failureClass ?? 'verify-failed'), 2);
          opts.send?.({ type: 'log', msg: `[VERIFY REPAIR] ${outcome.reason} — blocked; no auto-resume.`, ts: new Date().toISOString() });
          try {
            appendActivity({
              god: 'atlas', action: 'needs-user', project: opts.slug,
              msg: `QA gate stopped: ${outcome.reason}`,
              meta: { kind: 'qa-repair-blocked', hop: parkedDetail.hopId, cycle: outcome.cycles ?? null, lane: opts.laneRoot },
            });
          } catch { /* best effort */ }
        } else {
          opts.send?.({ type: 'log', msg: `[VERIFY REPAIR] ${outcome.reason}`, ts: new Date().toISOString() });
        }
      }
    } catch { /* the repair never breaks the summary */ }
  }

  // #211 OVERNIGHT AUTO-QUEUE: the unattended campaign never waits for a
  // morning click. A park auto-resumes within the bounded budget (each
  // resume is a fresh walk call — the walker isolates every hop in its own
  // session, so the next wave starts with a clean window); when the
  // campaign finally settles, the morning digest lands in the lane and one
  // live.jsonl row per wave records the night durably.
  if (unattendedLane) {
    const attempt = opts.overnightAttempt ?? 0;
    // v0.0.98-9.1 — THE SAME-HOP LOOP BREAKER. A new campaign id must never
    // reset a hop's failure memory. Seed from the telemetry for the live
    // specimen; if blocked, do NOT auto-resume; the digest/decision names it.
    const nightPlan = autoResumeWindow ? autonomyWindow : null;
    // v0.0.59 — the night contract is bounded by the WINDOW, not a flat 12.
    // "Keep working alone until 08:00" must survive more than 12 parks; each
    // resume is ~2 minutes of backoff + walk, so the cap derives from the
    // plan's remaining time (still hard-capped at 120 attempts).
    const planLeftMs = nightPlan ? Date.parse(nightPlan.until) - Date.now() : 0;
    const planAttempts = planLeftMs > 0
      ? Math.min(120, Math.max(12, Math.ceil(planLeftMs / 120_000)))
      : 12;
    const maxAttempts = nightPlan?.autoResume ? planAttempts : Math.max(0, Number(process.env.OLYMPUS_OVERNIGHT_RESUME_ATTEMPTS ?? 12));
    const loopGeneration = Number((plan as any)?.generation ?? 1);
    try { seedLoopGuardFromTelemetry(opts.laneRoot, loopGeneration, (plan as any)?.createdAt); } catch { /* evidence */ }
    const blocked = (() => { try { return blockedLoopHops(opts.laneRoot, loopGeneration); } catch { return []; } })();
    if (blocked.length > 0) {
      // v0.0.98-10 — the walker already claimed the one event for this hop;
      // the post-run only appends when it is the first witness (a resume that
      // found a pre-existing guard file). Repeated walks stay silent.
      const fresh = blocked.filter((b) => {
        try { return markLoopNotified(opts.laneRoot, b.hopId, loopGeneration); } catch { return false; }
      });
      const names = blocked.map((b) => `${b.hopId} (${b.entry.failures}× ${b.entry.lastClass ?? 'unknown'})`).join(', ');
      if (fresh.length > 0) {
        opts.send?.({ type: 'log', msg: `[LOOP GUARD] ${names} — the same hop already failed twice in gen ${loopGeneration}; no auto-resume. Fix the upstream or create a new generation, then Continue.`, ts: new Date().toISOString() });
        try {
          appendActivity({
            god: 'atlas', action: 'needs-user', project: opts.slug,
            msg: `Atlas stopped the loop: ${names}. The verification evidence names the upstream fix; a new generation resets the count.`,
            meta: { kind: 'loop-guard', generation: loopGeneration, hops: blocked.map((b) => b.hopId), lane: opts.laneRoot },
          });
        } catch { /* best effort */ }
      }
    } else if (parked && attempt < maxAttempts) {
      // v0.0.98 — a blocked gate is a derived state: recover the quarantined
      // dependencies it names, then resume. The old path asked the user and
      // the next resume re-ran the blocked gate forever.
      if (String(parked.reason).startsWith('blocked') || (parked as any).failureClass === 'blocked-dependencies') {
        const blockedPlan = JSON.parse(sanitizePlanJson(readFileSync(planPath, 'utf-8')));
        const dep = recoverBlockedDependencies(opts.laneRoot, blockedPlan);
        if (dep.ids.length > 0) {
          opts.send?.({ type: 'log', msg: `[ATLAS] blocked gate '${parked.hopId}' — recovering ${dep.ids.length} quarantined dependency(ies): ${dep.ids.join(', ')}.`, ts: new Date().toISOString() });
          if (dep.waitMs > 0) {
            const wait = Math.min(6 * 3600_000, dep.waitMs);
            opts.send?.({ type: 'log', msg: `[ATLAS] waiting ${Math.round(wait / 60_000)} min for the GO quota reset before retrying the dependencies.`, ts: new Date().toISOString() });
            if (!opts.unattended) return { walked: false, completed: 0, total: 0, reason: 'waiting for the GO quota reset', summaryLine: `WAITING — GO reset in ${Math.round(wait / 60_000)} min` } as any;
            await new Promise((r) => setTimeout(r, wait));
          }
          return maybeWalkThePlan({ ...opts, unattended: true, overnightAttempt: attempt + 1, keepQuarantine: true, retryHopIds: dep.ids });
        }
      }
      // v0.0.88 — ATLAS RECOVERS, NOT A BLIND RE-RUN. The old block re-ran the
      // same hop/lane/prompt three times and produced three identical parks.
      opts.send?.({ type: 'log', msg: `[OVERNIGHT] wave parked at '${parked.hopId}' (${parked.reason}) — Atlas is deciding the recovery (${attempt + 1}/${maxAttempts}).`, ts: new Date().toISOString() });
      const report = patrolLane(opts.laneRoot);
      const finding = report.parked[0] ?? report.stuck[0] ?? null;
      if (!finding) {
        opts.send?.({ type: 'log', msg: `[ATLAS] parked at '${parked.hopId}', but no patrol finding was readable — stopping instead of a blind retry.`, ts: new Date().toISOString() });
      } else {
        const decision = decideRecovery(opts.laneRoot, finding);
        if (decision.action === 'stop') {
          opts.send?.({ type: 'log', msg: `[ATLAS] ${decision.message} — the walk stops here; the user has the evidence.`, ts: new Date().toISOString() });
          try {
            appendActivity({
              god: 'atlas', action: 'needs-user', project: opts.slug,
              msg: `Atlas needs the user: ${decision.message}`,
              meta: { kind: 'recovery-stop', hop: finding.hopId, failureClass: finding.failureClass, lane: opts.laneRoot },
            });
          } catch { /* best effort */ }
        } else {
          applyRecovery(opts.laneRoot, finding, decision);
          // The night-log contract survives the new recovery engine: one
          // explicit overnight-resume row per retry (the digest reads it).
          try {
            appendActivity({
              god: 'atlas', action: 'milestone', project: opts.slug,
              msg: `[OVERNIGHT] auto-resume ${attempt + 1}/${maxAttempts} — ${decision.message}`,
              meta: { kind: 'overnight-resume', hop: finding.hopId, reason: finding.failureClass, attempt: attempt + 1, lane: opts.laneRoot },
            });
          } catch { /* night log best-effort */ }
          const envDelay = Number(process.env.OLYMPUS_OVERNIGHT_RESUME_DELAY_MS);
          const delayMs = Math.max(0, Number.isFinite(envDelay) ? envDelay : decision.delayMs);
          opts.send?.({ type: 'log', msg: `[ATLAS] ${decision.message} — resuming${delayMs ? ` in ${Math.round(delayMs / 1000)}s` : ''} (${attempt + 1}/${maxAttempts}).`, ts: new Date().toISOString() });
          if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
          return maybeWalkThePlan({ ...opts, unattended: true, overnightAttempt: attempt + 1, keepQuarantine: true, retryParkedHop: true });
        }
      }
    }
    try {
      const planOnDisk = JSON.parse(sanitizePlanJson(readFileSync(planPath, 'utf-8')));
      const rows = readHopTelemetry(opts.laneRoot);
      const gate = listGates().filter((g) => g.targetFile === planPath).pop() ?? null;
      const stateOnDisk = loadHopState(opts.laneRoot);
      const digest = buildOvernightDigest({
        slug: opts.slug,
        laneRoot: opts.laneRoot,
        plan: planOnDisk,
        rows,
        state: stateOnDisk,
        parked,
        autoApproved: (gate?.userNote ?? '').includes('auto-approved'),
        // v0.0.98-9.1 — the digest must count the CAMPAIGN's recoveries, not
        // this call's local attempt (the AIME digest said 0 while the lane
        // had resumed across many campaign ids).
        resumeAttempts: Math.max(
          attempt,
          (() => {
            try {
              const campaign = stateOnDisk?.campaignId ?? null;
              return readRecoveryRows(opts.laneRoot)
                .filter((r) => r?.action === 'retry' && (!campaign || !r?.campaignId || r.campaignId === campaign))
                .length;
            } catch { return 0; }
          })(),
        ),
        startedAt: (() => {
          const created = Date.parse(String((planOnDisk as any)?.createdAt ?? ''));
          if (Number.isFinite(created)) return new Date(created).toISOString();
          return opts.turnStartedAt ? new Date(opts.turnStartedAt).toISOString() : rows[0]?.ts ?? new Date().toISOString();
        })(),
        finishedAt: new Date().toISOString(),
      });
      // v0.1.21 — the GLM-style file ledger: which files changed, with the
      // status and line delta, clickable in the terminal's campaign card.
      const files = collectCampaignFiles(opts.laneRoot);
      const fileSummary = summarizeCampaignFiles(files);
      const hygiene = collectRepoHygiene(opts.laneRoot);
      // v0.1.22 — predicted vs actual, both list value. The prediction prices
      // the plan's own budgets at the applied strategy's lanes; the actual
      // prices the telemetry rows' real tokens. Invoice unknown, always.
      const strategy = readStrategyState().strategy;
      const modelByGod = resolveStrategyGods(strategy, readGoPlan());
      const predicted = await forecastWalk((planOnDisk as any)?.hops ?? [], modelByGod);
      const actual = await actualWalkCost(rows.map((r: any) => ({
        lane: r?.lane ?? r?.model,
        tokensIn: r?.tokensIn,
        tokensOut: r?.tokensOut,
        ts: r?.ts,
      })));
      const costMarkdown = [
        '',
        '## Cost',
        '',
        `Forecast: ~${predicted.tokens.toLocaleString('en-US')} tokens · $${predicted.usd.toFixed(2)} list value`,
        `Actual: ${(actual.tokensIn + actual.tokensOut).toLocaleString('en-US')} tokens · $${actual.usd.toFixed(2)} list value${actual.unpricedRows ? ` · ${actual.unpricedRows} unpriced row(s)` : ''}`,
        '',
        `_${predicted.assumptions}. Actual is list value from telemetry; invoice unknown._`,
      ].join('\n');
      const digestWithFiles = `${digest}\n\n${renderFilesMarkdown(files)}${costMarkdown}\n`;
      const digestPath = writeOvernightDigest(opts.laneRoot, digestWithFiles);
      // v0.0.98 — the report lands in the chat even when the walk is detached.
      try {
        appendGodInbox('apollo', {
          role: 'system',
          source: 'system',
          status: 'done',
          text: `Campaign ${opts.slug}: ${completed}/${totalHops} completed${parked ? ` · parked at ${parked.hopId} (${parked.reason})` : ' · all waves green'}. ${fileSummary.total} file(s) changed — report: ${digestPath}. Open Live Preview to verify the served page.`,
          meta: {
            kind: 'campaign-report',
            slug: opts.slug,
            completed,
            total: totalHops,
            parked: parked?.hopId ?? null,
            report: digestPath,
            laneRoot: opts.laneRoot,
            files: files.slice(0, 200),
            fileSummary,
            hygiene,
            cost: { predicted: { tokens: predicted.tokens, usd: predicted.usd, assumptions: predicted.assumptions }, actual },
            preview: `/preview-window?slug=${encodeURIComponent(opts.slug)}`,
          },
        });
      } catch { /* the report file is the source of truth */ }
      for (const wave of buildWaveReports(planOnDisk, rows, stateOnDisk)) {
        try {
          appendActivity({
            god: 'atlas', action: 'milestone', project: opts.slug,
            msg: `[OVERNIGHT] wave ${wave.wave} ${wave.outcome} — ${wave.hops.filter((h) => h.status === 'completed').length}/${wave.hops.length} hops (${wave.gods}).`,
            meta: { kind: 'overnight-wave', wave: wave.wave, outcome: wave.outcome, gods: wave.gods, hops: wave.hops.map((h) => ({ id: h.id, god: h.god, status: h.status })), lane: opts.laneRoot },
          });
        } catch { /* one wave row never breaks the digest */ }
      }
      opts.send?.({ type: 'log', msg: `[OVERNIGHT] morning digest written: ${digestPath} — ${parked ? `campaign parked at '${parked.hopId}' after ${attempt} auto-resume(s)` : 'campaign complete, every wave GREEN'}.`, ts: new Date().toISOString() });
    } catch { /* the digest never breaks the walk */ }
  }

  // #DESIGN-INTELLIGENCE: THE RESIDUE CLEANUP — after a FULLY COMPLETED
  // walk the machine used to DELETE `.opencode`, `opencode.json` and
  // `opencode.demigods.json` from the lane. v0.0.29: that is the lane's
  // CONFIGURATION, not residue — deleting it forced the next run to
  // re-copy the root config and silently reset every per-lane MCP choice
  // (playwright/nakkas ON, git OFF → back to the root defaults). The
  // deliverable purity is already guaranteed by `.gitignore` below; the
  // files stay on disk and out of git.
  if (!parked && completed === totalHops) {
    // Ensure .gitignore covers the machine's runtime files
    const gitignorePath = join(opts.laneRoot, '.gitignore');
    const gitignoreEntries = ['.olympus-*', 'design-review.json', 'worklog/', '.opencode', 'opencode.json', 'opencode.demigods.json', 'node_modules/', '.next/', 'tsconfig.tsbuildinfo'];
    try {
      let existing = '';
      if (existsSync(gitignorePath)) existing = readFileSync(gitignorePath, 'utf-8');
      const missing = gitignoreEntries.filter((e) => !existing.includes(e));
      if (missing.length > 0) writeFileSync(gitignorePath, existing + (existing && !existing.endsWith('\n') ? '\n' : '') + missing.join('\n') + '\n');
    } catch { /* never breaks the walk */ }
  }

  return { walked: true, completed, total: totalHops, parked, summaryLine };
}

// ─── #120 (B6c): the terminal answers resolve the SAME gate ──────────────────

/**
 * UAT-3-FIX (A2): the regex matches at the START of the text — so the
 * choice button labels ("s — approve the walk") match exactly like a
 * bare "s". The old exact-word Set missed every multi-word approval.
 */
const APPROVE_RE = /^(s\b|sim\b|y\b|yes\b|ok\b|approve\b|aprovar\b|aprovado\b|aprovada\b|seguir\b|continua[r]?\b|start\b|go\b)/i;
const ABORT_RE = /^(n\b|nao\b|não\b|no\b|abort\b|abortar\b|parar\b|stop\b|cancela[r]?\b)/i;

export interface PlanWalkAnswerResolution {
  gateId: string;
  decision: 'approve' | 'abort';
  planPath: string;
  approvalPrompt: string;
}

/**
 * #120 + UAT-3-FIX (A2/A4): 's'/'n' typed in the terminal (PT-BR included)
 * resolves the SAME HITL gate the Pantheon toast shows — one state, no
 * bifurcation. The regex matches at the START of the text, so the choice
 * button labels match.
 *
 * #UAT3-A4: when no PENDING gate exists but a plan-walk gate was ALREADY
 * RESOLVED as approve (typically by the Pantheon toast — which resolves
 * but never walks, the 18:12:49 design gap), this ALSO returns the
 * resolution — the gateAnswerStream then walks the plan the Pantheon
 * left dangling. A 10-minute freshness window prevents old approved
 * gates from hijacking every future "s" message.
 */
export function resolvePlanWalkAnswer(text: string): PlanWalkAnswerResolution | null {
  const t = (text || '').trim().toLowerCase();
  if (!t) return null;

  const isApprove = APPROVE_RE.test(t);
  const isAbort = ABORT_RE.test(t);
  if (!isApprove && !isAbort) return null;
  const decision: 'approve' | 'abort' = isApprove ? 'approve' : 'abort';

  // Path 1: a PENDING gate — resolve it and return (the normal case).
  const pending = getPendingGates().filter((g) => g.phase === PLAN_WALK_PHASE);
  if (pending.length > 0) {
    const resolved = resolveGate(pending[0].id, decision);
    if (!resolved) return null;
    return { gateId: resolved.id, decision, planPath: resolved.targetFile ?? '', approvalPrompt: resolved.approvalPrompt };
  }

  // #UAT3-A4: Path 2 — no PENDING gate, but an APPROVED one exists (the
  // Pantheon resolved it but nobody walked). Return it so the
  // gateAnswerStream walks the plan the Pantheon left dangling.
  const all = listGates().filter((g) => g.phase === PLAN_WALK_PHASE && g.decision === 'approve' && g.targetFile);
  const lastResolved = all.length > 0 ? all[all.length - 1] : null;
  if (lastResolved) {
    const decidedAtMs = lastResolved.decidedAt ? new Date(lastResolved.decidedAt).getTime() : 0;
    const FRESH_WINDOW_MS = 10 * 60_000; // 10 minutes
    if (Date.now() - decidedAtMs < FRESH_WINDOW_MS) {
      return { gateId: lastResolved.id, decision: 'approve', planPath: lastResolved.targetFile ?? '', approvalPrompt: lastResolved.approvalPrompt };
    }
  }

  return null;
}
