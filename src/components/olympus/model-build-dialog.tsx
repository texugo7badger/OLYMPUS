/**
 * model-build-dialog.tsx — v0.2.13: dynamic model-build box for ECO / MODERATE
 * / BURN, available from the Global console and every terminal status bar.
 *
 * It shows the live phase routing, the per-god build assembled from the user's
 * OpenCode connections, and lets the owner load the automatic dynamic build or
 * a configured user preset without leaving the current screen.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Boxes, Loader2, RefreshCw, X } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

interface Props {
  open: boolean;
  onClose: () => void;
  project?: string | null;
  onChanged?: () => void;
}

export default function ModelBuildDialog({ open, onClose, project, onChanged }: Props) {
  const [pulse, setPulse] = useState<any>(null);
  const [presets, setPresets] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [paygBusy, setPaygBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onCloseRef = useRef(onClose);
  // Keep the latest close handler in a ref without writing a ref during
  // render (react-hooks/refs); the fetch effect below reads it on Escape.
  useEffect(() => { onCloseRef.current = onClose; });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = project ? `?project=${encodeURIComponent(project)}` : '';
      const [pulseRes, presetRes] = await Promise.all([
        fetch(`/api/olympus/model-pulse${qs}`, { cache: 'no-store' }),
        fetch('/api/olympus/presets', { cache: 'no-store' }),
      ]);
      const p = await pulseRes.json().catch(() => null);
      const pr = await presetRes.json().catch(() => null);
      if (!pulseRes.ok || !p?.ok) throw new Error(p?.error || `model-pulse HTTP ${pulseRes.status}`);
      setPulse(p);
      if (presetRes.ok && pr?.ok) setPresets(pr);
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'model build unavailable');
    } finally {
      setLoading(false);
    }
  }, [project]);

  useEffect(() => {
    if (!open) return;
    void load();
    const iv = setInterval(() => { if (document.visibilityState !== 'hidden') void load(); }, 15_000);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCloseRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => { clearInterval(iv); window.removeEventListener('keydown', onKey); };
    // onClose is intentionally read through a ref: parent arrow callbacks
    // change identity every render and must never restart the fetch loop.
  }, [open, load]);

  const setActivePreset = async (id: string) => {
    setSaving(true);
    try {
      const res = await fetch('/api/olympus/presets', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set-active', id }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d?.ok) throw new Error(d?.error || `HTTP ${res.status}`);
      toast.success(id === 'auto' ? 'Dynamic automatic build active' : `Active preset: ${id}`);
      await load();
      onChanged?.();
    } catch (e: any) {
      toast.error(e?.message || 'Could not load the preset');
    } finally { setSaving(false); }
  };

  const togglePayg = async () => {
    if (!pulse || paygBusy) return;
    const enabled = !(pulse.executor?.paygApproved ?? pulse.executor?.available);
    setPaygBusy(true);
    try {
      const res = await fetch('/api/olympus/strategy-controls', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set-payg', enabled }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d?.ok) throw new Error(d?.error || `HTTP ${res.status}`);
      toast.success(enabled ? 'PAYG on: Workers AI + OpenCode credits' : 'PAYG off');
      await load();
      onChanged?.();
    } catch (e: any) {
      toast.error(e?.message || 'Could not toggle PAYG');
    } finally { setPaygBusy(false); }
  };

  if (!open) return null;

  const mode = pulse?.smart?.mode || pulse?.free?.mode || 'eco';
  const paygOn = Boolean(pulse?.executor?.paygApproved ?? pulse?.executor?.available);
  const storedPreset = presets?.activePresetId || 'auto';
  const modePreset = mode === 'moderate' ? 'balanced' : mode;
  // Built-in presets mirror the live routing mode; a stale stored mode preset
  // (e.g. balanced after switching to ECO) must never mislabel the build.
  const activePreset = ['eco', 'balanced', 'burn'].includes(storedPreset) && storedPreset !== modePreset ? modePreset : storedPreset;
  const userPresets: any[] = Array.isArray(presets?.presets) ? presets.presets : [];
  const gods: any[] = Array.isArray(pulse?.gods) ? pulse.gods : [];
  const phaseRows = pulse?.smart ? [
    ['Plan / architecture', pulse.smart.planModel, pulse.smart.planFallback],
    ['Execution / writing', pulse.smart.writeModel, pulse.smart.planFallback],
    ['Review', pulse.smart.planFallback, pulse.smart.planModel],
    ['Judgment', pulse.smart.planFallback, pulse.smart.planModel],
  ] : [];

  return (
    <div
      className="fixed left-1/2 top-10 z-[560] w-[min(760px,calc(100vw-24px))] -translate-x-1/2"
      role="dialog"
      aria-modal="false"
      aria-label="Model build"
      data-model-build-dialog
    >
      <div className="flex max-h-[calc(100vh-64px)] w-full flex-col overflow-hidden rounded-xl border border-olympus-gold/40 bg-olympus-panel text-olympus-text shadow-2xl">
        <header className="flex shrink-0 items-center gap-2 border-b border-olympus-gold/15 bg-olympus-card/40 px-3 py-2">
          <Boxes size={14} className="text-olympus-gold" />
          <div>
            <div className="text-[11px] font-mono font-semibold text-olympus-gold">Model build · {String(mode).toUpperCase()}</div>
            <div className="text-[8px] font-mono text-olympus-text-dim">assembled dynamically from your OpenCode connections · {project || 'global'}</div>
          </div>
          <button type="button" onClick={() => void load()} aria-label="Refresh build" className="ml-auto rounded p-1 text-olympus-text-dim hover:text-olympus-gold"><RefreshCw size={12} className={loading ? 'animate-spin' : ''} /></button>
          <button type="button" onClick={onClose} aria-label="Close model build" className="rounded p-1 text-olympus-text-dim hover:text-olympus-gold"><X size={14} /></button>
        </header>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 custom-scroll">
          {error && <div className="rounded-md border border-olympus-red/40 bg-olympus-red/10 px-2.5 py-2 text-[9px] font-mono text-olympus-red">{error}</div>}
          {!pulse && loading && <div className="flex items-center gap-2 text-[10px] font-mono text-olympus-text-dim"><Loader2 size={12} className="animate-spin" /> reading connections and presets…</div>}
          {pulse && (
            <>
              <section className="rounded-lg border border-olympus-gold/20 bg-olympus-gold/5 px-2.5 py-2">
                <div className="text-[8px] font-mono uppercase tracking-wide text-olympus-gold">Smart route now</div>
                <p className="mt-1 text-[10px] font-mono leading-relaxed text-olympus-text">{pulse.smart?.summary}</p>
                <div className="mt-1.5 flex flex-wrap gap-1 text-[8px] font-mono">
                  <span className={cn('rounded border px-1.5 py-0.5', pulse.astra?.available ? 'border-olympus-green/40 text-olympus-green' : 'border-olympus-gold/25 text-olympus-gold')}>Astra {pulse.astra?.available ? 'available' : (pulse.astra?.permitted ? 'no quota' : 'not permitted')}</span>
                  <span className={cn('rounded border px-1.5 py-0.5', pulse.sol?.available ? 'border-olympus-cyan/40 text-olympus-cyan' : 'border-olympus-gold/25 text-olympus-gold')}>SOL 6.2 {pulse.sol?.available ? 'available' : 'unavailable'}</span>
                  <span className={cn('rounded border px-1.5 py-0.5', pulse.free?.eligible > 0 ? 'border-olympus-green/40 text-olympus-green' : 'border-olympus-gold/25 text-olympus-gold')}>Free {pulse.free?.eligible ?? 0}/{pulse.free?.total ?? 0} {pulse.free?.chosen?.model ? `· ${pulse.free.chosen.model}` : ''}</span>
                  <button
                    type="button"
                    onClick={() => void togglePayg()}
                    disabled={paygBusy}
                    aria-pressed={paygOn}
                    data-build-payg-toggle
                    data-build-payg-active={paygOn ? 'true' : 'false'}
                    className={cn(
                      'rounded border px-1.5 py-0.5 transition-colors disabled:opacity-50',
                      paygOn ? 'border-olympus-cyan/40 text-olympus-cyan hover:bg-olympus-cyan/10' : 'border-olympus-gold/25 text-olympus-gold hover:bg-olympus-gold/10',
                    )}
                  >
                    PAYG Workers + OpenCode {paygOn ? 'on' : 'off'}
                  </button>
                </div>
              </section>

              <section className="rounded-lg border border-olympus-gold/15 bg-olympus-bg px-2.5 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[8px] font-mono uppercase tracking-wide text-olympus-gold">Session build</span>
                  <select
                    aria-label="Load model preset"
                    value={activePreset}
                    disabled={saving}
                    onChange={(e) => void setActivePreset(e.target.value)}
                    className="ml-auto h-6 rounded border border-olympus-gold/25 bg-olympus-panel px-1.5 text-[8px] font-mono text-olympus-text outline-none focus:border-olympus-gold/60"
                    data-model-build-preset
                  >
                    <option value="auto">Automatic (dynamic)</option>
                    <option value="eco">ECO</option>
                    <option value="balanced">MODERATE</option>
                    <option value="burn">BURN</option>
                    {userPresets.map((p) => <option key={p.id} value={p.id}>Preset · {p.name || p.id}</option>)}
                  </select>
                  {saving && <Loader2 size={11} className="animate-spin text-olympus-gold" />}
                </div>
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full text-left text-[8px] font-mono">
                    <thead className="text-olympus-text-dim"><tr><th className="py-1 pr-2">Phase</th><th className="py-1 pr-2">Model</th><th className="py-1">Fallback</th></tr></thead>
                    <tbody>
                      {phaseRows.map(([label, model, fallback]) => (
                        <tr key={String(label)} className="border-t border-olympus-gold/10">
                          <td className="py-1 pr-2 text-olympus-text-dim">{label}</td>
                          <td className="py-1 pr-2 text-olympus-gold">{String(model || '—')}</td>
                          <td className="py-1 text-olympus-text-dim">{String(fallback || '—')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-1 text-[8px] font-mono text-olympus-text-dim">Active preset: <span className="text-olympus-cyan">{activePreset}</span> · the build is recalculated live from your connections and quotas.</p>
              </section>

              {gods.length > 0 && (
                <section className="rounded-lg border border-olympus-gold/15 bg-olympus-bg px-2.5 py-2">
                  <div className="text-[8px] font-mono uppercase tracking-wide text-olympus-gold">Gods · build by phase</div>
                  <div className="mt-1.5 grid gap-1 md:grid-cols-2">
                    {gods.map((g: any) => (
                      <div key={g.id} className="rounded border border-olympus-gold/10 bg-olympus-panel/50 px-2 py-1 text-[8px] font-mono">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-olympus-text">{g.id}</span>
                          <span className="ml-auto truncate text-olympus-cyan" data-tip={g.effective || g.configured || ''}>{String(g.effective || g.configured || '—').split('/').pop()}</span>
                        </div>
                        {g.phaseModels && (
                          <div className="mt-0.5 truncate text-[7px] text-olympus-text-dim">
                            plan {String(g.phaseModels.plan || '—').split('/').pop()} · write {String(g.phaseModels.write || '—').split('/').pop()} · review {String(g.phaseModels.review || '—').split('/').pop()}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
        <footer className="flex shrink-0 items-center justify-between border-t border-olympus-gold/15 px-3 py-1.5 text-[8px] font-mono text-olympus-text-dim">
          <span>dynamic = OpenCode connections + quota + consented Free/Workers</span>
          <button type="button" onClick={onClose} className="rounded border border-olympus-gold/25 px-2 py-1 text-olympus-gold hover:bg-olympus-gold/10">close</button>
        </footer>
      </div>
    </div>
  );
}
