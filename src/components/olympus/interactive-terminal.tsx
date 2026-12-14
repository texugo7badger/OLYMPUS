/**
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

'use client';

import { useEffect, useRef, useState, useCallback, useMemo, memo } from 'react';
import {
  Send, Loader2, CornerDownLeft, ChevronRight,
  Zap, CheckCircle2, AlertCircle, Users, Sun, Hammer, Bird,
  Compass, Target, Wine, Flower2, Flame, Square, RefreshCw, Paperclip, Sparkles, type LucideIcon,
  Landmark, Terminal as TerminalIcon, ImageIcon, Globe, X, Pencil, GitFork, Copy, Check, Eraser, Orbit,
} from 'lucide-react';
import { marked } from 'marked';
import { marksPrompt, type PreviewMark } from '@/lib/marks-format';
import { useOlympus, type ProjectNote } from '@/lib/olympus-store';
import { useLanguage, t, getLanguage } from '@/lib/i18n';
import { speakAs, voiceEnabled } from '@/lib/voice';
import { unattendedEnabled, UNATTENDED_EVENT } from '@/lib/autonomy';
import { cn } from '@/lib/utils';
import OlympusTooltip from './olympus-tooltip';
// ContextIndicator polls /api/olympus/context-usage every 5s and shows
// a compact "ctx N%" bar. Shows a "new session" button at warning/critical levels.
import ContextIndicator from './context-indicator';
// Issue #42: the Parthenon panel. One card per god — status, current tool,
// step count — and a click focuses the message stream on that god.
import GodPanel, { ParthenonRailCollapsed, type GodState } from './god-panel';
// Issue #43: the Plan panel. A todo list is a plan; this one stays pinned to
// the bottom of the Parthenon column instead of scrolling away with the log.
import PlanPanel, { normalizeTodoEvent, type PlanItem } from './plan-panel';
// Issue #47 — /permissions panel (list + revoke). Separate file so the
// terminal's own surface doesn't keep growing.
import PermissionsPanel from './permissions-panel';
// #208/v0.0.24 — Athena's IN-CHAT design choice: dynamic options (palettes,
// logo SVGs, layout references) generated for the task, with a refinement
// prompt. Replaces the removed Design Studio modal.
import DesignChoiceCard from './design-choice-card';
import { SafeCampaignReportCard } from './campaign-report-card';
import ApolloInterviewCard, { type InterviewChoice } from './apollo-interview-card';
import ProjectStrategyBadge, { shortModel } from './project-strategy-badge';
// #212 — the honest OpenCode v2 update indicator (renders only when a
// newer npm `latest` exists; OLYMPUS controls the update lane).
import OpencodeUpdateBadge from './opencode-update-badge';
import UsageMeter from './usage-meter';
// Issue #44: file-touching tool frames show the shape of the change (M/A
// badge, +/- counts, a truncated preview) instead of just naming a path.
import { ToolFrame } from './tool-frame';

// The OLYMPUS Terminal renders only the Interactive (Apollo) chat.
// OpenCode Chat is available in the IDE tab's terminal panel via
// TerminalTabs with allowedKinds=['shell','command'].
// The opencode one-shot run IPC channel is still registered.

const GOD_COLOR = 'var(--olympus-gold)';

// #195: reasoning deltas are buffered in a ref and flushed to the open
// thinking line at most every REASONING_FLUSH_MS — a reasoning-heavy
// stream never re-renders the messages array per token anymore.
const REASONING_FLUSH_MS = 150;
// #195: auto-scroll is throttled to ~250ms and only fires while the
// user is near the bottom (within NEAR_BOTTOM_PX of the end).
const AUTO_SCROLL_MS = 250;
const NEAR_BOTTOM_PX = 80;

/**
 * Issue #46 — an unanswered permission ask is a permanently parked run.
 *
 * OpenCode holds the run open until the ask is answered, and before this the
 * only way out was the card's buttons: step away for two minutes, come back,
 * and the run is still frozen with nothing indicating it will ever thaw. So
 * every ask gets its own timer and, unanswered after 2 minutes, is denied by
 * the client — which is the same decision the Deny button makes, once, for
 * that run. Deliberately NOT a persisted denial: a timeout is "nobody was
 * there", not "never do this again", so nothing is written to
 * permissions.json and the next ask cards again.
 */
const PERMISSION_TIMEOUT_MS = 120_000; // 2 minutes
// Callimachus uses Landmark icon (Library of Alexandria).
const GOD_ICONS: Record<string, LucideIcon> = {
  apollo: Sun, atlas: GitFork, hephaestus: Hammer, athena: Bird, hermes: Compass,
  artemis: Target, dionysus: Wine, persephone: Flower2, prometheus: Flame,
  callimachus: Landmark, global: Globe,
};
const GOD_NAMES: Record<string, string> = {
  apollo: 'Apollo', atlas: 'Atlas', hephaestus: 'Hephaestus', athena: 'Athena', hermes: 'Hermes',
  artemis: 'Artemis', dionysus: 'Dionysus', persephone: 'Persephone', prometheus: 'Prometheus',
  callimachus: 'Callimachus',
};

/** v0.0.86 — every god is present in the Parthenon from second zero. The
 *  live event store overlays this baseline; an idle god is still visible,
 *  selectable and chattable (the user's "all gods live" ask). */
function idleGodStates(): Map<string, GodState> {
  return new Map(Object.keys(GOD_NAMES).map((god) => [god, { god, status: 'idle' as const, steps: 0, lastTs: 0 }]));
}

// -------------------------------------------------------------------
// Markdown rendering for the Interactive Terminal.
//
// Apollo's responses frequently contain markdown — plans (.md files),
// code blocks, bullet lists, **bold** emphasis, headings. We render
// these through `marked` (already in devDependencies) into HTML and
// mount them with dangerouslySetInnerHTML. The source content is
// always Apollo's own output (not arbitrary third-party HTML), and
// `marked` sanitizes by default (no raw HTML passthrough unless
// explicitly enabled), so this is safe.
//
// The .olympus-markdown CSS class (defined in globals.css) styles
// headings, code blocks, lists, tables, etc. in the OLYMPUS pastel
// gold/cyan palette.
//
// Configured for terminal context:
//   - gfm: true     — GitHub Flavored Markdown (tables, strikethrough, task lists)
//   - breaks: true  — single \n becomes <br> (chat-like line breaks)
//   - async: false  — marked.parse() returns a string, not a Promise
// -------------------------------------------------------------------
marked.setOptions({ gfm: true, breaks: false, async: false });

/** Synchronously render a markdown string to HTML. Falls back to the
 *  raw text if marked throws (shouldn't happen, but defensive). */
function renderMarkdown(text: string): string {
  if (!text) return '';
  try {
    return marked.parse(text, { async: false }) as string;
  } catch {
    return text;
  }
}

/**
 * Generate a conversation id for the persistent OpenCode session mapping.
 * The server keeps one warm opencode session per conversationId, so
 * follow-up messages reuse the same session (no cold start, context
 * retained). Rotated on "new session" and terminal reset.
 */
function makeConversationId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `conv-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

// #210 + v0.1.25: the conversation id is PERSISTED per PROJECT so each tab
// resumes its own warm session — two projects never share a context. The
// legacy single-conversation key is adopted only by the last active tab of a
// pre-tabs install (migration, not a shared context).
const ACTIVE_CONVERSATION_KEY = 'olympus-active-conversation';
const PROJECT_TABS_KEY = 'olympus-project-tabs-v1';
// One-time pre-tabs migration. Without this marker a SECOND tab could adopt
// the legacy id and share AIME's context (the 01:16 specimen).
const CONVERSATION_MIGRATED_KEY = 'olympus-conversation-migrated';
// Repair (v0.1.25): a legacy id may already be duplicated into several
// per-project keys by the first multi-tab build. Only the recorded OWNER
// keeps it; every other tab rotates to a fresh conversation.
const CONVERSATION_OWNER_KEY = 'olympus-conversation-owner';
function conversationKey(slug: string | null): string {
  return slug ? `${ACTIVE_CONVERSATION_KEY}:${slug}` : ACTIVE_CONVERSATION_KEY;
}
function validConversationId(value: string | null): value is string {
  return Boolean(value && /^[A-Za-z0-9-]{8,}$/.test(value));
}
function persistedActiveTab(): string | null {
  try {
    const raw = window.localStorage.getItem(PROJECT_TABS_KEY);
    const data = raw ? JSON.parse(raw) : null;
    return typeof data?.active === 'string' ? data.active : null;
  } catch { return null; }
}

// v0.1.40 — THE DUPLICATE AUDIT. The pre-tabs migration copied one
// conversationId into several per-project keys; the old repair only checked
// the legacy global key, so AIME/7badger/subalchemy kept sharing a context
// (six of forty live conversations, measured 2026-12-09). This one-time pass
// finds EVERY duplicate across project keys, keeps it for the active tab and
// rotates the others to a fresh id. Clean context beats contaminated context.
const CONVERSATION_REPAIR_KEY = 'olympus-conversation-repair-v2';
let conversationRepairDone = false;
function repairDuplicateConversationIds(): void {
  if (conversationRepairDone || typeof window === 'undefined') return;
  conversationRepairDone = true;
  try {
    if (window.localStorage.getItem(CONVERSATION_REPAIR_KEY) === '1') return;
    const prefix = `${ACTIVE_CONVERSATION_KEY}:`;
    const groups = new Map<string, string[]>();
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key || !key.startsWith(prefix)) continue;
      const value = window.localStorage.getItem(key);
      if (!validConversationId(value)) continue;
      const row = groups.get(value) || [];
      row.push(key);
      groups.set(value, row);
    }
    const active = persistedActiveTab();
    for (const [value, keys] of groups) {
      if (keys.length < 2) continue;
      const preferred = `${prefix}${active}`;
      const keep = keys.includes(preferred) ? preferred : keys[0];
      for (const key of keys) {
        if (key === keep) continue;
        const fresh = makeConversationId();
        window.localStorage.setItem(key, fresh);
        console.info(`[olympus] context isolated: ${key.slice(prefix.length)} had shared ${value.slice(0, 8)} — rotated to ${fresh.slice(0, 8)}`);
      }
    }
    window.localStorage.setItem(CONVERSATION_REPAIR_KEY, '1');
  } catch { /* private mode / quota — the server-side guard still applies */ }
}
function restoreConversationId(slug: string | null): string {
  try {
    if (typeof window === 'undefined') return makeConversationId();
    repairDuplicateConversationIds();
    const key = conversationKey(slug);
    const v = window.localStorage.getItem(key);
    if (validConversationId(v)) {
      if (slug) window.localStorage.setItem(CONVERSATION_MIGRATED_KEY, '1');
      const legacy = window.localStorage.getItem(ACTIVE_CONVERSATION_KEY);
      if (slug && validConversationId(legacy) && v === legacy) {
        const owner = window.localStorage.getItem(CONVERSATION_OWNER_KEY);
        if (!owner) {
          window.localStorage.setItem(CONVERSATION_OWNER_KEY, slug);
        } else if (owner !== slug) {
          const repaired = makeConversationId();
          window.localStorage.setItem(key, repaired);
          return repaired;
        }
      }
      return v;
    }
    // One-time migration from the single-conversation build: only the FIRST
    // tab of a pre-tabs install gets the old context. The marker is set
    // synchronously so a second tab in the same render commit cannot reuse it.
    if (slug && window.localStorage.getItem(CONVERSATION_MIGRATED_KEY) !== '1') {
      const persistedActive = persistedActiveTab();
      const isMigratingTab = !persistedActive || persistedActive === slug;
      if (isMigratingTab) {
        const legacy = window.localStorage.getItem(ACTIVE_CONVERSATION_KEY);
        window.localStorage.setItem(CONVERSATION_MIGRATED_KEY, '1');
        if (validConversationId(legacy)) {
          window.localStorage.setItem(key, legacy);
          window.localStorage.setItem(CONVERSATION_OWNER_KEY, slug);
          return legacy;
        }
      }
    }
    const id = makeConversationId();
    window.localStorage.setItem(key, id);
    if (slug) window.localStorage.setItem(CONVERSATION_MIGRATED_KEY, '1');
    return id;
  } catch { return makeConversationId(); }
}
function persistConversationId(id: string, slug: string | null): void {
  try {
    window.localStorage.setItem(conversationKey(slug), id);
    // The global pointer is the pre-tabs legacy key. Never overwrite it from
    // a project: doing so created the shared-id specimen (01:16).
    if (!slug) window.localStorage.setItem(ACTIVE_CONVERSATION_KEY, id);
  } catch {}
}

type MessageType = 'system' | 'user' | 'response' | 'god' | 'question' | 'todo' | 'error' | 'delegation' | 'demigod' | 'tool' | 'context_request' | 'permission' | 'permission_pending' | 'thinking';

/**
 * Issue #32 (complaint 2: "tool lines render the call but NEVER the result").
 * One compact line per result — deliberately a PREVIEW, never a dump: a read
 * of a large file reports its size, not its contents.
 */
function summarizeToolResult(output: unknown, error: unknown): string {
  if (error) return `error: ${String(error).replace(/\s+/g, ' ').slice(0, 90)}`;
  let s: string;
  if (typeof output === 'string') s = output;
  else if (output == null) s = '';
  else {
    try { s = JSON.stringify(output); } catch { s = String(output); }
  }
  if (!s) return 'no output';
  const exit = /exit(?:\s+code|\s+status)[:\s]*(\d+)/i.exec(s);
  const lines = s.split('\n').filter((l) => l.trim().length > 0).length;
  const size = s.length >= 1024 ? `${(s.length / 1024).toFixed(1)} KB` : `${s.length} B`;
  return exit ? `exit ${exit[1]} · ${lines} lines · ${size}` : `${lines} lines · ${size}`;
}

/** The single most useful argument of a tool call, for the compact call line. */
function toolCallTarget(toolInput: any): string {
  const v = toolInput?.filePath ?? toolInput?.path ?? toolInput?.file ?? toolInput?.pattern ?? toolInput?.command;
  if (typeof v === 'string' && v) return v.length > 80 ? `…${v.slice(-78)}` : v;
  if (typeof toolInput === 'string' && toolInput) return toolInput.slice(0, 80);
  try {
    const s = JSON.stringify(toolInput || {});
    return s === '{}' ? 'no args' : (s.length > 80 ? `${s.slice(0, 77)}…` : s);
  } catch { return 'no args'; }
}

/** #210: a message submitted while a turn streams — visible, editable,
 *  cancellable, and auto-posted FIFO when the run idles. Persisted per
 *  conversation (localStorage) so an app restart keeps the queue. */
interface PendingImage {
  /** Browser object URL for the local chip/thumbnail. */
  thumbnailUrl: string;
  /** Absolute on-disk path returned by /api/olympus/image-upload. */
  savedPath: string;
  filename: string;
}

/**
 * v0.1.21 — the composer stages a LIST of attachments, not one image.
 * Images come from the picker/paste; marks come from the live preview.
 * Files keep their rich `uploadedFileDetails` metadata and are rendered from
 * there, so this type only owns the two kinds that were previously singular.
 */
interface PendingImageAttachment extends PendingImage {
  id: string;
  kind: 'image';
}
interface PendingMarkAttachment {
  id: string;
  kind: 'mark';
  mark: PreviewMark;
  /** Data URL captured at mark time (the on-disk path is in mark.screenshot). */
  thumbnailUrl?: string;
}
type PendingAttachment = PendingImageAttachment | PendingMarkAttachment;

interface QueuedMessage {
  id: string;
  text: string;
  context?: string;
  /** #203: attached images/marks ride the queued prompt too. */
  image?: PendingImage;
  /** v0.1.21 — the multi-attachment form; `image` stays for old persisted queues. */
  attachments?: PendingAttachment[];
}

/** #203: durable URL for a saved reference image — the object URL dies on
 *  reload, the file on disk does not. The GET handler serves it back. */
const imageUrlFor = (savedPath: string) =>
  `/api/olympus/image-upload?path=${encodeURIComponent(savedPath)}`;

/** #203: transcript persistence key — one per conversation, so a reset
 *  starts clean and a reload restores the conversation you were reading. */
const messagesKeyFor = (conversationId: string) => `olympus-chat-messages:${conversationId}`;

/** Strip the transient bits before a message goes to localStorage. Streaming
 *  rows are re-rendered live by the next run; a parked permission card can no
 *  longer be answered after a reload, so it is dropped rather than persisted
 *  as a dead button. */
function durableMessage(m: ChatMessage): ChatMessage {
  return {
    ...m,
    streaming: false,
    awaitingAnswer: false,
    imagePath: m.imageSavedPath ? imageUrlFor(m.imageSavedPath) : m.imagePath,
  };
}

interface ChatMessage {
  id: string; type: MessageType; text: string; ts: string;
  god?: string; choices?: string[]; questionId?: string; awaitingAnswer?: boolean;
  /** OpenCode permission ask (freeze-class fix 2026-09-29). `permissionId`
   *  is the opencode request id used to POST the reply; `permissionAction`
   *  is the tool/permission name ("external_directory", "bash", …) and
   *  `permissionPatterns` are the paths the tool wants to touch. */
  permissionId?: string;
  permissionAction?: string;
  permissionPatterns?: string[];
  permissionState?: 'pending' | 'approved' | 'always' | 'denied';
  /** Issue #46: the 120s timer fired before anyone answered, so this card was
   *  denied by the client. `permission_replied` then flips the state to
   *  'denied' — this flag is what keeps the "(timeout)" label on it. */
  permissionTimedOut?: boolean;
  /** Issue #44: the tool frame needs the name and args, not just the rendered
   *  one-liner, to derive an M/A badge and a change preview. */
  toolName?: string;
  toolInput?: any;
  /** Accumulated reasoning tokens (4.1.2) — streamed into the open thinking
   *  message by the `reasoning` SSE event; rendered by ThinkingMessage's
   *  expandable block. Ephemeral: gone when the turn ends. */
  reasoning?: string;
  /** #185: a demigod's own stream block (child-session text/tools). */
  demigod?: string;
  streaming?: boolean;
  /** Inline image attached to a user message (Task 2 — image upload).
   *  `imagePath` is a local object URL (URL.createObjectURL) used as the
   *  <img src>. `imageSavedPath` is the absolute path on disk returned by
   *  /api/olympus/image-upload — Apollo uses this to find the file. */
  imagePath?: string;
  imageFilename?: string;
  imageSavedPath?: string;
  /** v0.1.21 — every image rides the message, not just the last one. */
  images?: Array<{ thumbnailUrl: string; filename: string; savedPath: string }>;
  /** v0.1.21 — marks staged from the live preview, with their instructions. */
  marks?: Array<{ id: string; instruction: string; page: string; screenshot?: string; recording?: string; thumbnailUrl?: string }>;
  /** v0.0.68 — every uploaded file rides the message, so the transcript shows
   *  what was attached (not only the image). */
  uploadedFiles?: Array<{ name: string; size: string | number; path: string }>;
  /** v0.1.21 — campaign-report metadata (files, lane root, hops) for the card. */
  meta?: any;
}
// Issue #42: the wire-level phases a god reports. `thinking`, `working` and
// `delegating` all read as "busy" to a user, so they collapse into the
// `working` bucket on the card; `error` is the only thing that reads as blocked.
type GodPhase = 'idle' | 'thinking' | 'working' | 'delegating' | 'done' | 'error';
// #105 (MADRUGA-SERVE-1 Batch B): the dev-server failure class — when the
// failure text smells like this, the failure card carries PROBE EVIDENCE
// (the manager's status via the status route), never captured output text.
// Captured stdout proves a process STARTED; it says nothing about whether
// it is STILL RUNNING.
const DEV_SERVER_SIGNAL_RE = /EADDRINUSE|address already in use|ECONNREFUSED|dev server|next dev|npm run dev|localhost:\d+|127\.0\.0\.1:\d+|port \d+ (?:is|in) use/i;
const PHASE_TO_STATUS: Record<GodPhase, GodState['status']> = {
  idle: 'idle',
  thinking: 'working',
  working: 'working',
  delegating: 'working',
  done: 'done',
  error: 'blocked',
};
// Issue #43: todos are plan items — `{ content, status }`, not a done flag.

export default function InteractiveTerminal({ project = null, active = true, compact = false }: { project?: ProjectNote | null; active?: boolean; compact?: boolean }) {
  const language = useLanguage();
  // v0.1.25 — the tab's project is an explicit prop; the store is only the
  // fallback for the single-terminal build. A background tab never reads the
  // active project of another tab.
  const storeProject = useOlympus((s) => s.activeProject);
  const graphData = useOlympus((s) => s.graphData);
  const setSurface = useOlympus((s) => s.setSurface);
  const activeProject = project ?? storeProject;
  const projectSlug = activeProject?.slug ?? null;
  // v0.1.30 — per-hop model truth: the delegation line names the project model.
  const [projectModels, setProjectModels] = useState<Record<string, string>>({});
  useEffect(() => {
    let live = true;
    if (!projectSlug) { setProjectModels({}); return; }
    fetch(`/api/olympus/strategy?project=${encodeURIComponent(projectSlug)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (live && d?.models) setProjectModels(d.models); })
      .catch(() => { /* the badge hides */ });
    return () => { live = false; };
  }, [projectSlug]);
  const [messages, setMessages] = useState<ChatMessage[]>([
    { id: 'sys-1', type: 'system', text: t('terminal.welcome1', getLanguage()), ts: new Date().toISOString() },
    { id: 'sys-2', type: 'system', text: t('terminal.welcome2', getLanguage()), ts: new Date().toISOString() },
  ]);
  const [input, setInput] = useState('');
  const [context, setContext] = useState('');
  const [showContext, setShowContext] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [unattended, setUnattended] = useState(false);
  // #MINITASK (2026-10-25): the hop currently in flight, surfaced as a
  // mini-card above the transcript so the user can see WHO is doing WHAT
  // without scrolling. Polled from /api/olympus/run-state (10s, paused when
  // the document is hidden).
  const [currentHop, setCurrentHop] = useState<{
    hopId: string; god: string; lane: string; artifacts: string[]; elapsedMs: number;
  } | null>(null);

  // #MINITASK: poll run-state for the in-flight hop (10s, paused when hidden).
  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      try {
        if (!active || document.visibilityState === 'hidden') return;
        const r = await fetch('/api/olympus/run-state', { cache: 'no-store' });
        if (!r.ok) return;
        const d = await r.json();
        if (cancelled) return;
        if (d.verdict === 'RUNNING' && d.hops?.inFlight > 0) {
          // v0.0.30 — THE CARD NAMED THE WRONG THING. It used the PARKED hop
          // and the PROJECT SLUG as the god ("walking" / "aime"), so the user
          // could never tell who was building what. Use the first in-flight
          // record (hopId, god, startedAt, artifacts) from the hop state.
          const inf = Array.isArray(d.hops?.inFlightList) ? d.hops.inFlightList[0] : null;
          const started = inf?.startedAt ? Date.parse(inf.startedAt) : NaN;
          setCurrentHop({
            hopId: String(inf?.hopId ?? 'walking'),
            god: String(inf?.god ?? d.provenance?.god ?? 'apollo'),
            lane: String(d.provenance?.model ?? d.lane ?? ''),
            artifacts: Array.isArray(inf?.artifacts) ? inf.artifacts.map(String) : [],
            elapsedMs: Number.isFinite(started) ? Math.max(0, Date.now() - started) : 0,
          });
        } else {
          setCurrentHop(null);
        }
      } catch { /* decorative */ }
    };
    tick();
    const iv = setInterval(tick, 10_000);
    return () => { cancelled = true; clearInterval(iv); };
  }, [active]);
  // #210: the chat queue (long-run companion).
  const [queued, setQueued] = useState<QueuedMessage[]>([]);
  // v0.1.21 — a LIST of staged attachments (images + marks). It rides the
  // next prompt the user writes, and every item stays visible until removed.
  // Declared above `submit` (which reads it) to avoid the block-scoped TDZ.
  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachment[]>([]);
  // v0.1.22 — the pre-plan interview. The draft is held here until the user
  // starts or skips; `independentRef` suppresses hop narration in chat.
  const [interviewOpen, setInterviewOpen] = useState(false);
  const [interviewPrompt, setInterviewPrompt] = useState('');
  const interviewDraftRef = useRef<{ text: string; context?: string; attachments?: PendingAttachment[] } | null>(null);
  const independentRef = useRef(false);
  const removeAttachment = useCallback((id: string) => {
    setPendingAttachments(prev => prev.filter((a) => {
      if (a.id === id && a.kind === 'image') URL.revokeObjectURL(a.thumbnailUrl);
      return a.id !== id;
    }));
  }, []);
  // The live preview stages a mark here the moment it is queued. The mark is
  // already persisted on disk; this event only makes it visible in the chat
  // composer, where the user adds the instruction and sends the batch.
  useEffect(() => {
    const onMark = (event: Event) => {
      if (!active) return;
      const detail = (event as CustomEvent).detail;
      const mark = detail?.mark as PreviewMark | undefined;
      if (!mark?.id) return;
      setPendingAttachments(prev => prev.some((a) => a.kind === 'mark' && a.mark.id === mark.id)
        ? prev
        : [...prev, { id: `mark-${mark.id}`, kind: 'mark', mark, thumbnailUrl: detail?.thumbnailUrl }]);
    };
    window.addEventListener('olympus:mark-attached', onMark);
    return () => window.removeEventListener('olympus:mark-attached', onMark);
  }, [active]);
  // A stop() must NOT auto-post the queue (the user asked for quiet).
  const queuePausedRef = useRef(false);
  const [awaitingAnswer, setAwaitingAnswer] = useState(false);
  const runHadText = useRef(false);
  const lastResponseRef = useRef('');
  // v0.0.84 edit — the transport can deliver the same final text twice (the
  // v2 final readback re-emits it under a new part id). Dedupe per turn.
  const emittedTextsRef = useRef<Set<string>>(new Set());
  // The clear-view button must not overwrite the stored transcript.
  const suppressPersistRef = useRef(false);
  const lastSpokenRef = useRef('');
  const runHadError = useRef(false);
  // #98 (UAT-BUILD-1 Batch B): the last error text seen this run, so the
  // failure card names the CAUSE (the provider's own words — e.g. "Service
  // temporarily overloaded") instead of a bare exit code. Reset per run.
  const runLastError = useRef('');
  // Fix A (silent-failure UX): per-run output census. opencode can finish a
  // turn with code 0 while producing nothing at all — the model stalls right
  // after its first tool call. That is a failure, not a success, so the
  // census decides which completion message the user sees. runLastTool names
  // the last tool that actually ran, so the failure message can point at it
  // instead of just saying "no output".
  const runToolCount = useRef(0);
  const runTextCount = useRef(0);
  const runLastTool = useRef('');
  // Issue #32: a code-0 exit is not proof that anything changed on disk. A
  // read-only turn (research, a status check, a grep) finishes 0 and was
  // reported as "Task completed.", which taught users that a green run means
  // edits landed. These tallies let the completion line state what actually
  // happened instead of inferring it from the exit code.
  const runWriteCount = useRef(0);
  const runEditCount = useRef(0);
  const runCommandCount = useRef(0);
  const runReadCount = useRef(0);
  // #117 (PLANO-MASTER-1 B3): the walk's truth for THIS run — set when the
  // server streams walk_summary (the plan was walked or parked with the
  // resume contract). When set, the completion line is the WALK's truth and
  // the bare "Task completed" census verdict is suppressed: a turn whose
  // plan has unwalked hops must never read as completed.
  const runWalkSummary = useRef<string | null>(null);
  // Issue #32 (task 3): addMessage appends unconditionally, so a redelivered
  // permission_ask renders a second identical card. Single slot, so only
  // CONSECUTIVE duplicates collapse — keyed on permissionId rather than the
  // rendered text, because two distinct asks can produce identical copy and
  // dropping the second would leave the parked run with nothing to answer.
  const lastPermissionId = useRef('');
  // Issue #41: requestID -> the tool/paths that were asked for, so an "always"
  // reply can be persisted as a policy grant instead of expiring with the run.
  const pendingPermissionsRef = useRef<Record<string, { tool: string; patterns: string[] }>>({});
  // Issue #46: requestID -> its timeout timer. A map, not a single timer,
  // because parallel dispatches park several asks at once and each one owes
  // the user an answer on its own card.
  const permissionTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  // The timer fires long after the event handler that armed it was built, and
  // handlePermissionReply is declared further down the component — so the
  // callback goes through a ref rather than a dependency.
  const permissionReplyRef = useRef<(requestID: string, reply: 'once' | 'always' | 'reject') => void>(() => {});

  const clearPermissionTimer = useCallback((requestID: string) => {
    const t = permissionTimersRef.current[requestID];
    if (t) { clearTimeout(t); delete permissionTimersRef.current[requestID]; }
  }, []);

  const clearAllPermissionTimers = useCallback(() => {
    for (const t of Object.values(permissionTimersRef.current)) clearTimeout(t);
    permissionTimersRef.current = {};
  }, []);
  const [awaitingContext, setAwaitingContext] = useState(false);
  // Issue #42: single source of truth for per-god state. Written only by
  // `updateGodActivity` at the existing event call sites — the Parthenon panel
  // reads this, it never re-derives god state from the message log.
  const [godStates, setGodStates] = useState<Map<string, GodState>>(() => idleGodStates());
  const [focusedGod, setFocusedGod] = useState<string | null>(null);
  // #PANTHEON-RAIL: the minimize toggle — icons only when collapsed (more
  // room for the chat). Persisted: the user's preference survives reloads.
  const [parthenonCollapsed, setParthenonCollapsed] = useState<boolean>(() => {
    try { return window.localStorage.getItem('olympus:parthenon-collapsed') === '1'; } catch { return false; }
  });
  useEffect(() => {
    try { window.localStorage.setItem('olympus:parthenon-collapsed', parthenonCollapsed ? '1' : '0'); } catch { /* private mode etc. */ }
  }, [parthenonCollapsed]);
  const [todos, setTodos] = useState<PlanItem[]>([]);
  const [sseConnected, setSseConnected] = useState(false);
  // Issue #47: the /permissions panel. Declared here (with the other
  // top-of-component state) because `submit` reads it — see the comment
  // above `submit` about the TDZ this file already fixed once.
  const [showPermissions, setShowPermissions] = useState(false);
  // Removed the terminalMode toggle. The Olympus
  // Terminal now renders ONLY the Interactive (Apollo) chat. The OpenCode
  // Chat pane and the TUI are gone from this surface. (The opencode one-shot
  // run IPC channel is still registered in the main process for any future
  // use, and the IDE tab's terminal panel still supports shell + custom
  // commands via TerminalTabs.)

  // P11.5 + TDZ FIX — track the file tree returned by the upload API so we
  // can surface it in the next prompt. Each entry is one uploaded file
  // (archive or single).
  //
  // These useState declarations MUST come BEFORE the `submit` useCallback
  // below, which references `uploadedFileDetails` in its dependency array.
  // Declaring them after `submit` causes a Temporal Dead Zone (TDZ)
  // ReferenceError: "can't access lexical declaration 'uploadedFileDetails'
  // before initialization" because `const` bindings are not hoisted.
  const [uploadedFiles, setUploadedFiles] = useState<string[]>([]);
  // v0.0.71 — the creative queue: prompts composed in /m/studio or the studio
  // panel, shown here with a distinct marker and drained on demand.
  const [creativeQueue, setCreativeQueue] = useState<Array<{ id: string; text: string; god?: string; source?: string; priority?: 'high' | 'normal' | 'low'; reference?: { name: string; library?: string; category?: string } }>>([]);
  const autoDrainedQueue = useRef<Set<string>>(new Set());
  const [uploadedFileDetails, setUploadedFileDetails] = useState<Array<{
    name: string;
    path: string;
    size: number;
    extracted?: boolean;
    extractError?: string;
    tree?: string;
    organized?: { category: string; organizedPath: string }[];
    indexNote?: string;
  }>>([]);

  const scrollRef = useRef<HTMLDivElement>(null);
  // #195: auto-scroll state — near-bottom latch + throttle bookkeeping, all
  // in refs so scrolling never re-renders the transcript.
  const atBottomRef = useRef(true);
  const lastAutoScrollRef = useRef(0);
  const autoScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const contextRef = useRef<HTMLTextAreaElement>(null);

  // AbortController for the in-flight POST to /api/olympus/action. stop(),
  // resetTerminal() and handleNewSessionStart() abort it — the abort
  // propagates to req.signal on the server, which cancels the warm opencode
  // POST (runWarmMessage's postCtrl). Without this, "stop" only reset local
  // state while the server kept generating for up to 10 minutes.
  const actionAbortRef = useRef<AbortController | null>(null);

  // v0.1.25 — the global activity feed / god highlight belongs to the ACTIVE
  // tab. A background terminal still updates its own transcript and Parthenon
  // (local state), but it never overwrites the visible tab's global signals.
  const pushEventRaw = useOlympus(s => s.pushEvent);
  const pushPulseRaw = useOlympus(s => s.pushPulse);
  const setActiveGodRaw = useOlympus(s => s.setActiveGod);
  const setProjectTabBusy = useOlympus(s => s.setProjectTabBusy);
  // A ref, not a dependency: an in-flight stream keeps its closure, and the
  // guard must read the CURRENT tab activity when the event arrives.
  const activeRef = useRef(active);
  useEffect(() => { activeRef.current = active; }, [active]);
  const pushEvent = useCallback((ev: Parameters<typeof pushEventRaw>[0]) => {
    if (activeRef.current) pushEventRaw(ev);
  }, [pushEventRaw]);
  const pushPulse = useCallback((from: Parameters<typeof pushPulseRaw>[0], to: Parameters<typeof pushPulseRaw>[1]) => {
    if (activeRef.current) pushPulseRaw(from, to);
  }, [pushPulseRaw]);
  const setActiveGod = useCallback((god: Parameters<typeof setActiveGodRaw>[0]) => {
    if (activeRef.current) setActiveGodRaw(god);
  }, [setActiveGodRaw]);
  // OpenCode is the only CLI. Hardcode the badge text instead of
  // reading activeCli from the store (the activeCli state was removed).
  const activeCli = 'opencode';
  // Task 2 — image upload: the active project gives us the on-disk path
  // where reference-images/ lives. If no project is active, the image
  // icon is disabled with a tooltip explaining why.

  // Persistent OpenCode session: one conversationId per chat conversation.
  // The server maps it to a warm opencode session (src/lib/opencode-session.ts)
  // so every message reuses the same session — cold start happens only on
  // the first message of the app run, not per message.
  const conversationIdRef = useRef<string>(restoreConversationId(projectSlug));

  const addMessage = useCallback((msg: Omit<ChatMessage, 'id' | 'ts'>) => {
    setMessages(prev => [...prev, { ...msg, id: `msg-${Date.now()}-${Math.random()}`, ts: new Date().toISOString() }]);
  }, []);

  // v0.1.25 — the tab dot and the close guard read the real terminal state.
  useEffect(() => {
    if (!projectSlug) return;
    setProjectTabBusy(projectSlug, submitting);
    return () => setProjectTabBusy(projectSlug, false);
  }, [projectSlug, submitting, setProjectTabBusy]);

  // Thinking counter (Phase 4.0) — ONE self-updating "thinking… (Ns)" line
  // sits at the bottom of the transcript while Apollo works. It is opened
  // after activity-producing events and removed/replaced by the next real
  // one, so during tool runs, permission waits, and provider stalls the
  // user sees a live counter instead of silence. Purely client-side: zero
  // SSE noise, zero server changes.
  // Fix B (GOD ACTIVITY honesty): the events that can mark a god 'done'
  // while the run is still in flight must know whether the thinking counter
  // is open. messages state is not readable synchronously inside an event
  // handler, so mirror the counter's intent in a ref: true from
  // ensureThinking() until removeThinking(). 'Open or about to open' is the
  // semantic we want — it means "the run has not finished yet".
  const thinkingOpenRef = useRef(false);

  // #195: the live reasoning accumulator — deltas land here (zero render),
  // and flushReasoning folds them into the open thinking line on a timer.
  const reasoningBufRef = useRef('');
  const reasoningFlushTRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // #195: flush the buffered reasoning into the open thinking line. Only the
  // LAST row is touched (slice + replace), so old rows keep referential
  // identity and their memoized renderers skip.
  const flushReasoning = useCallback(() => {
    reasoningFlushTRef.current = null;
    const text = reasoningBufRef.current;
    if (!text) return;
    reasoningBufRef.current = '';
    setMessages(prev => {
      const last = prev[prev.length - 1];
      if (last && last.type === 'thinking') {
        const next = prev.slice();
        next[next.length - 1] = { ...last, reasoning: (last.reasoning || '') + text };
        return next;
      }
      return [...prev, { id: `th-${Date.now()}-${Math.random()}`, type: 'thinking' as MessageType, text: 'thinking', ts: new Date().toISOString(), reasoning: text }];
    });
  }, []);

  const removeThinking = useCallback(() => {
    thinkingOpenRef.current = false;
    // #195: the thinking line is going away — its unflushed reasoning goes
    // with it, and no pending flush may resurrect a line after removal.
    if (reasoningFlushTRef.current) {
      clearTimeout(reasoningFlushTRef.current);
      reasoningFlushTRef.current = null;
    }
    reasoningBufRef.current = '';
    setMessages(prev => (prev.some(m => m.type === 'thinking') ? prev.filter(m => m.type !== 'thinking') : prev));
  }, []);

  const ensureThinking = useCallback(() => {
    thinkingOpenRef.current = true;
    setMessages(prev => {
      const last = prev[prev.length - 1];
      if (last && last.type === 'thinking') return prev; // already ticking
      return [...prev, { id: `th-${Date.now()}-${Math.random()}`, type: 'thinking' as MessageType, text: 'thinking', ts: new Date().toISOString() }];
    });
  }, []);

  // Append reasoning tokens to the OPEN thinking message (4.1.2). Opens one
  // if none is open (reasoning can arrive before step_start on some models).
  // #195: buffered — the delta only writes to a ref; a single trailing
  // timer flushes at most every REASONING_FLUSH_MS.
  const appendReasoning = useCallback((text: string) => {
    reasoningBufRef.current += text;
    if (reasoningFlushTRef.current) return;
    reasoningFlushTRef.current = setTimeout(flushReasoning, REASONING_FLUSH_MS);
  }, [flushReasoning]);

  const updateGodActivity = useCallback((
    god: string,
    phase: GodPhase,
    task?: string,
    opts?: { currentTool?: string; steps?: number; artifacts?: string[] },
  ) => {
    setGodStates(prev => {
      const next = new Map(prev);
      const existing = next.get(god);
      next.set(god, {
        god,
        status: PHASE_TO_STATUS[phase] || 'working',
        task,
        // A step is banked when a god reports completion, never while it is
        // mid-flight — otherwise the counter ticks on every tool call.
        steps: opts?.steps ?? (phase === 'done' ? (existing?.steps || 0) + 1 : existing?.steps || 0),
        currentTool: phase === 'idle' ? undefined : (opts?.currentTool ?? existing?.currentTool),
        lastEvent: task ?? existing?.lastEvent,
        lastTs: Date.now(),
        // #PANTHEON-RAIL: the hop's deliverable files — an ARRAY (even
        // empty) SETS/CLEARS; undefined keeps whatever the god carried.
        artifacts: opts?.artifacts !== undefined ? opts.artifacts : existing?.artifacts,
      });
      return next;
    });
  }, []);

  // Issue #42: the panel takes an ordered array; the map stays the single
  // writable store so no other code path can invent god state.
  const godStateList = useMemo(() => Array.from(godStates.values()), [godStates]);

  const handleServerEvent = useCallback((ev: any) => {
    pushEvent(ev);
    // v0.0.84 edit — exact duplicate long text is a transport replay, not a
    // second answer. Key on the normalized full text; short chunks pass.
    const duplicateText = (raw: string): boolean => {
      const n = String(raw || '').replace(/\s+/g, ' ').trim();
      if (n.length < 80) return false;
      if (emittedTextsRef.current.has(n)) return true;
      emittedTextsRef.current.add(n);
      if (emittedTextsRef.current.size > 40) {
        const first = emittedTextsRef.current.values().next().value;
        if (first) emittedTextsRef.current.delete(first);
      }
      return false;
    };
    if (ev.type === 'ws_connected') return;
    if (ev.type === 'prompt_received') { addMessage({ type: 'system', text: ev.msg || 'Prompt received by Apollo' }); return; }
    if (ev.type === 'delegation' && ev.from && ev.to) {
      addMessage({ type: 'delegation', text: `${GOD_NAMES[ev.from] || ev.from} delegating to ${GOD_NAMES[ev.to] || ev.to}${projectModels[ev.to] ? ` · ${shortModel(projectModels[ev.to])}` : ''}`, god: ev.to });
      updateGodActivity(ev.to, 'thinking', ev.msg || 'Receiving delegation...');
      pushPulse(ev.from, ev.to);
      setActiveGod(ev.to);
      return;
    }
    // Issue #36: subtask parts (god -> demigod). Same wire type as the god->god
    // frame above, but no from/to — that branch's guard lets this one through.
    if (ev.type === 'delegation') {
      // #186: god and demigod are separate slots now (the demigod used to
      // land in the god slot, painting demigod-named god cards).
      const god = ev.god || 'apollo';
      const demigod = ev.demigod || 'demigod';
      addMessage({
        type: 'delegation',
        text: `>> ${GOD_NAMES[god] || god} → ${demigod}${projectModels[demigod] || projectModels[god] ? ` · ${shortModel(projectModels[demigod] || projectModels[god])}` : ''}${ev.description ? ` — ${ev.description}` : ''}`,
        god,
        demigod,
      });
      updateGodActivity(god, 'working', `Delegated to ${demigod}`);
      return;
    }
    // #185: the demigod's own stream — one collapsible block per demigod.
    if (ev.type === 'demigod_text' || ev.type === 'demigod_reasoning') {
      const demigod = String(ev.demigod || 'demigod');
      const text = String(ev.text || '');
      if (!text) return;
      setMessages(prev => {
        let idx = -1;
        for (let i = prev.length - 1; i >= 0; i--) {
          if (prev[i].type === 'demigod' && prev[i].demigod === demigod && prev[i].streaming) { idx = i; break; }
        }
        if (idx === -1) {
          return [...prev, {
            id: `dg-${Date.now()}-${Math.random()}`,
            type: 'demigod',
            text,
            ts: new Date().toISOString(),
            god: ev.god || undefined,
            demigod,
            streaming: true,
          }];
        }
        const next = [...prev];
        next[idx] = { ...next[idx], text: next[idx].text + text };
        return next;
      });
      return;
    }
    if (ev.type === 'demigod_tool') {
      const demigod = String(ev.demigod || 'demigod');
      const line = `\n⚙ ${ev.tool || 'tool'}${ev.status && ev.status !== 'running' ? ` (${ev.status})` : ''}`;
      setMessages(prev => {
        let idx = -1;
        for (let i = prev.length - 1; i >= 0; i--) {
          if (prev[i].type === 'demigod' && prev[i].demigod === demigod && prev[i].streaming) { idx = i; break; }
        }
        if (idx === -1) {
          return [...prev, {
            id: `dg-${Date.now()}-${Math.random()}`,
            type: 'demigod',
            text: line.trim(),
            ts: new Date().toISOString(),
            god: ev.god || undefined,
            demigod,
            streaming: true,
          }];
        }
        const next = [...prev];
        next[idx] = { ...next[idx], text: next[idx].text + line };
        return next;
      });
      return;
    }
    if (ev.type === 'demigod_done') {
      const demigod = String(ev.demigod || 'demigod');
      setMessages(prev => prev.map(m =>
        m.type === 'demigod' && m.demigod === demigod && m.streaming ? { ...m, streaming: false } : m,
      ));
      return;
    }
    if (ev.type === 'god_thinking') { updateGodActivity(ev.god, 'thinking', ev.msg || 'Thinking...'); return; }
    if (ev.type === 'god_done') { updateGodActivity(ev.god, 'done', ev.msg || 'Done'); return; }
    if (ev.type === 'question') {
      addMessage({ type: 'question', text: ev.msg || ev.text || 'Question', god: ev.god || 'apollo', choices: ev.choices, questionId: ev.id, awaitingAnswer: true });
      setAwaitingAnswer(true);
      return;
    }
    if (ev.type === 'answer_recorded') { setAwaitingAnswer(false); setMessages(prev => prev.map(m => m.questionId === ev.id ? { ...m, awaitingAnswer: false } : m)); return; }
    if (ev.type === 'permission_ask') {
      // Fix C (issue #17): the server already granted this permission under
      // policy and flagged it, so the card would be a lie and its buttons
      // would send a second reply that 502s ("Permission reply failed").
      // Say what happened once, keep the card green — the run is unblocked
      // and continuing — and send nothing back.
      if (ev.autoApproved) {
        removeThinking();
        const denied = ev.policyVerdict === 'denied';
        addMessage({
          type: 'system',
          text: denied
            ? `[permission] denied by policy — ${ev.action}: ${(ev.patterns || []).join(', ')}`
            : `[permission] allowed by policy — ${ev.action}: ${(ev.patterns || []).join(', ')}`,
          god: 'apollo',
        });
        updateGodActivity('apollo', 'working', `${denied ? 'Denied' : 'Auto-approved'} ${ev.action}`);
        ensureThinking();
        return;
      }
      // OpenCode blocked the run on a permission ask — surface it NOW (the
      // run stays parked until one of the buttons is pressed; without this
      // card the terminal silently hung on "waiting for Apollo...").
      // Issue #32: a redelivery of the ask we already carded renders once.
      if (lastPermissionId.current === ev.requestID) return;
      lastPermissionId.current = ev.requestID;
      pendingPermissionsRef.current[ev.requestID] = { tool: ev.action || '', patterns: ev.patterns || [] };
      // Issue #46: arm this ask's own timeout. The pendingPermissions check
      // inside it is what makes the timer safe — an ask answered by a button
      // click is already deleted from pendingPermissions by the time it fires.
      permissionTimersRef.current[ev.requestID] = setTimeout(() => {
        delete permissionTimersRef.current[ev.requestID];
        if (!pendingPermissionsRef.current[ev.requestID]) return; // answered already
        // Deny it for this run only — exactly what the Deny button sends.
        // Never grantDenied: a timeout is not a policy decision.
        permissionReplyRef.current(ev.requestID, 'reject');
        setMessages(prev => prev.map(m => m.permissionId === ev.requestID && m.type === 'permission'
          ? { ...m, permissionState: 'denied', permissionTimedOut: true }
          : m));
      }, PERMISSION_TIMEOUT_MS);
      addMessage({
        type: 'permission',
        text: `Apollo needs permission to use ${ev.action} on:`,
        god: 'apollo',
        permissionId: ev.requestID,
        permissionAction: ev.action,
        permissionPatterns: ev.patterns || [],
        permissionState: 'pending',
      });
      updateGodActivity('apollo', 'working', `Waiting for approval: ${ev.action}`);
      ensureThinking();
      return;
    }
    if (ev.type === 'permission_replied') {
      // Issue #32: the ask is answered, so the guard slot frees up for the
      // next one. Without this a later ask reusing the id would be swallowed.
      if (lastPermissionId.current === ev.requestID) lastPermissionId.current = '';
      delete pendingPermissionsRef.current[ev.requestID];
      // Issue #46: the answer arrived — stop the timer so it cannot answer a
      // second time. The card's timed-out label (if any) is left alone.
      clearPermissionTimer(ev.requestID);
      setMessages(prev => prev.map(m => m.permissionId === ev.requestID && m.type === 'permission'
        ? { ...m, permissionState: ev.reply === 'always' ? 'always' : ev.reply === 'reject' ? 'denied' : 'approved', text: m.text }
        : m));
      return;
    }
    if (ev.type === 'reasoning') {
      // 4.1.2 — accumulate the model's reasoning stream into the open
      // thinking message (rendered by the expandable ThinkingMessage).
      const text = ev.part?.text || ev.text || '';
      if (text) appendReasoning(text);
      return;
    }
    if (ev.type === 'context_request') {
      addMessage({ type: 'context_request', text: ev.msg || 'Anything else?', god: ev.god || 'apollo' });
      setAwaitingContext(true);
      setShowContext(true);
      setTimeout(() => contextRef.current?.focus(), 50);
      return;
    }
    if (ev.type === 'context_recorded' || ev.type === 'context_skipped') { setAwaitingContext(false); setShowContext(false); setContext(''); return; }
    // #62 (BATCH 13): permission-pending is a DISTINCT state — the run is
    // paused on a permission ask, not stalled. Rendered as its own message
    // kind (never the stall wording), once per wait; cleared by the next
    // stream event so the transcript shows the pause and the resume.
    if (ev.type === 'permission_pending') {
      removeThinking();
      setMessages(prev => {
        if (prev.some(m => m.type === 'permission_pending' && m.text === (ev.msg || ''))) return prev;
        return [...prev, { id: `pp-${Date.now()}`, type: 'permission_pending', text: ev.msg || 'Awaiting permission approval', god: ev.god || 'apollo', ts: ev.ts || new Date().toISOString() }];
      });
      updateGodActivity(ev.god || 'apollo', 'working', 'Awaiting permission approval');
      return;
    }
    // Issue #43: one parser for every todo shape (legacy `{type,id,text}` +
    // `todo_done`, the activity-feed `{action,msg,meta.status}` envelope, and a
    // bulk `items[]` write). Rows merge by id, so the panel keeps stream
    // history instead of resetting on every write.
    const planRows = normalizeTodoEvent(ev);
    if (planRows) {
      setTodos(prev => {
        const next = [...prev];
        for (const row of planRows) {
          const i = next.findIndex(t => t.id === row.id);
          if (i === -1) next.push(row);
          else if (row.status === 'done' && !row.content) next[i] = { ...next[i], status: 'done' };
          else next[i] = { ...next[i], ...row };
        }
        return next;
      });
      // The stream keeps its own copy — the log is history, the panel is state.
      for (const row of planRows) addMessage({ type: 'todo', text: row.content, god: row.god });
      return;
    }

    // Handle opencode --format json event types.
    // opencode 1.18.3 emits: step_start, text, step_finish, tool.call,
    // tool.response, error, etc. We surface these as human-readable
    // messages in the terminal.
    if (ev.type === 'step_start' || ev.type === 'session.start' || ev.type === 'session_start') {
      updateGodActivity('apollo', 'thinking', 'Apollo is thinking...');
      ensureThinking();
      return;
    }
    // The 'text' event is the actual response from Apollo.
    // opencode emits: { type: 'text', part: { type: 'text', text: '...' } }
    if (ev.type === 'text' || ev.type === 'message' || ev.type === 'message.delta') {
      let text = '';
      // opencode 1.18.3 format: { type: 'text', part: { text: '...' } }
      if (ev.part?.text) {
        text = ev.part.text;
      } else if (ev.part?.type === 'text' && ev.part.text) {
        text = ev.part.text;
      }
      // Older format: { parts: [...] } or { content: { parts: [...] } }
      else {
        const parts = ev.parts || ev.content?.parts || [];
        if (Array.isArray(parts)) {
          for (const p of parts) {
            if (typeof p === 'string') text += p;
            else if (p?.type === 'text') text += p.text || '';
          }
        } else if (typeof ev.content === 'string') {
          text = ev.content;
        } else if (ev.text) {
          text = ev.text;
        }
      }
      if (text) {
        if (duplicateText(text)) return;
        runHadText.current = true;
        lastResponseRef.current = `${lastResponseRef.current} ${text}`.trim().slice(-2400);
        runTextCount.current++;
        removeThinking();
        addMessage({ type: 'response', text, god: ev.god || 'apollo' });
        updateGodActivity(ev.god || 'apollo', 'working', 'Responding...');
        ensureThinking();
      }
      return;
    }
    if (ev.type === 'tool.call' || ev.type === 'tool_call') {
      const toolName = ev.tool?.name || ev.name || 'tool';
      const toolInput = ev.tool?.input || ev.input || {};
      const summary = typeof toolInput === 'string'
        ? toolInput.slice(0, 100)
        : Object.entries(toolInput).slice(0, 3).map(([k, v]) => `${k}: ${String(v).slice(0, 50)}`).join(', ');
      // Fix A: census the tools this run actually invoked, and keep the most
      // useful argument (a path) for the stall message.
      runToolCount.current++;
      // Issue #32: classify the call so action_done can report a census instead
      // of a verdict. Only the classes the fix cares about are tallied; any
      // other tool still counts toward runToolCount above.
      if (toolName === 'write') runWriteCount.current++;
      else if (toolName === 'edit') runEditCount.current++;
      else if (toolName === 'bash') runCommandCount.current++;
      else if (toolName === 'read' || toolName === 'grep' || toolName === 'glob' || toolName === 'list') {
        runReadCount.current++;
      }
      const arg = toolInput?.filePath || toolInput?.path || toolInput?.file || toolInput?.pattern || summary;
      runLastTool.current = `${toolName}(${String(arg).slice(0, 60)})`;
      removeThinking();
      // Issue #32: the call was already surfaced as a raw `k: v` system line;
      // replace it with the compact one-line form. The RESULT now gets its own
      // line below (previously nothing was rendered at all).
      // #MINITASK (2026-10-24): name the god behind the tool, not just the
      // tool — the user wants to see WHO is editing WHAT, like a live log.
      const godForTool = (ev.god || 'apollo').toLowerCase();
      addMessage({ type: 'tool', text: `⚙ ${godForTool} · ${toolName} — ${toolCallTarget(toolInput)}`, god: godForTool, toolName, toolInput });
      updateGodActivity(ev.god || 'apollo', 'working', `Using ${toolName}...`, { currentTool: toolName });
      ensureThinking();
      return;
    }
    if (ev.type === 'tool.response' || ev.type === 'tool_response') {
      // Issue #32 (complaint 2): the result was previously invisible — this
      // branch only moved the god pill, so the user saw a call and never its
      // answer. One compact line, preview only.
      removeThinking();
      addMessage({
        type: 'tool',
        // Issue #42: the result frame carries its god too, so focusing the
        // Parthenon on one god shows that god's calls *and* their answers.
        god: ev.god || undefined,
        text: `⚙ ${ev.tool?.name || ev.name || 'tool'} — ${summarizeToolResult(ev.tool?.output ?? ev.output, ev.tool?.error ?? ev.error)}`,
        toolName: String(ev.tool?.name || ev.name || ''),
      });
      updateGodActivity(ev.god || 'apollo', 'working', 'Processing tool result...', {
        currentTool: ev.tool?.name || ev.name,
      });
      ensureThinking();
      return;
    }
    if (ev.type === 'step_finish') {
      // Fix B: a finishing STEP is not a finishing RUN. opencode emits
      // step_finish after every tool cycle and then keeps deliberating — the
      // thinking counter stays open straight through that gap. Unconditionally
      // reporting 'done' here is what made a silent run look finished: the
      // spinner kept ticking while the god card read "Step complete".
      // While the counter is open the truth is 'still working'.
      if (thinkingOpenRef.current) {
        updateGodActivity('apollo', 'working', 'Step complete — still working...');
        ensureThinking();
      } else {
        updateGodActivity('apollo', 'done', 'Step complete');
      }
      return;
    }
    if (ev.type === 'session.end' || ev.type === 'session_end') {
      // The session's run is over — clear the in-flight state as a safety
      // net. In normal runs `action_done` follows immediately; in failure
      // modes (e.g. the free-tier compaction loop) the server may close the
      // stream without one, leaving "waiting for Apollo..." stuck forever.
      removeThinking();
      setSubmitting(false); setAwaitingAnswer(false); setAwaitingContext(false);
      updateGodActivity('apollo', 'done', 'Session complete');
      return;
    }

    if (ev.type === 'hop_start' || ev.type === 'hop_done' || ev.type === 'hop_parked') {
      // #117/#120 (PLANO-MASTER-1 B3/B6): the plan walks live — every hop
      // narrates WHO (the god) + WHERE (the lane) + WHICH pool, and the
      // god panel tracks the walking state (this terminal) while the durable
      // feed carries it across sessions (publishActivity, the #85 base).
      // #DESIGN-INTELLIGENCE D4: the PROGRESS CARD — a structured walk
      // summary line (the user sees a dashboard, not a linear log).
      if (ev.msg) {
        removeThinking();
        // Independent mode: the chat stays quiet until the walk ends; the
        // Parthenon still shows the live god/atlas activity.
        if (!independentRef.current) addMessage({ type: 'system', text: ev.msg });
      }
      // #MINITASK (2026-10-24): surface the god's arsenal (the demigods it
      // commands) on hop_start, so the user can see WHO the god can dispatch
      // for this minitask. Collapsed into a single line to keep the log
      // readable; the full roster lives in the God Intelligence panel.
      if (ev.type === 'hop_start' && Array.isArray(ev.arsenal) && ev.arsenal.length > 0) {
        const roster = (ev.arsenal as string[]).slice(0, 6).join(', ');
        const more = (ev.arsenal as string[]).length > 6 ? ` +${(ev.arsenal as string[]).length - 6} more` : '';
        if (!independentRef.current) addMessage({ type: 'system', text: `  ↳ ${ev.god} commands ${ev.arsenal.length} demigod(s): ${roster}${more}` });
      }
      updateGodActivity(ev.god || 'hephaestus', ev.type === 'hop_done' ? 'done' : ev.type === 'hop_parked' ? 'idle' : 'working', ev.msg || '', {
        // #PANTHEON-RAIL: the hop's deliverable files ride the start event —
        // the god card (and the collapsed rail's tooltip) shows WHAT is
        // being created, cleared when the hop lands. An EMPTY array clears
        // (a hop without artifacts); undefined keeps the prior state.
        artifacts: ev.type === 'hop_start' ? (ev.artifacts as string[] | undefined) || [] : [],
      });
      // W2-A (v0.0.4): ATLAS THE VISIBLE ORCHESTRATOR — the walker IS his
      // domain; every hop transition lights his card with the pipeline
      // ("walking: <hop> → <god>"). Apollo plans; Atlas walks; the Parthenon
      // shows the division of labor the doctrine always claimed.
      updateGodActivity('atlas', ev.type === 'hop_parked' ? 'error' : 'working',
        ev.type === 'hop_parked'
          ? `PARKED — ${ev.msg || 'the walk needs judgment'}`
          : `walking: ${ev.god || '…'}${ev.msg?.match(/Hop '([^']+)'/)?.[1] ? ` · ${ev.msg.match(/Hop '([^']+)'/)[1]}` : ''}`);
      // D4: the hop counter line (compact, non-intrusive)
      if (ev.type === 'hop_done' && ev.msg) {
        const m = ev.msg.match(/Hop '([^']+)'/);
        if (m && !independentRef.current) addMessage({ type: 'system', text: `  ✓ ${m[1]} — done` });
      }
      return;
    }
    if (ev.type === 'walk_summary') {
      // #117 (PLANO-MASTER-1 B3): the walk's truth — the honest completion
      // line (walked N/M or parked with the resume contract). It gates the
      // action_done census below: unwalked hops never read as "completed".
      removeThinking();
      runWalkSummary.current = ev.msg || 'the plan walk ended';
      // The end summary is the ONE report independent mode promised.
      addMessage({ type: 'system', text: ev.msg || 'The plan walk ended.' });
      independentRef.current = false;
      return;
    }
    if (ev.type === 'project_created') {
      // #113 (PLANO-MASTER-1 B2): the panel LEARNS the intake's home — the
      // list + the active pointer re-read (the pointer was already set
      // server-side by the intake; this kills the mount-once blindness that
      // hid Lumina from the user's whole UAT — the B1 verdict (b) gap).
      useOlympus.getState().refreshProjects();
      removeThinking();
      addMessage({ type: 'system', text: ev.msg || 'Project updated' });
      return;
    }

    if (ev.type === 'response' || ev.type === 'cli' || ev.type === 'log') {
      const msg = ev.msg || ev.cli || ev.text || '';
      if (msg && ev.type === 'response' && duplicateText(msg)) return;
      if (msg) {
        // Same remove → add → ensure pattern as every other handler here, so
        // the counter stays the LAST line while it ticks. This matters for
        // the "Connected to the warm OpenCode session" log specifically: it
        // lands inside the TTFB gap, right after the counter was opened, and
        // would otherwise print below it and freeze the line mid-transcript.
        removeThinking();
        // Fix B2: the watchdog speaks with two different tones and they must
        // not look alike. The 60s WARN has NO ⚠ prefix (only the 150s STALL
        // does), so matching on the prefix alone left the warn rendering as
        // gray prose and never touching GOD ACTIVITY.
        //   STALL (⚠)      → red   — something is wrong, escalate.
        //   WARN           — calm system line — this also fires during
        //                     legitimate long thinking on the free tier, so red
        //                     here would cry wolf and train users to ignore it.
        const isStall = msg.startsWith('⚠');
        const isWarn = !isStall && msg.includes('No stream activity');
        addMessage({
          type: isStall ? 'error' : isWarn ? 'system' : 'response',
          text: msg,
          god: ev.god,
        });
        // Both keep the card green and pulsing: the run is still in flight,
        // which is exactly what Fix B requires during a silence.
        if (isStall || isWarn) {
          const silent = msg.match(/(\d+)s/)?.[1];
          updateGodActivity('apollo', 'working', silent ? `Silent ${silent}s — may be stalled` : 'May be stalled');
        }
        ensureThinking();
      }
      return;
    }
    // R-B: classification visibility — render one dim/mono inline line
    // (same class as 'log' events). Must NOT touch message flow, permission
    // cards, or feed panel logic.
    if (ev.type === 'classification' && ev.classification) {
      const c = ev.classification;
      // v0.0.28 — HONEST BUDGET. estimatedTokens is the CLASS CEILING from
      // estimateComplexity() (150k for any architectural prompt, regardless
      // of the actual text) — not a measurement of this prompt. The "~" read
      // as an estimate and made a 6 KB paste look like 150k tokens.
      const line = `classified: ${c.domain} · ${c.complexity} → ${c.routeTo} · class ≤${Math.round(c.estimatedTokens / 1000)}k tok · planning=${c.needsPlanning ? 'yes' : 'no'}`;
      removeThinking();
      addMessage({ type: 'system', text: line });
      ensureThinking();
      return;
    }
    if (ev.type === 'error') {
      runHadError.current = true;
      // #98: remember the cause for the failure card below.
      runLastError.current = ev.msg || ev.text || '';
      removeThinking();
      addMessage({ type: 'error', text: ev.msg || ev.text || 'An error occurred' });
      updateGodActivity('apollo', 'error');
      return;
    }
    if (ev.type === 'action_start') {
      // Already handled by the "Routing to Apollo..." message above.
      runHadText.current = false;
      lastResponseRef.current = '';
      emittedTextsRef.current.clear();
      runHadError.current = false;
      // #98: a new run starts with an empty cause.
      runLastError.current = '';
      // Issue #32: a new run is a new permission context.
      lastPermissionId.current = '';
      // Fix A: a new run starts with an empty census.
      runToolCount.current = 0;
      runTextCount.current = 0;
      runLastTool.current = '';
      runWriteCount.current = 0;
      runEditCount.current = 0;
      runCommandCount.current = 0;
      runReadCount.current = 0;
      runWalkSummary.current = null;
      // UAT-3-FIX (B2): the god panel reflects the warm dispatch — the
      // terminal is Apollo's surface; a running turn shows him WORKING,
      // never "0 gods".
      updateGodActivity('apollo', 'working', 'Processing your prompt…');
      return;
    }
    if (ev.type === 'action_done') {
      removeThinking();
      independentRef.current = false;
      setSubmitting(false); setAwaitingAnswer(false); setAwaitingContext(false); updateGodActivity('apollo', 'idle');
      // v0.0.34 — when the studio voice is on, the gods ANSWER OUT LOUD in
      // the terminal too, with the speaking god's own voice and language.
      const spokenReply = lastResponseRef.current;
      if (ev.code === 0 && spokenReply && voiceEnabled() && spokenReply !== lastSpokenRef.current) {
        lastSpokenRef.current = spokenReply;
        void speakAs(spokenReply, String(ev.god || 'apollo'), getLanguage(), () => { /* terminal has no orb */ });
      }
      if (ev.code === 0) {
        if (runWalkSummary.current) {
          // #117 (PLANO-MASTER-1 B3): the walk's truth already rendered
          // (walk_summary — walked N/M, or parked with the resume
          // contract). A turn whose plan has unwalked hops NEVER prints
          // the bare "Task completed" census verdict: the hops are the
          // truth, and this run's plan said exactly where it stopped.
        } else if (runTextCount.current > 0) {
          // Issue #32: report the census, not a verdict. A code-0 exit with
          // zero write/edit calls changed nothing on disk, and calling that
          // "Task completed." is what let a read-only turn read as real work.
          const writes = runWriteCount.current;
          const edits = runEditCount.current;
          const commands = runCommandCount.current;
          const reads = runReadCount.current;
          addMessage({
            type: 'system',
            text: writes + edits > 0
              ? `Task completed. Census: writes ${writes}, edits ${edits}, commands ${commands}.`
              : `Run ended. Census: files written 0 — no changes on disk (reads ${reads}, commands ${commands}).`,
          });
        } else if (!runHadError.current) {
          // Fix A: exit code 0 with zero text blocks. The run DID tools
          // (typically an initial read) and then the model went quiet, so
          // this is a silent failure. The old copy — "Task completed
          // (no output)" — read as a success and is what trained users to
          // trust a stalled run. Say what happened, name the last tool, and
          // give the two ways out (STOP, or resend narrower).
          console.warn(
            `[terminal] no_output: tool_count=${runToolCount.current} text_count=${runTextCount.current} last_tool=${runLastTool.current || 'none'}`,
          );
          const last = runLastTool.current;
          addMessage({
            type: 'error',
            text: last
              ? `Run ended with no output. The model may have stalled. Last tool: ${last}. Click STOP or resend with a smaller scope.`
              : 'Run ended with no output. The model may have stalled before making any tool call. Click STOP or resend with a smaller scope.',
          });
        }
      } else {
        // #98 (UAT-BUILD-1 Batch B): the failure card names the CAUSE — the
        // last error text this run (the provider's own words) — plus the
        // resend hint, instead of a bare exit code. The loud guidance block
        // (strategy + alternatives + the switch command, no auto-switch)
        // already renders above as its own event lines when retries exhaust;
        // this card ties the exit code to the cause.
        addMessage({
          type: 'error',
          text: runLastError.current
            ? `Task failed (exit code ${ev.code}) — last error: ${runLastError.current}. ${
                /(^|\s)HTTP 400\b|Missing key at|invalid[_ ]request|unrecognized key|schema/i.test(runLastError.current)
                  // v0.0.28 — a 400 is a REJECTED BODY (dialect/schema), not
                  // a throttled provider. Resending the same text cannot fix
                  // it; the 21:51 specimen was told to "resend" on a schema
                  // error and would have looped forever.
                  ? 'The server rejected the request body (dialect/schema) — resending the same text will not help. The log carries the exact field; fix the transport first.'
                  : 'If the provider is rate-limited, simply resend — the warm session and its context are preserved.'
              }`
            : `Task failed (exit code ${ev.code})`,
        });
        // #105 (MADRUGA-SERVE-1 Batch B): when the failure smells like the
        // dev-server class, the card gains PROBE EVIDENCE — the claim comes
        // from the dev-server manager's status (via the status route),
        // never from the captured text above. No probe evidence = the
        // explicit refusal; captured output is never a source of liveness.
        if (DEV_SERVER_SIGNAL_RE.test(runLastError.current)) {
          fetch('/api/olympus/dev-server/status', { cache: 'no-store' })
            .then((r) => (r.ok ? r.json() : null))
            .then((j) => {
              const claim = j?.claim;
              if (claim?.verified) {
                addMessage({ type: 'system', text: `Dev-server probe: ${claim.evidence}` });
              } else {
                addMessage({ type: 'system', text: 'Dev-server claim refused: unverified — no probe evidence (captured output is never a source of liveness)' });
              }
            })
            .catch(() => {
              addMessage({ type: 'system', text: 'Dev-server claim refused: unverified — no probe evidence (the probe was unavailable)' });
            });
        }
      }
      inputRef.current?.focus();
      return;
    }
    // Unknown event types — log to console for debugging but don't show in UI.
    // This prevents noise from opencode internal events.
  }, [pushEvent, pushPulse, setActiveGod, addMessage, updateGodActivity, clearPermissionTimer, projectModels]);

  // SSE-only — no WebSocket. The interactive terminal sends
  // prompts via POST to /api/olympus/action and receives events via the SSE
  // stream in the POST response. The global SSE stream (page.tsx) also
  // delivers activity events. No WS bridge, no reconnection, no "WS
  // connected" badge — just SSE.
  useEffect(() => {
    // Check SSE availability by pinging the health endpoint.
    // Cache: 'no-store' so the SSE status updates immediately.
    fetch('/api/olympus/health', { cache: 'no-store' })
      .then(r => { if (r.ok) setSseConnected(true); else setSseConnected(false); })
      .catch(() => setSseConnected(false));
    const iv = setInterval(() => {
      fetch('/api/olympus/health', { cache: 'no-store' })
        .then(r => setSseConnected(r.ok))
        .catch(() => setSseConnected(false));
    }, 15000);
    return () => clearInterval(iv);
  }, []);

  // #195: throttled auto-scroll — fires at most every AUTO_SCROLL_MS and
  // only while the user is near the bottom (atBottomRef, kept honest by
  // handleScroll on the container). Leading scroll outside the window,
  // one trailing scroll inside it — a burst of messages can never
  // starve the scroll or fire it per delta.
  const performAutoScroll = useCallback(() => {
    autoScrollTimerRef.current = null;
    lastAutoScrollRef.current = Date.now();
    const el = scrollRef.current;
    if (el && atBottomRef.current) el.scrollTop = el.scrollHeight;
  }, []);

  useEffect(() => {
    if (autoScrollTimerRef.current) return; // trailing scroll already scheduled
    const since = Date.now() - lastAutoScrollRef.current;
    if (since >= AUTO_SCROLL_MS) performAutoScroll();
    else autoScrollTimerRef.current = setTimeout(performAutoScroll, AUTO_SCROLL_MS - since);
  }, [messages, performAutoScroll]);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (el) atBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
  }, []);
  // #120 (PLANO-MASTER-1 B6a): the BUILD BANNER — "which build is serving"
  // never again costs a mission. The B1 verdict (c): the user's 13:40 app
  // was a MIXED build (an Oct-3 Electron main + a live-source renderer) and
  // no surface said so. The banner names BOTH halves, once, at startup.
  // #U3a (UAT-2-FIX): the ref guard — React StrictMode mounts effects twice
  // in dev; the banner printed twice in the user's test (16:28:14+16:28:15).
  const bannerShownRef = useRef(false);
  useEffect(() => {
    if (bannerShownRef.current) return;
    bannerShownRef.current = true;
    fetch('/api/olympus/build-info', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        const parts = [`OLYMPUS build — renderer rev ${d.rev ?? 'unknown'}`];
        if (d.mainBuiltAt) parts.push(`Electron main compiled ${new Date(d.mainBuiltAt).toLocaleString()}`);
        if (d.version) parts.push(`v${d.version}`);
        addMessage({ type: 'system', text: parts.join(' · ') });
      })
      .catch(() => { /* the banner never breaks the terminal */ });
  }, []);
  // Issue #46: a pending timeout that outlives its component would answer a
  // permission after the terminal is gone.
  useEffect(() => () => {
    for (const t of Object.values(permissionTimersRef.current)) clearTimeout(t);
    permissionTimersRef.current = {};
    // #195: the buffered-reasoning flush and the trailing auto-scroll must
    // not fire after unmount either.
    if (reasoningFlushTRef.current) { clearTimeout(reasoningFlushTRef.current); reasoningFlushTRef.current = null; }
    if (autoScrollTimerRef.current) { clearTimeout(autoScrollTimerRef.current); autoScrollTimerRef.current = null; }
  }, []);
  useEffect(() => { inputRef.current?.focus(); }, []);

  const submit = useCallback(async (
    text: string,
    contextText?: string,
    /** v0.1.21 — the staged attachments (images + marks) for this message.
     *  Undefined means "use the composer rail"; an explicit empty array is
     *  also valid (a queued message with no attachments). */
    attachments?: PendingAttachment[],
  ) => {
    // Issue #47: '/permissions' is a local command, not a prompt. Until the
    // panel existed there was no way to see or undo an "always" grant — a rule
    // written to permissions.json was invisible and permanent. One inline
    // intercept, deliberately not a command framework.
    if (text.trim() === '/permissions') {
      setInput('');
      setShowPermissions(prev => !prev);
      return;
    }
    if (!text.trim()) return;
    // v0.1.21 — every staged attachment rides this prompt; nothing is
    // overwritten. Images are the reference-image lane, marks are the
    // live-preview batch, and files keep their rich upload metadata.
    const staged = attachments ?? pendingAttachments;
    const images = staged.filter((a): a is PendingImageAttachment => a.kind === 'image');
    const markAttachments = staged.filter((a): a is PendingMarkAttachment => a.kind === 'mark');
    const attachedImage = images[0] ?? undefined;
    // #210: a message typed while the run streams lands in the visible queue
    // instead of being dropped; it auto-posts FIFO when the run idles.
    if (submitting) {
      setQueued(prev => [...prev, {
        id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        text: text.trim(),
        context: contextText?.trim() || undefined,
        image: attachedImage,
        attachments: staged,
      }]);
      if (staged.length) setPendingAttachments([]);
      setInput('');
      queuePausedRef.current = false;
      return;
    }
    // A manual idle send resumes a paused queue (the user is driving again).
    queuePausedRef.current = false;

    // Build the uploaded-files prefix including the file tree for any
    // extracted archives. This gives Apollo full context: which files were
    // uploaded, where they live in the vault, and what's inside each archive.
    // The LLM uses vault.read / vault.list / vault.extract tools (registered
    // via the native vault subsystem) to inspect them on demand.
    //
    // ARCHIVES (.rar, .7z, .tar.gz, .zip): saved as-is, NOT extracted at
    // upload time. The prefix tells Apollo to use the compress_7z MCP to
    // extract them. This is more robust than JS archive libraries.
    const buildUploadPrefix = (): string => {
      if (uploadedFileDetails.length === 0 && images.length === 0) return '';
      const lines: string[] = ['[Uploaded files:'];
      for (const f of uploadedFileDetails) {
        const lower = f.name.toLowerCase();
        const isArchive = lower.endsWith('.rar') || lower.endsWith('.7z') ||
          lower.endsWith('.tar') || lower.endsWith('.tar.gz') || lower.endsWith('.tgz') ||
          lower.endsWith('.zip');

        if (isArchive) {
          // Archive saved as-is — tell Apollo to extract via bash + 7-Zip
          const extractDir = f.path.replace(/\.[^.]+$/, '');
          lines.push(`  - ${f.name} → archive saved at ~/OLYMPUS-VAULT/${f.path} (${f.size} B)`);
          lines.push(`    **ACTION REQUIRED**: Extract this archive using the bash tool.`);
          lines.push(`    Run: 7z x "${f.path}" -o"${extractDir}" -y`);
          lines.push(`    (7-Zip handles .rar, .7z, .tar.gz, .zip. If 7z is not found, try: tar -xf for .tar.gz, or unzip for .zip)`);
          lines.push(`    After extraction, use vault.list and vault.read to inspect the extracted files.`);
        } else if (f.extracted && f.tree) {
          lines.push(`  - ${f.name} → extracted to ${f.path} (vault-relative). Files:`);
          const treeLines = f.tree.split('\n').slice(0, 80);
          for (const tl of treeLines) lines.push(`      ${tl}`);
          if (f.tree.split('\n').length > 80) lines.push('      ... (truncated; use vault.list to see more)');
          if (f.organized && f.organized.length > 0) {
            lines.push(`    Organized into vault:`);
            for (const o of f.organized.slice(0, 20)) lines.push(`      - [${o.category}] ${o.organizedPath}`);
          }
          if (f.indexNote) lines.push(`    Index: ${f.indexNote}`);
        } else {
          lines.push(`  - ${f.name} → saved at ${f.path} (${f.size} B)`);
        }
      }
      // v0.1.21 — every reference image, not only the last one.
      for (const img of images) {
        lines.push(`  - ${img.filename} → reference image saved at ${img.savedPath}`);
        lines.push(`    **ACTION**: Use the VLM skill (Athena) to analyze this image at the path above.`);
      }
      lines.push(']');
      if (images.length === 0) {
        lines.push('Use the vault.read tool to inspect any of these paths under ~/OLYMPUS-VAULT/.');
        lines.push('For archives, extract with bash (7z x) first, then read the extracted files.');
      } else {
        lines.push('Read every reference image directly from its absolute path with the VLM skill.');
      }
      return lines.join('\n');
    };

    // SSE-only — always POST, no WS check.
    setInput(''); setContext(''); setShowContext(false); setSubmitting(true);
    // Fix A: reset the census here too, not only on action_start. If the run
    // dies before action_start (abort, 502, provider error) the previous run's
    // counts would otherwise be read as this run's output.
    runToolCount.current = 0;
    runTextCount.current = 0;
    runLastTool.current = '';
    runWriteCount.current = 0;
    runEditCount.current = 0;
    runCommandCount.current = 0;
    runReadCount.current = 0;
    setTodos([]); setGodStates(idleGodStates());
    addMessage({
      type: 'user',
      text: text.trim(),
      // Legacy single-image fields stay populated for older renderers.
      imagePath: attachedImage?.thumbnailUrl,
      imageFilename: attachedImage?.filename,
      imageSavedPath: attachedImage?.savedPath,
      // v0.1.21 — the whole batch, in the order the user staged it.
      images: images.map((img) => ({ thumbnailUrl: img.thumbnailUrl, filename: img.filename, savedPath: img.savedPath })),
      marks: markAttachments.map((a) => ({
        id: a.mark.id,
        instruction: a.mark.instruction,
        page: a.mark.page,
        screenshot: a.mark.screenshot?.path,
        recording: a.mark.recording?.path,
        thumbnailUrl: a.thumbnailUrl,
      })),
      uploadedFiles: uploadedFileDetails.map((f) => ({ name: f.name, size: f.size, path: f.path })),
    });
    if (staged.length) setPendingAttachments([]);
    addMessage({ type: 'system', text: 'Routing to Apollo...' });
    updateGodActivity('apollo', 'thinking', 'Analyzing prompt...');
    // Open the counter NOW, before the POST. The provider's time-to-first-
    // token is 2-10s and nothing else renders until the first SSE event
    // arrives, so without this the terminal looks hung right after send.
    // Placed after the local echoes so it stays the LAST transcript line.
    // #195: the user just submitted — re-pin auto-scroll for the new turn.
    atBottomRef.current = true;
    ensureThinking();
    pushPulse('apollo', 'apollo'); setActiveGod('apollo');

    try {
      const uploadPrefix = buildUploadPrefix();
      const marksPrefix = markAttachments.length
        ? marksPrompt(activeProject?.slug ?? '', markAttachments.map((a) => a.mark), markAttachments[0]?.mark.url, 'apollo')
        : '';
      const fullText = [text.trim(), uploadPrefix, marksPrefix].filter(Boolean).join('\n\n');
      // Abortable fetch — stop()/resetTerminal() abort this controller so
      // the server-side warm opencode POST is cancelled too (req.signal).
      actionAbortRef.current?.abort();
      const controller = new AbortController();
      actionAbortRef.current = controller;
      const res = await fetch('/api/olympus/action', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-olympus-language': getLanguage() },
        body: JSON.stringify({ action: 'prompt', text: fullText, context: contextText?.trim() || undefined, conversationId: conversationIdRef.current, project: projectSlug ?? undefined, unattended: unattendedEnabled() }),
        signal: controller.signal,
      });
      if (!res.body) { addMessage({ type: 'error', text: 'No response stream returned.' }); return; }
      const reader = res.body.getReader(); const decoder = new TextDecoder(); let buf = '';
      for (;;) {
        const { done, value } = await reader.read(); if (done) break;
        buf += decoder.decode(value, { stream: true });
        const parts = buf.split('\n\n'); buf = parts.pop() || '';
        for (const part of parts) {
          const line = part.replace(/^data: /, '').trim(); if (!line) continue;
          try { handleServerEvent(JSON.parse(line)); } catch {}
        }
      }
    } catch (e: any) {
      // Ignore intentional aborts (user pressed stop / reset) — the state
      // was already reset by stop()/resetTerminal(). Only surface real
      // network/request failures.
      if (e?.name !== 'AbortError') {
        addMessage({ type: 'error', text: `Request failed: ${e.message}` });
      }
    }
    finally {
      if (actionAbortRef.current?.signal.aborted === false) actionAbortRef.current = null;
      setSubmitting(false); updateGodActivity('apollo', 'idle'); inputRef.current?.focus(); setUploadedFiles([]); setUploadedFileDetails([]);
    }
  }, [submitting, addMessage, updateGodActivity, pushEvent, pushPulse, setActiveGod, handleServerEvent, uploadedFileDetails, pendingAttachments, activeProject?.slug]);

  // v0.1.22 — the composer goes through the interview unless the user opted
  // out, asked to skip, or typed a local command / a trivial follow-up.
  const requestSubmit = useCallback((text: string, contextText?: string, attachments?: PendingAttachment[]) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const staged = attachments ?? pendingAttachments;
    let enabled = true;
    try { enabled = localStorage.getItem('olympus:interview-enabled') === '1'; } catch { /* private */ }
    const trivial = trimmed.startsWith('/')
      || trimmed.length < 8
      || /^(sim|ok|okay|continuar|continue|prossiga|go on|valeu|obrigado)\b/i.test(trimmed);
    if (!enabled || trivial) { void submit(text, contextText, staged); return; }
    interviewDraftRef.current = { text, context: contextText, attachments: staged };
    setInterviewPrompt(trimmed.slice(0, 600));
    setInterviewOpen(true);
  }, [submit, pendingAttachments]);

  const startInterview = useCallback(async (choice: InterviewChoice) => {
    const draft = interviewDraftRef.current;
    if (!draft) return;
    // Apply only a real change; the interview defaults to the current
    // strategy so a simple Start never kills the warm server for nothing.
    if (choice.strategy && choice.strategy !== choice.activeStrategy) {
      // v0.1.26 — the interview's strategy belongs to THIS project. The
      // project-scoped route never rewrites the global opencode.json.
      const r = await fetch('/api/olympus/providers/gods', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ strategy: choice.strategy, project: projectSlug || undefined }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d?.ok) throw new Error(d?.error || `strategy apply failed (HTTP ${r.status})`);
      try { window.dispatchEvent(new CustomEvent('olympus:strategy-changed', { detail: { strategy: choice.strategy, project: projectSlug } })); } catch { /* non-DOM */ }
    }
    independentRef.current = choice.mode === 'independent';
    const notes = choice.notes ? ` notes=${JSON.stringify(choice.notes)}` : '';
    const prefix = `[OLYMPUS-INTERVIEW] strategy=${choice.strategy} timeBudget=${choice.timeBudget} mode=${choice.mode}${notes}`;
    setInterviewOpen(false);
    interviewDraftRef.current = null;
    void submit(`${prefix}\n\n${draft.text}`, draft.context, draft.attachments);
  }, [submit]);

  const skipInterview = useCallback(() => {
    const draft = interviewDraftRef.current;
    setInterviewOpen(false);
    interviewDraftRef.current = null;
    if (draft) void submit(draft.text, draft.context, draft.attachments);
  }, [submit]);

  const dontAskAgain = useCallback(() => {
    try { localStorage.setItem('olympus:interview-enabled', '0'); } catch { /* private */ }
    skipInterview();
  }, [skipInterview]);

  // v0.0.98 — the durable campaign reporter. A detached walk writes to
  // Apollo's inbox; the terminal polls the campaign entries so a hop that
  // finishes while the chat is idle still speaks (and survives a reload).
  const seenCampaignInbox = useRef<Set<string>>(new Set());
  const campaignInboxPrimed = useRef(false);
  // v0.1.28 — campaign reports/hop updates are PROJECT-SCOPED. The inbox is
  // one Apollo thread; without this filter every open tab rendered every
  // campaign (the 7badger tab showed subalchemy/aime reports). A tab only
  // sees entries whose meta.slug (or laneRoot basename) is its own project.
  useEffect(() => {
    campaignInboxPrimed.current = false;
    seenCampaignInbox.current.clear();
  }, [projectSlug]);
  useEffect(() => {
    if (!projectSlug) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const r = await fetch('/api/olympus/god/inbox?god=apollo&limit=40', { cache: 'no-store' });
        const d = await r.json().catch(() => ({}));
        if (!r.ok || !Array.isArray(d?.entries)) return;
        const campaign = d.entries.filter((e: any) =>
          e?.role === 'system'
          && typeof e?.meta?.kind === 'string'
          && e.meta.kind.startsWith('campaign')
          && (e.meta.slug === projectSlug
            || (typeof e.meta.laneRoot === 'string' && e.meta.laneRoot.endsWith(`/${projectSlug}`)))
          && Date.parse(String(e.ts ?? '')) > Date.now() - 24 * 3600_000,
        );
        if (cancelled) return;
        if (!campaignInboxPrimed.current) {
          campaignInboxPrimed.current = true;
          for (const e of campaign.slice(-4)) addMessage({ type: 'system', text: String(e.text), meta: e.meta });
          for (const e of campaign) seenCampaignInbox.current.add(String(e.id));
          return;
        }
        for (const e of campaign) {
          const id = String(e.id);
          if (seenCampaignInbox.current.has(id)) continue;
          seenCampaignInbox.current.add(id);
          addMessage({ type: 'system', text: String(e.text), meta: e.meta });
        }
      } catch { /* the reporter is best-effort; the walk is not blocked */ }
    };
    const first = setTimeout(() => { void tick(); }, 2500);
    const iv = setInterval(() => { if (document.visibilityState !== 'hidden') void tick(); }, 10_000);
    return () => { cancelled = true; clearTimeout(first); clearInterval(iv); };
  }, [addMessage, projectSlug]);

  // v0.0.71 — poll the shared creative queue for the active project.
  useEffect(() => {
    const slug = activeProject?.slug;
    if (!slug) { setCreativeQueue([]); return; }
    let live = true;
    const pull = () => {
      fetch(`/api/olympus/prompt-queue?project=${encodeURIComponent(slug)}`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!live || !d?.ok) return;
          setCreativeQueue((Array.isArray(d.items) ? d.items : []).filter((i: any) => i.status === 'queued'));
        })
        .catch(() => { /* offline */ });
    };
    pull();
    // v0.1.19.1 — olympus:prompt-queued already pulls immediately; the poll
    // is a slow safety net. 3s × an always-mounted terminal was pure noise.
    const timer = setInterval(() => { if (document.visibilityState !== 'hidden') pull(); }, 15_000);
    return () => { live = false; clearInterval(timer); };
  }, [activeProject?.slug]);

  // v0.1.1 — a mark batch (or any high-priority item) lands NOW, not on the
  // next poll. The composer stays the only conversation surface.
  useEffect(() => {
    const onQueued = () => {
      if (!active) return;
      const slug = activeProject?.slug;
      if (!slug) return;
      fetch(`/api/olympus/prompt-queue?project=${encodeURIComponent(slug)}`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => { if (d?.ok) setCreativeQueue((Array.isArray(d.items) ? d.items : []).filter((i: any) => i.status === 'queued')); })
        .catch(() => { /* the poll retries */ });
    };
    const onFocus = () => { if (!active) return; try { inputRef.current?.focus(); } catch { /* not mounted */ } };
    window.addEventListener('olympus:prompt-queued', onQueued);
    window.addEventListener('olympus:focus-terminal', onFocus);
    return () => {
      window.removeEventListener('olympus:prompt-queued', onQueued);
      window.removeEventListener('olympus:focus-terminal', onFocus);
    };
  }, [active, activeProject?.slug]);

  const drainCreative = useCallback(async (item: { id: string; text: string }) => {
    void submit(item.text, undefined);
    try {
      await fetch('/api/olympus/prompt-queue', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id, status: 'sent' }),
      });
    } catch { /* it stays queued; the user can retry */ }
    setCreativeQueue((prev) => prev.filter((i) => i.id !== item.id));
  }, [submit]);

  // v0.0.82 — a HIGH markview item is worked on its own when the terminal is
  // idle. Normal/low items still wait for the explicit send button.
  useEffect(() => {
    if (submitting) return;
    const head = creativeQueue[0];
    // The server drain owns phone items in every mode (awake or hibernating);
    // the terminal must not race it. Terminal/creative items keep their
    // renderer-side auto-drain.
    if (!head || head.priority !== 'high' || head.source === 'phone' || autoDrainedQueue.current.has(head.id)) return;
    const timer = setTimeout(() => {
      autoDrainedQueue.current.add(head.id);
      void drainCreative(head);
    }, 700);
    return () => clearTimeout(timer);
  }, [creativeQueue, submitting, drainCreative]);

  // v0.0.82 — the markview USE bridge: stage the reference in this composer.
  useEffect(() => {
    const onUse = (e: Event) => {
      if (!active) return;
      const d = (e as CustomEvent).detail || {};
      if (!d?.name) return;
      const text = `Reference: "${d.name}"${d.library ? ` (${d.library}${d.category ? ` · ${d.category}` : ''})` : ''}.\n${d.what ? `${d.what}\n` : ''}${d.demoUrl ? `Link: ${d.demoUrl}\n` : ''}\nHow do you want to use it? Tell me the page/section, the effect (keep, adapt or recreate) and any constraint. I will plan it before editing.`;
      setInput(text);
      inputRef.current?.focus();
    };
    window.addEventListener('olympus:reference-use', onUse);
    return () => window.removeEventListener('olympus:reference-use', onUse);
  }, [active]);

  // v0.0.47 — the unattended switch is read at SEND time; the chip reflects it.
  useEffect(() => {
    setUnattended(unattendedEnabled());
    const sync = () => setUnattended(unattendedEnabled());
    window.addEventListener(UNATTENDED_EVENT, sync);
    return () => window.removeEventListener(UNATTENDED_EVENT, sync);
  }, []);

  // #210: queue persistence (per conversation) — hydrate on mount and write
  // on every change. A restart resumes exactly what was pending.
  const queueKeyFor = useCallback((id: string) => `olympus-chat-queue:${id}`, []);
  useEffect(() => {
    persistConversationId(conversationIdRef.current, projectSlug);
    try {
      const raw = localStorage.getItem(queueKeyFor(conversationIdRef.current));
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        setQueued(parsed.filter((q: any) => q && typeof q.text === 'string' && q.text.trim())
          .map((q: any) => ({
            id: String(q.id || `q-${Math.random().toString(36).slice(2, 7)}`),
            text: String(q.text),
            context: typeof q.context === 'string' ? q.context : undefined,
            // #203: the persisted object URL is dead after a reload — rebuild
            // it from the on-disk path the upload route can serve.
            image: q.image && typeof q.image.savedPath === 'string'
              ? {
                thumbnailUrl: imageUrlFor(q.image.savedPath),
                savedPath: q.image.savedPath,
                filename: typeof q.image.filename === 'string' ? q.image.filename : 'reference image',
              }
              : undefined,
          })));
      }
    } catch { /* a corrupt queue is dropped, never fatal */ }
  }, [queueKeyFor]);
  useEffect(() => {
    try { localStorage.setItem(queueKeyFor(conversationIdRef.current), JSON.stringify(queued)); } catch {}
  }, [queued, queueKeyFor]);

  // #203: the transcript survives an app restart. Hydrate once on mount (the
  // restored conversation id picks the matching transcript) and persist on a
  // short debounce so streaming chunks don't hammer localStorage. Thinking
  // lines and parked permission cards are transient by nature — dropped.
  const persistMessagesT = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(messagesKeyFor(conversationIdRef.current));
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;
      const restored = parsed
        .filter((m: any) => m && typeof m.text === 'string' && m.type !== 'thinking' && m.permissionState !== 'pending')
        .map((m: any) => durableMessage({
          ...m,
          id: String(m.id || `r-${Math.random().toString(36).slice(2, 9)}`),
          ts: typeof m.ts === 'string' ? m.ts : new Date().toISOString(),
        }));
      // v0.0.61 — bound the restored transcript. A 200-message history with
      // huge tool outputs was re-parsed on mount and could take the renderer
      // down; the last 30 rows carry the context the user actually reads.
      if (restored.length > 0) setMessages(restored.slice(-30));
    } catch { /* a corrupt transcript is dropped, never fatal */ }
  }, []);
  useEffect(() => {
    if (persistMessagesT.current) clearTimeout(persistMessagesT.current);
    persistMessagesT.current = setTimeout(() => {
      // v0.0.84 edit — a cosmetic clear keeps the stored transcript.
      if (suppressPersistRef.current) { suppressPersistRef.current = false; return; }
      try {
        const rows = messages
          .filter(m => m.type !== 'thinking' && m.permissionState !== 'pending')
          .slice(-200)
          .map(durableMessage);
        localStorage.setItem(messagesKeyFor(conversationIdRef.current), JSON.stringify(rows));
      } catch { /* quota/corrupt — never fatal */ }
    }, 400);
    return () => { if (persistMessagesT.current) clearTimeout(persistMessagesT.current); };
  }, [messages]);

  // #203: the composer grows with its content (paragraphs, shift+enter
  // newlines) up to max-h-48, then scrolls. Reset to auto first so the box
  // also shrinks when text is deleted.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 192)}px`;
  }, [input]);

  // #210: FIFO auto-post — when the run idles (and nobody is waiting on an
  // answer/context), the head of the queue posts to the same warm session.
  // `queuePausedRef` keeps a user STOP from posting the rest.
  useEffect(() => {
    if (submitting || awaitingAnswer || awaitingContext) return;
    if (queuePausedRef.current) return;
    if (queued.length === 0) return;
    const next = queued[0];
    setQueued(prev => prev.slice(1));
    // v0.1.21 — the multi-attachment form wins; `image` is the legacy shape
    // persisted by an older queue.
    const legacy = next.attachments
      ?? (next.image ? [{ ...next.image, id: `legacy-${next.id}`, kind: 'image' as const }] : undefined);
    void submit(next.text, next.context, legacy);
  }, [submitting, awaitingAnswer, awaitingContext, queued, submit]);

  // v0.0.24 — DesignChoiceCard onAnswer. The card has already POSTed the
  // decision; this only injects the follow-up user turn so Athena proceeds
  // (or generates new options after a refinement).
  const handleDesignChoiceAnswer = useCallback((followUp: string, _reviewId: string) => {
    submit(followUp);
  }, [submit]);

  const handleChoice = useCallback((choice: string, context?: string) => {
    // POST the choice instead of WS.
    // Task 3 — if the user typed optional context into the inline box below
    // the choices, fold it into the displayed user message and send it as
    // the `context` field alongside the answer.
    const ctxTrim = context?.trim() || '';
    const displayText = ctxTrim ? `${choice}  (additional context: ${ctxTrim})` : choice;
    addMessage({ type: 'user', text: displayText });
    setAwaitingAnswer(false);
    fetch('/api/olympus/action', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'answer', text: choice, context: ctxTrim || undefined, conversationId: conversationIdRef.current, project: projectSlug ?? undefined }),
    }).catch(() => {});
  }, [addMessage]);

  const sendContext = useCallback(() => {
    // POST the context instead of WS.
    const ctx = context.trim();
    setAwaitingContext(false); setShowContext(false);
    if (ctx) addMessage({ type: 'user', text: ctx });
    setContext('');
    if (ctx) {
      fetch('/api/olympus/action', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'context', text: ctx, conversationId: conversationIdRef.current, project: projectSlug ?? undefined }),
      }).catch(() => {});
    }
  }, [context, addMessage]);

  const handlePermissionReply = useCallback((requestID: string, reply: 'once' | 'always' | 'reject') => {
    // Issue #46: the FIRST answer wins, and this is the one place that can
    // enforce it — the ask is only in pendingPermissionsRef while it is
    // genuinely unanswered. Three things can beat a button click to it: the
    // 120s timeout, a double-click, and the click that races the timer. Once
    // answered (here, by the timer, or by the SSE reply) the entry is gone,
    // and a second reply would 502 and double-answer one permission server-side.
    const ask = pendingPermissionsRef.current[requestID];
    if (!ask) return;
    delete pendingPermissionsRef.current[requestID];
    clearPermissionTimer(requestID);
    // POST the decision straight to OpenCode's permission API (via the action
    // route) — NOT a chat prompt. The matching card flips to its approved /
    // always / denied state when the `permission_replied` SSE event arrives.
    //
    // Issue #41: the tool + patterns ride along so the route can persist an
    // "always" grant to ~/.olympus/permissions.json. Without them the grant
    // would only last for this run and the next ask would card again.
    fetch('/api/olympus/action', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'respond-permission',
        requestID,
        decision: reply,
        tool: ask.tool,
        patterns: ask.patterns,
      }),
    }).then(r => {
      if (!r.ok) return r.json().then(j => { throw new Error(j.error || `HTTP ${r.status}`); });
    }).catch(err => {
      // The claim is ours, not the server's: OpenCode may never have seen the
      // decision (a dead warm server 502s, a dropped connection rejects). If we
      // keep the claim the card is frozen on a reply that was never delivered —
      // the exact freeze #46 exists to kill — so give the ask back to the
      // buttons. We deliberately do NOT re-arm the 120s timer here; the user is
      // looking at the error, and the buttons are the right affordance. A late
      // `permission_replied` for a restored claim just 502s harmlessly: the
      // server stays authoritative about what was actually answered.
      pendingPermissionsRef.current[requestID] = ask;
      addMessage({ type: 'error', text: `Permission reply failed: ${err.message}` });
    });
  }, [addMessage, clearPermissionTimer]);

  // Issue #46: the permission timeout needs this handler but is declared
  // before it, so the timer calls through a ref rather than a dependency.
  useEffect(() => {
    permissionReplyRef.current = handlePermissionReply;
  }, [handlePermissionReply]);

  const stop = useCallback(() => {
    // Abort the in-flight POST — the abort propagates to the server's
    // req.signal, cancelling the warm opencode run (not just local state).
    actionAbortRef.current?.abort();
    actionAbortRef.current = null;
    // #210: a stop is a request for quiet — do NOT auto-post the queue.
    queuePausedRef.current = true;
    setSubmitting(false); setAwaitingAnswer(false); setAwaitingContext(false);
    updateGodActivity('apollo', 'idle');
    addMessage({ type: 'system', text: 'Stopped.' });
  }, [addMessage, updateGodActivity]);

  // Reset terminal with confirmation (clears all messages, TODOs, god activity).
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [showNewSessionConfirm, setShowNewSessionConfirm] = useState(false);
  const [uploading, setUploading] = useState(false);
  // TDZ FIX — `uploadedFiles` and `uploadedFileDetails` useState declarations
  // MOVED to the top of the component (before this `submit` useCallback).
  // They were previously declared here, causing a TDZ ReferenceError because
  // `submit`'s dependency array references `uploadedFileDetails` before its
  // `const` binding was initialized.
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Task 2 — image upload state + ref. `uploadingImage` drives the spinner
  // on the image button. `imageInputRef` is the hidden <input type=file>
  // that we click programmatically.
  const [uploadingImage, setUploadingImage] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const resetTerminal = useCallback(() => {
    // Abort any in-flight run FIRST — otherwise the old SSE stream keeps
    // appending events into the freshly-reset message list (the loop the
    // user saw after resetting while a free-tier run was still generating).
    actionAbortRef.current?.abort();
    actionAbortRef.current = null;
    // Fresh conversation → fresh warm opencode session on the next message.
    // #210: the queue belonged to the old conversation — drop it (and its
    // persisted copy) instead of leaking pending prompts into a fresh run.
    try { localStorage.removeItem(`olympus-chat-queue:${conversationIdRef.current}`); } catch {}
    // #203: a reset is a fresh conversation — drop the old transcript too.
    try { localStorage.removeItem(messagesKeyFor(conversationIdRef.current)); } catch {}
    setQueued([]);
    setPendingAttachments(prev => {
      for (const a of prev) if (a.kind === 'image') URL.revokeObjectURL(a.thumbnailUrl);
      return [];
    });
    queuePausedRef.current = false;
    conversationIdRef.current = makeConversationId();
    persistConversationId(conversationIdRef.current, projectSlug);
    // Fix B: messages are replaced wholesale below, which drops any open
    // thinking line — keep the mirror honest or the next step_finish would
    // see a stale "still working" and never report done again.
    thinkingOpenRef.current = false;
    // #195: a reset drops the open thinking line — its buffered reasoning
    // and any pending flush go with it; the fresh transcript re-pins to
    // the bottom.
    if (reasoningFlushTRef.current) { clearTimeout(reasoningFlushTRef.current); reasoningFlushTRef.current = null; }
    reasoningBufRef.current = '';
    atBottomRef.current = true;
    setMessages([
      { id: 'sys-1', type: 'system' as const, text: t('terminal.welcome1', getLanguage()), ts: new Date().toISOString() },
      { id: 'sys-2', type: 'system' as const, text: t('terminal.welcome2', getLanguage()), ts: new Date().toISOString() },
    ]);
    setTodos([]);
    setGodStates(idleGodStates());
    setFocusedGod(null);
    setSubmitting(false);
    setAwaitingAnswer(false);
    setAwaitingContext(false);
    setShowContext(false);
    setInput('');
    setContext('');
    setUploadedFileDetails([]);
    // Issue #46: a reset abandons every parked ask — its timer has to go with
    // it, or it would fire minutes later and reply on behalf of a conversation
    // that no longer exists. Neither of these was cleared here before.
    clearAllPermissionTimers();
    pendingPermissionsRef.current = {};
    lastPermissionId.current = '';
    updateGodActivity('apollo', 'idle');
    setShowResetConfirm(false);
    inputRef.current?.focus();
  }, [updateGodActivity, clearAllPermissionTimers]);

  // File upload handler — sends files to /api/olympus/upload, then appends
  // the file paths to the uploadedFiles list so they can be included in the
  // next prompt to Apollo.
  const handleFileUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    try {
      const formData = new FormData();
      for (let i = 0; i < fileList.length; i++) {
        formData.append('files', fileList[i]);
      }
      const res = await fetch('/api/olympus/upload', { method: 'POST', body: formData });
      // Safe parse — a missing route or server error returns non-JSON
      // (Next.js renders a plain-text error page), which used to surface
      // as "Unexpected token 'S', \"Server act...\" is not valid JSON".
      const text = await res.text();
      let d: any;
      try {
        d = JSON.parse(text);
      } catch {
        throw new Error(`Upload endpoint error (HTTP ${res.status}): ${text.slice(0, 200)}`);
      }
      if (d.ok && d.files) {
        const names = d.files.map((f: any) => f.name);
        setUploadedFiles(prev => [...prev, ...names]);
        setUploadedFileDetails(prev => [...prev, ...d.files]);
        // P11.5 — surface extraction status + tree to the user.
        const summary = d.files.map((f: any) => {
          if (f.extracted) {
            const fileCount = f.tree ? (f.tree.match(/\n/g)?.length || 0) : '?';
            return `${f.name} → extracted (${fileCount} files${f.extractError ? `, ${f.extractError}` : ''})`;
          }
          if (f.extractError) return `${f.name} → ${f.extractError}`;
          // Clean notification — just the filename, no byte count
          return `${f.name}`;
        });
        addMessage({
          type: 'system',
          text: `${t('terminal.uploaded', getLanguage(), { n: d.files.length })}: ${summary.join(', ')}`,
        });
      } else {
        addMessage({ type: 'error', text: d.error || 'Upload failed' });
      }
    } catch (err: any) {
      addMessage({ type: 'error', text: `Upload failed: ${err.message}` });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }, [addMessage]);

  // ------------------------------------------------------------------
  // Task 2 — Image upload handler.
  //
  // When the user picks an image via the hidden <input type=file
  // accept="image/*">, we:
  //   1. Validate an active project exists (the image lives in
  //      <project>/reference-images/).
  //   2. Create a local object URL for the inline thumbnail preview.
  //   3. POST the file (multipart) to /api/olympus/image-upload with
  //      the active project path.
  //   4. The server saves it to <project>/reference-images/<ts>-<name>.<ext>
  //      and returns the absolute saved path.
  //   5. We submit() a prompt to Apollo: "I uploaded a reference image
  //      at <path> — use it for the design", with the inline thumbnail
  //      attached to the user message. Apollo can then route the image
  //      to Athena (built-in VLM skill) for analysis.
  // ------------------------------------------------------------------
  const handleImageUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    // Reset the input immediately so the same file can be re-selected
    // later (otherwise the onChange won't fire again for the same path).
    if (imageInputRef.current) imageInputRef.current.value = '';

    const projectPath = activeProject?.path;
    if (!projectPath) {
      addMessage({
        type: 'error',
        text: 'No active project. Select a project first — reference images are saved to <project>/reference-images/.',
      });
      return;
    }

    setUploadingImage(true);
    try {
      // Process each selected image (usually just one — but loop to handle
      // multi-select too. Each image becomes its own prompt to Apollo so
      // Athena gets a clean per-image VLM skill call.)
      for (let i = 0; i < fileList.length; i++) {
        const file = fileList[i];
        if (!file.type.startsWith('image/')) {
          addMessage({ type: 'error', text: `${file.name} is not an image — use the paperclip for code files.` });
          continue;
        }

        const thumbnailUrl = URL.createObjectURL(file);
        const formData = new FormData();
        formData.append('image', file);
        formData.append('projectPath', projectPath);

        let savedPath: string | null = null;
        let savedFilename: string = file.name;
        try {
          const res = await fetch('/api/olympus/image-upload', { method: 'POST', body: formData });
          const d = await res.json();
          if (d.ok && d.path) {
            savedPath = d.path;
            savedFilename = d.filename || file.name;
          } else {
            URL.revokeObjectURL(thumbnailUrl);
            addMessage({ type: 'error', text: d.error || `Image upload failed for ${file.name}` });
            continue;
          }
        } catch (err: any) {
          URL.revokeObjectURL(thumbnailUrl);
          addMessage({ type: 'error', text: `Image upload failed: ${err.message}` });
          continue;
        }

        // v0.1.21 — stage EVERY selected image; the old code overwrote the
        // previous chip and `break`ed after the first file (the "only the
        // last attachment survives" bug). The object URL stays owned by the
        // attachment until it is removed or the terminal resets.
        setPendingAttachments(prev => [...prev, {
          id: `img-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          kind: 'image',
          thumbnailUrl,
          savedPath: savedPath!,
          filename: savedFilename,
        }]);
      }
    } finally {
      setUploadingImage(false);
    }
  }, [activeProject, addMessage]);

  // v0.0.74 — PASTE ANYTHING (Ctrl+V), SHOW `[name]`.
  // The composer accepts images, documents and archives straight from the
  // clipboard. Every attachment is uploaded through the same routes the
  // paperclip/image buttons use, and its name is inserted into the prompt as
  // a compact `[name]` token — the transcript and the queue stay readable.
  const insertToken = useCallback((name: string) => {
    const token = `[${name}]`;
    setInput(prev => {
      if (prev.includes(token)) return prev;
      const sep = prev && !/\s$/.test(prev) ? ' ' : '';
      return `${prev}${sep}${token} `;
    });
  }, []);

  const pasteFiles = useCallback(async (files: File[]) => {
    if (files.length === 0) return;
    const projectPath = activeProject?.path;
    const images = files.filter(f => f.type.startsWith('image/'));
    const others = files.filter(f => !f.type.startsWith('image/'));

    // Images: the reference-image lane when a project is open (Athena can
    // find the saved path); the generic upload otherwise.
    for (const file of images) {
      if (projectPath) {
        try {
          const fd = new FormData();
          fd.append('image', file);
          fd.append('projectPath', projectPath);
          const res = await fetch('/api/olympus/image-upload', { method: 'POST', body: fd });
          const d = await res.json();
          if (d.ok && d.path) {
            const url = URL.createObjectURL(file);
            setPendingAttachments(prev => [...prev, {
              id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              kind: 'image',
              thumbnailUrl: url,
              savedPath: d.path,
              filename: d.filename || file.name,
            }]);
            insertToken(d.filename || file.name);
            continue;
          }
          addMessage({ type: 'error', text: d.error || `Image upload failed for ${file.name}` });
          continue;
        } catch (err: any) {
          addMessage({ type: 'error', text: `Image upload failed: ${err.message}` });
          continue;
        }
      }
      others.push(file);
    }

    if (others.length > 0) {
      setUploading(true);
      try {
        const fd = new FormData();
        for (const file of others) fd.append('files', file);
        const res = await fetch('/api/olympus/upload', { method: 'POST', body: fd });
        const text = await res.text();
        let d: any;
        try { d = JSON.parse(text); } catch { throw new Error(`Upload endpoint error (HTTP ${res.status})`); }
        if (d.ok && d.files) {
          setUploadedFiles(prev => [...prev, ...d.files.map((f: any) => f.name)]);
          setUploadedFileDetails(prev => [...prev, ...d.files]);
          for (const f of d.files) insertToken(f.name);
          addMessage({ type: 'system', text: `${d.files.length} file(s) attached: ${d.files.map((f: any) => f.name).join(', ')}` });
        } else {
          addMessage({ type: 'error', text: d.error || 'Upload failed' });
        }
      } catch (err: any) {
        addMessage({ type: 'error', text: `Upload failed: ${err.message}` });
      } finally {
        setUploading(false);
      }
    }
  }, [activeProject?.path, addMessage, insertToken]);

  const handlePaste = useCallback((e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData?.items || []);
    const files = items
      .filter((i) => i.kind === 'file')
      .map((i) => i.getAsFile())
      .filter((f): f is File => Boolean(f));
    if (files.length === 0) return; // plain text paste: the browser handles it
    e.preventDefault();
    void pasteFiles(files);
  }, [pasteFiles]);

  const toggleTodo = (id: string) => setTodos(prev => prev.map(t =>
    t.id === id ? { ...t, status: t.status === 'done' ? 'pending' : 'done' } : t,
  ));

  // Build a transcript summary of the
  // current conversation for the new-session handoff. Apollo receives
  // this in its fresh context window so the conversation continues
  // seamlessly. We:
  //   - Skip the initial welcome banners (sys-1 / sys-2) — static, no info.
  //   - Take the last 8 messages (oldest first).
  //   - Truncate very long messages so the summary itself doesn't blow
  //     up the new session's context (defeating the whole point).
  //   - Label each line with the speaker so Apollo knows who said what.
  const buildConversationSummary = useCallback(() => {
    const meaningful = messages.filter(m =>
      !(m.id === 'sys-1' || m.id === 'sys-2') &&
      m.text && m.text.trim().length > 0
    );
    // Collapse runs of consecutive assistant/system messages to a single
    // entry (the last one in the run). A model stuck re-emitting the same
    // kind of output (e.g. repeated "update the summary" blocks) would
    // otherwise poison the handoff — the new session would inherit dozens
    // of identical response lines and keep the loop alive.
    const collapsed: typeof meaningful = [];
    for (const m of meaningful) {
      const isAssistantLike = m.type === 'response' || m.type === 'system' || m.type === 'delegation' || m.type === 'todo';
      const prev = collapsed[collapsed.length - 1];
      if (prev && isAssistantLike && (prev.type === 'response' || prev.type === 'system' || prev.type === 'delegation' || prev.type === 'todo')) {
        collapsed[collapsed.length - 1] = m;
      } else {
        collapsed.push(m);
      }
    }
    const recent = collapsed.slice(-8);
    if (recent.length === 0) return '(no prior conversation)';
    const lines: string[] = [
      `Most recent ${recent.length} message${recent.length === 1 ? '' : 's'} (oldest first):`,
      '',
    ];
    const maxLen = 800;
    for (const m of recent) {
      const who =
        m.type === 'user' ? 'user' :
        m.type === 'response' ? (m.god ? (GOD_NAMES[m.god] || m.god) : 'assistant') :
        m.type === 'question' ? (m.god ? (GOD_NAMES[m.god] || m.god) : 'assistant') :
        m.type === 'context_request' ? (m.god ? (GOD_NAMES[m.god] || m.god) : 'assistant') :
        m.type === 'delegation' ? 'delegation' :
        m.type === 'todo' ? 'todo' :
        m.type === 'error' ? 'error' :
        'system';
      const text = m.text.length > maxLen
        ? m.text.slice(0, maxLen) + '... [truncated]'
        : m.text;
      lines.push(`[${who}]: ${text}`);
    }
    return lines.join('\n');
  }, [messages]);

  // Called when the user clicks "new session" in the ContextIndicator.
  // The reset is destructive (it drops the conversation and restarts the
  // warm server), so we confirm first instead of doing it on click.
  const handleNewSessionStart = useCallback(() => {
    // Show the box only. Aborting belongs to the CONFIRMED reset (resetTerminal
    // aborts); aborting on open would kill a live answer just because the
    // context crossed 95% and the offer appeared.
    setShowNewSessionConfirm(true);
  }, []);

  // Confirmed: perform the TRUE reset.
  //   1. Clear every piece of in-memory client state (resetTerminal does
  //      this: messages, thinking line, reasoning buffer, todos, god
  //      activity, uploads, plus a fresh conversationId).
  //   2. POST action:'reset-session' — the server calls cleanupServer() then
  //      ensureServer(), so the warm `opencode serve` is killed and a brand
  //      new one is spawned on the next free port. Only a new process can
  //      give a genuinely empty context window.
  //   3. Report the new port so the user can see the server really changed.
  // The indicator needs no explicit poke: resetTerminal rotates the
  // conversationId, and the next 5s poll finds no mapping → zeros.
  const confirmNewSession = useCallback(async (withHandoff = true) => {
    setShowNewSessionConfirm(false);
    // Issue #21: resetTerminal() rotates conversationId below, so capture the
    // pre-reset id FIRST and hand it to the server — that is the stale mapping
    // it needs to prune from ~/.olympus/opencode-sessions.json.
    const staleConversationId = conversationIdRef.current;
    // v0.0.84 — capture the compact brief BEFORE the transcript is replaced.
    // It is a file, not new context: the fresh session gets a short pointer.
    const handoff = withHandoff ? buildConversationSummary() : '';
    resetTerminal();
    setSubmitting(true);
    addMessage({ type: 'system', text: withHandoff ? 'Saving a compact handoff and starting a clean context…' : 'Starting a clean context…' });
    updateGodActivity('apollo', 'thinking', 'Starting a clean context...');
    ensureThinking();
    let continued = false;
    try {
      const res = await fetch('/api/olympus/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset-session', conversationId: staleConversationId, project: projectSlug ?? undefined, handoff: handoff || undefined }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        addMessage({ type: 'error', text: `Session reset failed: ${data?.error || res.status}` });
        removeThinking();
        return;
      }
      addMessage({
        type: 'system',
        text: `Clean context ready on port ${data.port} — the shared warm server keeps every other project alive${data.handoff?.path ? ` · handoff ${data.handoff.chars.toLocaleString()} chars` : ''}.`,
      });
      if (data.handoff?.path) {
        // The one click the box promised: continue the SAME work in the clean
        // window. `submit` owns the submitting lifecycle from here.
        removeThinking();
        setSubmitting(false);
        continued = true;
        // v0.0.85 — pin the lane the user is in. The handoff brief lives in
        // ~/.olympus/handoffs/ and its filename once became a NEW project
        // (olympus-handoff-context-window) while AIME was active. The server
        // also recognizes [OLYMPUS HANDOFF] for older clients.
        const projectPin = activeProject?.slug ? `[OLYMPUS-PROJECT ${activeProject.slug}]\n` : '';
        void submit(
          `${projectPin}[OLYMPUS HANDOFF] The context window was reset before it could degrade. Read your continuation brief first:\n${data.handoff.path}\n\nThen CONTINUE the same task from where it stopped. Do not restart it, do not ask the user to repeat the conversation, and do not claim work the brief does not support.`,
        );
      }
    } catch (e: any) {
      addMessage({ type: 'error', text: `Session reset failed: ${e?.message || 'network error'}` });
      removeThinking();
    } finally {
      if (!continued) {
        removeThinking();
        setSubmitting(false);
        updateGodActivity('apollo', 'idle');
        inputRef.current?.focus();
      }
    }
  }, [addMessage, updateGodActivity, ensureThinking, removeThinking, resetTerminal, buildConversationSummary, submit, activeProject?.slug]);

  // Called when the new-session stream ends. handleServerEvent already
  // processed the 'action_done' SSE event (reset submitting/awaiting/etc.
  // and added a "Task completed." / "Task failed" message). This is a
  // safety net for the case where the stream ended WITHOUT an
  // 'action_done' (network failure before the SSE stream started).
  const handleNewSessionDone = useCallback(() => {
    setSubmitting(false);
    setAwaitingAnswer(false);
    setAwaitingContext(false);
    updateGodActivity('apollo', 'idle');
    inputRef.current?.focus();
  }, [updateGodActivity]);

  // v0.0.84 edit — the worklog is the chat's durable record (user turns,
  // god responses, tool frames, system lines), not just the last bubble.
  const [worklogCopied, setWorklogCopied] = useState(false);
  const worklogText = useMemo(
    () => messages.map((m) => `[${m.ts}] ${m.type}${m.god ? ` ${m.god}` : ''}: ${m.text}`).join('\n\n'),
    [messages],
  );
  const copyWorklog = useCallback(async () => {
    const text = worklogText || '(empty worklog)';
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      } catch { /* clipboard unavailable */ }
    }
    setWorklogCopied(true);
    setTimeout(() => setWorklogCopied(false), 1800);
  }, [worklogText]);

  // Aesthetic clear only: the visible transcript goes; the OpenCode session,
  // conversationId, context, queue and todos stay untouched. The persisted
  // transcript is kept (the persist effect is suppressed for this update).
  const clearVisibleChat = useCallback(() => {
    try {
      localStorage.setItem(`olympus-chat-cleared:${conversationIdRef.current}`, JSON.stringify(messages.slice(-200).map(durableMessage)));
    } catch { /* the clear still works */ }
    suppressPersistRef.current = true;
    // Cosmetic clear: keep the view genuinely empty (no stray notice line).
    // The empty state with the intent prompt is the only thing left on screen;
    // the stored transcript and the model context stay untouched on disk.
    setMessages([]);
  }, [messages]);

  return (
    <div className="w-full h-full bg-olympus-bg flex flex-col overflow-hidden">
      <div className="min-h-8 shrink-0 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 px-3 py-1 border-b border-olympus-gold/10 bg-olympus-panel">
        <div className="flex min-w-0 items-center gap-1.5 text-[10px] font-mono">
          <Landmark size={11} style={{ color: GOD_COLOR }} className="shrink-0" />
          <span style={{ color: GOD_COLOR }} className="truncate font-semibold">{t('nav.apollo', language)}</span>
          <button
            type="button"
            onClick={() => setSurface('brain')}
            aria-label="Open the brain box"
            title="Open the brain box"
            className="ml-1 flex h-6 items-center gap-1 rounded border border-olympus-gold/15 px-1.5 text-[9px] text-olympus-text-dim transition-colors hover:border-olympus-gold/40 hover:text-olympus-gold"
          >
            <Orbit size={10} />
            <span className="tabular-nums">{graphData?.nodes?.length ?? 0}</span>
          </button>
          <span className="hidden text-olympus-text-dim sm:inline">-</span>
          {/* Only one mode now. Always "Interactive Mode" (green). */}
          <span className="hidden text-[9px] text-olympus-green sm:inline">
            Interactive Mode
          </span>
          <span className="hidden sm:inline-flex">
            <ProjectStrategyBadge projectSlug={projectSlug} god={focusedGod ?? 'apollo'} className="ml-1" />
          </span>
          {unattended && (
            <span className="hidden text-[8px] font-mono uppercase tracking-wide px-1 py-0.5 rounded bg-olympus-purple/15 text-olympus-purple ring-1 ring-olympus-purple/30 sm:inline" data-tip="No human at the keyboard: gates auto-approve and parks resume within the budget">
              unattended
            </span>
          )}
          {/* Compact "ctx N%" + bar.
              Placed next to the title so it reads as a session-state
              indicator (like a status LED) rather than a control. The
              "new session" button only renders when quality is warning
              or critical, so this slot is normally just the percentage
              + bar (subtle, no clutter). */}
          <div className="ml-2 hidden items-center sm:flex">
            <ContextIndicator
              project={projectSlug}
              getSummary={buildConversationSummary}
              getConversationId={() => conversationIdRef.current}
              onStart={handleNewSessionStart}
              onEvent={handleServerEvent}
              onDone={handleNewSessionDone}
            />
          </div>
        </div>
        <div className="hidden shrink-0 items-center gap-1 text-[9px] font-mono text-olympus-text-dim sm:flex">
          {/* Active CLI badge */}
          <span className="hidden xl:flex items-center gap-1 px-1.5 py-0.5 rounded bg-olympus-gold/10 ring-1 ring-olympus-gold/20 mr-1">
            <span style={{ color: GOD_COLOR }}>CLI:</span>
            <span style={{ color: GOD_COLOR }} className="font-semibold">{activeCli}</span>
          </span>
          <div className="hidden items-center gap-1 sm:flex">
            <UsageMeter />
            <OpencodeUpdateBadge />
          </div>
          {/* Removed the 2-way mode toggle (Apollo | OpenCode).
              Only the Interactive (Apollo) chat remains. The OpenCode Chat pane
              and the TUI are gone from this surface. */}
          <Users size={9} style={{ color: GOD_COLOR }} className="hidden xl:inline" />
          <span className="hidden xl:inline">{godStateList.filter(s => s.status !== 'idle').length} gods</span>
          {todos.length > 0 && (
            <>
              <span className="hidden text-olympus-text-dim sm:inline">-</span>
              <span className="hidden sm:inline">{todos.filter(t => t.status !== 'done').length}/{todos.length} todos</span>
            </>
          )}
          <OlympusTooltip content={worklogCopied ? 'Worklog copied' : 'Copy the chat worklog (turns, tools, system lines)'} side="bottom">
            <button
              onClick={() => void copyWorklog()}
              aria-label="Copy chat worklog"
              className="text-olympus-text-dim hover:text-olympus-cyan transition-colors"
            >
              {worklogCopied ? <Check size={10} className="text-olympus-green" /> : <Copy size={10} />}
            </button>
          </OlympusTooltip>
          <OlympusTooltip content="Clear the chat view only — the conversation and context are preserved" side="bottom">
            <button
              onClick={clearVisibleChat}
              aria-label="Clear chat view (conversation preserved)"
              className="text-olympus-text-dim hover:text-olympus-gold transition-colors"
            >
              <Eraser size={10} />
            </button>
          </OlympusTooltip>
          <OlympusTooltip content="Reset terminal (clears all messages + context)" side="bottom">
            <button
              onClick={() => setShowResetConfirm(true)}
              className="ml-2 text-olympus-text-dim hover:text-olympus-red transition-colors"
            >
              <RefreshCw size={10} />
            </button>
          </OlympusTooltip>
        </div>
      </div>

      {/* Reset confirmation dialog — Olympus styled, not browser default.
          v0.0.84 — the primary action is a CONTINUATION: a compact handoff is
          written to disk, the warm server restarts with a clean window, and
          Apollo resumes the same task from that brief. */}
      {showNewSessionConfirm && (
        <div className="shrink-0 px-3 py-2 bg-olympus-gold/10 border-b border-olympus-gold/30 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[10px] font-mono text-olympus-gold flex items-center gap-1.5">
            <RefreshCw size={11} />
            Context is nearly full. Continue the same work in a clean window? Apollo saves a compact handoff, restarts the warm server (~10s) and reads it back — the transcript stays on disk.
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowNewSessionConfirm(false)}
              className="text-[10px] font-mono px-2 py-1 rounded text-olympus-text-dim hover:bg-olympus-gold/10 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={() => void confirmNewSession(false)}
              className="text-[10px] font-mono px-2 py-1 rounded text-olympus-text-dim hover:bg-olympus-red/10 hover:text-olympus-red transition-colors"
              data-tip="Clear everything and start with no handoff"
            >
              Start empty
            </button>
            <button
              onClick={() => void confirmNewSession(true)}
              className="text-[10px] font-mono px-2 py-1 rounded bg-olympus-gold/20 text-olympus-gold hover:bg-olympus-gold/30 ring-1 ring-olympus-gold/30 transition-colors"
            >
              Handoff + continue
            </button>
          </div>
        </div>
      )}

      {showResetConfirm && (
        <div className="shrink-0 px-3 py-2 bg-olympus-red/10 border-b border-olympus-red/30 flex items-center justify-between">
          <span className="text-[10px] font-mono text-olympus-red flex items-center gap-1.5">
            <AlertCircle size={11} />
            Reset terminal? This clears all messages, TODOs, and context. This cannot be undone.
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowResetConfirm(false)}
              className="text-[10px] font-mono px-2 py-1 rounded text-olympus-text-dim hover:bg-olympus-gold/10 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={resetTerminal}
              className="text-[10px] font-mono px-2 py-1 rounded bg-olympus-red/20 text-olympus-red hover:bg-olympus-red/30 ring-1 ring-olympus-red/30 transition-colors"
            >
              Reset
            </button>
          </div>
        </div>
      )}

      {/* Issue #47 — toggled by typing /permissions. Owns its own fetch and
          revoke confirmations, so it stays out of the terminal's state. */}
      {showPermissions && <PermissionsPanel onClose={() => setShowPermissions(false)} />}

      <div className="flex-1 min-h-0 flex">
        {/* Only the Interactive (Apollo) chat remains.
            The OpenCode Mode toggle and the TerminalTabs rendering are gone.
            The Apollo chat uses /api/olympus/action (god delegation, todos, etc.). */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* #MINITASK: hop-in-flight mini-card — shows the current hop so the
            user sees WHO is doing WHAT without scrolling the transcript. */}
        {currentHop && (
          <div className="mb-2 px-3 py-2 rounded-md border border-olympus-gold/20 bg-olympus-card/50 flex items-center gap-2 text-[10px] font-mono">
            <span className="w-1.5 h-1.5 rounded-full bg-olympus-gold animate-pulse" />
            <span className="text-olympus-gold font-semibold">{currentHop.god}</span>
            <span className="text-olympus-text-dim">·</span>
            <span className="text-olympus-text">{currentHop.hopId}</span>
            {currentHop.elapsedMs > 0 && (
              <>
                <span className="text-olympus-text-dim">·</span>
                <span className="text-olympus-text-dim tabular-nums">
                  {currentHop.elapsedMs >= 60_000
                    ? `${Math.floor(currentHop.elapsedMs / 60_000)}m`
                    : `${Math.round(currentHop.elapsedMs / 1000)}s`}
                </span>
              </>
            )}
            {currentHop.artifacts.length > 0 && (
              <>
                <span className="text-olympus-text-dim">·</span>
                <span className="text-olympus-cyan truncate" data-tip={currentHop.artifacts.join('\n')}>
                  {currentHop.artifacts.length} artifact{currentHop.artifacts.length === 1 ? '' : 's'}
                </span>
              </>
            )}
            <span className="text-olympus-text-dim">·</span>
            <span className="text-olympus-text-dim truncate">{currentHop.lane}</span>
          </div>
        )}
        <div ref={scrollRef} onScroll={handleScroll} className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scroll px-3 py-2 font-mono text-[11px] leading-relaxed space-y-2">
            {!messages.some(m => m.type === 'user') && !submitting && (
              <div data-apollo-empty className="flex min-h-[36vh] flex-col items-center justify-center gap-4 px-4 py-8 text-center">
                <Orbit size={22} className="text-olympus-gold/70" />
                <div className="max-w-md">
                  <h2 className="text-[16px] font-medium text-olympus-text">{t('apollo.emptyTitle', language)}</h2>
                  <p className="mt-1 text-[11px] leading-relaxed text-olympus-text-dim">{t('apollo.emptySub', language)}</p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => { setInput(t('apollo.planPrompt', language)); inputRef.current?.focus(); }}
                    className="rounded-md border border-olympus-gold/20 bg-olympus-card/30 px-2.5 py-1.5 text-[10px] font-mono text-olympus-text-dim transition-colors hover:border-olympus-gold/40 hover:text-olympus-gold"
                  >{t('apollo.plan', language)}</button>
                  <button
                    type="button"
                    onClick={() => { setInput(t('apollo.fixPrompt', language)); inputRef.current?.focus(); }}
                    className="rounded-md border border-olympus-gold/20 bg-olympus-card/30 px-2.5 py-1.5 text-[10px] font-mono text-olympus-text-dim transition-colors hover:border-olympus-gold/40 hover:text-olympus-gold"
                  >{t('apollo.fix', language)}</button>
                  <button
                    type="button"
                    onClick={() => setSurface('brain')}
                    className="rounded-md border border-olympus-cyan/20 bg-olympus-cyan/5 px-2.5 py-1.5 text-[10px] font-mono text-olympus-cyan transition-colors hover:border-olympus-cyan/40"
                  >{t('apollo.brain', language)}</button>
                </div>
              </div>
            )}
            {messages.map(m => (
              <VisibleMessage
                key={m.id}
                message={m}
                focusedGod={focusedGod}
                onChoice={handleChoice}
                onPermissionReply={handlePermissionReply}
              />
            ))}
            {/* v0.0.24 — Athena's IN-CHAT design choice. Renders inline after
                the current turn when the olympus-design-review tool writes a
                design-choice-requested event. The user picks one option or
                writes a refinement; the answer auto-submits as a user turn. */}
            <DesignChoiceCard
              onAnswer={handleDesignChoiceAnswer}
              conversationId={conversationIdRef.current || ''}
            />
            {submitting && !awaitingAnswer && !awaitingContext && (
              <div className="flex items-center gap-2 text-olympus-text-dim">
                <Loader2 size={12} className="animate-spin" style={{ color: GOD_COLOR }} />
                <span>waiting for <span style={{ color: GOD_COLOR }}>Apollo</span>...</span>
              </div>
            )}
            {awaitingAnswer && (
              <div className="flex items-center gap-2 text-olympus-gold text-[10px]">
                <ChevronRight size={11} className="animate-pulse" />
                <span>click a choice above to answer...</span>
              </div>
            )}
            {awaitingContext && (
              <div className="flex items-center gap-2 text-olympus-gold text-[10px]">
                <ChevronRight size={11} className="animate-pulse" />
                <span>type context below, Cmd+Enter to send (empty = skip)...</span>
              </div>
            )}
          </div>

          {showContext && (
            <div className="shrink-0 border-t border-olympus-gold/10 bg-olympus-panel px-3 py-2">
              <div className="text-[9px] font-mono text-olympus-text-dim mb-1">
                Additional context {awaitingContext ? '(Apollo is waiting — Cmd+Enter to send, empty = skip)' : '(optional)'}:
              </div>
              <textarea
                ref={contextRef}
                value={context}
                onChange={e => setContext(e.target.value)}
                placeholder="Add any extra context..."
                className="w-full bg-olympus-bg border border-olympus-gold/15 rounded-md px-2 py-1.5 text-[11px] font-mono text-olympus-text outline-none focus:border-olympus-gold/40 resize-none"
                rows={2}
                onKeyDown={e => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    if (awaitingContext) sendContext();
                    else submit(input, context);
                  }
                }}
              />
            </div>
          )}

          {/* #210: the visible queue — numbered chips, editable, cancellable. */}
          {queued.length > 0 && (
            <div className="shrink-0 border-t border-olympus-gold/10 bg-olympus-panel/80 px-3 py-1.5 flex flex-wrap items-center gap-1.5">
              <span className="text-[9px] font-mono text-olympus-text-dim shrink-0">
                queued ({queued.length}){queuePausedRef.current ? ' · paused — send or click to resume' : ''}
              </span>
              {queued.map((q, i) => (
                <span
                  key={q.id}
                  className="group flex items-center gap-1 max-w-[260px] rounded border border-olympus-gold/20 bg-olympus-card/70 px-1.5 py-0.5 text-[9px] font-mono text-olympus-text"
                >
                  <span className="text-olympus-gold/70">{i + 1}.</span>
                  <span className="truncate">{q.text}</span>
                  <button
                    data-tip="Edit (loads back into the input)"
                    onClick={() => {
                      setInput(q.text);
                      if (q.context) { setContext(q.context); setShowContext(true); }
                      setQueued(prev => prev.filter(x => x.id !== q.id));
                      queuePausedRef.current = false;
                    }}
                    className="text-olympus-text-dim hover:text-olympus-gold shrink-0"
                  >
                    <Pencil size={9} />
                  </button>
                  <button
                    data-tip="Cancel this queued message"
                    onClick={() => setQueued(prev => prev.filter(x => x.id !== q.id))}
                    className="text-olympus-text-dim hover:text-olympus-red shrink-0"
                  >
                    <X size={9} />
                  </button>
                </span>
              ))}
            </div>
          )}

          {creativeQueue.length > 0 && (
            <div className="shrink-0 border-t border-olympus-purple/20 bg-olympus-purple/5 px-3 py-1.5">
              <div className="flex items-center gap-1.5 text-[9px] font-mono">
                <Sparkles size={10} className="text-olympus-purple" />
                <span className="text-olympus-purple">queue · {creativeQueue.length}</span>
                {creativeQueue[0].priority === 'high' && <span className="rounded px-1 text-[8px] uppercase text-olympus-red ring-1 ring-olympus-red/30">high</span>}
                {creativeQueue[0].reference?.name && <span className="max-w-[120px] truncate rounded px-1 text-[8px] text-olympus-cyan ring-1 ring-olympus-cyan/20">ref: {creativeQueue[0].reference.name}</span>}
                <span className="rounded px-1 text-[8px] uppercase text-olympus-text-dim ring-1 ring-olympus-text-dim/20">{creativeQueue[0].source ?? 'terminal'}</span>
                <span className="min-w-0 flex-1 truncate text-olympus-text-dim">{creativeQueue[0].text}</span>
                <button
                  onClick={() => void drainCreative(creativeQueue[0])}
                  className="rounded px-2 py-0.5 text-olympus-gold ring-1 ring-olympus-gold/25 hover:bg-olympus-gold/10"
                >
                  send
                </button>
              </div>
            </div>
          )}

          <div className="shrink-0 border-t border-olympus-gold/10 bg-olympus-panel px-3 py-2">
            <ApolloInterviewCard projectSlug={projectSlug}
              open={interviewOpen}
              prompt={interviewPrompt}
              onStart={startInterview}
              onSkip={skipInterview}
              onDontAskAgain={dontAskAgain}
            />
            {/* v0.1.21 — every staged attachment is a visible, removable chip.
                Images, marks and files all share the rail; nothing overwrites. */}
            {(pendingAttachments.length > 0 || uploadedFileDetails.length > 0) && (
              <div className="mb-2 flex max-h-24 flex-wrap gap-1.5 overflow-y-auto pl-5 custom-scroll">
                {pendingAttachments.map((a) => a.kind === 'image' ? (
                  <span key={a.id} className="inline-flex items-center gap-1.5 rounded-md border border-olympus-cyan/25 bg-olympus-card/50 px-1.5 py-1" data-tip={a.savedPath}>
                    <img src={a.thumbnailUrl} alt={a.filename} className="h-5 w-5 rounded-sm object-cover ring-1 ring-olympus-cyan/30" />
                    <span className="max-w-[140px] truncate text-[9px] font-mono text-olympus-cyan">[{a.filename}]</span>
                    <button data-tip="Remove attached image" onClick={() => removeAttachment(a.id)} className="text-olympus-text-dim hover:text-olympus-red shrink-0">
                      <X size={10} />
                    </button>
                  </span>
                ) : (
                  <span key={a.id} className="inline-flex items-center gap-1.5 rounded-md border border-olympus-gold/25 bg-olympus-card/50 px-1.5 py-1" data-tip={a.mark.screenshot?.path || a.mark.page}>
                    {a.thumbnailUrl
                      ? <img src={a.thumbnailUrl} alt={`mark ${a.mark.page}`} className="h-5 w-5 rounded-sm object-cover ring-1 ring-olympus-gold/30" />
                      : <ImageIcon size={12} className="text-olympus-gold shrink-0" />}
                    <span className="max-w-[150px] truncate text-[9px] font-mono text-olympus-gold">mark · {a.mark.page}</span>
                    <span className="max-w-[140px] truncate text-[8px] font-mono text-olympus-text-dim">{a.mark.instruction || 'add prompt in chat'}</span>
                    <button data-tip="Remove mark" onClick={() => removeAttachment(a.id)} className="text-olympus-text-dim hover:text-olympus-red shrink-0">
                      <X size={10} />
                    </button>
                  </span>
                ))}
                {uploadedFileDetails.map((f, i) => (
                  <span key={`file-${f.path}-${i}`} className="inline-flex items-center gap-1 rounded-md border border-olympus-gold/15 bg-olympus-card/50 px-1.5 py-1" data-tip={f.path}>
                    <Paperclip size={9} className="text-olympus-gold shrink-0" />
                    <span className="max-w-[150px] truncate text-[9px] font-mono text-olympus-text">{f.name}</span>
                    <button
                      data-tip="Remove file"
                      onClick={() => {
                        setUploadedFileDetails(prev => prev.filter((x) => x.path !== f.path));
                        setUploadedFiles(prev => prev.filter((n) => n !== f.name));
                      }}
                      className="text-olympus-text-dim hover:text-olympus-red shrink-0"
                    >
                      <X size={9} />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="flex min-w-0 items-end gap-2">
            <span style={{ color: GOD_COLOR }} className="font-mono text-[12px] shrink-0 pb-1">$</span>
            <textarea
              ref={inputRef}
              rows={1}
              value={input}
              onChange={e => setInput(e.target.value)}
              onPaste={handlePaste}
              data-tip="Paste text, images, documents or archives (Ctrl+V) — each attachment becomes [name]"
              onKeyDown={e => {
                // Enter sends; Shift+Enter inserts a paragraph break.
                if (e.key === 'Enter' && !e.shiftKey && !awaitingAnswer && !awaitingContext) {
                  e.preventDefault();
                  requestSubmit(input, context, pendingAttachments);
                }
              }}
              disabled={awaitingAnswer || awaitingContext}
              placeholder={awaitingAnswer ? 'click a choice above (or type optional context in the box under the question)...' : awaitingContext ? 'type context below (Cmd+Enter)...' : submitting ? t('terminal.queuePlaceholder', language) : t('terminal.placeholder', language)}
              className="min-w-0 flex-1 bg-transparent border-0 outline-none resize-none text-[12px] font-mono leading-relaxed text-olympus-text placeholder:text-olympus-text-dim disabled:opacity-50 max-h-48 overflow-y-auto py-1"
            />
            {/* Task 3 — the always-visible "ctx" toggle button is gone.
                Additional context is now collected inline under each
                interview question (see MessageRenderer's question branch).
                The `context_request` flow (Apollo explicitly asking for
                context after a task) still drives `showContext`/`awaitingContext`
                and renders the textarea below when needed. */}
            {/* File upload button — accepts .rar, .tar, .svg, code files */}
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".rar,.tar,.tar.gz,.tgz,.zip,.svg,.md,.txt,.json,.yaml,.yml,.ts,.tsx,.js,.jsx,.py,.rs,.go,.java,.c,.cpp,.h,.hpp,.cs,.rb,.php,.swift,.kt,.scala,.sh,.bash,.ps1,.bat,.html,.css,.scss,.less,.vue,.svelte,.sql,.graphql,.proto"
              onChange={handleFileUpload}
              className="hidden"
            />
            <OlympusTooltip content="Upload documents for the gods to read (.rar, .tar, .svg, code files)" side="top">
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className={cn(
                  'flex items-center gap-1 px-1.5 py-1 rounded text-[9px] font-mono transition-all shrink-0',
                  uploading ? 'text-olympus-gold animate-pulse' : 'text-olympus-text-dim hover:text-olympus-gold',
                )}
              >
                {uploading ? <Loader2 size={10} className="animate-spin" /> : <Paperclip size={10} />}
                {uploadedFiles.length > 0 && (
                  <span className="text-olympus-gold">{uploadedFiles.length}</span>
                )}
              </button>
            </OlympusTooltip>
            {/* Task 2 — Image upload button. Saves the image to
                <active-project>/reference-images/<timestamp>.<ext> and
                sends Apollo a prompt pointing at the saved path so Athena
                can analyze it via the built-in VLM skill. Disabled (with a hint)
                when no project is active. */}
            <input
              ref={imageInputRef}
              type="file"
              multiple
              accept="image/png,image/jpeg,image/jpg,image/gif,image/webp,image/bmp,image/svg+xml"
              onChange={handleImageUpload}
              className="hidden"
            />
            <OlympusTooltip
              content={
                activeProject?.path
                  ? `Attach a reference image — saved to <project>/reference-images/ and sent with your next message (Athena analyzes it via VLM skill)`
                  : 'Select an active project first — reference images are saved to <project>/reference-images/'
              }
              side="top"
            >
              <button
                onClick={() => imageInputRef.current?.click()}
                disabled={uploadingImage || !activeProject?.path || submitting}
                className={cn(
                  'flex items-center gap-1 px-1.5 py-1 rounded text-[9px] font-mono transition-all shrink-0',
                  uploadingImage
                    ? 'text-olympus-cyan animate-pulse cursor-pointer'
                    : activeProject?.path
                      ? 'text-olympus-text-dim hover:text-olympus-cyan cursor-pointer'
                      // No-project case: keep the ImageIcon (do NOT swap to Ban),
                      // dim it, and apply the custom OLYMPUS ban cursor. The
                      // native Windows red-circle-slash cursor is replaced by
                      // the SVG ban overlay (.olympus-ban-cursor in globals.css).
                      : 'text-olympus-text-dim/40 olympus-ban-cursor',
                )}
              >
                {uploadingImage ? (
                  <Loader2 size={10} className="animate-spin" />
                ) : (
                  <ImageIcon size={10} />
                )}
              </button>
            </OlympusTooltip>
            {submitting ? (
              <div className="flex items-center gap-1.5 shrink-0">
                <OlympusTooltip content="Queue this message (posts when the run idles)" side="top">
                  <button
                    onClick={() => requestSubmit(input, context, pendingAttachments)}
                    disabled={!input.trim()}
                    className={cn(
                      'flex items-center gap-1 px-2 py-1 rounded text-[10px] font-mono transition-all shrink-0',
                      input.trim() ? 'bg-olympus-gold/15 ring-1 ring-olympus-gold/30 hover:bg-olympus-gold/25 cursor-pointer' : 'bg-olympus-card/50 ring-1 ring-olympus-red/10 opacity-50',
                    )}
                    style={input.trim() ? { color: GOD_COLOR } : { color: 'var(--olympus-text-dim)' }}
                  >
                    <Send size={11} /> queue
                  </button>
                </OlympusTooltip>
                <OlympusTooltip content="Stop generation" side="top">
                  <button
                    onClick={stop}
                    className="flex items-center gap-1 px-2 py-1 rounded text-[10px] font-mono bg-olympus-red/20 text-olympus-red hover:bg-olympus-red/30 transition-all shrink-0"
                  >
                    <Square size={11} /> {t('terminal.stop', language)}
                  </button>
                </OlympusTooltip>
              </div>
            ) : (
              <OlympusTooltip content={input.trim() ? 'Send to Apollo (Enter)' : 'Type something to send'} side="top">
                {/* empty-input: keep Send icon */}
                <button
                  onClick={() => requestSubmit(input, context, pendingAttachments)}
                  disabled={!input.trim()}
                  className={cn(
                    'flex items-center gap-1 px-2 py-1 rounded text-[10px] font-mono transition-all shrink-0',
                    input.trim()
                      ? 'bg-olympus-gold/15 ring-1 ring-olympus-gold/30 hover:bg-olympus-gold/25 cursor-pointer'
                      : 'bg-olympus-card/50 ring-1 ring-olympus-red/10 olympus-ban-cursor',
                  )}
                  style={input.trim() ? { color: GOD_COLOR } : { color: 'var(--olympus-text-dim)' }}
                >
                  <><Send size={11} /> {t('terminal.send', language)}</>
                </button>
              </OlympusTooltip>
            )}
            <span className="hidden sm:flex items-center gap-1 text-[9px] font-mono text-olympus-text-dim pb-1">
              <CornerDownLeft size={9} /> enter · shift+enter
            </span>
            </div>
          </div>
        </div>

        {!compact && (godStateList.length > 0 || todos.length > 0) && (
          parthenonCollapsed ? (
            <ParthenonRailCollapsed states={godStateList} focusedGod={focusedGod} onFocus={setFocusedGod} onExpand={() => setParthenonCollapsed(false)} />
          ) : (
            <div className="w-60 shrink-0 border-l border-olympus-gold/10 bg-olympus-panel flex flex-col min-h-0">
              {/* The cards scroll; the plan does not. A checklist you have to
                  scroll to find is not telling you what is happening now. */}
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scroll">
                <GodPanel states={godStateList} focusedGod={focusedGod} onFocus={setFocusedGod} onCollapse={() => setParthenonCollapsed(true)} projectSlug={projectSlug} projectPath={activeProject?.path ?? null} active={active} />
              </div>
              <PlanPanel items={todos} onToggle={toggleTodo} />
            </div>
          )
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* MessageRenderer — renders each message type. Written with proper    */
/* multi-line JSX to avoid parsing errors.                             */
/*                                                                      */
/* Task 1 — 'response', 'god', 'system', 'todo' messages are rendered  */
/* as markdown (via `marked`) inside the .olympus-markdown CSS class   */
/* defined in globals.css. The HTML is memoized so we don't re-parse   */
/* the same text on every render. User/error/delegation/context_request*/
/* stay as plain text — they're authored, not LLM-output.              */
/*                                                                      */
/* Task 2 — user messages may carry an inline image thumbnail          */
/* (`imagePath`) shown above the message text.                          */
/*                                                                      */
/* Task 3 — question messages render a small inline context textarea   */
/* below the choices. See QuestionMessage below.                        */
/* ------------------------------------------------------------------ */
/**
 * Issue #42 — click-to-focus. Focusing a god in the Parthenon narrows the
 * stream to that god's frames. Frames with no god are global by construction
 * (the user's own words, system notices, errors), and hiding them would strand
 * a parked run with nothing to answer — so they always stay visible.
 */
// #195: React.memo — appending a message re-renders the parent, but old
// rows keep identical props (stable message ids + useCallback'd handlers)
// and skip re-rendering entirely; only the live row updates.
const VisibleMessage = memo(function VisibleMessage({
  message,
  focusedGod,
  ...rest
}: {
  message: ChatMessage;
  focusedGod: string | null;
  onChoice: (choice: string, context?: string) => void;
  onPermissionReply: (requestID: string, reply: 'once' | 'always' | 'reject') => void;
}) {
  if (focusedGod && message.god && message.god !== focusedGod) return null;
  return <MessageRenderer message={message} {...rest} />;
});

const MessageRenderer = memo(function MessageRenderer({
  message,
  onChoice,
  onPermissionReply,
}: {
  message: ChatMessage;
  onChoice: (choice: string, context?: string) => void;
  onPermissionReply: (requestID: string, reply: 'once' | 'always' | 'reject') => void;
}) {
  const time = new Date(message.ts).toLocaleTimeString('en-US', { hour12: false });

  // Task 1 — memoize markdown HTML for the types that should render
  // formatted. Returns null for types that stay as plain text.
  const markdownHtml = useMemo(() => {
    if (
      message.type === 'response' ||
      message.type === 'god' ||
      message.type === 'system' ||
      message.type === 'todo'
    ) {
      // v0.0.61 — never hand an unbounded string to the parser. 16k chars is
      // far beyond a readable row and keeps the render path predictable.
      const text = message.text.length > 16_000 ? `${message.text.slice(0, 16_000)}\n\n… (truncated)` : message.text;
      return renderMarkdown(text);
    }
    return null;
  }, [message.type, message.text]);

  // ----------------------------------------------------------------
  // USER — plain text (the user's input is never rendered as
  // markdown). Task 2: optionally render an inline image thumbnail
  // above the text when the message carries an uploaded image.
  //
  // Alignment fix: the timestamp sits in a fixed w-16 column on the
  // left, and ALL content (the `$` prompt marker + text + optional
  // image) lives in a single flex-1 column on the right. This keeps
  // every message type's content starting at the same x position,
  // regardless of whether the row has icons, markdown, or plain text.
  // ----------------------------------------------------------------
  if (message.type === 'user') {
    return (
      <div className="flex items-start gap-2 mt-2">
        <span className="text-[9px] text-olympus-text-dim shrink-0 tabular-nums w-16 pt-0.5 leading-none">{time}</span>
        <div className="flex-1 min-w-0">
          {/* v0.1.21 — the whole image batch; the legacy single fields remain
              for a transcript persisted by an older build. */}
          {message.images && message.images.length > 0 ? (
            <div className="mb-1.5 flex flex-wrap gap-1.5">
              {message.images.map((img, i) => (
                <div
                  key={`${img.savedPath}:${i}`}
                  className="inline-flex max-w-full items-center gap-2 rounded-lg border border-olympus-gold/20 bg-olympus-card/60 p-1.5 pr-3"
                  data-tip={`saved → ${img.savedPath}`}
                >
                  <img src={img.thumbnailUrl} alt={img.filename} className="h-12 w-12 rounded object-cover ring-1 ring-olympus-gold/25" />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1 text-[8px] font-mono uppercase tracking-wide text-olympus-gold">
                      <ImageIcon size={9} /> {t('terminal.image', getLanguage())}
                    </span>
                    <span className="block max-w-[180px] truncate text-[10px] font-mono text-olympus-text">{img.filename}</span>
                    <span className="block text-[8px] font-mono text-olympus-text-dim">{t('terminal.attachedPrompt', getLanguage())}</span>
                  </span>
                </div>
              ))}
            </div>
          ) : message.imagePath && (
            <div
              className="mb-1.5 inline-flex max-w-full items-center gap-2 rounded-lg border border-olympus-gold/20 bg-olympus-card/60 p-1.5 pr-3"
              data-tip={message.imageSavedPath ? `saved → ${message.imageSavedPath}` : undefined}
            >
              <img
                src={message.imagePath}
                alt={message.imageFilename || 'reference image'}
                className="h-12 w-12 rounded object-cover ring-1 ring-olympus-gold/25"
              />
              <span className="min-w-0">
                <span className="flex items-center gap-1 text-[8px] font-mono uppercase tracking-wide text-olympus-gold">
                  <ImageIcon size={9} /> {t('terminal.image', getLanguage())}
                </span>
                <span className="block truncate text-[10px] font-mono text-olympus-text">
                  {message.imageFilename || 'reference image'}
                </span>
                <span className="block text-[8px] font-mono text-olympus-text-dim">
                  {t('terminal.attachedPrompt', getLanguage())}
                </span>
              </span>
            </div>
          )}
          {message.marks && message.marks.length > 0 && (
            <div className="mb-1.5 flex flex-wrap gap-1.5">
              {message.marks.map((m) => (
                <div
                  key={m.id}
                  className="inline-flex max-w-full items-center gap-2 rounded-lg border border-olympus-gold/25 bg-olympus-gold/5 p-1.5 pr-3"
                  data-tip={[m.screenshot ? `screenshot → ${m.screenshot}` : '', m.recording ? `recording → ${m.recording}` : ''].filter(Boolean).join('\n') || m.page}
                >
                  {m.thumbnailUrl
                    ? <img src={m.thumbnailUrl} alt={`mark ${m.page}`} className="h-12 w-12 rounded object-cover ring-1 ring-olympus-gold/25" />
                    : <span className="flex h-12 w-12 items-center justify-center rounded bg-olympus-bg ring-1 ring-olympus-gold/20"><ImageIcon size={14} className="text-olympus-gold" /></span>}
                  <span className="min-w-0">
                    <span className="flex items-center gap-1 text-[8px] font-mono uppercase tracking-wide text-olympus-gold">
                      <ImageIcon size={9} /> mark · {m.page}
                    </span>
                    <span className="block max-w-[200px] truncate text-[10px] font-mono text-olympus-text">{m.instruction || 'see the prompt'}</span>
                    <span className="block text-[8px] font-mono text-olympus-text-dim">
                      {m.screenshot ? 'screenshot' : 'element'}{m.recording ? ' · video' : ''}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          )}
          {message.uploadedFiles && message.uploadedFiles.length > 0 && (
            <div className="mb-1.5 flex flex-wrap gap-1.5">
              {message.uploadedFiles.map((f, i) => (
                <span key={`${f.name}:${i}`} className="inline-flex max-w-full items-center gap-1 rounded-md border border-olympus-gold/15 bg-olympus-card/50 px-1.5 py-1 text-[9px] font-mono text-olympus-text-dim" data-tip={f.path}>
                  <Paperclip size={9} className="shrink-0 text-olympus-gold" />
                  <span className="truncate text-olympus-text">{f.name}</span>
                  <span className="shrink-0">{f.size} B</span>
                </span>
              ))}
            </div>
          )}
          <div className="flex items-start gap-1.5">
            <span className="shrink-0 text-olympus-cyan">$</span>
            <span className="text-olympus-text wrap-break-word whitespace-pre-wrap flex-1 min-w-0">{message.text}</span>
          </div>
        </div>
      </div>
    );
  }

  // ----------------------------------------------------------------
  // SYSTEM — short status messages. Rendered as markdown so a plan
  // .md file Apollo echoes back as a system message gets formatted.
  // Falls back to plain text if marked produced nothing.
  // ----------------------------------------------------------------
  if (message.type === 'system') {
    if (message.meta?.kind === 'campaign-report') {
      return (
        <div className="flex items-start gap-2 mt-1">
          <span className="text-[9px] text-olympus-text-dim shrink-0 tabular-nums w-16 pt-0.5 leading-none">{time}</span>
          <div className="min-w-0 flex-1">
            <SafeCampaignReportCard meta={message.meta} text={message.text} />
          </div>
        </div>
      );
    }
    return (
      <div className="flex items-start gap-2">
        <span className="text-[9px] text-olympus-text-dim shrink-0 tabular-nums w-16 pt-0.5 leading-none">{time}</span>
        <div className="flex-1 min-w-0">
          {markdownHtml ? (
            <div
              className="olympus-markdown text-[11px]"
              dangerouslySetInnerHTML={{ __html: markdownHtml }}
            />
          ) : (
            <span className="text-olympus-text-dim">{message.text}</span>
          )}
        </div>
      </div>
    );
  }

  if (message.type === 'error') {
    return (
      <div className="flex items-start gap-2">
        <span className="text-[9px] text-olympus-text-dim shrink-0 tabular-nums w-16 pt-0.5 leading-none">{time}</span>
        <div className="flex items-start gap-1.5 flex-1 min-w-0">
          <AlertCircle size={11} className="text-olympus-red shrink-0 mt-0.5" />
          <span className="text-olympus-red wrap-break-word flex-1 min-w-0">{message.text}</span>
        </div>
      </div>
    );
  }

  if (message.type === 'demigod') {
    // #185: the demigod's live stream — collapsible, author-chipped, and
    // auto-open while it streams (closes to a one-line summary when done).
    return (
      <div className="flex items-start gap-2">
        <span className="text-[9px] text-olympus-text-dim shrink-0 tabular-nums w-16 pt-0.5 leading-none">{time}</span>
        <details open={message.streaming} className="flex-1 min-w-0 group">
          <summary className="flex items-center gap-1.5 cursor-pointer list-none select-none">
            <span className="text-[8px] font-mono px-1 py-0.5 rounded bg-olympus-purple/15 text-olympus-purple ring-1 ring-olympus-purple/25">
              {message.demigod}
            </span>
            <span className="text-[8px] font-mono text-olympus-text-dim">
              {message.streaming ? 'streaming…' : 'stream'}
            </span>
            {message.god && (
              <span className="text-[8px] font-mono text-olympus-gold/70">via {GOD_NAMES[message.god] || message.god}</span>
            )}
          </summary>
          <div className="mt-1 pl-2 border-l border-olympus-purple/25 text-[10px] text-olympus-text-dim whitespace-pre-wrap wrap-break-word max-h-64 overflow-y-auto">
            {message.text}
          </div>
        </details>
      </div>
    );
  }

  if (message.type === 'delegation') {
    const Icon = message.god ? GOD_ICONS[message.god] : null;
    return (
      <div className="flex items-start gap-2">
        <span className="text-[9px] text-olympus-text-dim shrink-0 tabular-nums w-16 pt-0.5 leading-none">{time}</span>
        <div className="flex items-center gap-1.5 flex-1 min-w-0">
          <Zap size={11} style={{ color: 'var(--olympus-purple)' }} className="shrink-0 mt-0.5" />
          <span className="text-olympus-purple wrap-break-word flex-1 min-w-0">{message.text}</span>
          {Icon && <Icon size={11} style={{ color: GOD_COLOR }} className="shrink-0 mt-0.5" />}
        </div>
      </div>
    );
  }

  if (message.type === 'tool') {
    // Issue #32: compact one-line tool activity. Dimmer than a delegation
    // frame — these are frequent and are signal, not narration. Deliberately
    // NOT markdown-rendered (bash output can contain backticks/brackets).
    // Issue #44: file-touching tools render a diff-aware frame instead; every
    // other tool keeps exactly the single compact line it had.
    return (
      <div className="flex items-start gap-2">
        <span className="text-[9px] text-olympus-text-dim shrink-0 tabular-nums w-16 pt-0.5 leading-none">{time}</span>
        <div className="flex-1 min-w-0">
          <ToolFrame toolName={message.toolName || ''} input={message.toolInput} text={message.text} />
        </div>
      </div>
    );
  }

  if (message.type === 'context_request') {
    const Icon = message.god ? GOD_ICONS[message.god] : null;
    return (
      <div className="flex items-start gap-2 mt-2">
        <span className="text-[9px] text-olympus-text-dim shrink-0 tabular-nums w-16 pt-0.5 leading-none">{time}</span>
        <div className="flex items-start gap-1.5 flex-1 min-w-0">
          {Icon && <Icon size={11} style={{ color: GOD_COLOR }} className="shrink-0 mt-0.5 animate-pulse" />}
          <div className="flex-1 min-w-0">
            <div className="text-olympus-gold font-semibold mb-1">
              {GOD_NAMES[message.god!] || 'Apollo'} asks:
            </div>
            <div className="text-olympus-text">{message.text}</div>
            <div className="text-[9px] text-olympus-text-dim mt-1">type in the context box below (Cmd+Enter to send, empty = skip)</div>
          </div>
        </div>
      </div>
    );
  }

  // ----------------------------------------------------------------
  // QUESTION — interview prompt with dynamic choices. Task 3: a
  // small inline context textarea lives below the choices so the
  // user can send extra context along with their answer. This
  // replaces the always-visible "ctx" toggle button.
  // ----------------------------------------------------------------
  if (message.type === 'question') {
    return <QuestionMessage message={message} onChoice={onChoice} time={time} />;
  }

  // ----------------------------------------------------------------
  // THINKING — one self-updating "thinking… (Ns)" counter line. Purely
  // client-side (1s interval over message.ts); it keeps counting through
  // tool runs, permission waits, and provider stalls, replacing the dead
  // silence that made freezes #1–#3 look identical.
  // ----------------------------------------------------------------
  if (message.type === 'thinking') {
    return <ThinkingMessage message={message} time={time} />;
  }

  // ----------------------------------------------------------------
  // PERMISSION — OpenCode blocked the run on a permission ask.
  // Buttons POST to /api/olympus/action {action:'permission'} which hits
  // the warm server's /permission/{id}/reply endpoint directly.
  // ----------------------------------------------------------------
  if (message.type === 'permission') {
    const pending = message.permissionState === 'pending';
    const decided = message.permissionState === 'approved' ? '✓ approved for this run'
      : message.permissionState === 'always' ? '✓ always allowed'
      // Issue #46: the timeout denies the ask, so the SSE reply flips this to
      // 'denied' — the flag is what distinguishes "nobody answered" from a
      // deliberate Deny click, and it survives that flip.
      : message.permissionState === 'denied' ? (message.permissionTimedOut ? '✗ denied (timeout)' : '✗ denied') : '';
    return (
      <div className="flex items-start gap-2 mt-2">
        <span className="text-[9px] text-olympus-text-dim shrink-0 tabular-nums w-16 pt-0.5 leading-none">{time}</span>
        <div className="flex-1 min-w-0 rounded-md border border-olympus-amber-soft/40 bg-olympus-amber-soft/5 p-2">
          <div className="text-[10px] font-mono font-semibold text-olympus-amber-soft mb-1">
            {message.permissionAction} permission required
          </div>
          <div className="text-[9px] font-mono text-olympus-text-dim mb-1.5">{message.text}</div>
          {(message.permissionPatterns || []).map((p, i) => (
            <div key={i} className="text-[9px] font-mono text-olympus-text-dim truncate">• {p}</div>
          ))}
          {pending && onPermissionReply && (
            <div className="flex items-center gap-1.5 mt-2">
              <button
                onClick={() => onPermissionReply(message.permissionId!, 'once')}
                className="text-[10px] font-mono px-2 py-0.5 rounded bg-olympus-gold/15 text-olympus-gold border border-olympus-gold/30 hover:bg-olympus-gold/25 transition-colors"
              >
                Allow once
              </button>
              <button
                onClick={() => onPermissionReply(message.permissionId!, 'always')}
                className="text-[10px] font-mono px-2 py-0.5 rounded bg-olympus-gold/15 text-olympus-gold border border-olympus-gold/30 hover:bg-olympus-gold/25 transition-colors"
              >
                Always allow
              </button>
              <button
                onClick={() => onPermissionReply(message.permissionId!, 'reject')}
                className="text-[10px] font-mono px-2 py-0.5 rounded bg-olympus-red/10 text-olympus-red border border-olympus-red/30 hover:bg-olympus-red/20 transition-colors"
              >
                Deny
              </button>
              {/* Issue #41: "always" is no longer a promise about this run. */}
              <span className="text-[9px] font-mono text-olympus-text-dim ml-1">
                run is blocked until one is chosen — always writes {message.permissionAction || 'this tool'} to permissions.json
              </span>
            </div>
          )}
          {!pending && (
            // Issue #46: a denial (a Deny click, or the timeout) is not a
            // green outcome — it read as "allowed" until now.
            <div className={`text-[10px] font-mono mt-1.5 ${message.permissionState === 'denied' ? 'text-olympus-red' : 'text-olympus-green'}`}>{decided}</div>
          )}
        </div>
      </div>
    );
  }

  // ----------------------------------------------------------------
  // TODO — markdown rendered (todos often contain `**bold**` task
  // descriptions or short lists from Apollo's plan writer).
  // ----------------------------------------------------------------
  if (message.type === 'todo') {
    const Icon = message.god ? GOD_ICONS[message.god] : null;
    return (
      <div className="flex items-start gap-2">
        <span className="text-[9px] text-olympus-text-dim shrink-0 tabular-nums w-16 pt-0.5 leading-none">{time}</span>
        <div className="flex items-start gap-1.5 flex-1 min-w-0">
          <CheckCircle2 size={11} style={{ color: GOD_COLOR }} className="shrink-0 mt-0.5" />
          {Icon && <Icon size={11} style={{ color: GOD_COLOR }} className="shrink-0 mt-0.5" />}
          {markdownHtml ? (
            <div
              className="olympus-markdown text-[11px] flex-1 min-w-0"
              dangerouslySetInnerHTML={{ __html: markdownHtml }}
            />
          ) : (
            <span className="text-olympus-text wrap-break-word whitespace-pre-wrap flex-1 min-w-0">{message.text}</span>
          )}
        </div>
      </div>
    );
  }

  // ----------------------------------------------------------------
  // Default — response (Apollo's main output). Always rendered as
  // markdown so plans, code blocks, bullet lists, etc. display
  // formatted. The left border tinted with the god's color is kept
  // so multi-god conversations still visually separate responses.
  // ----------------------------------------------------------------
  const Icon = message.god ? GOD_ICONS[message.god] : null;
  return (
    <div className="flex items-start gap-2">
      <span className="text-[9px] text-olympus-text-dim shrink-0 tabular-nums w-16 pt-0.5 leading-none">{time}</span>
      <div className="flex items-start gap-1.5 flex-1 min-w-0">
        {Icon && <Icon size={11} style={{ color: GOD_COLOR }} className="shrink-0 mt-0.5" />}
        <div
          className="olympus-markdown text-[11px] flex-1 min-w-0"
          style={message.god ? { borderLeft: `2px solid ${GOD_COLOR}40`, paddingLeft: '6px' } : undefined}
          dangerouslySetInnerHTML={{ __html: markdownHtml ?? message.text }}
        />
      </div>
    </div>
  );
});

/* ------------------------------------------------------------------ */
/* QuestionMessage — interview prompt with dynamic choices.            */
/*                                                                      */
/* Task 3 — a small inline textarea lives below the choices so the     */
/* user can type optional additional context (limited to MAX_CONTEXT    */
/* characters with a live counter, like z.ai). When the user clicks a  */
/* choice, both the choice AND the typed context are sent to Apollo    */
/* (the choice becomes the answer; the context is folded in as a       */
/* `context` field on the answer payload).                             */
/* ------------------------------------------------------------------ */
/* ThinkingMessage — the live "thinking… (Ns)" counter (Phase 4.0). The
 * counter derives from message.ts, so it survives React re-renders and
 * keeps ticking while the model streams, a tool runs, or the provider
 * stalls. Dim gray + pulse — reuses the god-row token palette.        */
function ThinkingMessage({
  message,
  time,
}: {
  message: ChatMessage;
  time: string;
}) {
  const [secs, setSecs] = useState(() =>
    Math.max(0, Math.round((Date.now() - new Date(message.ts).getTime()) / 1000)),
  );
  const [expanded, setExpanded] = useState(false);
  const reasoningRef = useRef<HTMLDivElement>(null);
  const hasReasoning = (message.reasoning || '').length > 0;
  // AUTO-EXPAND (2026-10-24): the user asked for the chat to behave like
  // this conversation — reasoning visible while it streams, not hidden behind
  // a click. We auto-expand on the FIRST reasoning delta and keep it open
  // through the turn. A manual collapse (the onClick below) is remembered so
  // the next delta does not fight the user.
  const userCollapsedRef = useRef(false);
  const autoExpandedRef = useRef(false);
  useEffect(() => {
    if (hasReasoning && !autoExpandedRef.current && !userCollapsedRef.current) {
      setExpanded(true);
      autoExpandedRef.current = true;
    }
  }, [hasReasoning]);
  useEffect(() => {
    const t = setInterval(() => {
      // #195: no per-second state churn while the document is hidden.
      if (document.visibilityState === 'hidden') return;
      setSecs(Math.max(0, Math.round((Date.now() - new Date(message.ts).getTime()) / 1000)));
    }, 1000);
    return () => clearInterval(t);
  }, [message.ts]);
  // Auto-scroll the reasoning box while streaming (only when expanded).
  // v0.0.86 — never yank the viewport if the user scrolled up to read: stick
  // to the bottom only when they are already near it.
  useEffect(() => {
    const el = reasoningRef.current;
    if (!expanded || !el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
    if (nearBottom) el.scrollTop = el.scrollHeight;
  }, [expanded, message.reasoning]);

  return (
    <div className="flex items-start gap-2 mt-2">
      <span className="text-[9px] text-olympus-text-dim shrink-0 tabular-nums w-16 pt-0.5 leading-none">{time}</span>
      <div className="flex-1 min-w-0 olympus-think-shade">
        <div
          className="flex items-center gap-1.5 min-w-0 cursor-pointer select-none"
          onClick={() => {
            setExpanded((x) => {
              const next = !x;
              if (!next) userCollapsedRef.current = true;
              else userCollapsedRef.current = false;
              return next;
            });
          }}
          data-tip={expanded ? 'Collapse reasoning' : 'Expand reasoning'}
        >
          <span className="text-[10px] font-mono text-olympus-text-dim animate-pulse">thinking…</span>
          <span className="text-[9px] font-mono text-olympus-text-dim tabular-nums">({secs}s)</span>
          <span className="text-[9px] font-mono text-olympus-text-dim ml-auto shrink-0">
            {hasReasoning ? (expanded ? '▾' : '▸') : ''}
          </span>
        </div>
        {expanded && (
          <div
            ref={reasoningRef}
            className="mt-1 ml-3 max-h-[26rem] overflow-y-auto custom-scroll border-l border-[#5A5A5A]/30 pl-2"
          >
            {hasReasoning ? (
              <div className="text-[13px] italic text-olympus-text-dim whitespace-pre-wrap break-words leading-snug">
                {message.reasoning}
              </div>
            ) : (
              <div className="text-[13px] italic text-olympus-text-dim">
                No reasoning stream received — this model may not emit thinking tokens (see LLM Strategy to switch).
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function QuestionMessage({
  message,
  onChoice,
  time,
}: {
  message: ChatMessage;
  onChoice: (choice: string, context?: string) => void;
  time: string;
}) {
  const Icon = message.god ? GOD_ICONS[message.god] : null;
  // Local state for the inline context box. Lives inside this component
  // so each question tracks its own context independently.
  const [ctx, setCtx] = useState('');
  const MAX_CONTEXT = 500;

  return (
    <div className="flex items-start gap-2 mt-2">
      <span className="text-[9px] text-olympus-text-dim shrink-0 tabular-nums w-16 pt-0.5 leading-none">{time}</span>
      <div className="flex items-start gap-1.5 flex-1 min-w-0">
        {Icon && <Icon size={11} style={{ color: GOD_COLOR }} className="shrink-0 mt-0.5 animate-pulse" />}
        <div className="flex-1 min-w-0">
          <div className="text-olympus-gold font-semibold mb-1">
            {GOD_NAMES[message.god!] || 'Apollo'} asks:
          </div>
          <div className="text-olympus-text mb-2">{message.text}</div>
          {message.choices && message.choices.length > 0 && (
            <div className="space-y-1">
              {message.choices.map((choice, i) => (
                <button
                  key={i}
                  onClick={() => onChoice(choice, ctx)}
                  disabled={!message.awaitingAnswer}
                  className={cn(
                    'block w-full text-left px-2 py-1 rounded-md text-[10px] font-mono transition-all',
                    message.awaitingAnswer
                      ? 'bg-olympus-card hover:bg-olympus-gold/10 ring-1 ring-olympus-gold/15 hover:ring-olympus-gold/30 text-olympus-text hover:text-olympus-gold cursor-default'
                      : 'bg-olympus-card/50 ring-1 ring-olympus-gold/5 text-olympus-text-dim cursor-default opacity-60',
                  )}
                >
                  <span className="text-olympus-text-dim mr-1.5">{i + 1}.</span>
                  {choice}
                </button>
              ))}
            </div>
          )}

          {/* Task 3 — inline context box. Only rendered while the
              question is awaiting an answer (after the user picks a
              choice, awaitingAnswer flips false and the box disappears).
              Limited to MAX_CONTEXT chars with a live counter. The
              counter turns amber in the last 50 chars as a soft warning. */}
          {message.awaitingAnswer && (
            <div className="mt-2">
              <div className="flex items-center justify-between text-[9px] font-mono text-olympus-text-dim mb-1">
                <span>optional context (sent with your answer)</span>
                <span
                  className={cn(
                    ctx.length > MAX_CONTEXT - 50 ? 'text-olympus-amber' : 'text-olympus-text-dim',
                  )}
                >
                  {ctx.length}/{MAX_CONTEXT}
                </span>
              </div>
              <textarea
                value={ctx}
                onChange={e => setCtx(e.target.value.slice(0, MAX_CONTEXT))}
                placeholder="e.g. 'use Tailwind', 'mobile-first', 'avoid external deps'…"
                rows={2}
                className="w-full bg-olympus-bg border border-olympus-gold/15 rounded-md px-2 py-1.5 text-[10px] font-mono text-olympus-text placeholder:text-olympus-text-dim outline-none focus:border-olympus-gold/40 resize-none custom-scroll"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
