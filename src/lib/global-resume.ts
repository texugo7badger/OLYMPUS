/**
 * global-resume.ts — v0.2.10: one approved project at a time.
 *
 * The Global queue starts a detached walker, then waits until that campaign
 * finishes or parks before the next project is allowed to start. A client
 * disconnect never kills the detached walker.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { prepareApprovedResume } from './global-operations';
import type { GlobalRunResult } from './global-dispatch';
import { appendDesktopNotify, notifyText, readLanguage } from './desktop-notify';
import { loadHopState } from './hop-runtime/hop-state';
import { checkWalkStart, readSupervisor, startDetachedWalk } from './hop-runtime/supervisor';
import type { StartResult, SupervisorView } from './hop-runtime/supervisor';

export interface CampaignSnapshot {
  completed: number;
  total: number;
  parked: { hopId: string; reason: string } | null;
  inFlight: string[];
}

export function campaignSnapshot(laneRoot: string): CampaignSnapshot {
  try {
    const plan = JSON.parse(fs.readFileSync(path.join(laneRoot, 'dispatch-plan.json'), 'utf-8'));
    const ids = Array.isArray(plan?.hops) ? plan.hops.map((h: any) => String(h?.id ?? '')).filter(Boolean) : [];
    const state = loadHopState(laneRoot);
    const completedSet = new Set(state?.completed ?? []);
    const parked = state?.parked ? { hopId: state.parked.hopId, reason: state.parked.reason } : null;
    return {
      completed: ids.filter((id: string) => completedSet.has(id)).length,
      total: ids.length,
      parked,
      inFlight: (state?.inFlight ?? []).map((h) => h.hopId),
    };
  } catch {
    return { completed: 0, total: 0, parked: null, inFlight: [] };
  }
}

function recordOperation(slug: string, event: string, detail: Record<string, unknown> = {}): void {
  try {
    const home = process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
    fs.mkdirSync(home, { recursive: true, mode: 0o700 });
    const row = { ts: new Date().toISOString(), slug, event, ...detail };
    fs.appendFileSync(path.join(home, 'global-operations.jsonl'), JSON.stringify(row) + '\n', { mode: 0o600 });
  } catch { /* audit evidence never blocks the queue */ }
}

export interface RunResumeDeps {
  checkStart?: (opts: { slug: string; laneRoot: string; resume: boolean }) => StartResult;
  prepare?: typeof prepareApprovedResume;
  start?: typeof startDetachedWalk;
  supervisor?: (slug: string) => SupervisorView;
  snapshot?: (laneRoot: string) => CampaignSnapshot;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  pollMs?: number;
}

function outcomeResult(slug: string, snap: CampaignSnapshot, supervisorOutcome: string | undefined, progress: string): GlobalRunResult {
  const lang = readLanguage();
  const notify = (ok: boolean, reason: string) => {
    try {
      appendDesktopNotify({
        type: ok ? 'ready' : 'error',
        title: notifyText(lang, ok ? 'done.title' : 'park.title'),
        body: notifyText(lang, ok ? 'done.body' : 'park.body', {
          slug, completed: snap.completed, total: snap.total, reason,
        }),
        slug,
        status: ok ? 'completed' : 'parked',
      });
    } catch { /* a notification never blocks the queue */ }
  };
  if (snap.parked) {
    const reason = `${snap.parked.hopId}: ${snap.parked.reason}`;
    notify(false, reason);
    return { status: 'attention', text: `Bloqueado · ${snap.parked.hopId}: ${snap.parked.reason} · ${progress}` };
  }
  if (snap.total > 0 && snap.completed >= snap.total) {
    notify(true, '');
    return { status: 'answered', text: `Concluído · ${slug} · ${progress}` };
  }
  const detail = String(supervisorOutcome || 'supervisor terminou sem concluir').slice(0, 300);
  notify(false, detail);
  return { status: 'attention', text: `Parado · ${slug} · ${detail} · ${progress}` };
}

/**
 * Prepare, start and wait for one approved campaign. The dependency seam is
 * used by tests; production uses the real supervisor and detached walker.
 */
export async function runApprovedResume(
  opts: { slug: string; laneRoot: string; signal?: AbortSignal; onProgress?: (text: string) => void },
  deps: RunResumeDeps = {},
): Promise<GlobalRunResult> {
  const { slug, laneRoot, signal, onProgress } = opts;
  const checkStart = deps.checkStart ?? checkWalkStart;
  const prepare = deps.prepare ?? prepareApprovedResume;
  const start = deps.start ?? startDetachedWalk;
  const supervisor = deps.supervisor ?? readSupervisor;
  const snapshot = deps.snapshot ?? campaignSnapshot;
  const sleep = deps.sleep ?? ((ms: number, s?: AbortSignal) => delay(ms, undefined, { signal: s }).then(() => undefined).catch(() => undefined));
  const pollMs = Math.max(50, deps.pollMs ?? (Number(process.env.OLYMPUS_GLOBAL_POLL_MS) || 2_000));

  const admission = checkStart({ slug, laneRoot, resume: true });
  let alreadyRunning = false;
  if (!admission.ok) {
    if (admission.reason === 'already-running') alreadyRunning = true;
    else return { status: 'attention', text: `Não iniciado · ${slug} · ${admission.reason || 'admission refused'}` };
  }
  if (!alreadyRunning) {
    const prepared = prepare({ slug, laneRoot });
    if (!prepared.ok) {
      return { status: 'attention', text: `Bloqueado · ${slug} · ${prepared.reason || 'recovery refused'}` };
    }
    const started = start({ slug, laneRoot, resume: true });
    if (!started.ok) {
      if (started.reason === 'already-running') alreadyRunning = true;
      else return { status: 'attention', text: `Não iniciado · ${slug} · ${started.reason || 'spawn failed'}` };
    } else {
      const notes = [
        `walker iniciado · pid ${started.pid ?? '?'}`,
        prepared.completedFromArtifacts.length ? `artefatos concluídos: ${prepared.completedFromArtifacts.join(', ')}` : '',
        prepared.overridesUpdated ? `overrides reconciliados em ${prepared.overridesUpdated} hop(s)` : '',
      ].filter(Boolean);
      recordOperation(slug, 'start', {
        pid: started.pid ?? null,
        completedFromArtifacts: prepared.completedFromArtifacts,
        droppedInFlight: prepared.droppedInFlight,
        overridesUpdated: prepared.overridesUpdated,
      });
      onProgress?.(notes.join(' · '));
    }
  }

  let deadTicks = 0;
  let last = '';
  while (true) {
    if (signal?.aborted) {
      return { status: 'attention', text: `Monitoramento interrompido; campanha destacada continua · ${slug} · ${last || 'iniciando'}` };
    }
    const view = supervisor(slug);
    const snap = snapshot(laneRoot);
    const progress = `${snap.completed}/${snap.total}${snap.parked ? ` · parked ${snap.parked.hopId}` : ''}`;
    if (progress !== last) {
      last = progress;
      onProgress?.(`${slug} · ${progress}`);
    }
    if (view.alive) {
      deadTicks = 0;
    } else {
      const status = view.state?.status;
      if (status === 'finished' || status === 'failed') {
        const result = outcomeResult(slug, snap, view.state?.outcome, progress);
        recordOperation(slug, result.status === 'answered' ? 'done' : 'blocked', {
          completed: snap.completed, total: snap.total,
          parked: snap.parked, outcome: view.state?.outcome ?? null,
        });
        return result;
      }
      deadTicks++;
      if (deadTicks >= 2) {
        return { status: 'attention', text: `Interrompido · ${slug} · supervisor sem processo vivo · ${progress}` };
      }
    }
    await sleep(pollMs, signal);
  }
}
