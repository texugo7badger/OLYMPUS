/**
 * SubscriptionLimits — v0.1.59: live limits window.
 * Favorites trio: ChatGPT (GPT), OpenCode Go/Go Plus (pay-to-go credit is part
 * of the connected GO subscription) and Cloudflare Workers AI.
 * Free lanes: NVIDIA, OpenCode, OpenCode GO and OpenRouter.
 * Theme tokens only; all strings localized (8 languages).
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Gauge, RefreshCw } from 'lucide-react';
import type { SubscriptionLimit, SubscriptionSnapshot, SubscriptionWindow } from '@/lib/subscriptions';
import { cn } from '@/lib/utils';
import { t, useLanguage, type Language } from '@/lib/i18n';

function fmtPct(n: number | null): string {
  if (n == null || !Number.isFinite(n)) return '—';
  return `${Math.round(n)}%`;
}
function fmtReset(iso: string | null, now: number, lang: Language): string {
  if (!iso) return '';
  const ms = Date.parse(iso) - now;
  if (!Number.isFinite(ms) || ms <= 0) return t('limits.reset', lang);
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
function statusLabel(status: SubscriptionLimit['status'], lang: Language): string {
  const key = `limits.status.${status}`;
  const value = t(key, lang);
  return value === key ? t('limits.status.unavailable', lang) : value;
}
function statusTone(status: SubscriptionLimit['status']): string {
  switch (status) {
    case 'live':
    case 'connected': return 'text-olympus-green';
    case 'rate-limited': return 'text-olympus-red';
    case 'auth-expired': return 'text-olympus-amber-soft';
    case 'not-connected': return 'text-olympus-text-dim';
    default: return 'text-olympus-amber-soft';
  }
}
function windowLabel(w: SubscriptionWindow, lang: Language): string {
  if (w.id === 'weekly') return t('limits.week', lang);
  if (w.id === 'monthly') return t('limits.month', lang);
  return w.label;
}

function WindowRow({ w, now, lang }: { w: SubscriptionWindow; now: number; lang: Language }) {
  const used = w.usedPct;
  const remaining = w.remainingPct;
  const estimated = w.status === 'estimated' || (used == null && remaining == null);
  return (
    <div
      className="flex items-center gap-2"
      data-window={w.id}
      data-tip={`${windowLabel(w, lang)}: ${used == null ? t('limits.unknown', lang) : t('limits.used', lang, { pct: fmtPct(used) })} · ${remaining == null ? t('limits.unknown', lang) : t('limits.freeLeft', lang, { pct: fmtPct(remaining) })}${w.resetAt ? ` · ${t('limits.reset', lang)} ${new Date(w.resetAt).toLocaleString()}` : ''}`}
    >
      <span className="w-16 shrink-0 truncate text-[8px] font-mono uppercase text-olympus-text-dim">{windowLabel(w, lang)}</span>
      <div className="h-1 flex-1 overflow-hidden rounded bg-olympus-bg">
        <div className={cn('h-full w-full origin-left rounded', tint(used))} style={{ transform: `scaleX(${used == null ? 0 : Math.min(1, used / 100)})`, transition: 'transform .4s ease' }} />
      </div>
      <span className={cn('w-9 shrink-0 text-right text-[8px] font-mono tabular-nums', textTint(used))}>{used == null ? '—' : fmtPct(used)}</span>
      <span className="w-16 shrink-0 text-right text-[7.5px] font-mono text-olympus-text-dim">
        {estimated && remaining == null ? t('limits.estimated', lang) : remaining == null ? '—' : t('limits.freeLeft', lang, { pct: fmtPct(remaining) })}
      </span>
      <span className="w-12 shrink-0 text-right text-[7.5px] font-mono text-olympus-text-dim">{fmtReset(w.resetAt, now, lang)}</span>
    </div>
  );
}

function ProviderCard({ provider, now, lang }: { provider: SubscriptionLimit; now: number; lang: Language }) {
  const windows = provider.windows ?? [];
  return (
    <div className="min-w-0 rounded-md border border-olympus-gold/10 bg-olympus-bg/30 px-2 py-1.5" data-provider={provider.id} data-status={provider.status} data-tier={provider.tier}>
      <div className="flex items-center gap-1.5">
        <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', (provider.status === 'live' || provider.status === 'connected') ? 'bg-olympus-green' : provider.status === 'rate-limited' ? 'bg-olympus-red' : 'bg-olympus-text-dim/50')} />
        <span className="truncate text-[9px] font-mono font-semibold text-olympus-text">{provider.label}</span>
        {provider.plan && <span className="truncate rounded bg-olympus-gold/10 px-1 text-[7.5px] font-mono uppercase text-olympus-gold">{provider.plan}</span>}
        <span className={cn('ml-auto shrink-0 text-[8px] font-mono', statusTone(provider.status))}>{statusLabel(provider.status, lang)}</span>
      </div>
      {windows.length > 0 && (
        <div className="mt-1 space-y-1">
          {windows.map((w) => <WindowRow key={`${provider.id}:${w.id}`} w={w} now={now} lang={lang} />)}
        </div>
      )}
      {provider.message && (
        <p className="mt-1 line-clamp-2 text-[7.5px] font-mono leading-relaxed text-olympus-text-dim" data-tip={provider.message}>{provider.message}</p>
      )}
    </div>
  );
}

export default function SubscriptionLimits({ token }: { token?: string | null } = {}) {
  const language = useLanguage();
  const [data, setData] = useState<SubscriptionSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async (force = false) => {
    setBusy(true);
    try {
      const r = await fetch(`/api/olympus/subscriptions${force ? '?refresh=1' : ''}`, { cache: 'no-store', headers: token ? { 'x-olympus-token': token } : undefined });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      setData(d as SubscriptionSnapshot);
      setError(null);
      setNow(Date.now());
    } catch {
      setError(t('limits.error', language));
    } finally { setBusy(false); }
  }, [language, token]);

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
  const favorites = providers.filter((p) => p.tier === 'favorite' || p.id === 'opencode-go' || p.id === 'chatgpt');
  const freeLanes = providers.filter((p) => p.tier === 'free');
  return (
    <section className="w-full rounded-lg border border-olympus-gold/15 bg-olympus-panel/60 p-2" data-subscription-limits>
      <div className="flex items-center gap-2">
        <Gauge size={11} className="shrink-0 text-olympus-cyan" />
        <span className="text-[9px] font-mono uppercase tracking-wide text-olympus-text-dim">{t('limits.title', language)}</span>
        {data?.combined && (
          <span className="truncate text-[8px] font-mono text-olympus-text-dim">
            {t('limits.connected', language, { connected: data.combined.connected, total: data.combined.total })}
            {data.combined.worstRemainingPct != null ? ` · ${t('limits.worst', language, { pct: fmtPct(data.combined.worstRemainingPct) })}` : ''}
          </span>
        )}
        <button type="button" onClick={() => void load(true)} aria-label={t('limits.refresh', language)} data-tip={t('limits.refresh', language)} className="ml-auto rounded p-0.5 text-olympus-text-dim hover:text-olympus-gold">
          <RefreshCw size={10} className={busy ? 'animate-spin' : ''} />
        </button>
      </div>
      {error && <p className="mt-1 text-[8px] font-mono text-olympus-amber-soft">{error}</p>}

      <div className="mt-2 text-[8px] font-mono uppercase tracking-wide text-olympus-text-dim">{t('limits.favorites', language)}</div>
      <div className="mt-1 grid grid-cols-1 gap-1.5 lg:grid-cols-3">
        {favorites.map((p) => <ProviderCard key={p.id} provider={p} now={now} lang={language} />)}
      </div>

      {freeLanes.length > 0 && (
        <>
          <div className="mt-2 text-[8px] font-mono uppercase tracking-wide text-olympus-text-dim">{t('limits.free', language)}</div>
          <div className="mt-1 grid grid-cols-1 gap-1.5 lg:grid-cols-2">
            {freeLanes.map((p) => <ProviderCard key={p.id} provider={p} now={now} lang={language} />)}
          </div>
        </>
      )}

      <div className="mt-2 flex items-center gap-1.5 text-[7.5px] font-mono text-olympus-text-dim">
        {data?.combined && data.combined.connected > 0 ? <CheckCircle2 size={9} className="text-olympus-green" /> : <AlertTriangle size={9} className="text-olympus-amber-soft" />}
        <span>{t('limits.connectHint', language)}</span>
      </div>
    </section>
  );
}
