#!/usr/bin/env node
/**
 * prepare-standalone-clean.mjs — v0.1.48: real clean install in the package.
 *
 * THE SPECIMEN: the packaged AppImage resolved its runtime root to
 * resources/next-standalone, which Next's tracer had filled from the dev tree:
 * opencode.json with 25 MCP servers, .mcp.json and 334 SKILL.md files. The
 * clean-install contract was only a JSON file; the artifact carried the dev
 * lane.
 *
 * This step runs AFTER sync-standalone-assets and BEFORE verify-standalone:
 *   - rewrites .next/standalone/opencode.json with `mcp: {}` (0 MCP);
 *   - removes .mcp.json and .opencode/skills (0 skills);
 *   - ships olympus.json + builds/*.json (policy data, not installed tools);
 *   - removes traced test fixtures and makes build metadata relocatable;
 *   - writes .next/clean-install-report.json used by verify-standalone.
 *
 * Usage: node scripts/prepare-standalone-clean.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STANDALONE = path.join(ROOT, '.next', 'standalone');
const GODS = ['apollo', 'atlas', 'artemis', 'athena', 'dionysus', 'hephaestus', 'hermes', 'persephone', 'prometheus', 'callimachus'];

function fail(message) {
  console.error(`prepare-standalone-clean: FAIL — ${message}`);
  process.exit(1);
}
function countSkillFiles(dir) {
  let n = 0;
  const walk = (d) => {
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile() && e.name === 'SKILL.md') n++;
    }
  };
  walk(dir);
  return n;
}

if (!fs.existsSync(STANDALONE)) fail(`missing ${STANDALONE} — run next build + sync-standalone-assets first`);

const rootConfig = JSON.parse(fs.readFileSync(path.join(ROOT, 'opencode.json'), 'utf-8'));
const cleanBuild = JSON.parse(fs.readFileSync(path.join(ROOT, 'builds', 'clean.json'), 'utf-8'));
const policy = JSON.parse(fs.readFileSync(path.join(ROOT, 'olympus.json'), 'utf-8'));

// 1. Sanitized runtime config: 0 MCP. Agents keep the 10 gods + 61 demigods
//    (and the protocol executors) so the clean install is I1, not I0.
const cleanConfig = { ...rootConfig, mcp: {} };
const agentNames = Object.keys(cleanConfig.agent || {});
const gods = GODS.filter((g) => agentNames.includes(g));
let demigods = 0;
for (const god of GODS) {
  try {
    demigods += fs.readdirSync(path.join(STANDALONE, '.opencode', 'prompts', 'agents', 'demigods', god))
      .filter((f) => f.endsWith('.txt')).length;
  } catch { /* counted below */ }
}
if (gods.length !== 10) fail(`sanitized config carries ${gods.length}/10 gods`);
if (cleanBuild.agents?.gods !== 10 || cleanBuild.agents?.demigods !== 61) fail('builds/clean.json gods/demigods contract drifted');
if (demigods !== 61) fail(`standalone prompt tree carries ${demigods}/61 demigods`);
fs.writeFileSync(path.join(STANDALONE, 'opencode.json'), JSON.stringify(cleanConfig, null, 2) + '\n');

// 2. Remove dev-only MCP and skills from the packaged runtime root.
const removed = [];
function rm(rel) {
  const target = path.join(STANDALONE, rel);
  if (!fs.existsSync(target)) return;
  fs.rmSync(target, { recursive: true, force: true });
  removed.push(rel);
}
rm('.mcp.json');
// Webpack builds can leave a large dev cache inside the traced standalone
// tree; it is never needed at runtime and bloated the AppImage by ~700 MB.
rm('.next/dev');
rm('.opencode/skills');
fs.mkdirSync(path.join(STANDALONE, '.opencode', 'skills'), { recursive: true }); // empty = 0 skills
for (const devOnly of ['.git', '.github', '.olympus', 'dist', 'dist-site', 'landing', 'extensions', 'screenshots', 'tests', 'deploy', 'reports', 'research']) rm(devOnly);
const scriptsDir = path.join(STANDALONE, 'scripts');
if (fs.existsSync(scriptsDir)) {
  for (const file of fs.readdirSync(scriptsDir)) {
    if (file.endsWith('.test.mjs')) rm(path.join('scripts', file));
  }
}
for (const file of fs.readdirSync(STANDALONE)) {
  if (file === '.env' || file.startsWith('.env.')) rm(file);
}
// Any stray SKILL.md that tracer copied elsewhere under the runtime root.
for (const stray of ['.opencode']) {
  const walk = (d) => {
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { walk(p); if (fs.readdirSync(p).length === 0 && e.name !== 'skills') fs.rmdirSync(p); }
      else if (e.isFile() && e.name === 'SKILL.md') { fs.unlinkSync(p); removed.push(path.relative(STANDALONE, p)); }
    }
  };
  walk(path.join(STANDALONE, stray));
}

// Next's production server already runs from its own directory. The tracing
// and bundler roots describe the build machine and are unnecessary at runtime.
function removeBuildRoots(config) {
  delete config.outputFileTracingRoot;
  delete config.repoRoot;
  if (config.turbopack) delete config.turbopack.root;
}

const serverPath = path.join(STANDALONE, 'server.js');
const server = fs.readFileSync(serverPath, 'utf-8');
const configLine = /^const nextConfig = (\{[^\r\n]*\});?$/m;
if (!configLine.test(server)) fail('standalone entry point does not contain a recognizable Next config');
fs.writeFileSync(serverPath, server.replace(configLine, (_line, json) => {
  const config = JSON.parse(json);
  removeBuildRoots(config);
  return `const nextConfig = ${JSON.stringify(config)};`;
}));
const requiredFilesPath = path.join(STANDALONE, '.next', 'required-server-files.json');
if (fs.existsSync(requiredFilesPath)) {
  const requiredFiles = JSON.parse(fs.readFileSync(requiredFilesPath, 'utf-8'));
  removeBuildRoots(requiredFiles.config);
  requiredFiles.appDir = '.';
  fs.writeFileSync(requiredFilesPath, `${JSON.stringify(requiredFiles, null, 2)}\n`);
}

// 3. Ship the policy data (olympus.json + builds/*.json) in the runtime root.
fs.writeFileSync(path.join(STANDALONE, 'olympus.json'), JSON.stringify(policy, null, 2) + '\n');
fs.mkdirSync(path.join(STANDALONE, 'builds'), { recursive: true });
const buildFiles = [];
for (const file of fs.readdirSync(path.join(ROOT, 'builds')).filter((f) => f.endsWith('.json')).sort()) {
  const body = fs.readFileSync(path.join(ROOT, 'builds', file), 'utf-8');
  fs.writeFileSync(path.join(STANDALONE, 'builds', file), body);
  buildFiles.push({ file, sha256: crypto.createHash('sha256').update(body).digest('hex') });
}

// 4. Prove the packaged runtime tree before it is copied by afterPack.
const written = JSON.parse(fs.readFileSync(path.join(STANDALONE, 'opencode.json'), 'utf-8'));
const mcpCount = Object.keys(written.mcp || {}).length;
const skillCount = countSkillFiles(path.join(STANDALONE, '.opencode', 'skills'));
const straySkills = countSkillFiles(path.join(STANDALONE, '.opencode')) - skillCount;
const problems = [];
if (mcpCount !== 0) problems.push(`opencode.json still has ${mcpCount} MCP server(s)`);
if (skillCount !== 0 || straySkills !== 0) problems.push(`standalone still carries ${skillCount + straySkills} SKILL.md file(s)`);
if (fs.existsSync(path.join(STANDALONE, '.mcp.json'))) problems.push('.mcp.json still present');
if (!fs.existsSync(path.join(STANDALONE, 'builds', 'clean.json'))) problems.push('builds/clean.json missing from standalone');
if (!fs.existsSync(path.join(STANDALONE, 'olympus.json'))) problems.push('olympus.json missing from standalone');
if (problems.length) fail(problems.join('; '));

const report = {
  schema: 'olympus.clean-install/1',
  version: 1,
  gods: gods.length,
  demigods,
  mcp: mcpCount,
  skills: 0,
  devLaneInherited: false,
  removed,
  builds: buildFiles,
  preparedAt: new Date().toISOString(),
};
fs.writeFileSync(path.join(ROOT, '.next', 'clean-install-report.json'), JSON.stringify(report, null, 2) + '\n');
console.log(`[standalone-clean] clean install ready: ${gods.length} gods · ${demigods} demigods · 0 MCP · 0 skills · removed ${removed.length} dev path(s)`);
