'use client';

/**
 * apollo-interview-card.tsx — v0.1.22: the pre-plan interview, in the chat.
 *
 * Strategy (Apollo recommends from the plan + quota), time budget, interactive
 * vs independent mode and a free-text addition. The forecast is a PRE-PLAN
 * estimate over a representative six-hop shape; it is labelled as such.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { useEffect, useState } from 'react';
import { ArrowRight, Clock, Gauge, Loader2, ShieldCheck, Sparkles, X, Zap } from 'lucide-react';
import { cn } from '@/lib/utils';
import { strategyEntries } from '@/lib/model-strategies';

export interface InterviewChoice {
  strategy: string;
  /** The strategy already applied — do not re-apply when it matches. */
  activeStrategy?: string;
  timeBudget: string;
  mode: 'interactive' | 'independent';
  notes: string;
}

interface Forecast {
  tokens: number;
  usd: number;
  monthlyPct: number | null;
  assumptions: string;
  hops?: Array<{ id: string; god: string; model: string; usd: number }>;
}

interface Props {
  open: boolean;
  prompt: string;
  onStart: (choice: InterviewChoice) => void | Promise<void>;
  onSkip: () => void;
  onDontAskAgain: () => void;
}

const TIMES = ['8h', '5h', '3h', 'custom'] as const;
const STRATEGIES = strategyEntries().filter((s) => s.id.startsWith('go-'));

export default function ApolloInterviewCard({ open, prompt, onStart, onSkip, onDontAskAgain }: Props) {
  const [strategy, setStrategy] = useState('go-balanced');
  const [activeStrategy, setActiveStrategy] = useState<string>('');
  const [recommended, setRecommended] = useState<string | null>(null);
  const [plan, setPlan] = useState<string>('go-plus');
  const [monthlyPct, setMonthlyPct] = useState<number | null>(null);
  const [time, setTime] = useState<string>('8h');
  const [customHours, setCustomHours] = useState('2');
  const [mode, setMode] = useState<'interactive' | 'independent'>('interactive');
  const [notes, setNotes] = useState('');
  const [forecast, setForecast] = useState<Forecast | null>(null);
  const [note, setNote] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let live = true;
    setLoading(true);
    setError(null);
    fetch('/api/olympus/interview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (!live || !d?.ok) throw new Error(d?.error || 'interview unavailable');
        setRecommended(d.recommended ?? 'go-balanced');
        // Default to the strategy already applied (when it is a GO tier) so
        // the interview never switches the live config by accident; Apollo's
        // recommendation stays a visible badge the user can click.
        const active = typeof d.activeStrategy === 'string' ? d.activeStrategy : '';
        setActiveStrategy(active);
        setStrategy(/^go-/.test(active) ? active : (d.recommended ?? 'go-balanced'));
        setPlan(d.plan ?? 'go-plus');
        setMonthlyPct(d.monthlyPct ?? null);
        setTime(d.timeBudget ?? '8h');
        setMode(d.mode === 'independent' ? 'independent' : 'interactive');
        setForecast(d.forecast ?? null);
        setNote(d.note ?? '');
      })
      .catch((e: any) => { if (live) setError(e?.message || 'forecast unavailable'); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [open, prompt]);

  useEffect(() => {
    if (!open) return;
    try {
      const raw = localStorage.getItem('olympus:interview-prefs');
      if (!raw) return;
      const p = JSON.parse(raw);
      if (typeof p?.timeBudget === 'string') setTime(p.timeBudget);
      if (p?.mode === 'interactive' || p?.mode === 'independent') setMode(p.mode);
    } catch { /* private */ }
  }, [open]);

  if (!open) return null;

  const start = async () => {
    setStarting(true);
    setError(null);
    try {
      const timeBudget = time === 'custom' ? `${Math.max(1, Number(customHours) || 1)}h` : time;
      try {
        localStorage.setItem('olympus:interview-prefs', JSON.stringify({ timeBudget, mode, enabled: true }));
      } catch { /* private */ }
      await onStart({ strategy, activeStrategy, timeBudget, mode, notes: notes.trim() });
    } catch (e: any) {
      setError(e?.message || 'could not start');
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="mb-2 rounded-lg border border-olympus-gold/25 bg-olympus-card/70 p-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <Sparkles size={12} className="text-olympus-gold" />
        <span className="text-[10px] font-mono uppercase tracking-wide text-olympus-gold">Apollo interview</span>
        <span className="rounded px-1 py-0.5 text-[7.5px] font-mono text-olympus-cyan ring-1 ring-olympus-cyan/25">
          {plan === 'go' ? 'GO map' : plan === 'go-teams' ? 'GO Teams map' : 'GO Plus map'}
        </span>
        {monthlyPct != null && (
          <span className="text-[8px] font-mono text-olympus-text-dim">monthly now {Math.round(monthlyPct)}%</span>
        )}
        <button onClick={onSkip} className="ml-auto rounded p-0.5 text-olympus-text-dim hover:text-olympus-red" aria-label="Skip interview">
          <X size={12} />
        </button>
      </div>

      <div className="mt-2 grid gap-2 md:grid-cols-2">
        <div>
          <div className="mb-1 flex items-center gap-1 text-[8px] font-mono uppercase text-olympus-text-dim">
            <Zap size={9} /> strategy {recommended && <span className="text-olympus-gold">· Apollo recommends {recommended}</span>}
          </div>
          <div className="flex flex-wrap gap-1">
            {STRATEGIES.map((s) => (
              <button
                key={s.id}
                onClick={() => setStrategy(s.id)}
                aria-pressed={strategy === s.id}
                className={cn(
                  'rounded px-1.5 py-0.5 text-[8px] font-mono ring-1 transition-colors',
                  strategy === s.id
                    ? 'bg-olympus-gold/15 text-olympus-gold ring-olympus-gold/35'
                    : 'text-olympus-text-dim ring-olympus-gold/15 hover:text-olympus-text',
                )}
                data-tip={s.description}
              >
                {s.label.replace('GO ', '')}{s.id === recommended ? ' ★' : ''}{s.id === activeStrategy ? ' · current' : ''}
              </button>
            ))}
          </div>
        </div>
        <div>
          <div className="mb-1 flex items-center gap-1 text-[8px] font-mono uppercase text-olympus-text-dim">
            <Clock size={9} /> time budget
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {TIMES.map((t) => (
              <button
                key={t}
                onClick={() => setTime(t)}
                aria-pressed={time === t}
                className={cn(
                  'rounded px-1.5 py-0.5 text-[8px] font-mono ring-1 transition-colors',
                  time === t ? 'bg-olympus-cyan/15 text-olympus-cyan ring-olympus-cyan/35' : 'text-olympus-text-dim ring-olympus-cyan/15 hover:text-olympus-text',
                )}
              >
                {t}
              </button>
            ))}
            {time === 'custom' && (
              <input
                value={customHours}
                onChange={(e) => setCustomHours(e.target.value.replace(/[^0-9.]/g, ''))}
                inputMode="decimal"
                aria-label="Custom time budget in hours"
                className="w-12 rounded border border-olympus-cyan/20 bg-olympus-bg px-1 py-0.5 text-[8px] font-mono text-olympus-text outline-none"
              />
            )}
          </div>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1 text-[8px] font-mono uppercase text-olympus-text-dim"><Gauge size={9} /> mode</span>
        <button
          onClick={() => setMode('interactive')}
          aria-pressed={mode === 'interactive'}
          className={cn('rounded px-1.5 py-0.5 text-[8px] font-mono ring-1', mode === 'interactive' ? 'bg-olympus-green/15 text-olympus-green ring-olympus-green/30' : 'text-olympus-text-dim ring-olympus-green/15')}
          data-tip="Apollo summarises every completed hop, with the live preview/code link."
        >
          interactive
        </button>
        <button
          onClick={() => setMode('independent')}
          aria-pressed={mode === 'independent'}
          className={cn('rounded px-1.5 py-0.5 text-[8px] font-mono ring-1', mode === 'independent' ? 'bg-olympus-purple/15 text-olympus-purple ring-olympus-purple/30' : 'text-olympus-text-dim ring-olympus-purple/15')}
          data-tip="Apollo decides alone; the chat reports only when the walk finishes."
        >
          independent
        </button>
        <span className="text-[7.5px] font-mono text-olympus-text-dim">
          {mode === 'interactive' ? 'hop summaries in chat' : 'one report at the end'}
        </span>
      </div>

      <div className="mt-2 flex items-end gap-2">
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={1}
          placeholder="anything else Apollo should know? (optional)"
          className="min-h-[28px] flex-1 resize-y rounded border border-olympus-gold/15 bg-olympus-bg px-2 py-1 text-[9px] font-mono text-olympus-text placeholder:text-olympus-text-dim/60 outline-none focus:border-olympus-gold/40"
        />
        <button
          onClick={() => void start()}
          disabled={starting || loading}
          className="flex shrink-0 items-center gap-1 rounded border border-olympus-gold/30 bg-olympus-gold/10 px-2 py-1 text-[9px] font-mono text-olympus-gold hover:bg-olympus-gold/20 disabled:opacity-40"
        >
          {starting ? <Loader2 size={10} className="animate-spin" /> : <ArrowRight size={10} />}
          Start
        </button>
      </div>

      {loading && <div className="mt-1 flex items-center gap-1 text-[8px] font-mono text-olympus-text-dim"><Loader2 size={9} className="animate-spin" /> reading the plan and the catalogue…</div>}
      {forecast && !loading && (
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[8px] font-mono text-olympus-text-dim" data-tip={forecast.assumptions}>
          <span className="text-olympus-cyan">~{forecast.tokens.toLocaleString('en-US')} tokens</span>
          <span className="text-olympus-gold">${forecast.usd.toFixed(2)} list</span>
          {forecast.monthlyPct != null && <span>{forecast.monthlyPct}% of the monthly cap</span>}
          <span className="text-olympus-text-dim/70">pre-plan estimate</span>
        </div>
      )}
      {note && !loading && <div className="mt-1 text-[7.5px] font-mono text-olympus-text-dim/70">{note}</div>}
      {error && <div className="mt-1 text-[8px] font-mono text-olympus-amber-soft">{error}</div>}
      <div className="mt-1 flex items-center gap-2">
        <button onClick={onSkip} className="text-[8px] font-mono text-olympus-text-dim hover:text-olympus-text">send without interview</button>
        <button onClick={onDontAskAgain} className="text-[8px] font-mono text-olympus-text-dim hover:text-olympus-red">don't ask again</button>
        <span className="ml-auto text-[7.5px] font-mono text-olympus-text-dim/60">forecast: list value, invoice unknown</span>
      </div>
    </div>
  );
}
