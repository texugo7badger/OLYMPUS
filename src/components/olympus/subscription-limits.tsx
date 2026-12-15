/**
 * SubscriptionLimits — v0.1.53: live combined limits for connected
 * subscriptions. Minimal OLYMPUS surface using theme tokens only.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Gauge, RefreshCw } from 'lucide-react';
import type { SubscriptionLimit, SubscriptionSnapshot, SubscriptionWindow } from '@/lib/subscriptions';
import { cn } from '@/lib/utils';

function fmtPct(n: number | null): string {
  if (n == null || !Number.isFinite(n)) return '—';
  return `${Math.round(n)}%`;
}
function fmtReset(iso: string | null, now: number): string {
  if (!iso) return '';
  const ms = Date.parse(iso) - now;
  if (!Number.isFinite(ms) || ms <= 0) return 'reset';
  const h = Math.floor(ms / 3600_000);
  const d = Math.floor(h / 24);
  if (d > 0) return `${d}d${h % 24}h`;
  if (h > 0) return `${h}h${Math.floor((ms % 3600_000) / 60_000)}m`;
  return `${Math.floor(ms / 60_000)}m`;
}
function tint(pct: number | null): string {
  if (pct == null) return 'bg-olympus-text-dim/30';
  if (pct >= 90) return 'bg-olympus-red';
  if (pct >= 70) return 'bg-olympus-gold';
  return 'bg-olympus-green';
}
function textTint(pct: number | null): string {
  if (pct == null) return 'text-olympus-text-dim';
  if (pct >= 90) return 'text-olympus-red';
  if (pct >= 70) return 'text-olympus-gold';
  return 'text-olympus-green';
}
function statusLabel(s: SubscriptionLimit['status']): string {
  switch (s) {
    case 'live': return 'ao vivo';
    case 'not-connected': return 'não conectado';
    case 'not-subscribed': return 'sem assinatura';
    case 'auth-expired': return 'reconecte';
    case 'rate-limited': return 'limite atingido';
    case 'error': return 'erro';
    default: return 'indisponível';
  }
}
function WindowRow({ w, now }: { w: SubscriptionWindow; now: number }) {
  const used = w.usedPct;
  const remaining = w.remainingPct;
  return (
    <div className="flex items-center gap-2" data-window={w.id} data-tip={`${w.label}: ${fmtPct(used)} usado · ${fmtPct(remaining)} livre${w.resetAt ? ` · reset ${new Date(w.resetAt).toLocaleString()}` : ''}`}>
      <span className="w-12 shrink-0 text-[8px] font-mono uppercase text-olympus-text-dim">{w.label}</span>
      <div className="h-1 flex-1 overflow-hidden rounded bg-olympus-bg">
        <div className={cn('h-full w-full origin-left rounded', tint(used))} style={{ transform: `scaleX(${used == null ? 0 : Math.min(1, used / 100)})`, transition: 'transform .4s ease' }} />
      </div>
      <span className={cn('w-9 shrink-0 text-right text-[8px] font-mono tabular-nums', textTint(used))}>{fmtPct(used)}</span>
      <span className="w-14 shrink-0 text-right text-[7.5px] font-mono text-olympus-text-dim">{remaining == null ? 'livre —' : `${fmtPct(remaining)} livre`}</span>
      <span className="w-12 shrink-0 text-right text-[7.5px] font-mono text-olympus-text-dim">{fmtReset(w.resetAt, now)}</span>
    </div>
  );
}

export default function SubscriptionLimits() {
  const [data, setData] = useState<SubscriptionSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async (force = false) => {
    setBusy(true);
    try {
      const r = await fetch(`/api/olympus/subscriptions${force ? '?refresh=1' : ''}`, { cache: 'no-store' });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      setData(d as SubscriptionSnapshot);
      setError(null);
      setNow(Date.now());
    } catch (e: any) {
      setError(e?.message || 'limites indisponíveis');
    } finally { setBusy(false); }
  }, []);

  useEffect(() => {
    try {
      const cached = localStorage.getItem('olympus:subscriptions-cache');
      if (cached) setData(JSON.parse(cached));
    } catch { /* private */ }
    void load();
    const poll = setInterval(() => { if (document.visibilityState !== 'hidden') void load(); }, 30_000);
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    return () => { clearInterval(poll); clearInterval(tick); };
  }, [load]);

  useEffect(() => {
    if (data) { try { localStorage.setItem('olympus:subscriptions-cache', JSON.stringify(data)); } catch { /* private */ } }
  }, [data]);

  const providers = data?.providers ?? [];
  return (
    <section className="w-full rounded-lg border border-olympus-gold/15 bg-olympus-panel/60 p-2" data-subscription-limits>
      <div className="flex items-center gap-2">
        <Gauge size={11} className="shrink-0 text-olympus-cyan" />
        <span className="text-[9px] font-mono uppercase tracking-wide text-olympus-text-dim">Assinaturas · limites ao vivo</span>
        {data?.combined && (
          <span className="truncate text-[8px] font-mono text-olympus-text-dim">
            {data.combined.connected}/{data.combined.total} conectadas{data.combined.worstRemainingPct != null ? ` · menor saldo ${fmtPct(data.combined.worstRemainingPct)}` : ''}
          </span>
        )}
        <button type="button" onClick={() => void load(true)} aria-label="Atualizar limites das assinaturas" className="ml-auto rounded p-0.5 text-olympus-text-dim hover:text-olympus-gold">
          <RefreshCw size={10} className={busy ? 'animate-spin' : ''} />
        </button>
      </div>
      {error && <p className="mt-1 text-[8px] font-mono text-olympus-amber-soft">{error}</p>}
      <div className="mt-1.5 grid grid-cols-1 gap-1.5 lg:grid-cols-2">
        {providers.map((p) => (
          <div key={p.id} className="min-w-0 rounded-md border border-olympus-gold/10 bg-olympus-bg/30 px-2 py-1.5" data-provider={p.id} data-status={p.status}>
            <div className="flex items-center gap-1.5">
              {p.status === 'live' ? <CheckCircle2 size={10} className="shrink-0 text-olympus-green" /> : <AlertTriangle size={10} className="shrink-0 text-olympus-text-dim" />}
              <span className="truncate text-[9px] font-mono text-olympus-text">{p.label}</span>
              {p.plan && <span className="rounded bg-olympus-gold/10 px-1 text-[7.5px] font-mono uppercase text-olympus-gold">{p.plan}</span>}
              {p.capUsd != null && <span className="text-[7.5px] font-mono text-olympus-text-dim">cap ${p.capUsd}</span>}
              <span className={cn('ml-auto text-[7.5px] font-mono', p.status === 'live' ? 'text-olympus-green' : p.status === 'rate-limited' || p.status === 'auth-expired' ? 'text-olympus-amber-soft' : 'text-olympus-text-dim')}>
                {statusLabel(p.status)}
              </span>
            </div>
            {p.windows.length > 0 ? (
              <div className="mt-1 space-y-1">
                {p.windows.map((w) => <WindowRow key={`${w.id}-${w.label}`} w={w} now={now} />)}
              </div>
            ) : (
              <p className="mt-1 text-[8px] font-mono leading-relaxed text-olympus-text-dim">{p.message || 'sem janelas disponíveis'}</p>
            )}
            {(p.credits || p.resetCredits != null) && (
              <div className="mt-1 flex items-center gap-2 text-[7.5px] font-mono text-olympus-text-dim">
                {p.credits && <span>créditos: {p.credits.unlimited ? 'ilimitado' : p.credits.hasCredits ? p.credits.balance ?? 'sim' : '0'}</span>}
                {p.resetCredits != null && <span>resets salvos: {p.resetCredits}</span>}
              </div>
            )}
            {p.status === 'live' && p.windows.length > 0 && p.message && <p className="mt-1 text-[7.5px] font-mono text-olympus-amber-soft">{p.message}</p>}
          </div>
        ))}
      </div>
      <p className="mt-1.5 text-[7px] font-mono leading-relaxed text-olympus-text-dim">
        Fonte: endpoints de uso via auth local do OpenCode/Codex (somente leitura; chaves nunca saem daqui). Falha de rede aparece como indisponível, nunca como 0%.
      </p>
    </section>
  );
}
