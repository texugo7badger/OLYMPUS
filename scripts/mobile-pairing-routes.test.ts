#!/usr/bin/env node
/** v0.1.57 — HTTPS-only one-use redemption, replay, concurrency, device listing/revocation. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NextRequest } from 'next/server';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-pair-routes-'));
process.env.OLYMPUS_HOME = home;
fs.writeFileSync(path.join(home, 'network-mode'), 'tunnel\n', { mode: 0o600 });
fs.writeFileSync(path.join(home, 'session-token'), 'synthetic-desktop-session-token\n', { mode: 0o600 });

try {
  const [{ GET: issuePairing }, { POST: redeemPairing }, { GET: listDevices, DELETE: revokeDevice }] = await Promise.all([
    import(`${root}/src/app/api/olympus/mobile/pair/route.ts`),
    import(`${root}/src/app/api/olympus/mobile/session/route.ts`),
    import(`${root}/src/app/api/olympus/mobile/devices/route.ts`),
  ]);

  const issuedResponse = await issuePairing(new NextRequest('https://companion.example.org/api/olympus/mobile/pair', {
    headers: { host: 'companion.example.org', authorization: 'Bearer synthetic-desktop-session-token' },
  }));
  assert.equal(issuedResponse.status, 200);
  const issued = await issuedResponse.json();
  assert.equal(issued.ok, true);
  assert.equal(issued.urlSecure, true);
  const pairUrl = new URL(issued.url);
  assert.equal(pairUrl.origin, 'https://companion.example.org');
  assert.equal(pairUrl.pathname, '/m');
  const code = new URLSearchParams(pairUrl.hash.slice(1)).get('pair');
  assert.match(code || '', /^[A-Za-z0-9_-]{40,}$/);
  assert.equal(issued.url.includes('synthetic-desktop-session-token'), false);
  assert.equal(JSON.stringify(issued).includes('synthetic-desktop-session-token'), false, 'secure pairing payload never carries the desktop token');
  assert.ok(String(issued.qr || '').startsWith('data:image/png'), 'secure pairing QR present');
  assert.ok(issued.widgetUrl.includes('/m/widget#pair='), 'secure widget pairing URL present');

  const redeem = (url: string, pairingCode: string, requestOrigin = 'https://companion.example.org') => redeemPairing(new NextRequest(url, {
    method: 'POST',
    headers: { host: new URL(url).host, 'content-type': 'application/json', origin: requestOrigin },
    body: JSON.stringify({ code: pairingCode, deviceName: 'Test phone' }),
  }));
  const url = 'https://companion.example.org/api/olympus/mobile/session';
  const results = await Promise.all([redeem(url, code), redeem(url, code)]);
  assert.equal(results.filter((response) => response.status === 200).length, 1, 'concurrent redemption issues exactly one credential');
  assert.equal(results.filter((response) => response.status !== 200).length, 1, 'the losing redemption fails');
  const winner = results.find((response) => response.status === 200)!;
  const body = await winner.json();
  assert.match(body.credential, /^oly_device_[A-Za-z0-9_-]{43}$/);
  assert.equal(JSON.stringify(body).includes('synthetic-desktop-session-token'), false);
  assert.equal(winner.headers.get('set-cookie'), null, 'credentials are returned for client memory, not a broad session cookie');

  const devicesResponse = await listDevices(new NextRequest('https://companion.example.org/api/olympus/mobile/devices', {
    headers: { authorization: 'Bearer synthetic-desktop-session-token' },
  }));
  const devicesBody = await devicesResponse.json();
  assert.equal(devicesResponse.status, 200);
  assert.equal(devicesBody.devices.length, 1);
  assert.equal(JSON.stringify(devicesBody).includes(body.credential), false);
  assert.equal(JSON.stringify(devicesBody).includes('verifier'), false);
  const revokeResponse = await revokeDevice(new NextRequest('https://companion.example.org/api/olympus/mobile/devices', {
    method: 'DELETE',
    headers: { authorization: 'Bearer synthetic-desktop-session-token', 'content-type': 'application/json' },
    body: JSON.stringify({ deviceId: body.device.id }),
  }));
  assert.equal(revokeResponse.status, 200);
  assert.equal((await revokeResponse.json()).revoked, true);

  const replay = await redeem(url, code);
  assert.equal(replay.status, 401, 'a consumed code cannot be replayed');

  const nextIssue = await issuePairing(new NextRequest('https://companion.example.org/api/olympus/mobile/pair', {
    headers: { host: 'companion.example.org', authorization: 'Bearer synthetic-desktop-session-token' },
  }));
  const nextBody = await nextIssue.json();
  const nextCode = new URLSearchParams(new URL(nextBody.url).hash.slice(1)).get('pair')!;
  const plainResponse = await redeem(url.replace('https:', 'http:'), nextCode);
  assert.equal(plainResponse.status, 403, 'plain HTTP redemption is rejected even with a valid code');

  const wrongOrigin = await redeem(url, 'A'.repeat(43), 'https://attacker.example');
  assert.equal(wrongOrigin.status, 403);

  // Legacy token exchange still works (desktop session cookie path).
  const legacy = await redeemPairing(new NextRequest(url, {
    method: 'POST',
    headers: { host: 'companion.example.org', 'content-type': 'application/json', origin: 'https://companion.example.org' },
    body: JSON.stringify({ token: 'synthetic-desktop-session-token' }),
  }));
  assert.equal(legacy.status, 200);
  assert.match(legacy.headers.get('set-cookie') || '', /olympus_token=/);
} finally {
  fs.rmSync(home, { recursive: true, force: true });
}

console.log('mobile-pairing-routes: HTTPS-only one-use redemption, replay and concurrency PASS');
