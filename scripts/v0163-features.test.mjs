#!/usr/bin/env node
/**
 * v0163-features.test.mjs — v0.1.63: controlled dispatch and resume via MCP.
 *
 * Run: npx tsx scripts/v0163-features.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  checkIdempotency, guardResume, readIdempotency, recordIdempotency,
  validateControlRequest,
} from '../src/lib/mcp-control.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ' — ' + String(detail).slice(0, 240)}`);
  if (!ok) failures++;
}

const base = { action: 'dispatch', slug: 'aime', prompt: 'tighten the onboarding flow', confirm: true, idempotencyKey: 'key-0001-abcdef' };
const okReq = validateControlRequest(base);
check('M1: valid dispatch requires confirm + idempotencyKey and accepts a prompt',
  okReq.ok && okReq.request?.action === 'dispatch' && okReq.request?.slug === 'aime');
check('M2: explicit confirm is mandatory',
  !validateControlRequest({ ...base, confirm: false }).ok && !validateControlRequest({ ...base, confirm: undefined }).ok);
check('M3: slug and idempotency key are validated (no traversal, bounded)',
  !validateControlRequest({ ...base, slug: '../etc' }).ok && !validateControlRequest({ ...base, slug: 'a/b' }).ok
  && !validateControlRequest({ ...base, idempotencyKey: 'short' }).ok && !validateControlRequest({ ...base, idempotencyKey: 'bad key with spaces' }).ok);
check('M4: dispatch needs a prompt; resume refuses a prompt',
  !validateControlRequest({ ...base, prompt: '' }).ok
  && validateControlRequest({ action: 'resume', slug: 'aime', confirm: true, idempotencyKey: 'key-0002-abcdef' }).ok
  && !validateControlRequest({ action: 'resume', slug: 'aime', prompt: 'x', confirm: true, idempotencyKey: 'key-0002-abcdef' }).ok);

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-mcp-control-'));
recordIdempotency(home, 'key-0001-abcdef', { ok: true, action: 'dispatch', queued: 'pq-1' });
check('M5: idempotency cache replays the cached result for the same key',
  JSON.stringify(checkIdempotency(home, 'key-0001-abcdef')) === JSON.stringify({ ok: true, action: 'dispatch', queued: 'pq-1' })
  && checkIdempotency(home, 'other-key') === null && Object.keys(readIdempotency(home)).length === 1);
check('M6: resume guard refuses missing lane/plan, paused, running; allows clean resume',
  guardResume({ laneExists: false, planExists: true, paused: false, lockAlive: false, supervisorAlive: false }).reason === 'lane-not-found'
  && guardResume({ laneExists: true, planExists: false, paused: false, lockAlive: false, supervisorAlive: false }).reason === 'no-dispatch-plan'
  && guardResume({ laneExists: true, planExists: true, paused: true, lockAlive: false, supervisorAlive: false }).reason === 'paused-by-user'
  && guardResume({ laneExists: true, planExists: true, paused: false, lockAlive: true, supervisorAlive: false }).reason === 'already-running'
  && guardResume({ laneExists: true, planExists: true, paused: false, lockAlive: false, supervisorAlive: true }).reason === 'already-running'
  && guardResume({ laneExists: true, planExists: true, paused: false, lockAlive: false, supervisorAlive: false }).ok === true);
fs.rmSync(home, { recursive: true, force: true });

const route = read('src/app/api/olympus/mcp/control/route.ts');
check('M7: control API is auth-gated, explicit and delegates to existing guards',
  /requireAuth/.test(route) && /validateControlRequest/.test(route) && /checkIdempotency/.test(route) && /recordIdempotency/.test(route)
  && /enqueuePrompt/.test(route) && /startDetachedWalk/.test(route) && /guardResume/.test(route) && /isPaused/.test(route) && /readWalkLock/.test(route)
  && /NO_CACHE_HEADERS/.test(route));
check('M8: prompt queue accepts the mcp source', /'mcp'/.test(read('src/lib/prompt-queue.ts')));

const server = read('scripts/mcp-craft-server.mjs');
check('M9: MCP server exposes olympus_dispatch and olympus_resume with confirm=true schema',
  server.includes("name: 'olympus_dispatch'") && server.includes("name: 'olympus_resume'")
  && /confirm: \{ type: 'boolean', const: true/.test(server) && /idempotencyKey/.test(server)
  && /api\/olympus\/mcp\/control/.test(server));
const init = spawnSync(process.execPath, [path.join(ROOT, 'scripts/mcp-craft-server.mjs')], {
  cwd: ROOT, encoding: 'utf-8', input: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) + '\n' + JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) + '\n', timeout: 15000,
  env: { ...process.env, HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-mcp63-')), OLYMPUS_CRAFT_MAX_INSTANCES: '99' },
});
const lines = String(init.stdout || '').trim().split('\n').map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
const tools = lines.find((l) => Array.isArray(l.result?.tools))?.result?.tools || [];
check('M10: stdio tools/list advertises the controlled execution tools',
  tools.some((t) => t.name === 'olympus_dispatch') && tools.some((t) => t.name === 'olympus_resume'),
  tools.map((t) => t.name).join(','));
const refused = spawnSync(process.execPath, [path.join(ROOT, 'scripts/mcp-craft-server.mjs')], {
  cwd: ROOT, encoding: 'utf-8', input: JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'olympus_dispatch', arguments: { slug: 'aime', prompt: 'x', confirm: false, idempotencyKey: 'key-0003-abcdef' } } }) + '\n', timeout: 15000,
  env: { ...process.env, HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-mcp63b-')), OLYMPUS_CRAFT_MAX_INSTANCES: '99' },
});
check('M11: MCP call without explicit confirm is refused before any network call',
  /confirm=true|explicit/i.test(String(refused.stdout || '')) && /isError":true/.test(String(refused.stdout || '')), String(refused.stdout || '').slice(0, 160));

console.log(failures ? `\nv0163-features: ${failures} failure(s)` : '\nv0163-features: all checks passed');
process.exit(failures ? 1 : 0);
