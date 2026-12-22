/**
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

'use client';

/**
 * Custom Frames — URL-only.
 *
 * The Frames tab is exclusively for adding custom URL frames (websites,
 * dashboards, docs, etc.). The old VSCodium and OpenCode TUI built-in
 * presets were removed — code editing now happens in the user's
 * external editor (Zed, VSCode, VSCodium, Cursor, etc.) launched from
 * the Editor Bridge tab, and the OpenCode TUI is accessible via the
 * Terminal tab's mode toggle + the IDE's TerminalTabs.
 *
 * Features:
 * - Add any HTTPS or localhost HTTP URL as a frame
 * - Frames persist to ~/.olympus/user-frames.json
 * - Each frame renders as a <webview> (Electron) that bypasses
 * X-Frame-Options and CSP frame-ancestors natively
 * - Manage frames (rename, delete) via the Manage dialog
 * - Favicons fetched from DuckDuckGo's privacy-friendly service
 */

import { useLanguage, t } from '@/lib/i18n';
import { useEffect, useRef, useState, useCallback, useMemo, createElement } from 'react';
import {
 ExternalLink, Plus, RefreshCw, Globe, Trash2, Settings,
 Loader2, AlertCircle, type LucideIcon,
} from 'lucide-react';
import {
 Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { isValidFrameUrl, defaultSandboxFor } from '@/lib/custom-frames-engine';
import { parseGoConsoleText } from '@/lib/go-console-read';
import { parseChatGptUsageText } from '@/lib/chatgpt-usage-read';
import OlympusTooltip from './olympus-tooltip';
import { useDocVisible } from '@/lib/use-doc-visible';
import { useWebviewPowerMode } from '@/lib/webview-power';

function faviconFor(url: string | undefined | null): string | null {
 if (!url) return null;
 try {
 const u = new URL(url);
 if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
 return `https://icons.duckduckgo.com/ip3/${u.hostname}.ico`;
 } catch {
 return null;
 }
}

interface Frame {
 id: string;
 displayName: string;
 url: string;
 Icon?: LucideIcon;
 sandbox: string;
 custom?: boolean;
}

interface UserFrameDTO {
 id: string;
 displayName: string;
 url: string;
 sandbox: string;
 custom: true;
 createdAt: string;
}

const STORAGE_KEY = 'olympus-custom-frames';
const DISABLED_KEY = 'olympus-custom-frames-disabled';

function loadDisabledIds(): Set<string> {
 if (typeof window === 'undefined') return new Set();
 try {
 const r = localStorage.getItem(DISABLED_KEY);
 return r ? new Set(JSON.parse(r)) : new Set();
 } catch { return new Set(); }
}

function saveDisabledIds(ids: Set<string>) {
 if (typeof window === 'undefined') return;
 try { localStorage.setItem(DISABLED_KEY, JSON.stringify([...ids])); } catch {}
}

function loadFromStorage(): UserFrameDTO[] {
 if (typeof window === 'undefined') return [];
 try {
 const r = localStorage.getItem(STORAGE_KEY);
 return r ? JSON.parse(r) : [];
 } catch { return []; }
}

function saveToStorage(f: UserFrameDTO[]) {
 if (typeof window === 'undefined') return;
 try { localStorage.setItem(STORAGE_KEY, JSON.stringify(f)); } catch {}
}

export default function CustomFrames() {
  const language = useLanguage();
 const [customFrames, setCustomFrames] = useState<Frame[]>([]);
 const [active, setActive] = useState<Frame | null>(null);
 const [refreshKey, setRefreshKey] = useState(0);
 const [addOpen, setAddOpen] = useState(false);
 const [manageOpen, setManageOpen] = useState(false);
 const [disabledIds, setDisabledIds] = useState<Set<string>>(loadDisabledIds());
 const [mountedIds, setMountedIds] = useState<Set<string>>(new Set());
 const [addFrameError, setAddFrameError] = useState<string | null>(null);

 useEffect(() => {
 // Load user frames from localStorage first (instant), then sync with server.
 setCustomFrames(loadFromStorage().map(f => ({
 id: f.id, displayName: f.displayName, url: f.url, sandbox: f.sandbox, custom: true,
 })));
 fetch('/api/olympus/user-frames')
 .then(r => r.json())
 .then(d => {
 if (d.frames && Array.isArray(d.frames)) {
 const frames: Frame[] = d.frames.map((f: UserFrameDTO) => ({
 id: f.id, displayName: f.displayName, url: f.url, sandbox: f.sandbox, custom: true,
 }));
 setCustomFrames(frames);
 saveToStorage(d.frames);
 }
 })
 .catch(() => {});
 }, []);

 // Auto-select the first enabled frame on mount.
 const enabledFrames = customFrames.filter(f => !disabledIds.has(f.id));
 useEffect(() => {
 if (!active && enabledFrames.length > 0) {
 setActive(enabledFrames[0]);
 setMountedIds(new Set([enabledFrames[0].id]));
 }
 }, [enabledFrames, active]);

 const toggleFrame = useCallback((id: string) => {
 setDisabledIds(prev => {
 const next = new Set<string>(prev);
 if (next.has(id)) next.delete(id);
 else next.add(id);
 saveDisabledIds(next);
 return next;
 });
 }, []);

 const handleSelectFrame = useCallback((f: Frame) => {
 setActive(f);
 setMountedIds(p => {
 if (p.has(f.id)) return p;
 const n = new Set(p);
 n.add(f.id);
 return n;
 });
 }, []);

 const handleAddFrame = async (f: { displayName: string; url: string; sandbox: string }) => {
 try {
 const r = await fetch('/api/olympus/user-frames', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({ action: 'add', displayName: f.displayName, url: f.url, sandbox: f.sandbox }),
 });
 if (!r.ok) {
 const d = await r.json().catch(() => ({}));
 throw new Error(d.error || `HTTP ${r.status}`);
 }
 const d = await r.json();
 if (d.frame) {
 const nf: Frame = {
 id: d.frame.id, displayName: d.frame.displayName,
 url: d.frame.url, sandbox: d.frame.sandbox, custom: true,
 };
 setCustomFrames(p => [...p, nf]);
 handleSelectFrame(nf);
 setAddOpen(false);
 }
 } catch (e: any) {
 setAddFrameError(e.message || 'Failed to add frame');
 }
 };

 const handleDeleteFrame = async (id: string) => {
 try {
 await fetch('/api/olympus/user-frames', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({ action: 'delete', id }),
 });
 } catch {}
 setCustomFrames(p => {
 const u = p.filter(f => f.id !== id);
 saveToStorage(u.map(x => ({
 id: x.id, displayName: x.displayName, url: x.url, sandbox: x.sandbox,
 custom: true, createdAt: new Date().toISOString(),
 })));
 return u;
 });
 setMountedIds(p => { const n = new Set(p); n.delete(id); return n; });
 if (active?.id === id) {
 setActive(customFrames.find(f => f.id !== id) || null);
 }
 };

 return (
 <div className="w-full h-full flex bg-olympus-bg">
 {/* Sidebar -- frame list */}
 <div className="w-48 shrink-0 border-r border-olympus-gold/10 bg-olympus-panel overflow-y-auto custom-scroll">
 <div className="px-3 py-2 text-[10px] font-semibold text-olympus-text-dim uppercase tracking-wide sticky top-0 bg-olympus-panel border-b border-olympus-gold/10 flex items-center justify-between z-10">
 <span>{t('menu.customFramesTitle', language)}</span>
 <div className="flex items-center gap-1.5">
 <OlympusTooltip content="Manage frames" side="bottom">
 <button onClick={() => setManageOpen(true)} className="text-olympus-text-dim hover:text-olympus-gold transition-colors">
 <Settings size={11} />
 </button>
 </OlympusTooltip>
 <OlympusTooltip content="Add custom frame by URL" side="bottom">
 <button onClick={() => { setAddOpen(true); setAddFrameError(null); }} className="text-olympus-gold hover:text-olympus-gold/80 transition-colors">
 <Plus size={11} />
 </button>
 </OlympusTooltip>
 </div>
 </div>
 <div className="py-1">
 {enabledFrames.length === 0 ? (
 <div className="px-3 py-4 text-center">
 <Globe size={18} className="text-olympus-text-dim mx-auto mb-2" />
 <p className="text-[10px] text-olympus-text-dim font-mono leading-relaxed">
 No frames yet.<br />Click + to add a URL.
 </p>
 </div>
 ) : (
 enabledFrames.map(f => (
 <FrameListItem
 key={f.id}
 frame={f}
 active={active?.id === f.id}
 onClick={() => handleSelectFrame(f)}
 onDelete={() => handleDeleteFrame(f.id)}
 />
 ))
 )}
 </div>
 <div className="px-3 py-2 mt-2 border-t border-olympus-gold/10 text-[9px] text-olympus-text-dim font-mono leading-relaxed">
 {enabledFrames.length} active · {customFrames.length - enabledFrames.length} disabled · {customFrames.length} total.
 </div>
 </div>

 {/* Main area -- active frame webview */}
 <div className="flex-1 min-w-0 relative">
 {active && mountedIds.has(active.id) && (
 <div className="absolute inset-0">
 <FrameView
 key={active.id + refreshKey}
 frame={active}
 onRefresh={() => setRefreshKey(k => k + 1)}
 />
 </div>
 )}
 {!active && (
 <div className="absolute inset-0 flex flex-col items-center justify-center text-olympus-text-dim gap-3">
 <Globe size={32} className="text-olympus-gold/40" />
 <p className="text-xs font-mono">{t('menu.noFrameSelected', language)}</p>
 <button
 onClick={() => { setAddOpen(true); setAddFrameError(null); }}
 className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-olympus-gold/20 text-olympus-gold hover:bg-olympus-gold/30 text-[11px] font-mono"
 >
 <Plus size={12} /> Add a frame
 </button>
 </div>
 )}
 </div>

 <AddFrameDialog
 open={addOpen}
 onOpenChange={(b) => { setAddOpen(b); if (b) setAddFrameError(null); }}
 onAdd={handleAddFrame}
 externalError={addFrameError}
 />
 <ManageFramesDialog
 open={manageOpen}
 onOpenChange={setManageOpen}
 frames={customFrames}
 disabledIds={disabledIds}
 onToggle={toggleFrame}
 onDelete={handleDeleteFrame}
 />
 </div>
 );
}

function FrameListItem({ frame, active, onClick, onDelete }: {
 frame: Frame; active: boolean; onClick: () => void; onDelete: () => void;
}) {
 const language = useLanguage();
 const [faviconFailed, setFaviconFailed] = useState(false);
 const faviconUrl = !faviconFailed ? faviconFor(frame.url) : null;

 return (
 <div
 className={cn(
 'group w-full flex items-center gap-2 px-3 py-1.5 text-[11px] font-mono hover:bg-olympus-gold/5 transition-colors ',
 active && 'bg-olympus-gold/10 text-olympus-gold',
 )}
 onClick={onClick}
 >
 {faviconUrl ? (
 <img
 src={faviconUrl}
 alt=""
 width={13}
 height={13}
 className="shrink-0 rounded-[2px] object-contain"
 onError={() => setFaviconFailed(true)}
 />
 ) : (
 <Globe size={13} className="shrink-0" />
 )}
 <span className="truncate flex-1">{frame.displayName}</span>
 <button
 onClick={(e) => { e.stopPropagation(); onDelete(); }}
 className="opacity-0 group-hover:opacity-100 text-olympus-text-dim hover:text-olympus-red transition-all"
 aria-label={t('menu.deleteFrame', language)}
 >
 <Trash2 size={11} />
 </button>
 </div>
 );
}

function FrameView({ frame, onRefresh }: { frame: Frame; onRefresh: () => void }) {
 const language = useLanguage();
 const ref = useRef<any>(null);
 const docVisible = useDocVisible();
 const powerMode = useWebviewPowerMode();
 const live = powerMode === 'all-live' || docVisible;
 const suspended = powerMode === 'dynamic' && !docVisible;
 const [syncStatus, setSyncStatus] = useState<string | null>(null);
 const [syncTick, setSyncTick] = useState(0);
 const [isolated, setIsolated] = useState(false);
 const isGoConsole = /opencode\.ai\/console/i.test(frame.url);
 const isChatGpt = /(?:^|\/\/)(?:chatgpt\.com|chat\.openai\.com)\//i.test(frame.url);

 // v0.1.12 — the GO console is a separate BrowserWindow when Electron is
 // available. Its renderer crash cannot reload or close the main window.
 useEffect(() => {
   setIsolated(typeof window !== 'undefined' && typeof window.olympus?.openGoConsole === 'function');
 }, []);

 // v0.0.97 — the console is already a trusted, authenticated webview. Read
 // its visible usage every 30s and anchor the GO graph to it. The parser is
 // pure; no credentials leave the webview. If the user logs out/close the
 // frame, the anchor goes stale and the burn guard pauses upgrades.
 useEffect(() => {
   if (!isGoConsole) return;
   let cancelled = false;
   let timer: ReturnType<typeof setInterval> | null = null;
   const sync = async () => {
     const w = ref.current;
     if (!w?.executeJavaScript || cancelled) return;
     try {
       const text = await w.executeJavaScript('document.body?.innerText || ""', true);
       const parsed = parseGoConsoleText(String(text || ''));
       if (!parsed) {
         if (!cancelled) setSyncStatus('login or usage not visible');
         return;
       }
       const response = await fetch('/api/olympus/go-usage/console', {
         method: 'POST',
         headers: { 'Content-Type': 'application/json' },
         body: JSON.stringify({
           plan: 'go-plus',
           monthlyPct: parsed.monthlyPct,
           h5Pct: parsed.h5Pct,
           weeklyPct: parsed.weeklyPct,
           resetAt: parsed.resetAt,
           rollingResetAt: parsed.rollingResetAt,
           weeklyResetAt: parsed.weeklyResetAt,
           source: 'browser',
         }),
       });
       const data = await response.json().catch(() => ({}));
       if (cancelled) return;
       if (!response.ok || !data?.ok) {
         setSyncStatus(String(data?.error || `sync HTTP ${response.status}`).slice(0, 90));
         return;
       }
       setSyncStatus(`synced ${parsed.monthlyPct}% / ${parsed.h5Pct}% / ${parsed.weeklyPct}%`);
       try { window.dispatchEvent(new CustomEvent('olympus:go-console-synced', { detail: parsed })); } catch { /* non-DOM */ }
     } catch (e: any) {
       if (!cancelled) setSyncStatus(String(e?.message || e).slice(0, 90));
     }
   };
   const start = () => {
     if (cancelled) return;
     void sync();
     if (timer) clearInterval(timer);
     timer = setInterval(() => { if (document.visibilityState !== 'hidden') void sync(); }, 30_000);
   };
   const el = ref.current;
   if (el) {
     el.addEventListener('dom-ready', start);
     try { if (el.getURL?.()) start(); } catch { /* not ready */ }
   }
   return () => {
     cancelled = true;
     if (timer) clearInterval(timer);
     el?.removeEventListener('dom-ready', start);
   };
 }, [isGoConsole, frame.url, syncTick]);

 // v0.2.10 — ChatGPT usage page: read only the visible 5h/month percentages
 // and store the browser anchor. No conversation text or credentials are sent.
 useEffect(() => {
  if (!isChatGpt) return;
  let cancelled = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  const sync = async () => {
   const w = ref.current;
   if (!w?.executeJavaScript || cancelled) return;
   try {
    const text = await w.executeJavaScript('document.body?.innerText || ""', true);
    const parsed = parseChatGptUsageText(String(text || ''));
    if (!parsed) {
     if (!cancelled) setSyncStatus('GPT usage not visible');
     return;
    }
    const response = await fetch('/api/olympus/chatgpt-usage/browser', {
     method: 'POST',
     headers: { 'Content-Type': 'application/json' },
     body: JSON.stringify(parsed),
    });
    const data = await response.json().catch(() => ({}));
    if (cancelled) return;
    if (!response.ok || !data?.ok) {
     setSyncStatus(String(data?.error || `sync HTTP ${response.status}`).slice(0, 90));
     return;
    }
    setSyncStatus(`GPT 5h ${parsed.h5UsedPct != null ? `${parsed.h5UsedPct}% used` : '—'} · month ${parsed.monthlyUsedPct != null ? `${parsed.monthlyUsedPct}% used` : '—'}`);
    try { window.dispatchEvent(new CustomEvent('olympus:chatgpt-usage-synced', { detail: parsed })); } catch { /* non-DOM */ }
   } catch (e: any) {
    if (!cancelled) setSyncStatus(String(e?.message || e).slice(0, 90));
   }
  };
  const start = () => {
   if (cancelled) return;
   void sync();
   if (timer) clearInterval(timer);
   timer = setInterval(() => { if (document.visibilityState !== 'hidden') void sync(); }, 30_000);
  };
  const el = ref.current;
  if (el) {
   el.addEventListener('dom-ready', start);
   try { if (el.getURL?.()) start(); } catch { /* not ready */ }
  }
  return () => {
   cancelled = true;
   if (timer) clearInterval(timer);
   el?.removeEventListener('dom-ready', start);
  };
 }, [isChatGpt, frame.url, syncTick]);

 if (isGoConsole && isolated) {
   return (
     <div className="w-full h-full flex flex-col items-center justify-center gap-4 bg-olympus-bg px-6 text-center">
       <div className="flex h-14 w-14 items-center justify-center rounded-full border border-olympus-gold/25 bg-olympus-gold/10">
         <Globe size={24} className="text-olympus-gold" />
       </div>
       <div className="max-w-md">
         <h3 className="text-sm font-mono text-olympus-text">{t('menu.goConsoleWindow', language)}</h3>
         <p className="mt-2 text-[10px] leading-relaxed text-olympus-text-dim font-mono">
           The authenticated console is isolated from the OLYMPUS renderer: a console crash cannot reload the app or interrupt a campaign.
           It syncs the monthly / rolling / weekly anchor every 30 seconds.
         </p>
       </div>
       <div className="flex flex-wrap items-center justify-center gap-2">
         <button
           onClick={() => { void window.olympus?.openGoConsole?.(frame.url); }}
           className="flex items-center gap-2 rounded-md border border-olympus-gold/30 bg-olympus-gold/15 px-4 py-2 text-[11px] font-mono text-olympus-gold hover:bg-olympus-gold/25 transition-colors"
         >
           <ExternalLink size={12} /> Open console window
         </button>
         <button
           onClick={() => window.olympus?.openExternal?.(frame.url)}
           className="flex items-center gap-2 rounded-md border border-olympus-gold/15 px-4 py-2 text-[11px] font-mono text-olympus-text-dim hover:text-olympus-gold transition-colors"
         >
           Open in browser
         </button>
       </div>
       <p className="text-[9px] font-mono text-olympus-text-dim/70">{syncStatus || 'The isolated window owns the login; the main app only reads the visible percentages.'}</p>
     </div>
   );
 }

 return (
 <div className="w-full h-full flex flex-col bg-olympus-bg">
 <div className="h-7 shrink-0 flex items-center gap-2 px-3 bg-olympus-panel border-b border-olympus-gold/10 text-[10px] font-mono text-olympus-text-dim">
 <Globe size={10} />
 <span className="truncate flex-1">{frame.url}</span>
 {(isGoConsole || isChatGpt) && (
   <>
     <span className="truncate max-w-[220px] text-[9px] text-olympus-green" data-tip={isChatGpt ? 'Visible ChatGPT usage (5h/month) — browser measurement' : t('menu.goConsoleAnchor', language)}>{syncStatus || (isChatGpt ? 'GPT sync…' : 'GO sync…')}</span>
     <button onClick={() => setSyncTick((n) => n + 1)} aria-label={t('menu.syncConsole', language)} className="text-olympus-text-dim hover:text-olympus-gold transition-colors">
       <RefreshCw size={10} />
     </button>
   </>
 )}
 <OlympusTooltip content="Open in system browser" side="bottom">
 <button
 onClick={() => window.olympus?.openExternal?.(frame.url)}
 className="text-olympus-text-dim hover:text-olympus-gold transition-colors"
 >
 <ExternalLink size={11} />
 </button>
 </OlympusTooltip>
 <OlympusTooltip content="Reload frame" side="bottom">
 <button onClick={onRefresh} className="text-olympus-text-dim hover:text-olympus-gold transition-colors">
 <RefreshCw size={11} />
 </button>
 </OlympusTooltip>
 </div>
 <div className="flex-1 min-h-0" data-frame-power={live ? 'live' : 'sleep'}>
 {suspended ? (
   <div className="flex h-full w-full items-center justify-center text-[10px] font-mono text-olympus-text-dim" data-frame-suspended="true">
     {t('settings.webviewDynamic', language)}
   </div>
 ) : (/* eslint-disable-next-line react-hooks/refs */
   createElement('webview', {
   ref,
   src: frame.url,
   title: frame.displayName,
   className: 'w-full h-full',
   style: { border: 'none' },
   sandbox: frame.sandbox,
   allowpopups: '',
   webpreferences: `contextIsolation=yes,sandbox=yes,backgroundThrottling=${live ? 'no' : 'yes'}`,
   })
 )}
 </div>
 </div>
 );
}

function AddFrameDialog({ open, onOpenChange, onAdd, externalError }: {
 open: boolean;
 onOpenChange: (b: boolean) => void;
 onAdd: (f: { displayName: string; url: string; sandbox: string }) => void;
 externalError: string | null;
}) {
 const language = useLanguage();
 const [displayName, setDisplayName] = useState('');
 const [url, setUrl] = useState('');
 const [error, setError] = useState<string | null>(null);

 useEffect(() => {
 if (open) { setDisplayName(''); setUrl(''); setError(externalError); }
 }, [open, externalError]);

 useEffect(() => { setError(externalError); }, [externalError]);

 const handleSubmit = () => {
 if (!displayName.trim()) { setError('Display name is required.'); return; }
 if (!url.trim()) { setError('URL is required.'); return; }
 if (!isValidFrameUrl(url)) { setError('URL must be http: or https: with a valid hostname.'); return; }
 onAdd({ displayName: displayName.trim(), url: url.trim(), sandbox: defaultSandboxFor(url) });
 };

 return (
 <Dialog open={open} onOpenChange={onOpenChange}>
 <DialogContent className="bg-olympus-panel border-olympus-gold/20 text-olympus-text max-w-md">
 <DialogHeader>
 <DialogTitle className="text-olympus-gold flex items-center gap-2">
 <Plus size={16} /> Add Custom Frame
 </DialogTitle>
 <DialogDescription className="text-olympus-text-dim">
 Add any website or localhost URL as an embedded frame.
 </DialogDescription>
 </DialogHeader>
 <div className="space-y-3 py-2">
 <div>
 <Label className="text-olympus-text-dim text-[10px] font-mono uppercase">{t('menu.displayName', language)}</Label>
 <Input
 value={displayName}
 onChange={e => setDisplayName(e.target.value)}
 placeholder="GitHub"
 className="bg-olympus-bg border-olympus-gold/20 text-olympus-text mt-1"
 autoFocus
 />
 </div>
 <div>
 <Label className="text-olympus-text-dim text-[10px] font-mono uppercase">URL</Label>
 <Input
 value={url}
 onChange={e => setUrl(e.target.value)}
 placeholder="https://github.com"
 className="bg-olympus-bg border-olympus-gold/20 text-olympus-text mt-1 font-mono text-[11px]"
 onKeyDown={e => { if (e.key === 'Enter') handleSubmit(); }}
 />
 </div>
 {error && (
 <div className="flex items-start gap-2 text-[10px] font-mono text-olympus-red bg-olympus-red/10 border border-olympus-red/20 rounded px-2 py-1.5">
 <AlertCircle size={11} className="shrink-0 mt-0.5" />
 <span>{error}</span>
 </div>
 )}
 </div>
 <DialogFooter>
 <Button variant="ghost" onClick={() => onOpenChange(false)} className="text-olympus-text-dim hover:text-olympus-text">
 Cancel
 </Button>
 <Button onClick={handleSubmit} className="bg-olympus-gold/20 text-olympus-gold hover:bg-olympus-gold/30 border-olympus-gold/30">
 Add Frame
 </Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>
 );
}

function ManageFramesDialog({ open, onOpenChange, frames, disabledIds, onToggle, onDelete }: {
 open: boolean;
 onOpenChange: (b: boolean) => void;
 frames: Frame[];
 disabledIds: Set<string>;
 onToggle: (id: string) => void;
 onDelete: (id: string) => void;
}) {
 const language = useLanguage();
 return (
 <Dialog open={open} onOpenChange={onOpenChange}>
 <DialogContent className="bg-olympus-panel border-olympus-gold/20 text-olympus-text max-w-md">
 <DialogHeader>
 <DialogTitle className="text-olympus-gold flex items-center gap-2">
 <Settings size={16} /> {t('menu.manageFrames', language)}
 </DialogTitle>
 <DialogDescription className="text-olympus-text-dim">
 Enable or disable your custom URL frames.
 </DialogDescription>
 </DialogHeader>
 <div className="space-y-1 py-2 max-h-[300px] overflow-y-auto custom-scroll">
 {frames.length === 0 ? (
 <div className="text-center py-6 text-[10px] font-mono text-olympus-text-dim">
 No custom frames to manage.
 </div>
 ) : (
 frames.map(f => {
 const enabled = !disabledIds.has(f.id);
 return (
 <div key={f.id} className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-olympus-gold/5 group">
 <Globe size={12} className={cn('shrink-0', enabled ? 'text-olympus-text-dim' : 'text-olympus-text-dim')} />
 <span className={cn('text-[11px] font-mono truncate flex-1', enabled ? 'text-olympus-text' : 'text-olympus-text-dim line-through')}>{f.displayName}</span>
 <span className="text-[9px] font-mono text-olympus-text-dim truncate max-w-[120px]">{f.url}</span>
 {/* Toggle switch */}
 <button
 onClick={() => onToggle(f.id)}
 className={cn(
 'relative w-8 h-4 rounded-full transition-colors shrink-0',
 enabled ? 'bg-olympus-gold/40' : 'bg-olympus-card',
 )}
 aria-label={enabled ? 'Disable frame' : 'Enable frame'}
 >
 <span
 className={cn(
 'absolute top-0.5 w-3 h-3 rounded-full transition-all',
 enabled ? 'left-4 bg-olympus-gold' : 'left-0.5 bg-olympus-text-dim',
 )}
 />
 </button>
 <button
 onClick={() => onDelete(f.id)}
 className="opacity-0 group-hover:opacity-100 text-olympus-text-dim hover:text-olympus-red transition-all shrink-0"
 aria-label={t('menu.deleteFrame', language)}
 >
 <Trash2 size={11} />
 </button>
 </div>
 );
 })
 )}
 </div>
 <DialogFooter>
 <Button variant="ghost" onClick={() => onOpenChange(false)} className="text-olympus-gold hover:bg-olympus-gold/10">
 Done
 </Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>
 );
}
