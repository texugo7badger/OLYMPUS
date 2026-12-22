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
import { createRequire } from 'node:module';
import { readGoConsoleAnchor, nextWeeklyReset } from './go-console';
import { loadIntegrationEnv } from './integration-env';
import { assessChatGptBrowserUsage, readChatGptBrowserUsage } from './chatgpt-browser-usage';
import {
  buildCloudflareBudget,
  readCloudflareDailyUsage,
  formatCloudflareNeurons,
  CLOUDFLARE_DAILY_NEURON_LIMIT,
  CLOUDFLARE_OVERAGE_NOTE,
} from './cloudflare-usage';

export type SubscriptionStatus = 'live' | 'connected' | 'not-connected' | 'not-subscribed' | 'auth-expired' | 'rate-limited' | 'error' | 'unavailable';

export interface SubscriptionWindow {
  id: 'h5' | 'weekly' | 'monthly' | 'primary' | 'secondary' | 'daily';
  label: string;
  usedPct: number | null;
  remainingPct: number | null;
  resetAt: string | null;
  windowSeconds: number | null;
  status: string | null;
}

export interface SubscriptionLimit {
  id: 'opencode-go' | 'chatgpt' | 'cloudflare' | 'nvidia' | 'opencode-free' | 'opencode-go-free' | 'openrouter';
  label: string;
  /** Favorites are the top trio (ChatGPT, OpenCode Go/Go Plus, Cloudflare Workers AI); free lanes are the rest. */
  tier: 'favorite' | 'free';
  status: SubscriptionStatus;
  source: 'live-api' | 'configured' | 'not-configured' | 'error';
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
function opencodeAuthPaths(): string[] {
  const base = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  return [path.join(base, 'opencode', 'auth.json'), path.join(os.homedir(), '.config', 'opencode', 'auth.json')];
}
function readJson(file: string): any | null {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}
function cleanToken(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 4 ? value.trim() : null;
}

/** Read the OpenCode auth store. Tests can inject OPENCODE_AUTH_CONTENT. */
function readOpencodeAuth(): any {
  const rawEnv = process.env.OPENCODE_AUTH_CONTENT;
  if (rawEnv !== undefined) { try { return JSON.parse(rawEnv); } catch { return null; } }
  for (const file of opencodeAuthPaths()) {
    const parsed = readJson(file);
    if (parsed && typeof parsed === 'object') return parsed;
  }
  return null;
}

function stripJsonComments(text: string): string {
  let out = '';
  let i = 0;
  let inStr = false;
  let quote = '';
  while (i < text.length) {
    const ch = text[i];
    if (inStr) {
      out += ch;
      if (ch === '\\') { out += text[i + 1] ?? ''; i += 2; continue; }
      if (ch === quote) inStr = false;
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") { inStr = true; quote = ch; out += ch; i++; continue; }
    if (ch === '/' && text[i + 1] === '/') { while (i < text.length && text[i] !== '\n') i++; continue; }
    if (ch === '/' && text[i + 1] === '*') { i += 2; while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i++; i += 2; continue; }
    out += ch;
    i++;
  }
  return out;
}

/** Providers configured in OpenCode's own config (keys live inside OpenCode). */
function readOpencodeProviders(): Record<string, any> {
  const candidates = [
    path.join(os.homedir(), '.config', 'opencode', 'opencode.json'),
    path.join(os.homedir(), '.config', 'opencode', 'opencode.jsonc'),
  ];
  for (const file of candidates) {
    try {
      const raw = fs.readFileSync(file, 'utf8');
      const parsed = JSON.parse(file.endsWith('.jsonc') ? stripJsonComments(raw) : raw);
      if (parsed?.provider && typeof parsed.provider === 'object') return parsed.provider;
    } catch { /* try the next config */ }
  }
  return {};
}

/**
 * OpenCode v2 stores credentials in its SQLite DB (`credential` table:
 * integration_id, value, active). The legacy auth.json is kept as a fallback
 * for older installs. Read-only, short-lived connection; values are parsed in
 * memory and never returned to callers.
 */
function opencodeDbPaths(): string[] {
  const paths: string[] = [];
  if (process.env.OPENCODE_DATA_DIR) paths.push(path.join(process.env.OPENCODE_DATA_DIR, 'opencode.db'));
  paths.push(
    path.join(os.homedir(), '.local', 'share', 'opencode', 'opencode.db'),
    path.join(os.homedir(), '.olympus', 'hop-data', 'opencode', 'opencode.db'),
    path.join(os.homedir(), '.olympus', 'opencode', 'opencode.db'),
    path.join(os.homedir(), '.config', 'opencode', 'opencode.db'),
  );
  return paths;
}
function readOpencodeCredentials(): Record<string, any> {
  if (process.env.OPENCODE_CREDENTIALS_CONTENT) {
    try {
      const parsed = JSON.parse(process.env.OPENCODE_CREDENTIALS_CONTENT);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch { return {}; }
  }
  try {
    const require = createRequire(import.meta.url);
    const Database = require('better-sqlite3');
    for (const file of opencodeDbPaths()) {
      if (!fs.existsSync(file)) continue;
      let db: any = null;
      try {
        db = new Database(file, { readonly: true, fileMustExist: true, timeout: 400 });
        const rows = db.prepare('SELECT integration_id, value FROM credential WHERE active = 1').all();
        const out: Record<string, any> = {};
        for (const row of rows as Array<{ integration_id?: string; value?: string }>) {
          if (!row?.integration_id || typeof row.value !== 'string') continue;
          try {
            const parsed = JSON.parse(row.value);
            if (parsed && typeof parsed === 'object') out[String(row.integration_id)] = parsed;
          } catch { /* skip malformed row */ }
        }
        if (Object.keys(out).length > 0) return out;
      } catch { /* locked/corrupt DB -> try next candidate */ }
      finally { try { db?.close(); } catch { /* already closed */ } }
    }
  } catch { /* better-sqlite3 unavailable */ }
  return {};
}

function entryOauthToken(entry: any): string | null {
  if (!entry || typeof entry !== 'object') return null;
  return cleanToken(entry.access) || cleanToken(entry.access_token)
    || cleanToken(entry.tokens?.access_token) || cleanToken(entry.tokens?.accessToken) || null;
}
function entryKey(entry: any): string | null {
  if (!entry || typeof entry !== 'object') return null;
  return cleanToken(entry.key) || cleanToken(entry.apiKey) || cleanToken(entry.api_key)
    || cleanToken(entry.token) || null;
}
function providerOptionToken(providers: Record<string, any>, ids: string[]): { token: string | null; accountId: string | null; source: string | null } {
  for (const id of ids) {
    const entry = providers[id] ?? providers[id.toLowerCase()];
    if (!entry || typeof entry !== 'object') continue;
    const opts = entry.options && typeof entry.options === 'object' ? entry.options : entry;
    const token = cleanToken(opts.apiKey) || cleanToken(opts.api_key) || cleanToken(opts.key)
      || cleanToken(opts.token) || entryKey(entry) || entryOauthToken(entry);
    const accountId = cleanToken(opts.accountId) || cleanToken(opts.account_id)
      || cleanToken(entry.accountId) || cleanToken(entry.account_id) || null;
    if (token) return { token, accountId, source: `opencode config (${id})` };
  }
  return { token: null, accountId: null, source: null };
}

/** Wrangler OAuth login (Cloudflare CLI) is a valid Workers AI connection. */
function readWranglerAuth(): { token: string | null; accountId: string | null; source: string | null } {
  const candidates = [
    path.join(os.homedir(), '.config', '.wrangler', 'config', 'default.toml'),
    path.join(os.homedir(), '.wrangler', 'config', 'default.toml'),
  ];
  for (const file of candidates) {
    try {
      const text = fs.readFileSync(file, 'utf8');
      const token = text.match(/^\s*oauth_token\s*=\s*"([^"]+)"/m)?.[1] || null;
      const accountId = text.match(/^\s*account_id\s*=\s*"([^"]+)"/m)?.[1] || null;
      if (token) return { token: cleanToken(token), accountId: cleanToken(accountId), source: 'wrangler config' };
    } catch { /* next candidate */ }
  }
  return { token: null, accountId: null, source: null };
}

/** Resolve provider credentials without ever returning them to callers. */
export function resolveSubscriptionAuth() {
  // loadIntegrationEnv merges ~/.olympus/.env, api-configs.json (decrypting
  // enc: values) and process.env — the same sources the runtime uses.
  const env = loadIntegrationEnv();
  const opencodeAuth = readOpencodeAuth();
  const dbCreds = readOpencodeCredentials();
  const providers = readOpencodeProviders();

  let goKey: string | null = cleanToken(env.OPENCODE_GO_API_KEY);
  let goSource: string | null = goKey ? 'env' : null;
  if (!goKey && dbCreds['opencode-go']) {
    goKey = entryKey(dbCreds['opencode-go']) || entryOauthToken(dbCreds['opencode-go']);
    if (goKey) goSource = 'opencode db';
  }
  if (!goKey && opencodeAuth?.['opencode-go']) {
    const entry = opencodeAuth['opencode-go'];
    goKey = cleanToken(entry?.key) || cleanToken(entry?.access) || null;
    if (goKey) goSource = 'opencode auth.json';
  }

  // OpenAI / ChatGPT: OAuth token (live quota when account id is known) or
  // API key (connected, quota not exposed). Sources: env/integration env,
  // OpenCode v2 DB, OpenCode auth.json, provider config, Codex CLI auth.
  let chatgptToken: string | null = cleanToken(env.CHATGPT_ACCESS_TOKEN) || cleanToken(env.OPENAI_CODEX_ACCESS_TOKEN);
  let chatgptAccountId: string | null = cleanToken(env.CHATGPT_ACCOUNT_ID);
  let chatgptSource: string | null = chatgptToken ? 'env' : null;
  let openaiApiKey: string | null = cleanToken(env.OPENAI_API_KEY);
  let openaiApiKeySource: string | null = openaiApiKey ? 'env' : null;

  const dbOpenai = dbCreds.openai ?? dbCreds.chatgpt ?? null;
  if (dbOpenai) {
    const oauth = entryOauthToken(dbOpenai);
    const key = entryKey(dbOpenai);
    if (oauth && !chatgptToken) {
      chatgptToken = oauth;
      chatgptAccountId = chatgptAccountId || cleanToken(dbOpenai?.metadata?.accountId) || cleanToken(dbOpenai?.metadata?.account_id) || cleanToken(dbOpenai?.accountId) || null;
      chatgptSource = 'opencode db';
    }
    if (key && !openaiApiKey) { openaiApiKey = key; openaiApiKeySource = 'opencode db'; }
  }
  if (opencodeAuth?.openai || opencodeAuth?.chatgpt) {
    const entry = opencodeAuth?.openai ?? opencodeAuth?.chatgpt;
    const oauth = entryOauthToken(entry);
    if (oauth && !chatgptToken) {
      chatgptToken = oauth;
      chatgptAccountId = chatgptAccountId || cleanToken(entry?.accountId) || cleanToken(entry?.account_id) || cleanToken(entry?.tokens?.account_id) || null;
      chatgptSource = 'opencode auth.json';
    }
    const key = entryKey(entry);
    if (key && !openaiApiKey) { openaiApiKey = key; openaiApiKeySource = 'opencode auth.json'; }
  }
  if (!chatgptToken) {
    const codex = readJson(path.join(os.homedir(), '.codex', 'auth.json'));
    chatgptToken = cleanToken(codex?.tokens?.access_token) || cleanToken(codex?.tokens?.accessToken) || null;
    chatgptAccountId = chatgptAccountId || cleanToken(codex?.tokens?.account_id) || null;
    if (chatgptToken) chatgptSource = 'codex auth.json';
    if (!openaiApiKey) {
      const key = cleanToken(codex?.OPENAI_API_KEY) || cleanToken(codex?.openai_api_key);
      if (key) { openaiApiKey = key; openaiApiKeySource = 'codex auth.json'; }
    }
  }
  if (!chatgptToken) {
    const multi = readJson(path.join(os.homedir(), '.config', 'opencode', 'codex-multi-account-accounts.json'));
    const first = Array.isArray(multi) ? multi[0] : Array.isArray(multi?.accounts) ? multi.accounts[0] : null;
    chatgptToken = cleanToken(first?.tokens?.access_token) || cleanToken(first?.access_token) || null;
    chatgptAccountId = chatgptAccountId || cleanToken(first?.tokens?.account_id) || null;
    if (chatgptToken) chatgptSource = 'opencode codex pool';
  }
  if (!chatgptToken && !openaiApiKey) {
    const p = providerOptionToken(providers, ['openai', 'chatgpt']);
    if (p.token) {
      const isApi = Boolean(cleanToken(providers.openai?.options?.apiKey) || cleanToken(providers.openai?.options?.api_key) || cleanToken(providers.openai?.apiKey));
      if (isApi) { openaiApiKey = p.token; openaiApiKeySource = p.source; }
      else { chatgptToken = p.token; chatgptAccountId = chatgptAccountId || p.accountId; chatgptSource = p.source; }
    }
  }

  // Cloudflare Workers AI: env/integration env, OpenCode v2 DB, auth/config, wrangler.
  let cfToken = cleanToken(env.CLOUDFLARE_API_TOKEN) || cleanToken(env.CF_API_TOKEN);
  let cfAccountId = cleanToken(env.CLOUDFLARE_ACCOUNT_ID) || cleanToken(env.CF_ACCOUNT_ID);
  let cfSource: string | null = cfToken ? 'env' : null;
  if (!cfToken) {
    for (const id of ['cloudflare-workers-ai', 'cloudflare', 'workers-ai', 'cloudflare-ai', 'cloudflare-ai-gateway']) {
      const entry = dbCreds[id];
      const token = entryKey(entry) || entryOauthToken(entry);
      if (token) {
        cfToken = token;
        cfAccountId = cfAccountId || cleanToken(entry?.metadata?.accountId) || cleanToken(entry?.metadata?.account_id)
          || cleanToken(entry?.accountId) || cleanToken(entry?.account_id) || null;
        cfSource = 'opencode db';
        break;
      }
    }
  }
  if (!cfToken) {
    for (const id of ['cloudflare-workers-ai', 'cloudflare', 'workers-ai', 'cloudflare-ai', 'cloudflare-ai-gateway']) {
      const entry = opencodeAuth?.[id];
      const token = entryKey(entry) || entryOauthToken(entry);
      if (token) {
        cfToken = token;
        cfAccountId = cfAccountId || cleanToken(entry?.accountId) || cleanToken(entry?.account_id) || cleanToken(entry?.tokens?.account_id) || null;
        cfSource = 'opencode auth.json';
        break;
      }
    }
  }
  if (!cfToken) {
    const p = providerOptionToken(providers, ['cloudflare-workers-ai', 'cloudflare', 'workers-ai', 'cloudflare-ai', 'cloudflare-ai-gateway']);
    if (p.token) { cfToken = p.token; cfAccountId = cfAccountId || p.accountId; cfSource = p.source; }
  }
  if (!cfToken) {
    const w = readWranglerAuth();
    if (w.token) { cfToken = w.token; cfAccountId = cfAccountId || w.accountId; cfSource = w.source; }
  }

  let openrouterKey = cleanToken(env.OPENROUTER_API_KEY);
  let openrouterSource: string | null = openrouterKey ? 'env' : null;
  if (!openrouterKey && dbCreds.openrouter) { openrouterKey = entryKey(dbCreds.openrouter); if (openrouterKey) openrouterSource = 'opencode db'; }
  if (!openrouterKey && opencodeAuth?.openrouter) { openrouterKey = entryKey(opencodeAuth.openrouter); if (openrouterKey) openrouterSource = 'opencode auth.json'; }
  let nvidiaKey = cleanToken(env.NVIDIA_API_KEY);
  let nvidiaSource: string | null = nvidiaKey ? 'env' : null;
  if (!nvidiaKey && dbCreds.nvidia) { nvidiaKey = entryKey(dbCreds.nvidia); if (nvidiaKey) nvidiaSource = 'opencode db'; }
  if (!nvidiaKey && opencodeAuth?.nvidia) { nvidiaKey = entryKey(opencodeAuth.nvidia); if (nvidiaKey) nvidiaSource = 'opencode auth.json'; }
  const opencodeFreeConnected = Boolean(dbCreds.opencode || opencodeAuth?.['opencode'] || env.OPENCODE_API_KEY || env.OPENCODE_ZEN_API_KEY || goKey);
  return {
    go: { key: goKey, source: goSource },
    chatgpt: { token: chatgptToken, accountId: chatgptAccountId, source: chatgptSource, apiKey: openaiApiKey, apiKeySource: openaiApiKeySource },
    extras: {
      cloudflare: { token: cfToken, accountId: cfAccountId, source: cfSource },
      openrouter: { key: openrouterKey, source: openrouterSource },
      nvidia: { key: nvidiaKey, source: nvidiaSource },
      opencodeFree: { connected: opencodeFreeConnected, source: opencodeFreeConnected ? 'opencode auth' : null },
    },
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
  const weekly = windowFrom('weekly', 'Week', usage.weekly, 7 * 24 * 3600, now);
  const monthly = windowFrom('monthly', 'Month', usage.monthly, 30 * 24 * 3600, now);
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
    const w = windowFrom(isWeekly ? 'secondary' : 'primary', isWeekly ? 'Week' : seconds != null ? `${Math.round(seconds / 3600)}h` : (key === 'primary_window' ? '5h' : 'Week'), raw, key === 'primary_window' ? 5 * 3600 : 7 * 24 * 3600, now);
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
  return { plan, windows, credits, resetCredits, status: rateLimited ? 'rate-limited' : 'live', message: rateLimited ? 'window limit reached' : null };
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
    id: 'opencode-go', label: 'OpenCode Go', tier: 'favorite', status: 'not-connected', source: 'not-configured', authSource: null,
    plan: anchor?.plan ?? null, credits: null, resetCredits: null, capUsd: anchor?.capUsd ?? null,
    message: null, fetchedAt, stale: false,
  };
  let go: SubscriptionLimit;
  if (!auth.go.key) {
    go = { ...base, windows: [], status: 'not-connected', message: 'Connect OpenCode Go (/connect) to read live limits.' };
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
        message: res.status === 401 ? 'key rejected — reconnect OpenCode Go'
          : res.status === 403 ? 'no active Go subscription on this key'
          : res.status ? `HTTP ${res.status}` : 'endpoint unavailable (network)',
      };
    }
  }

  const chatBase: Omit<SubscriptionLimit, 'windows'> = {
    id: 'chatgpt', label: 'OpenAI / ChatGPT', tier: 'favorite', status: 'not-connected', source: 'not-configured', authSource: null,
    plan: null, credits: null, resetCredits: null, capUsd: null, message: null, fetchedAt, stale: false,
  };
  let chatgpt: SubscriptionLimit;
  const openaiConnected = (source: string | null, plan: string, message: string): SubscriptionLimit => ({
    ...chatBase, status: 'connected', source: 'configured', authSource: source, plan, windows: [], message,
  });
  if (!auth.chatgpt.token && auth.chatgpt.apiKey) {
    chatgpt = openaiConnected(auth.chatgpt.apiKeySource, 'API key', 'OpenAI API key connected — live quota is not exposed by the API; check billing in the OpenAI console.');
  } else if (!auth.chatgpt.token) {
    chatgpt = { ...chatBase, windows: [], message: 'Connect OpenAI/ChatGPT in OpenCode (/connect), Codex CLI, or set OPENAI_API_KEY.' };
  } else if (auth.chatgpt.source === 'opencode db' && !auth.chatgpt.accountId) {
    // OpenCode v2 stores the OpenAI OAuth session in its DB; the chatgpt.com
    // usage endpoint needs an account id this session does not carry. Show
    // the connection honestly as connected instead of a false "not connected".
    chatgpt = openaiConnected(auth.chatgpt.source, 'OpenAI', 'OpenAI connected in OpenCode — live quota is not exposed for this session; check the OpenAI console.');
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
    } else if (res.status === 401 || res.status === 403) {
      if (auth.chatgpt.apiKey) {
        chatgpt = openaiConnected(auth.chatgpt.apiKeySource, 'API key', 'ChatGPT session expired; the connected OpenAI API key still works — live quota is not exposed by the API.');
      } else if (auth.chatgpt.source === 'opencode db') {
        chatgpt = openaiConnected(auth.chatgpt.source, 'OpenAI', 'OpenAI connected in OpenCode — live quota endpoint rejected this session; check the OpenAI console.');
      } else {
        chatgpt = {
          ...chatBase, status: 'auth-expired', source: 'live-api', authSource: auth.chatgpt.source, windows: [],
          message: 'ChatGPT session expired — reconnect with /connect',
        };
      }
    } else {
      chatgpt = {
        ...chatBase, status: res.status === 401 || res.status === 403 ? 'auth-expired' : res.status === 429 ? 'rate-limited' : 'error',
        source: res.status ? 'live-api' : 'error', authSource: auth.chatgpt.source, windows: [],
        message: res.status === 401 || res.status === 403 ? 'ChatGPT session expired — reconnect with /connect'
          : res.status ? `HTTP ${res.status}` : 'endpoint unavailable (network)',
      };
    }
  }
  // v0.2.10 — when the official ChatGPT usage endpoint is unavailable, the
  // user's authenticated browser page is the fallback measurement (5h/month).
  const browserGpt = readChatGptBrowserUsage();
  const browserGptAssessment = assessChatGptBrowserUsage(browserGpt, now);
  if (browserGpt && browserGptAssessment.state !== 'unknown' && chatgpt.windows.length === 0 && chatgpt.status !== 'rate-limited') {
    const browserWindows: SubscriptionWindow[] = [];
    const pushWindow = (id: 'h5' | 'monthly', label: string, used: number | undefined, remaining: number | undefined, seconds: number) => {
      if (used == null && remaining == null) return;
      browserWindows.push({
        id, label, usedPct: used ?? null, remainingPct: remaining ?? null,
        resetAt: null, windowSeconds: seconds, status: browserGptAssessment.state === 'exhausted' ? 'rate-limited' : 'live',
      });
    };
    pushWindow('h5', '5h', browserGpt.h5UsedPct, browserGpt.h5RemainingPct, 5 * 3600);
    pushWindow('monthly', 'Month', browserGpt.monthlyUsedPct, browserGpt.monthlyRemainingPct, 30 * 24 * 3600);
    if (browserWindows.length > 0) {
      chatgpt = {
        ...chatBase,
        status: browserGptAssessment.state === 'exhausted' ? 'rate-limited' : 'live',
        source: 'configured',
        authSource: 'browser measurement',
        plan: browserGpt.plan ?? chatgpt.plan,
        windows: browserWindows,
        message: `Browser-measured ChatGPT usage (${browserGpt.capturedAt}) — official usage API unavailable.`,
      };
    }
  }

  const extra = (
    id: SubscriptionLimit['id'],
    label: string,
    tier: SubscriptionLimit['tier'],
    over: Partial<SubscriptionLimit>,
  ): SubscriptionLimit => ({
    id, label, tier, status: 'not-connected', source: 'not-configured', authSource: null,
    plan: null, windows: [], credits: null, resetCredits: null, capUsd: null, message: null,
    fetchedAt, stale: false, ...over,
  });
  const estimatedWindow = (label: string, windowSeconds: number): SubscriptionWindow => ({
    id: 'daily', label, usedPct: null, remainingPct: null, resetAt: null, windowSeconds, status: 'estimated',
  });

  // Favorites trio: Cloudflare Workers AI (10,000 neurons/day included; on
  // Workers Paid, overage bills at $0.011/1k and Cloudflare has no provider
  // hard stop — the local UTC-day ledger is for reporting; dispatch is blocked).
  let cloudflare: SubscriptionLimit;
  const cfSource = auth.extras.cloudflare.source;
  const cfUsage = readCloudflareDailyUsage(now);
  const cfBudget = buildCloudflareBudget(cfUsage);
  const cfWindow = (): SubscriptionWindow => {
    if (!cfBudget.ledgerOk || cfBudget.usedNeurons == null) return estimatedWindow('Neurons/day', 86400);
    const rawPct = (cfBudget.usedNeurons / cfBudget.limitNeurons) * 100;
    const usable = cfBudget.usableRemainingNeurons ?? 0;
    return {
      id: 'daily', label: 'Neurons/day',
      usedPct: Math.round(Math.min(100, rawPct) * 10) / 10,
      remainingPct: Math.round(Math.max(0, 100 - rawPct) * 10) / 10,
      resetAt: cfBudget.resetAt, windowSeconds: 86400,
      status: usable > 0 ? 'live' : 'rate-limited',
    };
  };
  const cfMessage = (): string => {
    if (!cfBudget.ledgerOk || cfBudget.usedNeurons == null) {
      return `Connected, but the local usage ledger is unavailable (${cfBudget.ledgerReason || 'unknown'}); Workers AI dispatch is blocked (fail-closed). ${CLOUDFLARE_OVERAGE_NOTE}`;
    }
    return `Local ledger: ${formatCloudflareNeurons(cfBudget.usedNeurons)} / ${formatCloudflareNeurons(CLOUDFLARE_DAILY_NEURON_LIMIT)} estimated neurons today (${cfBudget.usedPct ?? 0}%, resets ${cfBudget.resetAt}); dispatch blocked until a zero-overage limit is verified. ${CLOUDFLARE_OVERAGE_NOTE}`;
  };
  if (!auth.extras.cloudflare.token) {
    cloudflare = extra('cloudflare', 'Cloudflare Workers AI', 'favorite', { message: 'Connect Cloudflare Workers AI in OpenCode, wrangler login, or set CLOUDFLARE_API_TOKEN.' });
  } else {
    const res = await safeFetchJson('https://api.cloudflare.com/client/v4/user/tokens/verify', {
      Authorization: `Bearer ${auth.extras.cloudflare.token}`, Accept: 'application/json', 'User-Agent': 'olympus-subscriptions/1.0',
    }, fetchImpl);
    if (res.ok && res.data?.success !== false) {
      cloudflare = extra('cloudflare', 'Cloudflare Workers AI', 'favorite', {
        status: 'live', source: 'live-api', authSource: cfSource, plan: 'Workers AI',
        windows: [cfWindow()],
        message: cfMessage(),
      });
    } else {
      cloudflare = extra('cloudflare', 'Cloudflare Workers AI', 'favorite', {
        status: res.status === 401 || res.status === 403 ? 'auth-expired' : 'error',
        source: res.status ? 'live-api' : 'error', authSource: cfSource,
        message: res.status === 401 || res.status === 403 ? 'Cloudflare token rejected — reconnect.' : `Cloudflare check failed${res.status ? ` (HTTP ${res.status})` : ''}.`,
      });
    }
  }

  // Free lanes: NVIDIA, OpenCode, OpenCode GO and OpenRouter (honest estimated/unknown quotas).
  const nvidia = auth.extras.nvidia.key
    ? extra('nvidia', 'NVIDIA Build (free)', 'free', { status: 'live', source: 'configured', authSource: auth.extras.nvidia.source, plan: 'Free eval', windows: [estimatedWindow('Requests/min', 60)], message: 'Free eval limits are probed from response headers.' })
    : extra('nvidia', 'NVIDIA Build (free)', 'free', { message: 'Connect NVIDIA_API_KEY to use NVIDIA free eval lanes.' });
  const opencodeFree = auth.extras.opencodeFree.connected
    ? extra('opencode-free', 'OpenCode (free models)', 'free', { status: 'live', source: 'configured', authSource: auth.extras.opencodeFree.source, plan: 'OpenCode free', windows: [estimatedWindow('Free rows', 86400)], message: 'Free rows are client-locked to OpenCode; quota unpublished.' })
    : extra('opencode-free', 'OpenCode (free models)', 'free', { message: 'Sign in to OpenCode to use free models.' });
  const opencodeGoFree = auth.go.key
    ? extra('opencode-go-free', 'OpenCode GO (free lanes)', 'free', { status: 'live', source: 'configured', authSource: auth.go.source, plan: 'GO free lanes', windows: [estimatedWindow('Free lanes', 86400)], message: 'GO free lanes share the connected GO account; quota unpublished.' })
    : extra('opencode-go-free', 'OpenCode GO (free lanes)', 'free', { message: 'Connect OpenCode GO to use its free lanes.' });
  const openrouter = auth.extras.openrouter.key
    ? extra('openrouter', 'OpenRouter (free)', 'free', { status: 'live', source: 'configured', authSource: auth.extras.openrouter.source, plan: 'Free', windows: [estimatedWindow('Requests/day', 86400)], message: 'Free tier: 20 RPM; 50 req/day (1000/day after one-time $10 credits).' })
    : extra('openrouter', 'OpenRouter (free)', 'free', { message: 'Connect OPENROUTER_API_KEY to use OpenRouter free lanes.' });

  const providers = [go, chatgpt, cloudflare, nvidia, opencodeFree, opencodeGoFree, openrouter];
  const favorites = providers.filter((p) => p.tier === 'favorite');
  const remaining = favorites.flatMap((p) => p.windows.map((w) => w.remainingPct)).filter((n): n is number => n != null);
  const snapshot: SubscriptionSnapshot = {
    schema: 'olympus.subscriptions/1', fetchedAt, refreshAfterMs: CACHE_MS,
    combined: {
      connected: favorites.filter((p) => p.status !== 'not-connected').length,
      total: favorites.length,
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
