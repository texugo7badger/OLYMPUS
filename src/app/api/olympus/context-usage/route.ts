/**
 * GET /api/olympus/context-usage
 *
 * Returns the current OpenCode session's context-window usage so the
 * Interactive Terminal can show a "ctx N%" indicator and offer to start
 * a new session before LLM quality degrades.
 *
 * OpenCode stores session state on disk as JSON files. The exact location
 * depends on the platform + how OLYMPUS was launched:
 *
 *   - ~/.olympus/sessions/                       (OLYMPUS override)
 *   - $XDG_CONFIG_HOME/opencode/sessions/        (Linux XDG)
 *   - ~/.config/opencode/sessions/               (Linux default)
 *   - ~/.local/share/opencode/sessions/          (some Linux distros)
 *   - ~/Library/Application Support/opencode/sessions/  (macOS)
 *
 * Inside the sessions directory the layout is date-hierarchical:
 *   sessions/YYYY/MM/DD/HH-MM-SS-<rand>.json
 * but flat layouts (sessions/<id>.json) are also supported — we just pick
 * the most-recently-modified .json file in the tree (depth-limited to 5).
 *
 * Session JSON shape varies across OpenCode versions. We defensively try
 * every known location for token usage + context-window limit:
 *
 *   - session.metadata.tokens.{input,output,total,cache.read}
 *   - session.tokens.{input,output,total,cache.read}
 *   - session.usage.{input_tokens,output_tokens,total_tokens}
 *   - session.metadata.contextWindow | context_window | model_info.context_window
 *   - session.contextWindow | contextLimit
 *   - per-message session.messages[].metadata.usage.{input_tokens,output_tokens,...}
 *
 * If anything is missing or no session file exists, we return zeros with
 * quality 'good' (per the task spec) so the indicator stays subtle until
 * real data is available.
 *
 * Quality thresholds (per task spec):
 *   < 70%  → good
 *   70-85% → warning
 *   > 85%  → critical
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireReadAuth } from '@/lib/auth';
import { lookupConversation } from '@/lib/session-map';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { resolveModelWindow } from '@/lib/model-context';
import { turnSpeedFrom } from '@/lib/token-speed';
import { LLM_STRATEGIES, DEFAULT_LLM_STRATEGY } from '@/lib/model-strategies';
import { readStrategyState } from '@/lib/strategy-state';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Default context-window limit. Most GO-plan models (Claude Sonnet/Opus,
// GPT-4o, GLM-5.2) ship with 128k–200k context. 200k is a conservative
// default — the session file's metadata.contextWindow overrides this when
// available, and the model catalog (~/.cache/opencode/models.json) is
// consulted before we settle on it (see resolveModelsJsonContext). If we
// overestimate the limit, the indicator just reads low; if we underestimate
// it, the indicator reads high. The former is the safer failure mode (we
// don't bother the user with a false alarm).

/**
 * Candidate locations for OpenCode's model catalog — the authoritative
 * source for each model's declared context window. The `~/.opencode` path is
 * checked first (explicit override), then the XDG cache dir, which is where
 * OpenCode actually writes the provider catalog it fetches at startup.
 */
const MODELS_JSON_CANDIDATES = [
  path.join(os.homedir(), '.opencode', 'models.json'),
  process.env.XDG_CACHE_HOME
    ? path.join(process.env.XDG_CACHE_HOME, 'opencode', 'models.json')
    : null,
  path.join(os.homedir(), '.cache', 'opencode', 'models.json'),
  path.join(os.homedir(), 'Library', 'Caches', 'opencode', 'models.json'),
].filter((p): p is string => Boolean(p));

/**
 * Parsed-catalog cache. The catalog is ~5 MB and the indicator polls this
 * route every 5s, so we hold the parsed object and only re-read when the
 * file's mtime or size changes.
 */
let modelsJsonCache: { file: string; mtimeMs: number; size: number; data: any } | null = null;

function loadModelsJson(): any | null {
  for (const file of MODELS_JSON_CANDIDATES) {
    try {
      const st = fs.statSync(file);
      const c = modelsJsonCache;
      if (c && c.file === file && c.mtimeMs === st.mtimeMs && c.size === st.size) {
        return c.data;
      }
      const data = JSON.parse(fs.readFileSync(file, 'utf-8'));
      modelsJsonCache = { file, mtimeMs: st.mtimeMs, size: st.size, data };
      return data;
    } catch {}
  }
  return null;
}

/**
 * Resolve a model's declared context window from the OpenCode catalog.
 *
 * The catalog is keyed by provider id at the top level, with each model
 * under `<provider>.models[<modelId>]` and its window at `limit.context`
 * (e.g. opencode-go/glm-5.3 → 1,000,000). When the session records a
 * providerID we prefer that provider, since many providers define the same
 * model id; otherwise we scan every provider.
 *
 * Returns null when the model isn't in the catalog or the file is missing —
 * the caller then keeps the documented window (never a fabricated 200k).
 */
function resolveModelsJsonContext(modelId?: string, providerId?: string): number | null {
  if (!modelId) return null;
  const data = loadModelsJson();
  if (!data || typeof data !== 'object') return null;

  const all = Object.keys(data);
  const providers = providerId && data[providerId]
    ? [providerId, ...all.filter((p) => p !== providerId)]
    : all;

  const readCtx = (entry: any): number | null => {
    const ctx = Number(entry?.limit?.context ?? entry?.contextWindow ?? entry?.context_window);
    return Number.isFinite(ctx) && ctx > 0 ? ctx : null;
  };

  // Exact id match first.
  for (const p of providers) {
    const entry = data[p]?.models?.[modelId];
    if (!entry) continue;
    const ctx = readCtx(entry);
    if (ctx != null) return ctx;
  }
  // Then a conservative substring match, mirroring resolveFreeModelContext:
  // session model ids can carry provider/size suffixes (e.g.
  // "nvidia/nemotron-3-ultra-550b-a55b:free"). Require a reasonably specific
  // key so we never latch onto an unrelated model.
  for (const p of providers) {
    const models = data[p]?.models;
    if (!models || typeof models !== 'object') continue;
    for (const key of Object.keys(models)) {
      if (key.length < 4) continue;
      if (modelId.includes(key)) {
        const ctx = readCtx(models[key]);
        if (ctx != null) return ctx;
      }
    }
  }
  return null;
}

/**
 * Resolve the context-window limit for a model from the live provider
 * lists (~/.olympus/free-models.json). The free strategies run models like
 * Nemotron Ultra (1M context), but OpenCode's session metadata carries no
 * contextWindow field — without this lookup the indicator would read 100%
 * at 200k tokens on a 1M-window model.
 *
 * Matches by `rawId` (or a substring of it, since the session model JSON
 * may carry provider prefixes like `nvidia/` or `openrouter/`).
 * Returns null when the model isn't found or the file is unavailable.
 */
function resolveFreeModelContext(modelId?: string): number | null {
  if (!modelId) return null;
  try {
    const file = path.join(os.homedir(), '.olympus', 'free-models.json');
    if (!fs.existsSync(file)) return null;
    const data = JSON.parse(fs.readFileSync(file, 'utf-8'));
    for (const src of ['openrouter', 'nvidia']) {
      const list = data?.[src]?.top;
      if (!Array.isArray(list)) continue;
      for (const m of list) {
        const rawId = m?.rawId;
        if (typeof rawId !== 'string') continue;
        if (rawId === modelId || modelId.includes(rawId) || rawId.includes(modelId)) {
          const ctx = Number(m?.context);
          if (Number.isFinite(ctx) && ctx > 0) return ctx;
        }
      }
    }
  } catch {}
  return null;
}

// OpenCode ≥1.18 stores sessions in a SQLite DB (opencode.db) instead of
// JSON session files on disk. The warm opencode server (`opencode serve`)
// writes to the same DB, keyed by the session id that OLYMPUS maps from
// conversationId (~/.olympus/opencode-sessions.json). We read the DB
// read-only so the indicator never interferes with the server's writes.
const OPENCODE_DB_CANDIDATES = [
  process.env.OPENCODE_DATA_DIR
    ? path.join(process.env.OPENCODE_DATA_DIR, 'opencode.db')
    : null,
  path.join(os.homedir(), '.local', 'share', 'opencode', 'opencode.db'),
  path.join(os.homedir(), '.config', 'opencode', 'opencode.db'),
].filter((p): p is string => Boolean(p));

function findOpencodeDb(): string | null {
  for (const p of OPENCODE_DB_CANDIDATES) {
    try { if (fs.existsSync(p)) return p; } catch {}
  }
  return null;
}

/**
 * Read token usage for an opencode session from the SQLite DB.
 * Returns null when the DB is unavailable or the session has no rows.
 * The session table carries real provider-reported usage:
 *   tokens_input / tokens_output / tokens_reasoning / tokens_cache_read
 *   cost, model (JSON), metadata (JSON, may hold context_window).
 */
function readUsageFromDb(sessionId?: string): {
  used: number;
  limit: number;
  model?: string;
  sessionId?: string;
  speed?: { outTokPerSec: number; ttftMs: number | null; wallMs: number; model: string } | null;
} | null {
  const dbPath = findOpencodeDb();
  if (!dbPath) return null;

  let Database: any = null;
  try {
    // better-sqlite3 is a dependency (used by the Electron main process);
    // lazy require so this route still works if the native module is
    // missing (falls back to the legacy JSON-file path below).
    Database = require('better-sqlite3');
  } catch {
    return null;
  }

  try {
    const db = new Database(dbPath, { readonly: true });
    try {
      // v0.0.30 — THE TABLE NAME MOVED. OpenCode 2.2.5 stores sessions in
      // `session_v2` / `session_message`; the old code queried `session` /
      // `message`, which do not exist, so the query threw and the route fell
      // back to JSON files (also absent) → a permanent "ctx 0%". Detect the
      // schema once and use the right pair.
      const hasV2 = !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='session_v2'").get();
      const sessionTable = hasV2 ? 'session_v2' : 'session';
      const messageTable = hasV2 ? 'session_message' : 'message';
      let row: any = null;
      if (sessionId) {
        row = db.prepare(`SELECT * FROM ${sessionTable} WHERE id = ? LIMIT 1`).get(sessionId);
      }
      if (!row) {
        // Fall back to the most recently-updated session (matches the old
        // "newest session file" behavior).
        row = db.prepare(`SELECT * FROM ${sessionTable} ORDER BY time_updated DESC LIMIT 1`).get();
      }
      if (!row) return null;

      // #CTX-CUMULATIVE (2026-10-19 specimen): the session row's tokens_*
      // are CUMULATIVE across turns — every turn re-sends the full
      // context, so tokens_input grows by the whole context every turn
      // (16,121,033 on a healthy ~107k-context session → the indicator
      // pinned at 100% from the first turns). The honest "current context"
      // is the LAST message's tokens.total (v2 message shape: total =
      // input + output + reasoning + cache.read for that turn = the
      // context as it stood on the last turn; aborted turns write all
      // zeros and carry no total — skipped by the > 0 filter). Fallback to
      // the cumulative sum only when no message rows exist (pre-v2 DBs).
      let used: number | null = null;
      let speed: { outTokPerSec: number; ttftMs: number | null; wallMs: number; model: string } | null = null;
      let model: string | undefined;
      let providerId: string | undefined;
      try {
        const msgs = db
          .prepare(`SELECT data FROM ${messageTable} WHERE session_id = ? ORDER BY time_created DESC LIMIT 5`)
          .all(row.id) as Array<{ data: string }>;
        for (const m of msgs) {
          const d = JSON.parse(m.data);
          if (!speed) {
            const mid = typeof d?.model === 'string' ? d.model : typeof d?.model?.id === 'string' ? d.model.id : '';
            const sp = turnSpeedFrom(d?.tokens, d?.time, mid, Number(d?.time?.completed ?? row.time_created) || row.time_created, typeof d?.agent === 'string' ? d.agent : null);
            if (sp) speed = { outTokPerSec: Number(sp.outTokPerSec.toFixed(2)), ttftMs: sp.ttftMs, wallMs: sp.wallMs, model: sp.model };
          }
          // v0.0.54 — a session row can have model=NULL (older/rotated
          // sessions), which made the window unresolved and the indicator 0.
          // The message carries the exact model that produced the tokens.
          if (!model && d?.model) {
            if (typeof d.model === 'string') model = d.model;
            else if (typeof d.model?.id === 'string') {
              model = d.model.id;
              if (typeof d.model.providerID === 'string') providerId = d.model.providerID;
            }
          }
          const t = Number(d?.tokens?.total);
          if (Number.isFinite(t) && t > 0) { used = t; break; }
          // v2 assistant rows carry { input, output, reasoning, cache:{read,write} }
          // and no `total`. The context as it stood on the last turn is the
          // sum of those fields (cache.read is the cached prompt prefix).
          const tk = d?.tokens;
          if (tk && typeof tk === 'object') {
            const calc = Number(tk.input || 0) + Number(tk.output || 0)
              + Number(tk.reasoning || 0) + Number(tk.cache?.read || 0);
            if (Number.isFinite(calc) && calc > 0) { used = calc; break; }
          }
        }
      } catch {}
      if (used == null) {
        // Deliberately excludes tokens_cache_read: opencode reports cache
        // reads as a SUBSET of tokens_input (the cached prompt prefix), so
        // adding it double-counts. Live proof: one session reported
        // input=10,472,846 with cache_read=239,497,874, which inflated the
        // "used" figure to 250M and the indicator past 125,000%.
        used = Number(row.tokens_input || 0) + Number(row.tokens_output || 0)
          + Number(row.tokens_reasoning || 0);
      }

      // Model: the session.model column is a JSON blob like
      // {"id":"openai/gpt-oss-120b","providerID":"groq",...} — surface the id.
      try {
        if (typeof row.model === 'string') {
          const parsed = JSON.parse(row.model);
          model = typeof parsed?.id === 'string' ? parsed.id : row.model;
          if (typeof parsed?.providerID === 'string') providerId = parsed.providerID;
        } else if (row.model && typeof row.model === 'object') {
          model = row.model.id;
          if (typeof row.model.providerID === 'string') providerId = row.model.providerID;
        }
      } catch { model = undefined; }

      // Limit: ONE resolver (R32-01). A guessed 200k is worse than "—".
      let sessionLimit: number | null = null;
      try {
        const md = typeof row.metadata === 'string' ? JSON.parse(row.metadata) : row.metadata;
        if (md) {
          const ctx = md.contextWindow ?? md.context_window ?? md.modelInfo?.context_window ?? md.model_info?.context_window;
          if (Number.isFinite(Number(ctx)) && Number(ctx) > 0) sessionLimit = Number(ctx);
        }
      } catch {}
      let window = resolveModelWindow(model, {
        sessionLimit,
        freeListLimit: resolveFreeModelContext(model),
        catalogLimit: resolveModelsJsonContext(model, providerId),
      });
      // v0.0.54 — the last honest fallback: the active strategy's terminal
      // model. The session may predate the model column; the contract's
      // Apollo lane is still the window the user is actually paying for.
      if (window.context === 0) {
        try {
          let strategyId = DEFAULT_LLM_STRATEGY as string;
          try {
            const active = readStrategyState().strategy;
            if (typeof active === 'string' && active) strategyId = active;
          } catch { /* default */ }
          const cfg = LLM_STRATEGIES[strategyId as keyof typeof LLM_STRATEGIES] ?? LLM_STRATEGIES[DEFAULT_LLM_STRATEGY as keyof typeof LLM_STRATEGIES];
          const fallbackModel = cfg?.terminalModel?.split('/').pop() ?? cfg?.reasoningModel ?? 'deepseek-v4.1-flash';
          window = resolveModelWindow(fallbackModel, {
            sessionLimit,
            freeListLimit: resolveFreeModelContext(fallbackModel),
            catalogLimit: resolveModelsJsonContext(fallbackModel, providerId),
          });
          if (!model) model = fallbackModel;
        } catch { /* keep unknown */ }
      }

      return {
        used,
        limit: window.context,
        model,
        sessionId: row.id,
        speed,
        ...(window.context === 0 ? { unknown: true } : {}),
      };
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

/**
 * Map a client conversationId to its warm opencode session id.
 * The mapping is persisted by src/lib/opencode-session.ts in
 * ~/.olympus/opencode-sessions.json.
 */
function sessionIdForConversation(conversationId: string | undefined, project?: string | null): string | null {
  if (!conversationId) return null;
  // v0.1.40.1 fix — read the per-project map first; the legacy global file is
  // only a compatibility fallback. The v0.1.40 writer moved to
  // ~/.olympus/sessions/<slug>.json and this reader was still global, which
  // is why only the first project (subalchemy) showed a context percentage.
  try {
    return lookupConversation(project || null, conversationId)?.sessionId || null;
  } catch {
    return null;
  }
}

// Quality thresholds (per task spec). Strictly greater-than for warning
// and critical so the boundaries fall in the lower bucket (e.g. exactly
// 70% is still 'good', 70.1% is 'warning').
const WARN_PCT = 0.70; // > 70% = warning
const CRIT_PCT = 0.85; // > 85% = critical

export interface ContextUsageResponse {
  used: number;
  limit: number;
  percentage: number;
  quality: 'good' | 'warning' | 'critical';
  sessionId?: string;
  model?: string;
  /** ISO mtime of the session file we read (for client-side freshness checks). */
  sessionMtime?: string;
  /** v0.0.30 — true when there is no readable session; the UI shows "—". */
  unknown?: boolean;
  /** v0.0.81 — measured output tok/s for the latest assistant turn. */
  speed?: { outTokPerSec: number; ttftMs: number | null; wallMs: number; model: string } | null;
}

/**
 * Build the list of candidate session directories. Filtered to those that
 * exist on disk. The OLYMPUS override (~/.olympus/sessions) is checked
 * first because it's the canonical location when OLYMPUS is running.
 */
function getSessionDirs(): string[] {
  const home = os.homedir();
  const candidates: string[] = [
    path.join(home, '.olympus', 'sessions'),
  ];
  if (process.env.XDG_CONFIG_HOME) {
    candidates.push(path.join(process.env.XDG_CONFIG_HOME, 'opencode', 'sessions'));
  }
  candidates.push(
    path.join(home, '.config', 'opencode', 'sessions'),
    path.join(home, '.local', 'share', 'opencode', 'sessions'),
    path.join(home, 'Library', 'Application Support', 'opencode', 'sessions'),
  );
  // De-dupe + filter to existing dirs.
  const seen = new Set<string>();
  const out: string[] = [];
  for (const c of candidates) {
    if (seen.has(c)) continue;
    seen.add(c);
    try { if (fs.existsSync(c)) out.push(c); } catch {}
  }
  return out;
}

/**
 * Recursively find the most-recently-modified .json file under `dir`.
 *
 * Depth is limited to 5 to prevent runaway traversal on weirdly-deep trees
 * (OpenCode's date hierarchy is 4 levels: sessions/YYYY/MM/DD/file.json).
 *
 * Returns `{ file, mtime }` or null if no .json files exist.
 *
 * This is synchronous because:
 *   1. The session directory tree is small (a few hundred files at most).
 *   2. Synchronous fs APIs are simpler + avoid promise overhead in the
 *      hot path (the indicator polls every 5s).
 */
function findMostRecentSession(dir: string): { file: string; mtime: number } | null {
  let best: { file: string; mtime: number } | null = null;
  const stack: Array<{ dir: string; depth: number }> = [{ dir, depth: 0 }];
  while (stack.length > 0) {
    const { dir: cur, depth } = stack.pop()!;
    if (depth > 5) continue;
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(cur, { withFileTypes: true }); }
    catch { continue; }
    for (const e of entries) {
      const full = path.join(cur, e.name);
      if (e.isDirectory()) {
        stack.push({ dir: full, depth: depth + 1 });
        continue;
      }
      if (!e.isFile()) continue;
      // Only consider .json files. OpenCode writes session state as JSON.
      if (!e.name.endsWith('.json')) continue;
      try {
        const st = fs.statSync(full);
        if (!best || st.mtimeMs > best.mtime) {
          best = { file: full, mtime: st.mtimeMs };
        }
      } catch {}
    }
  }
  return best;
}

/**
 * Defensive number coercion. Returns 0 for anything that isn't a finite
 * non-negative number.
 */
function num(v: unknown): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

/**
 * Extract `{ used, limit, model, sessionId }` from a parsed session JSON.
 *
 * Tries every known field location across OpenCode versions. For `used`,
 * prefers an explicit "total" aggregate; otherwise sums input + output
 * (+ cache reads). Falls back to summing per-message usage if the
 * aggregate is 0.
 */
function extractUsage(session: any): {
  used: number;
  limit: number;
  model?: string;
  sessionId?: string;
} {
  const sessionId = typeof session?.id === 'string' ? session.id : undefined;
  const model =
    typeof session?.model === 'string' ? session.model :
    typeof session?.metadata?.model === 'string' ? session.metadata.model :
    typeof session?.metadata?.modelInfo?.name === 'string' ? session.metadata.modelInfo.name :
    undefined;

  // ---- Limit (context window) ----
  // Try every known field name + nesting.
  const limitRaw =
    session?.metadata?.contextWindow ??
    session?.metadata?.context_window ??
    session?.metadata?.modelInfo?.context_window ??
    session?.metadata?.model_info?.context_window ??
    session?.contextWindow ??
    session?.context_window ??
    session?.contextLimit ??
    session?.limit;
  // R32-01 — ONE resolver; unknown stays unknown (the UI renders "—").
  const window = resolveModelWindow(model, {
    sessionLimit: limitRaw,
    freeListLimit: resolveFreeModelContext(model),
    catalogLimit: resolveModelsJsonContext(model),
  });
  const limit = window.context;

  // ---- Used (token count) ----
  // 1. Explicit total aggregate
  const totalDirect = num(
    session?.metadata?.tokens?.total ??
    session?.tokens?.total ??
    session?.usage?.total_tokens
  );
  let used = totalDirect;

  // 2. Sum input + output. Deliberately excludes cache reads — they are a
  // subset of input, so adding them double-counts (see readUsageFromDb).
  if (used === 0) {
    const inputTokens = num(
      session?.metadata?.tokens?.input ??
      session?.tokens?.input ??
      session?.usage?.input_tokens
    );
    const outputTokens = num(
      session?.metadata?.tokens?.output ??
      session?.tokens?.output ??
      session?.usage?.output_tokens
    );
    used = inputTokens + outputTokens;
  }

  // 3. Fall back to summing per-message usage from messages[]
  if (used === 0 && Array.isArray(session?.messages)) {
    let msgTotal = 0;
    for (const m of session.messages) {
      const u = m?.metadata?.usage ?? m?.usage ?? {};
      msgTotal += num(u.input_tokens ?? u.input) +
                  num(u.output_tokens ?? u.output);
    }
    used = msgTotal;
  }

  // Sanity bounds — cap `used` at limit*2 so a runaway session doesn't
  // produce a 250% reading (which would break the progress bar UI). The
  // cap is generous because compaction can briefly push usage past 100%
  // before the old messages are evicted.
  if (!Number.isFinite(used) || used < 0) used = 0;
  if (limit > 0 && used > limit * 2) used = limit * 2;

  return { used, limit, model, sessionId, ...(limit === 0 ? { unknown: true } : {}) };
}

/**
 * Empty / "no session" response. Per the task spec: "If the session file
 * can't be found, return zeros with quality 'good'."
 */
function emptyResponse(): ContextUsageResponse {
  return {
    used: 0,
    // Never a fabricated 200k: an unknown window is 0 and renders "—".
    limit: 0,
    percentage: 0,
    quality: 'good',
    // The old shape told the UI "0%" — a lie when the session source is
    // unreadable. "unknown" renders "—" instead.
    unknown: true,
  };
}

export async function GET(req: NextRequest) {
  const authError = requireReadAuth(req);
  if (authError) return authError;

  // Prefer the SQLite DB (opencode ≥1.18 stores sessions there). When the
  // client passes its conversationId, we read that exact warm session;
  // otherwise we fall back to the most-recently-updated session.
  const conversationId = req.nextUrl.searchParams.get('conversationId') || undefined;
  // v0.1.40.1 — the tab's project selects its own session map. Without this
  // the endpoint can only see the legacy global file (subalchemy).
  const project = req.nextUrl.searchParams.get('project') || undefined;

  // A conversationId with NO mapping means a fresh chat (terminal reset or
  // new session — the mapping file is deleted on strategy apply and rotated
  // on reset). Returning the newest session's usage here would show the
  // PREVIOUS conversation's stale context on a reset bar. Zero it instead.
  const mappedSessionId = conversationId ? sessionIdForConversation(conversationId, project) : null;
  if (conversationId && !mappedSessionId) {
    return NextResponse.json(emptyResponse(), { headers: NO_CACHE_HEADERS });
  }

  const dbResult = readUsageFromDb(mappedSessionId || undefined);
  if (dbResult) {
    const pct = dbResult.limit > 0 ? dbResult.used / dbResult.limit : 0;
    // UAT-4-FIX (E4): cap the display percentage at 100 — the raw ratio
    // can exceed 1.0 when the warm session accumulates past the limit
    // (the user's "ctx 156%" specimen; the session genuinely IS over, the
    // bar just shouldn't render absurd numbers).
    const percentage = Math.min(100, Math.round(pct * 100));
    const quality: ContextUsageResponse['quality'] =
      pct > CRIT_PCT ? 'critical' :
      pct > WARN_PCT ? 'warning' :
      'good';
    const dbUnknown = dbResult.limit === 0;
    return NextResponse.json({
      used: dbUnknown ? dbResult.used : Math.min(dbResult.used, dbResult.limit * 2),
      limit: dbResult.limit,
      percentage,
      quality,
      sessionId: dbResult.sessionId,
      model: dbResult.model,
      speed: dbResult.speed ?? null,
      sessionMtime: new Date().toISOString(),
      ...(dbUnknown ? { unknown: true } : {}),
    } satisfies ContextUsageResponse, { headers: NO_CACHE_HEADERS });
  }

  // The conversation maps to a session id, but the session row is gone from
  // the DB (e.g. the server was restarted and the session evicted). Don't
  // fall through to the newest-session JSON path — that would attribute the
  // previous conversation's usage to this fresh chat.
  if (conversationId && mappedSessionId) {
    return NextResponse.json(emptyResponse(), { headers: NO_CACHE_HEADERS });
  }

  const dirs = getSessionDirs();
  if (dirs.length === 0) {
    return NextResponse.json(emptyResponse(), { headers: NO_CACHE_HEADERS });
  }

  // Find the most-recently-modified session file across all candidate dirs.
  let best: { file: string; mtime: number } | null = null;
  for (const dir of dirs) {
    const r = findMostRecentSession(dir);
    if (r && (!best || r.mtime > best.mtime)) {
      best = r;
    }
  }
  if (!best) {
    return NextResponse.json(emptyResponse(), { headers: NO_CACHE_HEADERS });
  }

  // Read + parse the session file.
  let parsed: any = null;
  try {
    parsed = JSON.parse(fs.readFileSync(best.file, 'utf-8'));
  } catch {
    // Corrupt or partial JSON (OpenCode writes session files incrementally
    // and may be mid-write). Return zeros so the indicator doesn't error.
    return NextResponse.json(emptyResponse(), { headers: NO_CACHE_HEADERS });
  }

  const { used, limit, model, sessionId } = extractUsage(parsed);
  const pct = limit > 0 ? used / limit : 0;
  const percentage = Math.min(100, Math.round(pct * 100));
  const quality: ContextUsageResponse['quality'] =
    pct > CRIT_PCT ? 'critical' :
    pct > WARN_PCT ? 'warning' :
    'good';

  const body: ContextUsageResponse = {
    used,
    limit,
    percentage,
    quality,
    ...(limit === 0 ? { unknown: true } : {}),
    sessionId,
    model,
    sessionMtime: new Date(best.mtime).toISOString(),
  };

  return NextResponse.json(body, { headers: NO_CACHE_HEADERS });
}
