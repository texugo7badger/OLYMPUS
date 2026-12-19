#!/usr/bin/env node
/**
 * auth-origin-guard.test.mjs — strict local Origin/Host checks (src/lib/auth.ts).
 * Run: npx tsx scripts/auth-origin-guard.test.mjs   (exit 0 = pass)
 *
 * Regression for the startsWith() allowlist bypass: http://localhost.evil.com
 * and http://127.evil.com used to pass isLocalOrigin(); parse the URL and
 * compare the whole hostname instead.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NextRequest } from 'next/server';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const testHome = mkdtempSync(path.join(os.tmpdir(), 'olympus-auth-'));
process.env.OLYMPUS_HOME = testHome;
process.on('exit', () => rmSync(testHome, { recursive: true, force: true }));
const { isLocalOrigin, isLocalHost, isLocalIp, isLocalBridgeRequest } = await import(`${ROOT}/src/lib/auth.ts`);

let failures = 0;
function expect(name, cond) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`);
  if (!cond) failures += 1;
}

const req = (headers) => ({ headers: new Headers(headers) });

const originCases = [
  [undefined, true, 'absent Origin allowed (same-origin fetch)'],
  ['http://localhost:3737', true, 'localhost origin'],
  ['http://127.0.0.1:3737', true, '127.0.0.1 origin'],
  ['http://127.10.0.1:3737', true, '127/8 origin'],
  ['http://[::1]:3737', true, 'IPv6 loopback origin'],
  ['http://169.254.254.251:3737', true, 'link-local origin'],
  ['http://localhost.evil.com', false, 'localhost.evil.com rejected (was bypass)'],
  ['http://127.evil.com', false, '127.evil.com rejected (was bypass)'],
  ['http://192.168.1.10:3737', false, 'LAN IP is not a local-mode origin'],
  ['null', false, 'opaque Origin: null rejected'],
  ['https://evil.com', false, 'public origin rejected'],
];
for (const [origin, want, label] of originCases) {
  const r = req(origin ? { origin } : {});
  expect(label, isLocalOrigin(r) === want);
}

const hostCases = [
  ['localhost:3737', true],
  ['127.0.0.1:3737', true],
  ['[::1]:3737', true],
  ['169.254.1.2:3737', true],
  ['evil.com', false],
  ['localhost.evil.com', false],
  ['127.0.0.1.evil.com', false],
  ['', false],
];
for (const [host, want] of hostCases) {
  expect(`Host ${JSON.stringify(host)} -> ${want}`, isLocalHost(req({ host })) === want);
}

expect('no proxy headers => isLocalIp false', isLocalIp(req({})) === false);
expect('127.0.0.1 => isLocalIp true', isLocalIp(req({ 'x-real-ip': '127.0.0.1' })) === true);

const boundary = await import('../src/proxy.ts').catch((error) => {
  if (error.code !== 'ERR_MODULE_NOT_FOUND' || !String(error.message).includes('/src/proxy.ts')) throw error;
  return null;
});
expect('API authentication matches all app API routes', boundary?.config.matcher === '/api/:path*');

if (boundary) {
  const origin = 'http://127.0.0.1:3737';
  const token = 'local-auth-fixture';
  const status = (pathname, method = 'GET', headers = {}) => boundary.proxy(new NextRequest(`${origin}${pathname}`, {
    method,
    headers: { host: '127.0.0.1:3737', ...headers },
  })).status;
  const credentials = { 'x-olympus-token': token };
  writeFileSync(path.join(testHome, 'session-token'), token, { mode: 0o600 });

  for (const mode of ['lan', 'tunnel']) {
    writeFileSync(path.join(testHome, 'network-mode'), mode);
    expect(`${mode}: diagnostics that include private state require auth`, status('/api/olympus/health') === 401);
    expect(`${mode}: vault reads require auth`, status('/api/vault/health') === 401);
    expect(`${mode}: mutating routes require auth`, status('/api/olympus/quick-edit', 'POST') === 401);
    expect(`${mode}: a valid caller can reach the handler`, status('/api/olympus/health', 'GET', credentials) === 200);
    expect(`${mode}: desktop cookie works on the app origin`, status('/api/olympus/health', 'GET', {
      cookie: `olympus_token=${token}`, 'sec-fetch-site': 'same-origin',
    }) === 200);
    expect(`${mode}: a foreign browser origin cannot send an authenticated action`, status('/api/olympus/quick-edit', 'POST', {
      cookie: `olympus_token=${token}`, origin: 'https://other.example',
    }) === 403);
    expect(`${mode}: minimal liveness probe needs no token`, status('/api/olympus/ping', 'HEAD') === 200);
    expect(`${mode}: the mobile exchange reaches its existing token validator`, status('/api/olympus/mobile/session', 'POST', { origin }) === 200);
    expect(`${mode}: the mobile exception only covers the exchange`, status('/api/olympus/mobile/session') === 401);
  }

  writeFileSync(path.join(testHome, 'network-mode'), 'local');
  expect('local: loopback clients keep access', status('/api/olympus/health') === 200);
  expect('local: the API requires a local Host', status('/api/olympus/api-configs', 'GET', { host: 'other.example' }) === 403);
  expect('local: other loopback origins cannot send actions', status('/api/olympus/night-shift', 'POST', {
    origin: 'http://127.0.0.1:3900', 'sec-fetch-site': 'same-site',
  }) === 403);
}
expect('legacy bridge accepts the local app origin', isLocalBridgeRequest?.('127.0.0.1:3738', 'http://127.0.0.1:3737', '3737') === true);
expect('legacy bridge rejects foreign browser origins', isLocalBridgeRequest?.('127.0.0.1:3738', 'https://other.example', '3737') === false);
expect('legacy bridge rejects a different local app port', isLocalBridgeRequest?.('127.0.0.1:3738', 'http://127.0.0.1:3900', '3737') === false);

if (failures > 0) {
  console.error(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log('\nauth-origin-guard: all checks passed');
