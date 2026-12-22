#!/usr/bin/env node
/**
 * policy-check.mjs — v0.1.48: deterministic policy + builds gate.
 *
 * Validates olympus.json and every builds/*.json against the versioned
 * schemas, checks the 3-mode surface and BURN guard invariants, and prints
 * the reproducible policy/builds hashes (same canonical JSON algorithm as
 * src/lib/policy.ts, recorded in ~/.olympus/go-plan.json at runtime).
 *
 * Usage: node scripts/policy-check.mjs [--json]
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const json = process.argv.includes('--json');
const POLICY_SCHEMA = 'olympus.policy/1';
const POLICY_VERSION = 1;
const BUILD_SCHEMA = 'olympus.build/1';
const BUILD_VERSION = 1;
const MODES = [
  { key: 'eco', id: 'go-eco', label: 'ECO' },
  { key: 'balanced', id: 'go-balanced', label: 'MODERATE' },
  { key: 'burn', id: 'go-ultra', label: 'BURN' },
];
const STRATEGY_IDS = new Set(MODES.map((m) => m.id));
const ALIASES = {
  eco: 'go-eco', 'go-eco': 'go-eco', 'go-budget': 'go-eco', budget: 'go-eco',
  balanced: 'go-balanced', moderate: 'go-balanced', 'go-moderate': 'go-balanced', 'go-balanced': 'go-balanced', 'go-quality': 'go-balanced', 'go-max-quality': 'go-balanced', quality: 'go-balanced',
  burn: 'go-ultra', 'go-burn': 'go-ultra', 'go-ultra': 'go-ultra', ultra: 'go-ultra',
};
const SUBSCRIPTIONS = new Set(['go', 'go_plus', 'chatgpt_plus', 'zen', 'local']);
const BUILD_KEYS = new Set(['schema', 'version', 'id', 'name', 'base', 'strategy', 'requires', 'clean', 'agents', 'mcp', 'skills', 'instincts', 'optIn', 'note']);

const sha256 = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}

const problems = [];
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf-8'));
const readme = (m) => problems.push(m);

let policy = null;
try { policy = readJson(path.join(ROOT, 'olympus.json')); } catch (e) { readme(`olympus.json invalid: ${e.message}`); }

if (policy) {
  if (policy.schema !== POLICY_SCHEMA) readme(`policy schema must be ${POLICY_SCHEMA}`);
  if (policy.version !== POLICY_VERSION) readme(`policy version must be ${POLICY_VERSION}`);
  const visible = policy.strategies?.visible;
  if (!Array.isArray(visible) || visible.length !== 3) readme('strategies.visible must carry exactly 3 modes');
  else {
    for (const mode of MODES) {
      const got = visible.find((v) => v?.key === mode.key);
      if (!got) readme(`missing visible strategy ${mode.key}`);
      else {
        if (got.id !== mode.id) readme(`${mode.key} id must be ${mode.id}`);
        if (got.label !== mode.label) readme(`${mode.key} label must be ${mode.label}`);
        if (!Array.isArray(got.aliases) || got.aliases.length === 0) readme(`${mode.key} needs aliases`);
        if (got.aliases && !got.aliases.every((a) => ALIASES[a] === mode.id)) readme(`${mode.key} carries an alias mapped elsewhere`);
      }
    }
  }
  const burn = policy.burn || {};
  if (burn.defaultEnabled !== false) readme('burn.defaultEnabled must be false');
  if (burn.requireConfirmation !== true) readme('burn.requireConfirmation must be true');
  if (burn.neverBypassCaps !== true) readme('burn.neverBypassCaps must be true');
  if (!(Number(burn.sessionCeilingUsd) > 0)) readme('burn.sessionCeilingUsd must be > 0');
  if (!(Number(burn.maxSessionCeilingUsd) >= Number(burn.sessionCeilingUsd))) readme('burn.maxSessionCeilingUsd must be >= sessionCeilingUsd');
  if (!(Number(burn.sessionMinutes) > 0)) readme('burn.sessionMinutes must be > 0');
  if (!(Number(burn.maxSessionMinutes) >= Number(burn.sessionMinutes))) readme('burn.maxSessionMinutes must be >= sessionMinutes');
  if (typeof burn.killSwitch !== 'boolean') readme('burn.killSwitch must be boolean');
  const budget = policy.budget || {};
  if (budget.planPct !== 15 || budget.writePct !== 55 || budget.reviewPct !== 30) readme('budget reserve must remain 15/55/30');
  if (budget.breakerPct !== 80) readme('budget.breakerPct must remain 80');
  const clean = policy.cleanInstall || {};
  if (clean.build !== 'builds/clean.json') readme('cleanInstall.build must be builds/clean.json');
  if (clean.mcp !== 0 || clean.skills !== 0) readme('clean install must declare 0 MCP / 0 skills');
  if (clean.inheritsDevLane !== false) readme('cleanInstall.inheritsDevLane must be false');
  if (clean.market !== 'lazy-opt-in') readme('cleanInstall.market must be lazy-opt-in');
  if (policy.builds?.dir !== 'builds' || policy.builds?.schema !== BUILD_SCHEMA) readme('builds config must point at builds/ with schema olympus.build/1');
}

function validateBuild(b, file) {
  const p = [];
  if (!b || typeof b !== 'object' || Array.isArray(b)) return [`${file}: build must be an object`];
  for (const k of Object.keys(b)) if (!BUILD_KEYS.has(k)) p.push(`${file}: unknown field ${k}`);
  if (b.schema !== BUILD_SCHEMA) p.push(`${file}: schema must be ${BUILD_SCHEMA}`);
  if (b.version !== BUILD_VERSION) p.push(`${file}: version must be ${BUILD_VERSION}`);
  if (typeof b.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,31}$/.test(b.id)) p.push(`${file}: invalid id`);
  if (typeof b.name !== 'string' || !b.name.trim() || b.name.length > 120) p.push(`${file}: invalid name`);
  if (!['A', 'B', 'C', 'D'].includes(b.base)) p.push(`${file}: invalid base`);
  const strat = ALIASES[String(b.strategy || '').toLowerCase()] ?? b.strategy;
  if (!STRATEGY_IDS.has(strat)) p.push(`${file}: strategy must normalize to one of go-eco, go-balanced, go-ultra`);
  if (strat === 'go-ultra') p.push(`${file}: builds cannot install BURN implicitly`);
  if (!Array.isArray(b.requires) || b.requires.some((r) => !SUBSCRIPTIONS.has(r)) || new Set(b.requires).size !== b.requires.length) p.push(`${file}: invalid requires`);
  if (b.clean !== undefined && typeof b.clean !== 'boolean') p.push(`${file}: clean must be boolean`);
  if (!Array.isArray(b.mcp?.enabled) || b.mcp.enabled.length !== 0) p.push(`${file}: mcp.enabled must be empty`);
  if (!Array.isArray(b.skills?.enabled) || b.skills.enabled.length !== 0) p.push(`${file}: skills.enabled must be empty`);
  if (b.instincts !== undefined && (!Array.isArray(b.instincts.seed) || b.instincts.seed.length > 5 || b.instincts.seed.some((s) => typeof s !== 'string' || !s.trim()))) p.push(`${file}: invalid instincts.seed`);
  return p;
}

const builds = [];
const buildMap = {};
const buildHashes = {};
const buildsDir = path.join(ROOT, 'builds');
const buildFiles = fs.existsSync(buildsDir) ? fs.readdirSync(buildsDir).filter((f) => f.endsWith('.json')).sort() : [];
for (const file of buildFiles) {
  try {
    const b = readJson(path.join(buildsDir, file));
    const p = validateBuild(b, file);
    if (p.length) problems.push(...p);
    else {
      builds.push({ file, id: b.id, ...b });
      buildMap[file] = b;
      buildHashes[file] = sha256(canonicalJson(b));
    }
  } catch (e) {
    problems.push(`${file}: invalid JSON — ${e.message}`);
  }
}
if (!buildFiles.includes('clean.json')) problems.push('builds/clean.json is missing');
const clean = buildMap['clean.json'];
if (clean) {
  if (clean.id !== 'clean' || clean.clean !== true) problems.push('builds/clean.json must be id=clean and clean=true');
  if (clean.requires.length !== 0) problems.push('clean build must not require a subscription');
}

const policyHash = policy ? sha256(canonicalJson(policy)) : null;
const buildsHash = sha256(canonicalJson(buildMap));
const hash = policyHash ? sha256(`${policyHash}:${buildsHash}`) : null;

const result = {
  ok: problems.length === 0,
  schema: policy?.schema ?? null,
  version: policy?.version ?? null,
  modes: MODES.map((m) => m.label),
  burn: policy?.burn ?? null,
  clean: policy?.cleanInstall ?? null,
  builds: builds.map((b) => ({ file: b.file, id: b.id, requires: b.requires })),
  hashes: { policyHash, buildsHash, hash, buildHashes },
  problems,
};

if (json) console.log(JSON.stringify(result, null, 2));
else {
  if (problems.length) {
    for (const p of problems) console.error(`FAIL  ${p}`);
    console.error(`policy:check FAILED — ${problems.length} problem(s)`);
  } else {
    console.log(`policy:check PASS — ${policy.schema} v${policy.version} · 3 modes ECO/MODERATE/BURN · ${builds.length} build(s) · clean 0 MCP / 0 skills`);
    console.log(`  policyHash=${policyHash}`);
    console.log(`  buildsHash=${buildsHash}`);
    console.log(`  hash=${hash}`);
  }
}
process.exit(problems.length === 0 ? 0 : 1);
