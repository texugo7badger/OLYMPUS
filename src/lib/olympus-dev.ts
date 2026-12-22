/**
 * olympus-dev.ts — v0.2.11: the olympus-only developer workflow (pure).
 *
 * The stable app runs from `main`; OLYMPUS develops itself on `dev`, in the
 * background, mostly on the economical ECO lane. Planning asks the owner for
 * Astra permission first (never silent, never PAYG). Only after `dev` passes
 * background validation, and only when the change is important, does the
 * workflow notify the owner and request the stable updater.
 *
 * Scope is deliberately narrow: project slug `olympus`, branch `dev` →
 * reviewed PR → `main`, owner marker only. Other users do not get this lane;
 * they receive the result through Mission/releases.
 *
 * Pure module — no I/O.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

export const DEV_WORKFLOW_SCHEMA = 'olympus.dev-workflow/1';
export const DEV_PROJECT_SLUG = 'olympus' as const;
export const DEV_BRANCH = 'dev' as const;
export const STABLE_BRANCH = 'main' as const;
export const DEV_WORKFLOW_UNIT = 'olympus-dev';
export const DEV_OWNER_CONFIRMATION = 'i-am-the-olympus-developer';
export const DEV_UPDATER_REQUEST_SCHEMA = 'olympus.dev-updater-request/1';

export const DEV_COLLECT_TARGETS = ['logs', 'performance', 'buckets'] as const;
export type DevCollectTarget = (typeof DEV_COLLECT_TARGETS)[number];

export type DevCadence = 'daily' | 'weekly';
export type DevShiftKind = 'collect' | 'daily' | 'weekly' | 'overnight';
export const DEV_SHIFT_KINDS: DevShiftKind[] = ['collect', 'daily', 'weekly', 'overnight'];

export interface DevWorkflowConfig {
  schema: typeof DEV_WORKFLOW_SCHEMA;
  enabled: boolean;
  projectSlug: typeof DEV_PROJECT_SLUG;
  branch: typeof DEV_BRANCH;
  stableBranch: typeof STABLE_BRANCH;
  cadence: DevCadence;
  /** Local hour (0–23) of the daily background pass. */
  dailyHour: number;
  /** Local day of week (0 = Sunday … 6 = Saturday) of the weekly pass. */
  weeklyDay: number;
  weeklyHour: number;
  overnight: {
    enabled: boolean;
    startHour: number;
    hours: number;
    maxHops: number;
    requireAstraApproval: true;
  };
  economy: {
    tier: 'ECO';
    allowPayg: false;
    allowBurn: false;
    astraForPlanningRequiresPermission: true;
    collect: DevCollectTarget[];
  };
  promotion: {
    flow: 'dev->main';
    requirePullRequest: true;
    requireTests: true;
    requireReview: true;
    importantOnly: true;
    notifyOwner: boolean;
    updater: 'stable-channel';
    autoCheckUpdater: boolean;
  };
  tests: {
    enabled: boolean;
    command: 'tsc';
    timeoutMs: number;
  };
}

export const DEFAULT_DEV_CONFIG: DevWorkflowConfig = {
  schema: DEV_WORKFLOW_SCHEMA,
  enabled: true,
  projectSlug: DEV_PROJECT_SLUG,
  branch: DEV_BRANCH,
  stableBranch: STABLE_BRANCH,
  cadence: 'daily',
  dailyHour: 3,
  weeklyDay: 0,
  weeklyHour: 4,
  overnight: {
    enabled: true,
    startHour: 1,
    hours: 6,
    maxHops: 100,
    requireAstraApproval: true,
  },
  economy: {
    tier: 'ECO',
    allowPayg: false,
    allowBurn: false,
    astraForPlanningRequiresPermission: true,
    collect: [...DEV_COLLECT_TARGETS],
  },
  promotion: {
    flow: 'dev->main',
    requirePullRequest: true,
    requireTests: true,
    requireReview: true,
    importantOnly: true,
    notifyOwner: true,
    updater: 'stable-channel',
    autoCheckUpdater: true,
  },
  tests: {
    enabled: true,
    command: 'tsc',
    timeoutMs: 180_000,
  },
};

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function intIn(value: unknown, fallback: number, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function normalizeCollect(value: unknown): DevCollectTarget[] {
  if (!Array.isArray(value)) return [...DEV_COLLECT_TARGETS];
  const out = DEV_COLLECT_TARGETS.filter((target) => value.map(String).includes(target));
  return out.length ? out : [...DEV_COLLECT_TARGETS];
}

/** Validate/sanitize persisted config; safety invariants are never loosened. */
export function normalizeDevConfig(raw: unknown): DevWorkflowConfig {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
  const overnight = (src.overnight && typeof src.overnight === 'object' ? src.overnight : {}) as Record<string, any>;
  const economy = (src.economy && typeof src.economy === 'object' ? src.economy : {}) as Record<string, any>;
  const promotion = (src.promotion && typeof src.promotion === 'object' ? src.promotion : {}) as Record<string, any>;
  const tests = (src.tests && typeof src.tests === 'object' ? src.tests : {}) as Record<string, any>;
  const cadence: DevCadence = src.cadence === 'weekly' ? 'weekly' : 'daily';
  return {
    schema: DEV_WORKFLOW_SCHEMA,
    enabled: bool(src.enabled, DEFAULT_DEV_CONFIG.enabled),
    projectSlug: DEV_PROJECT_SLUG,
    branch: DEV_BRANCH,
    stableBranch: STABLE_BRANCH,
    cadence,
    dailyHour: intIn(src.dailyHour, DEFAULT_DEV_CONFIG.dailyHour, 0, 23),
    weeklyDay: intIn(src.weeklyDay, DEFAULT_DEV_CONFIG.weeklyDay, 0, 6),
    weeklyHour: intIn(src.weeklyHour, DEFAULT_DEV_CONFIG.weeklyHour, 0, 23),
    overnight: {
      enabled: bool(overnight.enabled, DEFAULT_DEV_CONFIG.overnight.enabled),
      startHour: intIn(overnight.startHour, DEFAULT_DEV_CONFIG.overnight.startHour, 0, 23),
      hours: intIn(overnight.hours, DEFAULT_DEV_CONFIG.overnight.hours, 1, 12),
      maxHops: intIn(overnight.maxHops, DEFAULT_DEV_CONFIG.overnight.maxHops, 1, 500),
      requireAstraApproval: true,
    },
    economy: {
      tier: 'ECO',
      allowPayg: false,
      allowBurn: false,
      astraForPlanningRequiresPermission: true,
      collect: normalizeCollect(economy.collect),
    },
    promotion: {
      flow: 'dev->main',
      requirePullRequest: true,
      requireTests: true,
      requireReview: true,
      importantOnly: true,
      notifyOwner: bool(promotion.notifyOwner, DEFAULT_DEV_CONFIG.promotion.notifyOwner),
      updater: 'stable-channel',
      autoCheckUpdater: bool(promotion.autoCheckUpdater, DEFAULT_DEV_CONFIG.promotion.autoCheckUpdater),
    },
    tests: {
      enabled: bool(tests.enabled, DEFAULT_DEV_CONFIG.tests.enabled),
      command: 'tsc',
      timeoutMs: intIn(tests.timeoutMs, DEFAULT_DEV_CONFIG.tests.timeoutMs, 30_000, 600_000),
    },
  };
}

/** Merge a partial patch into the current config, then sanitize. */
export function mergeDevConfig(current: DevWorkflowConfig, patch: unknown): DevWorkflowConfig {
  const base = normalizeDevConfig(current);
  const p = (patch && typeof patch === 'object' ? patch : {}) as Record<string, any>;
  return normalizeDevConfig({
    ...base,
    ...p,
    overnight: { ...base.overnight, ...(p.overnight && typeof p.overnight === 'object' ? p.overnight : {}) },
    economy: { ...base.economy, ...(p.economy && typeof p.economy === 'object' ? p.economy : {}) },
    promotion: { ...base.promotion, ...(p.promotion && typeof p.promotion === 'object' ? p.promotion : {}) },
    tests: { ...base.tests, ...(p.tests && typeof p.tests === 'object' ? p.tests : {}) },
  });
}

export function isDevShiftKind(value: unknown): value is DevShiftKind {
  return typeof value === 'string' && (DEV_SHIFT_KINDS as string[]).includes(value);
}

/** Owner-only + olympus-only scope gate. */
export function canUseDevWorkflow(input: { projectSlug?: string | null; owner?: boolean }): { allowed: boolean; reason: string } {
  const slug = String(input?.projectSlug ?? '').trim();
  if (slug !== DEV_PROJECT_SLUG) {
    return { allowed: false, reason: 'the dev workflow is scoped to the olympus project only' };
  }
  if (input?.owner !== true) {
    return { allowed: false, reason: 'the dev workflow is available only to the local OLYMPUS owner' };
  }
  return { allowed: true, reason: 'owner and olympus scope confirmed' };
}

/** The private repo remote must be the owner's OLYMPUS repository. */
export function ownerRepoMatches(remoteUrl: string): boolean {
  const raw = String(remoteUrl || '').trim();
  if (!raw) return false;
  return /(?:github\.com[:/])texugo7badger\/OLYMPUS(?:\.git)?\/?$/i.test(raw);
}

export interface OwnerMarker {
  owner: boolean;
  projectSlug: typeof DEV_PROJECT_SLUG;
  repoRoot: string | null;
  claimedAt: string | null;
}

export function parseOwnerMarker(raw: unknown): { owner: boolean; repoRoot: string | null; claimedAt: string | null } {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
  const owner = src.owner === true && String(src.projectSlug ?? '') === DEV_PROJECT_SLUG;
  return {
    owner,
    repoRoot: typeof src.repoRoot === 'string' && src.repoRoot.trim() ? src.repoRoot.trim() : null,
    claimedAt: typeof src.claimedAt === 'string' && src.claimedAt ? src.claimedAt : null,
  };
}

// ── Schedule (local time) ───────────────────────────────────────────────────

function hourOr(value: number, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(23, Math.max(0, Math.round(n))) : fallback;
}

export function nextDailyAt(nowMs: number, hour: number): number {
  const h = hourOr(hour, DEFAULT_DEV_CONFIG.dailyHour);
  const now = new Date(nowMs);
  const candidate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, 0, 0, 0);
  if (candidate.getTime() <= nowMs) candidate.setDate(candidate.getDate() + 1);
  return candidate.getTime();
}

export function nextWeeklyAt(nowMs: number, day: number, hour: number): number {
  const d = Number.isFinite(Number(day)) ? Math.min(6, Math.max(0, Math.round(Number(day)))) : DEFAULT_DEV_CONFIG.weeklyDay;
  const h = hourOr(hour, DEFAULT_DEV_CONFIG.weeklyHour);
  const now = new Date(nowMs);
  const candidate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, 0, 0, 0);
  let ahead = (d - now.getDay() + 7) % 7;
  candidate.setDate(candidate.getDate() + ahead);
  if (candidate.getTime() <= nowMs) {
    ahead += 7;
    candidate.setDate(now.getDate() + ahead);
  }
  return candidate.getTime();
}

export function nextRunAt(config: DevWorkflowConfig, nowMs: number = Date.now()): number {
  const c = normalizeDevConfig(config);
  return c.cadence === 'weekly'
    ? nextWeeklyAt(nowMs, c.weeklyDay, c.weeklyHour)
    : nextDailyAt(nowMs, c.dailyHour);
}

export function isOvernightWindow(config: DevWorkflowConfig, nowMs: number = Date.now()): boolean {
  const c = normalizeDevConfig(config);
  if (!c.overnight.enabled) return false;
  const now = new Date(nowMs);
  const minute = now.getHours() * 60 + now.getMinutes();
  const start = c.overnight.startHour * 60;
  const length = c.overnight.hours * 60;
  if (length >= 1440) return true;
  const end = start + length;
  if (end <= 1440) return minute >= start && minute < end;
  return minute >= start || minute < end - 1440;
}

export function nextOvernightAt(config: DevWorkflowConfig, nowMs: number = Date.now()): number {
  const c = normalizeDevConfig(config);
  return nextDailyAt(nowMs, c.overnight.startHour);
}

/** Most recent daily slot at or before nowMs. */
export function lastDailyAt(nowMs: number, hour: number): number {
  const h = hourOr(hour, DEFAULT_DEV_CONFIG.dailyHour);
  const now = new Date(nowMs);
  const candidate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, 0, 0, 0);
  if (candidate.getTime() > nowMs) candidate.setDate(candidate.getDate() - 1);
  return candidate.getTime();
}

/** Most recent weekly slot at or before nowMs. */
export function lastWeeklyAt(nowMs: number, day: number, hour: number): number {
  const d = Number.isFinite(Number(day)) ? Math.min(6, Math.max(0, Math.round(Number(day)))) : DEFAULT_DEV_CONFIG.weeklyDay;
  const h = hourOr(hour, DEFAULT_DEV_CONFIG.weeklyHour);
  const now = new Date(nowMs);
  const candidate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, 0, 0, 0);
  const behind = (now.getDay() - d + 7) % 7;
  candidate.setDate(candidate.getDate() - behind);
  if (candidate.getTime() > nowMs) candidate.setDate(candidate.getDate() - 7);
  return candidate.getTime();
}

export function lastShiftAt(config: DevWorkflowConfig, nowMs: number = Date.now()): { at: number; kind: 'daily' | 'weekly' } {
  const c = normalizeDevConfig(config);
  return c.cadence === 'weekly'
    ? { at: lastWeeklyAt(nowMs, c.weeklyDay, c.weeklyHour), kind: 'weekly' }
    : { at: lastDailyAt(nowMs, c.dailyHour), kind: 'daily' };
}

/** True when a scheduled slot has arrived and has not been marked as run. */
export function isShiftDue(lastMark: string | number | null | undefined, scheduledAt: number): boolean {
  if (lastMark == null || lastMark === '') return true;
  const mark = typeof lastMark === 'number' ? lastMark : Date.parse(String(lastMark));
  if (!Number.isFinite(mark)) return true;
  return mark < scheduledAt;
}

export function nextShiftAt(config: DevWorkflowConfig, nowMs: number = Date.now()): { at: number; kind: 'daily' | 'weekly' } {
  const c = normalizeDevConfig(config);
  return c.cadence === 'weekly'
    ? { at: nextWeeklyAt(nowMs, c.weeklyDay, c.weeklyHour), kind: 'weekly' }
    : { at: nextDailyAt(nowMs, c.dailyHour), kind: 'daily' };
}

// ── Astra permission (planning only; never silent, never PAYG) ──────────────

export type AstraRequestKind = 'weekly-plan' | 'overnight-plan' | 'manual';
export type AstraRequestStatus = 'pending' | 'approved' | 'denied' | 'expired';

export interface AstraEstimate {
  model: string;
  calls: number;
  estimatedTokensIn: number;
  estimatedTokensOut: number;
  billing: 'subscription-quota';
  payg: false;
  note: string;
}

export interface AstraRequest {
  id: string;
  kind: AstraRequestKind;
  task: string;
  reason: string;
  estimate: AstraEstimate;
  status: AstraRequestStatus;
  createdAt: string;
  decidedAt: string | null;
  expiresAt: string | null;
}

export const ASTRA_APPROVAL_TTL_MS = 24 * 60 * 60 * 1000;

export function requiresAstraPermission(kind: DevShiftKind | 'planning'): boolean {
  return kind === 'weekly' || kind === 'overnight' || kind === 'planning';
}

export function astraEstimateFor(kind: AstraRequestKind, opts: { hours?: number; maxHops?: number } = {}): AstraEstimate {
  const hours = Math.max(1, Math.min(12, Math.round(Number(opts.hours) || DEFAULT_DEV_CONFIG.overnight.hours)));
  const maxHops = Math.max(1, Math.min(500, Math.round(Number(opts.maxHops) || DEFAULT_DEV_CONFIG.overnight.maxHops)));
  return {
    model: 'openai/gpt-6.3-astra',
    calls: kind === 'weekly-plan' ? 1 : kind === 'overnight-plan' ? 1 : Math.max(1, Math.min(10, maxHops)),
    estimatedTokensIn: kind === 'weekly-plan' ? 24_000 : kind === 'overnight-plan' ? 40_000 : 12_000,
    estimatedTokensOut: kind === 'weekly-plan' ? 3_000 : kind === 'overnight-plan' ? 5_000 : 2_000,
    billing: 'subscription-quota',
    payg: false,
    note: kind === 'weekly-plan'
      ? 'Weekly planning on Astra. Uses your subscription quota; never automatic PAYG.'
      : kind === 'overnight-plan'
        ? `Overnight planning window (${hours}h, up to ${maxHops} hops). Astra plans once; execution stays economical (ECO) and never uses PAYG.`
        : 'Manual Astra planning request. Uses your subscription quota; never automatic PAYG.',
  };
}

export function createAstraRequest(
  input: { kind: AstraRequestKind; task: string; reason?: string; estimate?: Partial<AstraEstimate> },
  nowMs: number = Date.now(),
  id?: string,
): AstraRequest {
  const estimate = { ...astraEstimateFor(input.kind), ...(input.estimate || {}) } as AstraEstimate;
  // Safety invariants: planning never becomes a PAYG purchase.
  estimate.payg = false;
  estimate.billing = 'subscription-quota';
  const safeId = id || `astra-${nowMs}-${Math.abs(hashString(`${input.kind}:${input.task}:${nowMs}`))}`;
  return {
    id: safeId,
    kind: input.kind,
    task: String(input.task || 'OLYMPUS planning').slice(0, 300),
    reason: String(input.reason || '').slice(0, 600),
    estimate,
    status: 'pending',
    createdAt: new Date(nowMs).toISOString(),
    decidedAt: null,
    expiresAt: null,
  };
}

function hashString(value: string): number {
  let h = 0;
  for (let i = 0; i < value.length; i += 1) h = ((h << 5) - h + value.charCodeAt(i)) | 0;
  return h;
}

export function decideAstraRequest(req: AstraRequest, decision: 'approved' | 'denied', nowMs: number = Date.now()): AstraRequest {
  if (decision === 'approved') {
    return {
      ...req,
      status: 'approved',
      decidedAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(nowMs + ASTRA_APPROVAL_TTL_MS).toISOString(),
    };
  }
  return { ...req, status: 'denied', decidedAt: new Date(nowMs).toISOString(), expiresAt: null };
}

export function isAstraApproved(req: AstraRequest | null | undefined, nowMs: number = Date.now()): boolean {
  if (!req || req.status !== 'approved') return false;
  if (!req.expiresAt) return false;
  const expires = Date.parse(req.expiresAt);
  return Number.isFinite(expires) && expires > nowMs;
}

/** Background execution stays ECO/free; only planning requests Astra. */
export function devExecutionPolicy(kind: DevShiftKind): {
  tier: 'ECO';
  allowPayg: false;
  allowBurn: false;
  planningNeedsAstra: boolean;
} {
  return {
    tier: 'ECO',
    allowPayg: false,
    allowBurn: false,
    planningNeedsAstra: requiresAstraPermission(kind),
  };
}

// ── Importance + promotion/updater gate ─────────────────────────────────────

export interface ChangeSummary {
  files: string[];
  commitsAhead: number;
  versionChanged?: boolean;
  changelogChanged?: boolean;
}

const IMPORTANT_PREFIXES = ['src/', 'electron/', 'scripts/', 'public/', 'landing/', 'android/'];
const IMPORTANT_FILES = new Set(['docs/guide.html', 'package.json', 'package-lock.json', 'VERSION']);

export function isImportantChange(change: Partial<ChangeSummary>): boolean {
  const files = Array.isArray(change.files) ? change.files.map((f) => String(f).replace(/\\/g, '/')) : [];
  if (change.versionChanged || change.changelogChanged) return true;
  return files.some((file) => IMPORTANT_FILES.has(file) || IMPORTANT_PREFIXES.some((prefix) => file.startsWith(prefix)));
}

export interface PromotionInput {
  branch: string;
  target?: string | null;
  testsGreen: boolean;
  clean: boolean;
  reviewed?: boolean;
  commitsAhead: number;
  change: Partial<ChangeSummary>;
  updaterChannel?: string;
}

export interface PromotionVerdict {
  ready: boolean;
  canMerge: boolean;
  reason: string;
  notifyOwner: boolean;
  triggerUpdater: boolean;
}

/**
 * `ready` means dev was validated in background and the change is important
 * enough to notify the owner + request the stable updater. `canMerge` adds the
 * reviewed PR gate for dev → main. Nothing here ever bypasses `main`.
 */
export function evaluateDevPromotion(input: PromotionInput): PromotionVerdict {
  const no = (reason: string): PromotionVerdict => ({ ready: false, canMerge: false, reason, notifyOwner: false, triggerUpdater: false });
  const branch = String(input?.branch ?? '').trim();
  if (branch !== DEV_BRANCH) return no('development is tested on dev; main is never changed directly');
  if (input?.testsGreen !== true) return no('dev background tests are not green yet');
  if (input?.clean !== true) return no('dev working tree has uncommitted changes');
  const ahead = Number(input?.commitsAhead) || 0;
  if (ahead <= 0) return no('no new commits ahead of main');
  if (input?.change?.commitsAhead != null && Number(input.change.commitsAhead) <= 0) return no('no new commits ahead of main');
  if (!isImportantChange(input?.change || {})) return no('only important changes notify the owner and request the updater');
  const channel = input?.updaterChannel == null ? 'stable-channel' : String(input.updaterChannel);
  if (channel !== 'stable-channel') return no('the updater only consumes the stable channel');
  const target = input?.target == null ? STABLE_BRANCH : String(input.target);
  const reviewed = input?.reviewed === true;
  const canMerge = target === STABLE_BRANCH && reviewed;
  return {
    ready: true,
    canMerge,
    reason: canMerge
      ? 'dev tested in background, important change, reviewed dev → main PR gate satisfied'
      : 'dev tested in background; important change ready to notify the owner (reviewed dev → main PR still required)',
    notifyOwner: true,
    triggerUpdater: true,
  };
}

export function devReadyMessage(input: { version: string; commit: string }, lang = 'en'): { title: string; body: string } {
  const version = String(input?.version || '').trim() || '?';
  const commit = String(input?.commit || '').trim().slice(0, 12) || '?';
  if (/^pt/i.test(String(lang || ''))) {
    return {
      title: 'OLYMPUS dev validado',
      body: `v${version} · ${commit} passou nos testes em background — pronto para o updater estável.`,
    };
  }
  return {
    title: 'OLYMPUS dev validated',
    body: `v${version} · ${commit} passed background tests — ready for the stable updater.`,
  };
}

export function astraPermissionMessage(input: { kind: AstraRequestKind; task?: string }, lang = 'en'): { title: string; body: string } {
  const pt = /^pt/i.test(String(lang || ''));
  const what = input.kind === 'weekly-plan' ? (pt ? 'planejamento semanal' : 'weekly planning')
    : input.kind === 'overnight-plan' ? (pt ? 'planejamento da atualização grande' : 'big-update planning')
      : (pt ? 'planejamento' : 'planning');
  return {
    title: pt ? 'OLYMPUS — permissão para Astra' : 'OLYMPUS — Astra permission needed',
    body: pt
      ? `${what}: o Astra precisa da sua autorização (estimativa de gasto na assinatura, sem PAYG).`
      : `${what}: Astra needs your permission (subscription spend estimate, no PAYG).`,
  };
}

export interface DevUpdaterRequest {
  schema: typeof DEV_UPDATER_REQUEST_SCHEMA;
  requestedAt: string;
  version: string;
  commit: string;
  channel: 'stable';
  action: 'check';
  autoInstall: false;
}

export function updaterRequestFor(input: { version: string; commit: string }, nowMs: number = Date.now()): DevUpdaterRequest {
  return {
    schema: DEV_UPDATER_REQUEST_SCHEMA,
    requestedAt: new Date(nowMs).toISOString(),
    version: String(input?.version || '').trim(),
    commit: String(input?.commit || '').trim().slice(0, 40),
    channel: 'stable',
    action: 'check',
    autoInstall: false,
  };
}

/** Summary returned to the UI/API (never contains private paths). */
export function devWorkflowPolicy() {
  return {
    schema: DEV_WORKFLOW_SCHEMA,
    projectSlug: DEV_PROJECT_SLUG,
    ownerOnly: true,
    branch: DEV_BRANCH,
    stableBranch: STABLE_BRANCH,
    flow: 'dev->main',
    reviewRequired: true,
    pullRequestRequired: true,
    backgroundTestsRequired: true,
    importantOnly: true,
    economy: 'ECO (no PAYG, no BURN)',
    planning: 'Astra requires owner permission with a spend estimate',
    updater: 'stable channel only; notify owner when dev is validated',
    scope: 'olympus project only',
  };
}
