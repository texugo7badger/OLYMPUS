/**
 * free-api-radar.ts — pure evaluation of the dynamic free-API/CLI radar.
 *
 * Provider pricing, availability and data-training terms change constantly.
 * Every entry carries provenance, a checkedAt timestamp, a confidence tag,
 * a max age and an expiry. Free lanes are allowed only while fresh and never
 * hide a training-on-data warning.
 *
 * Pure module — safe for client and server callers.
 * License: AGPL-3.0-or-later.
 */
export const FREE_RADAR_SCHEMA = 'olympus.free-radar/1';

export type RadarConfidence = 'VERIFIED' | 'SOURCE' | 'SEED';
export type RadarPriceStatus = 'free' | 'free-tier' | 'paid';

export interface FreeRadarEntry {
  id: string;
  provider: string;
  lane: string;
  kind: 'api' | 'cli';
  priceStatus: RadarPriceStatus;
  /** Explicit boolean: the radar must never hide whether prompts may train a provider. */
  trainingOnData: boolean;
  dataPolicy: string;
  provenanceUrl: string;
  checkedAt: string;
  confidence: RadarConfidence;
  maxAgeDays: number;
  expiresAt: string;
}

export interface FreeRadarDocument {
  schema: typeof FREE_RADAR_SCHEMA;
  version: 1;
  updatedAt: string;
  notice: string;
  entries: FreeRadarEntry[];
}

export interface FreeRadarAssessment {
  lane: string;
  found: boolean;
  status: 'fresh' | 'stale' | 'expired' | 'not-free' | 'missing';
  usable: boolean;
  reason: string;
  entry: FreeRadarEntry | null;
  confidence: RadarConfidence | null;
  ageMs: number | null;
  trainingWarning: string | null;
}

const CONFIDENCE = new Set<RadarConfidence>(['VERIFIED', 'SOURCE', 'SEED']);
const PRICE = new Set<RadarPriceStatus>(['free', 'free-tier', 'paid']);

function validIso(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

export function validateFreeRadar(input: unknown): string[] {
  const problems: string[] = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) return ['radar must be a JSON object'];
  const doc = input as Partial<FreeRadarDocument>;
  if (doc.schema !== FREE_RADAR_SCHEMA) problems.push(`schema must be ${FREE_RADAR_SCHEMA}`);
  if (doc.version !== 1) problems.push('version must be 1');
  if (!validIso(doc.updatedAt)) problems.push('updatedAt must be an ISO timestamp');
  if (typeof doc.notice !== 'string' || !doc.notice.trim()) problems.push('notice must explain the changing landscape');
  if (!Array.isArray(doc.entries)) return [...problems, 'entries must be an array'];
  if (doc.entries.length > 200) problems.push('entries must carry at most 200 lanes');
  const ids = new Set<string>();
  const lanes = new Set<string>();
  for (const [index, raw] of doc.entries.entries()) {
    const e = raw as Partial<FreeRadarEntry> | null;
    const where = `entry[${index}]`;
    if (!e || typeof e !== 'object' || Array.isArray(e)) { problems.push(`${where} must be an object`); continue; }
    if (typeof e.id !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,79}$/.test(e.id)) problems.push(`${where}.id invalid`);
    else if (ids.has(e.id)) problems.push(`${where}.id duplicated`);
    else ids.add(e.id);
    if (typeof e.provider !== 'string' || !e.provider.trim()) problems.push(`${where}.provider required`);
    if (typeof e.lane !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]*(?:\/[A-Za-z0-9][A-Za-z0-9._:+-]*)+$/.test(e.lane)) problems.push(`${where}.lane invalid`);
    else if (lanes.has(e.lane)) problems.push(`${where}.lane duplicated`);
    else lanes.add(e.lane);
    if (e.kind !== 'api' && e.kind !== 'cli') problems.push(`${where}.kind must be api or cli`);
    if (!PRICE.has(e.priceStatus as RadarPriceStatus)) problems.push(`${where}.priceStatus invalid`);
    if (typeof e.trainingOnData !== 'boolean') problems.push(`${where}.trainingOnData must be an explicit boolean`);
    if (typeof e.dataPolicy !== 'string' || !e.dataPolicy.trim()) problems.push(`${where}.dataPolicy required`);
    if (typeof e.provenanceUrl !== 'string' || !/^https:\/\//.test(e.provenanceUrl)) problems.push(`${where}.provenanceUrl must be https`);
    if (!validIso(e.checkedAt)) problems.push(`${where}.checkedAt must be an ISO timestamp`);
    if (!CONFIDENCE.has(e.confidence as RadarConfidence)) problems.push(`${where}.confidence invalid`);
    if (typeof e.maxAgeDays !== 'number' || !Number.isFinite(e.maxAgeDays) || e.maxAgeDays <= 0 || e.maxAgeDays > 365) problems.push(`${where}.maxAgeDays invalid`);
    if (!validIso(e.expiresAt)) problems.push(`${where}.expiresAt must be an ISO timestamp`);
  }
  return problems;
}

export function findRadarEntry(entries: readonly FreeRadarEntry[], lane: string): FreeRadarEntry | null {
  const key = String(lane || '').trim();
  if (!key) return null;
  return entries.find((entry) => entry.lane === key || entry.id === key) ?? null;
}

export function trainingWarningFor(entry: FreeRadarEntry): string | null {
  if (entry.trainingOnData !== true) return null;
  return `Data-training warning: ${entry.provider} lane ${entry.lane} may use prompts for training — do not send private vault data, credentials or customer code. ${entry.dataPolicy} Source: ${entry.provenanceUrl} (checked ${entry.checkedAt}, ${entry.confidence}).`;
}

export function assessFreeRadarLane(entries: readonly FreeRadarEntry[], lane: string, now: number): FreeRadarAssessment {
  const entry = findRadarEntry(entries, lane);
  if (!entry) {
    return { lane, found: false, status: 'missing', usable: false, reason: 'free-lane-unlisted', entry: null, confidence: null, ageMs: null, trainingWarning: null };
  }
  const warning = trainingWarningFor(entry);
  const checkedMs = Date.parse(entry.checkedAt);
  const expiresMs = Date.parse(entry.expiresAt);
  const ageMs = Number.isFinite(checkedMs) ? now - checkedMs : null;
  const base = { lane, found: true, entry, confidence: entry.confidence, ageMs, trainingWarning: warning };
  if (entry.priceStatus === 'paid') {
    return { ...base, status: 'not-free', usable: false, reason: 'lane-not-free' };
  }
  if (!Number.isFinite(expiresMs) || now > expiresMs) {
    return { ...base, status: 'expired', usable: false, reason: 'free-lane-expired' };
  }
  const maxAgeMs = entry.maxAgeDays * 86_400_000;
  if (!Number.isFinite(checkedMs) || checkedMs > now || ageMs === null || ageMs > maxAgeMs) {
    return { ...base, status: 'stale', usable: false, reason: 'free-lane-stale' };
  }
  return { ...base, status: 'fresh', usable: true, reason: entry.trainingOnData ? 'free-lane-fresh-with-training-warning' : 'free-lane-fresh' };
}

export function radarSummary(entries: readonly FreeRadarEntry[], now: number): {
  total: number; fresh: number; stale: number; expired: number; trainingWarnings: number;
  lanes: Array<{ id: string; lane: string; status: FreeRadarAssessment['status']; confidence: RadarConfidence }>;
} {
  const lanes = entries.map((entry) => {
    const a = assessFreeRadarLane(entries, entry.lane, now);
    return { id: entry.id, lane: entry.lane, status: a.status, confidence: entry.confidence };
  });
  return {
    total: entries.length,
    fresh: lanes.filter((l) => l.status === 'fresh').length,
    stale: lanes.filter((l) => l.status === 'stale').length,
    expired: lanes.filter((l) => l.status === 'expired').length,
    trainingWarnings: entries.filter((entry) => entry.trainingOnData === true).length,
    lanes,
  };
}
