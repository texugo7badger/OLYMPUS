/**
 * BrainV2Card — v0.1.25: the measured brain, not a feeling.
 *
 * Reads /api/olympus/brain/v2 (reports/brain-v2.json, written by the
 * deterministic `npm run brain:v2`). Shows the pool counts, context weight,
 * confidence and the retrieval P@5/MRR evidence. When the report is missing
 * it says so and names the command — it never invents a number.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useCallback, useEffect, useState } from 'react';
import { BrainCircuit, RefreshCw } from 'lucide-react';
import { useLanguage, t } from '@/lib/i18n';
import { cn } from '@/lib/utils';

interface Report {
  version?: string;
  at?: string;
  counts?: {
    seed?: number; empirical?: number; active?: number; archived?: number;
    projectMemory?: number; quickCircuits?: number; knowledge?: number;
  };
  context?: { totalTokens?: number; activeTokens?: number; knowledgeTokens?: number };
  confidence?: { measured?: number; average?: number | null; high?: number; low?: number };
  retrieval?: {
    ok?: boolean; source?: string | null;
    p5?: { fts?: string | null; hybrid?: string | null } | null;
    mrr5?: { fts?: string | null; hybrid?: string | null } | null;
    medianMs?: { fts?: number | null; hybrid?: number | null } | null;
  };
}

export default function BrainV2Card() {
  const language = useLanguage();
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch('/api/olympus/brain/v2', { cache: 'no-store' });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d?.ok && d.report) { setReport(d.report); setError(false); }
      else { setReport(null); setError(true); }
    } catch { setReport(null); setError(true); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const c = report?.counts ?? {};
  const ctx = report?.context ?? {};
  const conf = report?.confidence ?? {};
  const ret = report?.retrieval ?? {};
  const measured = report?.at ? new Date(report.at).toLocaleString() : null;

  return (
    <div className="rounded-lg border border-olympus-cyan/20 bg-olympus-cyan/5 p-3">
      <div className="flex items-center gap-2">
        <BrainCircuit size={12} className="text-olympus-cyan" />
        <span className="text-[10px] font-mono text-olympus-text uppercase tracking-wide">{t('brain.v2Title', language)}</span>
        <button
          type="button"
          onClick={() => void load()}
          aria-label={t('menu.refresh', language)}
          className="ml-auto text-olympus-text-dim hover:text-olympus-cyan transition-colors"
        >
          <RefreshCw size={10} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {error ? (
        <p className="mt-1 text-[8px] font-mono leading-relaxed text-olympus-amber-soft">
          {t('brain.v2Unavailable', language)} · <code className="text-olympus-gold">npm run brain:v2</code>
        </p>
      ) : !report ? (
        <p className="mt-1 text-[8px] font-mono text-olympus-text-dim">{t('brain.v2Loading', language)}</p>
      ) : (
        <>
          <div className="mt-2 grid grid-cols-4 gap-1 text-center">
            {[
              [t('brain.active', language), c.active ?? 0, 'text-olympus-cyan'],
              [t('brain.project', language), c.projectMemory ?? 0, 'text-olympus-gold'],
              [t('brain.quick', language), c.quickCircuits ?? 0, 'text-olympus-green'],
              [t('brain.knowledge', language), c.knowledge ?? 0, 'text-olympus-text'],
            ].map(([label, value, tone]) => (
              <div key={String(label)} className="rounded border border-olympus-gold/10 bg-olympus-bg/40 px-1 py-1">
                <div className={cn('text-[11px] font-semibold tabular-nums', tone as string)}>{value as number}</div>
                <div className="text-[7px] font-mono uppercase tracking-wide text-olympus-text-dim">{label as string}</div>
              </div>
            ))}
          </div>
          <div className="mt-1.5 grid gap-1 text-[8px] font-mono text-olympus-text-dim sm:grid-cols-2">
            <span>{t('brain.context', language)}: <b className="text-olympus-text">~{(ctx.totalTokens ?? 0).toLocaleString()} tok</b></span>
            <span>{t('brain.confidence', language)}: <b className="text-olympus-text">{conf.average ?? '—'}</b> · {conf.high ?? 0} ≥0.8</span>
            <span className="sm:col-span-2">
              {t('brain.retrieval', language)}: <b className="text-olympus-text">P@5 {ret.p5?.hybrid ?? '—'}</b> · MRR {ret.mrr5?.hybrid ?? '—'}
              {ret.ok === false && <span className="text-olympus-amber-soft"> · {t('brain.unmeasured', language)}</span>}
            </span>
          </div>
          <p className="mt-1 text-[7px] font-mono text-olympus-text-dim/80">
            {t('brain.evidence', language)}: reports/brain-v2.json{measured ? ` · ${measured}` : ''}
          </p>
        </>
      )}
    </div>
  );
}
