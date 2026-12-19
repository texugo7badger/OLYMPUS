#!/usr/bin/env node
/** An in-flight retry must not escape a newly discovered quota via fallback. */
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
process.env.OLYMPUS_RETRY_BACKOFF_MS = '0';
process.env.OLYMPUS_RETRY_JITTER = '0';

const lane = path.join(scratch, 'lane');
for (const dir of [lane, process.env.OLYMPUS_HOME, process.env.OLYMPUS_ROOT, process.env.OLYMPUS_VAULT]) {
  fs.mkdirSync(dir!, { recursive: true });
}
const config = JSON.stringify({ agent: { apollo: { model: 'local/race-fixture' } }, mcp: {} });
fs.writeFileSync(path.join(process.env.OLYMPUS_ROOT!, 'opencode.json'), config);
fs.writeFileSync(path.join(lane, 'opencode.json'), config);
fs.writeFileSync(path.join(lane, '.olympus-hop-overrides.json'), JSON.stringify({
  race: { lane: 'local/race-fixture' },
}));

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = process.env.OLYMPUS_TEST_SOURCE_ROOT || repo;
const moduleUrl = (rel: string) => pathToFileURL(path.join(source, rel)).href;
const { createHopTransport } = await import(moduleUrl('src/lib/hop-runtime/transport.ts'));
const { spawnHopDispatcher } = await import(moduleUrl('src/lib/hop-runtime/walker.ts'));
const { markLaneDead } = await import(moduleUrl('src/lib/lane-health.ts'));
const transport = createHopTransport('spawn');
const calls: string[] = [];
transport.run = async (request: { model: string }) => {
  calls.push(request.model);
  if (calls.length === 1) {
    // Another in-flight hop learned quota exhaustion during this attempt.
    markLaneDead(request.model, 'provider.quota', 60_000, 'other hop hit quota');
    return { code: 1, stdout: '', stderr: '503 provider overloaded', transport: 'spawn' };
  }
  return { code: 0, stdout: '', stderr: '', transport: 'spawn' };
};

const result = await spawnHopDispatcher(
  { id: 'race', god: 'apollo', prompt: 'fixture', artifacts: ['result.txt'] },
  { laneRoot: lane, prompt: 'fixture' },
);
console.log(JSON.stringify({ calls, ok: result.ok, errorClass: result.errorClass }));
assert.deepEqual(calls, ['local/race-fixture'], 'an in-flight retry must not dispatch a fallback after quota exhaustion');
assert.equal(result.ok, false);
assert.equal(result.errorClass, 'provider-quota');
console.log('quota dispatcher: concurrent quota information blocks retry and fallback');
