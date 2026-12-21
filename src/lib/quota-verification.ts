/**
 * quota-verification.ts — v0.2.4 (#417): opt-in, read-only subscription quota
 * verification framework with strict honesty boundaries.
 *
 * Design rules:
 *   1. Every provider observation binds to the active account hash, plan,
 *      model and applicable windows; account changes and stale observations
 *      are detected and never authorize a call.
 *   2. Three evidence classes are kept distinct:
 *        - verified-provider: official, allowlisted provider API response;
 *        - manual-view: what the user saw in a provider dashboard/browser;
 *        - local-estimate: OLYMPUS's own ledger estimate.
 *      Only verified-provider data for the SAME account/model/plan and a
 *      fresh window may authorize a model call. Manual and estimated values
 *      NEVER authorize a call.
 *   3. Missing identity, windows, freshness or trustworthy source fails
 *      closed. There is no automatic paid fallback.
 *   4. Secrets and private account data never enter observations/responses:
 *      account ids are hashed, credentials are only passed to the transport
 *      and never echoed in errors; endpoints are strictly allowlisted and
 *      redirects are refused.
 *   5. No browser scraping, cookies or session tokens. Providers without a
 *      documented, stable usage API are documented as unsupported (browser
 *      consultation is advisory only).
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { createHash } from 'node:crypto';

export const QUOTA_VERIFICATION_SCHEMA = 'olympus.quota-verification/1';
export const DEFAULT_FRESHNESS_MS = 30_000;

export type QuotaSource = 'verified-provider' | 'manual-view' | 'local-estimate';
export type QuotaProviderId =
  | 'opencode-go' | 'openai-org' | 'anthropic-admin' | 'qwen-alibaba' | 'zai' | 'kimi'
  | 'minimax' | 'google' | 'github-copilot' | 'openrouter';

export interface QuotaWindow {
  id: string;
  usedPct?: number | null;
  remainingPct?: number | null;
  resetAt?: string | null;
}

export interface QuotaObservation {
  schema: typeof QUOTA_VERIFICATION_SCHEMA;
  provider: QuotaProviderId;
  /** SHA-256 of the provider account/workspace id — never the raw id. */
  accountHash: string | null;
  plan: string | null;
  model: string | null;
  windows: QuotaWindow[];
  source: QuotaSource;
  observedAt: string;
  freshnessMs: number;
  verifiedIdentity: boolean;
  trustworthySource: boolean;
  note?: string;
}

export interface ProviderSupport {
  id: QuotaProviderId;
  label: string;
  supported: boolean;
  interface: string | null;
  auth: 'admin-api-key' | 'oauth-session' | 'browser-only' | 'none';
  endpoint: string | null;
  stability: 'stable' | 'volatile' | 'none';
  browserOnlyAdvisory: boolean;
  notes: string;
  source: string;
}

/** Honest provider support matrix (researched against official docs). */
export const QUOTA_PROVIDERS: ProviderSupport[] = [
  {
    id: 'opencode-go', label: 'OpenCode Go', supported: false, interface: null, auth: 'oauth-session', endpoint: null,
    stability: 'none', browserOnlyAdvisory: false,
    notes: 'No documented, stable per-account subscription quota API. OLYMPUS uses its local ledger estimate for visibility only; estimates never authorize calls.',
    source: 'https://opencode.ai/docs/build/plugins/server',
  },
  {
    id: 'openai-org', label: 'OpenAI API organization (not ChatGPT Plus)', supported: true,
    interface: 'Organization usage API (official)', auth: 'admin-api-key',
    endpoint: 'https://api.openai.com/v1/organization/usage/completions',
    stability: 'stable', browserOnlyAdvisory: false,
    notes: 'Admin API key required; covers API organization billing windows, **not ChatGPT Plus/Pro** consumer chat limits (those have no official usage API).',
    source: 'https://platform.openai.com/docs/api-reference/usage',
  },
  {
    id: 'anthropic-admin', label: 'Anthropic API organization (not Claude Pro/Max)', supported: true,
    interface: 'Admin API usage report (official)', auth: 'admin-api-key',
    endpoint: 'https://api.anthropic.com/v1/organizations/usage_report/messages',
    stability: 'stable', browserOnlyAdvisory: false,
    notes: 'Admin API key required; covers API organization usage windows, **not Claude Pro/Max** consumer chat limits.',
    source: 'https://docs.anthropic.com/en/api/admin-api/usage-cost/get-messages-usage-report',
  },
  {
    id: 'qwen-alibaba', label: 'Qwen / Alibaba Coding Plan & Token Plan', supported: false, interface: null, auth: 'browser-only', endpoint: null,
    stability: 'none', browserOnlyAdvisory: true,
    notes: 'Usage is exposed through the console/CLI/extension per plan and region; no documented stable per-account usage API for all sign-in types. Browser consultation is advisory only (no scraping/cookies).',
    source: 'https://help.aliyun.com/en/model-studio/cli/usage-quota',
  },
  {
    id: 'zai', label: 'Z.ai Coding Plan', supported: false, interface: null, auth: 'browser-only', endpoint: null,
    stability: 'volatile', browserOnlyAdvisory: true,
    notes: 'Official usage query is distributed as a browser extension/plugin, not a stable server API. Advisory only; OLYMPUS does not scrape browser pages.',
    source: 'https://docs.z.ai/devpack/extension/usage-query-plugin',
  },
  {
    id: 'kimi', label: 'Kimi / Moonshot', supported: false, interface: null, auth: 'browser-only', endpoint: null,
    stability: 'none', browserOnlyAdvisory: true,
    notes: 'No documented stable consumer subscription usage API; API billing is separate from consumer plan limits.',
    source: 'https://platform.moonshot.ai/docs',
  },
  {
    id: 'minimax', label: 'MiniMax', supported: false, interface: null, auth: 'browser-only', endpoint: null,
    stability: 'none', browserOnlyAdvisory: true,
    notes: 'No documented stable consumer subscription usage API; API billing is separate.',
    source: 'https://platform.minimaxi.com/document',
  },
  {
    id: 'google', label: 'Google AI / Gemini', supported: false, interface: null, auth: 'browser-only', endpoint: null,
    stability: 'none', browserOnlyAdvisory: true,
    notes: 'Consumer Google AI plan limits have no documented stable usage API; API billing quotas are project-scoped and distinct.',
    source: 'https://ai.google.dev/gemini-api/docs/rate-limits',
  },
  {
    id: 'github-copilot', label: 'GitHub Copilot', supported: false, interface: null, auth: 'browser-only', endpoint: null,
    stability: 'volatile', browserOnlyAdvisory: true,
    notes: 'Copilot seat/plan usage is visible in GitHub settings/API for some org plans only; consumer seat limits have no stable documented usage API.',
    source: 'https://docs.github.com/en/copilot',
  },
  {
    id: 'openrouter', label: 'OpenRouter', supported: false, interface: null, auth: 'oauth-session', endpoint: null,
    stability: 'volatile', browserOnlyAdvisory: true,
    notes: 'Credits/activity endpoints exist for API keys but do not represent subscription-window quota; treated as unsupported for subscription quota authorization.',
    source: 'https://openrouter.ai/docs/api-reference/overview',
  },
];

export function providerSupport(id: string): ProviderSupport | null {
  return QUOTA_PROVIDERS.find((p) => p.id === id) ?? null;
}

export function supportMatrix() {
  return {
    schema: QUOTA_VERIFICATION_SCHEMA,
    providers: QUOTA_PROVIDERS,
    rules: {
      verifiedOnly: 'only verified-provider observations for the same account, model and plan may authorize a model call',
      manualAdvisory: 'manual-view and local-estimate values are advisory and never authorize a call',
      failClosed: 'missing identity, windows, freshness or trustworthy source fails closed; no automatic paid fallback',
      allowlist: 'external endpoints are strictly allowlisted; redirects refused; no browser scraping/cookies',
      privacy: 'account ids are hashed; credentials never enter observations, logs or responses',
    },
  };
}

export function hashAccountId(accountId: string): string | null {
  const value = String(accountId || '').trim();
  if (!value) return null;
  return createHash('sha256').update(value).digest('hex').slice(0, 24);
}

function isHttpUrl(value: unknown): value is string {
  try { const u = new URL(String(value)); return u.protocol === 'https:' && !u.username && !u.password; } catch { return false; }
}

/** Strict allowlist: exact origin + path, no query redirect tricks. */
export function isAllowedEndpoint(provider: QuotaProviderId, url: string): boolean {
  const support = providerSupport(provider);
  if (!support?.supported || !support.endpoint) return false;
  try {
    const expected = new URL(support.endpoint);
    const actual = new URL(url);
    return actual.protocol === 'https:' && actual.origin === expected.origin && actual.pathname === expected.pathname
      && !actual.username && !actual.password;
  } catch { return false; }
}

/** Strip secret-looking values from any text that may reach a response/log. */
export function redactSecrets(text: string): string {
  return String(text || '')
    .replace(/\b(?:sk-[A-Za-z0-9_-]{12,}|sk-ant-[A-Za-z0-9_-]{12,}|Bearer\s+[A-Za-z0-9._-]{12,}|x-api-key[=:]\s*\S+)/gi, '[redacted]')
    .replace(/\/home\/[^/\s]+/g, '~');
}

export interface FetchAdapterInput {
  provider: QuotaProviderId;
  /** Active provider account/workspace id (hashed immediately; never stored). */
  accountId: string;
  /** Admin API key / bearer credential — used only in transport headers. */
  credential: string;
  plan: string;
  model: string;
  /** Provider-specific window ids to request (e.g. daily/weekly). */
  windowIds?: string[];
  now?: number;
  freshnessMs?: number;
  fetchImpl?: typeof fetch;
}

export interface AdapterResult {
  ok: boolean;
  observation?: QuotaObservation;
  reason?: string;
}

function parseOpenAiUsage(json: any, windowIds: string[]): QuotaWindow[] | null {
  const buckets = Array.isArray(json?.data) ? json.data : Array.isArray(json?.buckets) ? json.buckets : null;
  if (!buckets) return null;
  const windows: QuotaWindow[] = [];
  for (const w of windowIds) {
    const row = buckets.find((b: any) => String(b?.id ?? b?.window ?? b?.name ?? '').toLowerCase() === w.toLowerCase());
    if (!row) continue;
    const used = row.used_pct ?? row.usedPct;
    const remaining = row.remaining_pct ?? row.remainingPct;
    if (typeof used !== 'number' && typeof remaining !== 'number') continue;
    windows.push({
      id: w,
      usedPct: typeof used === 'number' ? Math.max(0, Math.min(100, used)) : (typeof remaining === 'number' ? 100 - Math.max(0, Math.min(100, remaining)) : null),
      remainingPct: typeof remaining === 'number' ? Math.max(0, Math.min(100, remaining)) : (typeof used === 'number' ? 100 - Math.max(0, Math.min(100, used)) : null),
      resetAt: typeof row.reset_at === 'string' ? row.reset_at : (typeof row.resetAt === 'string' ? row.resetAt : null),
    });
  }
  return windows.length ? windows : null;
}

function parseAnthropicUsage(json: any, windowIds: string[]): QuotaWindow[] | null {
  const rows = Array.isArray(json?.data) ? json.data : Array.isArray(json?.windows) ? json.windows : null;
  if (!rows) return null;
  const windows: QuotaWindow[] = [];
  for (const w of windowIds) {
    const row = rows.find((r: any) => String(r?.id ?? r?.window ?? r?.period ?? '').toLowerCase() === w.toLowerCase());
    if (!row) continue;
    const used = row.used_pct ?? row.usedPct;
    const remaining = row.remaining_pct ?? row.remainingPct;
    if (typeof used !== 'number' && typeof remaining !== 'number') continue;
    windows.push({
      id: w,
      usedPct: typeof used === 'number' ? Math.max(0, Math.min(100, used)) : (typeof remaining === 'number' ? 100 - Math.max(0, Math.min(100, remaining)) : null),
      remainingPct: typeof remaining === 'number' ? Math.max(0, Math.min(100, remaining)) : (typeof used === 'number' ? 100 - Math.max(0, Math.min(100, used)) : null),
      resetAt: typeof row.reset_at === 'string' ? row.reset_at : (typeof row.resetAt === 'string' ? row.resetAt : null),
    });
  }
  return windows.length ? windows : null;
}

/**
 * Read-only adapter for providers with an official allowlisted usage API.
 * Never follows redirects, never accepts non-allowlisted URLs, never logs the
 * credential and fails closed on any identity/freshness/shape problem.
 */
export async function fetchProviderQuota(input: FetchAdapterInput): Promise<AdapterResult> {
  const support = providerSupport(input.provider);
  if (!support) return { ok: false, reason: 'unknown provider' };
  if (!support.supported || !support.endpoint) {
    return { ok: false, reason: `${support.label} has no supported official usage API — browser/manual values are advisory only` };
  }
  const accountHash = hashAccountId(input.accountId);
  if (!accountHash) return { ok: false, reason: 'missing provider account identity — fail closed' };
  const credential = String(input.credential || '').trim();
  if (!credential) return { ok: false, reason: 'missing admin credential — fail closed' };
  const plan = String(input.plan || '').trim();
  const model = String(input.model || '').trim();
  if (!plan || !model) return { ok: false, reason: 'plan and model are required to bind the observation' };
  const windowIds = (input.windowIds && input.windowIds.length ? input.windowIds : ['daily', 'weekly']).map((w) => String(w).trim()).filter(Boolean);
  if (windowIds.length === 0) return { ok: false, reason: 'at least one quota window is required' };
  const now = input.now ?? Date.now();
  const freshnessMs = Math.max(1000, Number(input.freshnessMs ?? DEFAULT_FRESHNESS_MS));
  const fetchImpl = input.fetchImpl ?? fetch;
  if (!isAllowedEndpoint(input.provider, support.endpoint)) return { ok: false, reason: 'endpoint is not allowlisted' };

  let res: Response;
  try {
    res = await fetchImpl(support.endpoint, {
      method: 'GET',
      redirect: 'error',
      headers: {
        Authorization: `Bearer ${credential}`,
        'x-api-key': credential,
        Accept: 'application/json',
        'Cache-Control': 'no-store',
      },
    });
  } catch (e: any) {
    return { ok: false, reason: redactSecrets(`provider request failed: ${e?.message || 'network error'}`) };
  }
  if (res.status === 401 || res.status === 403) return { ok: false, reason: 'provider authentication failed — fail closed' };
  if (res.status >= 300 && res.status < 400) return { ok: false, reason: 'redirect refused — endpoint must be the allowlisted URL' };
  if (!res.ok) return { ok: false, reason: `provider returned HTTP ${res.status} — fail closed` };
  let json: any;
  try { json = await res.json(); } catch { return { ok: false, reason: 'malformed provider response — fail closed' }; }
  const reportedAccount = String(json?.account_id ?? json?.accountId ?? json?.organization_id ?? json?.organizationId ?? '').trim();
  if (!reportedAccount || hashAccountId(reportedAccount) !== accountHash) {
    return { ok: false, reason: 'provider response account identity does not match the active account — fail closed' };
  }
  const windows = input.provider === 'openai-org' ? parseOpenAiUsage(json, windowIds) : parseAnthropicUsage(json, windowIds);
  if (!windows || windows.length === 0) return { ok: false, reason: 'provider response carried no usable quota windows — fail closed' };
  const observation: QuotaObservation = {
    schema: QUOTA_VERIFICATION_SCHEMA,
    provider: input.provider,
    accountHash,
    plan,
    model,
    windows,
    source: 'verified-provider',
    observedAt: new Date(now).toISOString(),
    freshnessMs,
    verifiedIdentity: true,
    trustworthySource: true,
  };
  return { ok: true, observation };
}

export function manualObservation(input: {
  provider: QuotaProviderId; accountId?: string; plan?: string; model?: string; windows: QuotaWindow[];
  observedAt?: string; freshnessMs?: number; note?: string;
}): QuotaObservation {
  const support = providerSupport(input.provider);
  return {
    schema: QUOTA_VERIFICATION_SCHEMA,
    provider: input.provider,
    accountHash: input.accountId ? hashAccountId(input.accountId) : null,
    plan: input.plan ? String(input.plan).trim() : null,
    model: input.model ? String(input.model).trim() : null,
    windows: Array.isArray(input.windows) ? input.windows : [],
    source: 'manual-view',
    observedAt: input.observedAt || new Date().toISOString(),
    freshnessMs: Math.max(1000, Number(input.freshnessMs ?? DEFAULT_FRESHNESS_MS)),
    verifiedIdentity: false,
    trustworthySource: false,
    note: input.note || `${support?.label || input.provider}: manual dashboard/browser view — advisory only`,
  };
}

export function localEstimate(input: {
  provider: QuotaProviderId; accountId?: string; plan?: string; model?: string; windows: QuotaWindow[]; observedAt?: string;
}): QuotaObservation {
  return {
    schema: QUOTA_VERIFICATION_SCHEMA,
    provider: input.provider,
    accountHash: input.accountId ? hashAccountId(input.accountId) : null,
    plan: input.plan ? String(input.plan).trim() : null,
    model: input.model ? String(input.model).trim() : null,
    windows: Array.isArray(input.windows) ? input.windows : [],
    source: 'local-estimate',
    observedAt: input.observedAt || new Date().toISOString(),
    freshnessMs: DEFAULT_FRESHNESS_MS,
    verifiedIdentity: false,
    trustworthySource: false,
    note: 'OLYMPUS local ledger estimate — advisory only; never authorizes a call',
  };
}

export interface AuthorizeInput {
  observation: QuotaObservation | null | undefined;
  activeAccountId: string;
  model: string;
  plan: string;
  now?: number;
}

export interface AuthorizeVerdict {
  allowed: boolean;
  reason: string;
  evidence: QuotaSource | 'none';
}

/**
 * The ONLY authorization path. Manual and estimated observations never pass;
 * missing identity/windows/freshness or mismatched account/model/plan fails
 * closed with a named reason (no automatic paid fallback).
 */
export function canAuthorizeModelCall(input: AuthorizeInput): AuthorizeVerdict {
  const obs = input.observation;
  if (!obs) return { allowed: false, reason: 'no quota observation — fail closed', evidence: 'none' };
  const evidence: QuotaSource = obs.source;
  if (obs.source !== 'verified-provider') {
    return { allowed: false, reason: `${obs.source} is advisory only and never authorizes a model call`, evidence };
  }
  if (obs.schema !== QUOTA_VERIFICATION_SCHEMA) return { allowed: false, reason: 'unknown observation schema — fail closed', evidence };
  if (!obs.verifiedIdentity || !obs.trustworthySource) return { allowed: false, reason: 'observation source is not verified/trustworthy — fail closed', evidence };
  const activeHash = hashAccountId(input.activeAccountId);
  if (!activeHash || !obs.accountHash) return { allowed: false, reason: 'missing account identity — fail closed', evidence };
  if (obs.accountHash !== activeHash) return { allowed: false, reason: 'account changed — observation is bound to another account; fail closed', evidence };
  if (!obs.plan || obs.plan !== String(input.plan || '').trim()) return { allowed: false, reason: 'plan mismatch — fail closed', evidence };
  if (!obs.model || obs.model !== String(input.model || '').trim()) return { allowed: false, reason: 'model mismatch — fail closed', evidence };
  if (!Array.isArray(obs.windows) || obs.windows.length === 0) return { allowed: false, reason: 'no quota windows — fail closed', evidence };
  const observed = Date.parse(obs.observedAt);
  const now = input.now ?? Date.now();
  if (!Number.isFinite(observed)) return { allowed: false, reason: 'invalid observation timestamp — fail closed', evidence };
  if (now < observed - 60_000) return { allowed: false, reason: 'observation timestamp is in the future — fail closed', evidence };
  if (now - observed > obs.freshnessMs) return { allowed: false, reason: 'observation is stale — fail closed', evidence };
  for (const w of obs.windows) {
    if (typeof w.remainingPct === 'number' && w.remainingPct <= 0) {
      return { allowed: false, reason: `quota window "${w.id}" is exhausted — fail closed`, evidence };
    }
  }
  return { allowed: true, reason: 'fresh verified provider observation matches account, plan, model and windows', evidence };
}

/** Compare a stored observation with the current active account. */
export function detectAccountChange(previous: QuotaObservation | null | undefined, activeAccountId: string): { changed: boolean; reason: string } {
  const current = hashAccountId(activeAccountId);
  if (!previous) return { changed: false, reason: 'no previous observation' };
  if (!current || !previous.accountHash) return { changed: true, reason: 'account identity missing — observation invalidated (fail closed)' };
  if (previous.accountHash !== current) return { changed: true, reason: 'account changed — previous observation invalidated' };
  return { changed: false, reason: 'same account' };
}

/** Safe public view: never carries credentials or raw account ids. */
export function publicObservation(obs: QuotaObservation) {
  return {
    schema: obs.schema,
    provider: obs.provider,
    accountHash: obs.accountHash,
    plan: obs.plan,
    model: obs.model,
    windows: obs.windows.map((w) => ({ id: w.id, usedPct: w.usedPct ?? null, remainingPct: w.remainingPct ?? null, resetAt: w.resetAt ?? null })),
    source: obs.source,
    observedAt: obs.observedAt,
    freshnessMs: obs.freshnessMs,
    verifiedIdentity: obs.verifiedIdentity,
    trustworthySource: obs.trustworthySource,
    ...(obs.note ? { note: obs.note } : {}),
  };
}
