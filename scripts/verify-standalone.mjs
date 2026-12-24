#!/usr/bin/env node
/**
 * verify-standalone.mjs — THE STANDALONE OUTPUT GATE (v0.0.25).
 *
 * THE SPECIMEN (2026-10-30): `olympus start` booted the packaged Next server
 * and died with
 *
 *   Error: An error occurred while loading instrumentation hook:
 *   Cannot find module './websocket'
 *   Require stack: .next/standalone/node_modules/ws/lib/stream.js
 *
 * `ws/lib/stream.js` requires './websocket' at module load, but Turbopack's
 * tracer never saw `ws` (the instrumentation hook loaded it via eval), so
 * the standalone copy shipped 10 of the 12 lib files. A rebuild could
 * "fix" it by copying one more file — the failure was nondeterministic and
 * only surfaced at boot, in front of the user.
 *
 * This gate runs AFTER `next build` and BEFORE packaging. It fails the build
 * (exit 1) when:
 *   1. the standalone tree is missing;
 *   2. `ws` cannot be REQUIRED from the standalone package (the exact crash);
 *   3. the required ws files are absent;
 *   4. BUILD_ID differs from .next/BUILD_ID (a stale standalone);
 *   5. no static chunks were copied (the panes would 404 their JS);
 *   6. `server.js` does not answer HTTP within the boot budget, or its log
 *      carries a MODULE_NOT_FOUND / instrumentation error.
 *
 * Usage: node scripts/verify-standalone.mjs [--no-boot]
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { buildStandaloneSmokeEnv } from './lib/standalone-verify-env.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STANDALONE = path.join(ROOT, '.next', 'standalone');
const WS_LIB = path.join(STANDALONE, 'node_modules', 'ws', 'lib');
const BOOT = !process.argv.includes('--no-boot');

let failures = 0;
function ok(name, detail = '') {
  console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`);
}
function fail(name, detail = '') {
  failures++;
  console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
}

function check(name, cond, detail = '') {
  if (cond) ok(name, detail);
  else fail(name, detail);
}

// ── 1. the tree ────────────────────────────────────────────────────────────
check('standalone tree exists', fs.existsSync(STANDALONE), STANDALONE);
if (!fs.existsSync(STANDALONE)) {
  console.error('\nverify-standalone: run `next build` first.');
  process.exit(1);
}

// ── 2. ws REQUIRES from the standalone tree (the exact crash) ──────────────
{
  const req = createRequire(path.join(STANDALONE, 'package.json'));
  try {
    const ws = req('ws');
    check('require("ws") from the standalone tree', typeof ws === 'function' || typeof ws.WebSocketServer === 'function');
    check('WebSocketServer is constructible', typeof ws.WebSocketServer === 'function');
  } catch (e) {
    fail('require("ws") from the standalone tree', e?.message || String(e));
  }
}

// ── 3. the required files ─────────────────────────────────────────────────
for (const f of ['websocket.js', 'websocket-server.js', 'stream.js', 'receiver.js', 'sender.js']) {
  check(`ws/lib/${f} is packed`, fs.existsSync(path.join(WS_LIB, f)));
}

// ── 3b. sqlite-vec for the detached walker (v0.2.14) ──────────────────────
// The bundled walk-lane.cjs keeps sqlite-vec external. Next's tracer omitted
// the package and its platform binary in v0.2.13, so the packaged walker
// crashed at boot with "Cannot find module 'sqlite-vec'". Resolve it from the
// standalone tree exactly as the walker does and require a non-empty binary.
{
  const req = createRequire(path.join(STANDALONE, 'package.json'));
  try {
    const vec = req('sqlite-vec');
    check('require("sqlite-vec") from the standalone tree', typeof vec?.load === 'function' && typeof vec?.getLoadablePath === 'function');
    const loadable = typeof vec?.getLoadablePath === 'function' ? vec.getLoadablePath() : '';
    check('sqlite-vec platform binary is packed', !!loadable && fs.existsSync(loadable) && fs.statSync(loadable).size > 0, loadable || 'no loadable path');
  } catch (e) {
    fail('require("sqlite-vec") from the standalone tree', e?.message || String(e));
  }
  const walkerFile = path.join(STANDALONE, 'scripts', 'walk-lane.cjs');
  let walkerRequiresVec = false;
  try {
    walkerRequiresVec = fs.existsSync(walkerFile) && /require\(["']sqlite-vec["']\)/.test(fs.readFileSync(walkerFile, 'utf8'));
  } catch { /* reported below */ }
  check('packaged detached walker resolves sqlite-vec', walkerRequiresVec, walkerRequiresVec ? 'external require present' : 'walk-lane.cjs does not require sqlite-vec');
}

// ── 4. BUILD_ID parity (a stale standalone serves the wrong chunks) ────────
{
  const readId = (p) => { try { return fs.readFileSync(p, 'utf-8').trim(); } catch { return null; } };
  const a = readId(path.join(STANDALONE, '.next', 'BUILD_ID'));
  const b = readId(path.join(ROOT, '.next', 'BUILD_ID'));
  check('BUILD_ID matches .next/BUILD_ID', !!a && a === b, `${a ?? 'missing'} vs ${b ?? 'missing'}`);
}

// ── 4b. public mirror parity (v0.0.84 — the stale stable.json) ─────────────
// The old sync compared file COUNTS, so a same-count changed file stayed
// stale in the packaged app. Compare bytes, not counts.
{
  const list = (dir, base = '') => {
    const out = [];
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
    for (const e of entries) {
      const rel = path.join(base, e.name);
      if (e.isDirectory()) out.push(...list(path.join(dir, e.name), rel));
      else out.push(rel);
    }
    return out;
  };
  const src = path.join(ROOT, 'public');
  const dst = path.join(STANDALONE, 'public');
  const files = list(src);
  const diffs = [];
  for (const rel of files) {
    const a = path.join(src, rel);
    const b = path.join(dst, rel);
    try {
      if (!fs.existsSync(b) || !fs.readFileSync(a).equals(fs.readFileSync(b))) diffs.push(rel);
    } catch { diffs.push(rel); }
  }
  check('public mirror matches source', diffs.length === 0, diffs.length ? diffs.slice(0, 5).join(', ') : `${files.length} files`);
}

// ── 4c. v0.1.48 clean install in the packaged runtime root ────────────────
{
  const GODS = ['apollo', 'atlas', 'artemis', 'athena', 'dionysus', 'hephaestus', 'hermes', 'persephone', 'prometheus', 'callimachus'];
  let cfg = null;
  try { cfg = JSON.parse(fs.readFileSync(path.join(STANDALONE, 'opencode.json'), 'utf-8')); } catch { cfg = null; }
  const mcp = cfg && cfg.mcp && typeof cfg.mcp === 'object' ? Object.keys(cfg.mcp).length : -1;
  check('clean install: standalone opencode.json declares 0 MCP', mcp === 0, `mcp=${mcp}`);
  const agents = cfg?.agent && typeof cfg.agent === 'object' ? Object.keys(cfg.agent) : [];
  const godCount = GODS.filter((g) => agents.includes(g)).length;
  let demigods = 0;
  for (const god of GODS) {
    try {
      demigods += fs.readdirSync(path.join(STANDALONE, '.opencode', 'prompts', 'agents', 'demigods', god))
        .filter((f) => f.endsWith('.txt')).length;
    } catch { /* counted below */ }
  }
  check('clean install: 10 gods + 61 demigods present', godCount === 10 && demigods === 61, `gods=${godCount} demigods=${demigods}`);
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
  walkSkills(path.join(STANDALONE, '.opencode'));
  check('clean install: 0 skill files in standalone .opencode', skills === 0, `SKILL.md=${skills}`);
  check('clean install: .mcp.json absent from standalone', !fs.existsSync(path.join(STANDALONE, '.mcp.json')));
  // v0.1.61 — the opt-in MCP kit is packaged (server, lib, guide data, skill source).
  const kitFiles = [
    'scripts/mcp-guide-server.mjs', 'scripts/olympus-guide-lib.mjs', 'scripts/guide-data.mjs',
    'scripts/install-olympus-guide.mjs', 'scripts/mcp-craft-server.mjs',
    'kits/olympus-guide/SKILL.md', 'docs/guide.html', 'docs/guide.manifest.json', 'VERSION',
  ];
  const kitMissing = kitFiles.filter((rel) => !fs.existsSync(path.join(STANDALONE, rel)));
  check('packaged MCP kit: guide server, lib, data and skill source present', kitMissing.length === 0, kitMissing.join(', ') || kitFiles.length + ' files');
  // v0.2.10 — detached walker ships as one bundled CJS file; no tsx needed.
  const walker = path.join(STANDALONE, 'scripts', 'walk-lane.cjs');
  check('packaged detached walker: scripts/walk-lane.cjs present', fs.existsSync(walker) && fs.statSync(walker).size > 100_000, fs.existsSync(walker) ? `${fs.statSync(walker).size} bytes` : 'missing');
  // v0.2.11 — runtime data tree (Free Lanes, curation, community radar, prices).
  // The v0.2.10 AppImage omitted data/, so Free Lanes rendered empty.
  const dataFiles = ['data/free-lanes.json', 'data/community-radar.json', 'data/curation-flows.json', 'prices/free-radar.json', 'prices/providers.json'];
  const dataMissing = dataFiles.filter((rel) => !fs.existsSync(path.join(STANDALONE, rel)));
  let freeLanesOk = false;
  try {
    const doc = JSON.parse(fs.readFileSync(path.join(STANDALONE, 'data', 'free-lanes.json'), 'utf-8'));
    freeLanesOk = doc?.schema === 'free-lanes@1' && Array.isArray(doc.lanes) && doc.lanes.length > 0;
  } catch { freeLanesOk = false; }
  check('packaged runtime data: Free Lanes + curation + community radar + prices present', dataMissing.length === 0 && freeLanesOk,
    dataMissing.length ? dataMissing.join(', ') : (freeLanesOk ? 'free-lanes@1 parsed' : 'free-lanes.json invalid'));
  check('clean install: olympus.json + builds/clean.json shipped', fs.existsSync(path.join(STANDALONE, 'olympus.json')) && fs.existsSync(path.join(STANDALONE, 'builds', 'clean.json')));
  const privatePaths = ['.olympus', 'reports', 'research', '.env', '.env.local', '.env.production', '.env.production.local'];
  const included = privatePaths.filter((name) => fs.existsSync(path.join(STANDALONE, name)));
  check('clean install: no private workspace roots', included.length === 0, included.join(', '));
  const scriptsDir = path.join(STANDALONE, 'scripts');
  const suites = fs.existsSync(scriptsDir) ? fs.readdirSync(scriptsDir).filter((name) => name.endsWith('.test.mjs')) : [];
  check('clean install: no traced test fixtures', suites.length === 0, `${suites.length} suites`);
  for (const file of ['server.js', '.next/required-server-files.json']) {
    const filename = path.join(STANDALONE, file);
    if (fs.existsSync(filename)) {
      const relative = !fs.readFileSync(filename, 'utf-8').includes(JSON.stringify(ROOT).slice(1, -1));
      check(`clean install: ${file} omits the build path`, relative);
    }
  }
}

// ── 5. static assets ──────────────────────────────────────────────────────
{
  const chunks = path.join(STANDALONE, '.next', 'static', 'chunks');
  let n = 0;
  try { n = fs.readdirSync(chunks).length; } catch { n = 0; }
  check('static chunks are copied', n > 50, `${n} chunks`);
}

// ── 6. boot smoke ─────────────────────────────────────────────────────────
function builtInstrumentationHasSmokeGuard() {
  const server = path.join(STANDALONE, '.next', 'server');
  const candidates = [path.join(server, 'instrumentation.js')];
  try {
    const chunks = path.join(server, 'chunks');
    for (const name of fs.readdirSync(chunks)) {
      if (/instrumentation[-_]node.*\.js$/i.test(name)) candidates.push(path.join(chunks, name));
    }
  } catch { /* the standalone can put its hook in the entry point */ }
  return candidates.some((file) => {
    try { return fs.readFileSync(file, 'utf8').includes('OLYMPUS_VERIFY_BOOT'); } catch { return false; }
  });
}

async function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

function stopSmokeChild(child) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), 3_000);
    child.once('close', () => {
      clearTimeout(timer);
      resolve(true);
    });
    child.kill('SIGKILL');
  });
}

async function probeSmokeChild(child, base, appHome) {
  const deadline = Date.now() + 60_000;
  let answered = false;
  let bootStatus = null;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${base}/api/olympus/build-info`, { signal: AbortSignal.timeout(3000) });
      await res.arrayBuffer();
      bootStatus = res.status;
      answered = res.ok;
      break;
    } catch { /* not ready */ }
    if (!child.pid || child.exitCode !== null || child.signalCode !== null) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  // v0.0.84 edit — the HTML must reference chunks that EXIST. The mixed
  // Turbopack→webpack build served an old index.html whose `_._.js` chunks
  // 404'd; React never hydrated and the app sat on "loading the pantheon".
  let chunkCheck = { ok: false, detail: 'no HTML' };
  if (answered) {
    try {
      const res = await fetch(`${base}/`, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`shell HTTP ${res.status}`);
      const html = await res.text();
      const srcs = [...html.matchAll(/src=["'](\/_next\/static\/[^"']+\.js)["']/g)].map((m) => m[1]);
      const unique = [...new Set(srcs)];
      const results = await Promise.all(unique.slice(0, 24).map(async (src) => {
        try { const r = await fetch(`${base}${src}`, { signal: AbortSignal.timeout(5000) }); return { src, status: r.status }; }
        catch { return { src, status: 0 }; }
      }));
      const bad = results.filter((r) => r.status !== 200);
      chunkCheck = { ok: unique.length > 0 && bad.length === 0, detail: bad.length ? `${bad.length}/${unique.length} bad: ${bad[0].src}` : `${unique.length} HTML chunks 200` };
    } catch (e) {
      chunkCheck = { ok: false, detail: e?.message || 'HTML fetch failed' };
    }

    // The server stays bound to loopback while exercising both remote modes.
    const token = randomBytes(32).toString('base64url');
    fs.writeFileSync(path.join(appHome, 'session-token'), token, { mode: 0o600 });
    for (const mode of ['lan', 'tunnel']) {
      fs.writeFileSync(path.join(appHome, 'network-mode'), mode);
      try {
        const status = async (route, headers) => {
          const res = await fetch(`${base}/api/olympus/${route}`, { headers, signal: AbortSignal.timeout(3000) });
          await res.arrayBuffer();
          return res.status;
        };
        const [publicStatus, deniedStatus, authorizedStatus] = await Promise.all([
          status('ping'),
          status('build-info'),
          status('build-info', { 'x-olympus-token': token }),
        ]);
        check(`${mode}: readiness remains public and private API requires auth`,
          publicStatus === 200 && deniedStatus === 401 && authorizedStatus === 200,
          `ping=${publicStatus} anonymous=${deniedStatus} authenticated=${authorizedStatus}`);
      } catch (error) {
        fail(`${mode}: API auth smoke`, String(error?.message || error));
      }
    }
  }
  return { answered, bootStatus, chunkCheck };
}

async function bootSmoke() {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const tmpBase = fs.existsSync('/tmp/opencode') ? '/tmp/opencode' : os.tmpdir();
  const home = fs.mkdtempSync(path.join(tmpBase, 'olympus-standalone-smoke-'));
  const env = buildStandaloneSmokeEnv({ home, root: STANDALONE, port });
  const log = [];
  let child;
  let probe;
  try {
    fs.mkdirSync(env.OLYMPUS_HOME);
    child = spawn(process.execPath, [path.join(STANDALONE, 'server.js')], {
      cwd: STANDALONE, env, stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout.on('data', (d) => log.push(String(d)));
    child.stderr.on('data', (d) => log.push(String(d)));
    child.on('error', (error) => log.push(error.message));
    probe = await probeSmokeChild(child, base, env.OLYMPUS_HOME);
  } finally {
    const stopped = await stopSmokeChild(child);
    check('smoke process stopped', stopped, stopped ? '' : 'temporary profile retained');
    if (stopped) fs.rmSync(home, { recursive: true, force: true });
  }
  const text = log.join('');
  const { answered, bootStatus, chunkCheck } = probe;
  check('standalone server.js answers HTTP', answered, answered ? '' : bootStatus ? `HTTP ${bootStatus}` : text.slice(-400));
  check('HTML chunk scripts resolve (no stale build)', chunkCheck.ok, chunkCheck.detail);
  check('no MODULE_NOT_FOUND in the boot log', !/MODULE_NOT_FOUND|Cannot find module/.test(text), text.match(/Cannot find module[^\n]*/)?.[0] ?? 'clean');
  check('no instrumentation error in the boot log', !/loading instrumentation hook/i.test(text));
}

if (BOOT) {
  check('compiled instrumentation contains the smoke guard', builtInstrumentationHasSmokeGuard());
  if (failures === 0) await bootSmoke();
} else ok('boot smoke skipped (--no-boot)');

if (failures > 0) {
  console.error(`\nverify-standalone: ${failures} check(s) FAILED — the packaged app would crash.`);
  process.exit(1);
}
console.log(BOOT
  ? '\nverify-standalone: the standalone output is complete and boots in an isolated smoke profile.'
  : '\nverify-standalone: static checks passed; boot smoke was skipped.');
