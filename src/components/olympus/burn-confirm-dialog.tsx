/**
 * burn-confirm-dialog.tsx — v0.2.1: themed, interactive BURN warning.
 *
 * Replaces the native window.confirm with an OLYMPUS-styled dialog that
 * follows the current theme: what BURN is, what it is not, the cost ceiling,
 * the kill switch and an explicit acknowledgement before the session starts.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useEffect, useState } from 'react';
import { Flame, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export default function BurnConfirmDialog({
  open,
  busy = false,
  onCancel,
  onConfirm,
  title = 'Start an explicit BURN session?',
}: {
  open: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  title?: string;
}) {
  const [ack, setAck] = useState(false);
  useEffect(() => { if (open) setAck(false); }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel]);
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[460] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="BURN session confirmation" data-burn-confirm onMouseDown={() => { if (!busy) onCancel(); }}>
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border shadow-2xl"
        style={{
          borderColor: 'color-mix(in oklab, var(--olympus-red, #C4756A) 55%, transparent)',
          background: 'linear-gradient(180deg, color-mix(in oklab, var(--olympus-panel, #111622) 92%, var(--olympus-red, #C4756A) 8%), var(--olympus-panel, #111622))',
          color: 'var(--olympus-text, #E8E4DC)',
          boxShadow: '0 24px 70px -24px rgba(0,0,0,.8), 0 0 42px -18px color-mix(in oklab, var(--olympus-red, #C4756A) 70%, transparent)',
        }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b px-4 py-3" style={{ borderColor: 'color-mix(in oklab, var(--olympus-red, #C4756A) 25%, transparent)' }}>
          <span className="flex h-7 w-7 items-center justify-center rounded-lg" style={{ background: 'color-mix(in oklab, var(--olympus-red, #C4756A) 18%, transparent)', color: 'var(--olympus-red, #C4756A)' }}>
            <Flame size={14} />
          </span>
          <h2 className="text-[12px] font-semibold tracking-wide">{title}</h2>
          <button type="button" onClick={onCancel} disabled={busy} aria-label="Close BURN warning" className="ml-auto rounded p-1 opacity-70 hover:opacity-100 disabled:opacity-30">
            <X size={13} />
          </button>
        </div>
        <div className="space-y-3 px-4 py-3 text-[10px] font-mono leading-relaxed">
          <p style={{ color: 'var(--olympus-text-dim, #9AA0AE)' }}>
            BURN raises the model ceiling for this session only. It is never automatic and never persists into the next boot.
          </p>
          <div className="grid gap-1.5">
            <div className="flex items-start gap-2 rounded-lg border px-2.5 py-2" style={{ borderColor: 'color-mix(in oklab, var(--olympus-gold, #D4A574) 25%, transparent)', background: 'color-mix(in oklab, var(--olympus-gold, #D4A574) 6%, transparent)' }}>
              <ShieldAlert size={12} className="mt-0.5 shrink-0" style={{ color: 'var(--olympus-gold, #D4A574)' }} />
              <span><b>Cost cap stays on.</b> The session ceiling is enforced; BURN cannot spend past the cap and parks with a named cause.</span>
            </div>
            <div className="flex items-start gap-2 rounded-lg border px-2.5 py-2" style={{ borderColor: 'color-mix(in oklab, var(--olympus-red, #C4756A) 25%, transparent)', background: 'color-mix(in oklab, var(--olympus-red, #C4756A) 6%, transparent)' }}>
              <Flame size={12} className="mt-0.5 shrink-0" style={{ color: 'var(--olympus-red, #C4756A)' }} />
              <span><b>Higher spend per hop.</b> Stronger lanes may cost more than ECO; the kill switch stops the session immediately.</span>
            </div>
            <div className="flex items-start gap-2 rounded-lg border px-2.5 py-2" style={{ borderColor: 'color-mix(in oklab, var(--olympus-cyan, #6BAEB5) 25%, transparent)', background: 'color-mix(in oklab, var(--olympus-cyan, #6BAEB5) 6%, transparent)' }}>
              <ShieldCheck size={12} className="mt-0.5 shrink-0" style={{ color: 'var(--olympus-cyan, #6BAEB5)' }} />
              <span><b>Gates still decide.</b> Deterministic gates and the layered review still run first; BURN only widens the judgment lane.</span>
            </div>
          </div>
          <label className="flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-2" style={{ borderColor: 'color-mix(in oklab, var(--olympus-gold, #D4A574) 20%, transparent)' }}>
            <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5 accent-[var(--olympus-gold,#D4A574)]" data-burn-ack />
            <span>I understand this is an explicit, session-scoped boost and I can stop it at any time.</span>
          </label>
        </div>
        <div className="flex items-center justify-end gap-2 border-t px-4 py-3" style={{ borderColor: 'color-mix(in oklab, var(--olympus-red, #C4756A) 20%, transparent)' }}>
          <button type="button" onClick={onCancel} disabled={busy} className="rounded-lg border px-3 py-1.5 text-[10px] font-mono disabled:opacity-40" style={{ borderColor: 'var(--olympus-gold, #D4A574)', color: 'var(--olympus-text-dim, #9AA0AE)' }}>
            Cancel
          </button>
          <button type="button" onClick={onConfirm} disabled={busy || !ack} data-burn-start
            className={cn('flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[10px] font-mono font-semibold transition-opacity disabled:cursor-not-allowed disabled:opacity-35')}
            style={{ background: 'var(--olympus-red, #C4756A)', color: 'var(--olympus-bg, #0A0E16)' }}>
            <Flame size={11} /> {busy ? 'Starting…' : 'Start BURN session'}
          </button>
        </div>
      </div>
    </div>
  );
}
