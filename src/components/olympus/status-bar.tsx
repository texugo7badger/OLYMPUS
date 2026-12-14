/**
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

'use client';

import { Component, useEffect, useState, type ReactNode } from 'react';
import { useOlympus } from '@/lib/olympus-store';
import {
 Wifi, WifiOff, Key,
 Minus, Square, X, Copy, PanelLeftClose, PanelLeftOpen,
 Sparkles as StudioIcon, Mic, Smartphone, Gem, Ellipsis,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';

class StudioBoundary extends Component<{ children: ReactNode; onClose: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) {
      return (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/70 p-6" role="dialog" aria-modal="true">
          <div className="max-w-md rounded-xl border border-olympus-red/30 bg-olympus-panel p-5 text-center">
            <p className="text-sm font-mono text-olympus-red">Creative mode failed to render.</p>
            <p className="mt-2 text-[10px] font-mono text-olympus-text-dim">The rest of OLYMPUS is unaffected. Close and retry; the terminal shows the exact error.</p>
            <button onClick={this.props.onClose} className="mt-4 rounded border border-olympus-gold/30 bg-olympus-gold/10 px-3 py-1.5 text-[10px] font-mono text-olympus-gold">close</button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const CompactBrainButton = dynamic(() => import('./compact-brain-button'), { ssr: false });
const ProjectSwitcher = dynamic(() => import('./project-switcher'), { ssr: false });
const ApiConfigDialog = dynamic(() => import('./api-config-dialog'), { ssr: false });
const SupportButton = dynamic(() => import('./support-button'), { ssr: false });
const MobilePairDialog = dynamic(() => import('./mobile-pair-dialog'), { ssr: false });
import { cn } from '@/lib/utils';
import OlympusTooltip from './olympus-tooltip';
import { useDocVisible } from '@/lib/use-doc-visible';
import ThemedLogo from './themed-logo';
import NotificationCenter from './notification-center';
import FollowAgent from './follow-agent';
import ImmersivePanel from './immersive-panel';
import StatusCostChip from './status-cost-chip';
import { useLanguage, t } from '@/lib/i18n';



/* ------------------------------------------------------------------ */
/* StatusBar (top bar, 28px). */
/* Window controls on the far left after the OLYMPUS logo. */
/* The entire bar is the drag region; interactive children opt out. */
/* macOS: 80px left padding for native traffic lights. */
/* Windows production: native titleBarOverlay handles controls. */
/* Linux + dev mode: custom controls rendered on the left. */
/* ------------------------------------------------------------------ */

function shouldShowCustomWindowControls(): boolean {
 	if (typeof window === 'undefined') return false;
 	// v0.1.1 — the window API is the truth. The old `isElectron()` gate hid
 	// the controls when the preload handshake raced the first render.
 	if (!window.olympus?.window) return false;
 	// process.platform is not available in sandboxed Electron renderer.
 	// Use preload-provided getOsInfo() instead, with try/catch for safety.
 	try {
 const osInfo = window.olympus?.getOsInfo?.();
 if (osInfo?.platform === 'darwin') return false;
 } catch {
 // If getOsInfo throws (preload not ready, IPC failed), assume non-mac
 // so window controls are shown — safer than hiding them.
 }
 return true;
}



export default function StatusBar() {
  const language = useLanguage();
  const router = useRouter();
  const sseConnected = useOlympus(s => s.sseConnected);
  const eventsCount = useOlympus(s => s.events.length);
  const focusMode = useOlympus(s => s.focusMode);
  const toggleFocusMode = useOlympus(s => s.toggleFocusMode);
  const [studio, setStudio] = useState(false);
  const [mobilePair, setMobilePair] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [apiConfigOpen, setApiConfigOpen] = useState(false);
  const [apiConfigsCount, setApiConfigsCount] = useState(0);
  const [winWidth, setWinWidth] = useState<number>(typeof window !== 'undefined' ? window.innerWidth : 1920);
  const [isMaximized, setIsMaximized] = useState(false);
  const [isElectron, setIsElectron] = useState(false);
  const [isMac, setIsMac] = useState(false);

  useEffect(() => {
    setIsElectron(!!window.olympus?.isElectron?.());
    try { setIsMac(window.olympus?.getOsInfo?.()?.platform === 'darwin'); } catch { setIsMac(false); }
    if (window.olympus?.window?.isMaximized) setIsMaximized(window.olympus.window.isMaximized());
    if (window.olympus?.window?.onMaximizeChange) window.olympus.window.onMaximizeChange(setIsMaximized);
    return () => { window.olympus?.window?.offMaximizeChange?.(); };
  }, []);

  useEffect(() => {
    const onResize = () => setWinWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    fetch('/api/olympus/api-configs', { cache: 'no-store' }).then(r => r.json()).then(d => {
      setApiConfigsCount(Object.values(d.configs || {}).filter(Boolean).length);
    }).catch(() => {});
  }, [apiConfigOpen]);

  const hideProject = winWidth < 900;
  const hideVersion = winWidth < 1100;
  const hideSseText = winWidth < 1240;
  const hideApiText = winWidth < 1180;
  const showCost = winWidth >= 760;
  const costCompact = winWidth < 1700;
  const costIconOnly = winWidth < 1050;
  const showCustomWindowControls = shouldShowCustomWindowControls();

  return (
    <div
      data-drag-region
      className="relative h-7 shrink-0 overflow-visible bg-olympus-panel border-b border-olympus-gold/10 flex items-center justify-between gap-2 px-3 text-[11px] font-mono text-olympus-text-dim select-none"
      style={{ WebkitAppRegion: 'drag', paddingLeft: isMac && isElectron ? 80 : 12 } as React.CSSProperties}
    >
      <div className="flex flex-1 items-center gap-3 min-w-0" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
        <div className="flex items-center gap-1.5 text-olympus-gold font-semibold shrink-0">
          <ThemedLogo iconId="classic" size={20} />
          <span>OLYMPUS</span>
          {!hideVersion && (
            <span className="text-olympus-text-dim font-normal" data-tip="OLYMPUS version">
              v{(typeof window !== 'undefined' && (window as any).__OLYMPUS_VERSION__) || '0.1.44'}
            </span>
          )}
        </div>

        <button
          onClick={toggleFocusMode}
          aria-label={focusMode ? 'Expand left dashboard' : 'Collapse left dashboard'}
          className={cn(
            'flex items-center justify-center w-6 h-5 rounded transition-colors shrink-0',
            focusMode ? 'text-olympus-gold bg-olympus-gold/10 hover:bg-olympus-gold/20' : 'text-olympus-text-dim hover:text-olympus-gold hover:bg-olympus-gold/10',
          )}
        >
          {focusMode ? <PanelLeftOpen size={12} /> : <PanelLeftClose size={12} />}
        </button>

        <NotificationCenter />
        <RunStatePill />
        {!hideProject && <ProjectSwitcher />}

        <div className="relative">
          <button
            type="button"
            onClick={() => setMoreOpen(v => !v)}
            aria-label="More tools"
            aria-expanded={moreOpen}
            title="More tools"
            className={cn(
              'flex items-center justify-center w-6 h-5 rounded transition-colors shrink-0',
              moreOpen ? 'text-olympus-gold bg-olympus-gold/10' : 'text-olympus-text-dim hover:text-olympus-gold hover:bg-olympus-gold/10',
            )}
          >
            <Ellipsis size={13} />
          </button>
          {moreOpen && (
            <>
              <div className="fixed inset-0 z-40" aria-hidden onClick={() => setMoreOpen(false)} />
              <div role="menu" aria-label="More tools" className="absolute left-0 top-6 z-50 w-64 rounded-xl border border-olympus-gold/15 bg-olympus-panel p-1.5 shadow-2xl">
                <div className="flex items-center gap-1 px-1.5 py-1"><CompactBrainButton /></div>
                <div className="flex items-center gap-1 px-1.5 py-1"><FollowAgent /></div>
                <button
                  onClick={() => { setStudio(true); setMoreOpen(false); }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[11px] font-mono text-left text-olympus-text-dim hover:text-olympus-text hover:bg-olympus-gold/5"
                >
                  <StudioIcon size={14} /> {t('status.artStudio', language)} <Mic size={11} className="ml-auto text-olympus-cyan" />
                </button>
                <button
                  onClick={() => { setMobilePair(true); setMoreOpen(false); }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[11px] font-mono text-left text-olympus-text-dim hover:text-olympus-text hover:bg-olympus-gold/5"
                >
                  <Smartphone size={14} /> {t('status.mobilePair', language)}
                </button>
                <button
                  onClick={() => { router.push('/talent'); setMoreOpen(false); }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[11px] font-mono text-left text-olympus-text-dim hover:text-olympus-text hover:bg-olympus-gold/5"
                >
                  <Gem size={14} /> {t('status.talent', language)}
                </button>
                <button
                  onClick={async () => {
                    try {
                      const r = await fetch('/api/olympus/diagnostic', { cache: 'no-store' });
                      if (!r.ok) throw new Error(`HTTP ${r.status}`);
                      const d = await r.json();
                      await navigator.clipboard.writeText(JSON.stringify(d, null, 2));
                    } catch (e) { console.warn('diagnostic copy failed:', e); }
                    setMoreOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[11px] font-mono text-left text-olympus-text-dim hover:text-olympus-text hover:bg-olympus-gold/5"
                >
                  <Key size={14} /> Diagnostic bundle
                </button>
                <button
                  onClick={() => { window.dispatchEvent(new CustomEvent('olympus:open-patch-notes')); setMoreOpen(false); }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[11px] font-mono text-left text-olympus-text-dim hover:text-olympus-text hover:bg-olympus-gold/5"
                >
                  <ScrollTextIcon /> {t('surface.patchNotes', language)}
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="flex min-w-0 shrink-0 items-center gap-3" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
        {showCost && (
          <>
            <StatusCostChip compact={costCompact} iconOnly={costIconOnly} />
            <div className="w-px h-3 bg-olympus-gold/15" />
          </>
        )}
        <div className="flex items-center gap-1.5">
          {sseConnected ? <Wifi size={12} className="text-olympus-green" /> : <WifiOff size={12} className="text-olympus-text-dim" />}
          <span className={sseConnected ? 'text-olympus-green' : 'text-olympus-text-dim'}>
            {hideSseText ? 'SSE' : t(sseConnected ? 'status.sseLive' : 'status.sseOffline', language)} · {eventsCount}
          </span>
        </div>
        <div className="w-px h-3 bg-olympus-gold/15" />
        <button
          onClick={() => setApiConfigOpen(true)}
          aria-label={`Configure API keys — ${apiConfigsCount} configured`}
          className="flex items-center gap-1.5 px-2 py-0.5 rounded hover:bg-olympus-gold/10 transition-colors"
        >
          <Key size={11} className={apiConfigsCount > 0 ? 'text-olympus-green' : 'text-olympus-gold'} />
          <span className={cn('text-[10px]', apiConfigsCount > 0 ? 'text-olympus-green' : 'text-olympus-gold')}>
            {hideApiText ? '' : `${apiConfigsCount} ${t('status.apis', language)}`}
          </span>
        </button>
        <ApiConfigDialog open={apiConfigOpen} onClose={() => setApiConfigOpen(false)} />
        <div className="w-px h-3 bg-olympus-gold/15" />
        <SupportButton />

        {showCustomWindowControls && (
          <>
            <div className="w-px h-3 bg-olympus-gold/15 mx-1" />
            <div className="flex items-center gap-0.5 shrink-0">
              <button onClick={() => window.olympus?.window?.minimize()} aria-label={t('window.minimize', language)} className="w-6 h-5 flex items-center justify-center text-olympus-text-dim hover:bg-olympus-gold/15 hover:text-olympus-gold transition-colors rounded">
                <Minus size={12} strokeWidth={1.75} />
              </button>
              <button onClick={async () => { await window.olympus?.window?.maximizeToggle(); }} aria-label={t(isMaximized ? 'window.restore' : 'window.maximize', language)} className="w-6 h-5 flex items-center justify-center text-olympus-text-dim hover:bg-olympus-gold/15 hover:text-olympus-gold transition-colors rounded">
                {isMaximized ? <Copy size={10} strokeWidth={1.75} /> : <Square size={10} strokeWidth={1.75} />}
              </button>
              <button onClick={() => window.olympus?.window?.close()} aria-label={t('window.close', language)} className="w-6 h-5 flex items-center justify-center text-olympus-text-dim hover:bg-olympus-red/30 hover:text-olympus-red transition-colors rounded">
                <X size={12} strokeWidth={1.75} />
              </button>
            </div>
          </>
        )}
      </div>
      {studio && <StudioBoundary onClose={() => setStudio(false)}><ImmersivePanel onClose={() => setStudio(false)} /></StudioBoundary>}
      {mobilePair && <MobilePairDialog onClose={() => setMobilePair(false)} />}
    </div>
  );
}

function ScrollTextIcon() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M10 7h6M10 11h6M10 15h4"/></svg>;
}

/* ------------------------------------------------------------------ */
/* RunStatePill — "RUNNING / PARKED / IDLE / UNVERIFIED" with evidence. */
/* ------------------------------------------------------------------ */
/* The 2026-10-24 specimen: the user could never tell whether the machine
   was working. The god-icon strip answers from the activity feed (a
   3-minute window), so a healthy 8-minute hop read as idle and five
   concurrent walkers read as one confused god.

   This pill answers from /api/olympus/run-state, which is built on PROCESS
   evidence (the walk lock's pid + heartbeat, the hop state on disk) — the
   #105 law applied to liveness: no probe, no claim. A `disk-only` answer
   renders the literal refusal, never a green dot. */
function RunStatePill() {
 const language = useLanguage();
 const docVisible = useDocVisible();
 const [state, setState] = useState<{
  verdict: 'RUNNING' | 'PLANNING' | 'PARKED' | 'IDLE' | 'UNVERIFIED';
  line: string;
  evidence: string;
  blockedCount: number;
  blockedLanes: Array<{ lane: string; status: string; error?: string | null; retryUntil?: number | null }>;
  god: string | null;
  model: string | null;
  hopId: string | null;
  elapsedLabel: string | null;
 } | null>(null);

 useEffect(() => {
  if (!docVisible) return;
  let cancelled = false;
  const tick = async () => {
   try {
    const res = await fetch('/api/olympus/run-state', { cache: 'no-store' });
    if (!res.ok) return;
    const d = await res.json();
    if (cancelled) return;
    setState({
     verdict: d.verdict,
     line: d.line,
     evidence: d.evidence,
     blockedCount: d?.laneHealth?.blockedCount ?? 0,
   blockedLanes: Array.isArray(d?.laneHealth?.blockedLanes) ? d.laneHealth.blockedLanes : [],
     god: d?.provenance?.god ?? null,
     model: d?.provenance?.model ?? null,
     hopId: d?.provenance?.hopId ?? null,
     elapsedLabel: d?.provenance?.elapsedLabel ?? null,
    });
   } catch { /* a dead API never breaks the status bar */ }
  };
  tick();
  // 10s: fast enough that a park/start is felt, slow enough to stay free.
  const iv = setInterval(tick, 10_000);
  return () => { cancelled = true; clearInterval(iv); };
 }, [docVisible]);

 if (!state) return null;

 const tone =
  state.verdict === 'RUNNING' ? 'text-olympus-green'
  : state.verdict === 'PLANNING' ? 'text-olympus-gold'
  : state.verdict === 'PARKED' ? 'text-olympus-red'
  : state.verdict === 'UNVERIFIED' ? 'text-olympus-gold'
  : 'text-olympus-text-dim';
 const dot =
  state.verdict === 'RUNNING' ? 'bg-olympus-green animate-pulse'
  : state.verdict === 'PLANNING' ? 'bg-olympus-gold animate-pulse'
  : state.verdict === 'PARKED' ? 'bg-olympus-red'
  : state.verdict === 'UNVERIFIED' ? 'bg-olympus-gold'
  : 'bg-olympus-text-dim/50';

 return (
  <span
   className={cn('flex items-center gap-1 shrink-0 text-[10px] font-mono', tone)}
   data-tip={`${state.line}\n\nevidence: ${state.evidence}${state.blockedCount ? `\n\n${state.blockedCount} dead model lane(s):\n${state.blockedLanes.map((l) => `• ${l.lane} — ${l.status}${l.retryUntil ? ` until ${new Date(l.retryUntil).toLocaleTimeString()}` : ''}`).join('\n')}\n\nClick to open Settings → LLM Strategy and retry a lane.` : ''}`}
  >
   <span className={cn('w-1.5 h-1.5 rounded-full', dot)} />
   <span className="hidden xl:inline">{t(`runstate.${state.verdict.toLowerCase()}`, language)}</span>
   {state.verdict === 'RUNNING' && (state.god || state.model) && (
    <span className="hidden 2xl:inline text-olympus-text-dim">
     · {[state.god, state.model, state.hopId, state.elapsedLabel].filter(Boolean).join(' · ')}
    </span>
   )}
   {state.blockedCount > 0 && (
    <OlympusTooltip
      content={`${state.blockedCount} dead model lane(s) (quota/route/key): ${state.blockedLanes.map((l) => `${l.lane} (${l.status})`).join(', ')} — click to inspect and retry`}
      side="bottom"
      delay={150}
    >
      <button
        type="button"
        onClick={() => {
          useOlympus.getState().setLeftPane('provider-settings');
        }}
        className="text-olympus-red/90 hover:text-olympus-red font-bold cursor-pointer transition-colors"
        aria-label={`${state.blockedCount} dead model lanes — open LLM Strategy`}
      >
        ⚠
      </button>
    </OlympusTooltip>
   )}
  </span>
 );
}
