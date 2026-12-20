/**
 * GodLiveActivity — v0.1.54: live per-god work/plans/artifacts/tokens for
 * this project or globally. OLYMPUS theme tokens only.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useCallback, useEffect, useState } from 'react';
import { Activity, Boxes, CheckCircle2, Clock, FileText, Globe, Layers, RefreshCw, Sparkles, XCircle } from 'lucide-react';
import type { GodActivityRow, GodActivitySnapshot } from '@/lib/god-activity';
import { useDocVisible } from '@/lib/use-doc-visible';
import { cn } from '@/lib/utils';
import { t, useLanguage } from '@/lib/i18n';

function fmt(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—';
  return n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}
function ago(iso: string | null, now: number): string {
  if (!iso) return '—';
  const ms = now - Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  if (ms < 60_000) return `${Math.max(0, Math.round(ms / 1000))}s`;
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)}m`;
  if (ms < 86_400_000) return `${Math.round(ms / 3_600_000)}h`;
  return `${Math.round(ms / 86_400_000)}d`;
}
const KIND_TINT: Record<string, string> = {
  planned: 'text-olympus-cyan', working: 'text-olympus-gold', completed: 'text-olympus-green',
  parked: 'text-olympus-amber-soft', failed: 'text-olympus-red', created: 'text-olympus-green',
  edited: 'text-olympus-cyan', activity: 'text-olympus-text-dim',
};

export default function GodLiveActivity({ god, projectSlug }: { god: string | null; projectSlug: string | null }) {
  const language = useLanguage();
  const visible = useDocVisible();
  const [scope, setScope] = useState<'project' | 'global'>(projectSlug ? 'project' : 'global');
  const [data, setData] = useState<GodActivitySnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => { setScope(projectSlug ? 'project' : 'global'); }, [projectSlug]);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const project = scope === 'project' && projectSlug ? projectSlug : 'global';
      const r = await fetch(`/api/olympus/god-activity?project=${encodeURIComponent(project)}`, { cache: 'no-store' });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      setData(d as GodActivitySnapshot);
      setError(null);
      setNow(Date.now());
    } catch (e: any) {
      setError(e?.message || t('gla.unavailable', language));
    } finally { setBusy(false); }
  }, [scope, projectSlug, language]);

  useEffect(() => {
    if (!visible) return;
    void load();
    const poll = setInterval(() => { void load(); }, 4000);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const onEv = () => { void load(); };
    window.addEventListener('olympus:activity-pulse', onEv);
    return () => { clearInterval(poll); clearInterval(tick); window.removeEventListener('olympus:activity-pulse', onEv); };
  }, [load, visible]);

  const row: GodActivityRow | null = data && god ? (data.gods as Record<string, GodActivityRow>)[god] ?? null : null;
  const allRows = data ? Object.values(data.gods) : [];
  const working = allRows.filter((r) => r.status === 'working').length;
  const totalTokens = allRows.reduce((n, r) => n + r.tokens.total, 0);

  return (
    <section className="mt-2 rounded-lg border border-olympus-gold/15 bg-olympus-card/30 p-2.5" data-god-live-activity>
      <div className="flex flex-wrap items-center gap-2">
        <Activity size={12} className="text-olympus-gold" />
        <h3 className="text-[10px] font-semibold uppercase tracking-wide text-olympus-text">{t('gla.title', language)}</h3>
        <div className="ml-auto flex items-center gap-1 rounded-md border border-olympus-gold/15 bg-olympus-bg p-0.5">
          <button type="button" disabled={!projectSlug} onClick={() => setScope('project')}
            className={cn('flex items-center gap-1 rounded px-1.5 py-0.5 text-[8.5px] font-mono', scope === 'project' ? 'bg-olympus-gold/15 text-olympus-gold' : 'text-olympus-text-dim hover:text-olympus-text disabled:opacity-40')}>
            <Layers size={9} /> {t('gla.project', language)}
          </button>
          <button type="button" onClick={() => setScope('global')}
            className={cn('flex items-center gap-1 rounded px-1.5 py-0.5 text-[8.5px] font-mono', scope === 'global' ? 'bg-olympus-gold/15 text-olympus-gold' : 'text-olympus-text-dim hover:text-olympus-text')}>
            <Globe size={9} /> {t('gla.global', language)}
          </button>
        </div>
        <button type="button" onClick={() => void load()} aria-label={t('gla.refreshAria', language)} className="rounded p-0.5 text-olympus-text-dim hover:text-olympus-gold">
          <RefreshCw size={10} className={busy ? 'animate-spin' : ''} />
        </button>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-2 text-[8px] font-mono text-olympus-text-dim">
        <span>{scope === 'project' ? t('gla.projectScope', language, { slug: projectSlug || '—' }) : t('gla.allProjects', language)}</span>
        <span>·</span>
        <span className="text-olympus-gold">{t('gla.workingCount', language, { n: working })}</span>
        <span>·</span>
        <span>{t('gla.measuredTokens', language, { n: fmt(totalTokens) })}</span>
        {data?.generatedAt && <span className="ml-auto">live · {new Date(data.generatedAt).toLocaleTimeString()}</span>}
      </div>
      {error && <p className="mt-1 text-[8px] font-mono text-olympus-amber-soft">{error}</p>}
      {row && (
        <div className="mt-2">
          <div className="flex flex-wrap items-center gap-1.5 text-[8.5px] font-mono">
            <span className={cn('rounded px-1.5 py-0.5 ring-1', row.status === 'working' ? 'bg-olympus-gold/15 text-olympus-gold ring-olympus-gold/30' : 'bg-olympus-bg text-olympus-text-dim ring-olympus-gold/10')}>
              {row.status === 'working' ? t('gla.working', language) : t('gla.idle', language)}
            </span>
            <span className="rounded bg-olympus-bg px-1.5 py-0.5 text-olympus-text-dim"><Sparkles size={8} className="mr-1 inline" />{t('gla.planned', language, { n: row.counts.planned })}</span>
            <span className="rounded bg-olympus-bg px-1.5 py-0.5 text-olympus-text-dim"><CheckCircle2 size={8} className="mr-1 inline text-olympus-green" />{t('gla.completed', language, { n: row.counts.completed })}</span>
            <span className="rounded bg-olympus-bg px-1.5 py-0.5 text-olympus-text-dim"><XCircle size={8} className="mr-1 inline text-olympus-amber-soft" />{t('gla.parked', language, { n: row.counts.parked + row.counts.failed })}</span>
            <span className="rounded bg-olympus-bg px-1.5 py-0.5 text-olympus-text-dim"><FileText size={8} className="mr-1 inline" />{t('gla.artifacts', language, { n: row.counts.artifacts })}</span>
            <span className="rounded bg-olympus-bg px-1.5 py-0.5 text-olympus-text-dim"><Boxes size={8} className="mr-1 inline" />{fmt(row.tokens.in)} in / {fmt(row.tokens.out)} out <span className="text-olympus-gold">[{row.tokens.tag}]</span></span>
          </div>
          {row.tokens.unknownRows > 0 && (
            <p className="mt-1 text-[7.5px] font-mono text-olympus-text-dim">
              {t('gla.unknownTokens', language, { n: row.tokens.unknownRows })}
            </p>
          )}
          {row.current.length > 0 && (
            <div className="mt-1.5 rounded border border-olympus-gold/20 bg-olympus-gold/5 p-1.5 text-[8.5px] font-mono text-olympus-gold">
              {row.current.map((c) => (
                <div key={`${c.project}:${c.hop}`} className="truncate">▶ {c.project} · {c.hop} <span className="text-olympus-text-dim">({c.status} · {ago(c.startedAt, now)})</span></div>
              ))}
            </div>
          )}
          <div className="mt-2 max-h-56 overflow-y-auto custom-scroll rounded border border-olympus-gold/10 bg-olympus-bg/40">
            {row.timeline.length === 0 && <p className="p-2 text-[8.5px] font-mono text-olympus-text-dim">{t('gla.noActivity', language)}</p>}
            {row.timeline.map((ev, i) => (
              <div key={`${ev.ts}:${i}`} className="flex items-start gap-2 border-b border-olympus-gold/5 px-2 py-1.5 text-[8.5px] font-mono last:border-b-0">
                <span className="w-9 shrink-0 text-right text-olympus-text-dim tabular-nums">{ago(ev.ts, now)}</span>
                <span className={cn('w-16 shrink-0 uppercase', KIND_TINT[ev.kind] || 'text-olympus-text-dim')}>{ev.kind}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-olympus-text" data-tip={ev.summary}>{ev.summary}</span>
                  <span className="block truncate text-[7.5px] text-olympus-text-dim">
                    {ev.project}{ev.artifacts.length ? ` · ${ev.artifacts.slice(0, 3).join(', ')}${ev.artifacts.length > 3 ? ` +${ev.artifacts.length - 3}` : ''}` : ''}
                    {ev.tokensIn !== null || ev.tokensOut !== null ? ` · ${fmt(ev.tokensIn)} in / ${fmt(ev.tokensOut)} out` : ''}
                    {ev.durationMs ? ` · ${Math.round(ev.durationMs / 1000)}s` : ''}
                  </span>
                </span>
                <span className="shrink-0 text-[7px] text-olympus-text-dim">{ev.tag}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
