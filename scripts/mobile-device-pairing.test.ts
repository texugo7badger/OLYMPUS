#!/usr/bin/env node
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pairing;
try {
  pairing = await import(`${ROOT}/src/lib/mobile-device-pairing.ts`);
} catch (error) {
  assert.fail(`mobile-device-pairing module is missing: ${error.code || error.message}`);
}

const origin = 'https://olympus.example.net';
const start = 1_800_000_000_000;
let state = pairing.emptyMobilePairingState();

const issued = pairing.issueMobilePairing(state, { origin, now: start });
state = issued.state;
assert.match(issued.code, /^[A-Za-z0-9_-]{40,}$/);
assert.equal(issued.expiresAt, start + pairing.PAIRING_CODE_TTL_MS);
assert.equal(JSON.stringify(state).includes(issued.code), false, 'persisted state must not contain the one-time code');

const wrongHost = pairing.redeemMobilePairing(state, {
  code: issued.code,
  origin: 'https://attacker.example',
  deviceName: 'Phone',
  now: start + 1,
});
assert.equal(wrongHost.ok, false);
assert.equal(wrongHost.reason, 'wrong-origin');
assert.equal(wrongHost.state.devices.length, 0);

const redeemed = pairing.redeemMobilePairing(state, {
  code: issued.code,
  origin,
  deviceName: 'My Android',
  now: start + 2,
});
assert.equal(redeemed.ok, true);
state = redeemed.state;
assert.equal(pairing.verifyMobileDeviceCredential(state, redeemed.credential, origin)?.id, redeemed.device.id);
assert.equal(pairing.verifyMobileDeviceCredential(state, redeemed.credential, 'https://attacker.example'), null);
assert.equal(JSON.stringify(state).includes(redeemed.credential), false, 'device credential must never be persisted');
assert.equal(JSON.stringify(pairing.publicMobileDevice(redeemed.device)).includes('verifier'), false);

const replay = pairing.redeemMobilePairing(state, {
  code: issued.code,
  origin,
  deviceName: 'Second phone',
  now: start + 3,
});
assert.equal(replay.ok, false);
assert.equal(replay.reason, 'invalid-code');

const secondCode = pairing.issueMobilePairing(state, { origin, now: start + 4 });
assert.match(secondCode.pairingId, /^[0-9a-f-]{36}$/);
const cancelled = pairing.revokeMobilePairing(secondCode.state, secondCode.pairingId);
assert.equal(pairing.redeemMobilePairing(cancelled, {
  code: secondCode.code,
  origin,
  deviceName: 'Cancelled phone',
  now: start + 5,
}).reason, 'invalid-code');
const expired = pairing.redeemMobilePairing(secondCode.state, {
  code: secondCode.code,
  origin,
  deviceName: 'Expired phone',
  now: secondCode.expiresAt + 1,
});
assert.equal(expired.ok, false);
assert.equal(expired.reason, 'expired');
assert.equal(expired.state.devices.length, 1);
assert.equal(expired.state.pairings.length, 0);

const thirdCode = pairing.issueMobilePairing(state, { origin, now: start + 5 });
const third = pairing.redeemMobilePairing(thirdCode.state, {
  code: thirdCode.code,
  origin,
  deviceName: 'Tablet',
  now: start + 6,
});
assert.equal(third.ok, true);
state = third.state;
state = pairing.revokeMobileDevice(state, redeemed.device.id, start + 7);
assert.equal(pairing.verifyMobileDeviceCredential(state, redeemed.credential, origin), null);
assert.equal(pairing.verifyMobileDeviceCredential(state, third.credential, origin)?.id, third.device.id);

assert.throws(() => pairing.issueMobilePairing(state, { origin: 'https://user:pass@example.net', now: start }));
assert.throws(() => pairing.issueMobilePairing(state, { origin: 'https://example.net/path', now: start }));
assert.throws(() => pairing.issueMobilePairing(state, { origin: 'ftp://example.net', now: start }));
// v0.2.4 — direct LAN pairing accepts an exact HTTP origin outside tunnel mode.
const httpCode = pairing.issueMobilePairing(state, { origin: 'http://192.168.1.20:3737', now: start + 10 });
const httpRedeemed = pairing.redeemMobilePairing(httpCode.state, {
  code: httpCode.code,
  origin: 'http://192.168.1.20:3737',
  deviceName: 'LAN phone',
  now: start + 11,
});
assert.equal(httpRedeemed.ok, true);
assert.equal(pairing.verifyMobileDeviceCredential(httpRedeemed.state, httpRedeemed.credential, 'http://192.168.1.20:3737', start + 12)?.id, httpRedeemed.device.id);
assert.equal(pairing.verifyMobileDeviceCredential(httpRedeemed.state, httpRedeemed.credential, 'http://192.168.1.21:3737', start + 12), null);

// v0.2.4 — infinite (default) and finite sessions.
const infiniteCode = pairing.issueMobilePairing(state, { origin, now: start + 20 });
const infinite = pairing.redeemMobilePairing(infiniteCode.state, { code: infiniteCode.code, origin, deviceName: 'Infinite', now: start + 21 });
assert.equal(infinite.ok, true);
if (infinite.ok) {
  assert.equal(infinite.device.expiresAt, null);
  assert.equal(pairing.verifyMobileDeviceCredential(infinite.state, infinite.credential, origin, start + 999_999_999)?.id, infinite.device.id);
}
const finiteCode = pairing.issueMobilePairing(state, { origin, now: start + 30, sessionTtlMs: pairing.MOBILE_SESSION_MODES['24h'] });
const finite = pairing.redeemMobilePairing(finiteCode.state, { code: finiteCode.code, origin, deviceName: 'Timed', now: start + 31 });
assert.equal(finite.ok, true);
if (finite.ok) {
  assert.equal(finite.device.expiresAt, start + 31 + pairing.MOBILE_SESSION_MODES['24h']);
  assert.equal(pairing.verifyMobileDeviceCredential(finite.state, finite.credential, origin, finite.device.expiresAt! - 1)?.id, finite.device.id);
  assert.equal(pairing.verifyMobileDeviceCredential(finite.state, finite.credential, origin, finite.device.expiresAt!), null);
}
const allRevoked = pairing.revokeAllMobileDevices(state, start + 40);
assert.equal(allRevoked.devices.every((device) => device.revokedAt !== null), true);
assert.equal(pairing.parseMobileSessionMode('infinite')?.ttlMs, null);
assert.equal(pairing.parseMobileSessionMode('24h')?.ttlMs, pairing.MOBILE_SESSION_MODES['24h']);
assert.equal(pairing.parseMobileSessionMode('forever'), null);
assert.equal(pairing.verifyMobileDeviceCredential(state, 'not-a-device-token', origin), null);
assert.deepEqual(pairing.revokeMobileDevice(state, 'missing-device', start), state);

console.log('mobile-device-pairing: one-use, origin-bound, expiring, session-length and revocable credentials PASS');
