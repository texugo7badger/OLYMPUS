/**
 * Olympus UI state (Zustand) — graph data, selected node, active god,
 * Compact Brain button state, filter sidebar, SSE events, and project
 * context.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { create } from 'zustand';
import type { LucideIcon } from 'lucide-react';
import {
  Sun, Hammer, Bird, Compass, Target, Wine, Flower2, Flame, BookMarked, Orbit,
} from 'lucide-react';
import { upsertProjectTab, nextActiveTabId, parseProjectTabsState, serializeProjectTabsState } from './project-tab-utils';

/* ------------------------------------------------------------------ */
/* GOD ICONS — single source of truth (NO emoji anywhere in the UI).   */
/*                                                                      */
/* Callimachus (the vault librarian / curator) is the 9th god. Uses     */
/* BookMarked — a unique glyph that doesn't collide with the other 8.   */
/* ------------------------------------------------------------------ */
export const GOD_ICONS: Record<string, LucideIcon> = {
  apollo: Sun,
  atlas: Orbit,
  hephaestus: Hammer,
  athena: Bird,
  hermes: Compass,
  artemis: Target,
  dionysus: Wine,
  persephone: Flower2,
  prometheus: Flame,
  callimachus: BookMarked,
};

export const GOD_IDS = Object.keys(GOD_ICONS);

/** God accents follow the ACTIVE theme (CSS variables, not frozen hexes). */
export const GOD_COLORS: Record<string, string> = {
  apollo: 'var(--olympus-gold)',
  atlas: 'var(--olympus-amber-soft)',
  hephaestus: 'var(--olympus-amber)',
  athena: 'var(--olympus-cyan)',
  hermes: 'var(--olympus-teal)',
  artemis: 'var(--olympus-purple)',
  dionysus: 'var(--olympus-green)',
  persephone: 'var(--olympus-blue)',
  prometheus: 'var(--olympus-red)',
  callimachus: 'var(--olympus-purple)',
};

/** God domains — short descriptors for the god-detail panel. */
export const GOD_DOMAINS: Record<string, string> = {
  apollo: 'Planner — Architecture, Spec, User Contract',
  atlas: 'Orchestrator — Dispatch, Execution, Sync',
  hephaestus: 'Backend / Infrastructure',
  athena: 'Frontend / UX-UI / Design',
  hermes: 'Integrations / APIs / MCPs',
  artemis: 'Security / Auditing',
  dionysus: 'QA / Testing / Edge Cases',
  persephone: 'Database / Persistence',
  prometheus: 'DevOps / CI-CD / Deploy',
  callimachus: 'Vault curator — Instincts, Compaction',
};

/** Lookup helper: returns the lucide icon component for a god id. */
export function godIcon(god: string | undefined | null): LucideIcon | null {
  if (!god) return null;
  return GOD_ICONS[god] ?? null;
}

/* ------------------------------------------------------------------ */
/* Pastel palette (Issue 11) — exposed for inline styles.              */
/* ------------------------------------------------------------------ */
export const PASTEL = {
  gold:        '#D4A574',
  amber:       '#C4956A',
  blue:        '#6B8FB5',
  green:       '#7BAE8E',
  amberSoft:   '#C4A265',
  purple:      '#9B7BAE',
  teal:        '#6BAE9B',
  red:         '#C4756A',
  cyan:        '#6BAEB5',
  grayText:    '#8B8B8B',
  grayPrimary: '#B8B8B8',
  bg:          '#0A0E16',
  panel:       '#0E1320',
  card:        '#121826',
} as const;

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */
export interface ActivityEvent {
  type: string;
  from?: string;
  to?: string;
  god?: string;
  subagent?: string;
  task?: string;
  tool?: string;
  file?: string;
  msg?: string;
  ts: string;
  [k: string]: any;
}

export interface CompactPhase {
  id: number;
  name: string;
  status: 'pending' | 'start' | 'done';
  fixed?: number;
  desc?: string;
}

type CompactState = 'idle' | 'cooldown' | 'in-progress' | 'undo-window';

/** v0.1.45 — the primary fullscreen surfaces of the Shell 2.0 stage. */
export type SurfaceId = 'apollo' | 'terminal' | 'global' | 'brain' | 'preview' | 'gods' | 'cost' | 'more' | 'market' | 'skills' | 'builds' | 'legacy' | 'screen';

export type CustomScreenKind = 'terminal' | 'preview' | 'dashboard' | 'browser' | 'split-terminal-preview' | 'split-terminal-dashboard' | 'split-custom';
/** v0.2.4 — the panes a user can combine in a custom split screen. */
export type ScreenPaneKind = 'terminal' | 'preview' | 'dashboard' | 'browser';
export type ScreenLayout = 'row' | 'column';
export const SCREEN_PANE_KINDS: ScreenPaneKind[] = ['terminal', 'preview', 'dashboard', 'browser'];
export const CUSTOM_SCREEN_KINDS: CustomScreenKind[] = ['terminal', 'preview', 'dashboard', 'browser', 'split-terminal-preview', 'split-terminal-dashboard', 'split-custom'];
export interface CustomScreen {
  id: string;
  kind: CustomScreenKind;
  title: string;
  createdAt: string;
  /** v0.2.4 — custom split panes (2–4) and layout. */
  panes?: ScreenPaneKind[];
  layout?: ScreenLayout;
}
/** v0.2.4 — reusable split-screen presets composed by the user. */
export interface ScreenPreset {
  id: string;
  name: string;
  panes: ScreenPaneKind[];
  layout: ScreenLayout;
  createdAt: string;
}
const SCREENS_KEY = 'olympus-custom-screens-v1';
const SCREEN_PRESETS_KEY = 'olympus-screen-presets-v1';
function normalizeScreenPanes(input: unknown): ScreenPaneKind[] | null {
  if (!Array.isArray(input)) return null;
  const out: ScreenPaneKind[] = [];
  for (const raw of input) {
    if (typeof raw !== 'string') continue;
    const pane = raw as ScreenPaneKind;
    if (SCREEN_PANE_KINDS.includes(pane) && !out.includes(pane)) out.push(pane);
  }
  return out.length >= 2 ? out.slice(0, 4) : null;
}
function readPersistedScreens(): CustomScreen[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = JSON.parse(window.localStorage.getItem(SCREENS_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    const valid = new Set<CustomScreenKind>(CUSTOM_SCREEN_KINDS);
    return raw
      .filter((s: any) => s && typeof s.id === 'string' && typeof s.title === 'string' && valid.has(s.kind))
      .map((s: any) => {
        const panes = normalizeScreenPanes(s.panes);
        return {
          ...s,
          ...(panes ? { panes, layout: s.layout === 'column' ? 'column' : 'row' } : {}),
        };
      })
      .slice(-20);
  } catch { return []; }
}
function persistScreens(screens: CustomScreen[]): void {
  try { if (typeof window !== 'undefined') window.localStorage.setItem(SCREENS_KEY, JSON.stringify(screens.slice(-20))); } catch { /* private */ }
}
function readPersistedScreenPresets(): ScreenPreset[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = JSON.parse(window.localStorage.getItem(SCREEN_PRESETS_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    const out: ScreenPreset[] = [];
    for (const p of raw) {
      if (!p || typeof p.id !== 'string' || typeof p.name !== 'string') continue;
      const panes = normalizeScreenPanes(p.panes);
      if (!panes) continue;
      out.push({
        id: p.id, name: p.name, panes,
        layout: p.layout === 'column' ? 'column' : 'row',
        createdAt: typeof p.createdAt === 'string' ? p.createdAt : new Date().toISOString(),
      });
    }
    return out.slice(-20);
  } catch { return []; }
}
function persistScreenPresets(presets: ScreenPreset[]): void {
  try { if (typeof window !== 'undefined') window.localStorage.setItem(SCREEN_PRESETS_KEY, JSON.stringify(presets.slice(-20))); } catch { /* private */ }
}
const PINS_KEY = 'olympus:pinned-panes-v1';
// v0.2.1 — LLM Strategy and Skills are pinned by default (the user can still toggle).
const DEFAULT_PINNED_PANES = ['strategy', 'skills'];
function readPinnedPanes(): string[] {
  try {
    if (typeof window === 'undefined') return [...DEFAULT_PINNED_PANES];
    const stored = window.localStorage.getItem(PINS_KEY);
    if (stored == null) return [...DEFAULT_PINNED_PANES];
    const raw = JSON.parse(stored || '[]');
    return Array.isArray(raw) ? raw.filter((x) => typeof x === 'string').slice(0, 8) : [...DEFAULT_PINNED_PANES];
  } catch { return []; }
}
function persistPinnedPanes(list: string[]): void {
  try { if (typeof window !== 'undefined') window.localStorage.setItem(PINS_KEY, JSON.stringify(list.slice(0, 8))); } catch { /* private */ }
}

/* ------------------------------------------------------------------ */
/* Project context types (mirrors src/lib/project-context.ts).         */
/* Client-side lightweight shape — server validates against the vault. */
/* ------------------------------------------------------------------ */
export interface ProjectNote {
  slug: string;
  name: string;
  path: string;
  stacks: string[];
  created: string;
  last_active: string;
  description?: string;
  vscodium_workspace?: string;
  /** Phase 2 (Live Preview): dev-server port. Default 3000. */
  livePreviewPort?: number;
  /** v0.0.45 — the project's own campaign status at a glance. */
  brief?: { status: 'running' | 'parked' | 'done' | 'idle'; completed: number; total: number; parked: number; updatedAt: string | null };
}

export type ProjectFilterMode = 'strict' | 'cross-stack' | 'browsing';

/** v0.1.25 — one open project tab. `id` is the project slug (stable). */
export interface ProjectTab {
  id: string;
  project: ProjectNote;
}

const PROJECT_TABS_KEY = 'olympus-project-tabs-v1';
function readPersistedTabs(): { tabs: ProjectTab[]; active: string | null } {
  try {
    if (typeof window === 'undefined') return { tabs: [], active: null };
    return parseProjectTabsState<ProjectTab>(window.localStorage.getItem(PROJECT_TABS_KEY));
  } catch { return { tabs: [], active: null }; }
}
function persistTabs(tabs: ProjectTab[], active: string | null): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(PROJECT_TABS_KEY, serializeProjectTabsState(tabs, active));
  } catch { /* private mode */ }
}

/* ------------------------------------------------------------------ */
/* LLM strategy type (mirrors src/lib/model-strategies.ts).            */
/* 4 GO + 3 Zen + local + user-defined custom-*.                       */
/* ------------------------------------------------------------------ */
export type LLMStrategy =
  | 'go-ultra'
  | 'go-quality'
  | 'go-max-quality'
  | 'go-balanced'
  | 'go-budget'
  | 'go-eco'
  | 'zen-max-quality'
  | 'zen-balanced'
  | 'zen-budget'
  | 'local'
  | `custom-${string}`;

interface OlympusStore {
  graphData: { nodes: any[]; links: any[] } | null;
  setGraphData: (g: { nodes: any[]; links: any[] }) => void;
  selectedNode: any | null;
  setSelectedNode: (n: any | null) => void;
  activeGod: string | null;
  setActiveGod: (g: string | null) => void;
  /** W-D1: the user's CLICKED god — the persistent selection, distinct from
   *  activeGod (the live-session god that SSE events and every chat submit
   *  reset). The ActivityBar ring keys on this; the pulse dot stays activeGod. */
  selectedGod: string | null;
  setSelectedGod: (g: string | null) => void;
  filters: {
    god: boolean; skill: boolean; instinct: boolean;
    project: boolean; knowledge: boolean; evolved: boolean;
    minConfidence: number;
    /** New: scope filter for instincts. */
    scopeGlobal: boolean;
    scopeStack: boolean;
    scopeProject: boolean;
    /** New: show cross-stack instincts (rule 2b) with a tint. */
    showCrossStack: boolean;
  };
  toggleFilter: (key: keyof OlympusStore['filters']) => void;
  setMinConfidence: (v: number) => void;
  /**
   * Symphony (v1.0) — node-graph filter mode.
   * When enabled, the brain atlas renders vibrational ring overlays on
   * every visible node, color-coded by the node's last coherence reading.
   * Symphony is ALWAYS ON — it is the standard language between Gods and
   * Demigods. There is no toggle; the overlay is always present.
   */
  symphonyCoherenceWarning: number; // default 0.70 (matches protocol.ts)
  events: ActivityEvent[];
  pushEvent: (e: ActivityEvent) => void;
  pulses: { from: string; to: string; id: number; ts: string }[];
  pushPulse: (from: string, to: string) => void;
  compactState: CompactState;
  compactPhases: CompactPhase[];
  compactCooldownEnds: number | null;
  compactUndoEnds: number | null;
  compactRunId: string | null;
  /**
   * Mid-task guard for the Compact Brain button. True when a god/task
   * is actively running; false when idle. Disables the Compact Brain
   * button (prevents concurrent vault mutation).
   */
  isTaskRunning: boolean;
  activeTaskId: string | null;
  setTaskRunning: (running: boolean, taskId?: string | null) => void;
  setCompactState: (s: CompactState) => void;
  setCompactPhases: (p: CompactPhase[]) => void;
  updatePhase: (id: number, patch: Partial<CompactPhase>) => void;
  startCooldown: (seconds: number) => void;
  startUndoWindow: (minutes: number, runId: string) => void;
  clearCompact: () => void;
  leftPane:
    | 'brain' | 'god-intelligence' | 'cost' | 'timeline' | 'provider-settings'
    | 'god-detail' | 'live-preview' | 'mcp-config' | 'benchmarks' | 'atelier'
    | 'craft-apps' | 'references' | 'logs' | 'strategy' | 'vault' | 'skills';
  setLeftPane: (p: OlympusStore['leftPane']) => void;
  /**
   * v0.1.45 — Shell 2.0: one fullscreen surface at a time.
   *
   * `terminal` is the default stage (the walk's front door). `brain`,
   * `preview`, `gods`, `cost` and `more` are the other primary screens.
   * `legacy` keeps the split view for the secondary panes opened from the
   * More grid (craft, logs, references, MCP, strategy, benchmarks, ...).
   */
  surface: SurfaceId;
  setSurface: (s: SurfaceId) => void;
  /** v0.1.53 — user-created screens (extra terminal, preview, dashboard, split). */
  customScreens: CustomScreen[];
  activeScreenId: string | null;
  /** v0.1.69 — secondary panes the user pinned to the left dock (persisted). */
  pinnedPanes: string[];
  togglePinPane: (id: string) => void;
  addCustomScreen: (kind: CustomScreenKind, opts?: { title?: string; panes?: ScreenPaneKind[]; layout?: ScreenLayout }) => void;
  removeCustomScreen: (id: string) => void;
  setActiveScreen: (id: string) => void;
  /** v0.2.4 — user-defined split-screen presets (persisted). */
  screenPresets: ScreenPreset[];
  saveScreenPreset: (input: { name?: string; panes: ScreenPaneKind[]; layout?: ScreenLayout }) => void;
  removeScreenPreset: (id: string) => void;
  applyScreenPreset: (id: string) => void;
  /**
   * v0.1.27 — per-tab pane memory. Switching projects restores the pane and
   * right tab that tab was last using; a background tab's Cost/Logs/Activity
   * view never leaks into the foreground tab.
   */
  tabUi: Record<string, { leftPane: OlympusStore['leftPane']; rightTab: OlympusStore['rightTab'] }>;
  /**
   * rightTab now includes 'ide' (Monaco editor + file explorer + terminal)
   * alongside 'terminal' (chat), 'editor' (vault summary), and 'frames'.
   */
  rightTab: 'terminal' | 'editor' | 'frames' | 'ide';
  setRightTab: (t: OlympusStore['rightTab']) => void;
  bottomOpen: boolean;
  toggleBottom: () => void;
  filterSidebarCollapsed: boolean;
  toggleFilterSidebar: () => void;
  setFilterSidebarCollapsed: (b: boolean) => void;
  /**
   * Focus Mode: collapses the left dashboard so the right pane can take
   * the full window width. Toggled from the StatusBar.
   */
  focusMode: boolean;
  toggleFocusMode: () => void;
  setFocusMode: (b: boolean) => void;
  /**
   * Quick Open dialog (Cmd/Ctrl+P). Shows a modal with a fuzzy file finder;
   * selecting a file opens it in the IDE tab's Monaco editor.
   */
  quickOpenOpen: boolean;
  setQuickOpenOpen: (b: boolean) => void;
  toggleQuickOpen: () => void;
  /**
   * The file to open in the IDE tab's Monaco editor. Set by QuickOpen
   * when the user selects a file.
   */
  ideFilePath: string | null;
  setIdeFilePath: (p: string | null) => void;
  /**
   * Optional root override for the IDE's active file. When set, the Monaco
   * editor + file API use this safe root instead of the default. Used when
   * opening vault files where the vault root differs from the project root.
   */
  ideFileRoot: string | null;
  setIdeFileRoot: (r: string | null) => void;
  /**
   * IDE document tab management (VS Code-like). Tracks open files,
   * pinned tabs, and the active tab.
   */
  openTabs: string[];
  pinnedTabs: string[];
  openTab: (path: string) => void;
  closeTab: (path: string) => void;
  togglePinTab: (path: string) => void;
  setActiveTab: (path: string) => void;
  settingsOpen: boolean;
  setSettingsOpen: (b: boolean) => void;
  /** v0.2.2 — Apollo Global console (pinned in the status bar). */
  globalOpen: boolean;
  setGlobalOpen: (b: boolean) => void;
  editorPath: string | null;
  setEditorPath: (p: string | null) => void;
  sseConnected: boolean;
  setSseConnected: (b: boolean) => void;

  /* ─── Project context ──────────────────────────────────────────── */
  activeProject: ProjectNote | null;
  /** v0.1.6 — the last project, shown as "Continue <slug>" on a clean boot. */
  lastProject: ProjectNote | null;
  /** v0.1.14 — a project/campaign restored after a process restart. */
  restoreNotice: string | null;
  dismissRestoreNotice: () => void;
  projectsBootstrapped: boolean;
  setActiveProject: (p: ProjectNote | null) => void;
  /** Phase 2 (P4.D): set active project by slug. */
  setActiveProjectBySlug: (slug: string | null) => Promise<void>;
  /** v0.1.25 — the open project tabs (one isolated terminal each). */
  projectTabs: ProjectTab[];
  activeProjectTabId: string | null;
  projectTabsHydrated: boolean;
  hydrateProjectTabs: () => void;
  openProjectTab: (p: ProjectNote) => void;
  closeProjectTab: (id: string) => void;
  setActiveProjectTab: (id: string) => void;
  /** v0.1.25 — per-tab terminal activity (for the tab dot and close guard). */
  projectTabBusy: Record<string, boolean>;
  setProjectTabBusy: (slug: string, busy: boolean) => void;
  availableProjects: ProjectNote[];
  setAvailableProjects: (p: ProjectNote[]) => void;
  refreshProjects: () => Promise<void>;
  projectFilterMode: ProjectFilterMode;
  setProjectFilterMode: (m: ProjectFilterMode) => void;
  newProjectDialogOpen: boolean;
  setNewProjectDialogOpen: (b: boolean) => void;
  /**
   * @deprecated Always null. The old code-server flow was replaced by the
   * Editor Bridge. Use /api/olympus/editor/* routes instead.
   */
  vscodiumState: {
    pid: number | null;
    projectSlug: string | null;
    projectPath: string | null;
    url: string;
    startedAt: string | null;
  } | null;
  /** @deprecated Always sets to null — see vscodiumState. */
  setVscodiumState: (s: OlympusStore['vscodiumState']) => void;

  /* ─── LLM strategy (v6.0) ────────────────────────────────────── */
  /** The active LLM strategy (default: 'go-balanced'). */
  llmStrategy: LLMStrategy;
  /** Set the LLM strategy (persists to ~/.olympus/llm-providers.json via API). */
  setLlmStrategy: (s: LLMStrategy) => void;
}

let pulseId = 0;

export const useOlympus = create<OlympusStore>((set, get) => ({
  graphData: null,
  setGraphData: (g) => set({ graphData: g }),
  selectedNode: null,
  setSelectedNode: (n) => {
    set({ selectedNode: n });
    if (n?.type === 'god') set({ leftPane: 'god-detail', surface: 'gods' });
  },
  activeGod: null,
  setActiveGod: (g) => set({ activeGod: g }),
  selectedGod: null,
  setSelectedGod: (g) => set({ selectedGod: g }),
  filters: {
    // Brain view reduced to three categories: Gods, Instincts, Knowledge.
    // The skill / evolved / project booleans remain for backward compat
    // but are always false — the Brain renderer hard-excludes those types.
    god: true, instinct: true, knowledge: true,
    skill: false, evolved: false, project: false,
    minConfidence: 0.65,
    scopeGlobal: true, scopeStack: true, scopeProject: true,
    showCrossStack: false,
  },
  toggleFilter: (key) =>
    set((s) => ({ filters: { ...s.filters, [key]: !s.filters[key] } })),
  setMinConfidence: (v) =>
    set((s) => ({ filters: { ...s.filters, minConfidence: v } })),
  /**
   * Symphony (v1.0) — always-on. The brain atlas overlays
   * vibrational rings on every visible node as the standard visualization
   * of God↔Demigod Symphony state.
   */
  symphonyCoherenceWarning: 0.7,
  events: [],
  pushEvent: (e) => set((s) => ({ events: [...s.events.slice(-199), e] })),
  pulses: [],
  pushPulse: (from, to) => {
    pulseId += 1;
    const p = { from, to, id: pulseId, ts: new Date().toISOString() };
    set((s) => ({ pulses: [...s.pulses.slice(-12), p] }));
  },
  compactState: 'idle',
  compactPhases: [
    { id: 1, name: 'complete aliases', status: 'pending' },
    { id: 2, name: 'merge duplicates', status: 'pending' },
    { id: 3, name: 'fix dead links', status: 'pending' },
    { id: 4, name: 'link orphans', status: 'pending' },
    { id: 5, name: 'expand empty pages', status: 'pending' },
  ],
  compactCooldownEnds: null,
  compactUndoEnds: null,
  compactRunId: null,
  isTaskRunning: false,
  activeTaskId: null,
  setTaskRunning: (running, taskId = null) =>
    set({ isTaskRunning: running, activeTaskId: running ? taskId : null }),
  setCompactState: (s) => set({ compactState: s }),
  setCompactPhases: (p) => set({ compactPhases: p }),
  updatePhase: (id, patch) =>
    set((s) => ({
      compactPhases: s.compactPhases.map((p) =>
        p.id === id ? { ...p, ...patch } : p,
      ),
    })),
  startCooldown: (seconds) =>
    set({ compactState: 'cooldown', compactCooldownEnds: Date.now() + seconds * 1000 }),
  startUndoWindow: (minutes, runId) =>
    set({
      compactState: 'undo-window',
      compactUndoEnds: Date.now() + minutes * 60 * 1000,
      compactRunId: runId,
    }),
  clearCompact: () =>
    set({
      compactState: 'idle', compactCooldownEnds: null,
      compactUndoEnds: null, compactRunId: null,
    }),
  // v0.1.38 — boot into the light dashboard, not the WebGL2 brain. The 3D
  // atlas remains one click away (and is capped/lazy in software mode); the
  // first paint must not depend on a 3D chunk on this class of hardware.
  // v0.1.45 — the walk's front door is Apollo. The command box is its own
  // surface; the brain is one box away. The split is reserved for secondary
  // panes.
  surface: 'apollo',
  setSurface: (s) => set((state) => {
    if (s === 'apollo' || s === 'terminal') return { surface: s, rightTab: 'terminal' };
    if (s === 'brain') return { surface: s, leftPane: 'brain' };
    if (s === 'preview') return { surface: s, leftPane: 'live-preview' };
    if (s === 'gods') return { surface: s, leftPane: 'god-detail' };
    if (s === 'cost') return { surface: s, leftPane: 'cost' };
    if (s === 'more') return { surface: s };
    if (s === 'market' || s === 'skills' || s === 'builds' || s === 'screen') return { surface: s };
    return { surface: s, leftPane: state.leftPane };
  }),
  customScreens: [],
  activeScreenId: null,
  screenPresets: readPersistedScreenPresets(),
  pinnedPanes: readPinnedPanes(),
  togglePinPane: (id) => set((state) => {
    const has = state.pinnedPanes.includes(id);
    const pinnedPanes = has ? state.pinnedPanes.filter((x) => x !== id) : [...state.pinnedPanes, id].slice(0, 8);
    persistPinnedPanes(pinnedPanes);
    return { pinnedPanes };
  }),
  addCustomScreen: (kind, opts) => set((state) => {
    const titles: Record<CustomScreenKind, string> = {
      terminal: 'Terminal', preview: 'Preview',
      dashboard: 'Dashboard', browser: 'Navegador',
      'split-terminal-preview': 'Terminal + Preview',
      'split-terminal-dashboard': 'Terminal + Dashboard',
      'split-custom': 'Custom split',
    };
    const paneLabels: Record<ScreenPaneKind, string> = {
      terminal: 'Terminal', preview: 'Preview', dashboard: 'Dashboard', browser: 'Browser',
    };
    const isSplit = kind === 'split-terminal-preview' || kind === 'split-terminal-dashboard' || kind === 'split-custom';
    const fallbackPanes: ScreenPaneKind[] = kind === 'split-terminal-dashboard' ? ['terminal', 'dashboard'] : ['terminal', 'preview'];
    const panes = isSplit ? (normalizeScreenPanes(opts?.panes) ?? fallbackPanes) : undefined;
    const layout: ScreenLayout | undefined = isSplit ? (opts?.layout === 'column' ? 'column' : 'row') : undefined;
    const customTitle = typeof opts?.title === 'string' ? opts.title.trim() : '';
    const baseTitle = customTitle
      || (kind === 'split-custom' && panes ? panes.map((pane) => paneLabels[pane]).join(' + ') : titles[kind]);
    const same = state.customScreens.filter((s) => s.kind === kind).length;
    const screen: CustomScreen = {
      id: `scr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      kind,
      title: `${baseTitle}${same && !customTitle ? ` ${same + 1}` : ''}`,
      createdAt: new Date().toISOString(),
      ...(panes ? { panes, layout } : {}),
    };
    const customScreens = [...state.customScreens, screen].slice(-20);
    persistScreens(customScreens);
    return { customScreens, activeScreenId: screen.id, surface: 'screen' as SurfaceId };
  }),
  saveScreenPreset: (input) => set((state) => {
    const panes = normalizeScreenPanes(input.panes);
    if (!panes) return {};
    const paneLabels: Record<ScreenPaneKind, string> = {
      terminal: 'Terminal', preview: 'Preview', dashboard: 'Dashboard', browser: 'Browser',
    };
    const layout: ScreenLayout = input.layout === 'column' ? 'column' : 'row';
    const name = (typeof input.name === 'string' ? input.name.trim() : '') || panes.map((pane) => paneLabels[pane]).join(' + ');
    const existing = state.screenPresets.findIndex((p) => p.name.toLowerCase() === name.toLowerCase());
    const preset: ScreenPreset = {
      id: existing >= 0 ? state.screenPresets[existing].id : `spr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name, panes, layout, createdAt: new Date().toISOString(),
    };
    const screenPresets = existing >= 0
      ? state.screenPresets.map((p, i) => (i === existing ? preset : p))
      : [...state.screenPresets, preset].slice(-20);
    persistScreenPresets(screenPresets);
    return { screenPresets };
  }),
  removeScreenPreset: (id) => set((state) => {
    const screenPresets = state.screenPresets.filter((p) => p.id !== id);
    persistScreenPresets(screenPresets);
    return { screenPresets };
  }),
  applyScreenPreset: (id) => {
    const preset = get().screenPresets.find((p) => p.id === id);
    if (!preset) return;
    get().addCustomScreen('split-custom', { title: preset.name, panes: preset.panes, layout: preset.layout });
  },
  removeCustomScreen: (id) => set((state) => {
    const customScreens = state.customScreens.filter((s) => s.id !== id);
    persistScreens(customScreens);
    const activeScreenId = state.activeScreenId === id
      ? (customScreens[customScreens.length - 1]?.id ?? null)
      : state.activeScreenId;
    return {
      customScreens, activeScreenId,
      ...(state.surface === 'screen' && !activeScreenId ? { surface: 'apollo' as SurfaceId } : {}),
    };
  }),
  setActiveScreen: (id) => set((state) => (
    state.customScreens.some((s) => s.id === id) ? { activeScreenId: id, surface: 'screen' as SurfaceId } : {}
  )),
  leftPane: 'god-intelligence',
  setLeftPane: (p) => set({
    leftPane: p,
    // A secondary pane is a split-view destination; the primary screens keep
    // their stage. This preserves every existing deep-link in the app.
    surface: p === 'brain' ? 'brain'
      : p === 'live-preview' ? 'preview'
      : p === 'cost' ? 'cost'
      : p === 'god-intelligence' ? 'gods'
      : 'legacy',
  }),
  rightTab: 'terminal',
  setRightTab: (t) => set({ rightTab: t }),
  tabUi: {},
  bottomOpen: false,
  toggleBottom: () => set((s) => ({ bottomOpen: !s.bottomOpen })),
  filterSidebarCollapsed: true,
  toggleFilterSidebar: () =>
    set((s) => ({ filterSidebarCollapsed: !s.filterSidebarCollapsed })),
  setFilterSidebarCollapsed: (b) => set({ filterSidebarCollapsed: b }),
  /* Focus Mode (collapsible left dashboard). */
  focusMode: false,
  toggleFocusMode: () => set((s) => ({ focusMode: !s.focusMode })),
  setFocusMode: (b) => set({ focusMode: b }),
  /* Quick Open dialog + IDE file path. */
  quickOpenOpen: false,
  setQuickOpenOpen: (b) => set({ quickOpenOpen: b }),
  toggleQuickOpen: () => set((s) => ({ quickOpenOpen: !s.quickOpenOpen })),
  ideFilePath: null,
  setIdeFilePath: (p) => set({ ideFilePath: p, rightTab: 'ide' }),
  // IDE file root override (for vault files).
  ideFileRoot: null,
  setIdeFileRoot: (r) => set({ ideFileRoot: r }),
  /* IDE document tab management. */
  openTabs: [],
  pinnedTabs: [],
  openTab: (path) => set((s) => {
    if (s.openTabs.includes(path)) {
      // Already open — just activate it.
      return { ideFilePath: path, rightTab: 'ide' };
    }
    // New tab — add it. Pinned tabs stay left, unpinned tabs go right.
    return { openTabs: [...s.openTabs, path], ideFilePath: path, rightTab: 'ide' };
  }),
  closeTab: (path) => set((s) => {
    const idx = s.openTabs.indexOf(path);
    const newTabs = s.openTabs.filter(t => t !== path);
    const newPinned = s.pinnedTabs.filter(t => t !== path);
    // If we're closing the active tab, switch to the next one (or previous).
    let newActive = s.ideFilePath;
    if (s.ideFilePath === path) {
      if (newTabs.length === 0) {
        newActive = null;
      } else if (idx >= newTabs.length) {
        newActive = newTabs[newTabs.length - 1];
      } else {
        newActive = newTabs[idx] || newTabs[newTabs.length - 1];
      }
    }
    return { openTabs: newTabs, pinnedTabs: newPinned, ideFilePath: newActive };
  }),
  togglePinTab: (path) => set((s) => {
    if (s.pinnedTabs.includes(path)) {
      return { pinnedTabs: s.pinnedTabs.filter(t => t !== path) };
    }
    return { pinnedTabs: [...s.pinnedTabs, path] };
  }),
  setActiveTab: (path) => set({ ideFilePath: path, rightTab: 'ide' }),
  settingsOpen: false,
  setSettingsOpen: (b) => set({ settingsOpen: b }),
  globalOpen: false,
  setGlobalOpen: (b) => set({ globalOpen: b }),
  editorPath: null,
  setEditorPath: (p) => set({ editorPath: p, rightTab: 'editor' }),
  sseConnected: false,
  setSseConnected: (b) => set({ sseConnected: b }),

  /* ─── Project context ──────────────────────────────────────────── */
  activeProject: null,
  lastProject: null,
  restoreNotice: null,
  dismissRestoreNotice: () => set({ restoreNotice: null }),
  projectsBootstrapped: false,
  projectTabs: [],
  activeProjectTabId: null,
  projectTabsHydrated: false,
  projectTabBusy: {},
  hydrateProjectTabs: () => {
    if (get().projectTabsHydrated) return;
    const stored = readPersistedTabs();
    const current = get().projectTabs;
    let merged = current;
    for (const tab of stored.tabs) merged = upsertProjectTab(merged, tab);
    // The boot project wins on a cold start; the stored active tab wins when
    // there is no boot selection. Never activate a tab that is not open.
    const bootSlug = get().activeProject?.slug ?? null;
    const active = bootSlug && merged.some((t) => t.id === bootSlug)
      ? bootSlug
      : (stored.active && merged.some((t) => t.id === stored.active) ? stored.active : get().activeProjectTabId);
    set({ projectTabs: merged, activeProjectTabId: active, projectTabsHydrated: true });
    persistTabs(merged, active);
    if (!get().activeProject && active) {
      const tab = merged.find((t) => t.id === active);
      if (tab) get().setActiveProject(tab.project);
    }
  },
  openProjectTab: (p) => {
    get().setActiveProject(p);
  },
  closeProjectTab: (id) => {
    const tabs = get().projectTabs;
    if (!tabs.some((t) => t.id === id)) return;
    const wasActive = get().activeProjectTabId === id;
    const nextId = wasActive ? nextActiveTabId(tabs, id) : get().activeProjectTabId;
    const next = tabs.filter((t) => t.id !== id);
    const tabUi = { ...get().tabUi };
    delete tabUi[id];
    set({ projectTabs: next, activeProjectTabId: nextId, tabUi });
    persistTabs(next, nextId);
    if (wasActive) {
      const tab = next.find((t) => t.id === nextId) ?? null;
      get().setActiveProject(tab?.project ?? null);
    }
    // v0.1.27 — closing a tab releases its idle runtime (warm lane server +
    // preview) after the tab is really gone. The route refuses with 409 when
    // a walk supervisor is still alive, so closing a tab never cuts a
    // campaign that is still working; the lane simply stays warm.
    fetch('/api/olympus/lanes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'hibernate', slug: id }),
    }).catch(() => {});
  },
  setActiveProjectTab: (id) => {
    if (get().activeProjectTabId === id) return;
    const tab = get().projectTabs.find((t) => t.id === id);
    if (tab) get().setActiveProject(tab.project);
  },
  setProjectTabBusy: (slug, busy) => set((state) => {
    if (!slug || Boolean(state.projectTabBusy[slug]) === busy) return state;
    const next = { ...state.projectTabBusy };
    if (busy) next[slug] = true;
    else delete next[slug];
    return { projectTabBusy: next };
  }),
  setActiveProject: (p) => {
    let tabs = get().projectTabs;
    let activeId = get().activeProjectTabId;
    const prevSlug = get().activeProject?.slug ?? null;
    const tabUi = { ...get().tabUi };
    if (prevSlug) {
      tabUi[prevSlug] = { leftPane: get().leftPane, rightTab: get().rightTab };
    }
    const restored = p?.slug ? tabUi[p.slug] : undefined;
    if (p) {
      tabs = upsertProjectTab(tabs, { id: p.slug, project: p });
      activeId = p.slug;
    } else {
      activeId = null;
    }
    set({
      activeProject: p,
      projectTabs: tabs,
      activeProjectTabId: activeId,
      tabUi,
      ...(restored ? { leftPane: restored.leftPane, rightTab: restored.rightTab } : {}),
      ...(p ? { lastProject: p } : {}),
    });
    if (get().projectTabsHydrated) persistTabs(tabs, activeId);
    fetch('/api/olympus/projects/active', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: p?.slug ?? null }),
    }).catch(() => {});
  },
  setActiveProjectBySlug: async (slug) => {
    if (slug === null) { get().setActiveProject(null); return; }
    let project = get().availableProjects.find(p => p.slug === slug) || null;
    if (!project) { await get().refreshProjects(); project = get().availableProjects.find(p => p.slug === slug) || null; }
    get().setActiveProject(project);
  },
  availableProjects: [],
  setAvailableProjects: (p) => set({ availableProjects: p }),
  refreshProjects: async () => {
    try {
      // v0.1.6 — the FIRST read is the clean boot: the server clears the
      // active pointer and returns the last project as a suggestion. Later
      // reads never overwrite the user's explicit selection.
      const boot = !get().projectsBootstrapped;
      const r = await fetch(`/api/olympus/projects${boot ? '?boot=1' : ''}`);
      const d = await r.json();
      const projects: ProjectNote[] = Array.isArray(d.projects) ? d.projects : [];
      // Refresh the open tabs' metadata without dropping a tab whose project
      // is temporarily missing from the list (a transient read must not close
      // a live terminal). A tab for a deleted project stays until the user
      // closes it, so its conversation is never lost silently.
      const bySlug = new Map(projects.map((p) => [p.slug, p]));
      const refreshed = get().projectTabs.map((t) => {
        const fresh = bySlug.get(t.project.slug);
        if (!fresh) return t;
        // Keep the object identity when nothing changed: a terminal effect
        // keyed on the project must not re-run on every project poll.
        return JSON.stringify(fresh) === JSON.stringify(t.project) ? t : { id: t.id, project: fresh };
      });
      set({ availableProjects: projects, projectsBootstrapped: true, projectTabs: refreshed });
      if (boot) {
        // A recovered campaign or the persisted active project is the truth.
        const restored = Boolean(d.active && (d.restored || d.recovered));
        const name = d.active?.name ?? d.active?.slug ?? '';
        // v0.1.25 — a clean boot returns active:null as a suggestion, not an
        // order to close the restored workspace. If the persisted tabs were
        // already hydrated, keep their active project/project tab.
        const bootActive: ProjectNote | null = d.active ?? null;
        const keepRestored = !bootActive && get().projectTabsHydrated && get().projectTabs.length > 0;
        const nextActive: ProjectNote | null = bootActive ?? (keepRestored ? get().activeProject : null);
        let tabs = get().projectTabs;
        if (nextActive) tabs = upsertProjectTab(tabs, { id: nextActive.slug, project: nextActive });
        const activeId = nextActive?.slug ?? get().activeProjectTabId;
        set({
          activeProject: nextActive,
          lastProject: d.lastProject ?? null,
          projectTabs: tabs,
          activeProjectTabId: activeId,
          restoreNotice: restored ? `Projeto ${name} restaurado após reinício.` : null,
        });
        if (get().projectTabsHydrated) persistTabs(tabs, activeId);
      }
    } catch {}
  },
  projectFilterMode: 'cross-stack',
  setProjectFilterMode: (m) => set({ projectFilterMode: m }),
  newProjectDialogOpen: false,
  setNewProjectDialogOpen: (b) => set({ newProjectDialogOpen: b }),
  vscodiumState: null,
  setVscodiumState: (_s) => set({ vscodiumState: null }),

  /* ─── LLM strategy (v6.0) ────────────────────────────────────── */
  llmStrategy: 'go-balanced',
  setLlmStrategy: (s) => {
    set({ llmStrategy: s });
    // Persist to ~/.olympus/llm-providers.json via the API.
    fetch('/api/olympus/providers/gods', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ strategy: s }),
    }).catch(() => {});
  },
}));
