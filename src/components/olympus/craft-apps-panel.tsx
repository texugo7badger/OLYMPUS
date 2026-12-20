/**
 * craft-apps-panel.tsx — W-M CRAFT-VENDOR (v0.0.8): the thirteen ArtCraft
 * Crafting Apps DOWNLOADED INSIDE OLYMPUS — the pane embeds the VENDORED
 * web build served from the OLYMPUS origin (~/.olympus/craft-apps via the
 * serve route), never the upstream site as the primary lane. No login
 * ever: the self-hosted WASM builds run on our disk. Auto-update is ON
 * (the background sweep + the per-card Update chip). The native lane
 * (the "downloaded app" escalation) installs the per-OS portable build
 * and launches its own window; the agents drive it via the olympus-craft
 * MCP + the upstream CLI/JSON channel. The live web build stays as the
 * honest fallback (W-G probe layer intact); the References tab (W-J)
 * rides untouched.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import OlympusLoader from './olympus-loader';
import { Boxes, ExternalLink, RefreshCw, X, ChevronLeft, LayoutGrid, Lightbulb, Download, MonitorUp, Play, HardDriveDownload, Maximize2, Bookmark, BookmarkCheck, Copy, MessageSquare, Trash2, Share2 } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useOlympus } from '@/lib/olympus-store';

import ReferencePreview from './reference-preview';
import BrowserBox from './browser-box';
import { previewFor } from '@/lib/reference-previews';
import { REFERENCE_COLLECTIONS } from '@/lib/reference-collections';
import { useLanguage, t, categoryName, searchTerms } from '@/lib/i18n';

interface CraftApp {
  id: string;
  name: string;
  category: string;
  status: string;
  url: string;
  repo: string;
  license: string;
}

interface Probe {
  id: string;
  url: string;
  ok: boolean;
  frameable: boolean;
  httpStatus: number | null;
  note?: string;
}

/** The vendored truth (src/lib/craft-vendor.ts getVendorStatus). */
interface VendorStatus {
  id: string;
  vendored: boolean;
  version: string | null;
  latestVersion: string | null;
  updateAvailable: boolean;
  serveUrl: string | null;
  webUrl: string;
  nativeInstalled: boolean;
  nativeVersion: string | null;
  nativeRunning: boolean;
  nativeUpdateAvailable: boolean;
  sizeBytes: number | null;
  verified: boolean;
}

interface VendorJob {
  id: string;
  app: string;
  lane: 'web' | 'native';
  phase: string;
  progress: number;
  bytes?: number;
  totalBytes?: number;
  version?: string;
  error?: string;
}

type View =
  | { kind: 'grid' }
  | { kind: 'app'; app: CraftApp; src: string; local: boolean; probe: Probe | null }
  | { kind: 'get'; app: CraftApp; probe: Probe | null };
type PaneTab = 'apps' | 'references';

interface UiRef {
  id: string;
  name: string;
  library: 'originkit' | 'skiper' | 'magicui' | 'aceternity' | 'reactbits' | 'motionprimitives' | 'kokonut';
  category: string;
  what: string;
  demoUrl: string;
  fetchLane: string;
  free: boolean;
  probe: { ok: boolean; frameable: boolean; inconclusive?: boolean; httpStatus: number | null };
}

/** v0.1.8 — the default shelf is the development-adjacent five. The other
 * ArtCraft apps stay installable under Extras; OLYMPUS is a coding workspace,
 * not a media suite. */
const CORE_CRAFT = new Set(['figcraft', 'vectorcraft', 'photocraft', 'cadcraft', 'pdfcraft']);

export default function CraftAppsPanel({ initialApp, initialTab }: { initialApp?: string | null; initialTab?: PaneTab }) {
  const language = useLanguage();
  const [apps, setApps] = useState<CraftApp[]>([]);
  const [shelf, setShelf] = useState<'core' | 'all'>('core');
  const [studio, setStudio] = useState<CraftApp | null>(null);
  const [probes, setProbes] = useState<Record<string, Probe>>({});
  const [vendor, setVendor] = useState<Record<string, VendorStatus>>({});
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<View>({ kind: 'grid' });
  const [tab, setTab] = useState<PaneTab>(initialTab ?? 'apps');
  const [jobs, setJobs] = useState<Record<string, VendorJob>>({});
  const [uiRefs, setUiRefs] = useState<UiRef[]>([]);
  const [refSearch, setRefSearch] = useState('');
  const [refView, setRefView] = useState<UiRef | null>(null);
  const [refVariant, setRefVariant] = useState('');
  // v0.0.32 — live previews: at most 3 iframes (60fps), hover promotes one.
  const [refCat, setRefCat] = useState('all');
  const [refLib, setRefLib] = useState('all');
  const [refLimit, setRefLimit] = useState(60);
  // v0.0.91 — the curated face of the archive: one collection per decision.
  const [refCollection, setRefCollection] = useState<string>('all');
  const [refWeb, setRefWeb] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkName, setLinkName] = useState('');
  const [linkBusy, setLinkBusy] = useState(false);
  const saveLink = useCallback(async () => {
    const url = linkUrl.trim();
    const name = linkName.trim() || url.replace(/^https?:\/\//, '').split('/')[0];
    if (!/^https:\/\//.test(url) || !name) { toast.error('Paste an https link (and optionally a name)'); return; }
    setLinkBusy(true);
    try {
      const r = await fetch('/api/olympus/ui-references/learn', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, demoUrl: url, library: 'community', category: 'Saved links', what: 'Saved from the References tab (web/terminal link).' }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      toast.success(d.duplicate ? 'Already in the catalog' : 'Link saved to references');
      setLinkUrl(''); setLinkName('');
      const rr = await fetch('/api/olympus/ui-references', { cache: 'no-store' });
      const dd = await rr.json().catch(() => null);
      if (Array.isArray(dd?.references)) setUiRefs(dd.references);
    } catch (e: any) { toast.error(e?.message || 'Could not save link'); }
    finally { setLinkBusy(false); }
  }, [linkUrl, linkName]);

  // #198 — the OriginKit free-tier budget (10 fetches/day), surfaced in the
  // References tab so exhaustion never looks like a broken lane.
  const [originkitBudget, setOriginkitBudget] = useState<{ limit: number; remaining: number; exhausted: boolean; resetAt: string } | null>(null);
  // v0.0.43 — DESIGN MEMORY: named references the user chose to keep.
  const activeProject = useOlympus((s) => s.activeProject);
  const projectSlug = activeProject?.slug ?? 'project';
  const [nativeTools, setNativeTools] = useState<Array<{ id: string; name: string; installed: boolean; kind: string; note: string }>>([]);
  const [nativeBusy, setNativeBusy] = useState<string | null>(null);
  const [memory, setMemory] = useState<Array<{ id: string; name: string; library: string; note: string; savedAt: string }>>([]);
  const [memoryOnly, setMemoryOnly] = useState(false);
  const memoryIds = new Set(memory.map((m) => m.id));
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async (check = false) => {
    setLoading(true);
    try {
      const r = await fetch(`/api/olympus/craft-apps${check ? '?check=1' : ''}`, { cache: 'no-store' });
      const d = await r.json();
      setApps(d.apps || []);
      setStudio(d.studio || null);
      const map: Record<string, Probe> = {};
      for (const p of d.probes || []) map[new URL(p.url).pathname.split('/').filter(Boolean).pop() || p.url] = p;
      setProbes(map);
      const vmap: Record<string, VendorStatus> = {};
      for (const v of d.vendor || []) vmap[v.id] = v;
      setVendor(vmap);
    } catch { /* the honest empty grid */ }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  // v0.1.2 — detect the external tools once per project; no install side effects.
  useEffect(() => {
    let live = true;
    fetch(`/api/olympus/native-tools?slug=${encodeURIComponent(projectSlug)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (live && d?.ok) setNativeTools(Array.isArray(d.tools) ? d.tools : []); })
      .catch(() => { /* the hub still works without native tools */ });
    return () => { live = false; };
  }, [projectSlug]);

  // W-J: the references loader (the tab's first paint + the search debounces).
  const loadRefs = useCallback(async (q: string) => {
    try {
      const r = await fetch(`/api/olympus/ui-references${q ? `?q=${encodeURIComponent(q)}` : ''}`, { cache: 'no-store' });
      const d = await r.json();
      if (Array.isArray(d?.references)) setUiRefs(d.references);
    } catch { /* the honest empty */ }
  }, []);
  useEffect(() => { loadRefs(''); }, [loadRefs]);
  const loadMemory = useCallback(async () => {
    try {
      const r = await fetch(`/api/olympus/design-memory?project=${encodeURIComponent(projectSlug)}`, { cache: 'no-store' });
      const d = await r.json();
      if (Array.isArray(d?.memory)) setMemory(d.memory);
    } catch { /* the honest empty */ }
  }, [projectSlug]);
  useEffect(() => { if (tab === 'references') void loadMemory(); }, [tab, loadMemory]);
  useEffect(() => { setRefLimit(60); }, [refCat, refLib, refSearch]);

  // #198 — poll the budget while the References tab is open (a god may fetch
  // while the user watches; the count stays honest).
  useEffect(() => {
    if (tab !== 'references') return;
    let alive = true;
    const pull = async () => {
      try {
        const r = await fetch('/api/olympus/originkit-budget', { cache: 'no-store' });
        const d = await r.json();
        if (alive && d?.budget) setOriginkitBudget(d.budget);
      } catch { /* the chip stays on its last honest value */ }
    };
    void pull();
    const iv = setInterval(pull, 15_000);
    return () => { alive = false; clearInterval(iv); };
  }, [tab]);

  // The install/update job poll — one interval while any job is live.
  useEffect(() => {
    const active = Object.values(jobs).filter((j) => j.phase !== 'done' && j.phase !== 'error');
    if (active.length === 0) { if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; } return; }
    if (pollRef.current) return;
    pollRef.current = setInterval(async () => {
      const ids = Object.values(jobs).filter((j) => j.phase !== 'done' && j.phase !== 'error').map((j) => j.id);
      if (ids.length === 0) return;
      const next: Record<string, VendorJob> = {};
      let anyDone = false;
      for (const id of ids) {
        try {
          const r = await fetch(`/api/olympus/craft-apps?action=job&id=${encodeURIComponent(id)}`, { cache: 'no-store' });
          const d = await r.json();
          if (d?.job) { next[id] = d.job; if (d.job.phase === 'done') anyDone = true; }
        } catch { /* keep polling */ }
      }
      setJobs((prev) => {
        const merged = { ...prev, ...next };
        for (const id of Object.keys(merged)) if (merged[id].phase === 'done' || merged[id].phase === 'error') {
          setTimeout(() => setJobs((p) => { const c = { ...p }; delete c[id]; return c; }), 4000);
        }
        return merged;
      });
      if (anyDone) load();
    }, 900);
    return () => { if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; } };
  }, [jobs, load]);

  const install = useCallback(async (app: CraftApp, lane: 'web' | 'native') => {
    try {
      const r = await fetch('/api/olympus/craft-apps', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'install', app: app.id, lane }),
      });
      const d = await r.json();
      if (d?.ok && d.jobId) setJobs((prev) => ({ ...prev, [d.jobId]: { id: d.jobId, app: app.id, lane, phase: 'checking', progress: 0 } }));
    } catch { /* the honest no-op */ }
  }, []);

  const launchNative = useCallback(async (app: CraftApp) => {
    try {
      await fetch('/api/olympus/craft-apps', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'launch', app: app.id }),
      });
      setTimeout(() => load(), 1500);
    } catch { /* the honest no-op */ }
  }, [load]);

  // The atelier handoff: the studio lands embedded live; a vendored app
  // opens from OUR origin; an unvendored one opens the Get view.
  useEffect(() => {
    if (!initialApp) return;
    (async () => {
      const r = await fetch(`/api/olympus/craft-apps?app=${encodeURIComponent(initialApp)}`, { cache: 'no-store' }).catch(() => null);
      const d = r ? await r.json().catch(() => null) : null;
      if (!d?.ok) return;
      const app = apps.find((a) => a.id === initialApp);
      if (!app) return;
      const v = d.vendor as VendorStatus | null;
      if (v?.vendored && v.serveUrl) setView({ kind: 'app', app, src: `${v.serveUrl}index.html`, local: true, probe: d.probe });
      else setView({ kind: 'get', app, probe: d.probe });
    })();
  }, [initialApp, apps]);

  const openApp = async (app: CraftApp) => {
    const v = vendor[app.id];
    if (v?.vendored && v.serveUrl) {
      setView({ kind: 'app', app, src: `${v.serveUrl}index.html`, local: true, probe: null });
      return;
    }
    setView({ kind: 'get', app, probe: null });
    const r = await fetch(`/api/olympus/craft-apps?app=${encodeURIComponent(app.id)}`, { cache: 'no-store' }).catch(() => null);
    const d = r ? await r.json().catch(() => null) : null;
    if (d?.ok && d.probe) setView((cur) => (cur.kind === 'get' && cur.app.id === app.id ? { kind: 'get', app, probe: d.probe } : cur));
  };

  const probeFor = (id: string, url: string): Probe | null => {
    const key = new URL(url).pathname.split('/').filter(Boolean).pop() || url;
    return probes[key] ?? probes[id] ?? null;
  };

  const letterMark = (name: string) => name.replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase();

  /** The app tile: the REAL logo, with the letter mark only as the
   *  on-error fallback (never rendered over the image — the 16:04
   *  specimen: the absolute overlay sat ON TOP of every logo). */
  const AppLogo = ({ id, name, tileCls, imgCls, letterCls }: { id: string; name: string; tileCls: string; imgCls: string; letterCls: string }) => {
    const [failed, setFailed] = useState(false);
    return (
      <span className={tileCls}>
        {failed
          ? <span className={letterCls}>{letterMark(name)}</span>
          : <img src={`/craft-apps/logos/${id}.png`} alt="" className={imgCls} loading="lazy" onError={() => setFailed(true)} />}
      </span>
    );
  };

  const jobFor = (id: string): VendorJob | null => {
    const live = Object.values(jobs).filter((j) => j.app === id && j.phase !== 'done' && j.phase !== 'error');
    return live[0] ?? null;
  };

  const fmtMb = (b?: number) => (b ? `${(b / 1e6).toFixed(1)} MB` : '');

  // v0.0.34 — the full catalog (860+). Filter by category AND library, then
  // page the grid (60 at a time) so the DOM stays light; the preview canvas
  // mounts only near the viewport.
  const refCats = ['all', ...Array.from(new Set(uiRefs.map((r) => r.category)))];
  const query = refSearch.trim().toLowerCase();
  const queryTerms = searchTerms(refSearch, language);
  const activeCollection = REFERENCE_COLLECTIONS.find((c) => c.id === refCollection) ?? null;
  const filteredRefs = uiRefs.filter((r) => {
    if (memoryOnly && !memoryIds.has(r.id)) return false;
    if (activeCollection && r.category !== activeCollection.category && !activeCollection.marquee.includes(r.id)) return false;
    if (refCat !== 'all' && r.category !== refCat) return false;
    if (refLib !== 'all' && r.library !== refLib) return false;
    if (!query) return true;
    const hay = `${r.id} ${r.name} ${r.category} ${r.what} ${categoryName(r.category, language)}`.toLowerCase();
    return hay.includes(query) || queryTerms.some((term) => hay.includes(term));
  });
  const visibleRefs = filteredRefs.slice(0, refLimit);

  // v0.0.76 — a filter change starts a NEW grid. Without this reset the
  // previous page count survived the filter, the sentinel re-fired and the
  // same cards could mount twice across a re-render (the "repeated
  // references" the maintainer saw while scrolling).
  useEffect(() => {
    setRefLimit(60);
  }, [query, refCat, refLib, refCollection, memoryOnly, tab]);

  // v0.0.91 — FINITE PAGES. The user asked for no infinite scroll that keeps
  // appending the same-looking cards. The grid loads 60 at a time on an
  // explicit click; the catalog remains complete, the page stays predictable.
  // The QA contract is data-infinite-scroll="false" on the grid.
  // v0.0.32 — the Originkit demo requires a session; embedding it showed a
  // login wall. Use = carry the reference into the project's Style Board;
  // Queue = a design task for Athena (priority high).
  // v0.0.91 — the compact, paste-ready block the user asked for: what to use,
  // where it lives, and what NOT to copy. One reference, one prompt.
  const referencePrompt = (r: UiRef): string => [
    `REFERENCE: ${r.name} — ${r.demoUrl}`,
    `use: ${r.what}`,
    `lane: ${r.fetchLane}`,
    'avoid: copying the demo chrome, colors or copy — adapt the motion/structure to the project tokens.',
  ].join('\n');
  const copyReferencePrompt = async (r: UiRef) => {
    try {
      await navigator.clipboard.writeText(referencePrompt(r));
      toast.success('reference prompt copied');
    } catch { toast.error('clipboard blocked'); }
  };
  const saveReference = async (r: UiRef) => {
    try {
      const res = await fetch('/api/olympus/design-memory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: r.id, name: r.name, library: r.library, category: r.category, demoUrl: r.demoUrl, note: r.what, projectSlug }),
      });
      const d = await res.json();
      if (d?.ok) { toast.success(`saved to design memory · ${r.name}`); void loadMemory(); }
      else toast.error(d?.error || 'could not save');
    } catch { toast.error('could not save'); }
  };
  /**
   * v0.1.45 — the community reference: a portable link that opens the same
   * reference card in the static mission. No account, no server round-trip;
   * the payload rides the URL fragment so it never reaches a request line.
   */
  const shareReference = async (r: UiRef) => {
    const payload = {
      v: 1, id: r.id, name: r.name, library: r.library, category: r.category,
      what: r.what, demoUrl: r.demoUrl, fetchLane: r.fetchLane,
    };
    try {
      const json = JSON.stringify(payload);
      const b64 = btoa(unescape(encodeURIComponent(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      await navigator.clipboard.writeText(`https://olympus.7badger.com/mission/#ref=${b64}`);
      toast.success('share link copied — it opens the reference in the mission');
    } catch { toast.error('clipboard blocked'); }
  };
  const critiqueReference = async (r: UiRef) => {
    try {
      const res = await fetch('/api/olympus/artcraft/queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project: projectSlug,
          title: `Critique the ${r.name} reference`,
          priority: 'high',
          prompt: `Athena: critique the "${r.name}" reference (${r.library} · ${r.category}) against the open project's current style.\n${r.what}\nReference: ${r.demoUrl}\n\nName what fits, what conflicts, and the smallest change that would make it belong. Do not edit any file in this turn.`,
        }),
      });
      const d = await res.json();
      if (d?.ok) toast.success('Athena will critique this reference');
      else toast.error(d?.error || 'could not queue the critique');
    } catch { toast.error('could not queue the critique'); }
  };
  const applyReference = (r: UiRef) => {
    const reference = {
      name: r.name,
      library: r.library,
      category: r.category,
      demoUrl: r.demoUrl,
      what: r.what,
      fetchLane: r.fetchLane,
    };
    setRefView(null);
    // v0.0.82 — USE means STAGE, not just a style-board mutation. The
    // terminal and the creative composer listen for this event and put the
    // reference into the prompt input, where the user can edit and send.
    try {
      window.dispatchEvent(new CustomEvent('olympus:reference-use', { detail: reference }));
      toast.success('reference staged — tell Apollo how you want to use it');
    } catch { /* clipboard/composer best effort */ }
  };
  const queueReference = useCallback(async (r: UiRef) => {
    const project = useOlympus.getState().activeProject?.slug ?? 'project';
    const reference = {
      name: r.name,
      library: r.library,
      category: r.category,
      demoUrl: r.demoUrl,
      what: r.what,
      fetchLane: r.fetchLane,
    };
    const prompt = `Use the "${r.name}" reference (${r.library} · ${r.category}) in the open project.\n${r.what}\nReference link: ${r.demoUrl}\nFetch lane: ${r.fetchLane}\n\nAsk me where it belongs before changing the page if it is ambiguous.`;
    // The design board keeps its own history; the SHARED prompt queue is what
    // the terminal/creative workers see and drain.
    await Promise.allSettled([
      fetch('/api/olympus/artcraft/queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project, title: `Use the ${r.name} reference`, priority: 'high', prompt }),
      }),
      (async () => {
        const res = await fetch('/api/olympus/prompt-queue', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ project, text: prompt, source: 'markview', priority: 'high', reference }),
        });
        const d = await res.json().catch(() => null);
        if (res.ok && d?.ok) toast.success('reference queued — the terminal will pick it up');
        else if (res.status === 409) toast.success('already queued — the terminal will pick it up');
        else toast.error(d?.error || 'could not queue the reference');
      })(),
    ]);
  }, []);

  // v0.0.82 — the markview shortcut: with a reference open, Cmd/Ctrl+Enter
  // queues it immediately (high priority, with the reference attached).
  useEffect(() => {
    if (!refView) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key !== 'Enter') return;
      e.preventDefault();
      void queueReference(refView);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [refView, queueReference]);

  return (
    <div className="w-full h-full flex flex-col bg-olympus-bg">
      {/* Header */}
      <div className="h-9 shrink-0 flex items-center gap-2 px-3 border-b border-olympus-gold/10 bg-olympus-panel">
        {tab === 'references' ? <Lightbulb size={13} className="text-olympus-gold" /> : <Boxes size={13} className="text-olympus-gold" />}
        <span className="text-[11px] font-mono font-semibold text-olympus-gold">{t(tab === 'references' ? 'nav.references' : 'nav.craft', language)}</span>
        {/* W-J: the tab bar — hidden when the pane is dedicated to one surface. */}
        {!initialTab && (
        <div className="flex items-center gap-0.5">
          <button onClick={() => { setTab('apps'); setRefView(null); }} className={cn('flex items-center gap-1 px-2 py-0.5 rounded text-[9px] font-mono uppercase', tab === 'apps' ? 'bg-olympus-gold/15 text-olympus-gold ring-1 ring-olympus-gold/30' : 'text-olympus-text-dim hover:text-olympus-gold')}><LayoutGrid size={10} /> {t('nav.craft', language)}</button>
          <button onClick={() => setTab('references')} className={cn('flex items-center gap-1 px-2 py-0.5 rounded text-[9px] font-mono uppercase', tab === 'references' ? 'bg-olympus-gold/15 text-olympus-gold ring-1 ring-olympus-gold/30' : 'text-olympus-text-dim hover:text-olympus-gold')}><Lightbulb size={10} /> {t('nav.references', language)}</button>
        </div>
        )}
        <div className="ml-auto flex items-center gap-1.5">
          {view.kind !== 'grid' && (
            <button onClick={() => setView({ kind: 'grid' })} className="flex items-center gap-1 text-[10px] font-mono text-olympus-text-dim hover:text-olympus-gold px-1.5 py-1 rounded hover:bg-olympus-gold/10">
              <ChevronLeft size={11} /> grid
            </button>
          )}
          <button onClick={() => load(true)} aria-label={t('menu.refresh', language)} className="text-olympus-text-dim hover:text-olympus-gold transition-colors p-1">
            <RefreshCw size={11} className={loading ? 'animate-spin' : ''} />
          </button>
          {tab === 'references' && (
            <button type="button" onClick={() => { setRefWeb((v) => !v); setRefView(null); }} aria-pressed={refWeb} data-ref-web-toggle
              className={cn('flex items-center gap-1 rounded border px-1.5 py-0.5 text-[9px] font-mono uppercase', refWeb ? 'border-olympus-cyan/40 bg-olympus-cyan/10 text-olympus-cyan' : 'border-olympus-gold/15 text-olympus-text-dim hover:text-olympus-gold')}>
              <ExternalLink size={10} /> {refWeb ? 'catalog' : 'web search'}
            </button>
          )}
          {tab === 'apps' && (
            <div className="flex items-center gap-0.5 rounded border border-olympus-gold/15 p-0.5">
              <button onClick={() => setShelf('core')} className={cn('px-1.5 py-0.5 rounded text-[8px] font-mono uppercase', shelf === 'core' ? 'bg-olympus-gold/15 text-olympus-gold' : 'text-olympus-text-dim')}>core</button>
              <button onClick={() => setShelf('all')} className={cn('px-1.5 py-0.5 rounded text-[8px] font-mono uppercase', shelf === 'all' ? 'bg-olympus-gold/15 text-olympus-gold' : 'text-olympus-text-dim')}>extras</button>
            </div>
          )}
        </div>
      </div>

      {false && tab === 'apps' && nativeTools.length > 0 && (
        <div className="shrink-0 flex items-center gap-1.5 overflow-x-auto border-b border-olympus-gold/10 bg-olympus-panel/50 px-3 py-1 text-[8px] font-mono">
          <span className="shrink-0 uppercase tracking-wide text-olympus-text-dim">legacy tools</span>
          {nativeTools.map((tool) => (
            <button
              key={tool.id}
              type="button"
              disabled={!tool.installed || nativeBusy === tool.id}
              data-tip={tool.installed ? `Open ${tool.name} in the project folder — ${tool.note}` : `${tool.name} is not installed`}
              onClick={async () => {
                setNativeBusy(tool.id);
                try {
                  const r = await fetch('/api/olympus/native-tools', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: tool.id, slug: projectSlug }) });
                  const d = await r.json().catch(() => ({}));
                  if (!r.ok || !d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
                  toast.success(`${tool.name} opened`, { description: `cwd: ${activeProject?.path || 'project'}` });
                } catch (e: any) { toast.error(`${tool.name} did not open`, { description: e?.message || String(e) }); }
                setNativeBusy(null);
              }}
              className={cn('shrink-0 rounded border px-1.5 py-0.5', tool.installed ? 'border-olympus-cyan/30 text-olympus-cyan hover:bg-olympus-cyan/10' : 'border-olympus-gold/10 text-olympus-text-dim/50')}
            >
              {tool.name}{tool.installed ? ' ↗' : ' —'}
            </button>
          ))}
        </div>
      )}

      {/* Body */}
      <div className="flex-1 min-h-0 relative">
        {tab === 'references' ? (
          /* W-J: the REFERENCES tab — the curated inspiration catalog */
          <div className="absolute inset-0 flex flex-col">
            {refView ? (
              <div className="flex-1 min-h-0 flex flex-col">
                <div className="h-8 shrink-0 flex items-center gap-2 px-3 border-b border-olympus-gold/10 bg-olympus-panel/80">
                  <button onClick={() => setRefView(null)} className="flex items-center gap-1 text-[10px] font-mono text-olympus-text-dim hover:text-olympus-gold"><ChevronLeft size={11} /> catalog</button>
                  <span className="text-[10px] font-mono font-semibold text-olympus-gold truncate">{refView.name}</span>
                  <span className="text-[8px] font-mono text-olympus-text-dim truncate hidden md:block">{refView.what}</span>
                  <button
                    onClick={() => void saveReference(refView)}
                    data-tip={t('menu.saveMemory', language)}
                    className="ml-auto text-olympus-text-dim hover:text-olympus-gold p-1 shrink-0"
                    aria-label={t('menu.saveMemory', language)}
                  >{memoryIds.has(refView.id) ? <BookmarkCheck size={12} className="text-olympus-green" /> : <Bookmark size={12} />}</button>
                  <button
                    onClick={() => void copyReferencePrompt(refView)}
                    data-tip={t('menu.copyPrompt', language)}
                    className="text-olympus-text-dim hover:text-olympus-gold p-1 shrink-0"
                    aria-label={t('menu.copyPrompt', language)}
                  ><Copy size={11} /></button>
                  <button
                    onClick={() => void shareReference(refView)}
                    data-tip="Share a portable reference link (opens in the mission)"
                    className="text-olympus-text-dim hover:text-olympus-cyan p-1 shrink-0"
                    aria-label="Share reference link"
                  ><Share2 size={11} /></button>
                  <button
                    onClick={() => { try { navigator.clipboard.writeText(refView.fetchLane); } catch { /* best-effort */ } }}
                    data-tip="Copy the fetch/install lane"
                    className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-olympus-cyan/10 text-olympus-cyan ring-1 ring-olympus-cyan/25 hover:bg-olympus-cyan/20 shrink-0"
                  >{t('common.copyLane', language)}</button>
                  <a href={refView.demoUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-[9px] font-mono text-olympus-text-dim hover:text-olympus-gold px-1 shrink-0"><ExternalLink size={10} /></a>
                </div>
                {/* v0.0.34 — the component ONLY. No vendor page, no login
                    banner, no site chrome. The study is native and interactive. */}
                <div className="flex-1 min-h-[280px] bg-olympus-card">
                  <ReferencePreview referenceId={refView.id} label={refView.name} variant={refVariant || previewFor(refView).variants[0]} kind={previewFor(refView).kind} />
                </div>
                <div className="shrink-0 flex items-center gap-1.5 flex-wrap px-3 py-2 border-t border-olympus-gold/10 bg-olympus-panel/80">
                  <span className="text-[8px] font-mono uppercase tracking-wide text-olympus-text-dim">{t('common.variation', language)}</span>
                  {previewFor(refView).variants.map((v) => (
                    <button
                      key={v}
                      onClick={() => setRefVariant(v)}
                      aria-pressed={(refVariant || previewFor(refView).variants[0]) === v}
                      className={cn(
                        'text-[9px] font-mono px-2 py-0.5 rounded-full border transition-colors',
                        (refVariant || previewFor(refView).variants[0]) === v
                          ? 'border-olympus-gold/60 bg-olympus-gold/15 text-olympus-gold'
                          : 'border-olympus-gold/15 text-olympus-text-dim hover:text-olympus-text',
                      )}
                    >{v}</button>
                  ))}
                  <span className="text-[8px] font-mono text-olympus-text-dim hidden md:inline">· interactive — move the pointer</span>
                  <button onClick={() => void critiqueReference(refView)} className="ml-auto flex items-center gap-1 text-[9px] font-mono px-2 py-1 rounded bg-olympus-purple/10 text-olympus-purple ring-1 ring-olympus-purple/25 hover:bg-olympus-purple/20"><MessageSquare size={9} /> {t('references.critique', language)}</button>
                  <button onClick={() => applyReference(refView)} data-action="reference-use" data-tip={t('menu.stageReference', language)} className="text-[9px] font-mono px-2.5 py-1 rounded bg-olympus-gold/15 text-olympus-gold ring-1 ring-olympus-gold/30 hover:bg-olympus-gold/25">{t('common.use', language)}</button>
                  <button onClick={() => void queueReference(refView)} data-tip={t('menu.queueTerminal', language)} className="text-[9px] font-mono px-2.5 py-1 rounded bg-olympus-cyan/10 text-olympus-cyan ring-1 ring-olympus-cyan/25 hover:bg-olympus-cyan/20">{t('common.queue', language)}</button>
                </div>
              </div>
            ) : refWeb ? (
              <div className="absolute inset-0 z-10 flex flex-col bg-olympus-bg" data-references-web>
                <BrowserBox compact initialUrl="https://duckduckgo.com/" />
              </div>
            ) : (
              <>
                <div className="shrink-0 px-3 py-2 border-b border-olympus-gold/10">
                  <input
                    value={refSearch}
                    onChange={(e) => setRefSearch(e.target.value)}
                    placeholder={t('references.search', language)}
                    className="w-full bg-olympus-bg border border-olympus-gold/20 rounded px-2 py-1 text-[10px] font-mono text-olympus-text placeholder:text-olympus-text-dim outline-none focus:border-olympus-gold/50"
                  />
                  <div className="mt-1.5 flex flex-wrap items-center gap-1" data-references-save-link>
                    <input value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://… (paste a link from the terminal or web)" aria-label="Reference link URL"
                      className="min-w-[160px] flex-1 bg-olympus-bg border border-olympus-gold/15 rounded px-2 py-1 text-[9px] font-mono text-olympus-text placeholder:text-olympus-text-dim outline-none focus:border-olympus-gold/40" />
                    <input value={linkName} onChange={(e) => setLinkName(e.target.value)} placeholder="name (optional)" aria-label="Reference link name"
                      className="w-28 bg-olympus-bg border border-olympus-gold/15 rounded px-2 py-1 text-[9px] font-mono text-olympus-text placeholder:text-olympus-text-dim outline-none focus:border-olympus-gold/40" />
                    <button type="button" disabled={linkBusy || !linkUrl.trim()} onClick={() => void saveLink()}
                      className="rounded border border-olympus-cyan/30 px-2 py-1 text-[9px] font-mono text-olympus-cyan hover:bg-olympus-cyan/10 disabled:opacity-40">{linkBusy ? 'saving…' : 'save link'}</button>
                  </div>
                  <div className="flex items-center gap-1 mt-1.5">
                    <span className="text-[8px] font-mono uppercase tracking-wide text-olympus-text-dim">library</span>
                    {['all', 'originkit', 'skiper', 'magicui', 'aceternity', 'reactbits', 'motionprimitives', 'kokonut'].map((lib) => (
                      <button
                        key={lib}
                        onClick={() => setRefLib(lib)}
                        className={cn('text-[8px] font-mono px-1.5 py-0.5 rounded-full border uppercase tracking-wide transition-colors', refLib === lib ? 'border-olympus-cyan/50 bg-olympus-cyan/10 text-olympus-cyan' : 'border-olympus-gold/10 text-olympus-text-dim hover:text-olympus-text')}
                      >
                        {lib === 'all' ? 'all' : lib === 'originkit' ? 'OriginKit' : lib === 'skiper' ? 'Skiper' : lib === 'magicui' ? 'Magic UI' : lib === 'aceternity' ? 'Aceternity' : lib === 'reactbits' ? 'ReactBits' : lib === 'motionprimitives' ? 'Motion Primitives' : 'Kokonut'}
                      </button>
                    ))}
                    <button
                      onClick={() => setMemoryOnly((v) => !v)}
                      data-tip="Show only the references saved in design memory for this project"
                      className={cn('flex items-center gap-1 text-[8px] font-mono px-1.5 py-0.5 rounded-full border transition-colors', memoryOnly ? 'border-olympus-green/50 bg-olympus-green/10 text-olympus-green' : 'border-olympus-gold/15 text-olympus-text-dim hover:text-olympus-text')}
                    >
                      {memoryOnly ? <BookmarkCheck size={8} /> : <Bookmark size={8} />} memory {memory.length > 0 ? `· ${memory.length}` : ''}
                    </button>
                    <span className="ml-auto text-[8px] font-mono text-olympus-text-dim tabular-nums">{t('references.count', language, { n: filteredRefs.length.toLocaleString() })}</span>
                  </div>
                  {/* v0.0.91 — curated collections first: the 939-row archive is
                      still here, but the user starts from a design decision. */}
                  <div className="flex items-center gap-1 mt-1.5 overflow-x-auto custom-scroll pb-0.5" data-reference-collections>
                    <button
                      onClick={() => { setRefCollection('all'); setRefCat('all'); }}
                      className={cn('shrink-0 text-[8px] font-mono px-1.5 py-0.5 rounded-full border uppercase tracking-wide transition-colors', refCollection === 'all' ? 'border-olympus-cyan/50 bg-olympus-cyan/10 text-olympus-cyan' : 'border-olympus-gold/10 text-olympus-text-dim hover:text-olympus-text')}
                    >
                      all studies
                    </button>
                    {REFERENCE_COLLECTIONS.map((c) => {
                      const count = uiRefs.filter((r) => r.category === c.category || c.marquee.includes(r.id)).length;
                      return (
                        <button
                          key={c.id}
                          onClick={() => { setRefCollection(c.id); setRefCat(c.category); }}
                          data-tip={c.description}
                          className={cn('shrink-0 text-[8px] font-mono px-1.5 py-0.5 rounded-full border uppercase tracking-wide transition-colors', refCollection === c.id ? 'border-olympus-gold/50 bg-olympus-gold/10 text-olympus-gold' : 'border-olympus-gold/10 text-olympus-text-dim hover:text-olympus-text')}
                        >
                          {c.name} <span className="opacity-60">{count}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-1 mt-1.5 overflow-x-auto custom-scroll pb-0.5">
                    {refCats.map((cat) => (
                      <button
                        key={cat}
                        onClick={() => { setRefCat(cat); setRefCollection('all'); }}
                        className={cn('shrink-0 text-[8px] font-mono px-1.5 py-0.5 rounded-full border uppercase tracking-wide transition-colors', refCat === cat ? 'border-olympus-gold/50 bg-olympus-gold/10 text-olympus-gold' : 'border-olympus-gold/10 text-olympus-text-dim hover:text-olympus-text')}
                      >
                        {cat === 'all' ? t('common.all', language) : categoryName(cat, language)} {cat !== 'all' && <span className="opacity-60">{uiRefs.filter((r) => (refLib === 'all' || r.library === refLib) && r.category === cat).length}</span>}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-1">
                    <p className="text-[8px] font-mono text-olympus-text-dim">{activeCollection?.description || t('references.hint', language)}</p>
                    {originkitBudget && (
                      <span
                        data-tip={originkitBudget.exhausted
                          ? `OriginKit free key exhausted — resets ${new Date(originkitBudget.resetAt).toLocaleString('en-US', { hour12: false })}`
                          : `Resets ${new Date(originkitBudget.resetAt).toLocaleString('en-US', { hour12: false })}`}
                        className={cn(
                          'text-[8px] font-mono px-1.5 py-0.5 rounded ring-1 shrink-0 whitespace-nowrap',
                          originkitBudget.exhausted
                            ? 'text-olympus-red bg-olympus-red/10 ring-olympus-red/25'
                            : 'text-olympus-green bg-olympus-green/10 ring-olympus-green/25',
                        )}
                      >
                        originkit: {originkitBudget.remaining}/{originkitBudget.limit} fetches left today
                        {originkitBudget.exhausted && ` — resets ${new Date(originkitBudget.resetAt).toLocaleTimeString('en-US', { hour12: false })}`}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto custom-scroll p-3">
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-3" data-infinite-scroll="false">
                    {visibleRefs.map((r) => (
                      <ReferenceCard
                        key={r.id}
                        reference={r}
                        onOpen={() => setRefView(r)}
                        onUse={() => applyReference(r)}
                        onQueue={() => void queueReference(r)}
                      />
                    ))}
                  </div>
                  {visibleRefs.length === 0 && <p className="text-center py-8 text-olympus-text-dim text-xs font-mono">{t('references.noMatch', language)}</p>}
                  {visibleRefs.length > 0 && visibleRefs.length < filteredRefs.length && (
                    <div className="py-4 flex flex-col items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setRefLimit((n) => Math.min(n + 60, filteredRefs.length))}
                        className="rounded-md border border-olympus-gold/25 bg-olympus-gold/10 px-3 py-1.5 text-[9px] font-mono uppercase tracking-wide text-olympus-gold hover:bg-olympus-gold/20 transition-colors"
                      >
                        Load 60 more · {(filteredRefs.length - visibleRefs.length).toLocaleString()} remaining
                      </button>
                      <span className="text-[8px] font-mono text-olympus-text-dim">
                        finite pages · no auto-load
                      </span>
                    </div>
                  )}
                  {visibleRefs.length > 0 && visibleRefs.length >= filteredRefs.length && (
                    <div className="h-10 flex items-center justify-center text-[9px] font-mono text-olympus-text-dim">
                      end of the catalog · {t('references.count', language, { n: filteredRefs.length.toLocaleString() })}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        ) : view.kind === 'grid' ? (
          <div className="absolute inset-0 overflow-y-auto custom-scroll p-3">
            {loading && apps.length === 0 && (
              <div className="py-6">
                <OlympusLoader size={72} label="probing the apps" />
              </div>
            )}
            {/* The STUDIO card first — the AI crafting engine (their hosted
                product; the vendored lane covers the 13 released apps). */}
            {shelf === 'core' && (
              <div className="mb-2 text-[8.5px] font-mono text-olympus-text-dim">
                core shelf · {apps.filter((a) => CORE_CRAFT.has(a.id)).length} dev-adjacent tools · switch to extras for the full catalog
              </div>
            )}
            {/* The apps grid — the vendored truth per card */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
              {apps.filter((a) => shelf === 'all' || CORE_CRAFT.has(a.id)).map((a) => {
                const v = vendor[a.id];
                const job = jobFor(a.id);
                return (
                  <div
                    key={a.id}
                    className="rounded-lg p-2.5 bg-olympus-card border border-olympus-gold/10 hover:border-olympus-gold/40 transition-colors group"
                  >
                    <button onClick={() => openApp(a)} className="w-full text-left">
                      <div className="flex items-center gap-2">
                        <AppLogo
                          id={a.id}
                          name={a.name}
                          tileCls="w-8 h-8 rounded-md bg-olympus-cyan/10 ring-1 ring-olympus-cyan/25 flex items-center justify-center shrink-0 overflow-hidden"
                          imgCls="w-6 h-6 object-contain"
                          letterCls="text-olympus-cyan font-mono font-bold text-[11px]"
                        />
                        <span className="flex-1 min-w-0">
                          <span className="block text-[11px] font-mono font-semibold text-olympus-text truncate group-hover:text-olympus-gold">{a.name}</span>
                          <span className="block text-[8px] font-mono text-olympus-text-dim truncate">{a.category}</span>
                        </span>
                      </div>
                    </button>
                    {job ? (
                      <div className="mt-2">
                        <div className="h-1 rounded-full bg-olympus-gold/10 overflow-hidden">
                          <div className="h-full bg-olympus-gold transition-all" style={{ width: `${Math.max(4, job.progress)}%` }} />
                        </div>
                        <div className="text-[8px] font-mono text-olympus-gold mt-1 truncate">{job.phase}{job.totalBytes ? ` · ${fmtMb(job.bytes)}/${fmtMb(job.totalBytes)}` : ''}</div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 mt-2">
                        {v?.vendored ? (
                          v.updateAvailable ? (
                            <button onClick={() => install(a, 'web')} className="text-[8px] font-mono px-1 py-px rounded ring-1 bg-olympus-amber-soft/10 text-olympus-amber-soft ring-olympus-amber-soft/25 hover:bg-olympus-amber-soft/20 shrink-0">
                              v{v.version} → v{v.latestVersion}
                            </button>
                          ) : (
                            <span className="text-[8px] font-mono px-1 py-px rounded ring-1 bg-olympus-green/10 text-olympus-green ring-olympus-green/25 shrink-0">
                              v{v.version} vendored
                            </span>
                          )
                        ) : (
                          <>
                            <button onClick={() => install(a, 'web')} data-tip={t('craft.webTitle', language)} className="text-[8px] font-mono px-1 py-px rounded ring-1 bg-olympus-cyan/10 text-olympus-cyan ring-olympus-cyan/25 hover:bg-olympus-cyan/20 shrink-0">
                              {t('craft.webBtn', language)}
                            </button>
                            <button onClick={() => install(a, 'native')} data-tip={t('misc.craftNative', language)} className="text-[8px] font-mono px-1 py-px rounded ring-1 bg-olympus-purple/10 text-olympus-purple ring-olympus-purple/25 hover:bg-olympus-purple/20 shrink-0">
                              {t('craft.nativeBtn', language)}
                            </button>
                            <button onClick={() => openApp(a)} aria-label={t('craft.detailsOf', language, { name: a.name })} className="text-[8px] font-mono px-1 py-px rounded ring-1 bg-olympus-gold/10 text-olympus-gold ring-olympus-gold/25 hover:bg-olympus-gold/20 shrink-0">
                              {t('craft.details', language)}
                            </button>
                          </>
                        )}
                        {v?.nativeInstalled && (
                          <button onClick={() => launchNative(a)} className="text-[8px] font-mono px-1 py-px rounded ring-1 bg-olympus-purple/10 text-olympus-purple ring-olympus-purple/25 hover:bg-olympus-purple/20 shrink-0">
                            {v.nativeRunning ? '● native' : 'launch'}
                          </button>
                        )}
                        <span className="text-[8px] font-mono text-olympus-text-dim truncate">{a.status}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="text-[9px] font-mono text-olympus-text-dim mt-3 leading-relaxed">
              The apps download into OLYMPUS (~/.olympus/craft-apps) and run from there — self-hosted web builds, no login, auto-updated on every release. Apache-2.0 (github.com/storytold/*); the agents drive them via the olympus-craft MCP (docs/research/craft-apps.md).
            </p>
          </div>
        ) : view.kind === 'get' ? (
          /* The download hero — the app is not vendored yet. */
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-8 text-center">
            <span className="w-14 h-14 rounded-xl bg-olympus-cyan/10 ring-1 ring-olympus-cyan/25 flex items-center justify-center overflow-hidden">
              <img src={`/craft-apps/logos/${view.app.id}.png`} alt="" className="w-9 h-9 object-contain" loading="lazy" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            </span>
            <div>
              <p className="text-olympus-text text-sm font-mono font-semibold">{view.app.name}</p>
              <p className="text-[10px] font-mono text-olympus-text-dim mt-1">{view.app.category} · {view.app.license}</p>
            </div>
            <p className="text-[11px] font-mono text-olympus-text-dim max-w-md leading-relaxed">
              Not downloaded yet. The self-hosted web build (≈7-14 MB) vendors into OLYMPUS and
              runs from your disk — no account, no login, auto-updated. The native build (~80 MB)
              adds the real OS-window app + the agent CLI lane.
            </p>
            {(() => {
              const job = jobFor(view.app.id);
              if (job) {
                return (
                  <div className="w-full max-w-sm">
                    <div className="h-1.5 rounded-full bg-olympus-gold/10 overflow-hidden">
                      <div className="h-full bg-olympus-gold transition-all" style={{ width: `${Math.max(4, job.progress)}%` }} />
                    </div>
                    <p className="text-[9px] font-mono text-olympus-gold mt-1.5">
                      {job.phase}{job.totalBytes ? ` · ${fmtMb(job.bytes)} / ${fmtMb(job.totalBytes)}` : ''}
                      {job.error ? ` — ${job.error}` : ''}
                    </p>
                  </div>
                );
              }
              return (
                <div className="flex items-center gap-2">
                  <button onClick={() => install(view.app, 'web')} className="flex items-center gap-1.5 text-[11px] font-mono px-3 py-1.5 rounded bg-olympus-gold/15 text-olympus-gold ring-1 ring-olympus-gold/30 hover:bg-olympus-gold/25">
                    <Download size={11} /> Download web build{vendor[view.app.id]?.latestVersion ? ` (v${vendor[view.app.id].latestVersion})` : ''}
                  </button>
                  <button onClick={() => install(view.app, 'native')} className="flex items-center gap-1.5 text-[11px] font-mono px-3 py-1.5 rounded bg-olympus-purple/10 text-olympus-purple ring-1 ring-olympus-purple/25 hover:bg-olympus-purple/20">
                    <HardDriveDownload size={11} /> native app
                  </button>
                </div>
              );
            })()}
            {/* The honest live-web fallback while nothing is vendored. */}
            {(() => {
              const p = view.probe ?? probeFor(view.app.id, view.app.url);
              if (!p || !p.frameable) return null;
              return (
                <button onClick={() => setView({ kind: 'app', app: view.app, src: view.app.url, local: false, probe: p })}
                  className="text-[9px] font-mono text-olympus-text-dim hover:text-olympus-gold underline underline-offset-2">
                  or use the live web build on their site (the fallback lane)
                </button>
              );
            })()}
          </div>
        ) : (
          <div className="absolute inset-0 flex flex-col">
            {/* The app bar */}
            <div className="h-8 shrink-0 flex items-center gap-2 px-3 border-b border-olympus-gold/10 bg-olympus-panel/80">
              <span className="text-[10px] font-mono font-semibold text-olympus-gold truncate">{view.app.name}</span>
              <span className={cn('text-[8px] font-mono px-1.5 py-0.5 rounded ring-1 shrink-0', view.local ? 'bg-olympus-green/10 text-olympus-green ring-olympus-green/25' : 'bg-olympus-amber-soft/10 text-olympus-amber-soft ring-olympus-amber-soft/25')}>
                {view.local ? `vendored${vendor[view.app.id]?.version ? ` v${vendor[view.app.id].version}` : ''} · no login` : 'live web · their site'}
              </span>
              <div className="ml-auto flex items-center gap-1.5">
                {vendor[view.app.id]?.nativeInstalled ? (
                  <button onClick={() => launchNative(view.app)} className="flex items-center gap-1 text-[9px] font-mono px-1.5 py-0.5 rounded bg-olympus-purple/10 text-olympus-purple ring-1 ring-olympus-purple/25 hover:bg-olympus-purple/20 shrink-0">
                    <Play size={9} /> native window
                  </button>
                ) : (view.app.id !== 'artcraft-studio') && (
                  <button onClick={() => install(view.app, 'native')} className="flex items-center gap-1 text-[9px] font-mono px-1.5 py-0.5 rounded bg-olympus-purple/10 text-olympus-purple ring-1 ring-olympus-purple/25 hover:bg-olympus-purple/20 shrink-0">
                    <MonitorUp size={9} /> install native
                  </button>
                )}
                {vendor[view.app.id]?.updateAvailable && (
                  <button onClick={() => install(view.app, 'web')} className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-olympus-amber-soft/10 text-olympus-amber-soft ring-1 ring-olympus-amber-soft/25 hover:bg-olympus-amber-soft/20 shrink-0">
                    update to latest → v{vendor[view.app.id].latestVersion}
                  </button>
                )}
                <a href={view.app.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-[9px] font-mono text-olympus-text-dim hover:text-olympus-gold px-1.5 shrink-0">
                  <ExternalLink size={10} /> open externally
                </a>
              </div>
            </div>
            {/* The embed — the vendored build from OUR origin (or the honest
                live fallback; never a dead frame). */}
            {view.local ? (
              <iframe
                src={view.src}
                className="flex-1 w-full bg-white"
                data-tip={view.app.name}
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads allow-modals"
              />
            ) : view.probe === null ? (
              <div className="flex-1 flex items-center justify-center text-olympus-text-dim text-xs font-mono">
                probing {view.app.name}…
              </div>
            ) : view.probe.frameable ? (
              <iframe
                src={view.src}
                className="flex-1 w-full bg-white"
                data-tip={view.app.name}
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads allow-modals"
              />
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center gap-2 text-center p-8">
                <X size={22} className="text-olympus-amber-soft/60" />
                <p className="text-olympus-text text-xs font-mono">{view.app.name} {view.probe.ok ? 'blocks embedding (an upstream frame policy)' : 'is unreachable right now'}</p>
                <p className="text-olympus-text-dim text-[10px] font-mono max-w-md">
                  The app stays in the catalog — download the vendored build above, or open it
                  externally; the agents drive it via the olympus-craft MCP.
                </p>
                <a href={view.app.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-[10px] font-mono px-2.5 py-1.5 rounded bg-olympus-gold/15 text-olympus-gold ring-1 ring-olympus-gold/30 hover:bg-olympus-gold/25">
                  <ExternalLink size={10} /> open {view.app.name} externally
                </a>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * v0.0.34 — a reference card showing the COMPONENT, not the vendor page.
 *
 * The whole 220px stage is a native, interactive study (category-specific
 * canvas renderer). Every control lives BELOW the stage in OLYMPUS chrome:
 * the variations are OLYMPUS buttons, and use / queue / details sit in the
 * footer. No iframe, no login banner, no site chrome — and all visible cards
 * animate at once, so the grid can be scanned without hovering.
 */
function ReferenceCard({
  reference,
  onOpen,
  onUse,
  onQueue,
}: {
  reference: UiRef;
  onOpen: () => void;
  onUse: () => void;
  onQueue: () => void;
}) {
  const language = useLanguage();
  const spec = previewFor(reference);
  const [variant, setVariant] = useState(spec.variants[0]);
  return (
    <div
      className="rounded-lg bg-olympus-card border border-olympus-gold/10 hover:border-olympus-gold/40 transition-colors text-left group overflow-hidden"
      style={{ contentVisibility: 'auto', containIntrinsicSize: '360px' }}
    >
      <div className="relative h-[220px] w-full overflow-hidden">
        <ReferencePreview referenceId={reference.id} label={reference.name} variant={variant} kind={spec.kind} />
      </div>
      <div className="px-3 pt-2">
        <div className="flex items-center gap-1.5">
          <button onClick={onOpen} className="text-[12px] font-mono font-semibold text-olympus-text truncate hover:text-olympus-gold text-left">{reference.name}</button>
          {!reference.free && <span className="text-[7px] font-mono px-1 rounded bg-olympus-amber-soft/10 text-olympus-amber-soft ring-1 ring-olympus-amber-soft/25 shrink-0 uppercase">premium</span>}
          <span className="ml-auto text-[7px] font-mono text-olympus-cyan/70 uppercase tracking-wide shrink-0">{t('common.liveStudy', language)}</span>
        </div>
        <div className="text-[8px] font-mono text-olympus-cyan/80 uppercase tracking-wide mt-0.5">{reference.library} · {reference.category}</div>
        <p className="text-[10px] font-mono text-olympus-text-dim mt-1 leading-relaxed line-clamp-2">{reference.what}</p>
      </div>
      <div className="flex items-center gap-1 flex-wrap px-3 pt-1.5">
        <span className="text-[7px] font-mono uppercase tracking-wide text-olympus-text-dim">{t('common.variation', language)}</span>
        {spec.variants.map((v) => (
          <button
            key={v}
            onClick={() => setVariant(v)}
            aria-pressed={variant === v}
            className={cn(
              'text-[8px] font-mono px-1.5 py-0.5 rounded-full border transition-colors',
              variant === v
                ? 'border-olympus-gold/60 bg-olympus-gold/15 text-olympus-gold'
                : 'border-olympus-gold/15 text-olympus-text-dim hover:text-olympus-text',
            )}
          >{v}</button>
        ))}
      </div>
      <div className="flex items-center gap-1 px-3 pb-2 pt-1.5">
        <button onClick={onUse} data-action="reference-use" className="flex items-center gap-1 text-[10px] font-mono px-3 py-1.5 rounded bg-olympus-gold/15 text-olympus-gold ring-1 ring-olympus-gold/30 hover:bg-olympus-gold/25">{t('common.use', language)}</button>
        <button onClick={onQueue} data-tip={t('menu.queueTerminal', language)} className="flex items-center gap-1 text-[10px] font-mono px-3 py-1.5 rounded bg-olympus-cyan/10 text-olympus-cyan ring-1 ring-olympus-cyan/25 hover:bg-olympus-cyan/20">{t('common.queue', language)}</button>
        <button onClick={onOpen} data-tip={t('menu.openDetails', language)} aria-label={`${t('menu.openDetails', language)}: ${reference.name}`} className="ml-auto text-olympus-text-dim hover:text-olympus-gold p-1.5 rounded hover:bg-olympus-gold/10"><Maximize2 size={12} /></button>
      </div>
    </div>
  );
}
