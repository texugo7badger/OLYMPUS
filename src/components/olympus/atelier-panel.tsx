/**
 * atelier-panel.tsx — #152 ATELIER-UI-1 (v0.0.5): the Atelier tab — the
 * Media Vault gallery. Drop ANY AI image (or your own) → the vision-describer describes +
 * tags it; generate via the free Pollinations lane; search the vault.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

'use client';

import OlympusLoader from './olympus-loader';
import { useEffect, useState, useCallback, useRef } from 'react';
import { Palette, Search, Sparkles, Upload, Image as ImageIcon, Tag, X, Loader2, PenTool, ExternalLink, Box, Wand2, ShieldCheck, RefreshCw } from 'lucide-react';
import Forge2D from './forge-2d';
import Forge3D from './forge-3d';
import { cn } from '@/lib/utils';

interface Asset {
  id: string;
  mime: string;
  size: number;
  createdAt: string;
  description?: string;
  tags?: string[];
  dominantColors?: string[];
  suggestedUse?: string;
  source?: string;
}

function mediaTone(status: string): string {
  if (status === 'real') return 'text-olympus-green ring-olympus-green/25 bg-olympus-green/5';
  if (status === 'alpha') return 'text-olympus-amber-soft ring-olympus-amber-soft/25 bg-olympus-amber-soft/5';
  if (status === 'partial') return 'text-olympus-gold ring-olympus-gold/25 bg-olympus-gold/5';
  if (status === 'pilot') return 'text-olympus-cyan ring-olympus-cyan/25 bg-olympus-cyan/5';
  return 'text-olympus-red ring-olympus-red/25 bg-olympus-red/5';
}

export default function AtelierPanel() {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [dropping, setDropping] = useState(false);
  // v0.0.44 — the agent-access proof: the vault is not a promise, it opens.
  const [proof, setProof] = useState<null | { ok: boolean; dir: string; assets: number; readable: boolean; writable: boolean; newest: { path: string; bytes: number } | null; mcp: string[] }>(null);
  const [proving, setProving] = useState(false);
  const [genPrompt, setGenPrompt] = useState('');
  // W-B IMAGE-GEN: the model selector + seed (the LIVE ladder) + the edit lane.
  const [models, setModels] = useState<Array<{ id: string; label: string; tier: string; priceHint: string; timeHint: string; available: boolean; needsKey: string | null; needs?: string; supportsEdit: boolean }>>([]);
  const [genModel, setGenModel] = useState('pollinations/flux');
  const [genSeed, setGenSeed] = useState('');
  const [editPrompt, setEditPrompt] = useState<{ assetId: string; value: string } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [selected, setSelected] = useState<Asset | null>(null);
  const [forging, setForging] = useState<string | null>(null);
  // #163 FORGE-3D: the GLB viewport (the t2-3D lane's output viewer).
  const [viewing3d, setViewing3d] = useState<{ src: string; label: string; kind: 'model' | 'image' } | null>(null);
  const open3d = (a: Asset) => {
    // W-C: the MIME DISPATCH — glb/gltf -> model-viewer; images -> the
    // honest labeled 2D LOOK inside the same viewport (never the error card).
    const isModel = a.mime === 'model/gltf-binary' || a.mime === 'model/gltf+json';
    const src = `/api/olympus/atelier/assets?id=${a.id}`;
    setViewing3d({ src, label: a.description?.slice(0, 60) ?? a.id, kind: isModel ? 'model' : 'image' });
  };
  // #154: the ArtCraft deeplink (web fallback carries Linux until desktop
  // binaries ship — the detector decides at click time).
  const openInArtcraft = async (id: string) => {
    try {
      const r = await fetch('/api/olympus/atelier/deeplink', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: 'artcraft', assetId: id }),
      }).then((x) => x.json());
      if (r?.result === 'spawned') flash(`ArtCraft launched with the asset (the local install — the strongest lane)`);
      else if (r?.result === 'web' && r.url) {
        // W-G CRAFT-EMBED: the web studio opens INSIDE OLYMPUS — the Craft
        // Apps pane, embedded (never a browser-tab escape). The vault path
        // rides along (copy it into the app when it needs file access).
        window.dispatchEvent(new CustomEvent('olympus:open-craft-app', { detail: { app: 'artcraft-studio' } }));
        try { await navigator.clipboard.writeText(String(r.vaultPath ?? r.hint ?? '')); } catch { /* clipboard best-effort */ }
        flash('ArtCraft Studio embedded in the Craft Apps pane — the asset\'s vault path is on your clipboard');
      }
      else flash(`ArtCraft not detected: ${r?.hint ?? 'the Craft Apps pane carries the web lane'}`);
    } catch (e: any) { flash(`DEEPLINK FAILED: ${e?.message || e}`); }
  };
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async (q?: string) => {
    try {
      const r = await fetch(`/api/olympus/atelier/assets${q ? `?q=${encodeURIComponent(q)}` : '?limit=200'}`, { cache: 'no-store' });
      const d = await r.json();
      setAssets(Array.isArray(d?.assets) ? d.assets : []);
    } catch { setAssets([]); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);
  const prove = useCallback(async () => {
    setProving(true);
    try {
      const r = await fetch('/api/olympus/atelier/proof', { cache: 'no-store' });
      const d = await r.json();
      setProof(d);
    } catch { setProof(null); }
    finally { setProving(false); }
  }, []);
  useEffect(() => { void prove(); }, [prove]);
  // W-B: the model catalog (the keys in hand decide what's available).
  useEffect(() => {
    fetch('/api/olympus/atelier/models', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => { if (Array.isArray(d?.models)) setModels(d.models); })
      .catch(() => {});
  }, []);
  // v0.1.24 — the honest Media & Growth matrix + hardware probe + pack pilot.
  const [media, setMedia] = useState<any>(null);
  const [packPrompts, setPackPrompts] = useState('');
  const [packBusy, setPackBusy] = useState(false);
  const [packResult, setPackResult] = useState<string | null>(null);
  const loadMedia = useCallback(() => {
    fetch('/api/olympus/media', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => { if (d?.ok) setMedia(d); })
      .catch(() => {});
  }, []);
  useEffect(() => { loadMedia(); }, [loadMedia]);
  const makePack = async () => {
    const prompts = packPrompts.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 4);
    if (!prompts.length) return;
    setPackBusy(true);
    setPackResult(null);
    try {
      const r = await fetch('/api/olympus/media/pack', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompts, model: genModel, width: 768, height: 768 }),
      }).then((x) => x.json());
      if (!r?.ok && !r?.assets?.length) throw new Error(r?.error || 'pack failed');
      setPackResult(`${r.count} asset(s) · ${r.label}${r.errors?.length ? ` · ${r.errors.length} failed` : ''}`);
      flash(`${r.count} asset(s) from the ${r.label} lane — vault refreshed`);
      await load(query);
    } catch (e: any) {
      setPackResult(`FAILED: ${e?.message || e}`);
    } finally { setPackBusy(false); }
  };

  const flash = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 4200); };

  /** Drop ANY image or model -> the vault. Images get the vision-describer pass;
   *  GLB/GLTF vault WITHOUT the VLM describe (the vision-describer honestly cannot see a
   *  3D binary — the vault entry carries source + id until tagged by hand). */
  const ingest = async (files: FileList | File[]) => {
    for (const f of Array.from(files)) {
      const isModel = /\.glb$/i.test(f.name) || /\.gltf$/i.test(f.name) || f.type === 'model/gltf-binary' || f.type === 'model/gltf+json';
      if (!f.type.startsWith('image/') && !isModel) continue;
      setBusy(`upload ${f.name}`);
      try {
        const fd = new FormData();
        fd.append('image', f);
        fd.append('source', isModel ? 'model-upload' : f.name.match(/midjourney|dalle|firefly|flux|stable/i)?.[0]?.toLowerCase() ?? 'user');
        const up = await fetch('/api/olympus/atelier/upload', { method: 'POST', body: fd }).then((r) => r.json());
        if (!up?.ok) throw new Error(up?.error || 'upload failed');
        if (isModel) {
          flash(`vaulted ${f.name} — the 3D lane (Argus skips model binaries; tag it by hand or via a note)`);
          continue;
        }
        flash(`vaulted ${f.name} — vision-describer is looking…`);
        const desc = await fetch('/api/olympus/atelier/describe', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: up.asset.id }),
        }).then((r) => r.json());
        if (desc?.ok) flash(`vision-describer: "${(desc.asset.description || '').slice(0, 80)}…"`);
        else flash(`vaulted, but Argus could not describe (${desc?.error || 'unknown'})`);
      } catch (e: any) { flash(`FAILED: ${e?.message || e}`); }
      finally { setBusy(null); load(query); }
    }
  };

  /** The generation lane — the LIVE ladder (free default, BYOK behind keys). */
  const generate = async () => {
    if (!genPrompt.trim()) return;
    setBusy('generate');
    try {
      const r = await fetch('/api/olympus/atelier/generate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: genPrompt.trim(), width: 768, height: 768,
          model: genModel,
          ...(genSeed.trim() ? { seed: Number(genSeed) || undefined } : {}),
        }),
      }).then((r) => r.json());
      if (!r?.ok) throw new Error(r?.error || 'generation failed');
      flash(`image-generator (${r.label ?? r.model} · ${r.priceHint ?? ''}): in the vault`);
      // Give the new asset the vision-describer pass too (the full loop).
      void fetch('/api/olympus/atelier/describe', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: r.asset.id }),
      }).then(() => load(query));
    } catch (e: any) { flash(`GEN FAILED: ${e?.message || e}`); }
    finally { setBusy(null); }
  };

  /** W-B4: the img2img lane — the vault asset + prompt -> a NEW vault asset
   *  (the BYOK editing rungs; the honest refusal names the key). */
  const editAsset = async (assetId: string, prompt: string) => {
    if (!prompt.trim()) return;
    setBusy('edit');
    try {
      const r = await fetch('/api/olympus/atelier/edit', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assetId, prompt: prompt.trim() }),
      }).then((r) => r.json());
      if (!r?.ok) throw new Error(r?.error || 'edit failed');
      flash(`Edited via ${r.label ?? r.model} — new asset in the vault`);
      setEditPrompt(null);
      // The vision-describer pass on the NEW asset (the full loop, same as generate).
      void fetch('/api/olympus/atelier/describe', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: r.asset.id }),
      }).then(() => load(query));
    } catch (e: any) { flash(`EDIT FAILED: ${e?.message || e}`); }
    finally { setBusy(null); }
  };

  return (
    <div
      className="h-full overflow-y-auto overscroll-contain custom-scroll bg-olympus-bg p-4"
      onDragOver={(e) => { e.preventDefault(); setDropping(true); }}
      onDragLeave={() => setDropping(false)}
      onDrop={(e) => { e.preventDefault(); setDropping(false); if (e.dataTransfer?.files?.length) ingest(e.dataTransfer.files); }}
    >
      {/* Header */}
      <div className="flex items-center gap-2 mb-4">
        <Palette size={16} className="text-olympus-gold" />
        <h2 className="text-sm font-semibold text-olympus-gold">Atelier</h2>
        <span className="text-[9px] text-olympus-text-dim font-mono ml-auto">{assets.length} assets · Hephaestus · the forge lanes</span>
      </div>

      {/* v0.0.44 — AGENT ACCESS PROOF: a real byte from the newest asset, the
          vault path, and the MCPs that can read it. Not a claim. */}
      <div className="flex items-center gap-2 rounded-lg border border-olympus-green/20 bg-olympus-green/5 px-3 py-1.5 mb-3">
        <ShieldCheck size={11} className={proof?.ok ? 'text-olympus-green' : 'text-olympus-amber-soft'} />
        <span className="text-[9px] font-mono text-olympus-text">
          agent access: <b className={proof?.ok ? 'text-olympus-green' : 'text-olympus-amber-soft'}>{proof ? (proof.ok ? 'verified' : 'unverified') : 'checking…'}</b>
        </span>
        <span className="text-[8px] font-mono text-olympus-text-dim truncate" data-tip={proof?.dir || ''}>
          {proof ? `${proof.assets} assets · ${proof.readable ? 'read' : 'no read'}${proof.writable ? '/write' : ''}${proof.newest ? ` · ${(proof.newest.bytes / 1024).toFixed(0)} KB newest` : ''}` : 'reading the vault'}
        </span>
        <span className="ml-auto text-[8px] font-mono text-olympus-text-dim hidden md:inline">{proof?.mcp?.join(' · ')}</span>
        <button onClick={() => void prove()} disabled={proving} data-tip="Re-read the vault and the newest asset byte" className="text-olympus-text-dim hover:text-olympus-green p-1 disabled:opacity-50" aria-label="Re-prove agent access">
          <RefreshCw size={10} className={proving ? 'animate-spin' : ''} />
        </button>
      </div>

      {/* v0.1.24 — Media & Growth: the honest matrix, the hardware probe and
          the games/marketing pack pilot. Nothing here promises CAD/video/game
          pipelines that are still in development. */}
      <details className="rounded-lg border border-olympus-gold/20 bg-olympus-card/60 mb-4">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2">
          <Sparkles size={11} className="text-olympus-gold" />
          <span className="text-[10px] font-mono font-semibold text-olympus-gold uppercase">media & growth · real vs not-yet</span>
          <span className="ml-auto text-[8px] font-mono text-olympus-text-dim">
            {media ? `lane ${media.hardware.recommendedLane} · ${media.modalities.filter((m: any) => m.status === 'real').length} real · ${media.modalities.filter((m: any) => m.status === 'not-yet').length} not-yet` : 'probing…'}
          </span>
          <button onClick={(e) => { e.preventDefault(); loadMedia(); }} data-tip="Re-probe GPU/VRAM/ComfyUI and the lanes" className="p-0.5 text-olympus-text-dim hover:text-olympus-gold" aria-label="Refresh media probe">
            <RefreshCw size={9} />
          </button>
        </summary>
        <div className="space-y-2.5 px-3 pb-3">
          {media?.hardware && (
            <div className="grid grid-cols-2 gap-1.5 rounded border border-olympus-gold/10 bg-olympus-bg/50 p-2 text-[8px] font-mono md:grid-cols-4">
              <span className="text-olympus-text-dim">GPU <b className="text-olympus-text">{media.hardware.gpu ?? 'none detected'}</b></span>
              <span className="text-olympus-text-dim">VRAM <b className="text-olympus-text">{media.hardware.vramGb != null ? `${media.hardware.vramGb} GB` : '—'}</b></span>
              <span className="text-olympus-text-dim">RAM <b className="text-olympus-text">{media.hardware.ramGb} GB</b></span>
              <span className="text-olympus-text-dim">ComfyUI <b className={media.hardware.comfyui ? 'text-olympus-green' : 'text-olympus-text-dim'}>{media.hardware.comfyui ? 'live :8188' : 'not detected'}</b></span>
              <span className="col-span-2 text-olympus-cyan md:col-span-4">recommended: {media.hardware.recommendedLane} · {media.hardware.localModel}</span>
              <span className="col-span-2 text-olympus-text-dim md:col-span-4">{media.hardware.reason}</span>
            </div>
          )}

          <div className="grid gap-1 md:grid-cols-2">
            {(media?.modalities ?? []).map((m: any) => (
              <div key={m.id} className="rounded border border-olympus-gold/10 bg-olympus-bg/40 p-1.5" data-tip={`${m.how}\nLIMIT: ${m.limit}`}>
                <div className="flex items-center gap-1.5">
                  <span className={cn('rounded px-1 py-0.5 text-[7px] font-mono ring-1', mediaTone(m.status))}>{m.status}</span>
                  <span className="text-[9px] font-mono text-olympus-text">{m.label}</span>
                </div>
                <p className="mt-0.5 line-clamp-2 text-[7.5px] font-mono leading-snug text-olympus-text-dim">{m.how}</p>
                <p className="mt-0.5 line-clamp-1 text-[7px] font-mono text-olympus-amber-soft/80">limit: {m.limit}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-1">
            {(media?.guardrails ?? []).map((g: any) => (
              <span key={g.id} className="rounded px-1 py-0.5 text-[7px] font-mono text-olympus-amber-soft ring-1 ring-olympus-amber-soft/20" data-tip={g.text}>{g.id}</span>
            ))}
          </div>

          <div className="rounded border border-olympus-cyan/15 bg-olympus-bg/40 p-2">
            <div className="mb-1 flex items-center gap-1.5">
              <span className="text-[8px] font-mono uppercase tracking-wide text-olympus-cyan">asset pack · games & marketing pilot</span>
              <span className="ml-auto text-[7.5px] font-mono text-olympus-text-dim">{models.find((m) => m.id === genModel)?.priceHint ?? '$0'} · {models.find((m) => m.id === genModel)?.timeHint ?? '~10–20s'} · max 4</span>
            </div>
            <textarea
              value={packPrompts}
              onChange={(e) => setPackPrompts(e.target.value)}
              rows={2}
              placeholder="one prompt per line — a 64px pixel-art potion icon, a hero banner for the launch…"
              className="w-full resize-y rounded border border-olympus-gold/15 bg-olympus-bg px-2 py-1 text-[9px] font-mono text-olympus-text placeholder:text-olympus-text-dim/60 outline-none focus:border-olympus-cyan/40"
            />
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <button
                onClick={() => void makePack()}
                disabled={packBusy || !packPrompts.trim()}
                className="rounded bg-olympus-cyan/15 px-2 py-1 text-[9px] font-mono text-olympus-cyan ring-1 ring-olympus-cyan/30 hover:bg-olympus-cyan/25 disabled:opacity-40"
              >
                {packBusy ? <Loader2 size={10} className="animate-spin" /> : 'generate pack'}
              </button>
              {packResult && <span className="text-[8px] font-mono text-olympus-text-dim">{packResult}</span>}
              <span className="ml-auto text-[7px] font-mono text-olympus-text-dim/70">pilot only · no ad spend · no full game/CAD pipeline claimed</span>
            </div>
          </div>
        </div>
      </details>

      {/* The drop zone */}
      <div
        onClick={() => fileRef.current?.click()}
        className={cn(
          'rounded-lg border-2 border-dashed p-5 mb-4 text-center cursor-pointer transition-colors',
          dropping ? 'border-olympus-gold bg-olympus-gold/10' : 'border-olympus-gold/25 hover:border-olympus-gold/50 hover:bg-olympus-gold/5',
        )}
      >
        <input ref={fileRef} type="file" accept="image/*,.glb,.gltf" multiple className="hidden"
          onChange={(e) => e.target.files && ingest(e.target.files)} />
        <Upload size={18} className="mx-auto mb-1.5 text-olympus-gold/70" />
        <p className="text-[11px] text-olympus-text font-mono">Drop ANY image here — from any AI or your own</p>
        <p className="text-[9px] text-olympus-text-dim mt-0.5">Argos will describe + tag it into the Media Vault</p>
      </div>

      {/* The generation lane — the LIVE ladder: free default, BYOK rungs
          unlocked by the keys (API Keys dialog), every price honest. */}
      <div className="rounded-lg border border-olympus-cyan/20 bg-olympus-card p-2.5 mb-4">
        <div className="flex items-center gap-1.5 mb-1.5">
          <Sparkles size={11} className="text-olympus-cyan" />
          <span className="text-[10px] font-mono font-semibold text-olympus-cyan uppercase">image-generator · the ladder</span>
          <span className="text-[8px] text-olympus-text-dim ml-auto font-mono">
            {models.find(m => m.id === genModel)?.priceHint ?? '$0'} · {models.find(m => m.id === genModel)?.timeHint ?? '~10–20s'} · seed optional
          </span>
        </div>
        {/* W-B3: the model selector + seed — the honest catalog (locked rungs
            name their key, never silently pretend). */}
        <div className="flex gap-1.5 mb-1.5">
          <select
            value={genModel}
            onChange={(e) => setGenModel(e.target.value)}
            aria-label="Image model"
            className="bg-olympus-bg border border-olympus-gold/20 rounded px-1.5 py-1 text-[10px] font-mono text-olympus-text outline-none focus:border-olympus-cyan/50 max-w-[55%]"
          >
            {models.map(m => (
              <option key={m.id} value={m.id} disabled={!m.available}>
                {m.label} · {m.priceHint} · {m.timeHint}{m.available ? '' : ` (needs ${m.needsKey || m.needs || 'a provider'})`}
              </option>
            ))}
          </select>
          <input
            value={genSeed}
            onChange={(e) => setGenSeed(e.target.value.replace(/[^0-9]/g, ''))}
            placeholder="seed"
            aria-label="Seed"
            className="w-16 bg-olympus-bg border border-olympus-gold/20 rounded px-1.5 py-1 text-[10px] font-mono text-olympus-text placeholder:text-olympus-text-dim outline-none focus:border-olympus-cyan/50"
          />
        </div>
        <div className="flex gap-1.5">
          <input
            value={genPrompt}
            onChange={(e) => setGenPrompt(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && generate()}
            placeholder="a gold-and-dark robot mascot, studio lighting…"
            className="flex-1 bg-olympus-bg border border-olympus-gold/20 rounded px-2 py-1.5 text-[11px] font-mono text-olympus-text placeholder:text-olympus-text-dim outline-none focus:border-olympus-cyan/50"
          />
          <button onClick={generate} disabled={busy === 'generate'}
            className="px-3 py-1.5 rounded bg-olympus-cyan/15 text-olympus-cyan ring-1 ring-olympus-cyan/30 text-[10px] font-mono hover:bg-olympus-cyan/25 disabled:opacity-40">
            {busy === 'generate' ? <Loader2 size={11} className="animate-spin" /> : 'forge'}
          </button>
        </div>
      </div>

      {/* The search */}
      <div className="flex items-center gap-1.5 mb-3">
        <Search size={12} className="text-olympus-text-dim shrink-0" />
        <input
          value={query}
          onChange={(e) => { setQuery(e.target.value); load(e.target.value || undefined); }}
          placeholder="search the vault — style, subject, mood…"
          className="flex-1 bg-olympus-card border border-olympus-gold/15 rounded px-2 py-1 text-[11px] font-mono text-olympus-text placeholder:text-olympus-text-dim outline-none focus:border-olympus-gold/40"
        />
        {/* W-A RAG-CERT A2: the re-index action — reindexVault's front door.
            Honest result flash: keyed lane embeds, keyless lane says so. */}
        <button
          onClick={async () => {
            setBusy('reindex');
            try {
              const r = await fetch('/api/olympus/atelier/reindex', { method: 'POST' }).then((r) => r.json());
              if (!r?.ok) throw new Error(r?.error || 'reindex failed');
              flash(r.semantic
                ? `semantic re-index: ${r.indexed} embedded, ${r.skipped} skipped`
                : `no embedding key — ${r.skipped} skipped (keyword search only; set POLLINATIONS_KEY in API Keys)`);
            } catch (e: any) { flash(`RE-INDEX FAILED: ${e?.message || e}`); }
            finally { setBusy(null); }
          }}
          disabled={busy === 'reindex'}
          data-tip="Re-index the vault for semantic search (needs the Pollinations key — API Keys dialog)"
          className="px-2 py-1 rounded text-[9px] font-mono text-olympus-text-dim hover:text-olympus-gold ring-1 ring-olympus-gold/15 hover:ring-olympus-gold/40 disabled:opacity-40 shrink-0"
        >
          {busy === 'reindex' ? <Loader2 size={11} className="animate-spin" /> : 're-index'}
        </button>
      </div>

      {/* The gallery */}
      {loading && <div className="py-6"><OlympusLoader size={72} label="loading the vault" /></div>}
      {!loading && assets.length === 0 && (
        <div className="text-center py-12">
          <ImageIcon size={22} className="mx-auto mb-2 text-olympus-gold/40" />
          <p className="text-olympus-text text-xs font-mono">The vault is empty</p>
          <p className="text-olympus-text-dim text-[10px] font-mono mt-1">Drop an image above or forge one</p>
        </div>
      )}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2.5">
        {assets.map((a) => (
          <button key={a.id} onClick={() => setSelected(a)}
            className="group rounded-lg overflow-hidden border border-olympus-gold/15 bg-olympus-card hover:border-olympus-gold/40 transition-all hover:-translate-y-0.5">
            <div className="aspect-square bg-olympus-bg overflow-hidden relative">
              <img src={`/api/olympus/atelier/assets?id=${a.id}`} alt={a.description ?? a.id}
                className="w-full h-full object-cover" loading="lazy" />
              {a.tags?.length ? (
                <div className="absolute bottom-0 inset-x-0 flex flex-wrap gap-0.5 p-1 bg-black/50 backdrop-blur-[2px] opacity-0 group-hover:opacity-100 transition-opacity">
                  {a.tags.slice(0, 4).map((t) => (
                    <span key={t} className="text-[7px] font-mono px-1 py-0.5 rounded bg-olympus-gold/20 text-olympus-gold">{t}</span>
                  ))}
                </div>
              ) : null}
            </div>
            <div className="p-1.5 text-left">
              <p className="text-[8px] text-olympus-text-dim font-mono truncate">{new Date(a.createdAt).toLocaleString('en-US', { hour12: false })}</p>
              <p className="text-[9px] text-olympus-text font-mono line-clamp-2 leading-tight mt-0.5">{a.description ?? '— pending Argus —'}</p>
            </div>
          </button>
        ))}
      </div>

      {/* The busy + toast rows */}
      {busy && (
        <div className="fixed bottom-14 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded bg-olympus-gold/15 ring-1 ring-olympus-gold/30 text-olympus-gold text-[10px] font-mono flex items-center gap-1.5">
          <Loader2 size={11} className="animate-spin" /> {busy}…
        </div>
      )}
      {toast && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 max-w-md px-3 py-1.5 rounded bg-olympus-panel ring-1 ring-olympus-cyan/30 text-olympus-text text-[10px] font-mono text-center z-40">
          {toast}
        </div>
      )}

      {forging && <Forge2D assetId={forging} onClose={() => setForging(null)} />}
      {viewing3d && <Forge3D src={viewing3d.src} label={viewing3d.label} kind={viewing3d.kind} onClose={() => setViewing3d(null)} />}

      {/* The asset sheet */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-6" onClick={() => setSelected(null)}>
          <div className="w-full max-w-3xl max-h-[85vh] flex flex-col rounded-xl border border-olympus-gold/20 bg-olympus-bg overflow-hidden"
            onClick={(e) => e.stopPropagation()}>
            <div className="shrink-0 flex items-center gap-2 px-4 py-2.5 border-b border-olympus-gold/10 bg-olympus-panel">
              <Palette size={13} className="text-olympus-gold" />
              <span className="text-[12px] font-mono text-olympus-gold">{selected.id.slice(0, 24)}</span>
              <span className="text-[8px] font-mono px-1 py-0.5 rounded bg-olympus-cyan/10 text-olympus-cyan ring-1 ring-olympus-cyan/20 uppercase">{selected.source ?? 'vault'}</span>
              <button onClick={() => open3d(selected)} className="flex items-center gap-1 text-[9px] font-mono px-1.5 py-1 rounded bg-olympus-purple/15 text-olympus-purple ring-1 ring-olympus-purple/30 hover:bg-olympus-purple/25"><Box size={10} /> 3d</button>
              <button onClick={() => setForging(selected.id)} className="flex items-center gap-1 text-[9px] font-mono px-1.5 py-1 rounded bg-olympus-cyan/15 text-olympus-cyan ring-1 ring-olympus-cyan/30 hover:bg-olympus-cyan/25"><PenTool size={10} /> forge</button>
              <button onClick={() => setEditPrompt({ assetId: selected.id, value: '' })} className="flex items-center gap-1 text-[9px] font-mono px-1.5 py-1 rounded bg-olympus-gold/15 text-olympus-gold ring-1 ring-olympus-gold/30 hover:bg-olympus-gold/25"><Wand2 size={10} /> edit</button>
              <button onClick={() => openInArtcraft(selected.id)} className="flex items-center gap-1 text-[9px] font-mono px-1.5 py-1 rounded bg-olympus-gold/15 text-olympus-gold ring-1 ring-olympus-gold/30 hover:bg-olympus-gold/25"><ExternalLink size={10} /> artcraft</button>
              <button onClick={() => setSelected(null)} className="ml-auto text-olympus-text-dim hover:text-olympus-red"><X size={14} /></button>
            </div>
            <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
              <div className="md:w-1/2 bg-black/30 flex items-center justify-center">
                <img src={`/api/olympus/atelier/assets?id=${selected.id}`} className="max-h-[60vh] object-contain" alt={selected.description ?? ''} />
              </div>
              <div className="md:w-1/2 p-4 space-y-3 overflow-y-auto overscroll-contain custom-scroll">
                {/* W-B4: the edit lane — the img2img prompt (the BYOK rungs;
                    the honest refusal names the key when none is set). */}
                {editPrompt?.assetId === selected.id && (
                  <div className="rounded-lg border border-olympus-gold/25 bg-olympus-card p-2">
                    <div className="text-[9px] font-mono text-olympus-gold uppercase mb-1.5">edit this asset</div>
                    <div className="flex gap-1.5">
                      <input
                        autoFocus
                        value={editPrompt.value}
                        onChange={(e) => setEditPrompt({ ...editPrompt, value: e.target.value })}
                        onKeyDown={(e) => { if (e.key === 'Enter') editAsset(selected.id, editPrompt.value); if (e.key === 'Escape') setEditPrompt(null); }}
                        placeholder="make it dusk, add neon rim light…"
                        className="flex-1 bg-olympus-bg border border-olympus-gold/20 rounded px-2 py-1 text-[10px] font-mono text-olympus-text placeholder:text-olympus-text-dim outline-none focus:border-olympus-gold/50"
                      />
                      <button onClick={() => editAsset(selected.id, editPrompt.value)} disabled={busy === 'edit'}
                        className="px-2 py-1 rounded bg-olympus-gold/15 text-olympus-gold ring-1 ring-olympus-gold/30 text-[10px] font-mono hover:bg-olympus-gold/25 disabled:opacity-40">
                        {busy === 'edit' ? '…' : 'go'}
                      </button>
                      <button onClick={() => setEditPrompt(null)} className="text-olympus-text-dim hover:text-olympus-red text-[10px] font-mono px-1">✕</button>
                    </div>
                    <div className="text-[8px] font-mono text-olympus-text-dim mt-1">
                      {models.filter(m => m.supportsEdit).map(m => `${m.label}${m.available ? '' : ` (${m.needsKey || m.needs || 'provider'})`}`).join(' · ') || 'no editing rung available'}
                    </div>
                  </div>
                )}
                <div>
                  <div className="text-[9px] font-mono text-olympus-text-dim uppercase mb-1">argos says</div>
                  <p className="text-[11px] text-olympus-text leading-relaxed">{selected.description ?? '— pending —'}</p>
                </div>
                {selected.tags?.length ? (
                  <div>
                    <div className="flex items-center gap-1 text-[9px] font-mono text-olympus-text-dim uppercase mb-1.5"><Tag size={9} /> tags</div>
                    <div className="flex flex-wrap gap-1">
                      {selected.tags.map((t) => (
                        <span key={t} className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-olympus-gold/15 text-olympus-gold ring-1 ring-olympus-gold/25">#{t}</span>
                      ))}
                    </div>
                  </div>
                ) : null}
                {selected.dominantColors?.length ? (
                  <div>
                    <div className="text-[9px] font-mono text-olympus-text-dim uppercase mb-1.5">dominant colors</div>
                    <div className="flex gap-1.5">
                      {selected.dominantColors.map((c, i) => (
                        <div key={i} className="w-8 h-8 rounded ring-1 ring-white/15" style={{ background: c }} data-tip={c} />
                      ))}
                    </div>
                  </div>
                ) : null}
                {selected.suggestedUse ? (
                  <div>
                    <div className="text-[9px] font-mono text-olympus-text-dim uppercase mb-1">suggested use</div>
                    <p className="text-[10px] text-olympus-cyan font-mono">{selected.suggestedUse}</p>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
