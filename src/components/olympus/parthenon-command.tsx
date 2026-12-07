/**
 * ParthenonCommand — v0.0.89: the two gods that run the campaign, one tap away.
 *
 * The old Parthenon header was a status line. This deck makes Atlas and Apollo
 * first-class controls: Atlas shows its effective lane and whether it is patrolling,
 * recovering or needs the user; Apollo shows the plan state and the project.
 * Every action is a real API call (resume, pause, apply the staged generation,
 * open the chat, start another project) — no dead buttons.
 *
 * The Nakkas SVG is the living-machine backdrop. Stable motion uses the static
 * twin; full motion uses the animated one (CSS transform/opacity only).
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import CapacityCard from './capacity-card';
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight, Check, CirclePause, CirclePlay, FileSearch, MessageSquare,
  Moon, Orbit, Plus, ShieldAlert, Sun, X, Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { useOlympus } from '@/lib/olympus-store';
import { cn } from '@/lib/utils';
import { useLanguage, t } from '@/lib/i18n';

type Health = {
  verdict: string; line: string; reasons: string[]; generation: number;
  completed: number; total: number; running: number;
  parked: { hopId: string; reason: string } | null;
  nextPlan: { added: number; removed: number; changed: number } | null;
  etaMs: number | null;
} | null;

type Patrol = { summary: string; parked: number; stuck: number; verdict: string | null; hopId: string | null; nextLane: string | null } | null;

type Decision = {
  id: string; slug: string; kind: 'interrupted' | 'parked' | 'needs-user';
  hopId: string | null; reason: string; message: string;
  actions: Array<'continue' | 'new-project' | 'dismiss'>;
};

type Warden = {
  active: boolean; model: string | null; at: string;
  effective?: { atlasModel: string | null; source: 'burn' | 'strategy'; strategy: string; plan: string; burn: { mode: string; active: boolean; step: number } };
  lanes: Array<{ slug: string; running: number; optedIn: boolean; health: string; lastAction: string | null }>;
  lastAction: { at: string; slug: string; action: string; detail: string } | null;
};

type NightShiftView = {
  state: { status?: string; startedAt?: string; deadline?: string; completed?: number; total?: number; reportPath?: string | null } | null;
  alive: boolean;
  reportPath?: string;
} | null;

interface Props {
  health: Health;
  patrol: Patrol;
  projectSlug: string | null;
  /** v0.1.25 — pause the 30s polls while this tab is hidden. */
  active?: boolean;
  onChat: (god: string) => void;
  /** Optional: the terminal can re-fetch its own tasks after an action. */
  onChanged?: () => void;
}

function eta(ms: number | null): string {
  if (!ms || ms <= 0) return '';
  return ms >= 60_000 ? `~${Math.round(ms / 60_000)}m` : `~${Math.round(ms / 1000)}s`;
}

export default function ParthenonCommand({ health, patrol, projectSlug, active = true, onChat, onChanged }: Props) {
  const language = useLanguage();
  const setNewProjectDialogOpen = useOlympus((s) => s.setNewProjectDialogOpen);
  const [warden, setWarden] = useState<Warden | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [evidence, setEvidence] = useState(false);
  const [night, setNight] = useState<NightShiftView>(null);
  const [nightBusy, setNightBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const qs = projectSlug ? `?slug=${encodeURIComponent(projectSlug)}` : '';
      const r = await fetch(`/api/olympus/atlas/warden${qs}`, { cache: 'no-store' });
      if (!r.ok) return;
      const d = await r.json();
      // v0.1.26 — the top-level `model`/`effective` are the project-effective
      // Atlas lane; `state.model` is the legacy pinned Hy3 constant.
      setWarden(d?.state ? { ...d.state, model: d?.model ?? d.state.model, effective: d?.effective } : null);
      setDecision(d?.decision ?? null);
    } catch { /* the panel works from health below */ }
  }, [projectSlug]);

  useEffect(() => {
    if (!active) return;
    void load();
    const iv = setInterval(() => { void load(); }, 30_000);
    return () => clearInterval(iv);
  }, [load, active]);

  const loadNight = useCallback(async () => {
    if (!projectSlug) { setNight(null); return; }
    try {
      const r = await fetch(`/api/olympus/night-shift?slug=${encodeURIComponent(projectSlug)}`, { cache: 'no-store' });
      if (!r.ok) return;
      setNight(await r.json());
    } catch { /* the card stays idle */ }
  }, [projectSlug]);

  useEffect(() => {
    if (!active) return;
    void loadNight();
    const iv = setInterval(() => { void loadNight(); }, 30_000);
    return () => clearInterval(iv);
  }, [loadNight, active]);

  const nightAction = useCallback(async (action: 'start' | 'stop') => {
    if (!projectSlug) return;
    setNightBusy(true);
    try {
      const r = await fetch('/api/olympus/night-shift', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: projectSlug, action, hours: 8, maxHops: 100 }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      toast.success(action === 'start' ? 'Night shift launched — the supervisor is outside the app cgroup' : 'Night shift stopped');
      void loadNight();
    } catch (e: any) {
      toast.error('Night shift failed', { description: e?.message || String(e) });
    } finally { setNightBusy(false); }
  }, [projectSlug, loadNight]);

  const post = useCallback(async (action: 'continue' | 'new-project' | 'dismiss') => {
    if (!projectSlug && action !== 'new-project') return;
    setBusy(action);
    try {
      const r = await fetch('/api/olympus/atlas/warden', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, slug: projectSlug }),
      });
      const d = await r.json().catch(() => ({}));
      if (!d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      if (action === 'new-project') {
        setDecision(null);
        setNewProjectDialogOpen(true);
      } else if (action === 'continue') {
        if (d?.replan) {
          window.dispatchEvent(new CustomEvent('olympus:prompt-queued'));
          window.dispatchEvent(new Event('olympus:focus-terminal'));
          onChat('apollo');
          toast.success('Apollo is planning a new generation', {
            description: `The loop guard blocked ${d.hopId || 'the hop'}; Atlas evidence is in the terminal. Apollo will ask if it needs a decision.`,
          });
        } else {
          toast.success(projectSlug ? `Atlas will keep ${projectSlug} walking` : 'Walk resumed', {
            description: 'Auto-resume is on; the warden will recover the next park without prompting Apollo.',
          });
        }
      }
      await load();
      onChanged?.();
    } catch (e: any) {
      toast.error(`Atlas could not ${action === 'continue' ? 'resume' : action}`, { description: e?.message || String(e) });
    } finally { setBusy(null); }
  }, [projectSlug, load, onChanged, setNewProjectDialogOpen]);

  const pause = useCallback(async () => {
    if (!projectSlug) return;
    setBusy('pause');
    try {
      const r = await fetch('/api/olympus/walk/supervisor', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'stop', slug: projectSlug }),
      });
      const d = await r.json().catch(() => ({}));
      if (!d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      toast.success('Walk paused', { description: `${projectSlug} is parked; the disk keeps the campaign.` });
      await load(); onChanged?.();
    } catch (e: any) { toast.error('Pause failed', { description: e?.message || String(e) }); }
    finally { setBusy(null); }
  }, [projectSlug, load, onChanged]);

  const applyNext = useCallback(async () => {
    if (!projectSlug || !health?.nextPlan) return;
    setBusy('apply');
    try {
      const r = await fetch('/api/olympus/walk/plan', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: projectSlug, action: 'apply' }),
      });
      const d = await r.json().catch(() => ({}));
      if (!d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      toast.success('Next generation applied', { description: `Generation ${d.generation ?? '?'} is now the active plan.` });
      await load(); onChanged?.();
    } catch (e: any) { toast.error('Apply failed', { description: e?.message || String(e) }); }
    finally { setBusy(null); }
  }, [projectSlug, health?.nextPlan, load, onChanged]);

  const lane = warden?.lanes.find((l) => l.slug === projectSlug) ?? null;
  const atlasModel = warden?.model ? warden.model.split('/').pop() : null;
  const atlasSource = warden?.effective?.source === 'burn'
    ? t('surface.modelsFromBurn', language)
    : t('surface.modelsFromStrategy', language);
  const verdict = health?.verdict ?? 'PAUSED';
  const live = (health?.running ?? 0) > 0;
  const atlasStateKey = verdict === 'NEEDS-YOU' ? 'needsYou'
    : verdict === 'BLOCKED' ? 'recovering'
      : verdict === 'DEGRADED' ? 'patrolling'
        : verdict === 'DONE' ? 'allClear'
          : verdict === 'PAUSED' ? 'paused'
            : live ? 'patrolling' : 'ready';
  const apolloStateKey = verdict === 'DONE' ? 'ready' : verdict === 'PAUSED' ? 'idle' : 'planning';
  const verdictKey = verdict === 'DONE' ? 'done' : verdict === 'PAUSED' ? 'paused'
    : verdict === 'NEEDS-YOU' ? 'needsYou' : verdict === 'BLOCKED' ? 'blocked'
      : verdict === 'DEGRADED' ? 'degraded' : 'healthy';
  const atlasTone = verdict === 'NEEDS-YOU' || verdict === 'BLOCKED' ? 'red'
    : verdict === 'DEGRADED' ? 'gold'
      : 'green';

  return (
    <section className="px-2 pt-2 pb-1.5 border-b border-olympus-gold/10" aria-label={t('parthenon.aria', language)}>
      {/* The living-machine backdrop: Nakkas animated SVG, static in stable motion. */}
      <div className="relative overflow-hidden rounded-xl border border-olympus-gold/20 bg-olympus-bg">
        <img src="/diagrams/parthenon-nakkas.svg" alt="" aria-hidden className="nakkas-full pointer-events-none absolute inset-0 h-full w-full object-cover opacity-45" />
        <img src="/diagrams/parthenon-nakkas-static.svg" alt="" aria-hidden className="nakkas-stable pointer-events-none absolute inset-0 h-full w-full object-cover opacity-45" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-olympus-bg via-olympus-bg/55 to-transparent" />
        <div className="relative px-2.5 py-2">
          <div className="flex items-center gap-1.5">
            <Orbit size={11} className="text-olympus-gold" />
            <span className="text-[8px] font-mono uppercase tracking-[0.22em] text-olympus-gold">{t('parthenon.atlasAlways', language)}</span>
            <span className="ml-auto rounded border border-olympus-cyan/30 bg-olympus-cyan/10 px-1 py-0.5 text-[7px] font-mono text-olympus-cyan" data-tip={`${t('surface.atlasLane', language)} · ${atlasSource}`}>{atlasModel ?? t('surface.atlasNow', language)}</span>
          </div>
          <p className="mt-0.5 text-[10px] font-semibold text-olympus-text">{t('parthenon.watching', language)}</p>
          <p className="text-[8px] font-mono text-olympus-text-dim truncate" data-tip={health?.line ?? undefined}>
            {health?.line ?? t('parthenon.noCampaign', language)}
          </p>
        </div>
      </div>

      {/* One decision, never a prompt in Apollo's chat. */}
      {decision && (
        <div role="alert" className="mt-1.5 rounded-lg border border-olympus-red/40 bg-olympus-red/10 p-2">
          <div className="flex items-center gap-1 text-[8px] font-mono uppercase tracking-wide text-olympus-red">
            <ShieldAlert size={10} /> {t('parthenon.needsCall', language)}
          </div>
          <p className="mt-1 text-[9px] leading-relaxed text-olympus-text">{decision.message}</p>
          <div className="mt-1.5 flex flex-wrap gap-1">
            <button
              type="button" disabled={!!busy}
              onClick={() => void post('continue')}
              className="inline-flex min-h-[26px] items-center gap-1 rounded-md border border-olympus-green/40 bg-olympus-green/15 px-2 text-[8px] font-semibold text-olympus-green hover:bg-olympus-green/25 disabled:opacity-40"
            >
              <CirclePlay size={10} /> {busy === 'continue' ? t('parthenon.openingApollo', language) : decision.reason === 'loop-blocked' ? t('parthenon.askReplan', language) : t('parthenon.continueProject', language, { slug: decision.slug })}
            </button>
            <button
              type="button" disabled={!!busy}
              onClick={() => void post('new-project')}
              className="inline-flex min-h-[26px] items-center gap-1 rounded-md border border-olympus-gold/30 px-2 text-[8px] text-olympus-gold hover:bg-olympus-gold/10 disabled:opacity-40"
            >
              <Plus size={10} /> {t('parthenon.startAnother', language)}
            </button>
            <button
              type="button" disabled={!!busy}
              onClick={() => void post('dismiss')}
              className="inline-flex min-h-[26px] items-center gap-1 rounded-md px-2 text-[8px] text-olympus-text-dim hover:text-olympus-text disabled:opacity-40"
            >
              <X size={9} /> {t('parthenon.notNow', language)}
            </button>
          </div>
        </div>
      )}

      {/* Apollo — the planner and the only god who talks. */}
      <div className="mt-1.5 rounded-lg border border-olympus-gold/20 bg-olympus-gold/5 px-2 py-1.5">
        <div className="flex items-center gap-1.5">
          <Sun size={12} className="text-olympus-gold" />
          <span className="text-[10px] font-semibold text-olympus-gold">Apollo</span>
          <span className="text-[7px] font-mono uppercase tracking-wide text-olympus-text-dim">{t('parthenon.apolloRole', language)}</span>
          <span className="ml-auto rounded bg-olympus-gold/10 px-1 py-0.5 text-[7px] font-mono text-olympus-gold">{t('parthenon.state.' + apolloStateKey, language)}</span>
        </div>
        <p className="mt-0.5 text-[8px] text-olympus-text-dim truncate">
          {projectSlug ? t('parthenon.projectCampaign', language, { slug: projectSlug, verdict: t('parthenon.verdict.' + verdictKey, language) }) : t('parthenon.startProject', language)}
        </p>
        <div className="mt-1 flex flex-wrap gap-1">
          <button
            type="button" onClick={() => onChat('apollo')}
            className="inline-flex min-h-[26px] flex-1 items-center justify-center gap-1 rounded-md border border-olympus-gold/40 bg-olympus-gold/15 px-2 text-[8px] font-semibold text-olympus-gold hover:bg-olympus-gold/25"
          >
            <MessageSquare size={10} /> {t('parthenon.askApollo', language)}
          </button>
          <button
            type="button" onClick={() => { setNewProjectDialogOpen(true); }}
            className="inline-flex min-h-[26px] items-center justify-center gap-1 rounded-md border border-olympus-gold/25 px-2 text-[8px] text-olympus-text-dim hover:bg-olympus-gold/10 hover:text-olympus-gold"
          >
            <Plus size={10} /> {t('parthenon.newProject', language)}
          </button>
        </div>
      </div>

      {/* v0.1.32 — how many projects fit now, from RAM and cost. */}
      <CapacityCard active={active} />

      {/* Atlas — the operator; quick actions, no model turn. */}
      <div className="mt-1.5 rounded-lg border border-olympus-cyan/25 bg-olympus-cyan/5 px-2 py-1.5">
        <div className="flex items-center gap-1.5">
          <Orbit size={12} className="text-olympus-cyan" />
          <span className="text-[10px] font-semibold text-olympus-cyan">Atlas</span>
          <span className="text-[7px] font-mono uppercase tracking-wide text-olympus-text-dim">{t('parthenon.atlasRole', language)}</span>
          <span
            className={cn(
              'ml-auto rounded px-1 py-0.5 text-[7px] font-mono',
              atlasTone === 'red' ? 'bg-olympus-red/15 text-olympus-red'
                : atlasTone === 'gold' ? 'bg-olympus-gold/15 text-olympus-gold'
                  : 'bg-olympus-green/15 text-olympus-green',
            )}
          >
            {t('parthenon.state.' + atlasStateKey, language)}
          </span>
        </div>
        <p className="mt-0.5 text-[8px] text-olympus-text-dim truncate" data-tip={lane?.lastAction ? `warden: ${lane.lastAction}` : (patrol?.summary ?? health?.reasons?.join('\n'))}>
          {patrol ? `${t('parthenon.parkedStuck', language, { parked: patrol.parked, stuck: patrol.stuck })}${patrol.verdict ? ` · ${patrol.verdict}` : ''}` : (health?.parked ? t('parthenon.parkedAt', language, { hop: health.parked.hopId }) : t('parthenon.noParks', language))}
          {health?.etaMs ? ` · ${t('parthenon.etaLeft', language, { eta: eta(health.etaMs) })}` : ''}
        </p>
        <div className="mt-1 flex flex-wrap gap-1">
          {live ? (
            <button
              type="button" disabled={!!busy} onClick={() => void pause()}
              className="inline-flex min-h-[26px] flex-1 items-center justify-center gap-1 rounded-md border border-olympus-gold/35 px-2 text-[8px] font-semibold text-olympus-gold hover:bg-olympus-gold/10 disabled:opacity-40"
            >
              <CirclePause size={10} /> {busy === 'pause' ? t('parthenon.pausing', language) : t('parthenon.pause', language)}
            </button>
          ) : (
            <button
              type="button" disabled={!!busy || !projectSlug}
              onClick={() => void post('continue')}
              className="inline-flex min-h-[26px] flex-1 items-center justify-center gap-1 rounded-md border border-olympus-green/40 bg-olympus-green/15 px-2 text-[8px] font-semibold text-olympus-green hover:bg-olympus-green/25 disabled:opacity-40"
            >
              <CirclePlay size={10} /> {busy === 'continue' ? t('parthenon.resuming', language) : t('parthenon.resume', language)}
            </button>
          )}
          {health?.nextPlan && (
            <button
              type="button" disabled={!!busy} onClick={() => void applyNext()}
              className="inline-flex min-h-[26px] items-center justify-center gap-1 rounded-md border border-olympus-gold/30 px-2 text-[8px] text-olympus-gold hover:bg-olympus-gold/10 disabled:opacity-40"
              data-tip={`Staged next generation: +${health.nextPlan.added} / -${health.nextPlan.removed} / ~${health.nextPlan.changed}`}
            >
              <Zap size={10} /> {busy === 'apply' ? t('parthenon.applying', language) : `+${health.nextPlan.added}`}
            </button>
          )}
          <button
            type="button" onClick={() => setEvidence(true)}
            className="inline-flex min-h-[26px] items-center justify-center gap-1 rounded-md px-2 text-[8px] text-olympus-text-dim hover:text-olympus-cyan"
            data-tip="The deterministic Atlas finding: cause, lane, verdict and the evidence paths."
          >
            <FileSearch size={10} /> {t('parthenon.evidence', language)}
          </button>
        </div>
      </div>

      {/* v0.0.91 — the night shift: one tap to run the lane headless, outside
          the app cgroup, with a hard stop and a morning report. */}
      <div className="mt-1.5 flex items-center gap-1.5 rounded-lg border border-olympus-purple/25 bg-olympus-purple/5 px-2 py-1.5">
        <Moon size={11} className="shrink-0 text-olympus-purple" />
        <span className="shrink-0 text-[8px] font-mono uppercase tracking-wide text-olympus-purple">{t('parthenon.nightShift', language)}</span>
        <span
          className="min-w-0 flex-1 truncate text-[8px] font-mono text-olympus-text-dim"
          data-tip={night?.alive
            ? `running since ${night.state?.startedAt ? new Date(night.state.startedAt).toLocaleString() : '—'} — report: ${night.state?.reportPath || night.reportPath || 'pending'}`
            : night?.state
              ? `last run: ${night.state.status || 'finished'}${night.state.reportPath ? ` — ${night.state.reportPath}` : ''}`
              : t('parthenon.nightIdle', language)}
        >
          {night?.alive
            ? `${night.state?.completed ?? 0}/${night.state?.total ?? '—'} hops · ${night.state?.status || 'running'}`
            : night?.state
              ? `last ${night.state.status || 'run'}${night.state.completed != null ? ` · ${night.state.completed}/${night.state.total ?? '—'}` : ''}`
              : 'idle · headless 8h'}
        </span>
        {night?.alive ? (
          <button
            type="button"
            onClick={() => void nightAction('stop')}
            disabled={nightBusy}
            className="shrink-0 rounded border border-olympus-red/30 px-1.5 py-0.5 text-[8px] font-mono text-olympus-red hover:bg-olympus-red/10 disabled:opacity-40"
          >
            {nightBusy ? t('parthenon.nightStop', language) : t('parthenon.nightStop', language)}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void nightAction('start')}
            disabled={nightBusy || !projectSlug}
            className="shrink-0 rounded border border-olympus-purple/30 bg-olympus-purple/10 px-1.5 py-0.5 text-[8px] font-mono text-olympus-purple hover:bg-olympus-purple/20 disabled:opacity-40"
            data-tip="Launch an 8h headless run via systemd-run; the app can close after the unit starts."
          >
            {nightBusy ? t('parthenon.nightStarting', language) : '8h'}
          </button>
        )}
      </div>

      {evidence && typeof document !== 'undefined' && createPortal((
        <div className="fixed inset-0 z-[400] flex items-center justify-center bg-black/75 backdrop-blur-md p-4" onClick={() => setEvidence(false)}>
          <div className="max-h-[80vh] w-full max-w-md overflow-y-auto rounded-xl border border-olympus-cyan/30 bg-olympus-panel p-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2">
              <FileSearch size={13} className="text-olympus-cyan" />
              <span className="text-[11px] font-semibold text-olympus-text">{t('parthenon.evidenceTitle', language)}</span>
              <button onClick={() => setEvidence(false)} className="ml-auto p-1 text-olympus-text-dim" aria-label={t('window.close', language)}><X size={13} /></button>
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-olympus-text-dim">{patrol?.summary ?? t('parthenon.noPatrol', language)}</p>
            {health && (
              <ul className="mt-2 space-y-1">
                {health.reasons.map((r, i) => (
                  <li key={i} className="flex items-start gap-1 text-[9px] text-olympus-text-dim"><Check size={9} className="mt-0.5 shrink-0 text-olympus-green" />{r}</li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-[8px] font-mono text-olympus-text-dim">
              The full verdict lives in the lane at <span className="text-olympus-gold">.olympus-atlas-verdict.md</span> and every finding in <span className="text-olympus-gold">.olympus-atlas-patrol.jsonl</span>.
            </p>
            <button
              type="button" onClick={() => { onChat('atlas'); setEvidence(false); }}
              className="mt-2 inline-flex min-h-[30px] w-full items-center justify-center gap-1 rounded-md border border-olympus-cyan/30 bg-olympus-cyan/10 text-[9px] text-olympus-cyan"
            >
              <ArrowRight size={10} /> {t('parthenon.askAtlas', language)}
            </button>
          </div>
        </div>
      ), document.body)}

      <style>{`
        .nakkas-stable { display: none; }
        [data-motion="stable"] .nakkas-full { display: none; }
        [data-motion="stable"] .nakkas-stable { display: block; }
        @media (prefers-reduced-motion: reduce) {
          .nakkas-full { display: none; }
          .nakkas-stable { display: block; }
        }
      `}</style>
    </section>
  );
}
