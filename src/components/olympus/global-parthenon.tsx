/**
 * global-parthenon.tsx — v0.2.11: a custom Parthenon deck for Apollo Global.
 *
 * The project terminal's ParthenonCommand is scoped to one lane. The global
 * terminal needs the cross-project view instead: Atlas across every lane,
 * one global decision, running/parked/queued totals, capacity, and explicit
 * pause/resume controls that act on the real walker endpoints.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown, ChevronLeft, ChevronUp, CirclePause, CirclePlay, FolderOpen, MessageSquare,
  Orbit, Plus, ShieldAlert, Sun, Workflow, X,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useOlympus } from '@/lib/olympus-store';
import { useLanguage } from '@/lib/i18n';
import { globalV0211Strings, globalV0211Extra, formatGlobal } from '@/lib/i18n-global-v0211';
import CapacityCard from './capacity-card';

export interface GlobalParthenonProject {
  slug: string;
  name?: string;
  brief?: { status?: string; completed?: number; total?: number; parked?: string | null } | null;
}

type Decision = {
  id: string; slug: string; kind: 'interrupted' | 'parked' | 'needs-user';
  hopId: string | null; reason: string; message: string;
  actions: Array<'continue' | 'new-project' | 'dismiss'>;
} | null;

type Lane = {
  slug: string; running: number; optedIn: boolean; health: string;
  lastAction: string | null; verdict?: string; parked?: string | null;
};

type Warden = {
  active: boolean; model: string | null; at: string;
  effective?: { atlasModel: string | null; source: 'burn' | 'strategy'; strategy: string; plan: string; burn: { mode: string; active: boolean; step: number } };
  lanes: Lane[];
  lastAction: { at: string; slug: string; action: string; detail: string } | null;
};

interface Props {
  projects: GlobalParthenonProject[];
  activeSlug: string | null;
  selected: string[];
  queuedTurns: number;
  active?: boolean;
  /** Right-side collapsible rail, matching the project terminal Parthenon. */
  rail?: boolean;
  onChat: (god: string) => void;
  onOpenProject: (slug: string) => void;
  onChanged?: () => void;
}

export default function GlobalParthenon({
  projects, activeSlug, selected, queuedTurns, active = true, rail = false, onChat, onOpenProject, onChanged,
}: Props) {
  const language = useLanguage();
  const pt = language === 'pt-BR';
  const gt = globalV0211Strings(language);
  const gx = globalV0211Extra(language);
  const setNewProjectDialogOpen = useOlympus((s) => s.setNewProjectDialogOpen);
  const [warden, setWarden] = useState<Warden | null>(null);
  const [decision, setDecision] = useState<Decision>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState(rail);

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/olympus/atlas/warden', { cache: 'no-store' });
      if (!r.ok) return;
      const d = await r.json();
      setWarden(d?.state ? { ...d.state, model: d?.model ?? d.state.model, effective: d?.effective } : null);
      setDecision(d?.decision ?? null);
    } catch { /* the deck still works from project briefs */ }
  }, []);

  useEffect(() => {
    if (!active) return;
    void load();
    const iv = setInterval(() => { void load(); }, 20_000);
    return () => clearInterval(iv);
  }, [load, active]);

  const lanes = useMemo<Lane[]>(() => {
    const fromWarden = new Map((warden?.lanes ?? []).map((lane) => [lane.slug, lane]));
    return projects.map((p) => {
      const lane = fromWarden.get(p.slug);
      const running = lane?.running ?? (p.brief?.status === 'running' ? 1 : 0);
      const parked = lane?.parked ?? p.brief?.parked ?? null;
      return {
        slug: p.slug,
        running,
        optedIn: lane?.optedIn ?? false,
        health: lane?.health ?? p.brief?.status ?? 'idle',
        lastAction: lane?.lastAction ?? null,
        verdict: lane?.verdict,
        parked,
      };
    });
  }, [projects, warden]);

  const runningCount = lanes.filter((l) => l.running > 0).length;
  const parkedCount = lanes.filter((l) => !!l.parked || /park|needs|block|degrad/i.test(l.health) || /park|needs|block|degrad/i.test(l.verdict || '')).length;
  const optedInCount = lanes.filter((l) => l.optedIn).length;
  const live = runningCount > 0;
  const atlasModel = warden?.model ? warden.model.split('/').pop() : null;
  const atlasSource = warden?.effective?.source === 'burn'
    ? gt.atlasBurnModels
    : gt.atlasStrategyModels;

  const wardenPost = useCallback(async (action: 'continue' | 'new-project' | 'dismiss', slug?: string | null) => {
    const key = `${action}:${slug || 'global'}`;
    setBusy(key);
    try {
      const r = await fetch('/api/olympus/atlas/warden', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, slug: slug || undefined }),
      });
      const d = await r.json().catch(() => ({}));
      if (!d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      if (action === 'new-project') {
        setDecision(null);
        setNewProjectDialogOpen(true);
      } else if (action === 'continue') {
        toast.success(slug ? gt.atlasResumeSlug.replace('{slug}', slug) : gt.resumeStarted, {
          description: gt.resumeDescription,
        });
        if (d?.replan) onChat('apollo');
      } else {
        toast.success(gt.decisionDismissed);
      }
      await load();
      onChanged?.();
    } catch (e: any) {
      toast.error(gt.atlasActionFailed, { description: e?.message || String(e) });
    } finally { setBusy(null); }
  }, [gt, load, onChanged, onChat, setNewProjectDialogOpen]);

  const toggleLane = useCallback(async (lane: Lane) => {
    const key = `lane:${lane.slug}`;
    setBusy(key);
    try {
      if (lane.running > 0) {
        const r = await fetch('/api/olympus/walk/supervisor', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'stop', slug: lane.slug }),
        });
        const d = await r.json().catch(() => ({}));
        if (!d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
        toast.success(formatGlobal(gx.pausedTitle, { slug: lane.slug }), {
          description: gx.diskKeepsCampaign,
        });
      } else {
        await wardenPost('continue', lane.slug);
      }
      await load();
      onChanged?.();
    } catch (e: any) {
      toast.error(formatGlobal(lane.running > 0 ? gx.pauseFailed : gx.resumeFailed, { slug: lane.slug }), {
        description: e?.message || String(e),
      });
    } finally { setBusy(null); }
  }, [gx, load, onChanged, wardenPost]);

  const targetSlug = decision?.slug || (selected.length === 1 ? selected[0] : activeSlug);
  const targetLane = lanes.find((l) => l.slug === targetSlug) ?? null;

  if (rail && !open) {
    return (
      <aside className="flex h-full w-10 shrink-0 flex-col items-center gap-2 border-l border-olympus-gold/10 bg-olympus-bg/40 py-2" aria-label={pt ? 'Atlas global compacto' : 'Collapsed global Atlas'} data-global-parthenon data-global-parthenon-collapsed>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={gx.expandParthenon}
          data-tip={gx.expandParthenon}
          className="flex h-7 w-7 items-center justify-center rounded-md border border-olympus-gold/20 text-olympus-gold hover:bg-olympus-gold/10"
        >
          <ChevronLeft size={13} />
        </button>
        <Orbit size={13} className="text-olympus-gold" />
        <span className="rounded bg-olympus-cyan/10 px-1 py-0.5 text-[7px] font-mono text-olympus-cyan" data-tip={`${runningCount} ${pt ? 'rodando' : 'running'}`}>{runningCount}</span>
        <span className={cn('rounded px-1 py-0.5 text-[7px] font-mono', parkedCount > 0 ? 'bg-olympus-gold/15 text-olympus-gold' : 'bg-olympus-green/10 text-olympus-green')} data-tip={`${parkedCount} ${pt ? 'parados' : 'parked'}`}>{parkedCount}</span>
      </aside>
    );
  }

  return (
    <section
      className={rail
        ? 'h-full w-[300px] shrink-0 overflow-y-auto border-l border-olympus-gold/10 bg-olympus-bg/30 p-2 custom-scroll'
        : 'shrink-0 border-b border-olympus-gold/10 px-3 py-1.5'}
      aria-label={pt ? 'Atlas global' : 'Global Atlas'}
      data-global-parthenon
      data-global-parthenon-rail={rail ? 'true' : 'false'}
    >
      <div className="rounded-lg border border-olympus-gold/15 bg-olympus-bg px-2.5 py-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <Orbit size={11} className="text-olympus-gold" />
          <span className="text-[8px] font-mono text-olympus-gold">Atlas</span>
          <span className="rounded border border-olympus-cyan/30 bg-olympus-cyan/10 px-1 py-0.5 text-[7px] font-mono text-olympus-cyan" data-tip={`${pt ? 'Lane efetiva do Atlas' : 'Atlas effective lane'} · ${atlasSource}`}>{atlasModel ?? 'Atlas'}</span>
          <span className="rounded bg-olympus-cyan/10 px-1.5 py-0.5 text-[7px] font-mono text-olympus-cyan">{runningCount} {pt ? 'rodando' : 'running'}</span>
          <span className={cn('rounded px-1.5 py-0.5 text-[7px] font-mono', parkedCount > 0 ? 'bg-olympus-gold/15 text-olympus-gold' : 'bg-olympus-green/10 text-olympus-green')}>{parkedCount} {pt ? 'parados' : 'parked'}</span>
          {queuedTurns > 0 && <span className="rounded bg-olympus-gold/10 px-1.5 py-0.5 text-[7px] font-mono text-olympus-gold">{queuedTurns} {pt ? 'na fila' : 'queued'}</span>}
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="ml-auto flex items-center gap-1 rounded px-1.5 py-0.5 text-[8px] font-mono text-olympus-text-dim hover:text-olympus-gold"
            aria-label={open ? gx.collapseParthenon : gx.expandParthenon}
          >
            {open ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
            {open ? (pt ? 'menos' : 'less') : (pt ? 'detalhes' : 'details')}
          </button>
        </div>
      </div>

      {open && (
        <>
          <p className="mt-1 truncate text-[8px] font-mono text-olympus-text-dim" data-tip={warden?.lastAction ? `warden: ${warden.lastAction.action} · ${warden.lastAction.slug} · ${warden.lastAction.detail}` : undefined}>
            {formatGlobal(gx.projectSummary, {
              projects: lanes.length,
              opted: optedInCount,
              last: warden?.lastAction ? formatGlobal(gx.lastAction, { action: warden.lastAction.action, slug: warden.lastAction.slug }) : gx.atlasWatching,
            })}
          </p>
          {decision && (
            <div role="alert" className="mt-1.5 rounded-lg border border-olympus-red/40 bg-olympus-red/10 p-2" data-global-parthenon-decision>
              <div className="flex items-center gap-1 text-[8px] font-mono uppercase tracking-wide text-olympus-red">
                <ShieldAlert size={10} /> {gx.needsDecision} · {decision.slug}
              </div>
              <p className="mt-1 text-[9px] leading-relaxed text-olympus-text">{decision.message}</p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {decision.actions.includes('continue') && (
                  <button type="button" disabled={!!busy} onClick={() => void wardenPost('continue', decision.slug)}
                    className="inline-flex min-h-[26px] items-center gap-1 rounded-md border border-olympus-green/40 bg-olympus-green/15 px-2 text-[8px] font-semibold text-olympus-green hover:bg-olympus-green/25 disabled:opacity-40">
                    <CirclePlay size={10} /> {busy === `continue:${decision.slug}` ? (pt ? 'abrindo…' : 'opening…') : (pt ? `continuar ${decision.slug}` : `continue ${decision.slug}`)}
                  </button>
                )}
                {decision.actions.includes('new-project') && (
                  <button type="button" disabled={!!busy} onClick={() => void wardenPost('new-project', decision.slug)}
                    className="inline-flex min-h-[26px] items-center gap-1 rounded-md border border-olympus-gold/30 px-2 text-[8px] text-olympus-gold hover:bg-olympus-gold/10 disabled:opacity-40">
                    <Plus size={10} /> {pt ? 'novo projeto' : 'new project'}
                  </button>
                )}
                {decision.actions.includes('dismiss') && (
                  <button type="button" disabled={!!busy} onClick={() => void wardenPost('dismiss', decision.slug)}
                    className="inline-flex min-h-[26px] items-center gap-1 rounded-md px-2 text-[8px] text-olympus-text-dim hover:text-olympus-text disabled:opacity-40">
                    <X size={9} /> {gx.notNow}
                  </button>
                )}
              </div>
            </div>
          )}

          <div className={cn('mt-1.5 grid grid-cols-1 gap-1.5', !rail && 'md:grid-cols-2')}>
            <div className="rounded-lg border border-olympus-gold/20 bg-olympus-gold/5 px-2 py-1.5" data-global-parthenon-apollo>
              <div className="flex items-center gap-1.5">
                <Sun size={12} className="text-olympus-gold" />
                <span className="text-[10px] font-semibold text-olympus-gold">Apollo Global</span>
                <span className="ml-auto rounded bg-olympus-gold/10 px-1 py-0.5 text-[7px] font-mono text-olympus-gold">
                  {live || queuedTurns > 0 ? gx.orchestrating : gx.idle}
                </span>
              </div>
              <p className="mt-0.5 truncate text-[8px] font-mono text-olympus-text-dim">
                {targetSlug
                  ? formatGlobal(gx.focusTarget, { slug: targetSlug, count: selected.length || 1 })
                  : gx.oneIntentMany}
              </p>
              <div className="mt-1 flex flex-wrap gap-1">
                <button type="button" onClick={() => onChat('apollo')}
                  className="inline-flex min-h-[26px] flex-1 items-center justify-center gap-1 rounded-md border border-olympus-gold/40 bg-olympus-gold/15 px-2 text-[8px] font-semibold text-olympus-gold hover:bg-olympus-gold/25">
                  <MessageSquare size={10} /> {pt ? 'falar com Apollo' : 'ask Apollo'}
                </button>
                <button type="button" onClick={() => setNewProjectDialogOpen(true)}
                  className="inline-flex min-h-[26px] items-center justify-center gap-1 rounded-md border border-olympus-gold/25 px-2 text-[8px] text-olympus-text-dim hover:bg-olympus-gold/10 hover:text-olympus-gold">
                  <Plus size={10} /> {pt ? 'novo projeto' : 'new project'}
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-olympus-cyan/25 bg-olympus-cyan/5 px-2 py-1.5" data-global-parthenon-atlas>
              <div className="flex items-center gap-1.5">
                <Orbit size={12} className="text-olympus-cyan" />
                <span className="text-[10px] font-semibold text-olympus-cyan">Atlas Global</span>
                <span className={cn('ml-auto rounded px-1 py-0.5 text-[7px] font-mono', parkedCount > 0 ? 'bg-olympus-gold/15 text-olympus-gold' : 'bg-olympus-green/15 text-olympus-green')}>
                  {parkedCount > 0 ? gx.attention : gx.allClear}
                </span>
              </div>
              <p className="mt-0.5 truncate text-[8px] font-mono text-olympus-text-dim">
                {pt
                  ? `${runningCount} rodando · ${parkedCount} parados · ${optedInCount} opt-in`
                  : `${runningCount} running · ${parkedCount} parked · ${optedInCount} opted in`}
              </p>
              <div className="mt-1 flex flex-wrap gap-1">
                <button
                  type="button"
                  disabled={!!busy || !targetSlug}
                  onClick={() => targetLane && void toggleLane(targetLane)}
                  className={cn(
                    'inline-flex min-h-[26px] flex-1 items-center justify-center gap-1 rounded-md border px-2 text-[8px] font-semibold disabled:opacity-40',
                    targetLane && targetLane.running > 0
                      ? 'border-olympus-gold/35 text-olympus-gold hover:bg-olympus-gold/10'
                      : 'border-olympus-green/40 bg-olympus-green/15 text-olympus-green hover:bg-olympus-green/25',
                  )}
                >
                  {targetLane && targetLane.running > 0 ? <CirclePause size={10} /> : <CirclePlay size={10} />}
                  {busy === `lane:${targetSlug}` || busy === `continue:${targetSlug}`
                    ? (pt ? 'aplicando…' : 'working…')
                    : targetLane && targetLane.running > 0
                      ? (pt ? `pausar ${targetSlug}` : `pause ${targetSlug}`)
                      : (pt ? `retomar ${targetSlug || '—'}` : `resume ${targetSlug || '—'}`)}
                </button>
              </div>
            </div>
          </div>

          <CapacityCard active={active} />

          {lanes.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1" data-global-parthenon-lanes>
              {lanes.map((lane) => {
                const running = lane.running > 0;
                const isBusy = busy === `lane:${lane.slug}` || busy === `continue:${lane.slug}` || busy === `pause:${lane.slug}`;
                return (
                  <div key={lane.slug} className={cn('flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[8px] font-mono', running ? 'border-olympus-cyan/35 bg-olympus-cyan/10 text-olympus-cyan' : lane.parked ? 'border-olympus-gold/35 bg-olympus-gold/10 text-olympus-gold' : 'border-olympus-gold/15 text-olympus-text-dim')}>
                    <button type="button" onClick={() => onOpenProject(lane.slug)} className="flex items-center gap-1 hover:text-olympus-text" data-tip={`${pt ? 'Abrir' : 'Open'} ${lane.slug}${lane.lastAction ? ` · ${lane.lastAction}` : ''}`}>
                      <FolderOpen size={9} />
                      <span className="max-w-[110px] truncate">{lane.slug}</span>
                      <span className="text-[7px] opacity-70">{lane.health}</span>
                    </button>
                    <button
                      type="button"
                      disabled={!!busy}
                      onClick={() => void toggleLane(lane)}
                      aria-label={running ? `${pt ? 'Pausar' : 'Pause'} ${lane.slug}` : `${pt ? 'Retomar' : 'Resume'} ${lane.slug}`}
                      className="rounded p-0.5 hover:bg-olympus-gold/15 disabled:opacity-40"
                    >
                      {isBusy ? <Workflow size={9} className="animate-spin" /> : running ? <CirclePause size={9} /> : <CirclePlay size={9} />}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

    </section>
  );
}
