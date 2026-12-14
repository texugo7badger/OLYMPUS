#!/usr/bin/env node
/**
 * lane-audit.mjs — v0.1.41 (F0): 0 assigned lanes outside the live catalogue.
 *
 * The catalogue is a dated snapshot (`scripts/f0-lane-catalogue.json`) taken
 * from `opencode models`, so the gate is deterministic in CI and never calls
 * the network or the provider at check time. Refresh it explicitly:
 *
 *   node scripts/lane-audit.mjs --write-catalogue
 *
 * Blocking: a lane the current `opencode.json` assigns and the catalogue does
 * not carry, or an assigned lane `lane-health.json` marks dead (quota /
 * no-route / auth). Warnings: a strategy-only lane absent from the catalogue
 * (apply-time L4 catches it), an aging catalogue, and transient health states.
 *
 * Usage: node scripts/lane-audit.mjs [--json] [--write-catalogue]
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');
const json = process.argv.includes('--json');
const bin = path.join(ROOT, 'node_modules', '.bin', 'opencode');
const SNAPSHOT = path.join(ROOT, 'scripts', 'f0-lane-catalogue.json');

const DEAD = new Set(['quota', 'no-route', 'auth']);

function collectAssigned() {
  const cfg = JSON.parse(read('opencode.json'));
  const ids = new Set();
  if (typeof cfg.model === 'string') ids.add(cfg.model);
  if (typeof cfg.small_model === 'string') ids.add(cfg.small_model);
  for (const agent of Object.values(cfg.agent || {})) {
    if (agent && typeof agent.model === 'string') ids.add(agent.model);
  }
  for (const [provider, block] of Object.entries(cfg.provider || {})) {
    for (const model of Object.keys(block?.models || {})) {
      if (model.includes('/')) ids.add(`${provider}/${model}`);
    }
  }
  return [...ids].sort();
}

function collectStrategyRefs() {
  const files = ['src/lib/model-strategies.ts', 'scripts/apply-strategy.js'];
  const refs = new Set();
  for (const file of files) {
    if (!existsSync(path.join(ROOT, file))) continue;
    const body = read(file);
    for (const m of body.matchAll(/['"]([a-z0-9-]+\/[A-Za-z0-9._:-]+)['"]/g)) {
      if (m[1].startsWith('opencode-go/')) refs.add(m[1]);
    }
  }
  return [...refs].sort();
}

function writeCatalogue() {
  if (!existsSync(bin)) throw new Error(`opencode binary missing at ${bin}`);
  const out = execFileSync(bin, ['models'], { encoding: 'utf8', timeout: 120_000 });
  const ids = [...new Set(out.split('\n').map((l) => l.trim()).filter(Boolean))].sort();
  let version = 'unknown';
  try { version = execFileSync(bin, ['--version'], { encoding: 'utf8', timeout: 30_000 }).trim(); } catch { /* optional */ }
  const snapshot = {
    fetched_at: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
    source: 'opencode models',
    opencode_version: version,
    ids,
  };
  writeFileSync(SNAPSHOT, `${JSON.stringify(snapshot, null, 2)}\n`);
  console.log(`lane-catalogue written — ${ids.length} ids · ${version}`);
}

function laneHealth() {
  const file = path.join(os.homedir(), '.olympus', 'lane-health.json');
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return { lanes: {} }; }
}

function main() {
  if (process.argv.includes('--write-catalogue')) { writeCatalogue(); return; }
  if (!existsSync(SNAPSHOT)) throw new Error('scripts/f0-lane-catalogue.json is missing — run: node scripts/lane-audit.mjs --write-catalogue');
  const snapshot = JSON.parse(readFileSync(SNAPSHOT, 'utf8'));
  const catalogue = new Set(snapshot.ids || []);
  const assigned = collectAssigned();
  const refs = collectStrategyRefs();
  const health = laneHealth().lanes || {};
  const now = Date.now();

  const problems = [];
  const warnings = [];
  const assignedMissing = assigned.filter((id) => !catalogue.has(id));
  for (const id of assignedMissing) problems.push(`assigned lane not in ${snapshot.opencode_version || 'the'} catalogue: ${id}`);
  const assignedDead = [];
  for (const id of assigned) {
    const entry = health[id];
    if (!entry) continue;
    const live = entry.status === 'alive';
    const expired = !entry.retryUntil || entry.retryUntil <= now;
    if (!live && DEAD.has(entry.status) && !expired) {
      assignedDead.push(id);
      problems.push(`assigned lane marked ${entry.status}: ${id}${entry.error ? ` — ${entry.error}` : ''}`);
    } else if (!live && ['rate-limit', 'timeout', 'slow', 'unknown'].includes(entry.status)) {
      warnings.push(`assigned lane transient ${entry.status}: ${id}`);
    }
  }

  // Documented strategy-only lanes (GO-only probes missing from the local
  // catalogue snapshot) are not a warning. A documented id that disappears
  // from the strategies is stale and DOES warn.
  const documented = new Map((snapshot.strategy_only || []).map((x) => [x.id, x]));
  const strategyOnlyMissing = refs.filter((id) => !catalogue.has(id) && !assigned.includes(id) && !documented.has(id));
  for (const id of strategyOnlyMissing) warnings.push(`strategy-only lane not in the catalogue: ${id}`);
  for (const id of documented.keys()) {
    if (!refs.includes(id)) warnings.push(`documented strategy-only lane is no longer referenced: ${id}`);
    if (catalogue.has(id)) warnings.push(`documented strategy-only lane is now in the catalogue — remove the note: ${id}`);
  }

  const ageDays = (now - Date.parse(snapshot.fetched_at || 0)) / 86_400_000;
  if (Number.isFinite(ageDays) && ageDays > 30) warnings.push(`catalogue snapshot is ${ageDays.toFixed(0)} days old — refresh it`);

  const summary = {
    ok: problems.length === 0,
    opencode_version: snapshot.opencode_version || 'unknown',
    catalogue: { fetched_at: snapshot.fetched_at, ids: catalogue.size },
    assigned: { total: assigned.length, missing: assignedMissing.length, dead: assignedDead.length },
    strategy_refs: { total: refs.length, missing: strategyOnlyMissing.length, documented: documented.size, ids: strategyOnlyMissing },
    problems,
    warnings,
  };
  if (json) console.log(JSON.stringify(summary, null, 2));
  else {
    console.log(`lane-audit — ${summary.catalogue.ids} catalogue ids (${summary.opencode_version}, ${summary.catalogue.fetched_at}) · ${summary.assigned.total} assigned`);
    for (const w of warnings) console.log(`WARN  ${w}`);
    for (const p of problems) console.error(`FAIL  ${p}`);
    console.log(problems.length ? `lane-audit FAILED — ${problems.length} problem(s)` : 'lane-audit PASS — every assigned lane is in the catalogue and alive');
  }
  process.exit(problems.length ? 1 : 0);
}

try { main(); } catch (error) { console.error(`lane-audit FAIL — ${error.message}`); process.exit(1); }
