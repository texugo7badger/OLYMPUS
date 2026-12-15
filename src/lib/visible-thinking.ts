/**
 * visible-thinking.ts — v0.1.52: the per-stage narrative, seven blocks.
 *
 * This is NOT hidden chain-of-thought and NOT the old three-level disclosure
 * control. It is a deterministic projection of OLYMPUS' own stage events:
 * every block says what the machine is doing, in one readable paragraph, and
 * Advanced reveals the safe detail rows. Simple is the default.
 *
 * Pure TypeScript (no fs/network/clock/random; `now` is injected) so the
 * browser panel, the server reader and the suite share one rule.
 *
 * Safety: events pass through an allowlist (stage/status/summary/detail/tags
 * plus routing ids). Prompts, reasoning, provider payloads and credentials
 * are never part of the wire shape.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

export const VISIBLE_THINKING_SCHEMA = 'olympus.visible-thinking/1';

export type VisibleStage = 'intent' | 'plan' | 'budget' | 'route' | 'work' | 'verify' | 'outcome';
export type VisibleStatus = 'pending' | 'active' | 'done' | 'blocked';
export type VisibleMode = 'simple' | 'advanced';
export type VisibleTag = 'MEASURED' | 'SOURCE' | 'DESIGN-MATH' | 'POLICY' | 'ESTIMATE';

export const VISIBLE_STAGES: readonly VisibleStage[] = [
  'intent',
  'plan',
  'budget',
  'route',
  'work',
  'verify',
  'outcome',
] as const;

export const VISIBLE_STAGE_LABELS: Record<VisibleStage, string> = {
  intent: 'Intent',
  plan: 'Plan',
  budget: 'Budget',
  route: 'Route',
  work: 'Work',
  verify: 'Verify',
  outcome: 'Outcome',
};

const PENDING_PARAGRAPHS: Record<VisibleStage, string> = {
  intent: 'No classification recorded.',
  plan: 'No plan recorded.',
  budget: 'No token ceiling recorded.',
  route: 'No route recorded.',
  work: 'No work recorded.',
  verify: 'No verification result recorded.',
  outcome: 'No outcome recorded.',
};

const ALLOWED_TAGS = new Set<VisibleTag>(['MEASURED', 'SOURCE', 'DESIGN-MATH', 'POLICY', 'ESTIMATE']);
const STAGE_SET = new Set<VisibleStage>(VISIBLE_STAGES);
const STATUS_SET = new Set<VisibleStatus>(['pending', 'active', 'done', 'blocked']);

export interface VisibleEventInput {
  stage: VisibleStage;
  ts?: string;
  status?: VisibleStatus;
  summary: string;
  detail?: string[];
  tags?: string[];
  project?: string | null;
  turnId?: string | null;
  campaignId?: string | null;
  hop?: string | null;
  god?: string | null;
}

export interface VisibleEvent {
  schema: typeof VISIBLE_THINKING_SCHEMA;
  stage: VisibleStage;
  ts: string;
  status: VisibleStatus;
  summary: string;
  detail: string[];
  tags: VisibleTag[];
  project: string | null;
  turnId: string | null;
  campaignId: string | null;
  hop: string | null;
  god: string | null;
}

export interface VisibleThinkingBlock {
  id: VisibleStage;
  index: number;
  label: string;
  status: VisibleStatus;
  paragraph: string;
  details: string[];
  detailsVisible: boolean;
  evidenceTags: VisibleTag[];
  updatedAt: string | null;
  eventCount: number;
}

export interface VisibleThinking {
  schema: typeof VISIBLE_THINKING_SCHEMA;
  mode: VisibleMode;
  generatedAt: string;
  blockCount: number;
  currentStage: VisibleStage | null;
  counts: { done: number; active: number; blocked: number; pending: number };
  summary: string;
  blocks: VisibleThinkingBlock[];
  evidenceTags: VisibleTag[];
}

export interface VisibleThinkingOptions {
  mode?: VisibleMode | string;
  now?: number;
  project?: string | null;
  campaignId?: string | null;
}

function cleanString(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const s = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return s ? s.slice(0, max) : null;
}

function cleanIso(value: unknown, fallback?: string): string | null {
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    if (Number.isFinite(ms)) return new Date(ms).toISOString();
  }
  return fallback ?? null;
}

function cleanTags(value: unknown): VisibleTag[] {
  if (!Array.isArray(value)) return [];
  const out: VisibleTag[] = [];
  for (const raw of value) {
    const tag = String(raw ?? '').trim().toUpperCase() as VisibleTag;
    if (ALLOWED_TAGS.has(tag) && !out.includes(tag)) out.push(tag);
  }
  return out;
}

/** Normalize one event onto the safe wire shape. Unknown stages are dropped. */
export function normalizeVisibleEvent(input: VisibleEventInput, now = 0): VisibleEvent | null {
  if (!input || !STAGE_SET.has(input.stage)) return null;
  const summary = cleanString(input.summary, 280);
  if (!summary) return null;
  const ts = cleanIso(input.ts, new Date(now).toISOString()) as string;
  const status = STATUS_SET.has(input.status as VisibleStatus) ? (input.status as VisibleStatus) : 'done';
  const detail = Array.isArray(input.detail)
    ? input.detail.map((d) => cleanString(d, 240)).filter((d): d is string => Boolean(d)).slice(0, 8)
    : [];
  return {
    schema: VISIBLE_THINKING_SCHEMA,
    stage: input.stage,
    ts,
    status,
    summary,
    detail,
    tags: cleanTags(input.tags),
    project: cleanString(input.project, 128),
    turnId: cleanString(input.turnId, 120),
    campaignId: cleanString(input.campaignId, 120),
    hop: cleanString(input.hop, 120),
    god: cleanString(input.god, 80),
  };
}

function modeOf(value: unknown): VisibleMode {
  return value === 'advanced' ? 'advanced' : 'simple';
}

/**
 * Build the 7-block narrative. Simple hides the detail rows; Advanced shows
 * them. Both modes always return exactly seven blocks, honest pending copy
 * and the real status.
 */
export function buildVisibleThinking(events: VisibleEventInput[], opts: VisibleThinkingOptions = {}): VisibleThinking {
  const mode = modeOf(opts.mode);
  const now = typeof opts.now === 'number' && Number.isFinite(opts.now) ? opts.now : 0;
  const list: VisibleEvent[] = [];
  for (const raw of Array.isArray(events) ? events : []) {
    const ev = normalizeVisibleEvent(raw, now);
    if (!ev) continue;
    if (opts.project && ev.project !== opts.project) continue;
    if (opts.campaignId && ev.campaignId !== opts.campaignId) continue;
    list.push(ev);
  }
  list.sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));

  const byStage = new Map<VisibleStage, VisibleEvent[]>();
  for (const ev of list) {
    const bucket = byStage.get(ev.stage) ?? [];
    bucket.push(ev);
    byStage.set(ev.stage, bucket);
  }

  const blocks: VisibleThinkingBlock[] = VISIBLE_STAGES.map((stage, i) => {
    const rows = byStage.get(stage) ?? [];
    const latest = rows[rows.length - 1] ?? null;
    const detailRows = latest
      ? [...rows.slice(0, -1).slice(-3).map((r) => r.summary), ...latest.detail].slice(0, 8)
      : [];
    return {
      id: stage,
      index: i + 1,
      label: VISIBLE_STAGE_LABELS[stage],
      status: latest?.status ?? 'pending',
      paragraph: latest?.summary ?? PENDING_PARAGRAPHS[stage],
      details: mode === 'advanced' ? detailRows : [],
      detailsVisible: mode === 'advanced' && detailRows.length > 0,
      evidenceTags: latest?.tags ?? [],
      updatedAt: latest?.ts ?? null,
      eventCount: rows.length,
    };
  });

  const counts = {
    done: blocks.filter((b) => b.status === 'done').length,
    active: blocks.filter((b) => b.status === 'active').length,
    blocked: blocks.filter((b) => b.status === 'blocked').length,
    pending: blocks.filter((b) => b.status === 'pending').length,
  };
  const active = [...blocks].reverse().find((b) => b.status === 'active');
  const blocked = [...blocks].reverse().find((b) => b.status === 'blocked');
  const latest = list.at(-1);
  const currentStage = blocked?.id ?? active?.id ?? latest?.stage ?? null;
  const evidenceTags: VisibleTag[] = [];
  for (const block of blocks) for (const tag of block.evidenceTags) if (!evidenceTags.includes(tag)) evidenceTags.push(tag);
  const summary = currentStage
    ? `${VISIBLE_STAGE_LABELS[currentStage]} · ${blocks.find(b => b.id === currentStage)?.status}`
    : 'Waiting for the first stage';

  return {
    schema: VISIBLE_THINKING_SCHEMA,
    mode,
    generatedAt: new Date(now).toISOString(),
    blockCount: blocks.length,
    currentStage,
    counts,
    summary,
    blocks,
    evidenceTags,
  };
}

/** The current block, or null before the first stage. */
export function currentVisibleBlock(thinking: VisibleThinking): VisibleThinkingBlock | null {
  return thinking.currentStage ? thinking.blocks.find((b) => b.id === thinking.currentStage) ?? null : null;
}

/** One-line terminal rendering; safe to log (no prompts/reasoning). */
export function formatVisibleThinking(thinking: VisibleThinking): string {
  const current = currentVisibleBlock(thinking);
  return current ? `${current.index}/7 ${current.label}: ${current.paragraph}` : thinking.summary;
}
