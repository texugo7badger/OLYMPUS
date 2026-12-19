/**
 * god-activity.ts — v0.1.54: live, read-only per-god work/plan/artifact/token
 * observability across one project or the whole vault. Never imports prompts,
 * reasoning or credentials into the wire payload; only safe task excerpts.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { getVaultRoot } from './vault-root';
import { readLaneFile, resolveProjectLane } from './project-lane';
import { readActivity } from './activity-feed';
import { canonicalFailureClass } from './hop-runtime/failure-class';

const GODS = ['apollo', 'atlas', 'artemis', 'athena', 'dionysus', 'hephaestus', 'hermes', 'persephone', 'prometheus', 'callimachus'] as const;
export type GodId = typeof GODS[number];

export interface GodActivityEvent {
  ts: string;
  project: string;
  hop: string | null;
  kind: 'planned' | 'started' | 'working' | 'completed' | 'parked' | 'failed' | 'created' | 'edited' | 'activity';
  summary: string;
  artifacts: string[];
  durationMs: number | null;
  tokensIn: number | null;
  tokensOut: number | null;
  errorClass: string | null;
  tag: 'MEASURED' | 'SOURCE';
}

export interface GodActivityRow {
  god: GodId;
  status: 'working' | 'idle';
  current: Array<{ project: string; hop: string; startedAt: string | null; status: string }>;
  counts: {
    dispatches: number; completed: number; parked: number; failed: number;
    planned: number; artifacts: number; created: number; edited: number;
  };
  tokens: { in: number; out: number; total: number; measuredRows: number; unknownRows: number; tag: 'MEASURED' | 'NONE' };
  timeline: GodActivityEvent[];
}

export interface GodActivitySnapshot {
  schema: 'olympus.god-activity/1';
  scope: string;
  generatedAt: string;
  projects: string[];
  gods: Record<GodId, GodActivityRow>;
  campaigns: Array<{ project: string; total: number; completed: number; parked: string | null; inFlight: Array<{ hop: string; god: string; startedAt: string | null }> }>;
}

interface Acc {
  dispatches: number; completed: number; parked: number; failed: number; planned: number;
  created: number; edited: number;
  tokensIn: number; tokensOut: number; measuredRows: number; unknownRows: number;
  current: GodActivityRow['current'];
  timeline: GodActivityEvent[];
  artifacts: Set<string>;
}

function emptyAcc(): Acc {
  return {
    dispatches: 0, completed: 0, parked: 0, failed: 0, planned: 0, created: 0, edited: 0,
    tokensIn: 0, tokensOut: 0, measuredRows: 0, unknownRows: 0,
    current: [], timeline: [], artifacts: new Set(),
  };
}
function clean(s: unknown, max = 180): string {
  return String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
}
function iso(ts: unknown): string | null {
  const ms = typeof ts === 'number' ? ts : Date.parse(String(ts ?? ''));
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}
function isGod(g: unknown): g is GodId { return typeof g === 'string' && (GODS as readonly string[]).includes(g); }
function safeHopId(value: unknown): string {
  const label = clean(value, 100);
  return /^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/.test(label) ? label : 'hop';
}
function safeArtifacts(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => path.posix.basename(clean(item, 200).replace(/\\/g, '/')))
    .filter(Boolean)
    .slice(0, 20);
}

const ACTIVITY_SUMMARIES: Record<string, string> = {
  session_start: 'Sessão iniciada',
  session_end: 'Sessão encerrada',
  delegation: 'Delegação registrada',
  tool_call: 'Ferramenta usada',
  todo: 'Tarefa atualizada',
  response: 'Resposta registrada',
  error: 'Erro registrado',
  milestone: 'Marco registrado',
  classification: 'Tarefa classificada',
  dispatch: 'Dispatch registrado',
  dispatch_outcome: 'Dispatch concluído',
  shortcircuit: 'Atalho registrado',
};

export function readGodActivity(opts: { project?: string | null; vaultRoot?: string; now?: number } = {}): GodActivitySnapshot {
  const now = opts.now ?? Date.now();
  const vault = opts.vaultRoot || getVaultRoot();
  const scope = opts.project && opts.project !== 'global' ? opts.project : 'global';
  const projectsDir = path.join(vault, '02_Projects');
  let lanes: Array<{ slug: string; root: string }> = [];
  if (scope !== 'global') {
    const resolved = resolveProjectLane(vault, scope);
    if (resolved.ok) lanes = [{ slug: resolved.slug, root: resolved.lane }];
  } else {
    try {
      for (const dir of fs.readdirSync(projectsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
        const resolved = resolveProjectLane(vault, dir.name);
        if (resolved.ok) lanes.push({ slug: resolved.slug, root: resolved.lane });
      }
    } catch { /* empty vault */ }
  }

  const acc: Record<GodId, Acc> = Object.fromEntries(GODS.map((g) => [g, emptyAcc()])) as Record<GodId, Acc>;
  const campaigns: GodActivitySnapshot['campaigns'] = [];

  const activityByProject = new Map<string, ReturnType<typeof readActivity>>();
  try {
    const events = readActivity({ limit: 5000 });
    for (const ev of events) {
      if (!ev?.project) continue;
      const list = activityByProject.get(ev.project) ?? [];
      list.push(ev);
      activityByProject.set(ev.project, list);
    }
  } catch { /* no feed */ }

  for (const lane of lanes) {
    const project = lane.slug;
    let telemetry: any[] = [];
    try {
      const raw = readLaneFile(lane.root, '.olympus-hop-telemetry.jsonl');
      for (const line of raw.split('\n')) {
        if (!line.trim()) continue;
        try { const r = JSON.parse(line); if (r && typeof r === 'object') telemetry.push(r); } catch { /* torn */ }
      }
    } catch { /* absent */ }
    let plan: any = null;
    try { plan = JSON.parse(readLaneFile(lane.root, 'dispatch-plan.json')); } catch { /* absent */ }
    let state: any = null;
    try { state = JSON.parse(readLaneFile(lane.root, '.olympus-hop-state.json')); } catch { /* absent */ }

    const planHops: any[] = Array.isArray(plan?.hops) ? plan.hops : [];
    const planTs = (() => { try { return fs.statSync(path.join(lane.root, 'dispatch-plan.json')).mtime.toISOString(); } catch { return new Date(now).toISOString(); } })();
    const completedIds = new Set<string>(Array.isArray(state?.completed) ? state.completed.map(String) : []);
    const inFlight: any[] = Array.isArray(state?.inFlight) ? state.inFlight : [];
    const parkedId = state?.parked?.hopId ? String(state.parked.hopId) : null;

    for (const hop of planHops) {
      if (!isGod(hop?.god)) continue;
      const g = acc[hop.god];
      g.planned += 1;
      const hopId = safeHopId(hop.id);
      const artifacts = safeArtifacts(hop?.artifacts);
      for (const a of artifacts) g.artifacts.add(a);
      g.timeline.push({
        ts: planTs, project, hop: hopId, kind: 'planned',
        summary: `Plano criado: ${hopId}`,
        artifacts, durationMs: null, tokensIn: null, tokensOut: null, errorClass: null, tag: 'SOURCE',
      });
    }

    for (const row of telemetry) {
      if (!isGod(row?.god)) continue;
      const g = acc[row.god];
      const ts = iso(row?.ts);
      if (!ts) continue;
      const rawStatus = String(row?.status ?? '').toLowerCase();
      const status = rawStatus.startsWith('completed') ? 'completed'
        : rawStatus.startsWith('parked') ? 'parked' : 'failed';
      const tokensIn = num(row?.tokensIn);
      const tokensOut = num(row?.tokensOut);
      if (tokensIn !== null || tokensOut !== null) {
        g.tokensIn += tokensIn ?? 0;
        g.tokensOut += tokensOut ?? 0;
        g.measuredRows += 1;
      } else g.unknownRows += 1;
      g.dispatches += 1;
      if (status.startsWith('completed')) g.completed += 1;
      else if (status.startsWith('parked')) g.parked += 1;
      else g.failed += 1;
      const artifacts = safeArtifacts(row?.artifacts);
      for (const a of artifacts) g.artifacts.add(a);
      if (artifacts.length) g.created += 1;
      const kind: GodActivityEvent['kind'] = status === 'completed' ? 'completed' : status === 'parked' ? 'parked' : 'failed';
      const errorClass = canonicalFailureClass(typeof row?.errorClass === 'string' ? row.errorClass : null);
      const hopId = safeHopId(row?.hop);
      g.timeline.push({
        ts, project, hop: hopId, kind,
        summary: `${hopId} · ${status}${errorClass ? ` · ${errorClass}` : ''}`,
        artifacts,
        durationMs: num(row?.durationMs),
        tokensIn, tokensOut,
        errorClass,
        tag: 'MEASURED',
      });
    }

    for (const h of inFlight) {
      if (!isGod(h?.god)) continue;
      const g = acc[h.god];
      const hopId = safeHopId(h.hopId ?? h.id ?? 'hop');
      const currentStatus = typeof h.status === 'string' && /^(queued|running|active|working)$/i.test(h.status)
        ? h.status.toLowerCase() : 'running';
      const artifacts = safeArtifacts(h.artifacts);
      g.current.push({ project, hop: hopId, startedAt: iso(h.startedAt), status: currentStatus });
      g.timeline.push({
        ts: iso(h.startedAt) ?? new Date(now).toISOString(), project,
        hop: hopId, kind: 'working',
        summary: `Em execução: ${hopId}`,
        artifacts,
        durationMs: null, tokensIn: null, tokensOut: null, errorClass: null, tag: 'SOURCE',
      });
    }

    for (const ev of activityByProject.get(project) ?? []) {
      if (!isGod(ev?.god)) continue;
      const g = acc[ev.god];
      const ts = iso(ev.ts);
      if (!ts) continue;
      const action = String(ev.action || '').toLowerCase();
      const kind: GodActivityEvent['kind'] = action === 'tool_call' ? 'edited'
        : action === 'todo' || action === 'milestone' ? 'created' : 'activity';
      if (kind === 'edited') g.edited += 1;
      if (kind === 'created') g.created += 1;
      g.timeline.push({
        ts, project, hop: null, kind,
        summary: ACTIVITY_SUMMARIES[action] ?? 'Atividade registrada',
        artifacts: [], durationMs: null, tokensIn: null, tokensOut: null, errorClass: null, tag: 'SOURCE',
      });
    }

    campaigns.push({
      project,
      total: planHops.length,
      completed: completedIds.size,
      parked: parkedId ? safeHopId(parkedId) : null,
      inFlight: inFlight.filter((h) => isGod(h?.god)).map((h) => ({ hop: safeHopId(h.hopId ?? h.id ?? 'hop'), god: String(h.god), startedAt: iso(h.startedAt) })),
    });
  }

  const gods = Object.fromEntries(GODS.map((god) => {
    const g = acc[god];
    const timeline = g.timeline.sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, 40);
    const row: GodActivityRow = {
      god,
      status: g.current.length ? 'working' : 'idle',
      current: g.current,
      counts: {
        dispatches: g.dispatches, completed: g.completed, parked: g.parked, failed: g.failed,
        planned: g.planned, artifacts: g.artifacts.size, created: g.created, edited: g.edited,
      },
      tokens: {
        in: g.tokensIn, out: g.tokensOut, total: g.tokensIn + g.tokensOut,
        measuredRows: g.measuredRows, unknownRows: g.unknownRows,
        tag: g.measuredRows > 0 ? 'MEASURED' : 'NONE',
      },
      timeline,
    };
    return [god, row];
  })) as Record<GodId, GodActivityRow>;

  return {
    schema: 'olympus.god-activity/1', scope, generatedAt: new Date(now).toISOString(),
    projects: lanes.map((l) => l.slug), gods, campaigns,
  };
}
