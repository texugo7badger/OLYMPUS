/**
 * ContextIndicator — a compact context-window usage indicator for the
 * Olympus Interactive Terminal header.
 *
 * Polls `/api/olympus/context-usage` every 5s and shows:
 *
 *   ┌──────────────────────────────────────────────────────────┐
 *   │ ctx 42% ▓▓▓▓░░░░  [new session]                          │
 *   └──────────────────────────────────────────────────────────┘
 *
 * The percentage + bar are colored by `quality`:
 *   - good     → olympus green  (#7BAE8E)
 *   - warning  → olympus gold   (#D4A574)
 *   - critical → olympus red    (#C4756A)
 *
 * When `quality` is 'warning' or 'critical', a "new session" button
 * appears. Clicking it POSTs `{ action: 'new-session', text: <summary> }`
 * to `/api/olympus/action` and streams the response back through the
 * parent via the `onEvent` callback — so the user sees Apollo pick up
 * the thread in the existing chat, with a fresh context window.
 *
 * The summary is provided by the parent (which owns the message list)
 * via the `getSummary` prop — this keeps the ContextIndicator decoupled
 * from the chat's message type.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { Loader2, Zap } from 'lucide-react';
import { cn } from '@/lib/utils';
import OlympusTooltip from './olympus-tooltip';
import { useDocVisible } from '@/lib/use-doc-visible';
import { useContextControls } from '@/lib/context-controls';

export interface ContextUsage {
  used: number;
  limit: number;
  percentage: number;
  quality: 'good' | 'warning' | 'critical';
  sessionId?: string;
  model?: string;
  /** v0.0.30 — true when the session source is unreadable; render "—". */
  unknown?: boolean;
  /** v0.0.81 — measured output tok/s for the latest assistant turn. */
  speed?: { outTokPerSec: number; ttftMs: number | null; wallMs: number; model: string } | null;
}

export interface ContextIndicatorProps {
  /** v0.1.40.1 — the tab's project; selects its per-project session map. */
  project?: string | null;
  /**
   * Returns a summary of the current conversation (last 5-10 messages)
   * to pass to Apollo when starting a new session. The parent owns the
   * message list — we don't reach into it directly to avoid coupling.
   *
   * If not provided, the "new session" button sends an empty summary
   * (Apollo just starts fresh).
   */
  getSummary?: () => string;
  /**
   * Returns the current conversationId (the parent rotates it when a new
   * session starts). The server maps it to a warm opencode session, so the
   * new session gets a FRESH opencode session (clean context) while the
   * rest of the conversation keeps reusing its warm one.
   */
  getConversationId?: () => string;
  /**
   * Called once before the new-session POST is made. The parent can use
   * this to set `submitting=true`, push a "Starting new session..." system
   * message, etc.
   */
  onStart?: () => void;
  /**
   * Called for each SSE event from the new-session stream. The parent's
   * `handleServerEvent` is the canonical handler — pass it through here
   * so the new session's response renders in the existing chat.
   */
  onEvent?: (ev: any) => void;
  /**
   * Called when the new-session stream ends (success or failure). The
   * `code` matches the SSE `action_done` event's `code` field (0 = OK,
   * -1 = error/abort).
   */
  onDone?: (code: number) => void;
}

const POLL_MS = 5000;
// After starting a new session, poll again after this delay. The new
// session file takes a moment to be created on disk — polling immediately
// would show the OLD (full) context window.
const REFETCH_AFTER_NEW_SESSION_MS = 2500;

const QUALITY_COLOR: Record<ContextUsage['quality'], string> = {
  good: '#7BAE8E',     // olympus-green
  warning: '#D4A574',  // olympus-gold
  critical: '#C4756A', // olympus-red
};

// Progress-bar width (in monospace characters).
const BAR_WIDTH = 8;

export default function ContextIndicator({
  project,
  getSummary,
  getConversationId,
  onStart,
  onEvent,
  onDone,
}: ContextIndicatorProps) {
  // #231 — the 5s poll pauses in a hidden tab.
  const docVisible = useDocVisible();
  const [controls] = useContextControls();
  const [usage, setUsage] = useState<ContextUsage | null>(null);
  // Issue #32: the reset control is NOT gated on context quality. It used to
  // be, via `showBtn` (default false), so a user stuck at 14% context with a
  // poisoned conversation had no way to flush it — the escape hatch appeared
  // only once the context was already bad enough to want it. Gating a
  // recovery action on a health metric hides it exactly when it is most
  // needed, so the control now renders at any level.
  const [starting, setStarting] = useState(false);
  const [fetchError, setFetchError] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  // v0.0.84 — ask ONCE per session when the window is nearly full. The box
  // (in the terminal) offers handoff+continue; cancelling is remembered.
  const autoOfferedRef = useRef<string>('');
  // Avoid refetching on every render — track the last fetch time.
  const lastFetchRef = useRef(0);
  // The parent passes `getConversationId` as an inline arrow (new identity
  // per render). Hold it in a ref so `poll` keeps a stable identity and the
  // 5s polling interval isn't torn down/recreated on every chat message.
  // (react-compiler: the latest-ref assignment lives in the effect below —
  // never assigned during render.)
  const getConversationIdRef = useRef(getConversationId);
  useEffect(() => { getConversationIdRef.current = getConversationId; });
  // Tracks the last conversationId this indicator polled for. When the
  // parent rotates it (terminal reset / new session), we clear the displayed
  // usage immediately instead of letting the old % linger until the next
  // poll returns the fresh (zero) reading.
  const lastConvIdRef = useRef<string | null>(null);

  const poll = useCallback(async () => {
    // Throttle: don't fetch more than once per 2s even if multiple
    // effects fire. The interval handles the steady-state 5s cadence;
    // this guard prevents a burst of calls if the user clicks "new
    // session" rapidly.
    const now = Date.now();
    if (now - lastFetchRef.current < 2000) return;
    lastFetchRef.current = now;

    try {
      const convId = getConversationIdRef.current?.() ?? '';
      const params = new URLSearchParams();
      if (convId) params.set('conversationId', convId);
      if (project) params.set('project', project);
      const qs = params.toString();
      const res = await fetch(`/api/olympus/context-usage${qs ? `?${qs}` : ''}`, { cache: 'no-store' });
      if (!res.ok) { setFetchError(true); return; }
      const d: ContextUsage = await res.json();
      setUsage(d);
      setFetchError(false);
    } catch {
      // Silent failure — the indicator just stays at the last known
      // value. We don't want a flaky network to spam the UI with errors.
      setFetchError(true);
    }
  }, []);

  useEffect(() => {
    if (!docVisible || !controls.indicator) return;
    poll();
    const iv = setInterval(poll, POLL_MS);
    return () => clearInterval(iv);
  }, [poll, docVisible, controls.indicator]);

  // When the parent rotates the conversationId (terminal reset / new
  // session), clear the displayed usage immediately so the bar resets to
  // 0% instead of lingering on the previous conversation's reading until
  // the next poll (≤5s). The server now returns zeros for unmapped ids,
  // so the follow-up poll confirms the cleared state with fresh data.
  // (react-compiler: no ref reads during render — the prop is called
  // directly; the ref above only serves `poll`'s stable identity.)
  const convIdNow = getConversationId?.() ?? '';
  useEffect(() => {
    if (lastConvIdRef.current !== null && lastConvIdRef.current !== convIdNow) {
      setUsage(null);
      setFetchError(false);
      lastFetchRef.current = 0; // bypass the 2s throttle
      poll();
    }
    lastConvIdRef.current = convIdNow;
  }, [convIdNow, poll]);

  // Abort any in-flight new-session request on unmount.
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const startNewSession = useCallback(async () => {
    if (starting) return;
    // The parent (InteractiveTerminal) owns the reset: it asks the user to
    // confirm, clears local state, and POSTs action:'reset-session', which
    // kills the warm `opencode serve` and spawns a fresh one.
    //
    // We deliberately no longer send a transcript summary here. That handoff
    // was the whole bug: reusing the live serve while injecting the previous
    // conversation as context made "new session" GROW the context window
    // (measured 53% → 82%). A reset that carries the old conversation with
    // it is not a reset.
    setStarting(true);
    try {
      onStart?.();
    } finally {
      setStarting(false);
    }
  }, [starting, onStart]);

  // v0.0.84 — a full window is not a surprise the user should discover from a
  // degraded answer. Offer the clean continuation once, by session id.
  useEffect(() => {
    if (!controls.autoHandoff) return;
    if (!usage || usage.unknown) return;
    if (usage.percentage < 95) return;
    const key = usage.sessionId || 'critical';
    if (autoOfferedRef.current === key) return;
    autoOfferedRef.current = key;
    onStart?.();
  }, [usage, onStart, controls.autoHandoff]);

  // ---- Render -----------------------------------------------------------
  // The user can hide the whole strip from Settings → Context & limits.
  // All hooks above still run unconditionally so toggling is safe.
  if (!controls.indicator) return null;
  // Color falls back to a dim gray when we have no data yet — the
  // indicator is present but unobtrusive, which is the desired behavior
  // before the first poll completes.
  const unknown = usage?.unknown === true;
  const color = usage && !unknown ? QUALITY_COLOR[usage.quality] : '#5A5A5A';
  const pct = usage?.percentage ?? 0;
  const filled = unknown ? 0 : Math.min(BAR_WIDTH, Math.round((pct / 100) * BAR_WIDTH));
  const bar = '█'.repeat(filled) + '░'.repeat(BAR_WIDTH - filled);

  const tooltipContent = unknown || !usage
    ? fetchError
      ? 'Context window: unverified — the session source is unreadable (showing "—", never a fake 0%)'
      : 'Context window: no active session (showing "—", never a fake 0%)'
    : `Context window: ${usage.used.toLocaleString()} / ${usage.limit.toLocaleString()} tokens (${pct}%)` +
      (usage.model ? `\nModel: ${usage.model}` : '') +
      (usage.speed ? `\nSpeed: ${usage.speed.outTokPerSec.toFixed(1)} tok/s output${usage.speed.ttftMs != null ? ` · TTFT ${Math.round(usage.speed.ttftMs)}ms` : ''}` : '') +
      (usage.sessionId ? `\nSession: ${usage.sessionId.slice(0, 8)}` : '');

  return (
    <div className="flex items-center gap-1 text-[9px] font-mono">
      <OlympusTooltip content={tooltipContent} side="bottom">
        <div
          className={cn(
            'flex items-center gap-1 px-1.5 py-0.5 rounded',
            'bg-olympus-bg/60 ring-1 ring-white/5',
            'transition-colors',
            // Subtle ring tint by quality so the indicator reads even at
            // a glance — but very faint so it doesn't shout.
            usage?.quality === 'warning' && 'ring-olympus-gold/20',
            usage?.quality === 'critical' && 'ring-olympus-red/30',
          )}
        >
          <span className="text-olympus-text-dim/70">ctx</span>
          <span
            className="tabular-nums font-semibold"
            style={{ color }}
            aria-label={unknown ? 'Context window unverified' : `Context window ${pct}% used`}
          >
            {unknown ? '—' : `${pct}%`}
          </span>
          {/* Monospace block bar — colored by quality, faint when empty. */}
          <span
            className="tabular text-[8px] leading-none select-none"
            style={{
              color,
              letterSpacing: '-0.5px',
              opacity: filled > 0 ? 0.9 : 0.35,
            }}
            aria-hidden="true"
          >
            {bar}
          </span>
        </div>
      </OlympusTooltip>

      {usage?.speed?.outTokPerSec ? (
        <OlympusTooltip
          content={`Measured generation: ${usage.speed.outTokPerSec.toFixed(1)} tok/s output${usage.speed.ttftMs != null ? ` · TTFT ${Math.round(usage.speed.ttftMs)}ms` : ''}${usage.speed.model ? ` · ${usage.speed.model}` : ''}`}
          side="bottom"
        >
          <span className="px-1.5 py-0.5 rounded bg-olympus-bg/60 ring-1 ring-white/5 tabular-nums text-olympus-green">
            {usage.speed.outTokPerSec.toFixed(1)} tok/s
          </span>
        </OlympusTooltip>
      ) : null}

      <OlympusTooltip
        content="Save a compact handoff and continue the same work in a clean context window (the warm server restarts; the transcript stays on disk)."
        side="bottom"
      >
        <button
          onClick={startNewSession}
          disabled={starting}
          className={cn(
            'flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-mono',
            'transition-colors',
            'bg-olympus-bg/60 text-olympus-text-dim ring-1 ring-white/5 hover:text-olympus-gold hover:ring-olympus-gold/25',
            starting && 'opacity-70 cursor-wait',
          )}
          aria-label="Handoff and continue — saves a compact brief and restarts the warm server"
        >
          {starting ? (
            <Loader2 size={9} className="animate-spin" />
          ) : (
            <Zap size={9} />
          )}
          {starting ? 'starting' : 'handoff'}
        </button>
      </OlympusTooltip>
    </div>
  );
}
