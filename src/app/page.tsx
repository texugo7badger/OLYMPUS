'use client';

import { useEffect, useState, useRef, Component, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { ResizablePanel, ResizableHandle } from '@/components/ui/resizable';
// Use raw Panel for imperative collapse/expand (shadcn wrapper doesn't forward refs).
import { Panel as RawPanel, Group as RawGroup, type GroupImperativeHandle } from 'react-resizable-panels';
import { useOlympus, type ActivityEvent, type SurfaceId } from '@/lib/olympus-store';
import { Terminal as TerminalIcon, Library, LayoutGrid, AlertCircle, RefreshCw, Code2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import OlympusLoader from '@/components/olympus/olympus-loader';
import SurfaceStage from '@/components/olympus/surface-stage';
import ScreenStage from '@/components/olympus/screen-stage';
import { PatchNotesOverlay } from '@/components/olympus/patch-notes';
import NotificationToast from '@/components/olympus/notification-toast';
import ProjectRestoreNotice from '@/components/olympus/project-restore-notice';
import ProjectTabs from '@/components/olympus/project-tabs';
import { getPanelLoadingCount, panelLoadingBump, subscribePanelLoading } from '@/lib/panel-loading-bus';
import { useLanguage, t } from '@/lib/i18n';
import { initTheme } from '@/lib/theme-store';
import { bootPerformanceMode } from '@/lib/performance-mode';
import { bootWebviewPowerMode } from '@/lib/webview-power';

/* ------------------------------------------------------------------ */
/* ChunkErrorBoundary — catches ChunkLoadError from Turbopack HMR.     */
/* ------------------------------------------------------------------ */
/**
 * v0.0.63 hotfix — THE RELOAD LOOP MUST END.
 *
 * The 2026-11-03 specimen: a stale `.next/dev` cache left the
 * `activity-timeline` dynamic chunk 404ing. The boundary reloaded the page,
 * the fresh page hit the same 404, and the app spent minutes on the boot
 * loader — one navigation per second, 75% CPU, no error visible to the user.
 *
 * Two automatic reloads are a recovery; the third is a diagnosis. After
 * CHUNK_RELOAD_MAX the boundary STOPS reloading and shows the honest card
 * (with the cache hint). The counter resets once the shell actually boots,
 * so a single transient chunk miss never costs the session.
 */
const CHUNK_RELOAD_KEY = 'olympus:chunk-reloads';
const CHUNK_RELOAD_MAX = 2;

function chunkReloadCount(): number {
  try { return Math.max(0, Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0') || 0); } catch { return 0; }
}
function setChunkReloadCount(n: number): void {
  try { sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Math.max(0, n))); } catch { /* private */ }
}
export function resetChunkReloads(): void {
  setChunkReloadCount(0);
}

interface ChunkErrorBoundaryState {
  hasError: boolean;
  isChunkError: boolean;
  chunkGiveUp: boolean;
}
class ChunkErrorBoundary extends Component<{ children: ReactNode }, ChunkErrorBoundaryState> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, isChunkError: false, chunkGiveUp: false };
  }
  static getDerivedStateFromError(error: any): ChunkErrorBoundaryState {
    const isChunkError =
      error?.name === 'ChunkLoadError' ||
      error?.name === 'ChunkLoadError ' ||
      (typeof error?.message === 'string' && (
        error.message.includes('Failed to load chunk') ||
        error.message.includes('Loading chunk') ||
        error.message.includes('Loading CSS chunk')
      ));
    return { hasError: true, isChunkError, chunkGiveUp: false };
  }
  componentDidCatch(error: any) {
    if (!this.state.isChunkError) return;
    const attempts = chunkReloadCount();
    if (attempts < CHUNK_RELOAD_MAX) {
      setChunkReloadCount(attempts + 1);
      console.warn(`[Olympus] ChunkLoadError — auto-reload ${attempts + 1}/${CHUNK_RELOAD_MAX}…`, error?.message);
      setTimeout(() => {
        if (typeof window !== 'undefined') window.location.reload();
      }, 800);
      return;
    }
    // The reload did not cure it. Stop the loop and say what is wrong.
    console.warn('[Olympus] ChunkLoadError persists after reloads — stopping the loop.', error?.message);
    this.setState({ chunkGiveUp: true });
  }
  render() {
    if (this.state.hasError && !this.state.isChunkError) {
      return (
        <div className="w-full h-full flex flex-col items-center justify-center gap-3 bg-olympus-bg text-olympus-text-dim">
          <AlertCircle size={24} className="text-olympus-red" />
          <p className="text-xs font-mono">Something went wrong loading this panel.</p>
          <button
            onClick={() => {
              this.setState({ hasError: false, isChunkError: false, chunkGiveUp: false });
              if (typeof window !== 'undefined') window.location.reload();
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-olympus-gold/15 text-olympus-gold text-[11px] font-mono hover:bg-olympus-gold/25"
          >
            <RefreshCw size={11} /> Reload
          </button>
        </div>
      );
    }
    if (this.state.hasError && this.state.isChunkError) {
      if (this.state.chunkGiveUp) {
        return (
          <div className="w-full h-full flex flex-col items-center justify-center gap-3 bg-olympus-bg text-olympus-text-dim px-6 text-center">
            <AlertCircle size={24} className="text-olympus-red" />
            <p className="text-xs font-mono text-olympus-text">A panel failed to load after two reloads.</p>
            <p className="text-[11px] font-mono max-w-md leading-relaxed">
              The dev cache is probably stale. Restart OLYMPUS; if it persists, run
              <code className="mx-1 text-olympus-gold">rm -rf .next/dev</code>
              and open it again. Nothing in the vault or the campaign was touched.
            </p>
            <button
              onClick={() => {
                setChunkReloadCount(0);
                if (typeof window !== 'undefined') window.location.reload();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-olympus-gold/15 text-olympus-gold text-[11px] font-mono hover:bg-olympus-gold/25"
            >
              <RefreshCw size={11} /> Reload
            </button>
          </div>
        );
      }
      return (
        <div className="w-full h-full flex items-center justify-center bg-olympus-bg text-olympus-text-dim">
          <div className="flex items-center gap-2 text-xs font-mono">
            <RefreshCw size={14} className="animate-spin text-olympus-gold" />
            reloading…
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// Code-split all Olympus components via next/dynamic.
//
// PANEL LOADING FALLBACKS — a visible spinner, never a blank pane.
//
// The old contract was `loading: () => null` ("panels appear silently as they
// finish compiling"). In a DEV run that was indistinguishable from a broken
// panel: the 2026-10-24 specimen — the user clicked LLM Strategy and other
// dashboards and saw NOTHING, because Turbopack was still compiling the chunk
// and the fallback rendered an empty box. A blank pane is a lie by omission.
//
// `PanelLoading` renders immediately (gold spinner + the panel label), so a
// slow chunk reads as LOADING, and a failed chunk falls through to
// ChunkErrorBoundary's explicit error card instead of an empty rectangle.
// Production runs prebuilt chunks, so this is invisible there — it is the
// dev / cold-chunk safety net.
/* PanelLoading — the visible fallback for every dynamic panel.
   A blank rectangle is indistinguishable from a broken dashboard; the user's
   2026-10-24 report ("LLM Strategy and others don't open") was exactly that
   misreading: the pane WAS loading, silently. This renders the truth. */
function PanelLoading({ label }: { label: string }) {
  // v0.0.32 — the global boot overlay stays until every dynamic panel has
  // mounted (its chunk loaded), so the user never sees this list while the
  // shell is still assembling. Child effects run before the parent's, so the
  // counter is already >0 when the overlay first evaluates it.
  useEffect(() => {
    panelLoadingBump(1);
    return () => { panelLoadingBump(-1); };
  }, []);
  return (
    <div
      className="h-full w-full flex flex-col items-center justify-center gap-2 bg-olympus-bg text-olympus-text-dim"
      role="status"
      aria-live="polite"
      aria-label={`Loading ${label}`}
    >
      <OlympusLoader size={44} label={label} />
    </div>
  );
}

/* v0.1.4 — the Cost pane used to mount the full branded loader while its
   chunk arrived, which read as "the whole app is loading". The pane now paints
   its own skeleton: the header is immediate, the cards fill when the chunk and
   the ledger arrive. */
function CostPaneSkeleton() {
  return (
    <div className="h-full w-full overflow-hidden bg-olympus-bg p-4" role="status" aria-label="Loading Cost">
      <div className="flex items-center gap-2 mb-4">
        <div className="h-4 w-4 rounded bg-olympus-gold/20" />
        <div className="h-3 w-16 rounded bg-olympus-text-dim/10 animate-pulse" />
        <div className="ml-auto h-2 w-24 rounded bg-olympus-text-dim/10 animate-pulse" />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="rounded-lg border border-olympus-gold/10 bg-olympus-card p-3">
            <div className="h-2 w-16 rounded bg-olympus-text-dim/10 animate-pulse" />
            <div className="mt-2 h-5 w-24 rounded bg-olympus-text-dim/10 animate-pulse" />
          </div>
        ))}
      </div>
      <div className="rounded-lg border border-olympus-gold/10 bg-olympus-card p-3 mb-3">
        <div className="h-2 w-28 rounded bg-olympus-text-dim/10 animate-pulse" />
        <div className="mt-3 h-24 rounded bg-olympus-text-dim/5 animate-pulse" />
      </div>
    </div>
  );
}

const ActivityBar = dynamic(() => import('@/components/olympus/activity-bar'), { ssr: false, loading: () => <div className="w-12 shrink-0 border-r border-olympus-gold/10 bg-olympus-panel" aria-hidden /> });
const StatusBar = dynamic(() => import('@/components/olympus/status-bar'), { ssr: false, loading: () => <div className="h-8 shrink-0 border-b border-olympus-gold/10 bg-olympus-panel" aria-hidden /> });
const FilterSidebar = dynamic(() => import('@/components/olympus/filter-sidebar'), { ssr: false, loading: () => null });
const BrainGraph3D = dynamic(() => import('@/components/olympus/brain-atlas-3d'), { ssr: false, loading: () => <PanelLoading label="BrainGraph3D" /> });
// GodIntelligenceDashboard is the unified view (absorbs BrainHealthDashboard).
const GodIntelligenceDashboard = dynamic(() => import('@/components/olympus/god-intelligence-dashboard'), { ssr: false, loading: () => <PanelLoading label="GodIntelligenceDashboard" /> });
const CostDashboard = dynamic(() => import('@/components/olympus/cost-dashboard'), { ssr: false, loading: () => <CostPaneSkeleton /> });
// Read-only panel showing real-world benchmark totals. Recording is opt-in
// via Settings → Benchmark Recording.
const BenchmarksPanel = dynamic(() => import('@/components/olympus/benchmarks-panel'), { ssr: false, loading: () => <PanelLoading label="BenchmarksPanel" /> });
const LLMStrategyPage = dynamic(() => import('@/components/olympus/llm-strategy-page'), { ssr: false, loading: () => <PanelLoading label="LLMStrategyPage" /> });
const SkillsDemigodsPane = dynamic(() => import('@/components/olympus/skills-demigods-pane'), { ssr: false, loading: () => <PanelLoading label="SkillsDemigodsPane" /> });
const ActivityTimeline = dynamic(() => import('@/components/olympus/activity-timeline'), { ssr: false, loading: () => <PanelLoading label="ActivityTimeline" /> });
const GodDetail = dynamic(() => import('@/components/olympus/god-detail'), { ssr: false, loading: () => <PanelLoading label="GodDetail" /> });
// Vault Summary replaces Vault Editor (read-only).
const VaultSummary = dynamic(() => import('@/components/olympus/vault-summary'), { ssr: false, loading: () => <PanelLoading label="VaultSummary" /> });
// Editor Bridge panel — replaces the old IdePanel (Monaco editor +
// file explorer + terminal tabs). Shows the Terminal Bridge status +
// IDE extension install commands for the user's preferred editor.
const EditorBridgePanel = dynamic(() => import('@/components/olympus/editor-bridge-panel'), { ssr: false, loading: () => <PanelLoading label="EditorBridgePanel" /> });
// Onboarding wizard (first-run experience).
const OnboardingWizard = dynamic(() => import('@/components/olympus/onboarding-wizard'), { ssr: false, loading: () => null });
// HITL DAG gate toast (approval prompts).
const HitlGateToast = dynamic(() => import('@/components/olympus/hitl-gate-toast'), { ssr: false, loading: () => null });
// Quick Open fuzzy file finder (Cmd/Ctrl+P).
const QuickOpen = dynamic(() => import('@/components/olympus/quick-open'), { ssr: false, loading: () => null });
const InteractiveTerminal = dynamic(() => import('@/components/olympus/interactive-terminal'), { ssr: false, loading: () => <PanelLoading label="InteractiveTerminal" /> });
const LivePreview = dynamic(() => import('@/components/olympus/live-preview'), { ssr: false, loading: () => <PanelLoading label="LivePreview" /> });
const CustomFrames = dynamic(() => import('@/components/olympus/custom-frames'), { ssr: false, loading: () => <PanelLoading label="CustomFrames" /> });
const LogsDashboard = dynamic(() => import('@/components/olympus/logs-dashboard'), { ssr: false, loading: () => <PanelLoading label="Logs" /> });
const ShortcutsOverlay = dynamic(() => import('@/components/olympus/shortcuts-overlay'), { ssr: false, loading: () => null });
const TimeSlider = dynamic(() => import('@/components/olympus/time-slider'), { ssr: false, loading: () => null });
const MCPConfigPanel = dynamic(() => import('@/components/olympus/mcp-config-panel'), { ssr: false, loading: () => <PanelLoading label="MCPConfigPanel" /> });
const SettingsDialog = dynamic(() => import('@/components/olympus/settings-dialog'), { ssr: false, loading: () => null });
const NewProjectDialog = dynamic(() => import('@/components/olympus/new-project-dialog'), { ssr: false, loading: () => null });
// Symphony visual overlay container REMOVED — the brain stays minimalist.
// Symphony remains as the always-on background communication protocol
// (see src/lib/symphony/), but the canvas ring overlay is no longer rendered.

/* ------------------------------------------------------------------ */
/* useDocVisible — #197: a shared visibility gate. Polls must not fire */
/* while the OLYMPUS window itself is hidden.                          */
/* ------------------------------------------------------------------ */
function useDocVisible(): boolean {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const onVis = () => setVisible(document.visibilityState !== 'hidden');
    onVis();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);
  return visible;
}

/* ------------------------------------------------------------------ */
/* RightPane — extracted outside the component to prevent remounting.  */
/* When defined inside OlympusWorkspace, each render creates a new      */
/* component type, causing React to unmount/remount the entire right    */
/* pane tree (killing terminal PTYs, losing Monaco state, etc.).       */
/* ------------------------------------------------------------------ */
function RightPane({ rightTab, setRightTab, compact = false }: { rightTab: string; setRightTab: (t: any) => void; compact?: boolean }) {
  const language = useLanguage();
  // #197: hidden panes keep xterm dimensions but must not poll — each
  // pane gets `active` (its tab is showing AND the window is visible)
  // and skips/clears its fetch intervals while inactive.
  const docVisible = useDocVisible();
  // v0.1.25 — one mounted terminal per open project tab. Hidden tabs keep
  // their stream, transcript and queue alive; only the visible tab updates
  // the global activity/god signals.
  const projectTabs = useOlympus((s) => s.projectTabs);
  const activeProjectTabId = useOlympus((s) => s.activeProjectTabId);
  const activeProject = useOlympus((s) => s.activeProject);
  const terminalTabs = projectTabs.length
    ? projectTabs
    : (activeProject ? [{ id: activeProject.slug, project: activeProject }] : []);
  const visibleTabId = activeProjectTabId ?? terminalTabs[0]?.id ?? null;
  return (
      <div className="h-full flex flex-col bg-olympus-bg">
      {!compact && (
      <div className="h-9 shrink-0 flex items-center border-b border-olympus-gold/10 bg-olympus-panel px-1">
        <Tab id="terminal" icon={TerminalIcon} label={t('terminal.tab.terminal', language)} active={rightTab === 'terminal'} onClick={() => setRightTab('terminal')} />
        <Tab id="ide" icon={Code2} label={t('terminal.tab.editor', language)} active={rightTab === 'ide'} onClick={() => setRightTab('ide')} />
        <Tab id="editor" icon={Library} label={t('terminal.tab.vault', language)} active={rightTab === 'editor'} onClick={() => setRightTab('editor')} />
        <Tab id="frames" icon={LayoutGrid} label={t('terminal.tab.frames', language)} active={rightTab === 'frames'} onClick={() => setRightTab('frames')} />
        <div className="flex-1" />
      </div>
      )}
      <div className="flex-1 min-h-0 relative overflow-hidden">
         {/* visibility:hidden instead of display:none for inactive tabs —
	    display:none gives the container 0 dimensions, preventing xterm.js
	    from opening (term.open() needs non-zero container dimensions).
	    ConPTY hangs if xterm.js can't respond to cursor-position queries.
	    visibility:hidden keeps layout dimensions so term.open() works. */}
        {terminalTabs.length === 0 ? (
          <div className="absolute inset-0" style={{ visibility: rightTab === 'terminal' ? 'visible' : 'hidden', zIndex: rightTab === 'terminal' ? 1 : 0 }}>
            <ChunkErrorBoundary><InteractiveTerminal active={rightTab === 'terminal'} compact={compact} /></ChunkErrorBoundary>
          </div>
        ) : terminalTabs.map((tab) => {
          const visible = rightTab === 'terminal' && tab.id === visibleTabId;
          return (
            <div key={tab.id} className="absolute inset-0" style={{ visibility: visible ? 'visible' : 'hidden', zIndex: visible ? 1 : 0 }}>
              <ChunkErrorBoundary><InteractiveTerminal project={tab.project} active={visible} compact={compact} /></ChunkErrorBoundary>
            </div>
          );
        })}
        <div className="absolute inset-0" style={{ visibility: rightTab === 'ide' ? 'visible' : 'hidden', zIndex: rightTab === 'ide' ? 1 : 0 }}>
          <ChunkErrorBoundary><EditorBridgePanel active={docVisible && rightTab === 'ide'} /></ChunkErrorBoundary>
        </div>
        <div className="absolute inset-0" style={{ visibility: rightTab === 'editor' ? 'visible' : 'hidden', zIndex: rightTab === 'editor' ? 1 : 0 }}>
          <ChunkErrorBoundary><VaultSummary active={docVisible && rightTab === 'editor'} /></ChunkErrorBoundary>
        </div>
        <div className="absolute inset-0" style={{ visibility: rightTab === 'frames' ? 'visible' : 'hidden', zIndex: rightTab === 'frames' ? 1 : 0 }}>
          {/* #197 note: CustomFrames does a single mount-time fetch and has
              no poll interval — nothing to gate here. */}
          <ChunkErrorBoundary><CustomFrames /></ChunkErrorBoundary>
        </div>
      </div>
    </div>
  );
}

function Tab({ id, icon: Icon, label, active, onClick }: { id: string; icon: any; label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex items-center gap-1.5 px-3 h-9 text-[11px] font-mono border-r border-olympus-gold/10 transition-all relative',
        active
          ? 'text-olympus-gold bg-olympus-gold/10'
          : 'text-olympus-text-dim hover:text-olympus-text hover:bg-olympus-gold/5',
      )}
    >
      <Icon size={13} strokeWidth={1.75} />
      {label}
      {active && (
        <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-linear-to-r from-olympus-gold/0 via-olympus-gold to-olympus-gold/0" />
      )}
    </button>
  );
}

/* v0.1.53 — secondary panes are fullscreen stages, never a split pane. */
function SecondaryStage({ leftPane, craftAppFocus, health, active, projectSlug }: {
  leftPane: string; craftAppFocus: string | null; health: any; active: boolean; projectSlug: string | null;
}) {
  return (
    <div className="h-full w-full overflow-y-auto p-2 md:p-4" data-secondary-stage={leftPane}>
      <div className="flex h-full min-h-[70vh] w-full flex-col overflow-hidden rounded-xl border border-olympus-gold/10 bg-olympus-panel/20">
        {leftPane === 'atelier' && <ChunkErrorBoundary><AtelierPanel /></ChunkErrorBoundary>}
        {leftPane === 'craft-apps' && <ChunkErrorBoundary><CraftAppsPanel key="craft-surface" initialApp={craftAppFocus} initialTab="apps" /></ChunkErrorBoundary>}
        {leftPane === 'references' && <ChunkErrorBoundary><CraftAppsPanel key="references-surface" initialTab="references" /></ChunkErrorBoundary>}
        {leftPane === 'benchmarks' && <ChunkErrorBoundary><BenchmarksPanel project={projectSlug} /></ChunkErrorBoundary>}
        {leftPane === 'strategy' && <ChunkErrorBoundary><LLMStrategyPage /></ChunkErrorBoundary>}
        {leftPane === 'skills' && <ChunkErrorBoundary><SkillsDemigodsPane /></ChunkErrorBoundary>}
        {leftPane === 'vault' && <ChunkErrorBoundary><VaultSummary active={active} /></ChunkErrorBoundary>}
        {leftPane === 'timeline' && <ChunkErrorBoundary><ActivityTimeline project={projectSlug} /></ChunkErrorBoundary>}
        {leftPane === 'logs' && <ChunkErrorBoundary><LogsDashboard project={projectSlug} /></ChunkErrorBoundary>}
        {leftPane === 'god-detail' && <ChunkErrorBoundary><GodDetail /></ChunkErrorBoundary>}
        {leftPane === 'mcp-config' && <ChunkErrorBoundary><MCPConfigPanel /></ChunkErrorBoundary>}
        {leftPane === 'god-intelligence' && <ChunkErrorBoundary><GodIntelligenceDashboard health={health} /></ChunkErrorBoundary>}
        {leftPane === 'brain' && <ChunkErrorBoundary><BrainGraph3D /></ChunkErrorBoundary>}
        {leftPane === 'live-preview' && <ChunkErrorBoundary><LivePreview /></ChunkErrorBoundary>}
        {leftPane === 'cost' && <ChunkErrorBoundary><CostDashboard active={active} project={projectSlug} /></ChunkErrorBoundary>}
      </div>
    </div>
  );
}

export default function OlympusWorkspace() {
  // v0.0.32 — the cold-boot animation, once per Electron session. It covers
  // the Turbopack compile + the first dynamic chunks, so the user never sees
  // a bare spinner list; HMR reloads stay quiet.
  const [booting, setBooting] = useState(true);
  const [bootLeaving, setBootLeaving] = useState(false);
  // v0.1.0 — the build handshake: if the running server has no BUILD_ID/CSS,
  // the shell must never render the stacked PanelLoading list. One repair card.
  const [bootError, setBootError] = useState<string | null>(null);
  const [pendingPanels, setPendingPanels] = useState(() => getPanelLoadingCount());
  const [windowLoaded, setWindowLoaded] = useState(false);
  // v0.0.60 — ONE loader until EVERYTHING is ready. The old gate waited only
  // for the dynamic chunks and the window load, so the shell revealed itself
  // while the brain/cost/MCP data was still in flight and the user saw a
  // second wave of loaders. The critical reads + fonts + the SSE connection
  // are now part of readiness; the panes are already painted underneath.
  const [dataReady, setDataReady] = useState(false);
  const sseConnected = useOlympus(s => s.sseConnected);
  const bootStartedAt = useRef(0);
  // v0.0.32 — warm the panel endpoints once the shell is idle: opening a
  // menu should paint data, not a spinner. Bounded, best-effort, no retries.
  useEffect(() => {
    const warm = () => {
      const urls = [
        '/api/olympus/health', '/api/olympus/graph', '/api/olympus/brain-stats',
        '/api/olympus/mcp/state', '/api/olympus/costs', '/api/olympus/run-state',
        '/api/olympus/episodes?limit=60', '/api/olympus/tasks', '/api/olympus/craft-apps',
        '/api/olympus/design-builds',
      ];
      for (const url of urls) {
        try { void fetch(url, { cache: 'no-store' }).catch(() => {}); } catch { /* offline */ }
      }
    };
    const ric = (window as any).requestIdleCallback as ((cb: () => void, opts?: { timeout: number }) => number) | undefined;
    if (ric) {
      const id = ric(warm, { timeout: 2500 });
      return () => { (window as any).cancelIdleCallback?.(id); };
    }
    const timer = setTimeout(warm, 800);
    return () => clearTimeout(timer);
  }, []);

  // v0.0.89 — the phone's "start another project" lands here; the wizard opens
  // once and the query is removed so a refresh does not reopen it.
  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search);
      if (q.get('newProject') === '1') {
        useOlympus.getState().setNewProjectDialogOpen(true);
        q.delete('newProject');
        const next = q.toString();
        window.history.replaceState({}, '', next ? `/?${next}` : '/');
      }
    } catch { /* non-DOM */ }
  }, []);

  useEffect(() => {
    void initTheme();
    bootPerformanceMode();
    bootWebviewPowerMode();
    // v0.0.61 — crash-loop SAFE MODE (?safe=1): no terminal pane, no
    // decorative surfaces. The app still walks campaigns and shows the brain.
    try {
      if (new URLSearchParams(window.location.search).get('safe') === '1') {
        useOlympus.getState().setLeftPane('cost');
        useOlympus.getState().setRightTab('editor');
        document.documentElement.dataset.performance = 'low';
        try { localStorage.setItem('olympus:performance', 'low'); } catch { /* private */ }
      }
    } catch { /* no window */ }
    bootStartedAt.current = performance.now();
    let live = true;
    // v0.0.93 — boot only waits for the SHELL's data. Costs/tasks/design/
    // episodes/MCP are panel data; each panel loads them after the shell
    // appears. Waiting for all nine used to hold the loader on a single slow
    // endpoint.
    const critical = [
      '/api/olympus/health',
      '/api/olympus/run-state',
      '/api/olympus/projects',
    ];
    const data = Promise.allSettled(critical.map((url) => fetch(url, { cache: 'no-store' })));
    const fonts = (document as any).fonts?.ready ?? Promise.resolve();
    // v0.0.99 — a dead/slow endpoint may not hold the shell behind the mark.
    // 2.5s is generous for three local reads; the panels load their own data.
    const cap = new Promise<void>((resolve) => setTimeout(resolve, 2_500));
    Promise.race([Promise.all([data, fonts]).then(() => undefined), cap])
      .then(() => { if (live) setDataReady(true); })
      .catch(() => { if (live) setDataReady(true); });
    const unsubscribe = subscribePanelLoading(setPendingPanels);
    const onLoad = () => setWindowLoaded(true);
    if (document.readyState === 'complete') setWindowLoaded(true);
    else window.addEventListener('load', onLoad, { once: true });
    return () => {
      live = false;
      unsubscribe();
      window.removeEventListener('load', onLoad);
    };
  }, []);
  // A successful boot proves the chunk lane is healthy — clear the loop guard.
  useEffect(() => {
    if (!booting) resetChunkReloads();
  }, [booting]);

  useEffect(() => {
    if (!booting) return;
    const elapsed = performance.now() - bootStartedAt.current;
    const minWait = Math.max(0, 1400 - elapsed);
    // v0.0.98 — one loader until the shell's data is loadable. The dialogs/
    // overlays are NOT mounted during boot (see the render), so the old
    // per-dialog loader stack is gone. The panel chunks fill in after the
    // shell; waiting for every chunk held the mark hostage (30s specimen).
    const ready = windowLoaded && dataReady;
    // v0.0.99 — the branded loader is a door, not a wait room. 4.5s is the
    // hard ceiling; the first frames preload below so the ActivityBar is
    // already in cache when the door opens (the 10.8s cold shell specimen).
    const cap = Math.max(0, 4500 - elapsed);
    const timer = setTimeout(() => {
      setBootLeaving(true);
      setTimeout(() => setBooting(false), 520);
    }, ready ? minWait : cap);
    return () => clearTimeout(timer);
  }, [booting, windowLoaded, dataReady]);

  // v0.0.99 — warm the first frames while the branded loader is up. The
  // shell used to open its door and only THEN request the ActivityBar chunk,
  // which is why a cold browser load showed the loader for ~10s. These two
  // imports resolve from the same module cache `dynamic()` uses.
  useEffect(() => {
    void import('@/components/olympus/activity-bar');
    void import('@/components/olympus/status-bar');
    // The terminal owns the status brief and the Parthenon; preloading it
    // during the 4.5s boot door avoids a blank right pane (and the old
    // panel-loader stack) on a cold first load.
    void import('@/components/olympus/interactive-terminal');
    // v0.1.0 — the panes the user opens first must not show a cold spinner.
    // Warm the Cost and LLM Strategy chunks after the shell is up; a click is
    // then a render, not a network wait.
    setTimeout(() => {
      void import('@/components/olympus/cost-dashboard').catch(() => null);
    }, 1200);
  }, []);

  const setGraphData = useOlympus(s => s.setGraphData);
  const leftPane = useOlympus(s => s.leftPane);
  // #197: the window-visibility gate for pane polling surfaces.
  const docVisible = useDocVisible();
  // W-G: the craft-app focus — set by the Atelier's artcraft button (the
  // studio opens EMBEDDED in the Craft Apps pane, never a browser escape).
  const [craftAppFocus, setCraftAppFocus] = useState<string | null>(null);
  const rightTab = useOlympus(s => s.rightTab);
  const setRightTab = useOlympus(s => s.setRightTab);
  const pushEvent = useOlympus(s => s.pushEvent);
  const pushPulse = useOlympus(s => s.pushPulse);
  const setActiveGod = useOlympus(s => s.setActiveGod);
  const setSseConnected = useOlympus(s => s.setSseConnected);
  const activeProject = useOlympus(s => s.activeProject);
  const refreshProjects = useOlympus(s => s.refreshProjects);
  const surface = useOlympus(s => s.surface);
  const setSurface = useOlympus(s => s.setSurface);
  const projectTabs = useOlympus(s => s.projectTabs);
  const quickOpenOpen = useOlympus(s => s.quickOpenOpen);
  const setQuickOpenOpen = useOlympus(s => s.setQuickOpenOpen);
  const [health, setHealth] = useState<any>(null);
  const [brainHealth, setBrainHealth] = useState<any>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  // Onboarding wizard (first-run only).
  const [onboardingOpen, setOnboardingOpen] = useState(false);

  // Ref to the ResizablePanelGroup so focus mode can set the exact
  // group layout (0/100 when hidden, 50/50 when open). Avoiding the
  // Panel collapse/expand API prevents the left panel from getting stuck
  // in a collapsed state where the drag handle can no longer reopen it.
  const groupRef = useRef<GroupImperativeHandle>(null);

  // v0.1.45 — Shell 2.0: the split is only used for the secondary panes.
  // Primary surfaces are one fullscreen stage over the always-mounted
  // terminal, so a background stream, transcript or queue never unmounts.
  useEffect(() => {
    const group = groupRef.current;
    if (!group) return;
    // v0.1.53 — every surface is full width; secondary panes render as a
    // fullscreen stage overlay, never as a half-screen split.
    group.setLayout({ left: 0, right: 100 });
  }, [surface]);

  // Deep links: ?s=brain|terminal|preview|gods|cost|more keeps a surface
  // shareable (and is the mobile identical-mode entry). A `#t=` fragment is
  // the mobile capability token: exchange it for the httpOnly cookie, then
  // strip it from the address bar. The token never enters a request line.
  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search);
      const wanted = q.get('s') as SurfaceId | null;
      if (wanted && ['apollo', 'terminal', 'brain', 'preview', 'gods', 'cost', 'more', 'market', 'skills', 'builds', 'legacy'].includes(wanted)) {
        setSurface(wanted);
      }
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const token = hash.get('t');
      if (token) {
        // v0.2.14 — retry a transient exchange failure once, then surface the
        // real reason instead of silently staying on the 401 shell. The hash
        // is stripped only by the reload on success, so reopening/refreshing
        // can retry without a loop.
        const exchange = async () => {
          for (let attempt = 0; attempt < 2; attempt++) {
            try {
              const r = await fetch('/api/olympus/mobile/session', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token }),
              });
              if (r.ok) {
                // reload once after the httpOnly cookie is set: the shell's
                // boot fetches started before this exchange and would
                // otherwise keep their 401 results.
                window.location.replace(window.location.pathname + window.location.search);
                return;
              }
              if (attempt === 0 && r.status >= 500) {
                await new Promise((resolve) => setTimeout(resolve, 350));
                continue;
              }
              const d = await r.json().catch(() => ({}));
              toast.error(d?.error || `Mobile session exchange failed (HTTP ${r.status}). Reopen the pairing link.`);
              return;
            } catch {
              if (attempt === 0) {
                await new Promise((resolve) => setTimeout(resolve, 350));
                continue;
              }
              toast.error('Mobile session exchange failed. Check the connection and reopen the pairing link.');
            }
          }
        };
        void exchange();
      }
    } catch { /* non-DOM */ }
  }, [setSurface]);

  // The global RAF patch (GLOBAL_TICK_PATCH) was removed per #232: it masked
  // resizable-panels layout errors instead of fixing them. The panel loading
  // is now handled by PanelLoading + production builds. Any remaining layout
  // error surfaces normally so it can be diagnosed.

  // #MCP-SYNC (2026-10-25): sync .mcp.json → opencode.json on mount so the
  // gods can actually use the MCPs the user toggled in the panel. Without
  // this, the 22 .mcp.json servers stay invisible to opencode (which reads
  // opencode.json). Fire-and-forget — never blocks the render.
  useEffect(() => {
    fetch('/api/olympus/mcp/sync', { method: 'POST', cache: 'no-store' }).catch(() => {});
  }, []);

  // v0.0.60 — after the ONE boot loader leaves, warm the pane chunks in the
  // idle window. Opening Cost/Benchmarks/Vault then paints data instead of a
  // second loader. Best-effort, bounded, never blocks the shell.
  useEffect(() => {
    if (booting) return;
    let cancelled = false;
    const warm = () => {
      if (cancelled) return;
      void import('@/components/olympus/cost-dashboard');
      void import('@/components/olympus/benchmarks-panel');
      void import('@/components/olympus/activity-timeline');
      void import('@/components/olympus/god-detail');
      void import('@/components/olympus/vault-summary');
      void import('@/components/olympus/editor-bridge-panel');
      void import('@/components/olympus/craft-apps-panel');
      void import('@/components/olympus/god-intelligence-dashboard');
    };
    const ric = (window as any).requestIdleCallback as ((cb: () => void, opts?: { timeout: number }) => number) | undefined;
    const id = ric ? ric(warm, { timeout: 3_000 }) : setTimeout(warm, 1_200);
    return () => {
      cancelled = true;
      if (ric) (window as any).cancelIdleCallback?.(id);
      else clearTimeout(id as ReturnType<typeof setTimeout>);
    };
  }, [booting]);

  // Load graph + health on mount
  // cache: 'no-store' on every fetch so the brain graph and health reflect
  // live state (was previously showing stale snapshots from browser cache).
  useEffect(() => {
    fetch('/api/olympus/graph', { cache: 'no-store' })
      .then(r => r.json())
      .then(d => {
        setGraphData(d.graph);
        setBrainHealth(d.health);
        setHealth(d.health);
      })
      .catch(() => {});
    // #197: root polls are gated on document.visibilityState — a hidden
    // OLYMPUS window keeps its SSE/chat alive but stops the /graph + /health
    // background fetches. Checked at fire time (no interval teardown).
    const brainIv = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      fetch('/api/olympus/graph', { cache: 'no-store' })
        .then(r => r.json())
        .then(d => { setBrainHealth(d.health); })
        .catch(() => {});
    }, 30000);
    const iv = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      fetch('/api/olympus/health', { cache: 'no-store' }).then(r => r.json()).then(setHealth).catch(() => {});
    }, 15000);
    return () => { clearInterval(brainIv); clearInterval(iv); };
  }, [setGraphData]);

  // #197: returning to a visible window refreshes immediately instead of
  // waiting out the (now visibility-gated) poll intervals.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      fetch('/api/olympus/graph', { cache: 'no-store' })
        .then(r => r.json())
        .then(d => { if (d.health) { setBrainHealth(d.health); setHealth(d.health); } })
        .catch(() => {});
      fetch('/api/olympus/health', { cache: 'no-store' }).then(r => r.json()).then(setHealth).catch(() => {});
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  // Refresh health + graph when the user switches panes (instead of waiting
  // up to 30s for the next poll). Also refreshes on window focus so counts
  // stay live when a god creates a new demigod/skill.
  useEffect(() => {
    fetch('/api/olympus/graph', { cache: 'no-store' })
      .then(r => r.json())
      .then(d => { if (d.health) { setBrainHealth(d.health); setHealth(d.health); } })
      .catch(() => {});
  }, [leftPane]);

  // W-G: the atelier -> craft-apps handoff (the 'olympus:open-craft-app' event).
  useEffect(() => {
    const onOpenCraftApp = (e: Event) => {
      const detail = (e as CustomEvent).detail as { app?: string } | undefined;
      setCraftAppFocus(detail?.app ?? 'artcraft-studio');
      useOlympus.getState().setLeftPane('craft-apps');
    };
    window.addEventListener('olympus:open-craft-app', onOpenCraftApp);
    return () => window.removeEventListener('olympus:open-craft-app', onOpenCraftApp);
  }, []);
  useEffect(() => {
    const onFocus = () => {
      fetch('/api/olympus/graph', { cache: 'no-store' })
        .then(r => r.json())
        .then(d => { if (d.health) { setBrainHealth(d.health); setHealth(d.health); } })
        .catch(() => {});
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  useEffect(() => { refreshProjects(); }, [refreshProjects]);
  useEffect(() => {
    const slug = activeProject?.slug;
    const url = slug ? `/api/olympus/graph?project=${encodeURIComponent(slug)}` : '/api/olympus/graph';
    fetch(url, { cache: 'no-store' }).then(r => r.json()).then(d => { setGraphData(d.graph); if (d.health) setBrainHealth(d.health); }).catch(() => {});
  }, [activeProject?.slug]);

  // Editor Bridge migration — one-time lazy migration of any project that
  // still has a vscodium_workspace frontmatter field to external_editor.
  // Idempotent, gated on a localStorage flag.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const MIGRATION_KEY = 'olympus:editor-bridge-migrated';
    if (localStorage.getItem(MIGRATION_KEY) === 'done') return;
    fetch('/api/olympus/editor/detect?migrate=1', { cache: 'no-store' })
      .then(r => r.json())
      .then((d: any) => {
        localStorage.setItem(MIGRATION_KEY, 'done');
        if (d?.migration?.migrated && d.migration.migrated > 0) {
          toast.success(
            `Migrated ${d.migration.migrated} project${d.migration.migrated === 1 ? '' : 's'} from VSCodium to the new Editor Bridge`,
            { description: 'Open the Editor Bridge tab to pick your preferred editor.' },
          );
        }
      })
      .catch(() => {
        // Migration is best-effort; don't bother the user on failure.
        localStorage.setItem(MIGRATION_KEY, 'done');
      });
  }, []);

  // priority-3 patch — check onboarding status on launch. If the user
  // hasn't completed onboarding (~/.olympus/onboarding-completed doesn't exist),
  // show the 3-step wizard.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    fetch('/api/olympus/onboarding', { cache: 'no-store' })
      .then(r => r.json())
      .then((d: any) => {
        // v0.1.59 — first run OR a new version not seen yet opens the guide.
        if (d?.completed === false || d?.needsUpdate === true) {
          setOnboardingOpen(true);
        }
      })
      .catch(() => {});
    const openGuide = () => setOnboardingOpen(true);
    window.addEventListener('olympus:open-guide', openGuide);
    return () => window.removeEventListener('olympus:open-guide', openGuide);
  }, []);

  // SSE activity stream
  useEffect(() => {
    let es: EventSource | null = null;
    let reconnect: any;
    let reconnectDelay = 1000;
    let reconnectAttempts = 0;
    function connect() {
      es = new EventSource('/api/olympus/activity');
      es.onopen = () => { setSseConnected(true); reconnectDelay = 1000; reconnectAttempts = 0; };
      es.onerror = () => { setSseConnected(false); es?.close(); reconnectAttempts++; reconnectDelay = Math.min(reconnectDelay * 2, 30000); reconnect = setTimeout(connect, reconnectDelay); };
      es.onmessage = (e) => {
        try {
          const ev: ActivityEvent = JSON.parse(e.data);
          pushEvent(ev);
          if (ev.type === 'delegation' && ev.from && ev.to) {
            pushPulse(ev.from, ev.to);
            setActiveGod(ev.to);
          } else if (ev.type === 'dispatch' && ev.god) {
            setActiveGod(ev.god);
          }
        } catch {}
      };
    }
    connect();
    return () => { es?.close(); clearTimeout(reconnect); };
  }, [pushEvent, pushPulse, setActiveGod, setSseConnected]);

  // Global keyboard shortcuts.
  //   Cmd/Ctrl+B  -> toggle Focus Mode
  //   Cmd/Ctrl+`  -> switch to the Terminal tab
  //   Cmd/Ctrl+Shift+E -> switch to the Editor Bridge tab
  //   Cmd/Ctrl+P  -> Quick Open fuzzy file finder
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const inField = (e.target as HTMLElement)?.matches?.('input, textarea, [contenteditable]');
      const cmd = e.metaKey || e.ctrlKey;
      if (e.key === '?' && !inField) {
        e.preventDefault();
        setShortcutsOpen(o => !o);
      }
      if (e.key === '/' && !inField) {
        e.preventDefault();
        const searchInput = document.querySelector('input[placeholder*="fuzzy"]') as HTMLInputElement;
        searchInput?.focus();
      }
      // Cmd/Ctrl+B — flip between the terminal stage and the brain box. Keeps
      // the old muscle memory without a focus-mode concept.
      if (cmd && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        const s = useOlympus.getState();
        s.setSurface(s.surface === 'apollo' ? 'brain' : 'apollo');
      }
      // Quick-switch to Terminal tab.
      if (cmd && e.key === '`') {
        e.preventDefault();
        useOlympus.getState().setSurface('terminal');
      }
      // Cmd/Ctrl+Shift+E switches to the Editor Bridge tab.
      if (cmd && e.shiftKey && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        useOlympus.getState().setRightTab('ide');
      }
      // Quick Open (Cmd/Ctrl+P) opens a fuzzy file finder; selecting a
      // file launches the user's external editor on that file.
      if (cmd && !e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        useOlympus.getState().toggleQuickOpen();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // v0.1.0 — verify the BUILD_ID + CSS the running server is actually
  // serving. A stale/partial Next server used to reveal the shell and stack
  // every dynamic panel's loader; now it gets ONE honest repair card.
  useEffect(() => {
    let live = true;
    let tries = 0;
    const check = async () => {
      try {
        const r = await fetch('/api/olympus/boot-check', { cache: 'no-store' });
        const d = await r.json().catch(() => null);
        if (!live) return;
        if (!r.ok || !d?.ok) throw new Error(d?.error || `boot check HTTP ${r.status}`);
      } catch (e: any) {
        if (!live) return;
        if (tries++ < 1) {
          setTimeout(() => { if (live) void check(); }, 1200);
          return;
        }
        setBootError(e?.message || 'the running build did not pass the boot check');
      }
    };
    void check();
    return () => { live = false; };
  }, []);

  if (bootError) {
    return (
      <div
        role="alert"
        data-testid="boot-repair"
        style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0B0C10', color: '#E8E6E1', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', padding: 24 }}
      >
        <div style={{ width: 'min(560px,100%)', border: '1px solid rgba(212,165,116,.35)', borderRadius: 16, padding: 24, background: '#12141A' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#D4A574', fontSize: 12, letterSpacing: '.2em', textTransform: 'uppercase' }}>
            <span style={{ width: 8, height: 8, borderRadius: 99, background: '#D4A574', display: 'inline-block' }} />
            OLYMPUS · build check
          </div>
          <h1 style={{ margin: '16px 0 8px', fontSize: 22, lineHeight: 1.25, color: '#E8E6E1' }}>Build incomplete — the shell did not open.</h1>
          <p style={{ margin: '0 0 10px', fontSize: 12, lineHeight: 1.7, color: '#9A968E' }}>{bootError}</p>
          <p style={{ margin: '0 0 16px', fontSize: 11, lineHeight: 1.7, color: '#9A968E' }}>
            The campaign state is safe on disk. Rebuild/restart the app:
            <code style={{ display: 'block', marginTop: 6, color: '#67C9E8' }}>npm run build:app</code>
            Then close and reopen OLYMPUS. A stale server on port 3737 must be stopped first.
          </p>
          <button
            type="button"
            onClick={() => { try { window.location.reload(); } catch { /* ignore */ } }}
            style={{ border: '1px solid rgba(212,165,116,.45)', background: 'rgba(212,165,116,.12)', color: '#D4A574', borderRadius: 10, padding: '9px 14px', fontSize: 11, cursor: 'pointer' }}
          >
            Retry boot
          </button>
        </div>
      </div>
    );
  }

  return (
    <ChunkErrorBoundary>
    <div suppressHydrationWarning className="h-dvh w-screen flex flex-col bg-olympus-bg text-olympus-text overflow-hidden">
      <NotificationToast />
      {!booting && <PatchNotesOverlay />}
      {booting && (
        <OlympusLoader
          fullscreen
          leaving={bootLeaving}
          progress={Math.min(0.96, (windowLoaded ? 0.3 : 0.08) + (dataReady ? 0.34 : 0) + (sseConnected ? 0.2 : 0) + (pendingPanels === 0 ? 0.12 : 0))}
        />
      )}
      <StatusBar />
      <ProjectTabs />
      <ProjectRestoreNotice />

      <div suppressHydrationWarning className="flex flex-1 min-h-0 flex-col md:flex-row">
        {/* v0.1.45 — the dock: six fullscreen surfaces + Settings. On a phone
            it is the bottom bar; on the desk it is the quiet left rail. */}
        <ActivityBar />

        {/* The stage. Primary surfaces are a fullscreen overlay above an
            always-mounted terminal, so a live stream, transcript or queue is
            never killed by navigation. The split is reserved for `legacy`. */}
        <div className="relative order-1 flex min-h-0 flex-1 flex-col md:order-none">
          <RawGroup groupRef={groupRef} orientation="horizontal" className="flex flex-1 h-full w-full" suppressHydrationWarning>
            <RawPanel id="left" defaultSize={0} minSize={0} collapsible collapsedSize={0} style={{ overflow: 'hidden' }}>
              {null}
            </RawPanel>

            <ResizableHandle withHandle disabled className="pointer-events-none opacity-0" />

            <ResizablePanel id="right" defaultSize={100} minSize={0}>
              <RightPane rightTab={rightTab} setRightTab={setRightTab} compact={surface === 'apollo'} />
            </ResizablePanel>
          </RawGroup>

          {surface === 'legacy' && (
            <div className="absolute inset-0 z-20 bg-olympus-bg" data-stage="legacy">
              <SecondaryStage
                leftPane={leftPane}
                craftAppFocus={craftAppFocus}
                health={brainHealth ?? health}
                active={docVisible}
                projectSlug={activeProject?.slug ?? null}
              />
            </div>
          )}
          {surface === 'screen' && (
            <div className="absolute inset-0 z-20 bg-olympus-bg" data-stage="screen">
              <ChunkErrorBoundary><ScreenStage /></ChunkErrorBoundary>
            </div>
          )}
          {surface !== 'legacy' && surface !== 'screen' && surface !== 'apollo' && (
            <div className="absolute inset-0 z-20 bg-olympus-bg" data-stage={surface}>
              <SurfaceStage surface={surface} health={health} brainHealth={brainHealth} active={docVisible} />
            </div>
          )}
        </div>
      </div>

      {/* Global overlays — not mounted during boot (their chunks are not
          part of the shell; mounting them stacked a loader per dialog). */}
      {!booting && <ShortcutsOverlay open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />}

      {/* Quick Open (Cmd/Ctrl+P). Selecting a file launches the user's external editor on its parent directory. */}
      {!booting && <QuickOpen
        open={quickOpenOpen}
        onClose={() => setQuickOpenOpen(false)}
        onSelect={async (filePath) => {
          // Launch the user's external editor on the file's parent directory.
          // The editor opens with the file visible in its tree.
          const parentDir = filePath.split('/').slice(0, -1).join('/') || '/';
          try {
            const r = await fetch('/api/olympus/editor/launch', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ projectPath: parentDir }),
            });
            const d = await r.json();
            if (!r.ok || !d.ok) {
              throw new Error(d.error || `HTTP ${r.status}`);
            }
            toast.success(`Opened ${d.editorName} on ${parentDir.split('/').pop()}`);
          } catch (e: any) {
            toast.error(`Editor launch failed: ${e.message}`);
          }
        }}
      />}

      {!booting && <SettingsDialog />}
      {!booting && <NewProjectDialog />}

      {/* First-run onboarding wizard. */}
      {!booting && <OnboardingWizard open={onboardingOpen} onClose={() => setOnboardingOpen(false)} />}

      {/* HITL DAG gate toast (approval prompts). */}
      {!booting && <HitlGateToast />}
    </div>
    </ChunkErrorBoundary>
  );
}
const AtelierPanel = dynamic(() => import('@/components/olympus/atelier-panel'), { ssr: false, loading: () => <PanelLoading label="AtelierPanel" /> });
const CraftAppsPanel = dynamic(() => import('@/components/olympus/craft-apps-panel'), { ssr: false, loading: () => <PanelLoading label="CraftAppsPanel" /> });
