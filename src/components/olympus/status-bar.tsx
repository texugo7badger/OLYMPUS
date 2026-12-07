/**
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

'use client';

import { Component, useEffect, useState, type ReactNode } from 'react';
import { useOlympus, GOD_ICONS } from '@/lib/olympus-store';
import {
 Wifi, WifiOff, Key, Terminal,
 Minus, Square, X, Copy, PanelLeftClose, PanelLeftOpen,
 Lightbulb, Gauge, Layers, Users, Sparkles as StudioIcon, Mic, Smartphone, Gem, Newspaper,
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
import { useWorkingGods } from '@/lib/use-working-gods';
import { useDocVisible } from '@/lib/use-doc-visible';
import ThemedLogo from './themed-logo';
import NotificationCenter from './notification-center';
import FollowAgent from './follow-agent';
import ImmersivePanel from './immersive-panel';
import StatusCostChip from './status-cost-chip';
import { useTheme } from '@/lib/theme-store';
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



export default function StatusBar({
  health }: { health: any }) {
 const activeGod = useOlympus(s => s.activeGod);
  const [theme] = useTheme();
  const language = useLanguage();
  const router = useRouter();
  const [studio, setStudio] = useState(false);
  const [mobilePair, setMobilePair] = useState(false);
 // W-D1: the idle fallback reads the user's SELECTED god (its own comment
 // always claimed it) — activeGod alone is the live session, reset to
 // apollo on every submit.
 const selectedGod = useOlympus(s => s.selectedGod);
 const fallbackGod = selectedGod ?? activeGod;
 // W0-A: the WORKING gods strip — the live set replaces the static
 // 'active god: Apollo' label. Icons side by side, blinking while the
 // gods work, no names (the user's directive).
 const workingGods = useWorkingGods();
 const sseConnected = useOlympus(s => s.sseConnected);
 const eventsCount = useOlympus(s => s.events.length);
 const focusMode = useOlympus(s => s.focusMode);
 const toggleFocusMode = useOlympus(s => s.toggleFocusMode);
 const [apiConfigOpen, setApiConfigOpen] = useState(false);
 const [apiConfigsCount, setApiConfigsCount] = useState(0);
 const [winWidth, setWinWidth] = useState<number>(typeof window !== 'undefined' ? window.innerWidth : 1920);
 const [isMaximized, setIsMaximized] = useState(false);
 const [isElectron, setIsElectron] = useState(false);
 const [isMac, setIsMac] = useState(false);

 useEffect(() => {
 setIsElectron(!!window.olympus?.isElectron?.());
 	// Use preload-provided getOsInfo() (process.platform is not available
 	// in sandboxed Electron renderer).
 	try {
 setIsMac(window.olympus?.getOsInfo?.()?.platform === 'darwin');
 } catch {
 setIsMac(false);
 }
 if (window.olympus?.window?.isMaximized) {
 setIsMaximized(window.olympus.window.isMaximized());
 }
 if (window.olympus?.window?.onMaximizeChange) {
 window.olympus.window.onMaximizeChange(setIsMaximized);
 }
 return () => {
 window.olympus?.window?.offMaximizeChange?.();
 };
 }, []);

 useEffect(() => {
 const onResize = () => setWinWidth(window.innerWidth);
 window.addEventListener('resize', onResize);
 return () => window.removeEventListener('resize', onResize);
 }, []);

 useEffect(() => {
 	// Use cache: 'no-store' so API key status reflects changes immediately.
 	fetch('/api/olympus/api-configs', { cache: 'no-store' }).then(r => r.json()).then(d => {
 const configured = Object.values(d.configs || {}).filter(Boolean).length;
 setApiConfigsCount(configured);
 }).catch(() => {});
 }, [apiConfigOpen]);



 const ActiveGodIcon = fallbackGod ? GOD_ICONS[fallbackGod] : null;

 // v0.1.6 — never clip a word. The bar keeps the metrics the user asked
 // for (instincts, confidence, skills, agents) and drops WHOLE low-priority
 // segments when the window is narrow; it never hides or truncates a label.
 const tight = winWidth < 2000;
 const hideProject = winWidth < 900;
 const iconOnly = winWidth < 700;
 const hideVersion = winWidth < 1100;
 const hideCli = winWidth < 1000;
 const hideDiag = winWidth < 2000;
 const hideSseText = winWidth < 1240;
 const hideApiText = winWidth < 1180;
 // v0.1.19 — agents is the metric the user asked to keep visible: it is
 // ordered before `conf`, and its word label drops before the number.
 const hideInstincts = winWidth < 1200;
 const hideConf = winWidth < 1600;
 const hideAgentsLabel = winWidth < 1500;
 // v0.1.24 — the cost comparison returns; it drops WHOLE segments, never
 // clips: full label+figures → figures → icon → hidden.
 const showCost = winWidth >= 760;
 const costCompact = winWidth < 1700;
 const costIconOnly = winWidth < 1050;

 const showCustomWindowControls = shouldShowCustomWindowControls();

 return (
 <div
 data-drag-region
	 // Flat background (single panel color — no gradient).
	 className="h-7 shrink-0 overflow-hidden bg-olympus-panel border-b border-olympus-gold/10 flex items-center justify-between gap-2 px-3 text-[11px] font-mono text-olympus-text-dim select-none"
 style={{ WebkitAppRegion: 'drag', paddingLeft: isMac && isElectron ? 80 : 12 } as React.CSSProperties}
 >
	 {/* LEFT SIDE: logo + window controls + Compact Brain + focus mode + nav info */}
 <div className="flex flex-1 items-center gap-3 min-w-0 overflow-hidden" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
 <div className="flex items-center gap-1.5 text-olympus-gold font-semibold shrink-0">
 <ThemedLogo iconId="classic" size={20} />
 <span>OLYMPUS</span>
              {!hideVersion && (
   <span className="text-olympus-text-dim font-normal" data-tip="OLYMPUS version">
     v{(typeof window !== 'undefined' && (window as any).__OLYMPUS_VERSION__) || '0.1.30'}
   </span>
)}
   <button
     type="button"
     onClick={() => window.dispatchEvent(new CustomEvent('olympus:open-patch-notes'))}
     aria-label={t('surface.patchNotes', language)}
     data-tip={t('surface.patchTip', language)}
     className="flex items-center justify-center w-5 h-5 rounded text-olympus-text-dim transition-colors hover:text-olympus-gold hover:bg-olympus-gold/10"
   >
     <Newspaper size={11} />
   </button>
 </div>

	 {/* Focus Mode toggle. */}
		 <button
 onClick={toggleFocusMode}
 aria-label={focusMode ? 'Expand left dashboard' : 'Collapse left dashboard'}
 className={cn(
 'flex items-center justify-center w-6 h-5 rounded transition-colors shrink-0',
 focusMode
 ? 'text-olympus-gold bg-olympus-gold/10 hover:bg-olympus-gold/20'
 : 'text-olympus-text-dim hover:text-olympus-gold hover:bg-olympus-gold/10',
 )}
 >
 {focusMode ? <PanelLeftOpen size={12} /> : <PanelLeftClose size={12} />}
 </button>

 {/* v0.0.32 — notifications + the sleep contract. */}
		 <NotificationCenter />
		 {/* v0.0.42 — the editor follows the agent when the user opts in. */}
		 <FollowAgent />
		 {/* v0.0.34 — the ART & CREATIVITY mode, always visible: the studio
		     opens the particle/voice surface (TTS in the chosen language). */}
		 <button
		   onClick={() => setStudio(true)}
		   aria-label={t('status.artStudioTip', language)}
		   data-tip={t('status.artStudioTip', language)}
		   className="flex items-center gap-1.5 h-5 px-2 rounded-full shrink-0 bg-olympus-purple/10 text-olympus-purple ring-1 ring-olympus-purple/25 hover:bg-olympus-purple/20 transition-colors"
		 >
		   <StudioIcon size={11} className="text-olympus-gold" />
		   {!tight && <span className="text-[9px] font-mono font-semibold whitespace-nowrap">{t('status.artStudio', language)}</span>}
		   <Mic size={9} className="text-olympus-cyan" />
		 </button>
		 {studio && <StudioBoundary onClose={() => setStudio(false)}><ImmersivePanel onClose={() => setStudio(false)} /></StudioBoundary>}
		 {/* v0.0.58 — the mobile companion on the same server: QR pairing,
		     campaign, projects, prompt and voice from the phone. */}
		 <button
		   onClick={() => setMobilePair(true)}
		   aria-label={t('status.mobilePair', language)}
		   data-tip={t('surface.pairMobile', language)}
		   className="flex items-center justify-center h-5 w-6 rounded text-olympus-text-dim hover:text-olympus-gold hover:bg-olympus-gold/10 transition-colors shrink-0"
		 >
		   <Smartphone size={12} />
		 </button>
		 {mobilePair && <MobilePairDialog onClose={() => setMobilePair(false)} />}
		 {/* v0.0.59 — the Talent Studio is one click away, not three. */}
		 <button
		   onClick={() => { router.push('/talent'); }}
		   aria-label={t('surface.talent', language)}
		   data-tip="Talent Studio — name a combination, fork a preset"
		   className="flex items-center gap-1 h-5 px-1.5 rounded-full shrink-0 text-olympus-gold/80 ring-1 ring-olympus-gold/20 hover:bg-olympus-gold/10 hover:text-olympus-gold transition-colors"
		 >
		   <Gem size={10} />
		   {!tight && <span className="text-[9px] font-mono font-semibold whitespace-nowrap">{t('status.talent', language)}</span>}
		 </button>

		 {/* Compact Brain button — to the RIGHT of Focus Mode. */}
 <CompactBrainButton />

 <div className="w-px h-3 bg-olympus-gold/15 shrink-0" />
 {/* W0-A: the WORKING-GODS strip — every god working RIGHT NOW, icons
     side by side, blinking (animate-pulse), NO names. Falls back to the
     selected god (dimmed, steady) when the machine is idle. */}
 {/* RUN-STATE — the honest "is it working?" pill (2026-10-24). The god
     icons above answer from the 3-minute activity feed, which made a
     HEALTHY 8-minute hop look idle. This pill answers from PROCESS
     evidence: the walk lock's pid + heartbeat (/api/olympus/run-state),
     per the #105 law — no probe, no claim. */}
 <RunStatePill />
 {/* DIAGNOSTIC (2026-10-25): one-click bundle — the user asked for "análise
     dele funcionando em live e tbm o log". Copies the last 5 min of every
     relevant source (masked) to the clipboard. */}
 {!hideDiag && (
 <OlympusTooltip content="Copy the last 5 min diagnostic bundle (feed + bus + logs + health + lanes) to the clipboard" side="bottom" delay={150}>
   <button
     type="button"
     onClick={async () => {
       try {
         const r = await fetch('/api/olympus/diagnostic', { cache: 'no-store' });
         if (!r.ok) throw new Error(`HTTP ${r.status}`);
         const d = await r.json();
         await navigator.clipboard.writeText(JSON.stringify(d, null, 2));
       } catch (e) {
         console.warn('diagnostic copy failed:', e);
       }
     }}
     className="text-[9px] font-mono text-olympus-text-dim hover:text-olympus-gold transition-colors cursor-pointer px-1"
     aria-label="Copy diagnostic bundle"
   >
     diag
   </button>
 </OlympusTooltip>
 )}
 <div className="flex items-center gap-1 shrink-0" data-tip={workingGods.length > 0 ? workingGods.join(' · ') : (fallbackGod || 'idle')}>
 {workingGods.length > 0 ? (
 workingGods.map((g) => {
 const Icon = GOD_ICONS[g];
 return Icon ? (
 <span key={g} className="flex items-center">
 <Icon size={12} className="text-olympus-gold animate-pulse" />
 </span>
 ) : null;
 })
 ) : ActiveGodIcon ? (
 <ActiveGodIcon size={12} className="text-olympus-text-dim" />
 ) : (
 <span className="text-olympus-text-dim text-[10px] font-mono">{t('status.idle', language)}</span>
 )}
 </div>
 {!hideProject && (
 <>
 <div className="w-px h-3 bg-olympus-gold/15 shrink-0" />
 <ProjectSwitcher />
 </>
 )}
 <div className="w-px h-3 bg-olympus-gold/15 shrink-0" />
	 {/* Brain metrics with icons + text labels. Labels never collapse;
	 on a narrow window the context pair drops as a whole, while skills and
	 agents stay readable. */}
 <div className="flex items-center gap-1 shrink-0" aria-label={t('status.brainMetrics', language)}>
 {!hideInstincts && (
        <>
 <span className="flex items-center gap-1 text-olympus-green" data-tip="Active instinct files (seed + empirical); the archive is shown in the Vault panel" data-status-label="instincts">
 <Lightbulb size={11} />
 <span>{health?.total_instincts ?? 0}</span>
 <span className="text-olympus-text-dim text-[10px] whitespace-nowrap">{t('status.instincts', language)}</span>
 </span>
 <span className="text-olympus-text-dim">·</span>
        </>
      )}
 <span className="flex items-center gap-1 text-olympus-cyan" data-tip="Total installed skills" data-status-label="skills">
 <Layers size={11} />
 <span>{health?.total_skills ?? 0}</span>
 <span className="text-olympus-text-dim text-[10px] whitespace-nowrap">{t('status.skills', language)}</span>
 </span>
 <span className="text-olympus-text-dim">·</span>
 <span className="flex shrink-0 items-center gap-1 whitespace-nowrap text-olympus-purple" data-tip={`${health?.total_agents ?? 0} gods + demigods`} data-status-label="agents">
 <Users size={11} />
 <span className="tabular-nums">{health?.total_agents ?? 0}</span>
 {!hideAgentsLabel && <span className="text-olympus-text-dim text-[10px] whitespace-nowrap">{t('status.agents', language)}</span>}
 </span>
 {!hideConf && (
        <>
 <span className="text-olympus-text-dim">·</span>
 <span className="flex items-center gap-1 text-olympus-green" data-tip="Average active instinct confidence (0.00 – 1.00)" data-status-label="conf">
 <Gauge size={11} />
 <span>{(health?.avg_confidence ?? 0).toFixed(2)}</span>
 <span className="text-olympus-text-dim text-[10px] whitespace-nowrap">{t('status.conf', language)}</span>
 </span>
        </>
      )}
 </div>
 </div>

 {/* RIGHT SIDE: cost + SSE + APIs (NO window controls — they're on the left now) */}
 <div className="flex min-w-0 shrink-0 items-center gap-3" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
 {showCost && (
   <>
     <StatusCostChip compact={costCompact} iconOnly={costIconOnly} />
     <div className="w-px h-3 bg-olympus-gold/15" />
   </>
 )}
 <div className="flex items-center gap-1.5">
 {sseConnected
 ? <Wifi size={12} className="text-olympus-green" />
 : <WifiOff size={12} className="text-olympus-text-dim" />}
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
 {iconOnly || hideApiText ? '' : `${apiConfigsCount} ${t('status.apis', language)}`}
 </span>
 </button>
 <ApiConfigDialog open={apiConfigOpen} onClose={() => setApiConfigOpen(false)} />
 <div className="w-px h-3 bg-olympus-gold/15" />
 <SupportButton />

	 {/* Window controls on the right side. */}
 {showCustomWindowControls && (
 <>
 <div className="w-px h-3 bg-olympus-gold/15 mx-1" />
 <div className="flex items-center gap-0.5 shrink-0">
 <button
 onClick={() => window.olympus?.window?.minimize()}
 aria-label={t('window.minimize', language)}
 className="w-6 h-5 flex items-center justify-center text-olympus-text-dim hover:bg-olympus-gold/15 hover:text-olympus-gold transition-colors rounded"
 >
 <Minus size={12} strokeWidth={1.75} />
 </button>
 <button
 onClick={async () => { await window.olympus?.window?.maximizeToggle(); }}
 aria-label={t(isMaximized ? 'window.restore' : 'window.maximize', language)}
 className="w-6 h-5 flex items-center justify-center text-olympus-text-dim hover:bg-olympus-gold/15 hover:text-olympus-gold transition-colors rounded"
 >
 {isMaximized ? <Copy size={10} strokeWidth={1.75} /> : <Square size={10} strokeWidth={1.75} />}
 </button>
 <button
 onClick={() => window.olympus?.window?.close()}
 aria-label={t('window.close', language)}
 className="w-6 h-5 flex items-center justify-center text-olympus-text-dim hover:bg-olympus-red/30 hover:text-olympus-red transition-colors rounded"
 >
 <X size={12} strokeWidth={1.75} />
 </button>
 </div>
 </>
 )}
 </div>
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
