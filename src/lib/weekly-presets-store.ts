/**
 * weekly-presets-store.ts — v0.2.11: evidence reader + weekly cache for the
 * dynamic ECO/MODERATE/BURN presets.
 *
 * Evidence sources:
 *   - BenchLM.ai snapshot inside docs/guide.html DTA.models (score/rank for
 *     GPT-6.2 Sol and GPT-6.3 Astra);
 *   - Mission Community radar data/community-radar.json (weekly) + optional
 *     mission-community-evidence.json signals;
 *   - free-lane seed data/free-lanes.json + prices/free-radar.json counts.
 *
 * The cache (<OLYMPUS_HOME>/weekly-presets.json, 0600) is reused only while
 * the ISO week and evidence digest are unchanged; a new week or changed
 * evidence recomputes automatically.
 *
 * Server-only. License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { readFreeLanes } from './free-lanes-store';
import { readFreeRadar } from './free-api-radar-store';
import { resolveRuntimeRoot } from './runtime-root';
import {
  buildWeeklyPresets,
  isoWeekKey,
  type BenchlmModelEvidence,
  type WeeklyEvidence,
  type WeeklyPresetsDocument,
} from './weekly-presets';

export const WEEKLY_PRESETS_CACHE_SCHEMA = 'olympus.weekly-presets-cache/1';

function homeBase(home?: string): string {
  return home || process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}
function rootBase(root?: string): string {
  return resolveRuntimeRoot(path.join('docs', 'guide.html'), root);
}
export function weeklyPresetsCacheFile(home?: string): string {
  return path.join(homeBase(home), 'weekly-presets.json');
}

function extractDataBlock(html: string): string | null {
  const start = html.indexOf('var DTA=');
  if (start < 0) return null;
  const open = html.indexOf('{', start);
  if (open < 0) return null;
  let depth = 0;
  let quote: string | null = null;
  let escaped = false;
  for (let i = open; i < html.length; i += 1) {
    const ch = html[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return html.slice(open, i + 1);
    }
  }
  return null;
}

function readGuideDta(root: string): any | null {
  try {
    const html = fs.readFileSync(path.join(root, 'docs', 'guide.html'), 'utf-8');
    const block = extractDataBlock(html);
    if (!block) return null;
    return vm.runInNewContext(`(${block})`, Object.create(null), { timeout: 1000 });
  } catch {
    return null;
  }
}

function modelEvidence(models: any[], nameRe: RegExp): BenchlmModelEvidence | null {
  for (const row of models) {
    if (!Array.isArray(row)) continue;
    const name = String(row[1] ?? '');
    if (!nameRe.test(name)) continue;
    const rank = Number(row[0]);
    const score = Number(row[4]);
    if (!Number.isFinite(rank) || !Number.isFinite(score)) continue;
    return { rank, name, vendor: String(row[2] ?? ''), license: String(row[3] ?? ''), score };
  }
  return null;
}

function benchlmEvidence(root: string): WeeklyEvidence['benchlm'] {
  const dta = readGuideDta(root);
  const models = Array.isArray(dta?.models) ? dta.models : [];
  if (models.length === 0) {
    return {
      ok: false, source: 'docs/guide.html DTA.models (BenchLM snapshot)', models: 0,
      sol: null, astra: null,
      note: 'BenchLM snapshot unavailable in docs/guide.html; presets fall back to curated defaults (SEED).',
    };
  }
  const sol = modelEvidence(models, /^GPT-6\.2 Sol$/i);
  const astra = modelEvidence(models, /^GPT-6\.3 Astra$/i);
  return {
    ok: Boolean(sol || astra),
    source: 'docs/guide.html DTA.models (BenchLM snapshot)',
    models: models.length,
    sol,
    astra,
    note: `BenchLM snapshot: ${models.length} models; Sol 6.2 ${sol ? `#${sol.rank} (${sol.score})` : 'missing'}; Astra 6.3 ${astra ? `#${astra.rank} (${astra.score})` : 'missing'}.`,
  };
}

function communityEvidence(root: string, home: string): WeeklyEvidence['community'] {
  let radar: any = null;
  try { radar = JSON.parse(fs.readFileSync(path.join(root, 'data', 'community-radar.json'), 'utf-8')); } catch { radar = null; }
  const entries: any[] = Array.isArray(radar?.entries) ? radar.entries : [];
  const categories: string[] = [...new Set<string>(entries.map((e: any) => String(e?.category || '')).filter(Boolean))].sort();
  let missionSignals = 0;
  const signalsFile = path.join(home, 'mission-community-evidence.json');
  try {
    const sig = JSON.parse(fs.readFileSync(signalsFile, 'utf-8'));
    if (Array.isArray(sig?.models)) missionSignals = sig.models.length;
    else if (sig?.models && typeof sig.models === 'object') missionSignals = Object.keys(sig.models).length;
    else if (Array.isArray(sig?.signals)) missionSignals = sig.signals.length;
  } catch { /* optional evidence */ }
  return {
    ok: entries.length > 0,
    source: 'data/community-radar.json + mission-community-evidence.json',
    week: typeof radar?.week === 'string' ? radar.week : null,
    entries: entries.length,
    categories,
    missionSignals,
    note: entries.length > 0
      ? `Community radar ${radar?.week || 'current'}: ${entries.length} entries across ${categories.length} categories; ${missionSignals} mission evidence signal(s).`
      : 'Community radar unavailable; presets use BenchLM + curated defaults.',
  };
}

function freeLaneEvidence(root: string, now: number): WeeklyEvidence['freeLanes'] {
  const lanes = readFreeLanes(root).doc?.lanes ?? [];
  const radar = readFreeRadar(root).doc?.entries ?? [];
  let fresh = 0;
  let canaryPassed = 0;
  let trainingFree = 0;
  for (const lane of lanes) {
    const checked = Date.parse(lane.checkedAt);
    const expires = Date.parse(lane.expiresAt);
    if (Number.isFinite(checked) && Number.isFinite(expires) && checked <= now && now <= expires && now - checked <= 7 * 86_400_000) fresh += 1;
    if (lane.canary.status === 'passed' || lane.canary.status === 'shadow') canaryPassed += 1;
    if (lane.training === 'no') trainingFree += 1;
  }
  return {
    total: lanes.length,
    fresh,
    canaryPassed,
    trainingFree,
    radar: radar.length,
    note: `${lanes.length} seeded free lanes (${fresh} fresh, ${canaryPassed} canary passed/shadow, ${trainingFree} training-free); ${radar.length} free-radar entry(ies).`,
  };
}

function evidenceDigest(root: string, home: string): string {
  const files = [
    path.join(root, 'docs', 'guide.html'),
    path.join(root, 'data', 'community-radar.json'),
    path.join(root, 'data', 'free-lanes.json'),
    path.join(root, 'prices', 'free-radar.json'),
    path.join(home, 'mission-community-evidence.json'),
  ];
  const hash = crypto.createHash('sha256');
  for (const file of files) {
    hash.update(file);
    try {
      const stat = fs.statSync(file);
      hash.update(`${stat.size}:${Math.round(stat.mtimeMs)}`);
    } catch {
      hash.update('missing');
    }
  }
  return hash.digest('hex');
}

export interface ReadWeeklyPresetsOptions {
  root?: string;
  home?: string;
  now?: number;
  refresh?: boolean;
}

export function readWeeklyPresets(opts: ReadWeeklyPresetsOptions = {}): WeeklyPresetsDocument {
  const root = rootBase(opts.root);
  const home = homeBase(opts.home);
  const now = opts.now ?? Date.now();
  const week = isoWeekKey(now);
  const digest = evidenceDigest(root, home);
  const cacheFile = weeklyPresetsCacheFile(home);
  if (!opts.refresh) {
    try {
      const cached = JSON.parse(fs.readFileSync(cacheFile, 'utf-8'));
      if (cached?.schema === WEEKLY_PRESETS_CACHE_SCHEMA && cached?.digest === digest
        && cached?.doc?.schema === 'olympus.weekly-presets/1' && cached?.doc?.week === week) {
        return cached.doc as WeeklyPresetsDocument;
      }
    } catch { /* recompute */ }
  }
  const evidence: WeeklyEvidence = {
    week,
    generatedAt: new Date(now).toISOString(),
    benchlm: benchlmEvidence(root),
    community: communityEvidence(root, home),
    freeLanes: freeLaneEvidence(root, now),
    confidence: 'SOURCE',
  };
  const doc = buildWeeklyPresets(evidence, now);
  try {
    fs.mkdirSync(home, { recursive: true, mode: 0o700 });
    const tmp = `${cacheFile}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ schema: WEEKLY_PRESETS_CACHE_SCHEMA, digest, doc }, null, 2) + '\n', { mode: 0o600 });
    fs.renameSync(tmp, cacheFile);
  } catch { /* cache is best effort; the computed doc is still valid */ }
  return doc;
}
