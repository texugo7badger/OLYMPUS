/**
 * after-pack.cjs — THE COMPLETE STANDALONE COPY (v0.0.25).
 *
 * THE SPECIMEN (the shipped AppImage): `resources/next-standalone` contained
 * docs + src but NO node_modules — electron-builder's extraResources dropped
 * the directory, and the packaged server died at boot with
 * "Error: Cannot find module 'next'". The AppImage could never start; only
 * source runs (`olympus start`) worked.
 *
 * This hook copies the COMPLETE `.next/standalone` tree (which
 * scripts/sync-standalone-assets.mjs has already completed with
 * .next/static + public) into `resources/next-standalone`, bypassing the
 * extraResources filter, and verifies the critical modules are present.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

const fs = require('node:fs');
const path = require('node:path');
const { assertAsarIntegrity } = require('./lib/asar-integrity.cjs');

function countFiles(dir) {
  let n = 0;
  const walk = (d) => {
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else n++;
    }
  };
  walk(dir);
  return n;
}

module.exports = async function afterPack(context) {
  const projectDir = context.packager?.projectDir || process.cwd();
  const appOutDir = context.appOutDir;
  const src = path.join(projectDir, '.next', 'standalone');
  const dst = path.join(appOutDir, 'resources', 'next-standalone');

  const checked = assertAsarIntegrity(path.join(appOutDir, 'resources', 'app.asar'));
  console.log(`[after-pack] ASAR integrity verified: ${checked.packed} packed + ${checked.unpacked} unpacked files`);

  if (!fs.existsSync(src)) {
    throw new Error(`after-pack: missing ${src} — run \`next build\` first`);
  }

  console.log(`[after-pack] copying the complete standalone tree → ${dst}`);
  fs.rmSync(dst, { recursive: true, force: true });
  const catalogue = path.join(src, 'public', 'releases.json');
  fs.cpSync(src, dst, {
    recursive: true,
    dereference: false,
    verbatimSymlinks: true,
    // The website records the finished installer's hash outside the installer.
    filter: (file) => file !== catalogue,
  });

  // The exact crash we are preventing: no node_modules, no next/ws.
  const required = [
    'server.js',
    'node_modules/next/package.json',
    'node_modules/ws/lib/websocket.js',
    'node_modules/react/package.json',
    '.next/BUILD_ID',
    '.next/static/chunks',
    'scripts/walk-lane.cjs',
    'data/free-lanes.json',
    'data/community-radar.json',
    'data/curation-flows.json',
    'prices/free-radar.json',
    'prices/providers.json',
  ];
  const missing = required.filter((rel) => !fs.existsSync(path.join(dst, rel)));
  if (missing.length > 0) {
    throw new Error(`after-pack: the packaged standalone is incomplete — missing ${missing.join(', ')}`);
  }

  // v0.1.48 — the packaged runtime root must be a CLEAN INSTALL:
  // 0 MCP, 0 skills, 10 gods + 61 demigods. Refuse to package otherwise.
  const cleanProblems = [];
  let cfg = null;
  try { cfg = JSON.parse(fs.readFileSync(path.join(dst, 'opencode.json'), 'utf-8')); } catch { cleanProblems.push('opencode.json missing or invalid'); }
  if (cfg) {
    const mcp = Object.keys(cfg.mcp || {}).length;
    if (mcp !== 0) cleanProblems.push(`opencode.json carries ${mcp} MCP server(s)`);
    const gods = ['apollo', 'atlas', 'artemis', 'athena', 'dionysus', 'hephaestus', 'hermes', 'persephone', 'prometheus', 'callimachus']
      .filter((g) => cfg.agent && cfg.agent[g]);
    if (gods.length !== 10) cleanProblems.push(`opencode.json carries ${gods.length}/10 gods`);
  }
  if (fs.existsSync(path.join(dst, '.mcp.json'))) cleanProblems.push('.mcp.json is present');
  let skills = 0;
  const walkSkills = (dir) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walkSkills(p);
      else if (e.isFile() && e.name === 'SKILL.md') skills++;
    }
  };
  walkSkills(path.join(dst, '.opencode'));
  if (skills !== 0) cleanProblems.push(`${skills} SKILL.md file(s) present`);
  if (!fs.existsSync(path.join(dst, 'olympus.json')) || !fs.existsSync(path.join(dst, 'builds', 'clean.json'))) {
    cleanProblems.push('olympus.json or builds/clean.json missing');
  }
  if (cleanProblems.length > 0) {
    throw new Error(`after-pack: packaged runtime is NOT a clean install — ${cleanProblems.join('; ')}`);
  }

  const files = countFiles(dst);
  console.log(`[after-pack] standalone ready: ${files} files (next + ws + react + chunks present) · clean install 0 MCP / 0 skills`);
};
