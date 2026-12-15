/**
 * subscriptions.ts — v0.1.53: live, read-only multi-subscription limits.
 *
 * Sources:
 *  - OpenCode Go: GET https://opencode.ai/zen/go/v1/usage with the key from
 *    OpenCode auth.json (or OPENCODE_GO_API_KEY). Account-wide 5h/week/month.
 *  - ChatGPT/Codex: GET https://chatgpt.com/backend-api/wham/usage with an
 *    OpenCode `openai` OAuth entry, Codex CLI auth, or an explicit env token.
 *
 * Credentials are read in memory, used only as Authorization headers, and
 * never returned, logged, cached in response payloads or sent to the model.
 * Responses are defensive: an unavailable source stays null/unknown.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readGoConsoleAnchor, nextWeeklyReset } from './go-console';

export type SubscriptionStatus = 'live' | 'not-connected' | 'not-subscribed' | 'auth-expired' | 'rate-limited' | 'error' | 'unavailable';

export interface SubscriptionWindow {
  id: 'h5' | 'weekly' | 'monthly' | 'primary' | 'secondary';
  label: string;
  usedPct: number | null;
  remainingPct: number | null;
  resetAt: string | null;
  windowSeconds: number | null;
  status: string | null;
}

export interface SubscriptionLimit {
  id: 'opencode-go' | 'chatgpt';
  label: string;
  status: SubscriptionStatus;
  source: 'live-api' | 'not-configured' | 'error';
  authSource: string | null;
  plan: string | null;
  windows: SubscriptionWindow[];
  credits: { hasCredits: boolean | null; unlimited: boolean | null; balance: number | null } | null;
  resetCredits: number | null;
  capUsd: number | null;
  message: string | null;
  fetchedAt: string;
  stale: boolean;
}

export interface SubscriptionSnapshot {
  schema: 'olympus.subscriptions/1';
  fetchedAt: string;
  refreshAfterMs: number;
  combined: { connected: number; total: number; worstRemainingPct: number | null };
  providers: SubscriptionLimit[];
}

function homeDir() {
  return process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}
function opencodeAuthPath() {
  const base = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  return path.join(base, 'opencode', 'auth.json');
}
function readJson(file: string): any | null {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}
function cleanToken(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 4 ? value.trim() : null;
}

/** Resolve provider credentials without ever returning them to callers. */
export function resolveSubscriptionAuth() {
  let opencodeAuth: any = null;
  try { opencodeAuth = JSON.parse(process.env.OPENCODE_AUTH_CONTENT || fs.readFileSync(opencodeAuthPath(), 'utf8')); } catch { /* absent */ }

  let goKey: string | null = cleanToken(process.env.OPENCODE_GO_API_KEY);
  let goSource: string | null = goKey ? 'env' : null;
  if (!goKey && opencodeAuth?.['opencode-go']) {
    const entry = opencodeAuth['opencode-go'];
    goKey = cleanToken(entry?.key) || cleanToken(entry?.access) || null;
    if (goKey) goSource = 'opencode auth.json';
  }

  let chatgptToken: string | null = cleanToken(process.env.CHATGPT_ACCESS_TOKEN) || cleanToken(process.env.OPENAI_CODEX_ACCESS_TOKEN);
  let chatgptAccountId: string | null = cleanToken(process.env.CHATGPT_ACCOUNT_ID);
  let chatgptSource: string | null = chatgptToken ? 'env' : null;
  if (!chatgptToken && opencodeAuth?.openai) {
    const entry = opencodeAuth.openai;
    chatgptToken = cleanToken(entry?.access) || cleanToken(entry?.access_token) || cleanToken(entry?.tokens?.access_token) || null;
    chatgptAccountId = chatgptAccountId || cleanToken(entry?.accountId) || cleanToken(entry?.account_id) || cleanToken(entry?.tokens?.account_id) || null;
    if (chatgptToken) chatgptSource = 'opencode auth.json';
  }
  if (!chatgptToken) {
    const codex = readJson(path.join(os.homedir(), '.codex', 'auth.json'));
    chatgptToken = cleanToken(codex?.tokens?.access_token) || cleanToken(codex?.tokens?.accessToken) || null;
    chatgptAccountId = chatgptAccountId || cleanToken(codex?.tokens?.account_id) || null;
    if (chatgptToken) chatgptSource = 'codex auth.json';
  }
  if (!chatgptToken) {
    const multi = readJson(path.join(os.homedir(), '.config', 'opencode', 'codex-multi-account-accounts.json'));
    const first = Array.isArray(multi) ? multi[0] : Array.isArray(multi?.accounts) ? multi.accounts[0] : null;
    chatgptToken = cleanToken(first?.tokens?.access_token) || cleanToken(first?.access_token) || null;
    chatgptAccountId = chatgptAccountId || cleanToken(first?.tokens?.account_id) || null;
    if (chatgptToken) chatgptSource = 'opencode codex pool';
  }
  return {
    go: { key: goKey, source: goSource },
    chatgpt: { token: chatgptToken, accountId: chatgptAccountId, source: chatgptSource },
  };
}

function clampPct(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(100, Math.round(n * 100) / 100));
}
function isoFromReset(value: unknown, now: number): string | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const ms = value > 1e12 ? value : value * 1000;
    return new Date(ms).toISOString();
  }
  if (typeof value === 'string' && value.trim()) {
    const ms = Date.parse(value);
    if (Number.isFinite(ms)) return new Date(ms).toISOString();
  }
  return null;
}
function windowFrom(id: SubscriptionWindow['id'], label: string, raw: any, fallbackSeconds: number | null, now: number): SubscriptionWindow | null {
  if (!raw || typeof raw !== 'object') return null;
  const status = typeof raw.status === 'string' ? raw.status : null;
  const reported = clampPct(raw.percent ?? raw.used_percent ?? raw.usedPercent);
  const rateLimited = status === 'rate-limited';
  if (reported == null && !rateLimited) return null;
  const usedPct = rateLimited ? 100 : reported;
  const resetAt = isoFromReset(raw.resetsAt ?? raw.reset_at ?? raw.resets_at, now)
    ?? (typeof raw.reset_after_seconds === 'number' && Number.isFinite(raw.reset_after_seconds)
      ? new Date(now + raw.reset_after_seconds * 1000).toISOString() : null);
  const windowSeconds = typeof raw.limit_window_seconds === 'number' && Number.isFinite(raw.limit_window_seconds)
    ? raw.limit_window_seconds : fallbackSeconds;
  return {
    id, label, usedPct,
    remainingPct: usedPct == null ? null : Math.max(0, Math.round((100 - usedPct) * 100) / 100),
    resetAt, windowSeconds, status: status ?? (usedPct != null ? 'ok' : null),
  };
}

export function parseGoUsageResponse(data: any, now = Date.now(), capUsd: number | null = null): { plan: string | null; windows: SubscriptionWindow[]; status: SubscriptionStatus; message: string | null } {
  const usage = data?.usage ?? data;
  if (!usage || typeof usage !== 'object') return { plan: null, windows: [], status: 'unavailable', message: 'usage payload missing' };
  const plan = typeof data?.plan === 'string' ? data.plan : typeof usage?.plan === 'string' ? usage.plan : null;
  const rolling = windowFrom('h5', '5h', usage.rolling, 5 * 3600, now);
  const weekly = windowFrom('weekly', 'Semana', usage.weekly, 7 * 24 * 3600, now);
  const monthly = windowFrom('monthly', 'Mês', usage.monthly, 30 * 24 * 3600, now);
  const windows = [rolling, weekly, monthly].filter((w): w is SubscriptionWindow => Boolean(w));
  if (!windows.length) return { plan, windows: [], status: 'unavailable', message: 'no usage windows reported' };
  const rateLimited = usage.rolling?.status === 'rate-limited' || usage.weekly?.status === 'rate-limited' || usage.monthly?.status === 'rate-limited'
    || windows.some((w) => w.status === 'rate-limited');
  return { plan, windows, status: rateLimited ? 'rate-limited' : 'live', message: rateLimited ? 'provider reports rate-limited' : null };
}

export function parseChatGptUsageResponse(data: any, now = Date.now()): { plan: string | null; windows: SubscriptionWindow[]; credits: SubscriptionLimit['credits']; resetCredits: number | null; status: SubscriptionStatus; message: string | null } {
  if (!data || typeof data !== 'object') return { plan: null, windows: [], credits: null, resetCredits: null, status: 'unavailable', message: 'usage payload missing' };
  const plan = typeof data.plan_type === 'string' ? data.plan_type : typeof data.planType === 'string' ? data.planType : null;
  const windows: SubscriptionWindow[] = [];
  for (const key of ['primary_window', 'secondary_window'] as const) {
    const raw = data?.rate_limit?.[key];
    if (!raw) continue;
    const seconds = typeof raw.limit_window_seconds === 'number' ? raw.limit_window_seconds : null;
    const isWeekly = seconds != null && seconds >= 24 * 3600;
    const w = windowFrom(isWeekly ? 'secondary' : 'primary', isWeekly ? 'Semana' : seconds != null ? `${Math.round(seconds / 3600)}h` : (key === 'primary_window' ? '5h' : 'Semana'), raw, key === 'primary_window' ? 5 * 3600 : 7 * 24 * 3600, now);
    if (w) windows.push(w);
  }
  const creditsRaw = data.credits;
  const credits = creditsRaw && typeof creditsRaw === 'object'
    ? {
        hasCredits: typeof creditsRaw.has_credits === 'boolean' ? creditsRaw.has_credits : null,
        unlimited: typeof creditsRaw.unlimited === 'boolean' ? creditsRaw.unlimited : null,
        balance: Number.isFinite(Number(creditsRaw.balance)) ? Number(creditsRaw.balance) : null,
      } : null;
  const resetCredits = Number.isFinite(Number(data?.rate_limit_reset_credits?.available_count))
    ? Number(data.rate_limit_reset_credits.available_count) : null;
  if (!windows.length && !credits) return { plan, windows: [], credits, resetCredits, status: 'unavailable', message: 'no usage windows reported' };
  const rateLimited = windows.some((w) => w.remainingPct != null && w.remainingPct <= 0);
  return { plan, windows, credits, resetCredits, status: rateLimited ? 'rate-limited' : 'live', message: rateLimited ? 'limite de janela atingido' : null };
}

async function safeFetchJson(url: string, headers: Record<string, string>, fetchImpl: typeof fetch): Promise<{ ok: boolean; status: number; data: any }> {
  try {
    const res = await fetchImpl(url, { method: 'GET', redirect: 'error', signal: AbortSignal.timeout(8000), headers, cache: 'no-store' });
    const data = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data };
  } catch (e: any) {
    return { ok: false, status: 0, data: { error: e?.message || 'fetch failed' } };
  }
}

let cache: { at: number; snapshot: SubscriptionSnapshot } | null = null;
const CACHE_MS = 30_000;

export async function getSubscriptionSnapshot(opts: { now?: number; force?: boolean; fetchImpl?: typeof fetch } = {}): Promise<SubscriptionSnapshot> {
  const now = opts.now ?? Date.now();
  if (!opts.force && cache && now - cache.at < CACHE_MS) return cache.snapshot;
  const fetchImpl = opts.fetchImpl ?? fetch;
  const auth = resolveSubscriptionAuth();
  const fetchedAt = new Date(now).toISOString();
  const anchor = (() => { try { return readGoConsoleAnchor(); } catch { return null; } })();
  const base: Omit<SubscriptionLimit, 'windows'> = {
    id: 'opencode-go', label: 'OpenCode Go', status: 'not-connected', source: 'not-configured', authSource: null,
    plan: anchor?.plan ?? null, credits: null, resetCredits: null, capUsd: anchor?.capUsd ?? null,
    message: null, fetchedAt, stale: false,
  };
  let go: SubscriptionLimit;
  if (!auth.go.key) {
    go = { ...base, windows: [], status: 'not-connected', message: 'Conecte o OpenCode Go (/connect) para ler os limites ao vivo.' };
  } else {
    const res = await safeFetchJson('https://opencode.ai/zen/go/v1/usage', {
      Authorization: `Bearer ${auth.go.key}`, Accept: 'application/json', 'User-Agent': 'olympus-subscriptions/1.0',
    }, fetchImpl);
    if (res.ok) {
      const parsed = parseGoUsageResponse(res.data, now, base.capUsd);
      go = {
        ...base, status: parsed.status, source: 'live-api', authSource: auth.go.source,
        plan: parsed.plan ?? base.plan, windows: parsed.windows, message: parsed.message,
      };
    } else {
      const errType = String(res.data?.error?.type ?? res.data?.type ?? '');
      const status: SubscriptionStatus = res.status === 401 ? 'auth-expired'
        : res.status === 403 && /Entitlement/i.test(errType) ? 'not-subscribed'
        : res.status === 429 ? 'rate-limited' : 'error';
      go = {
        ...base, status, source: res.status ? 'live-api' : 'error', authSource: auth.go.source, windows: [],
        message: res.status === 401 ? 'chave rejeitada — reconecte o OpenCode Go'
          : res.status === 403 ? 'sem assinatura Go ativa nesta chave'
          : res.status ? `HTTP ${res.status}` : 'endpoint indisponível (rede)',
      };
    }
  }

  const chatBase: Omit<SubscriptionLimit, 'windows'> = {
    id: 'chatgpt', label: 'ChatGPT / Codex', status: 'not-connected', source: 'not-configured', authSource: null,
    plan: null, credits: null, resetCredits: null, capUsd: null, message: null, fetchedAt, stale: false,
  };
  let chatgpt: SubscriptionLimit;
  if (!auth.chatgpt.token) {
    chatgpt = { ...chatBase, windows: [], message: 'Conecte ChatGPT no OpenCode (/connect) ou Codex CLI para ler os limites ao vivo.' };
  } else {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${auth.chatgpt.token}`, Accept: 'application/json', 'Content-Type': 'application/json',
      'User-Agent': 'olympus-subscriptions/1.0',
    };
    if (auth.chatgpt.accountId) headers['chatgpt-account-id'] = auth.chatgpt.accountId;
    const res = await safeFetchJson('https://chatgpt.com/backend-api/wham/usage', headers, fetchImpl);
    if (res.ok) {
      const parsed = parseChatGptUsageResponse(res.data, now);
      chatgpt = {
        ...chatBase, status: parsed.status, source: 'live-api', authSource: auth.chatgpt.source,
        plan: parsed.plan, windows: parsed.windows, credits: parsed.credits, resetCredits: parsed.resetCredits, message: parsed.message,
      };
    } else {
      chatgpt = {
        ...chatBase, status: res.status === 401 || res.status === 403 ? 'auth-expired' : res.status === 429 ? 'rate-limited' : 'error',
        source: res.status ? 'live-api' : 'error', authSource: auth.chatgpt.source, windows: [],
        message: res.status === 401 || res.status === 403 ? 'sessão ChatGPT expirada — reconecte com /connect'
          : res.status ? `HTTP ${res.status}` : 'endpoint indisponível (rede)',
      };
    }
  }
  const providers = [go, chatgpt];
  const remaining = providers.flatMap((p) => p.windows.map((w) => w.remainingPct)).filter((n): n is number => n != null);
  const snapshot: SubscriptionSnapshot = {
    schema: 'olympus.subscriptions/1', fetchedAt, refreshAfterMs: CACHE_MS,
    combined: {
      connected: providers.filter((p) => p.status !== 'not-connected').length,
      total: providers.length,
      worstRemainingPct: remaining.length ? Math.min(...remaining) : null,
    },
    providers,
  };
  cache = { at: now, snapshot };
  return snapshot;
}

/** Clear the in-memory cache (tests). */
export function resetSubscriptionCache() { cache = null; }
export { nextWeeklyReset };
