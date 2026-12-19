#!/usr/bin/env node
/** v0.1.57 — device credential auth: HTTPS origin binding, route scope, desktop compatibility. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NextRequest } from 'next/server';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-mobile-auth-'));
process.env.OLYMPUS_HOME = home;

try {
  const { createMobileDeviceStore } = await import(`${root}/src/lib/mobile-device-store.ts`);
  const { requireAuth, requireReadAuth } = await import(`${root}/src/lib/auth.ts`);
  const origin = 'https://companion.example.org';
  const store = createMobileDeviceStore(home);
  const issued = store.issue({ origin, now: Date.now() });
  const paired = store.redeem({ code: issued.code, origin, deviceName: 'Test phone', now: Date.now() });
  assert.equal(paired.ok, true);
  if (!paired.ok) throw new Error('pairing failed');
  fs.writeFileSync(path.join(home, 'network-mode'), 'tunnel\n', { mode: 0o600 });
  fs.writeFileSync(path.join(home, 'session-token'), 'desktop-session-token\n', { mode: 0o600 });

  function request(url: string, method: string, credential: string, requestOrigin: string | null = origin) {
    const headers = new Headers({
      host: new URL(url).host,
      authorization: `Bearer ${credential}`,
    });
    if (requestOrigin !== null) headers.set('origin', requestOrigin);
    return {
      method,
      headers,
      nextUrl: new URL(url),
      cookies: { get: () => undefined },
    } as any;
  }
  function proxiedRequest(method: string, credential: string, forwardedProto = 'https', forwardedHost = 'companion.example.org', internalProtocol = 'http:') {
    const headers = new Headers({
      host: '127.0.0.1:3737',
      'x-forwarded-proto': forwardedProto,
      'x-forwarded-host': forwardedHost,
      authorization: `Bearer ${credential}`,
      origin,
    });
    return {
      method,
      headers,
      nextUrl: new URL(`${internalProtocol}//127.0.0.1:3737/api/olympus/projects`),
      cookies: { get: () => undefined },
    } as any;
  }

  assert.equal(requireAuth(request(`${origin}/api/olympus/projects`, 'GET', paired.credential)), null);
  assert.equal(requireReadAuth(request(`${origin}/api/olympus/projects`, 'GET', paired.credential)), null);
  for (const route of ['/api/olympus/voice/listen', '/api/olympus/voice/speak']) {
    assert.equal(requireAuth(request(`${origin}${route}`, 'POST', paired.credential)), null, `${route} allowed`);
    assert.equal(requireAuth(request(`${origin}${route}`, 'POST', ''))?.status, 401, `${route} requires credential`);
    assert.equal(requireAuth(request(`${origin}${route}`, 'POST', paired.credential, 'https://attacker.example'))?.status, 401, `${route} origin bound`);
  }
  assert.equal(requireAuth(request(`${origin}/api/olympus/policy`, 'POST', paired.credential))?.status, 403, 'privileged route denied');
  assert.equal(requireAuth(request(`${origin}/api/olympus/mobile/tunnel`, 'POST', paired.credential))?.status, 403, 'tunnel admin denied');
  assert.equal(requireReadAuth(request(`${origin}/api/olympus/mobile/devices`, 'GET', paired.credential))?.status, 403, 'device list denied to device creds');
  assert.equal(requireAuth(request('http://companion.example.org/api/olympus/projects', 'GET', paired.credential))?.status, 401, 'plaintext refused');
  assert.equal(requireAuth(request(`${origin}/api/olympus/projects`, 'GET', paired.credential, 'https://attacker.example'))?.status, 401, 'origin bound');
  assert.equal(requireAuth(proxiedRequest('GET', paired.credential)), null, 'tunnel forwarded https accepted');
  assert.equal(requireAuth(proxiedRequest('GET', paired.credential, 'https', 'companion.example.org', 'https:')), null, 'proxy https url accepted');
  assert.equal(requireAuth(proxiedRequest('GET', paired.credential, 'http'))?.status, 401, 'forwarded downgrade refused');
  assert.equal(requireAuth(proxiedRequest('GET', paired.credential, 'https', 'attacker.example'))?.status, 401, 'forwarded host must match');
  assert.equal(requireAuth(request(`${origin}/api/olympus/policy`, 'POST', 'desktop-session-token')), null, 'desktop session keeps authority');

  const localOrigin = 'https://localhost:3737';
  const localIssued = store.issue({ origin: localOrigin, now: Date.now() });
  const localPaired = store.redeem({ code: localIssued.code, origin: localOrigin, deviceName: 'Local test phone', now: Date.now() });
  assert.equal(localPaired.ok, true);
  if (!localPaired.ok) throw new Error('local pairing failed');
  fs.writeFileSync(path.join(home, 'network-mode'), 'local\n', { mode: 0o600 });
  const localRequest = (route: string, method: string) => ({
    method,
    headers: new Headers({ host: 'localhost:3737', origin: localOrigin, authorization: `Bearer ${localPaired.credential}` }),
    nextUrl: new URL(`${localOrigin}${route}`),
    cookies: { get: () => undefined },
  }) as any;
  assert.equal(requireAuth(localRequest('/api/olympus/projects', 'GET')), null, 'local https device usable');
  assert.equal(requireAuth(localRequest('/api/olympus/policy', 'POST'))?.status, 403, 'local bypass does not expand scope');

  // A revoked device is rejected immediately.
  store.revokeDevice(paired.device.id, Date.now());
  assert.equal(requireAuth(request(`${origin}/api/olympus/projects`, 'GET', paired.credential))?.status, 401, 'revoked device rejected');

  // Tunnel proxy: cloudflared forwards the public HTTPS host to the loopback
  // listener; same-origin pairing POST must reach the handler, foreign origins
  // stay forbidden.
  const { proxy } = await import(`${root}/src/proxy.ts`);
  fs.writeFileSync(path.join(home, 'network-mode'), 'tunnel\n', { mode: 0o600 });
  const proxied = (originHeader: string) => proxy(new NextRequest('http://127.0.0.1:3737/api/olympus/mobile/session', {
    method: 'POST',
    headers: {
      host: '127.0.0.1:3737',
      'x-forwarded-proto': 'https',
      'x-forwarded-host': 'companion.example.org',
      origin: originHeader,
    },
  })).status;
  assert.equal(proxied('https://companion.example.org'), 200, 'tunnel same-origin pairing POST passes the proxy');
  assert.equal(proxied('https://attacker.example'), 403, 'tunnel foreign origin is forbidden');
  assert.equal(proxy(new NextRequest('http://127.0.0.1:3737/api/olympus/health', {
    headers: { host: '127.0.0.1:3737', 'x-forwarded-proto': 'https', 'x-forwarded-host': 'companion.example.org' },
  })).status, 401, 'tunnel unauthenticated API remains gated');
} finally {
  fs.rmSync(home, { recursive: true, force: true });
}

console.log('mobile-device-auth: HTTPS origin binding, route scope and desktop compatibility PASS');
