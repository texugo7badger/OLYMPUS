/**
 * mobile-terminal-sheet.tsx — v0.1.33.
 *
 * The phone's terminal: the campaign report, every project (tap to switch),
 * the transcript of the current turn and a prompt box. It reuses the page's
 * existing askApollo stream — no second transport, no second auth.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, CirclePause, Play, Send, SquareTerminal, X } from 'lucide-react';
import { useLanguage, t, type Language } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Project = { slug: string; name?: string; brief?: { status?: string; completed?: number; total?: number } };

export default function MobileTerminalSheet({
  open, onClose, projects, active, onSwitch, log, streamText, busy, report, onSend, onStop,
}: {
  open: boolean;
  onClose: () => void;
  projects: Project[];
  active: string | null;
  onSwitch: (slug: string) => void;
  log: string[];
  streamText: string;
  busy: boolean;
  report: string | null;
  onSend: (text: string) => void;
  onStop: () => void;
}) {
  const language = useLanguage();
  const [draft, setDraft] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ block: 'end' });
  }, [open, log.length, streamText]);

  if (!open) return null;

  const stateOf = (p: Project) => {
    const s = p.brief?.status;
    if (s === 'running') return { label: t('tabs.state.execution', language), dot: 'bg-olympus-green', Icon: Play };
    if (s === 'parked') return { label: t('tabs.state.paused', language), dot: 'bg-olympus-amber-soft', Icon: CirclePause };
    if (s === 'done') return { label: t('tabs.state.finished', language), dot: 'bg-olympus-gold', Icon: Check };
    if ((p.brief?.total ?? 0) > 0 && (p.brief?.completed ?? 0) < (p.brief?.total ?? 0)) {
      return { label: t('tabs.state.planning', language), dot: 'bg-olympus-cyan', Icon: SquareTerminal };
    }
    return { label: t('tabs.state.paused', language), dot: 'bg-olympus-text-dim/40', Icon: CirclePause };
  };

  const submit = () => {
    const text = draft.trim();
    if (!text || busy) return;
    setDraft('');
    onSend(text);
  };

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-olympus-bg" role="dialog" aria-modal="true" aria-label={t('m.terminal', language)}>
      <header className="flex items-center gap-2 border-b border-olympus-gold/15 px-3 pt-[calc(env(safe-area-inset-top)+8px)] pb-2">
        <SquareTerminal size={15} className="text-olympus-gold" />
        <span className="text-[12px] font-semibold text-olympus-gold">{t('m.terminal', language)}</span>
        {report && <span className="ml-2 min-w-0 truncate text-[9px] font-mono text-olympus-text-dim">{report}</span>}
        <button onClick={onClose} aria-label={t('m.close', language)} className="ml-auto flex h-9 w-9 items-center justify-center rounded-full border border-olympus-gold/20 text-olympus-text-dim">
          <X size={16} />
        </button>
      </header>

      <div className="flex gap-1 overflow-x-auto custom-scroll border-b border-olympus-gold/10 px-2 py-1.5" role="tablist" aria-label={t('tabs.open', language)}>
        {projects.map((p) => {
          const st = stateOf(p);
          const selected = p.slug === active;
          return (
            <button
              key={p.slug}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => onSwitch(p.slug)}
              className={cn(
                'flex min-h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2 text-[10px] font-mono',
                selected ? 'border-olympus-gold/50 bg-olympus-gold/10 text-olympus-gold' : 'border-olympus-gold/15 text-olympus-text-dim',
              )}
            >
              <span className={cn('h-1.5 w-1.5 rounded-full', st.dot)} />
              <st.Icon size={9} />
              <span className="max-w-[110px] truncate">{p.name || p.slug}</span>
              {typeof p.brief?.total === 'number' && p.brief.total > 0 && (
                <span className="tabular-nums opacity-70">{p.brief.completed ?? 0}/{p.brief.total}</span>
              )}
            </button>
          );
        })}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
        {log.length === 0 && !streamText && (
          <p className="mt-6 text-center text-[11px] font-mono text-olympus-text-dim">{t('m.noMessages', language)}</p>
        )}
        <div className="space-y-2">
          {log.map((line, i) => {
            const mine = line.startsWith(`${t('m.you', language)}:`);
            return (
              <div
                key={`${i}-${line.slice(0, 12)}`}
                className={cn(
                  'rounded-xl border px-2.5 py-2 text-[12px] leading-relaxed whitespace-pre-wrap break-words',
                  mine ? 'ml-6 border-olympus-gold/20 bg-olympus-gold/5 text-olympus-text' : 'mr-3 border-olympus-gold/10 bg-olympus-card text-olympus-text',
                )}
              >
                {line}
              </div>
            );
          })}
          {streamText && (
            <div className="mr-3 rounded-xl border border-olympus-gold/15 bg-olympus-card px-2.5 py-2 text-[12px] leading-relaxed whitespace-pre-wrap text-olympus-text">
              {streamText}
            </div>
          )}
          <div ref={endRef} />
        </div>
      </div>

      <div className="border-t border-olympus-gold/15 px-2 pb-[calc(env(safe-area-inset-bottom)+8px)] pt-2">
        <div className="flex items-center gap-1.5">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') submit(); }}
            placeholder={t('m.typeRequest', language)}
            aria-label={t('m.typeRequest', language)}
            className="min-w-0 flex-1 rounded-xl border border-olympus-gold/20 bg-olympus-panel px-3 py-2.5 text-[13px] outline-none placeholder:text-olympus-text-dim"
          />
          {busy ? (
            <button onClick={onStop} aria-label={t('m.stop', language)} className="flex h-10 w-10 items-center justify-center rounded-xl bg-olympus-red/15 text-olympus-red ring-1 ring-olympus-red/30">
              <CirclePause size={16} />
            </button>
          ) : (
            <button onClick={submit} disabled={!draft.trim()} aria-label={t('m.send', language)} className="flex h-10 w-10 items-center justify-center rounded-xl bg-olympus-gold/15 text-olympus-gold ring-1 ring-olympus-gold/30 disabled:opacity-40">
              <Send size={16} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
