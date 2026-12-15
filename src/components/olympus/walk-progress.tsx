'use client';

import { useEffect, useState } from 'react';
import { currentVisibleBlock, type VisibleThinking } from '@/lib/visible-thinking';

function advancedMode() {
  try { return localStorage.getItem('olympus:simple-mode') === '0'; } catch { return false; }
}

export function WalkProgress({project, turnId, submitting}: {project:string; turnId:string; submitting:boolean}) {
  const [advanced, setAdvanced] = useState(advancedMode);
  const [view, setView] = useState<VisibleThinking | null>(null);
  useEffect(() => {
    const sync = () => setAdvanced(advancedMode());
    window.addEventListener('olympus:simple-mode', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('olympus:simple-mode', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  useEffect(() => {
    const query = new URLSearchParams({slug:project, turnId, mode:advanced ? 'advanced' : 'simple'});
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let attempts = 0;
    async function refresh() {
      if (!document.hidden) {
        try {
          const res = await fetch(`/api/olympus/visible-thinking?${query}`, {signal:controller.signal, cache:'no-store'});
          if (res.ok) {
            const data: VisibleThinking = await res.json();
            if (controller.signal.aborted) return;
            setView(data);
            const outcome = data.blocks.find(b => b.id === 'outcome');
            if (!submitting && (outcome?.status === 'done' || outcome?.status === 'blocked')) return;
          }
        } catch { /* retry on the next tick */ }
        attempts++;
      }
      if (!controller.signal.aborted && (submitting || attempts < 720)) {
        timer = setTimeout(refresh, submitting || attempts < 5 ? 2000 : 10000);
      }
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [project, turnId, advanced, submitting]);

  if (!view || view.counts.pending === 7) return null;
  const current = currentVisibleBlock(view);
  return (
    <details className="my-2 border-l-2 border-olympus-gold/50 pl-3 text-xs text-olympus-text">
      <summary className="cursor-pointer py-1 focus-visible:outline-olympus-gold">
        <span className="text-olympus-gold">{current?.label ?? 'Progress'} · </span>
        {current?.paragraph ?? view.summary}
      </summary>
      <ol className="max-h-[26rem] overflow-y-auto custom-scroll">
        {view.blocks.map(block => (
          <li key={block.id} className="py-1.5 leading-relaxed break-words">
            <strong>{block.index}. {block.label}</strong>
            <span className={block.status === 'blocked' ? 'text-olympus-gold' : 'text-olympus-text-dim'}> · {block.status}</span>
            <p>{block.paragraph}</p>
            {advanced && <div className="text-olympus-text-dim">
              {block.details.map((line,i) => <p key={i}>{line}</p>)}
              {block.updatedAt && <small>{block.evidenceTags.join(' · ')} · {block.updatedAt}</small>}
            </div>}
          </li>
        ))}
      </ol>
    </details>
  );
}
