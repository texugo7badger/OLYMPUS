#!/usr/bin/env node
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let mobileSession;
try {
  mobileSession = await import(`${root}/src/lib/mobile-session.ts`);
} catch (error) {
  assert.fail(`mobile-session module is missing: ${error.code || error.message}`);
}

class MemoryStorage {
  values = new Map();
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, String(value)); }
  removeItem(key) { this.values.delete(key); }
}

const session = new MemoryStorage();
const persistent = new MemoryStorage();
persistent.setItem('olympus:mobile-token', 'legacy-desktop-session-bearer');
assert.equal(mobileSession.readMobileCredential(session, persistent), null, 'legacy localStorage bearers are discarded');
assert.equal(persistent.getItem('olympus:mobile-token'), null, 'legacy bearer is removed during migration');

const credential = `oly_device_${'a'.repeat(43)}`;
mobileSession.writeMobileCredential(session, credential);
assert.equal(mobileSession.readMobileCredential(session, persistent), credential);
assert.throws(() => mobileSession.writeMobileCredential(session, 'desktop-session-token'), /invalid mobile credential/);
mobileSession.clearMobileCredential(session, persistent);
assert.equal(session.getItem(mobileSession.MOBILE_CREDENTIAL_KEY), null);

let call;
const redeemed = await mobileSession.redeemMobilePairingCode({
  code: 'b'.repeat(43),
  origin: 'https://companion.example.org',
  deviceName: 'Test phone',
  fetcher: async (url, init) => {
    call = { url, init };
    return {
      ok: true,
      status: 200,
      json: async () => ({ ok: true, credential }),
    };
  },
});
assert.equal(redeemed, credential);
assert.equal(call.url, '/api/olympus/mobile/session');
assert.equal(call.init.method, 'POST');
assert.equal(call.init.cache, 'no-store');
assert.equal(call.init.redirect, 'error', 'pairing codes must not be sent through redirects');
assert.equal(JSON.parse(call.init.body).code, 'b'.repeat(43));
assert.equal(call.init.body.includes('desktop-session-token'), false);

let httpCall;
const httpRedeemed = await mobileSession.redeemMobilePairingCode({
  code: 'b'.repeat(43),
  origin: 'http://192.168.1.20:3737',
  deviceName: 'LAN phone',
  fetcher: async (url, init) => {
    httpCall = { url, init };
    return { ok: true, status: 200, json: async () => ({ ok: true, credential }) };
  },
});
assert.equal(httpRedeemed, credential);
assert.equal(httpCall.url, '/api/olympus/mobile/session');
assert.equal(httpCall.init.redirect, 'error');

await assert.rejects(
  mobileSession.redeemMobilePairingCode({
    code: 'b'.repeat(43),
    origin: 'ftp://companion.example.org',
    deviceName: 'Test phone',
    fetcher: async () => { throw new Error('must not fetch over FTP'); },
  }),
  /HTTP\(S\)/,
);

await assert.rejects(
  mobileSession.redeemMobilePairingCode({
    code: 'b'.repeat(43),
    origin: 'https://companion.example.org',
    deviceName: 'Test phone',
    fetcher: async () => ({ ok: false, status: 401, json: async () => ({ error: 'expired' }) }),
  }),
  /Pairing code was rejected/,
);

console.log('mobile-session: legacy bearer migration, tab-scoped credential and HTTP(S) redemption PASS');
