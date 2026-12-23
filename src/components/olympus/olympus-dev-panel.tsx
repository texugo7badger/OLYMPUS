/**
 * olympus-dev-panel.tsx — v0.2.11: private owner-only developer workflow deck.
 *
 * Rendered in Apollo Global. It only appears for the local OLYMPUS owner and
 * only ever acts on the `olympus` project: background daily/weekly passes on
 * `dev`, economical ECO execution, Astra planning behind an explicit spend
 * permission, background validation, and a reviewed dev → main PR with a
 * stable-channel updater notification. Nothing here installs an update or
 * touches `main` by itself.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Activity, Check, ChevronDown, ChevronUp, Clock, Code2, GitBranch,
  GitPullRequest, Loader2, Lock, Moon, Play, RefreshCw, ShieldCheck,
  Sparkles, Square, X,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/lib/i18n';

type Cadence = 'daily' | 'weekly';

interface DevConfig {
  enabled: boolean;
  cadence: Cadence;
  dailyHour: number;
  weeklyDay: number;
  weeklyHour: number;
  overnight: { enabled: boolean; startHour: number; hours: number; maxHops: number };
  economy: { tier: 'ECO'; allowPayg: false; allowBurn: false; collect: string[] };
  promotion: { notifyOwner: boolean; autoCheckUpdater: boolean };
  tests: { enabled: boolean };
}

interface AstraRequest {
  id: string; kind: string; task: string; reason: string;
  status: 'pending' | 'approved' | 'denied' | 'expired';
  createdAt: string; decidedAt: string | null; expiresAt: string | null;
  estimate: {
    model: string; calls: number; estimatedTokensIn: number; estimatedTokensOut: number;
    billing: string; payg: false; note: string;
  };
}

interface DevPayload {
  ok: boolean;
  available: boolean;
  owner: boolean;
  claimable?: boolean;
  scope: string;
  config?: DevConfig;
  state?: {
    pid: number | null; loopAlive: boolean; loopStartedAt: string | null; heartbeatAt: string | null;
    lastRun: { kind: string; startedAt: string; endedAt: string; ok: boolean; summary: string } | null;
    lastValidation: { at: string; ok: boolean; skipped?: boolean; commit: string | null; durationMs: number } | null;
    ready: { at: string; version: string; commit: string; important: boolean; notified: boolean; updaterRequested: boolean } | null;
    astraRequests: AstraRequest[];
  };
  repo?: {
    found: boolean; branch: string | null; head?: string | null; dirty?: number;
    commitsAhead?: number; version?: string; verified: boolean;
  };
  schedule?: {
    now: string; nextRunAt: string; nextKind: string; nextOvernightAt: string; overnightOpen: boolean;
  };
  astra?: { pending: AstraRequest | null; approved: AstraRequest | null };
  overnight?: { alive: boolean; state: { status?: string; completed?: number; total?: number } | null };
}

interface Props {
  active?: boolean;
}

function relative(iso: string | null | undefined, pt: boolean): string {
  if (!iso) return pt ? 'nunca' : 'never';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return pt ? 'nunca' : 'never';
  const diff = Date.now() - t;
  const abs = Math.abs(diff);
  const min = Math.round(abs / 60_000);
  if (abs < 60_000) return pt ? 'agora' : 'just now';
  if (min < 60) return diff >= 0 ? (pt ? `há ${min}min` : `${min}m ago`) : (pt ? `em ${min}min` : `in ${min}m`);
  const h = Math.round(min / 60);
  if (h < 48) return diff >= 0 ? (pt ? `há ${h}h` : `${h}h ago`) : (pt ? `em ${h}h` : `in ${h}h`);
  const d = Math.round(h / 24);
  return diff >= 0 ? (pt ? `há ${d}d` : `${d}d ago`) : (pt ? `em ${d}d` : `in ${d}d`);
}

function clock(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' });
}

export default function OlympusDevPanel({ active = true }: Props) {
  const language = useLanguage();
  const pt = language === 'pt-BR';
  const [data, setData] = useState<DevPayload | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const [cadenceDraft, setCadenceDraft] = useState<Cadence | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/olympus/dev?slug=olympus', { cache: 'no-store' });
      if (!r.ok) return;
      const d = (await r.json()) as DevPayload;
      setData(d);
      if (d?.config?.cadence) setCadenceDraft((prev) => prev ?? d.config!.cadence);
    } catch { /* keep the last snapshot */ }
  }, []);

  useEffect(() => {
    if (!active) return;
    void load();
    const iv = setInterval(() => { void load(); }, 15_000);
    return () => clearInterval(iv);
  }, [active, load]);

  const post = useCallback(async (action: string, extra: Record<string, unknown> = {}) => {
    setBusy(action);
    try {
      const r = await fetch('/api/olympus/dev', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, slug: 'olympus', ...extra }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d?.ok === false) {
        if (d?.code === 'astra-permission-required') {
          toast.message(pt ? 'Astra precisa da sua permissão' : 'Astra needs your permission', {
            description: pt ? 'O pedido foi criado com a estimativa de gasto na assinatura.' : 'The request was created with a subscription spend estimate.',
          });
        } else {
          throw new Error(d?.error || `HTTP ${r.status}`);
        }
      } else {
        toast.success(pt ? 'Feito' : 'Done');
      }
      await load();
      return d;
    } catch (e: any) {
      toast.error(pt ? 'Ação falhou' : 'Action failed', { description: e?.message || String(e) });
      return null;
    } finally {
      setBusy(null);
    }
  }, [load, pt]);

  if (!data) return null;

  // Other users never see the private developer workflow.
  if (!data.available) {
    if (!data.claimable) return null;
    return (
      <section className="shrink-0 border-b border-olympus-gold/10 px-4 py-2" aria-label={pt ? 'Fluxo de desenvolvimento privado' : 'Private developer workflow'} data-olympus-dev-panel>
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-olympus-gold/20 bg-olympus-bg px-3 py-2 text-[9px] font-mono text-olympus-text-dim">
          <Lock size={11} className="text-olympus-gold" />
          <span className="text-olympus-gold">{pt ? 'OLYMPUS DEV · privado' : 'OLYMPUS DEV · private'}</span>
          <span className="min-w-0 flex-1 truncate">{pt ? 'Este checkout é o repositório do dono. Ativar o fluxo de autodesenvolvimento em dev?' : 'This checkout is the owner repository. Enable the background dev workflow on dev?'}</span>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void post('claim-owner', { confirm: true })}
            className="rounded-lg border border-olympus-gold/40 bg-olympus-gold/10 px-2 py-1 text-[8px] font-mono uppercase tracking-wider text-olympus-gold hover:bg-olympus-gold/20 disabled:opacity-50"
          >
            {pt ? 'Ativar como DEV' : 'Enable as DEV'}
          </button>
        </div>
      </section>
    );
  }

  const config = data.config!;
  const state = data.state!;
  const repo = data.repo;
  const schedule = data.schedule;
  const pending = data.astra?.pending ?? null;
  const approved = data.astra?.approved ?? null;
  const overnightAlive = Boolean(data.overnight?.alive);
  const loopAlive = Boolean(state.loopAlive);
  const validation = state.lastValidation;
  const ready = state.ready;
  const cadence = cadenceDraft ?? config.cadence;
  const branchOk = repo?.branch === 'dev';
  const verified = Boolean(repo?.verified);

  return (
    <section className="shrink-0 border-b border-olympus-gold/10 px-4 py-2" aria-label={pt ? 'Fluxo de desenvolvimento OLYMPUS' : 'OLYMPUS developer workflow'} data-olympus-dev-panel>
      <div className="overflow-hidden rounded-xl border border-olympus-gold/20 bg-olympus-bg">
        <div className="flex flex-wrap items-center gap-1.5 border-b border-olympus-gold/10 px-2.5 py-1.5">
          <Code2 size={11} className="text-olympus-gold" />
          <span className="text-[8px] font-mono uppercase tracking-[0.22em] text-olympus-gold">{pt ? 'OLYMPUS DEV' : 'OLYMPUS DEV'}</span>
          <span className="rounded border border-olympus-gold/25 bg-olympus-gold/5 px-1 py-0.5 text-[7px] font-mono text-olympus-gold" data-tip={pt ? 'Escopo: somente o projeto olympus' : 'Scope: the olympus project only'}>olympus</span>
          <span className={cn('rounded px-1.5 py-0.5 text-[7px] font-mono', loopAlive ? 'bg-olympus-green/10 text-olympus-green' : 'bg-olympus-gold/10 text-olympus-gold')}>
            {loopAlive ? (pt ? 'loop ativo' : 'loop alive') : (pt ? 'loop parado' : 'loop stopped')}
          </span>
          <span className="rounded bg-olympus-cyan/10 px-1.5 py-0.5 text-[7px] font-mono text-olympus-cyan">{config.economy.tier} · {pt ? 'sem PAYG' : 'no PAYG'}</span>
          <span className="flex items-center gap-1 rounded border border-olympus-gold/15 px-1.5 py-0.5 text-[7px] font-mono text-olympus-text-dim">
            <GitBranch size={8} /> dev → main
          </span>
          <span className={cn('flex items-center gap-1 rounded px-1.5 py-0.5 text-[7px] font-mono', verified ? 'bg-olympus-green/10 text-olympus-green' : 'bg-olympus-red/10 text-olympus-red')} data-tip={verified ? 'owner repository verified' : 'remote is not the owner repository'}>
            <ShieldCheck size={8} /> {verified ? 'owner repo' : 'unverified'}
          </span>
          <span className="ml-auto flex items-center gap-1">
            <button type="button" onClick={() => void load()} aria-label={pt ? 'Atualizar' : 'Refresh'} className="rounded p-0.5 text-olympus-text-dim hover:text-olympus-gold">
              <RefreshCw size={11} className={busy === 'refresh' ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              aria-label={open ? (pt ? 'Recolher DEV' : 'Collapse DEV') : (pt ? 'Expandir DEV' : 'Expand DEV')}
              className="rounded p-0.5 text-olympus-text-dim hover:text-olympus-gold"
            >
              {open ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </button>
          </span>
        </div>

        {open && (
          <div className="space-y-2 px-2.5 py-2">
            <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-olympus-gold/10 bg-olympus-card/30 px-2 py-1.5">
                <div className="flex items-center gap-1 text-[7px] font-mono uppercase tracking-wide text-olympus-text-dim"><Clock size={8} /> {pt ? 'Próxima passada' : 'Next pass'}</div>
                <div className="mt-0.5 text-[9px] font-mono text-olympus-gold">{clock(schedule?.nextRunAt)} · {schedule?.nextKind ?? config.cadence}</div>
                <div className="text-[7px] font-mono text-olympus-text-dim">{relative(schedule?.nextRunAt, pt)}</div>
              </div>
              <div className="rounded-lg border border-olympus-gold/10 bg-olympus-card/30 px-2 py-1.5">
                <div className="flex items-center gap-1 text-[7px] font-mono uppercase tracking-wide text-olympus-text-dim"><Activity size={8} /> {pt ? 'Última passada' : 'Last pass'}</div>
                <div className={cn('mt-0.5 truncate text-[9px] font-mono', state.lastRun?.ok ? 'text-olympus-green' : 'text-olympus-gold')}>
                  {state.lastRun ? `${state.lastRun.kind} · ${state.lastRun.ok ? 'ok' : 'waiting'}` : (pt ? 'ainda não rodou' : 'not run yet')}
                </div>
                <div className="truncate text-[7px] font-mono text-olympus-text-dim" data-tip={state.lastRun?.summary}>{state.lastRun?.summary ?? (pt ? 'heartbeat a cada 30s' : 'heartbeat every 30s')}</div>
              </div>
              <div className="rounded-lg border border-olympus-gold/10 bg-olympus-card/30 px-2 py-1.5">
                <div className="flex items-center gap-1 text-[7px] font-mono uppercase tracking-wide text-olympus-text-dim"><GitBranch size={8} /> {pt ? 'Branch dev' : 'Dev branch'}</div>
                <div className={cn('mt-0.5 text-[9px] font-mono', branchOk ? 'text-olympus-cyan' : 'text-olympus-red')}>
                  {repo?.found ? `${repo.branch ?? '?'} @ ${repo.head ?? '?'}` : 'checkout not found'}
                </div>
                <div className="text-[7px] font-mono text-olympus-text-dim">
                  {repo?.found ? `v${repo.version || '?'} · ${repo.commitsAhead ?? 0} ahead · ${repo.dirty ?? 0} dirty` : '—'}
                </div>
              </div>
              <div className="rounded-lg border border-olympus-gold/10 bg-olympus-card/30 px-2 py-1.5">
                <div className="flex items-center gap-1 text-[7px] font-mono uppercase tracking-wide text-olympus-text-dim"><Check size={8} /> {pt ? 'Testes em background' : 'Background tests'}</div>
                <div className={cn('mt-0.5 text-[9px] font-mono', validation ? (validation.ok ? 'text-olympus-green' : 'text-olympus-red') : 'text-olympus-text-dim')}>
                  {validation ? (validation.ok ? `green · ${validation.commit ?? '?'}` : (validation.skipped ? 'skipped' : `failed · ${validation.commit ?? '?'}`)) : (pt ? 'sem validação' : 'no validation yet')}
                </div>
                <div className="text-[7px] font-mono text-olympus-text-dim">{validation ? `${relative(validation.at, pt)} · ${Math.round(validation.durationMs / 1000)}s` : 'tsc --noEmit'}</div>
              </div>
            </div>

            {ready && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-olympus-green/30 bg-olympus-green/5 px-2 py-1.5 text-[8px] font-mono text-olympus-green" data-dev-ready>
                <Sparkles size={11} />
                <span>{pt ? 'Mudança importante validada' : 'Important change validated'} · v{ready.version} @ {ready.commit.slice(0, 10)}</span>
                <span className="text-olympus-text-dim">{ready.notified ? (pt ? 'dono notificado · updater estável solicitado (sem auto-install)' : 'owner notified · stable updater requested (no auto-install)') : ''}</span>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void post('mark-updater-check')}
                  className="ml-auto rounded border border-olympus-green/40 px-2 py-0.5 text-[7px] font-mono uppercase tracking-wider hover:bg-olympus-green/10 disabled:opacity-50"
                >
                  {pt ? 'Re-notificar updater' : 'Re-notify updater'}
                </button>
              </div>
            )}

            {pending && (
              <div className="rounded-lg border border-olympus-purple/35 bg-olympus-purple/5 px-2 py-1.5" data-dev-astra-pending>
                <div className="flex flex-wrap items-center gap-1.5 text-[8px] font-mono text-olympus-purple">
                  <Sparkles size={11} />
                  <span className="uppercase tracking-wide">{pt ? 'Permissão Astra necessária' : 'Astra permission needed'}</span>
                  <span className="rounded bg-olympus-purple/10 px-1 py-0.5 text-[7px]">{pending.kind}</span>
                  <span className="ml-auto text-olympus-text-dim">{relative(pending.createdAt, pt)}</span>
                </div>
                <p className="mt-1 text-[8px] font-mono text-olympus-text-dim">{pending.task}</p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[7px] font-mono text-olympus-text-dim">
                  <span className="rounded border border-olympus-gold/20 px-1 py-0.5">{pending.estimate.model}</span>
                  <span>{pending.estimate.calls} {pt ? 'chamada(s)' : 'call(s)'}</span>
                  <span>~{pending.estimate.estimatedTokensIn.toLocaleString()} in / ~{pending.estimate.estimatedTokensOut.toLocaleString()} out tokens</span>
                  <span className="rounded bg-olympus-green/10 px-1 py-0.5 text-olympus-green">{pt ? 'assinatura' : 'subscription'} · {pt ? 'sem PAYG' : 'no PAYG'}</span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void post('approve-astra', { id: pending.id, confirm: true })}
                    className="flex items-center gap-1 rounded-lg border border-olympus-green/40 bg-olympus-green/10 px-2 py-1 text-[8px] font-mono uppercase tracking-wider text-olympus-green hover:bg-olympus-green/20 disabled:opacity-50"
                  >
                    {busy === 'approve-astra' ? <Loader2 size={9} className="animate-spin" /> : <Check size={9} />} {pt ? 'Aprovar Astra' : 'Approve Astra'}
                  </button>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void post('deny-astra', { id: pending.id })}
                    className="flex items-center gap-1 rounded-lg border border-olympus-red/35 px-2 py-1 text-[8px] font-mono uppercase tracking-wider text-olympus-red hover:bg-olympus-red/10 disabled:opacity-50"
                  >
                    <X size={9} /> {pt ? 'Negar' : 'Deny'}
                  </button>
                  <span className="text-[7px] font-mono text-olympus-text-dim">{pending.estimate.note}</span>
                </div>
              </div>
            )}

            {approved && !pending && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-olympus-purple/25 bg-olympus-purple/5 px-2 py-1.5 text-[8px] font-mono text-olympus-purple" data-dev-astra-approved>
                <Sparkles size={10} />
                <span>{pt ? 'Astra aprovado' : 'Astra approved'} · {approved.kind}</span>
                <span className="text-olympus-text-dim">{pt ? 'válido até' : 'valid until'} {clock(approved.expiresAt)}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void post(config.enabled ? 'disable' : 'enable')}
                className={cn(
                  'flex items-center gap-1 rounded-lg border px-2 py-1 text-[8px] font-mono uppercase tracking-wider transition-colors disabled:opacity-50',
                  config.enabled ? 'border-olympus-green/40 bg-olympus-green/10 text-olympus-green' : 'border-olympus-gold/25 text-olympus-text-dim hover:text-olympus-gold',
                )}
                data-dev-toggle
              >
                {busy === 'enable' || busy === 'disable' ? <Loader2 size={9} className="animate-spin" /> : config.enabled ? <Square size={9} /> : <Play size={9} />}
                {config.enabled ? (pt ? 'Pausar loop' : 'Pause loop') : (pt ? 'Ligar loop' : 'Start loop')}
              </button>

              <div className="flex items-center overflow-hidden rounded-lg border border-olympus-gold/20">
                {(['daily', 'weekly'] as Cadence[]).map((c) => (
                  <button
                    key={c}
                    type="button"
                    disabled={busy !== null}
                    onClick={() => {
                      setCadenceDraft(c);
                      void post('update-config', { patch: { cadence: c } });
                    }}
                    className={cn(
                      'px-2 py-1 text-[8px] font-mono uppercase tracking-wider transition-colors disabled:opacity-50',
                      cadence === c ? 'bg-olympus-gold/15 text-olympus-gold' : 'text-olympus-text-dim hover:text-olympus-gold',
                    )}
                    data-dev-cadence={c}
                  >
                    {c === 'daily' ? (pt ? 'diário' : 'daily') : (pt ? 'semanal' : 'weekly')}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void post('run-now', { kind: 'collect' })}
                className="flex items-center gap-1 rounded-lg border border-olympus-gold/20 px-2 py-1 text-[8px] font-mono uppercase tracking-wider text-olympus-text-dim hover:text-olympus-gold disabled:opacity-50"
                data-dev-run="collect"
              >
                {busy === 'run-now' ? <Loader2 size={9} className="animate-spin" /> : <Activity size={9} />} {pt ? 'Coletar' : 'Collect'}
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void post('run-now', { kind: cadence })}
                className="flex items-center gap-1 rounded-lg border border-olympus-gold/20 px-2 py-1 text-[8px] font-mono uppercase tracking-wider text-olympus-text-dim hover:text-olympus-gold disabled:opacity-50"
                data-dev-run="validate"
              >
                <ShieldCheck size={9} /> {pt ? 'Validar dev agora' : 'Validate dev now'}
              </button>

              <button
                type="button"
                disabled={busy !== null || !config.overnight.enabled}
                onClick={() => void post('request-astra', { kind: 'overnight-plan' })}
                className="flex items-center gap-1 rounded-lg border border-olympus-purple/30 px-2 py-1 text-[8px] font-mono uppercase tracking-wider text-olympus-purple hover:bg-olympus-purple/10 disabled:opacity-50"
                data-dev-request-astra
              >
                <Sparkles size={9} /> {pt ? 'Pedir Astra' : 'Request Astra'}
              </button>

              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void post(overnightAlive ? 'stop-overnight' : 'start-overnight')}
                className={cn(
                  'flex items-center gap-1 rounded-lg border px-2 py-1 text-[8px] font-mono uppercase tracking-wider transition-colors disabled:opacity-50',
                  overnightAlive ? 'border-olympus-red/35 text-olympus-red hover:bg-olympus-red/10' : 'border-olympus-gold/25 text-olympus-gold hover:bg-olympus-gold/10',
                )}
                data-dev-overnight
                data-tip={pt ? `Janela da madrugada: ${config.overnight.startHour}h por ${config.overnight.hours}h, até ${config.overnight.maxHops} hops` : `Overnight window: ${config.overnight.startHour}:00 for ${config.overnight.hours}h, up to ${config.overnight.maxHops} hops`}
              >
                {overnightAlive ? <Square size={9} /> : <Moon size={9} />}
                {overnightAlive ? (pt ? 'Parar madrugada' : 'Stop overnight') : (pt ? 'Madrugada' : 'Overnight')}
              </button>

              <button
                type="button"
                disabled={busy !== null}
                onClick={() => {
                  if (!reviewed) {
                    toast.error(pt ? 'Marque a revisão antes do PR' : 'Mark the review before the PR');
                    return;
                  }
                  void post('promote', { reviewed: true, createPr: true });
                }}
                className="flex items-center gap-1 rounded-lg border border-olympus-cyan/35 bg-olympus-cyan/5 px-2 py-1 text-[8px] font-mono uppercase tracking-wider text-olympus-cyan hover:bg-olympus-cyan/15 disabled:opacity-50"
                data-dev-promote
              >
                {busy === 'promote' ? <Loader2 size={9} className="animate-spin" /> : <GitPullRequest size={9} />} {pt ? 'PR dev → main' : 'PR dev → main'}
              </button>

              <label className="ml-auto flex items-center gap-1 text-[7px] font-mono text-olympus-text-dim" data-tip={pt ? 'Exige testes verdes no dev, árvore limpa, mudança importante e PR revisado' : 'Requires green dev tests, clean tree, important change and a reviewed PR'}>
                <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} className="accent-olympus-gold" />
                {pt ? 'revisei o dev' : 'I reviewed dev'}
              </label>
            </div>

            <p className="truncate text-[7px] font-mono text-olympus-text-dim" data-tip={pt ? 'O app estável roda de main; o dev testa em background e só notifica o updater quando algo importante está pronto. Nada é instalado automaticamente.' : 'The stable app runs from main; dev tests in the background and only notifies the updater when something important is ready. Nothing installs automatically.'}>
              {pt
                ? `estável em main · dev em background · ECO ${config.economy.tier} · madrugada ${config.overnight.startHour}h/${config.overnight.hours}h · ${loopAlive ? 'heartbeat ' + relative(state.heartbeatAt, pt) : 'loop desligado'}`
                : `stable on main · dev in background · ECO ${config.economy.tier} · overnight ${config.overnight.startHour}:00/${config.overnight.hours}h · ${loopAlive ? 'heartbeat ' + relative(state.heartbeatAt, pt) : 'loop off'}`}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
