#!/usr/bin/env node
/**
 * clean-install-check.mjs — v0.1.45 (I1).
 *
 * The clean install is a DATA contract: 10 gods + 61 demigods + five protocol
 * instincts, zero MCP, zero skills. This gate resolves the counts against the
 * real config/prompt registries, so a stale number cannot ship. It is not the
 * full packaging profile yet; it is the policy every profile must satisfy.
 *
 * Usage: node scripts/clean-install-check.mjs [--json]
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const json = process.argv.includes('--json');
const readJSON = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf-8'));
const GODS = ['apollo', 'atlas', 'artemis', 'athena', 'dionysus', 'hephaestus', 'hermes', 'persephone', 'prometheus', 'callimachus'];
const problems = [];

let clean;
try { clean = readJSON('builds/clean.json'); } catch { problems.push('builds/clean.json is missing or invalid'); clean = {}; }

let config = {};
try { config = readJSON('opencode.json'); } catch { problems.push('opencode.json is missing or invalid'); }
const agentNames = Object.keys(config.agent || {});
const gods = GODS.filter((id) => agentNames.includes(id));
if (gods.length !== clean.agents?.gods) problems.push(`clean.gods=${clean.agents?.gods} but opencode.json has ${gods.length} of the 10 gods`);
const demigods = [];
for (const god of GODS) {
  const dir = path.join(ROOT, '.opencode', 'prompts', 'agents', 'demigods', god);
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.txt')); } catch { /* none */ }
  demigods.push(...files.map((f) => `${god}/${f}`));
}
if (demigods.length !== clean.agents?.demigods) problems.push(`clean.demigods=${clean.agents?.demigods} but the live prompt tree has ${demigods.length}`);
if (!Array.isArray(clean.mcp?.enabled) || clean.mcp.enabled.length !== 0) problems.push('clean.mcp.enabled must be an empty array');
if (!Array.isArray(clean.skills?.enabled) || clean.skills.enabled.length !== 0) problems.push('clean.skills.enabled must be an empty array');
if (!Array.isArray(clean.instincts?.seed) || clean.instincts.seed.length !== 5) problems.push('clean.instincts.seed must carry exactly the five protocol instincts');
if (clean.base !== 'A') problems.push(`clean.base=${clean.base || 'missing'} (I1 ships Build A)`);
if (clean.optIn?.install !== 'lazy') problems.push('clean.optIn.install must be lazy (N8/N14)');
if (clean.schema !== 'olympus.build/1') problems.push(`clean.schema=${clean.schema || 'missing'} (must be olympus.build/1)`);
if (!['go-eco'].includes(String(clean.strategy))) problems.push(`clean.strategy=${clean.strategy || 'missing'} (clean install starts ECO)`);
if (!Array.isArray(clean.requires) || clean.requires.length !== 0) problems.push('clean.requires must be empty (no subscription required to install the clean core)');
try {
  const policy = readJSON('olympus.json');
  if (policy?.cleanInstall?.mcp !== 0 || policy?.cleanInstall?.skills !== 0) problems.push('olympus.json cleanInstall must declare 0 MCP / 0 skills');
  if (policy?.cleanInstall?.inheritsDevLane !== false) problems.push('olympus.json cleanInstall.inheritsDevLane must be false');
} catch { problems.push('olympus.json is missing or invalid'); }

if (json) {
  console.log(JSON.stringify({ ok: problems.length === 0, gods: gods.length, demigods: demigods.length, mcp: clean.mcp?.enabled?.length, skills: clean.skills?.enabled?.length, problems }, null, 2));
} else {
  if (problems.length) {
    for (const p of problems) console.error(`FAIL  ${p}`);
    console.error(`clean-install-check FAILED — ${problems.length} problem(s)`);
  } else {
    console.log(`clean-install-check PASS — 10 gods · 61 demigods · 0 MCP · 0 skills · 5 protocol instincts · Build A`);
  }
}
process.exit(problems.length === 0 ? 0 : 1);
