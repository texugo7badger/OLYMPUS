#!/usr/bin/env node
/** v0.1.57 — explicit method/path allowlist for revocable mobile device credentials. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const policy = await import(`${root}/src/lib/mobile-device-access.ts`);

const allowed = [
  ['GET', '/api/olympus/projects'],
  ['GET', '/api/olympus/projects/preview'],
  ['GET', '/api/olympus/projects/github'],
  ['GET', '/api/olympus/run-state'],
  ['GET', '/api/olympus/theme'],
  ['GET', '/api/olympus/briefing'],
  ['GET', '/api/olympus/mobile/presence'],
  ['POST', '/api/olympus/mobile/presence'],
  ['PUT', '/api/olympus/projects/active'],
  ['POST', '/api/olympus/action'],
  ['POST', '/api/olympus/walk/supervisor'],
  ['GET', '/api/olympus/global/resume'],
  ['POST', '/api/olympus/global/resume'],
  ['POST', '/api/olympus/global/chat'],
  ['POST', '/api/olympus/projects/preview'],
  ['POST', '/api/olympus/theme'],
  ['POST', '/api/olympus/prompt-queue'],
  ['PATCH', '/api/olympus/prompt-queue'],
  ['DELETE', '/api/olympus/prompt-queue'],
  ['POST', '/api/olympus/marks/send'],
  ['POST', '/api/olympus/studio/chat'],
  ['POST', '/api/olympus/studio/converse'],
  ['POST', '/api/olympus/studio/state'],
  ['POST', '/api/olympus/voice/listen'],
  ['POST', '/api/olympus/voice/speak'],
];
for (const [method, route] of allowed) {
  assert.equal(policy.isMobileDeviceRouteAllowed(method, route), true, `${method} ${route} should be allowed to the mobile client`);
}

const denied = [
  ['POST', '/api/olympus/mobile/tunnel'],
  ['GET', '/api/olympus/mobile/tunnel'],
  ['POST', '/api/olympus/mobile/pair'],
  ['POST', '/api/olympus/policy'],
  ['DELETE', '/api/olympus/projects'],
  ['GET', '/api/olympus/auth/status'],
  ['GET', '/api/olympus/voice/listen'],
  ['POST', '/api/olympus/voice/status'],
  ['GET', '/api/olympus/projects/../policy'],
  ['OPTIONS', '/api/olympus/projects'],
];
for (const [method, route] of denied) {
  assert.equal(policy.isMobileDeviceRouteAllowed(method, route), false, `${method} ${route} must not be available to a mobile device credential`);
}

assert.equal(typeof policy.isMobileDeviceActionAllowed, 'function');
assert.equal(policy.isMobileDeviceActionAllowed('POST', '/api/olympus/projects/preview', 'start'), true);
assert.equal(policy.isMobileDeviceActionAllowed('POST', '/api/olympus/projects/preview', 'stop'), true);
assert.equal(policy.isMobileDeviceActionAllowed('POST', '/api/olympus/projects/preview', 'stop-tunnel'), true);
assert.equal(policy.isMobileDeviceActionAllowed('POST', '/api/olympus/projects/preview', 'start-tunnel'), false);
assert.equal(policy.isMobileDeviceActionAllowed('POST', '/api/olympus/projects/preview', 'unknown'), false);
assert.equal(policy.isMobileDeviceActionAllowed('POST', '/api/olympus/global/resume', 'request-resume-all'), true);
assert.equal(policy.isMobileDeviceActionAllowed('POST', '/api/olympus/global/resume', 'approve-resume'), true);
assert.equal(policy.isMobileDeviceActionAllowed('POST', '/api/olympus/global/resume', 'stop'), false);
assert.equal(policy.isMobileDeviceActionAllowed('POST', '/api/olympus/global/chat', 'prompt'), true);
assert.equal(policy.isMobileDeviceActionAllowed('POST', '/api/olympus/global/chat', 'permission'), false);

const previewRoute = fs.readFileSync(`${root}/src/app/api/olympus/projects/preview/route.ts`, 'utf8');
assert.match(previewRoute, /isMobileDeviceCredentialRequest\(req\)[\s\S]*?isMobileDeviceActionAllowed/);
assert.match(previewRoute, /function describe\(slug: string, host: string \| null, allowAutoTunnel = true\)/);
assert.match(previewRoute, /const mobileDevice = isMobileDeviceCredentialRequest\(req\);[\s\S]*?describe\(slug, req\.headers\.get\('host'\), !mobileDevice\)/);
const activeProjectRoute = fs.readFileSync(`${root}/src/app/api/olympus/projects/active/route.ts`, 'utf8');
assert.match(activeProjectRoute, /export async function GET\(req: NextRequest\)[\s\S]*?requireReadAuth\(req\)/);
assert.match(activeProjectRoute, /export async function PUT\(req: NextRequest\)[\s\S]*?requireAuth\(req\)/);
assert.match(activeProjectRoute, /export async function POST\(req: NextRequest\)[\s\S]*?requireAuth\(req\)/);

console.log('mobile-device-access: explicit method/path allowlist and admin-route denial PASS');
