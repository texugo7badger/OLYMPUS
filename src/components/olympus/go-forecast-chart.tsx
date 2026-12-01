/**
 * GoForecastChart — v0.0.89: "when will this run out, at the current pace?"
 *
 * The GO usage bar says how much was used; this chart says where the month is
 * heading. It plots the measured cumulative monthly percentage (the actual
 * ledger rows), the linear forecast to the renewal, the monthly limit and the
 * date the forecast crosses 100% — the same story the console tells, measured
 * locally and labelled as an estimate.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useEffect, useState } from 'react';
import { TrendingUp } from 'lucide-react';
import { useLanguage, t } from '@/lib/i18n';

interface Point { ts: string; pct: number }
interface Forecast {
  model: string; currentPct: number; dailyPct: number; projectedPct: number;
  hitAt: string | null; resetAt: string; periodStart: string; points: Point[];
}
interface Usage {
  ok?: boolean; plan?: string; source?: string; updatedAt?: string;
  windows?: { month?: { pct: number | null; model: string | null; resetAt: string | null } };
  forecast?: Forecast | null;
  account?: {
    monthlyPct: number | null; source: 'console' | 'mixed' | 'local';
    forecast?: Forecast | null; anchorAt?: string | null;
  };
  ledgerRows?: number;
  ledgerAgeMs?: number | null;
  warming?: boolean;
}

const PLAN_LABEL: Record<string, string> = { go: 'Go', 'go-plus': 'Go Plus', 'go-teams': 'Go Teams' };
const DAY = 86_400_000;

function dateLabel(ts?: string | null, withYear = false): string {
  if (!ts) return '—';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' }).toUpperCase();
}

function moneyPct(v: number): string {
  return `${v >= 100 ? Math.round(v) : v.toFixed(1).replace(/\.0$/, '')}%`;
}

const finite = (v: unknown, fallback = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const validDate = (v?: string | null): boolean => Number.isFinite(Date.parse(String(v ?? '')));

function sanitizeForecast(raw: Forecast | null | undefined): Forecast | null {
  if (!raw || !validDate(raw.periodStart) || !validDate(raw.resetAt)) return null;
  const points = Array.isArray(raw.points)
    ? raw.points
      .filter((p) => p && validDate(p.ts) && Number.isFinite(Number(p.pct)))
      .map((p) => ({ ts: String(p.ts), pct: Math.max(0, Math.min(999, Number(p.pct))) }))
      .sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts))
    : [];
  return {
    ...raw,
    currentPct: Math.max(0, finite(raw.currentPct)),
    projectedPct: Math.max(0, finite(raw.projectedPct)),
    dailyPct: Math.max(0, finite(raw.dailyPct)),
    points,
  };
}

export default function GoForecastChart() {
  const language = useLanguage();
  const [data, setData] = useState<Usage | null>(null);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    // v0.1.2 — cached-first: the last measured forecast paints before the
    // console read. A cold GO sync must never leave the chart as a skeleton
    // (the cost screen's "chart did not finish loading" specimen).
    try {
      const raw = localStorage.getItem('olympus:go-usage-cache');
      if (raw) {
        const cached = JSON.parse(raw);
        if (cached && typeof cached === 'object') setData(cached);
      }
    } catch { /* private mode */ }
    const load = async () => {
      // v0.1.12 — never abort at 12s and blank a chart that already has data.
      // The route is a compact-cache read; a slow response keeps the last
      // valid graph and shows "stale", it does not become a skeleton.
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 20_000);
      if (!cancelled) setRefreshing(true);
      try {
        const r = await fetch('/api/olympus/go-usage', { cache: 'no-store', signal: ctrl.signal });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const d = await r.json();
        if (!cancelled && d && typeof d === 'object') {
          setData(d);
          setError(false);
          try { localStorage.setItem('olympus:go-usage-cache', JSON.stringify(d)); } catch { /* private */ }
        }
      } catch { if (!cancelled) setError(true); }
      finally { clearTimeout(timer); if (!cancelled) setRefreshing(false); }
    };
    void load();
    const iv = setInterval(() => { void load(); }, 60_000);
    const onSync = () => { if (!cancelled) void load(); };
    window.addEventListener('olympus:go-console-synced', onSync);
    return () => { cancelled = true; clearInterval(iv); window.removeEventListener('olympus:go-console-synced', onSync); };
  }, []);

  if (error && !data) {
    return (
      <div className="rounded-xl border border-olympus-gold/15 bg-olympus-card px-3 py-2 text-[9px] font-mono text-olympus-text-dim">
        The GO ledger is unavailable; the console remains authoritative.
      </div>
    );
  }
  if (!data) {
    return (
      <div className="h-[190px] animate-pulse rounded-xl border border-olympus-gold/10 bg-olympus-card" aria-label="Loading GO forecast" />
    );
  }

  // v0.0.96 — the account forecast (console anchor + local delta) is the
  // top line; the per-model forecast remains the fallback when no anchor.
  // v0.1.12 — reject invalid dates/NaN points before they become an SVG path.
  const f = sanitizeForecast(data.account?.forecast ?? data.forecast);
  const accountSource = data.account?.source;
  if (f) f.currentPct = Math.max(0, finite(data.account?.monthlyPct, f.currentPct));
  const plan = PLAN_LABEL[String(data.plan || 'go-plus')] ?? 'Go Plus';
  const anchorPct = finite(data.account?.monthlyPct, NaN);
  if (!f) {
    return (
      <div className="rounded-xl border border-olympus-gold/15 bg-olympus-card px-3 py-2.5">
        <div className="flex items-center gap-1.5 text-[9px] font-mono uppercase tracking-wide text-olympus-gold"><TrendingUp size={11} /> {plan} pace</div>
        {Number.isFinite(anchorPct) ? (
          <p className="mt-1 text-[10px] text-olympus-text-dim">
            Console anchor: <span className="text-olympus-gold">{moneyPct(anchorPct)}</span> — the console remains authoritative.
          </p>
        ) : (
          <p className="mt-1 text-[10px] text-olympus-text-dim">{t('go.forecast.noData', language)}</p>
        )}
      </div>
    );
  }

  const W = 720, H = 220;
  const M = { l: 46, r: 18, t: 14, b: 28 };
  const start = Date.parse(f.periodStart);
  const reset = Date.parse(f.resetAt);
  const now = Date.now();
  const span = Math.max(1, reset - start);
  // v0.1.16 — a projection just over 100% must not turn the whole chart into
  // a 0–200 scale (the AIME 75% / 200% specimen). Round in 25s, cap at 200.
  const yMax = Math.max(100, Math.min(200, Math.ceil(Math.max(f.projectedPct, f.currentPct * 1.05, 100) / 25) * 25));
  const x = (ts: number) => M.l + ((Math.min(reset, Math.max(start, ts)) - start) / span) * (W - M.l - M.r);
  const y = (pct: number) => H - M.b - (Math.min(yMax, Math.max(0, pct)) / yMax) * (H - M.t - M.b);
  const xNow = x(now);
  const xReset = x(reset);
  const hitTs = f.hitAt ? Date.parse(f.hitAt) : null;
  const xHit = hitTs ? x(hitTs) : null;
  const liveNow = new Date(now).toISOString();
  const actual = [...f.points];
  if (actual.length === 0 || Date.parse(actual[actual.length - 1].ts) < now - 3_600_000) {
    actual.push({ ts: liveNow, pct: f.currentPct });
  } else {
    actual[actual.length - 1] = { ts: liveNow, pct: f.currentPct };
  }
  actual.sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
  const actualPath = actual.length >= 2
    ? actual.map((p, i) => `${i === 0 ? 'M' : 'L'} ${x(Date.parse(p.ts)).toFixed(1)} ${y(p.pct).toFixed(1)}`).join(' ')
    : '';
  const stale = refreshing || Boolean(error) || (typeof data.ledgerAgeMs === 'number' && data.ledgerAgeMs > 10 * 60_000);
  const forecastPath = `M ${xNow.toFixed(1)} ${y(f.currentPct).toFixed(1)} L ${xReset.toFixed(1)} ${y(f.projectedPct).toFixed(1)}`;
  const hatchPath = `M ${xNow.toFixed(1)} ${y(f.currentPct).toFixed(1)} L ${xReset.toFixed(1)} ${y(f.projectedPct).toFixed(1)} L ${xReset.toFixed(1)} ${y(0).toFixed(1)} L ${xNow.toFixed(1)} ${y(0).toFixed(1)} Z`;
  const gridStep = Math.max(25, Math.ceil(yMax / 4 / 25) * 25);
  const gridValues: number[] = [];
  for (let v = 0; v <= yMax; v += gridStep) gridValues.push(v);
  // The hit date lives in the pill; the axis uses the period midpoint so
  // Dec 3 and Dec 5 never collide at the right edge.
  const midTs = start + span / 2;
  const pace = f.dailyPct >= 0.1 ? f.dailyPct.toFixed(1) : f.dailyPct.toFixed(2);

  return (
    <section className="rounded-xl border border-olympus-gold/15 bg-olympus-card p-3" aria-label={`${plan} usage forecast`}>
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[24px] font-semibold leading-none text-olympus-gold">{moneyPct(f.currentPct)}</div>
          <div className="mt-1 text-[9px] font-mono text-olympus-text-dim">
            {plan} {t('cost.usage', language)} · {t('go.forecast.renews', language)} {dateLabel(f.resetAt)}
            {accountSource === 'console' ? ' · console anchor' : accountSource === 'mixed' ? ' · anchor + local delta' : data.source === 'local-ledger' ? ' · local ledger' : ''}
          </div>
        </div>
        <span
          className={`shrink-0 rounded-full border px-2 py-1 text-[8px] font-mono ${
            f.hitAt ? 'border-olympus-gold/35 bg-olympus-gold/10 text-olympus-gold' : 'border-olympus-green/30 bg-olympus-green/10 text-olympus-green'
          }`}
          data-tip={f.hitAt ? t('go.forecast.onPace', language) : t('go.forecast.withinLimit', language)}
        >
          {f.hitAt ? `${t('go.forecast.onPace', language)} ${dateLabel(f.hitAt)}` : t('go.forecast.withinLimit', language)}
        </span>
      </header>

      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full" role="img" aria-label={`${plan} cumulative usage: ${moneyPct(f.currentPct)} now, forecast ${moneyPct(f.projectedPct)} at renewal`}>
        <defs>
          <pattern id="go-forecast-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="7" stroke="#D4A574" strokeWidth="1" opacity="0.35" />
          </pattern>
          <radialGradient id="go-now-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0" stopColor="#7BAE8E" stopOpacity="0.5" />
            <stop offset="1" stopColor="#7BAE8E" stopOpacity="0" />
          </radialGradient>
        </defs>

        {gridValues.map((v) => (
          <g key={v}>
            <line x1={M.l} y1={y(v)} x2={W - M.r} y2={y(v)} stroke="#2A2E38" strokeWidth="0.7" />
            <text x={M.l - 8} y={y(v) + 3} textAnchor="end" fontSize="8" fill="#8B8B8B" fontFamily="ui-monospace, monospace">{v}%</text>
          </g>
        ))}

        {/* The 100% monthly limit. */}
        <line x1={M.l} y1={y(100)} x2={W - M.r} y2={y(100)} stroke="#C4756A" strokeWidth="1" strokeDasharray="4 4" opacity="0.85" />
        <text x={W - M.r} y={y(100) - 4} textAnchor="end" fontSize="8" fill="#C4756A" fontFamily="ui-monospace, monospace">{t('go.forecast.monthlyLimit', language)}</text>

        {/* The forecast area is hatched, never a filled promise. */}
        <path d={hatchPath} fill="url(#go-forecast-hatch)" />
        {actualPath && <path d={actualPath} fill="none" stroke="#7BAE8E" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />}
        <path d={forecastPath} fill="none" stroke="#D4A574" strokeWidth="1.8" strokeDasharray="5 4" strokeLinecap="round" />

        {xHit !== null && (
          <g>
            <line x1={xHit} y1={y(100)} x2={xHit} y2={y(0)} stroke="#D4A574" strokeWidth="0.7" strokeDasharray="2 4" opacity="0.45" />
            <circle cx={xHit} cy={y(100)} r="4" fill="#0B0E13" stroke="#D4A574" strokeWidth="1.6" />
          </g>
        )}
        <circle cx={xNow} cy={y(f.currentPct)} r="10" fill="url(#go-now-glow)" />
        <circle cx={xNow} cy={y(f.currentPct)} r="3.4" fill="#7BAE8E" stroke="#0B0E13" strokeWidth="1.2" />
        <circle cx={xReset} cy={y(f.projectedPct)} r="3.4" fill="#0B0E13" stroke="#D4A574" strokeWidth="1.6" />

        {[start, midTs, reset].map((ts, i) => (
          <text
            key={i} x={x(ts)} y={H - 8}
            textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}
            fontSize="8" fill="#8B8B8B" fontFamily="ui-monospace, monospace"
          >{dateLabel(new Date(ts).toISOString())}</text>
        ))}
      </svg>

      <footer className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[8px] font-mono text-olympus-text-dim">
        <span>
          {t('go.forecast.average', language)} {pace}% / {t('go.forecast.points', language)} {actual.length}
          {stale ? <span className="ml-1 text-olympus-gold/80">· {refreshing ? t('go.forecast.refreshing', language) : t('go.forecast.stale', language)}</span> : null}
        </span>
        <span className="flex items-center gap-2">
          <span className="flex items-center gap-1"><span className="h-[2px] w-4 bg-olympus-green" /> {t('go.forecast.usage', language)}</span>
          <span className="flex items-center gap-1"><span className="h-[2px] w-4 border-t border-dashed border-olympus-gold" /> {t('go.forecast.forecast', language)}</span>
          <span className="flex items-center gap-1"><span className="h-[2px] w-4 border-t border-dashed border-olympus-red" /> {t('go.forecast.monthlyLimit', language)}</span>
        </span>
      </footer>
      <p className="mt-1 text-[7px] font-mono leading-relaxed text-olympus-text-dim/80">
        The forecast is a linear burn of the local ledger (current % ÷ elapsed subscription days). The OpenCode console is authoritative; Extra Usage may bill PAYG.
      </p>
    </section>
  );
}
