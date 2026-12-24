/**
 * global-operations.ts — v0.2.10: deterministic operational commands for
 * Apollo Global. An approval or a running/status question is state, never a
 * model prompt. Recovery is explicit, backed up and validates artifacts before
 * trusting an interrupted hop.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { clearPaused, isPaused, pauseReason } from './atlas-pause';
import { EXECUTOR } from './phase-routing';
import { WALK_LOCK_STALE_MS, readWalkLock } from './hop-runtime/walk-lock';
import { loadHopState, saveHopState, type HopStateFile } from './hop-runtime/hop-state';
import { readSupervisor } from './hop-runtime/supervisor';
import { verifyHopDeterministic } from './hop-runtime/verify';
import type { PlanHop } from './hop-runtime/plan-schema';

export type GlobalOperation = { kind: 'resume' } | { kind: 'status' } | { kind: 'create-project'; name: string };

function norm(value: string): string {
  return String(value || '')
    .normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/\s+/g, ' ').trim().toLowerCase();
}

/** Operational commands are short, unambiguous utterances — never a task
 *  prompt. A long prompt can contain "como", "projetos" and "em execução" in
 *  different sentences; matching those across a 7 KiB prompt swallowed the
 *  whole task into a local status summary. */
const OPERATIONAL_MAX_CHARS = 240;

/** Recognise only unambiguous operational commands; real tasks go to Apollo. */
export function parseGlobalOperation(text: string): GlobalOperation | null {
  const clean = norm(text);
  if (!clean) return null;
  if (/^\/?(?:status|resumo|briefing)[?.!]*$/.test(clean)) return { kind: 'status' };
  const create = String(text || '').trim().match(/^(?:(?:criar|create)\s+(?:(?:um|uma|a|an|new)\s+)?(?:novo\s+|new\s+)?(?:projeto|project)\s+(?:chamado\s+|named\s+|called\s+)?)(.+)$/i);
  if (create && create[1]?.trim()) {
    const name = create[1].trim().replace(/^["'“”]+|["'“”]+$/g, '').replace(/[.!?]+$/g, '').trim();
    if (name && name.length <= 80) return { kind: 'create-project', name };
  }
  const short = clean.length <= OPERATIONAL_MAX_CHARS;
  if (short && (
    /\b(?:quais|que|como)\b.*\b(?:projetos?|campanhas?)\b.*\b(?:running|rodando|executando|em execucao|ativos?|andamento|progresso)\b/.test(clean)
    || /^(?:mostre|me diga|informe|liste|ver|veja)\b.*\b(?:running|rodando|executando|em execucao)\b/.test(clean)
  )) return { kind: 'status' };
  // v0.2.14 — approval utterances: "Aprovado, desenvolva um de cada vez",
  // "Autorizo a sessão e a execução deste plano", "Pode executar", "Siga".
  // The lead must be an approval, so a real task such as "Implemente o painel
  // de faturas e rode os testes" still goes to Apollo.
  if (short && /^(?:(?:plano\s+)?aprovad[oa]|autorizad[oa])[.!]*$/.test(clean)) return { kind: 'resume' };
  const approvalLead = /^(?:(?:plano\s+)?aprovad[oa]\b|autoriz\w*\b|pode\s+(?:executar|continuar|desenvolver|seguir|ir|rodar|come[cç]ar)\b|ok[,!. ]+(?:pode\s+)?(?:executar|continuar|desenvolver|seguir)\b)/;
  const approvalAction = /\b(?:execu\w*|continu\w*|rod\w*|retom\w*|start|run|resume|go|desenvolv\w*|implement\w*|prossig\w*|sig\w*|fa[cç]a|faz\w*|trabalh\w*)\b/;
  if (short && approvalLead.test(clean) && approvalAction.test(clean)) return { kind: 'resume' };
  if (short && /^(?:siga|prossiga|pode seguir|pode ir)[.!]*$/.test(clean)) return { kind: 'resume' };
  if (short && /^(?:execute|executar|rode|rodar|continue|continuar|retome|retomar|resume|run|start)\b/.test(clean)
    && (/\b(?:em serie|todos?|todas?|plano|campanh\w*|projetos?|restantes?)\b/.test(clean)
      || /^(?:execute agora|continue agora|retome agora|execute o plano)[.!]*$/.test(clean))) return { kind: 'resume' };
  return null;
}

/** A Global history row shape needed to find pending approvals. */
export interface GlobalHistoryRow {
  role?: string;
  status?: string;
  targets?: string[];
  ts?: string;
}

/**
 * v0.2.14 — projects whose latest Apollo turn is `attention`. An approval
 * ("Aprovado, desenvolva...") must continue those turns instead of creating a
 * brand-new plan prompt. Chronological history; a later answered/blocked row
 * clears the pending approval for that project.
 */
export function pendingAttentionProjects(rows: GlobalHistoryRow[]): string[] {
  const latest = new Map<string, { status: string; ts: string }>();
  for (const row of rows) {
    if (row.role !== 'apollo' || !row.status) continue;
    const slug = row.targets?.[0];
    if (!slug) continue;
    latest.set(slug, { status: row.status, ts: String(row.ts || '') });
  }
  return [...latest.entries()]
    .filter(([, value]) => value.status === 'attention')
    .sort((a, b) => a[1].ts.localeCompare(b[1].ts))
    .map(([slug]) => slug);
}

/**
 * v0.2.14 — resume target selection: explicit selection/mention wins, then
 * pending `attention` turns, then campaigns that still have work on disk.
 */
export function selectResumeTargets(opts: {
  explicitTargets: string[] | null;
  attention: string[];
  pendingCampaigns: string[];
}): string[] {
  const unique = (list: string[]) => [...new Set(list.filter((s): s is string => typeof s === 'string' && !!s))];
  if (opts.explicitTargets && opts.explicitTargets.length) return unique(opts.explicitTargets);
  const attention = unique(opts.attention);
  if (attention.length) return attention;
  return unique(opts.pendingCampaigns);
}

/** Apply an explicit queue order without dropping or duplicating targets. */
export function orderResumeTargets(targets: string[], order?: unknown): string[] {
  const wanted = [...new Set(targets.filter((s): s is string => typeof s === 'string' && !!s))];
  if (!Array.isArray(order)) return wanted;
  const set = new Set(wanted);
  const ordered: string[] = [];
  for (const value of order) {
    const slug = typeof value === 'string' ? value.trim() : '';
    if (set.has(slug) && !ordered.includes(slug)) ordered.push(slug);
  }
  for (const slug of wanted) if (!ordered.includes(slug)) ordered.push(slug);
  return ordered;
}

function homeDir(): string {
  return process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}

/** Durable user-approved project order; only an explicit order updates it. */
export function readGlobalOrder(): string[] {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(homeDir(), 'global-order.json'), 'utf-8'));
    return Array.isArray(raw?.order) ? raw.order.filter((s: unknown): s is string => typeof s === 'string' && !!s) : [];
  } catch { return []; }
}

export function saveGlobalOrder(order: unknown): string[] {
  if (!Array.isArray(order)) return readGlobalOrder();
  const clean = [...new Set(order.filter((s): s is string => typeof s === 'string' && !!s.trim()).map((s) => s.trim()))].slice(0, 64);
  if (!clean.length) return readGlobalOrder();
  try {
    const target = path.join(homeDir(), 'global-order.json');
    fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
    fs.writeFileSync(target, JSON.stringify({ order: clean, updatedAt: new Date().toISOString() }, null, 2) + '\n', { mode: 0o600 });
  } catch { /* the order still applies to this request */ }
  return clean;
}

function backupRecovery(slug: string, laneRoot: string, now: number): string {
  const dst = path.join(homeDir(), 'recovery-0.2.10', `${new Date(now).toISOString().replace(/[:.]/g, '-')}-${slug}`);
  fs.mkdirSync(dst, { recursive: true, mode: 0o700 });
  for (const name of ['dispatch-plan.json', '.olympus-hop-state.json', '.olympus-hop-overrides.json', '.olympus-walk.lock']) {
    const src = path.join(laneRoot, name);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(dst, name));
  }
  const pause = path.join(homeDir(), 'atlas-paused.json');
  if (fs.existsSync(pause)) fs.copyFileSync(pause, path.join(dst, 'atlas-paused.json'));
  return dst;
}

const STATIC_CHECK = /^(?:file-exists:|file-contains:|file-omits:)/;

/** Keep the useful recovery rules but remove the retired training lane from prose. */
export function sanitizeExecutorDirective(text: string): string {
  return String(text)
    .replace(/CONTINGENCY LANE\s*[—:-]\s*opencode-go\/subq-savant-1\.4-free[^.\n]*\.?/gi,
      'APPROVED EXECUTOR — resolved by current OLYMPUS policy (Astra/Sol/Cloudflare budget-gated).')
    .replace(/opencode-go\/subq-savant-1\.4-free/gi, 'current OLYMPUS policy lane')
    .replace(/subq-savant-1\.4-free/gi, 'current OLYMPUS policy lane')
    .replace(/\(free long-context\)/gi, '(policy-resolved lane)')
    .replace(/free long-context reasoning lane/gi, 'policy-resolved reasoning lane');
}

function freshArtifactProof(hop: PlanHop, laneRoot: string, startedAt: string, now: number): { ok: boolean; reason: string } {
  const checks = (hop.verify?.checks ?? []).filter((c): c is string => typeof c === 'string');
  // Running builds/tests here would duplicate the walker's heavy work. Only
  // static, zero-token proof may rescue an interrupted hop.
  if (checks.some((c) => !STATIC_CHECK.test(c))) return { ok: false, reason: 'dynamic verification — walker must verify' };
  const started = Date.parse(startedAt);
  if (!Number.isFinite(started)) return { ok: false, reason: 'missing start time' };
  const artifacts = Array.isArray(hop.artifacts) ? hop.artifacts : [];
  if (!artifacts.length) return { ok: false, reason: 'no declared artifacts' };
  let fresh = false;
  for (const rel of artifacts) {
    const abs = path.resolve(laneRoot, rel);
    const root = path.resolve(laneRoot) + path.sep;
    if (!abs.startsWith(root)) return { ok: false, reason: 'artifact escapes lane' };
    try {
      const stat = fs.statSync(abs);
      if (!stat.isFile() || stat.size <= 0) return { ok: false, reason: `artifact empty: ${rel}` };
      // One second tolerates timestamp truncation in JSON (milliseconds).
      if (stat.mtimeMs >= started - 1_000 && stat.mtimeMs <= now + 60_000) fresh = true;
    } catch { return { ok: false, reason: `artifact missing: ${rel}` }; }
  }
  if (!fresh) return { ok: false, reason: 'artifacts predate this hop' };
  const verified = verifyHopDeterministic(hop, laneRoot);
  if (!verified.ok) {
    const failed = verified.checks.filter((c) => !c.ok).map((c) => c.check).slice(0, 3).join(', ');
    return { ok: false, reason: `verify failed: ${failed}` };
  }
  return { ok: true, reason: 'fresh artifacts and static verification passed' };
}

export interface ResumePreparation {
  ok: boolean;
  reason?: string;
  clearedPause: boolean;
  lockRemoved: boolean;
  completedFromArtifacts: string[];
  droppedInFlight: string[];
  overridesUpdated: number;
  backupDir?: string;
}

/**
 * Prepare a paused/interrupted campaign for an explicitly approved resume.
 * Never touches a live lock or a deliberate user pause.
 */
export function prepareApprovedResume(opts: { slug: string; laneRoot: string; now?: number }): ResumePreparation {
  const { slug, laneRoot } = opts;
  const now = opts.now ?? Date.now();
  const base: ResumePreparation = {
    ok: false, clearedPause: false, lockRemoved: false,
    completedFromArtifacts: [], droppedInFlight: [], overridesUpdated: 0,
  };
  const planPath = path.join(laneRoot, 'dispatch-plan.json');
  if (!fs.existsSync(planPath)) return { ...base, reason: 'no dispatch-plan.json' };
  let plan: any;
  try { plan = JSON.parse(fs.readFileSync(planPath, 'utf-8')); } catch { return { ...base, reason: 'dispatch-plan.json is unreadable' }; }
  const hops: PlanHop[] = Array.isArray(plan?.hops) ? plan.hops : [];
  if (!hops.length) return { ...base, reason: 'dispatch-plan.json has no hops' };
  // A staged next generation must receive the approved executor before the
  // walker applies it; otherwise its first hop would fall back to GO.
  let nextHops: PlanHop[] = [];
  try {
    const next = JSON.parse(fs.readFileSync(path.join(laneRoot, 'dispatch-plan.next.json'), 'utf-8'));
    if (Array.isArray(next?.hops)) nextHops = next.hops;
  } catch { /* no staged generation */ }

  if (readSupervisor(slug).alive || readWalkLock(laneRoot).alive) {
    return { ...base, reason: 'already-running: a live campaign owns this lane' };
  }
  const paused = isPaused(slug);
  if (paused) {
    const reason = pauseReason(slug) || 'paused';
    if (!/OLYMPUS closed/i.test(reason)) {
      return { ...base, reason: `paused-by-user: ${reason}` };
    }
  }

  const backupDir = backupRecovery(slug, laneRoot, now);

  // Remove only a provably dead lock. A malformed lock is removed only after
  // the normal stale TTL; a live lock was refused above.
  const lockPath = path.join(laneRoot, '.olympus-walk.lock');
  const lock = readWalkLock(laneRoot);
  let lockRemoved = false;
  try {
    if (fs.existsSync(lockPath)) {
      if (lock.holder && !lock.alive) {
        fs.unlinkSync(lockPath);
        lockRemoved = true;
      } else if (!lock.holder && now - fs.statSync(lockPath).mtimeMs > WALK_LOCK_STALE_MS) {
        fs.unlinkSync(lockPath);
        lockRemoved = true;
      }
    }
  } catch { /* a raced holder will be caught by the supervisor's atomic lock */ }

  let state: HopStateFile;
  try { state = loadHopState(laneRoot) ?? { version: 1, completed: [], parked: null, updatedAt: new Date(now).toISOString() }; }
  catch (e: any) { return { ...base, backupDir, lockRemoved, reason: e?.message || 'hop state unreadable' }; }

  const currentById = new Map(hops.map((h) => [h.id, h]));
  const byId = new Map([...hops, ...nextHops].map((h) => [h.id, h]));
  const completed = [...new Set(state.completed)];
  const completedFromArtifacts: string[] = [];
  const droppedInFlight: string[] = [];
  const keptInFlight: HopStateFile['inFlight'] = [];
  for (const entry of state.inFlight ?? []) {
    const hop = currentById.get(entry.hopId);
    if (!hop) { droppedInFlight.push(entry.hopId); continue; }
    const proof = freshArtifactProof(hop, laneRoot, entry.startedAt, now);
    if (proof.ok) {
      if (!completed.includes(hop.id)) completed.push(hop.id);
      completedFromArtifacts.push(hop.id);
      if (state.parked?.hopId === hop.id) state = { ...state, parked: null };
      if (state.parks && hop.id in state.parks) {
        const parks = { ...state.parks };
        delete parks[hop.id];
        state = { ...state, parks };
      }
    } else {
      droppedInFlight.push(hop.id);
    }
  }
  if (state.inFlight?.length || completedFromArtifacts.length) {
    state = { ...state, completed, inFlight: keptInFlight, updatedAt: new Date(now).toISOString() };
    saveHopState(laneRoot, state);
  }

  // v0.2.11 — NEVER force a provider lane. The v0.2.10 recovery rewrote every
  // pending hop to Cloudflare Workers AI, which is budget-gated and must not
  // be selected implicitly. Preserve explicit hop overrides (promptAppend,
  // toolBudget, reason, attempts) and only strip a retired or auto-forced lane
  // so the walker resolves it through current policy (Astra/Sol/free/CF).
  const pending = new Set([
    ...hops.filter((h) => !completed.includes(h.id)).map((h) => h.id),
    ...nextHops.filter((h) => !completed.includes(h.id)).map((h) => h.id),
  ]);
  const overridesFile = path.join(laneRoot, '.olympus-hop-overrides.json');
  let overrides: Record<string, any> = {};
  try {
    const parsed = JSON.parse(fs.readFileSync(overridesFile, 'utf-8'));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) overrides = parsed;
  } catch { /* none yet */ }
  let overridesUpdated = 0;
  const overrideIds = new Set<string>([...pending, ...Object.keys(overrides)]);
  for (const id of overrideIds) {
    const hop = byId.get(id);
    if (hop?.kind && hop.kind !== 'llm') continue;
    const prev = overrides[id];
    if (!prev || typeof prev !== 'object') continue;
    const prevLane = typeof prev.lane === 'string' ? prev.lane : '';
    const forcedExecutor = prevLane === EXECUTOR && /^v0\.2\.10 approved Cloudflare Workers AI executor/i.test(String(prev.reason || ''));
    const retiredLane = /subq-savant-1\.4-free|free long-context/i.test(prevLane);
    const shouldStripLane = forcedExecutor || retiredLane;
    const nextPrompt = typeof prev.promptAppend === 'string' ? sanitizeExecutorDirective(prev.promptAppend) : prev.promptAppend;
    if (!shouldStripLane && nextPrompt === prev.promptAppend) continue;
    const next: Record<string, any> = { ...prev };
    if (shouldStripLane) {
      delete next.lane;
      if (forcedExecutor) next.reason = 'v0.2.11: forced executor override removed; lane resolved by current policy';
    }
    if (typeof nextPrompt === 'string') next.promptAppend = nextPrompt;
    next.at = new Date(now).toISOString();
    overrides[id] = next;
    overridesUpdated++;
  }
  if (overridesUpdated > 0) {
    try { fs.writeFileSync(overridesFile, JSON.stringify(overrides, null, 2) + '\n'); }
    catch { return { ...base, backupDir, lockRemoved, completedFromArtifacts, droppedInFlight, reason: 'could not persist executor overrides' }; }
  }

  let clearedPause = false;
  if (paused) clearedPause = clearPaused(slug);
  return {
    ok: true, clearedPause, lockRemoved, completedFromArtifacts,
    droppedInFlight, overridesUpdated, backupDir,
  };
}
