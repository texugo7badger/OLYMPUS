/**
 * model-pulse.tsx — v0.2.11: visible active model per god, Astra phase policy
 * with explicit estimated permission, Sol 6.2 fallback and ChatGPT 5h/month
 * quota (official API or browser-measured fallback). Also surfaces the
 * Cloudflare Workers AI local daily neuron budget.
 *
 * Compact by default: one status row + the Astra permission line; the god grid
 * and active-hop detail open on demand.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Cpu, ShieldCheck, Sparkles } from 'lucide-react';
import { useLanguage } from '@/lib/i18n';
import { globalV0211Extra } from '@/lib/i18n-global-v0211';
import { useDocVisible } from '@/lib/use-doc-visible';
import { cn } from '@/lib/utils';

interface GodModel {
  id: string;
  configured: string | null;
  effective: string | null;
  activeModel: string | null;
  dispatched: string | null;
  source: string;
  phaseModels: { plan: string | null; review: string | null; judge: string | null; write: string | null };
  predicted: { plan: string | null; review: string | null; judge: string | null; write: string | null };
}
interface AstraEstimate {
  model: string;
  calls: number;
  estimatedTokensIn: number;
  estimatedTokensOut: number;
  billing: string;
  payg: boolean;
  estimatedListUsd: number;
  estimatedChargeUsd: number;
  note: string;
}
interface AstraRequestRow {
  id: string;
  task: string;
  phase: string;
  reason: string;
  estimate: AstraEstimate;
  status: string;
  createdAt: string;
  expiresAt: string | null;
}
interface Pulse {
  ok: boolean;
  at: string;
  project: string | null;
  phaseRoutingEnabled: boolean;
  astra: {
    model: string; state: string; available: boolean; permitted: boolean; reason: string; source: string;
    windows: { h5: number | null; monthly: number | null };
    capturedAt: string | null;
    provenance?: {
      source: string; capturedAt: string | null; browserFile: string | null;
      browser: { capturedAt: string; h5UsedPct: number; monthlyUsedPct: number; plan: string | null } | null;
      ageMs: number | null; note: string;
    };
    permission?: {
      granted: boolean;
      grant: AstraRequestRow | null;
      pending: AstraRequestRow | null;
      defaultEstimate: AstraEstimate;
      note: string;
    };
  };
  sol?: { model: string; available: boolean; reason: string };
  dispatched?: { project: string; hopId: string; god: string; model: string; at: string; status: string } | null;
  executor: {
    model: string; available: boolean; reason: string;
    budget?: { state: string; reason: string; usedNeurons: number | null; limitNeurons: number; usableRemainingNeurons: number | null; resetAt: string };
  };
  active: {
    project: string; hopId: string; god: string; phase: string; model: string | null;
    dispatched?: string | null;
    preset?: string; talent?: string | null; build?: string | null;
    demigods?: string[]; skills?: string[]; mcps?: string[]; artifacts?: string[];
    permissions?: { tools: number; paths: number; deniedTools: number };
  } | null;
  gods: GodModel[];
}

function shortModel(model: string | null | undefined): string {
  if (!model) return '—';
  if (model.startsWith('cloudflare-workers-ai/@cf/')) return `CF ${model.split('/').pop()}`;
  if (model.startsWith('opencode-go/')) return `GO ${model.slice('opencode-go/'.length)}`;
  if (model.startsWith('openai/')) return model.slice('openai/'.length);
  return model.length > 30 ? `${model.slice(0, 28)}…` : model;
}
function pct(v: number | null | undefined): string {
  return v == null ? '—' : `${Math.round(v)}%`;
}
function fmt(n: number | null | undefined): string {
  return n == null ? '—' : Math.round(n).toLocaleString('en-US');
}
function usd(n: number | null | undefined): string {
  if (n == null) return '—';
  return `$${n.toFixed(n < 0.01 ? 4 : 2)}`;
}

export default function ModelPulse({ project }: { project?: string | null } = {}) {
  const language = useLanguage();
  const pt = language === 'pt-BR';
  const gx = globalV0211Extra(language);
  const visible = useDocVisible();
  const [pulse, setPulse] = useState<Pulse | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/olympus/model-pulse${project ? `?project=${encodeURIComponent(project)}` : ''}`, { cache: 'no-store' });
      if (!r.ok) return;
      const d = await r.json();
      if (d?.ok) setPulse(d);
    } catch { /* last good pulse stays */ }
  }, [project]);

  useEffect(() => {
    if (!visible) return;
    void load();
    const iv = setInterval(() => { void load(); }, 10_000);
    return () => { clearInterval(iv); };
  }, [visible, load]);

  const act = async (action: 'request' | 'approve' | 'deny' | 'revoke', payload: Record<string, unknown> = {}) => {
    setBusy(action);
    try {
      const r = await fetch('/api/olympus/astra-permission', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...(action === 'request' ? {} : { confirm: true }), ...payload }),
      });
      if (r.ok) await load();
    } catch { /* offline */ }
    finally { setBusy(null); }
  };

  if (!pulse) return null;
  const permission = pulse.astra.permission;
  const granted = Boolean(permission?.granted ?? pulse.astra.permitted);
  const pending = permission?.pending ?? null;
  const grant = permission?.grant ?? null;
  const astraTone = !pulse.astra.available
    ? (pulse.astra.state === 'unverified'
      ? 'border-olympus-gold/35 bg-olympus-gold/5 text-olympus-gold'
      : 'border-olympus-red/25 bg-olympus-red/5 text-olympus-red')
    : granted
      ? 'border-olympus-green/35 bg-olympus-green/5 text-olympus-green'
      : 'border-olympus-gold/35 bg-olympus-gold/5 text-olympus-gold';
  const astraLabel = pulse.astra.available
    ? granted
      ? gx.astraAvailablePermitted
      : gx.astraAvailablePermissionRequired
    : pulse.astra.state === 'unverified'
      ? gx.astraOAuthUnmeasured
      : pulse.astra.state === 'exhausted'
        ? gx.astraExhausted
        : gx.astraUnavailable;
  const quota = pulse.astra.windows;
  const budget = pulse.executor.budget;
  const budgetTone = pulse.executor.available
    ? 'border-olympus-cyan/30 text-olympus-cyan'
    : 'border-olympus-red/25 text-olympus-red';

  return (
    <section className="shrink-0 border-b border-olympus-gold/10 bg-olympus-panel/30 px-3 py-1.5" data-model-pulse data-astra-state={pulse.astra.state} data-astra-permitted={granted ? 'true' : 'false'}>
      <div className="flex flex-wrap items-center gap-1.5 text-[8px] font-mono">
        <span className="flex items-center gap-1 text-olympus-text-dim"><Cpu size={10} /> {pt ? 'Modelos' : 'Models'}</span>
        <span className={cn('flex items-center gap-1 rounded border px-1.5 py-0.5', astraTone)} data-astra-pill data-quota-provenance={pulse.astra.provenance?.source || pulse.astra.source} data-tip={pulse.astra.provenance?.note}>
          <Sparkles size={9} />
          {astraLabel}
          <span className="text-olympus-text-dim">· 5h {pct(quota.h5)} · {gx.monthLabel} {pct(quota.monthly)}</span>
          {pulse.astra.provenance?.source === 'browser' && (
            <span className="rounded bg-olympus-purple/10 px-1 text-olympus-purple">
              {pt ? 'navegador' : 'browser'} · {pulse.astra.provenance.capturedAt ? new Date(pulse.astra.provenance.capturedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}
            </span>
          )}
          {pulse.astra.provenance?.source === 'live-api' && (
            <span className="rounded bg-olympus-green/10 px-1 text-olympus-green">{pt ? 'API' : 'API'}</span>
          )}
        </span>
        {pulse.sol && (
          <span
            className={cn('flex items-center gap-1 rounded border px-1.5 py-0.5', pulse.sol.available ? 'border-olympus-cyan/30 text-olympus-cyan' : 'border-olympus-red/25 text-olympus-red')}
            data-sol-pill
            data-sol-available={pulse.sol.available ? 'true' : 'false'}
            data-tip={pulse.sol.reason}
          >
            {shortModel(pulse.sol.model)}
          </span>
        )}
        <span className={cn('rounded border px-1.5 py-0.5', budgetTone)} data-executor-budget={budget?.state ?? 'unknown'} data-tip={pulse.executor.reason}>
          {pt ? 'Executor' : 'Executor'}: {shortModel(pulse.executor.model)}
          {budget && <span className="ml-1 text-olympus-text-dim">· {fmt(budget.usedNeurons)}/{fmt(budget.limitNeurons)} {gx.neuronsLabel}</span>}
        </span>
        {pulse.active && (
          <span className="rounded bg-olympus-cyan/10 px-1.5 py-0.5 text-olympus-cyan" data-active-model>
            {pt ? 'agora' : 'now'}: {pulse.active.project} · {pulse.active.god} · {pulse.active.hopId} · {shortModel(pulse.active.model)}
          </span>
        )}
        <button
          type="button"
          onClick={() => setDetailsOpen((v) => !v)}
          aria-expanded={detailsOpen}
          data-model-pulse-toggle
          className="ml-auto flex items-center gap-1 rounded px-1.5 py-0.5 text-[8px] font-mono text-olympus-text-dim transition-colors hover:text-olympus-gold"
        >
          {detailsOpen ? <ChevronUp size={10} /> : <ChevronDown size={10} />}
          {detailsOpen ? (pt ? 'menos' : 'less') : (pt ? 'detalhes' : 'details')}
        </button>
      </div>

      {/* Astra permission: always explicit, always with a spend estimate. */}
      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[7.5px] font-mono" data-astra-permission data-astra-permission-state={pending ? 'pending' : granted ? 'granted' : 'none'}>
        {pending ? (
          <>
            <span className="flex items-center gap-1 text-olympus-gold"><ShieldCheck size={9} /> {gx.astraPermissionNeeded}</span>
            <span className="text-olympus-text-dim">{pending.phase} · {pending.task.slice(0, 80)}</span>
            <span className="text-olympus-text" data-astra-estimate>
              {pending.estimate.calls}× · ~{fmt(pending.estimate.estimatedTokensIn)} in / ~{fmt(pending.estimate.estimatedTokensOut)} out · {pt ? 'assinatura' : 'subscription'} {usd(pending.estimate.estimatedChargeUsd)} · {pt ? 'lista' : 'list'} {usd(pending.estimate.estimatedListUsd)}{pending.estimate.payg ? ' · PAYG!' : ' · no PAYG'}
            </span>
            <button type="button" disabled={busy !== null} onClick={() => void act('approve', { id: pending.id })} data-astra-approve className="rounded border border-olympus-green/35 px-1.5 py-0.5 text-olympus-green hover:bg-olympus-green/10 disabled:opacity-40">
              {pt ? 'Aprovar' : 'Approve'}
            </button>
            <button type="button" disabled={busy !== null} onClick={() => void act('deny', { id: pending.id })} data-astra-deny className="rounded border border-olympus-red/30 px-1.5 py-0.5 text-olympus-red hover:bg-olympus-red/10 disabled:opacity-40">
              {pt ? 'Negar' : 'Deny'}
            </button>
          </>
        ) : granted ? (
          <>
            <span className="flex items-center gap-1 text-olympus-green"><ShieldCheck size={9} /> {pt ? 'Astra autorizado' : 'Astra permitted'}</span>
            {grant?.expiresAt && <span className="text-olympus-text-dim">{new Date(grant.expiresAt).toLocaleString()}</span>}
            <button type="button" disabled={busy !== null} onClick={() => void act('revoke')} data-astra-revoke className="rounded border border-olympus-gold/30 px-1.5 py-0.5 text-olympus-gold hover:bg-olympus-gold/10 disabled:opacity-40">
              {pt ? 'Revogar' : 'Revoke'}
            </button>
          </>
        ) : (
          <>
            <span className="text-olympus-text-dim">{gx.astraNeverUsed}</span>
            <button type="button" disabled={busy !== null} onClick={() => void act('request', { phase: 'plan', task: gx.interactivePlanTask, reason: 'Requested from the Global console' })} data-astra-request className="rounded border border-olympus-gold/35 px-1.5 py-0.5 text-olympus-gold hover:bg-olympus-gold/10 disabled:opacity-40">
              {gx.requestAstraPermission}
            </button>
          </>
        )}
      </div>

      {detailsOpen && (
        <>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[7.5px] font-mono text-olympus-text-dim">
            <span>{pulse.phaseRoutingEnabled ? gx.phasePolicy : (pt ? 'roteamento por fase desligado' : 'phase routing off')}</span>
            {pulse.astra.reason && !pulse.astra.available && (
              <span className="truncate text-olympus-text-dim" data-tip={pulse.astra.reason}>{pulse.astra.reason}</span>
            )}
            {!pulse.executor.available && pulse.executor.reason && (
              <span className="truncate text-olympus-amber-soft" data-tip={pulse.executor.reason} data-executor-reason>{pulse.executor.reason}</span>
            )}
          </div>
          <div className="mt-1.5 grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-5" data-god-models>
            {pulse.gods.map((g) => {
              const active = pulse.active?.god === g.id;
              const planAstra = g.predicted.plan === pulse.astra.model;
              const dispatched = g.dispatched;
              const shown = active ? (g.activeModel || g.effective) : (dispatched || g.effective);
              return (
                <div
                  key={g.id}
                  data-god-model={g.id}
                  data-active={active ? 'true' : 'false'}
                  data-configured={g.configured ?? ''}
                  data-effective={g.effective ?? ''}
                  data-dispatched={dispatched ?? ''}
                  data-source={g.source}
                  data-tip={`${g.id} · configured ${g.configured ?? '—'} · effective ${g.effective ?? '—'} · predicted write ${g.predicted.write ?? '—'} / plan ${g.predicted.plan ?? '—'} / review ${g.predicted.review ?? '—'} · dispatched ${dispatched ?? '—'}`}
                  className={cn(
                    'flex min-w-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[8px] font-mono',
                    active ? 'border-olympus-cyan/40 bg-olympus-cyan/10 text-olympus-cyan' : 'border-olympus-gold/10 text-olympus-text-dim',
                  )}
                >
                  <span className="shrink-0 font-semibold text-olympus-text">{g.id}</span>
                  <span className="truncate">{shortModel(shown)}</span>
                  {dispatched && g.effective && dispatched !== g.effective && !active && (
                    <span className="ml-auto shrink-0 rounded bg-olympus-purple/10 px-1 text-olympus-purple" data-tip={`last dispatched: ${dispatched}`}>ran</span>
                  )}
                  {planAstra && <span className="ml-auto shrink-0 rounded bg-olympus-gold/15 px-1 text-olympus-gold">Astra</span>}
                </div>
              );
            })}
          </div>
          {pulse.active && (
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[7.5px] font-mono text-olympus-text-dim" data-active-hop-context>
              <span className="text-olympus-cyan">{pt ? 'hop atual' : 'current hop'}: {pulse.active.project}/{pulse.active.hopId}</span>
              <span>{pt ? 'previsto' : 'predicted'}: {shortModel(pulse.active.model)}</span>
              <span data-active-dispatched>{pt ? 'despachado' : 'dispatched'}: {shortModel(pulse.active.dispatched)}</span>
              <span>{pt ? 'preset' : 'preset'}: {pulse.active.preset || '—'}</span>
              <span>{pt ? 'talento' : 'talent'}: {pulse.active.talent || (pulse.active.skills?.join(', ') || '—')}</span>
              <span>{pt ? 'build' : 'build'}: {pulse.active.build || '—'}</span>
              <span>{pt ? 'deuses' : 'gods'}: {pulse.active.god}</span>
              <span>{pt ? 'demigods' : 'demigods'}: {pulse.active.demigods?.length ? pulse.active.demigods.join(', ') : '—'}</span>
              <span>{pt ? 'MCPs' : 'MCPs'}: {pulse.active.mcps?.length ? pulse.active.mcps.join(', ') : '—'}</span>
              <span>{gx.permissionsLabel}: {pulse.active.permissions ? `${pulse.active.permissions.tools} tools · ${pulse.active.permissions.paths} paths` : '—'}</span>
            </div>
          )}
        </>
      )}
    </section>
  );
}
