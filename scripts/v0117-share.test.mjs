#!/usr/bin/env node
/**
 * v0117-share.test.mjs — v0.1.17: the public share is a real, healthy tunnel.
 *
 * Run: npx tsx scripts/v0117-share.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0;
function ok(name, fn) {
  try { fn(); console.log('PASS ', name); passed++; }
  catch (e) { console.log('FAIL ', name, '—', e?.message || e); process.exitCode = 1; }
}
const src = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');

ok('S1: the share route starts the preview when it is closed', () => {
  const route = src('src/app/api/olympus/preview/share/route.ts');
  assert.match(route, /startDevServer\(project/);
  assert.match(route, /probeDevServer/);
  assert.match(route, /75_000/);
});

ok('S2: the share is tunnel-only — no broken HTML proxy fallback', () => {
  const route = src('src/app/api/olympus/preview/share/route.ts');
  assert.match(route, /startPreviewTunnel\(port, 90_000\)/);
  assert.match(route, /mode: 'live-tunnel'/);
  assert.match(route, /status: 502/);
  assert.doesNotMatch(route, /mode: directUrl \? 'live-tunnel' : 'proxy'/);
});

ok('S3: a dead/stale quick tunnel is health-checked and replaced', () => {
  const tunnel = src('src/lib/preview-tunnel.ts');
  assert.match(tunnel, /tunnelHealthy/);
  assert.match(tunnel, /ENOTFOUND|DNS\/edge still warming/);
  assert.match(tunnel, /startingPorts/);
  assert.match(tunnel, /TUNNEL_TRANSPORT_PROTOCOL: 'http2'/);
});

ok('S4: the phone preview opens the HTTPS door on the first poll', () => {
  const route = src('src/app/api/olympus/projects/preview/route.ts');
  assert.match(route, /tunnelStarting/);
  assert.match(route, /startPreviewTunnel\(port, 90_000\)/);
});

ok('S5: the mobile tunnel uses HTTP/2 too', () => {
  const mobile = src('src/lib/mobile-tunnel.ts');
  assert.match(mobile, /TUNNEL_TRANSPORT_PROTOCOL: 'http2'/);
});

console.log(`\nv0117-share: ${passed} passed${process.exitCode ? ', failures' : ', all green'}.`);
