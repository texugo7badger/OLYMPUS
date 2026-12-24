#!/usr/bin/env node
/**
 * mobile-session-cookie.test.mjs — v0.2.14: the full-shell cookie lifetime
 * follows a finite device session; infinite devices keep the 30-day default.
 * Hermetic temp OLYMPUS_HOME; no real device or vault.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';

const tmpBase = fs.existsSync('/tmp/opencode') ? '/tmp/opencode' : os.tmpdir();
const HOME = fs.mkdtempSync(path.join(tmpBase, 'olympus-mobile-cookie-'));
const previousHome = process.env.OLYMPUS_HOME;
process.env.OLYMPUS_HOME = HOME;
fs.writeFileSync(path.join(HOME, 'network-mode'), 'tunnel\n', { mode: 0o600 });
fs.writeFileSync(path.join(HOME, 'session-token'), 'synthetic-desktop-session-token\n', { mode: 0o600 });

const origin = 'https://companion.example.org';
const exchange = async (credential) => {
  const { POST } = await routePromise;
  return POST(new NextRequest(`${origin}/api/olympus/mobile/session`, {
    method: 'POST',
    headers: { host: 'companion.example.org', origin, 'content-type': 'application/json' },
    body: JSON.stringify({ token: credential }),
  }));
};
let routePromise;
try {
  const { createMobileDeviceStore } = await import('../src/lib/mobile-device-store.ts');
  routePromise = import('../src/app/api/olympus/mobile/session/route.ts');
  const store = createMobileDeviceStore(HOME);
  const now = Date.now();

  // Finite 24h session: cookie Max-Age follows the device expiry, not 30 days.
  const finiteIssue = store.issue({ origin, now, sessionTtlMs: 24 * 60 * 60_000 });
  const finiteRedeem = store.redeem({ code: finiteIssue.code, origin, deviceName: 'Test phone', now });
  assert.equal(finiteRedeem.ok, true);
  const finite = await exchange(finiteRedeem.credential);
  assert.equal(finite.status, 200);
  const finiteBody = await finite.json();
  assert.equal(finiteBody.ok, true);
  assert.equal(finiteBody.mode, 'identical');
  assert.equal(finiteBody.expiresAt, finiteRedeem.device.expiresAt, 'response carries the device expiry');
  const finiteCookies = finite.headers.getSetCookie();
  const tokenCookie = finiteCookies.find((c) => c.startsWith('olympus_token='));
  const shellCookie = finiteCookies.find((c) => c.startsWith('olympus_shell='));
  assert.ok(tokenCookie && shellCookie, 'both cookies set');
  const tokenMax = Number(tokenCookie.match(/Max-Age=(\d+)/i)?.[1]);
  const shellMax = Number(shellCookie.match(/Max-Age=(\d+)/i)?.[1]);
  assert.ok(tokenMax > 86_000 && tokenMax <= 86_400, `token Max-Age follows 24h expiry (got ${tokenMax})`);
  assert.equal(shellMax, tokenMax, 'shell marker shares the same lifetime');
  assert.match(tokenCookie, /HttpOnly/i);
  assert.match(tokenCookie, /SameSite=Strict/i);
  assert.match(tokenCookie, /Secure/i);

  // Infinite session keeps the 30-day default.
  const infiniteIssue = store.issue({ origin, now, sessionTtlMs: null });
  const infiniteRedeem = store.redeem({ code: infiniteIssue.code, origin, deviceName: 'Test phone 2', now });
  assert.equal(infiniteRedeem.ok, true);
  const infinite = await exchange(infiniteRedeem.credential);
  assert.equal(infinite.status, 200);
  const infiniteBody = await infinite.json();
  assert.equal(infiniteBody.expiresAt, null);
  const infiniteToken = infinite.headers.getSetCookie().find((c) => c.startsWith('olympus_token='));
  const infiniteMax = Number(infiniteToken.match(/Max-Age=(\d+)/i)?.[1]);
  assert.ok(infiniteMax > 2_500_000 && infiniteMax <= 2_592_000, `infinite cookie keeps 30 days (got ${infiniteMax})`);

  // Revoked device cannot exchange into the full shell.
  store.revokeDevice(infiniteRedeem.device.id, Date.now());
  const revoked = await exchange(infiniteRedeem.credential);
  assert.equal(revoked.status, 401, 'revoked device credential is refused');

  // v0.2.14 — the mobile app clears a finite session that expired while closed.
  const { mobileSessionExpired } = await import('../src/lib/mobile-session.ts');
  assert.equal(mobileSessionExpired({ expiresAt: 1_000 }, 1_001), true, 'past expiry is expired');
  assert.equal(mobileSessionExpired({ expiresAt: 1_000 }, 999), false, 'before expiry is valid');
  assert.equal(mobileSessionExpired({ expiresAt: null }, Date.now()), false, 'infinite session never expires');
  assert.equal(mobileSessionExpired(null, Date.now()), false, 'no meta is not expired');
  const pageSrc = fs.readFileSync(new URL('../src/app/m/page.tsx', import.meta.url), 'utf8');
  assert.match(pageSrc, /mobileSessionExpired\(storedMeta\)/);
  assert.match(pageSrc, /clearMobileCredential\(window\.sessionStorage, window\.localStorage\)/);
  assert.match(pageSrc, /m\.sessionExpired/);
  const i18n = fs.readFileSync(new URL('../src/lib/i18n-mobile.ts', import.meta.url), 'utf8');
  assert.equal((i18n.match(/'m\.sessionExpired':/g) || []).length, 9, 'session-expired copy exists in all 9 languages');
} finally {
  if (previousHome === undefined) delete process.env.OLYMPUS_HOME;
  else process.env.OLYMPUS_HOME = previousHome;
  fs.rmSync(HOME, { recursive: true, force: true });
}

console.log('mobile-session-cookie: finite session lifetime + revoke PASS');
