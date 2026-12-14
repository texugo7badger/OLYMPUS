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

import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { isLocalOrigin, isLocalHost, isLocalIp } = await import(`${ROOT}/src/lib/auth.ts`);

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

if (failures > 0) {
  console.error(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log(`\n${originCases.length + hostCases.length + 2} checks PASS`);
