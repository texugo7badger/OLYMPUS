#!/usr/bin/env node
/** Exercise the real dispatcher with an in-memory transport, never a provider. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const scratch = process.env.OLYMPUS_QUOTA_FIXTURE;
assert.ok(scratch && path.isAbsolute(scratch));
assert.equal(process.env.HOME, scratch);
assert.equal(process.env.OLYMPUS_HOME, path.join(scratch, 'home'));
assert.equal(process.env.OLYMPUS_ROOT, path.join(scratch, 'root'));
assert.equal(process.env.OLYMPUS_VAULT, path.join(scratch, 'vault'));
process.env.OLYMPUS_HOP_TRANSPORT = 'spawn';
process.env.OLYMPUS_DECISION_LEDGER = '0';

const lane = path.join(scratch, 'lane');
for (const dir of [lane, process.env.OLYMPUS_HOME, process.env.OLYMPUS_ROOT, process.env.OLYMPUS_VAULT]) {
  fs.mkdirSync(dir!, { recursive: true });
}
const config = JSON.stringify({ agent: { apollo: { model: 'local/quota-fixture' } }, mcp: {} });
fs.writeFileSync(path.join(process.env.OLYMPUS_ROOT!, 'opencode.json'), config);
fs.writeFileSync(path.join(lane, 'opencode.json'), config);
fs.writeFileSync(path.join(lane, '.olympus-hop-overrides.json'), JSON.stringify({
  quota: { lane: 'local/quota-fixture' },
}));

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = process.env.OLYMPUS_TEST_SOURCE_ROOT || repo;
const moduleUrl = (rel: string) => pathToFileURL(path.join(source, rel)).href;
const { createHopTransport } = await import(moduleUrl('src/lib/hop-runtime/transport.ts'));
const { spawnHopDispatcher } = await import(moduleUrl('src/lib/hop-runtime/walker.ts'));
const { markLaneDead } = await import(moduleUrl('src/lib/lane-health.ts'));
const transport = createHopTransport('spawn');
const calls: string[] = [];
transport.run = async (request: { model?: string }) => {
  calls.push(request.model ?? '');
  return {
    code: 1,
    stdout: JSON.stringify({ type: 'error', error: { type: 'provider.quota', message: 'fixture quota exhausted', retryAfterMs: 60_000 } }),
    stderr: '',
    transport: 'spawn',
  };
};
const hop = { id: 'quota', god: 'apollo', prompt: 'fixture', artifacts: ['result.txt'] };
const context = { laneRoot: lane, prompt: 'fixture' };
const refused = await spawnHopDispatcher(hop, context);
console.log(JSON.stringify({ calls, ok: refused.ok, errorClass: refused.errorClass }));
assert.deepEqual(calls, ['local/quota-fixture'], 'a quota refusal must never dispatch a fallback lane');
assert.equal(refused.ok, false);
assert.equal(refused.errorClass, 'provider-quota');

calls.length = 0;
markLaneDead('local/quota-fixture', 'provider.quota', 60_000, 'fixture exhausted');
const alreadyExhausted = await spawnHopDispatcher(hop, context);
assert.deepEqual(calls, [], 'a known exhausted lane must not be silently skipped for another lane');
assert.equal(alreadyExhausted.ok, false);
assert.equal(alreadyExhausted.errorClass, 'provider-quota');

// Some transports report an unstructured 429 on stdout rather than a JSON
// error event or stderr. It must not become an artifact-rescuable "exit 1".
fs.writeFileSync(path.join(lane, '.olympus-hop-overrides.json'), JSON.stringify({
  quota: { lane: 'local/raw-429-fixture' },
}));
transport.run = async (request: { model?: string }) => {
  calls.push(request.model ?? '');
  return { code: 1, stdout: 'HTTP 429 Too Many Requests', stderr: '', transport: 'spawn' };
};
calls.length = 0;
const raw429 = await spawnHopDispatcher(hop, context);
assert.deepEqual(calls, ['local/raw-429-fixture']);
assert.equal(raw429.ok, false);
assert.equal(raw429.errorClass, 'provider-quota', 'an unstructured stdout 429 must remain a quota refusal');

// GO's router may otherwise replace the exhausted requested lane before the
// dispatcher checks its health. A manual lane selection is not permission to
// spend quota on a different model.
const goLane = 'opencode-go/deepseek-v4.1-flash';
fs.writeFileSync(path.join(lane, '.olympus-hop-overrides.json'), JSON.stringify({
  quota: { lane: goLane },
}));
markLaneDead(goLane, 'provider.quota', 60_000, 'fixture exhausted');
calls.length = 0;
const exhaustedGo = await spawnHopDispatcher(hop, context);
console.log(JSON.stringify({ goCalls: calls, ok: exhaustedGo.ok, errorClass: exhaustedGo.errorClass }));
assert.deepEqual(calls, [], 'an exhausted requested GO lane must not be rerouted');
assert.equal(exhaustedGo.ok, false);
assert.equal(exhaustedGo.errorClass, 'provider-quota');
console.log('quota dispatcher: fresh and already-known refusals stop before fallback');
