/**
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

'use client';

import { Component, useEffect, useState, type ReactNode } from 'react';
import { useOlympus } from '@/lib/olympus-store';
import {
 Wifi, WifiOff,
 Minus, Square, X, Copy,
 Sparkles, BookOpen, RefreshCw, Mic, Smartphone, Gem, Ellipsis, KeyRound, Boxes,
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

const ProjectSwitcher = dynamic(() => import('./project-switcher'), { ssr: false });
const SupportButton = dynamic(() => import('./support-button'), { ssr: false });
const MobilePairDialog = dynamic(() => import('./mobile-pair-dialog'), { ssr: false });
const ApiConfigDialog = dynamic(() => import('./api-config-dialog'), { ssr: false });
const ModelBuildDialog = dynamic(() => import('./model-build-dialog'), { ssr: false });
import { cn } from '@/lib/utils';
import OlympusTooltip from './olympus-tooltip';
import { useDocVisible } from '@/lib/use-doc-visible';
import ThemedLogo from './themed-logo';
import NotificationCenter from './notification-center';
import { GlobalPinnedButton } from './global-console';
import FollowAgent from './follow-agent';
import ImmersivePanel from './immersive-panel';
import StatusCostChip from './status-cost-chip';
import { useLanguage, t } from '@/lib/i18n';
import { useTheme } from '@/lib/theme-store';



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
  const [theme] = useTheme();
  const router = useRouter();
  const sseConnected = useOlympus(s => s.sseConnected);
  const eventsCount = useOlympus(s => s.events.length);
  const [studio, setStudio] = useState(false);
  const [mobilePair, setMobilePair] = useState(false);
  const [apiKeysOpen, setApiKeysOpen] = useState(false);
  const [buildOpen, setBuildOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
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
          <ThemedLogo iconId={theme.iconId} size={20} />
          <span>OLYMPUS</span>
          {!hideVersion && (
            <span className="text-olympus-text-dim font-normal" data-tip="OLYMPUS version">
              v{(typeof window !== 'undefined' && (window as any).__OLYMPUS_VERSION__) || '0.2.12'}
            </span>
          )}
        </div>

        <GlobalPinnedButton />
        <button
          type="button"
          onClick={() => setBuildOpen(true)}
          aria-label="Abrir build de modelos"
          data-tip="Build de modelos · ECO / MODERATE / BURN"
          data-model-build-button
          className="flex h-5 shrink-0 items-center gap-1 rounded px-1.5 text-[9px] font-mono text-olympus-text-dim transition-colors hover:bg-olympus-gold/10 hover:text-olympus-gold"
        >
          <Boxes size={11} />
          <span className="hidden lg:inline">build</span>
        </button>
        <NotificationCenter />
        <RunStatePill />
        {!hideProject && <ProjectSwitcher />}

        <div className="relative">
          <button
            type="button"
            onClick={() => setMoreOpen(v => !v)}
            aria-label={t('surface.moreTitle', language)}
            aria-expanded={moreOpen}
            data-tip={t('surface.moreTitle', language)}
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
              <div role="menu" aria-label={t('surface.moreTitle', language)} className="absolute left-0 top-6 z-50 w-64 rounded-xl border border-olympus-gold/15 bg-olympus-panel p-1.5 shadow-2xl">
                <div className="flex items-center gap-1 px-1.5 py-1"><FollowAgent /></div>
                <button
                  data-status-menu="creativity"
                  onClick={() => { setStudio(true); setMoreOpen(false); }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[11px] font-mono text-left text-olympus-text-dim hover:text-olympus-text hover:bg-olympus-gold/5"
                >
                  <Sparkles size={14} /> {t('status.artStudio', language)} <Mic size={11} className="ml-auto text-olympus-cyan" />
                </button>
                <button
                  data-status-menu="mobile"
                  onClick={() => { setMobilePair(true); setMoreOpen(false); }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[11px] font-mono text-left text-olympus-text-dim hover:text-olympus-text hover:bg-olympus-gold/5"
                >
                  <Smartphone size={14} /> {t('status.mobilePair', language)}
                </button>
                <button
                  data-status-menu="talent"
                  onClick={() => { router.push('/talent'); setMoreOpen(false); }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[11px] font-mono text-left text-olympus-text-dim hover:text-olympus-text hover:bg-olympus-gold/5"
                >
                  <Gem size={14} /> {t('status.talent', language)}
                </button>
                <button
                  data-status-menu="guide"
                  onClick={() => { window.dispatchEvent(new CustomEvent('olympus:open-guide')); setMoreOpen(false); }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[11px] font-mono text-left text-olympus-text-dim hover:text-olympus-text hover:bg-olympus-gold/5"
                  data-guide-access
                >
                  <BookOpen size={14} /> {t('wiz.guide', language)}
                </button>
                <button
                  data-status-menu="patch"
                  onClick={() => { window.dispatchEvent(new CustomEvent('olympus:open-patch-notes')); setMoreOpen(false); }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[11px] font-mono text-left text-olympus-text-dim hover:text-olympus-text hover:bg-olympus-gold/5"
                >
                  <RefreshCw size={14} /> {t('surface.patchNotes', language)}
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
          type="button"
          data-status-api-keys
          onClick={() => setApiKeysOpen(true)}
          aria-label={t('menu.openKeys', language)}
          data-tip={t('menu.openKeys', language)}
          className="flex items-center gap-1.5 rounded px-1.5 py-0.5 text-olympus-text-dim transition-colors hover:bg-olympus-gold/10 hover:text-olympus-gold"
        >
          <KeyRound size={12} className="text-olympus-gold" />
          {!hideApiText && <span>{t('menu.openKeys', language)}</span>}
        </button>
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
      {apiKeysOpen && <ApiConfigDialog open={apiKeysOpen} onClose={() => setApiKeysOpen(false)} />}
      {buildOpen && <ModelBuildDialog open={buildOpen} onClose={() => setBuildOpen(false)} />}
    </div>
  );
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
