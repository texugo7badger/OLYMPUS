/**
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 *
 * TerminalBox — v0.1.45.
 *
 * The command box is a separate screen from Apollo's chat. It runs one
 * allowlisted binary in the active project through /api/olympus/terminal/exec:
 * no shell, no pipes, a 20s ceiling and a 64KB cap. It is a console, not a
 * PTY; the label says so.
 */

'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Eraser, Loader2, Terminal as TerminalIcon } from 'lucide-react';
import { useOlympus } from '@/lib/olympus-store';
import { useLanguage, t } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Line = { kind: 'cmd' | 'out' | 'err' | 'meta'; text: string };

export default function TerminalBox() {
  const language = useLanguage();
  const activeProject = useOlympus(s => s.activeProject);
  const [lines, setLines] = useState<Line[]>(() => [{ kind: 'meta', text: t('term.welcome', language) }]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines, busy]);

  const run = async () => {
    const cmd = input.trim();
    if (!cmd || busy) return;
    setBusy(true);
    setInput('');
    setLines(prev => [...prev, { kind: 'cmd' as const, text: cmd }].slice(-200));
    setHistory(prev => [cmd, ...prev.filter(c => c !== cmd)].slice(0, 40));
    setHistoryIndex(-1);
    try {
      const res = await fetch('/api/olympus/terminal/exec', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cmd, project: activeProject?.slug ?? undefined }),
      });
      const d = await res.json().catch(() => ({}));
      const next: Line[] = [];
      if (d?.stdout) next.push({ kind: 'out', text: String(d.stdout) });
      if (d?.stderr) next.push({ kind: 'err', text: String(d.stderr) });
      if (!d?.stdout && !d?.stderr) next.push({ kind: 'meta', text: d?.error || (d?.ok ? '(no output)' : 'command failed') });
      if (d?.truncated) next.push({ kind: 'meta', text: 'output truncated' });
      next.push({ kind: 'meta', text: `exit ${d?.code ?? (d?.ok ? 0 : 1)} · ${d?.cwd || activeProject?.name || 'project'}` });
      setLines(prev => [...prev, ...next].slice(-200));
    } catch (e: any) {
      setLines(prev => [...prev, { kind: 'err' as const, text: e?.message || 'network error' }].slice(-200));
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') { e.preventDefault(); void run(); return; }
    if (e.key === 'ArrowUp' && history.length) {
      e.preventDefault();
      const i = Math.min(history.length - 1, historyIndex + 1);
      setHistoryIndex(i);
      setInput(history[i] || '');
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const i = Math.max(-1, historyIndex - 1);
      setHistoryIndex(i);
      setInput(i < 0 ? '' : history[i] || '');
    }
  };

  return (
    <div className="h-full w-full p-2 md:p-4">
      <div className="flex h-full min-h-0 w-full flex-col overflow-hidden rounded-xl border border-olympus-gold/10 bg-olympus-panel/20" data-terminal-box>
        <header className="flex h-12 shrink-0 items-center gap-2.5 border-b border-olympus-gold/10 px-4">
          <TerminalIcon size={16} strokeWidth={1.75} className="text-olympus-gold" />
          <h1 className="text-[12px] font-medium text-olympus-text">{t('term.title', language)}</h1>
          <span className="hidden text-[10px] font-mono text-olympus-text-dim sm:inline">
            {activeProject?.name || activeProject?.slug || t('term.noProject', language)} · {t('term.hint', language)}
          </span>
          <button
            type="button"
            aria-label={t('term.clear', language)}
            data-tip={t('term.clear', language)}
            onClick={() => setLines([])}
            className="ml-auto flex h-8 items-center gap-1.5 rounded-md px-2 text-[10px] font-mono text-olympus-text-dim transition-colors hover:bg-olympus-gold/5 hover:text-olympus-gold"
          >
            <Eraser size={12} /> <span className="hidden sm:inline">{t('term.clear', language)}</span>
          </button>
        </header>
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-3 font-mono text-[11px] leading-relaxed" aria-live="polite">
          {lines.length === 0 && <div className="text-olympus-text-dim">{t('term.empty', language)}</div>}
          {lines.map((line, i) => (
            <pre
              key={i}
              className={cn(
                'whitespace-pre-wrap break-words',
                line.kind === 'cmd' && 'text-olympus-gold',
                line.kind === 'out' && 'text-olympus-text',
                line.kind === 'err' && 'text-olympus-red',
                line.kind === 'meta' && 'text-olympus-text-dim',
              )}
            >
              {line.kind === 'cmd' ? `$ ${line.text}` : line.text}
            </pre>
          ))}
          {busy && (
            <div className="flex items-center gap-2 py-1 text-olympus-text-dim">
              <Loader2 size={11} className="animate-spin text-olympus-gold" /> {t('term.busy', language)}
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2 border-t border-olympus-gold/10 bg-olympus-panel px-3 py-2">
          <span className="font-mono text-[12px] text-olympus-gold">$</span>
          <input
            ref={inputRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={t('term.placeholder', language)}
            aria-label={t('term.placeholder', language)}
            className="min-w-0 flex-1 bg-transparent text-[12px] font-mono text-olympus-text outline-none placeholder:text-olympus-text-dim"
            disabled={busy}
            spellCheck={false}
            autoCapitalize="off"
          />
          <button
            type="button"
            onClick={() => void run()}
            disabled={!input.trim() || busy}
            className="flex items-center gap-1 rounded-md border border-olympus-gold/25 bg-olympus-gold/10 px-2 py-1 text-[10px] font-mono text-olympus-gold transition-colors hover:bg-olympus-gold/20 disabled:opacity-40"
          >
            <ChevronRight size={12} /> {t('term.run', language)}
          </button>
        </div>
      </div>
    </div>
  );
}
