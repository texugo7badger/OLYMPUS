/**
 * llm-strategy-page.tsx — v0.1.69: explanatory LLM Strategy & Builds page.
 *
 * Not a mandatory setup screen: it explains the automatic router, the three
 * modes (ECO / MODERATE / BURN), the builds, the user presets and the
 * connected providers, and lets the user create/install an optional build.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useCallback, useEffect, useState } from 'react';
import StrategyBuilder from './strategy-builder';
import { Route, Zap, Shield, Flame, Layers, Plus, Check, RefreshCw, Loader2, Pin } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage, t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { useOlympus } from '@/lib/olympus-store';

type BuildRow = { file: string; id: string | null; name: string | null; base: string | null; strategy: string | null; requires: string[]; hash: string | null; valid: boolean; problems: string[] };

export default function LLMStrategyPage() {
  const language = useLanguage();
  const pinned = useOlympus((s) => s.pinnedPanes || []);
  const togglePinPane = useOlympus((s) => s.togglePinPane);
  const [presets, setPresets] = useState<any>(null);
  const [builds, setBuilds] = useState<{ shipped: BuildRow[]; user: BuildRow[]; installed: any; subscriptions: string[] } | null>(null);
  const [auth, setAuth] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [name, setName] = useState('');
  const [base, setBase] = useState('A');
  const [strategy, setStrategy] = useState('go-eco');

  const load = useCallback(async () => {
    try {
      const [pr, br, ar] = await Promise.all([
        fetch('/api/olympus/presets', { cache: 'no-store' }),
        fetch('/api/olympus/policy/builds', { cache: 'no-store' }),
        fetch('/api/olympus/auth/status', { cache: 'no-store' }),
      ]);
      if (pr.ok) setPresets(await pr.json());
      if (br.ok) setBuilds(await br.json());
      if (ar.ok) setAuth(await ar.json());
    } catch { /* offline: keep last */ }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const saveBuild = async () => {
    const id = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
    if (!id) { toast.error('Build name is required'); return; }
    setBusy(true);
    try {
      const r = await fetch('/api/olympus/policy/builds', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save',
          build: {
            schema: 'olympus.build/1', version: 1, id, name: name.trim(), base, strategy,
            requires: [], clean: true, mcp: { enabled: [] }, skills: { enabled: [] },
            optIn: { install: 'lazy', market: 'not-in-core' }, note: 'User build created from LLM Strategy.',
          },
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d?.ok) throw new Error(d?.error || (d?.problems || []).join('; ') || `HTTP ${r.status}`);
      toast.success('Build saved');
      setName('');
      setFormOpen(false);
      await load();
    } catch (e: any) { toast.error(e?.message || 'Could not save build'); }
    finally { setBusy(false); }
  };

  const installBuild = async (id: string) => {
    setBusy(true);
    try {
      const r = await fetch('/api/olympus/policy/builds', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'install', id }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      toast.success(`Build ${id} installed`);
      await load();
    } catch (e: any) { toast.error(e?.message || 'Install refused'); }
    finally { setBusy(false); }
  };

  const notes = presets?.modeNotes || {};
  const weekly = presets?.weekly;
  const modes = [
    { id: 'eco', icon: Zap, title: 'ECO (default)', text: weekly?.presets?.eco?.summary || notes.eco || 'Sol 6.2 + eligible free endpoints when Free is on; no PAYG.' },
    { id: 'balanced', icon: Shield, title: 'MODERATE', text: weekly?.presets?.moderate?.summary || notes.balanced || 'Astra 6.3 / Sol 6.2 depending on limits; no PAYG.' },
    { id: 'burn', icon: Flame, title: 'BURN (explicit)', text: weekly?.presets?.burn?.summary || notes.burn || 'Astra 6.3 strongest subscription; explicit session with ceiling and kill switch.' },
  ];
  const allBuilds = [...(builds?.shipped || []), ...(builds?.user || [])];

  return (
    <div className="h-full w-full overflow-y-auto p-3 md:p-5" data-llm-strategy-page>
      <div className="mx-auto max-w-4xl space-y-4">
        <header className="flex flex-wrap items-center gap-2">
          <Route size={18} className="text-olympus-gold" />
          <h1 className="text-[15px] font-semibold text-olympus-text">LLM Strategy — how OLYMPUS thinks about models</h1>
          <button type="button" onClick={() => void load()} aria-label="Refresh strategy" className="ml-auto rounded p-1 text-olympus-text-dim hover:text-olympus-gold"><RefreshCw size={13} /></button>
          <button type="button" onClick={() => togglePinPane('strategy')} aria-pressed={pinned.includes('strategy')} className={cn('flex items-center gap-1 rounded border px-2 py-1 text-[9px] font-mono', pinned.includes('strategy') ? 'border-olympus-gold/50 text-olympus-gold' : 'border-olympus-gold/15 text-olympus-text-dim')}>
            <Pin size={10} /> {pinned.includes('strategy') ? 'pinned' : 'pin to dock'}
          </button>
        </header>

        <section className="rounded-xl border border-olympus-green/20 bg-olympus-green/5 p-3">
          <h2 className="text-[12px] font-semibold text-olympus-green">Automatic routing is the default</h2>
          <p className="mt-1 text-[10px] leading-relaxed font-mono text-olympus-text-dim">
            You do not need to pick a model for every god. OLYMPUS reads the providers and models connected in OpenCode, follows new models as they appear, and routes each hop to the best available lane. Presets are optional: use them only when you want to pin specific gods to specific models.
          </p>
        </section>

        <div className="grid gap-2 md:grid-cols-3">
          {modes.map((m) => (
            <section key={m.id} className="rounded-xl border border-olympus-gold/15 bg-olympus-card/30 p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-olympus-gold"><m.icon size={13} /> {m.title}</div>
              <p className="mt-1 text-[9.5px] leading-relaxed font-mono text-olympus-text-dim">{m.text}</p>
            </section>
          ))}
        </div>

        <section className="rounded-xl border border-olympus-gold/15 bg-olympus-card/30 p-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Layers size={13} className="text-olympus-gold" />
            <h2 className="text-[12px] font-semibold text-olympus-text">Builds</h2>
            <span className="text-[9px] font-mono text-olympus-text-dim">clean + A/B/C/D + E/F/G · {builds?.subscriptions?.join(', ') || 'detecting subscriptions…'}</span>
            <button type="button" onClick={() => setBuilderOpen(true)} data-open-builds-box className="flex items-center gap-1 rounded border border-olympus-gold/35 bg-olympus-gold/10 px-2 py-1 text-[9px] font-mono text-olympus-gold hover:bg-olympus-gold/20"><Layers size={10} /> open build box</button>
            <button type="button" onClick={() => setFormOpen((v) => !v)} className="ml-auto flex items-center gap-1 rounded border border-olympus-gold/25 px-2 py-1 text-[9px] font-mono text-olympus-gold hover:bg-olympus-gold/10"><Plus size={10} /> new build</button>
          </div>
          {formOpen && (
            <div className="rounded-lg border border-olympus-gold/15 bg-olympus-bg/40 p-2 flex flex-wrap items-center gap-1.5">
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Build name" className="h-7 flex-1 min-w-[120px] rounded border border-olympus-gold/20 bg-olympus-bg px-2 text-[10px] font-mono text-olympus-text outline-none" />
              <select value={base} onChange={(e) => setBase(e.target.value)} className="h-7 rounded border border-olympus-gold/20 bg-olympus-bg px-1 text-[9px] font-mono text-olympus-text">{['A', 'B', 'C', 'D'].map((b) => <option key={b} value={b}>base {b}</option>)}</select>
              <select value={strategy} onChange={(e) => setStrategy(e.target.value)} className="h-7 rounded border border-olympus-gold/20 bg-olympus-bg px-1 text-[9px] font-mono text-olympus-text">{['go-eco', 'go-balanced', 'go-ultra'].map((s) => <option key={s} value={s}>{s}</option>)}</select>
              <button type="button" disabled={busy} onClick={() => void saveBuild()} className="h-7 rounded bg-olympus-gold/15 px-2 text-[9px] font-mono text-olympus-gold ring-1 ring-olympus-gold/30 disabled:opacity-40">{busy ? <Loader2 size={10} className="animate-spin" /> : 'save build'}</button>
            </div>
          )}
          <div className="grid gap-1.5 sm:grid-cols-2">
            {allBuilds.map((b) => (
              <div key={b.file} className="flex items-center gap-2 rounded-lg border border-olympus-gold/10 bg-olympus-bg/30 px-2 py-1.5 text-[9.5px] font-mono">
                <span className="min-w-0 flex-1 truncate text-olympus-text">{b.name || b.id} <span className="text-olympus-text-dim">· {b.strategy} · base {b.base}</span></span>
                {b.valid ? <Check size={11} className="text-olympus-green" /> : <span className="text-olympus-red">invalid</span>}
                {b.id && b.id !== 'clean' && (
                  <button type="button" disabled={busy} onClick={() => void installBuild(b.id!)} className="rounded border border-olympus-gold/20 px-1.5 py-0.5 text-[8px] text-olympus-gold hover:bg-olympus-gold/10">install</button>
                )}
              </div>
            ))}
          </div>
          <p className="text-[9px] font-mono text-olympus-text-dim">A build is optional: it bundles a strategy and required subscription. Installing a build whose subscription is missing is refused.</p>
        </section>

        <div className="grid gap-2 md:grid-cols-2">
          <section className="rounded-xl border border-olympus-gold/15 bg-olympus-card/30 p-3">
            <h2 className="text-[12px] font-semibold text-olympus-text">User presets</h2>
            <p className="mt-1 text-[9.5px] leading-relaxed font-mono text-olympus-text-dim">
              {presets?.activePresetId && presets.activePresetId !== 'auto' ? `Active: ${presets.activePresetId}` : 'Active: automatic (recommended).'}
              {' '}Create presets in Settings → Routing presets to map specific gods to models. {(presets?.presets || []).length} preset(s) configured.
            </p>
          </section>
          <section className="rounded-xl border border-olympus-gold/15 bg-olympus-card/30 p-3">
            <h2 className="text-[12px] font-semibold text-olympus-text">Connected providers</h2>
            <p className="mt-1 text-[9.5px] leading-relaxed font-mono text-olympus-text-dim">
              {auth?.recommendedReason || 'Providers are connected inside OpenCode (olympus opencode → /connect). OLYMPUS only reads connection status and never stores keys.'}
            </p>
            {Array.isArray(auth?.recommendations) && auth.recommendations.length > 0 && (
              <ul className="mt-1.5 space-y-1 text-[9px] font-mono text-olympus-text-dim">
                {auth.recommendations.slice(0, 3).map((r: any, i: number) => <li key={i}>• {r.action}</li>)}
              </ul>
            )}
          </section>
        </div>
      </div>
      <StrategyBuilder open={builderOpen} onClose={() => setBuilderOpen(false)} onApplied={(strategy) => { toast.success('Build applied: ' + strategy); try { window.dispatchEvent(new CustomEvent('olympus:strategy-changed', { detail: { strategy } })); } catch { /* non-DOM */ } }} />
    </div>
  );
}
