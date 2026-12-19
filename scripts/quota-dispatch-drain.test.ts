#!/usr/bin/env node
/** Quota stops retries inside another already-running hop, even on a different lane. */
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
process.env.OLYMPUS_HOP_CONCURRENCY = '2';
process.env.OLYMPUS_HOP_PER_POOL = '2';
process.env.OLYMPUS_HOP_AIMD = '0';
process.env.OLYMPUS_RETRY_BACKOFF_MS = '0';
process.env.OLYMPUS_RETRY_JITTER = '0';

const lane = path.join(scratch, 'lane');
const state = path.join(scratch, 'state');
for (const dir of [lane, state, process.env.OLYMPUS_HOME, process.env.OLYMPUS_ROOT, process.env.OLYMPUS_VAULT]) {
  fs.mkdirSync(dir!, { recursive: true });
}
const config = JSON.stringify({ agent: { apollo: { model: 'local/fixture' } }, mcp: {} });
fs.writeFileSync(path.join(process.env.OLYMPUS_ROOT!, 'opencode.json'), config);
fs.writeFileSync(path.join(lane, 'opencode.json'), config);
fs.writeFileSync(path.join(lane, '.olympus-hop-overrides.json'), JSON.stringify({
  first: { lane: 'local/quota-fixture' },
  second: { lane: 'local/slow-fixture' },
}));
fs.writeFileSync(path.join(process.env.OLYMPUS_HOME!, 'memory-pressure.json'), JSON.stringify({
  pressure: false, availableMB: 8192, swapFreeMB: 4096, swapUsedPct: 0, at: new Date().toISOString(),
}));

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const moduleUrl = (rel: string) => pathToFileURL(path.join(repo, rel)).href;
const { createHopTransport } = await import(moduleUrl('src/lib/hop-runtime/transport.ts'));
const { walkPlan } = await import(moduleUrl('src/lib/hop-runtime/walker.ts'));
const transport = createHopTransport('spawn');
let slowStarted!: () => void;
const slowReady = new Promise<void>((resolve) => { slowStarted = resolve; });
let releaseSlow!: () => void;
const quotaParked = new Promise<void>((resolve) => { releaseSlow = resolve; });
const calls: string[] = [];
let durableParkAtEvent: string | null = null;
transport.run = async (request: { model: string }) => {
  calls.push(request.model);
  if (request.model === 'local/quota-fixture') {
    await slowReady;
    return {
      code: 1, stdout: JSON.stringify({ type: 'error', error: { type: 'provider.quota', message: 'fixture exhausted' } }),
      stderr: '', transport: 'spawn',
    };
  }
  if (calls.filter((model) => model === 'local/slow-fixture').length === 1) {
    slowStarted();
    await quotaParked;
    return { code: 1, stdout: '', stderr: '503 provider overloaded', transport: 'spawn' };
  }
  fs.writeFileSync(path.join(lane, 'second.txt'), 'unexpected retry');
  return { code: 0, stdout: '', stderr: '', transport: 'spawn' };
};

const result = await walkPlan({
  plan: {
    version: 1, laneRoot: lane,
    hops: [
      { id: 'first', god: 'apollo', prompt: 'first', artifacts: ['first.txt'] },
      { id: 'second', god: 'apollo', prompt: 'second', artifacts: ['second.txt'] },
    ],
  },
  stateDir: state,
  onEvent: (event: { type: string; hop?: string }) => {
    if (event.type === 'hop_parked' && event.hop === 'first') {
      queueMicrotask(() => {
        const saved = JSON.parse(fs.readFileSync(path.join(state, '.olympus-hop-state.json'), 'utf8'));
        durableParkAtEvent = saved.parked?.hopId ?? null;
      });
      releaseSlow();
    }
  },
});
console.log(JSON.stringify({ calls, completed: result.completed, parked: result.parked }));
assert.deepEqual(calls, ['local/quota-fixture', 'local/slow-fixture'], 'no in-flight hop may retry after a quota stop');
assert.equal(result.parked?.hopId, 'first');
assert.equal(result.parked?.failureClass, 'provider-quota');
assert.deepEqual(result.completed, []);
assert.equal(durableParkAtEvent, 'first', 'the quota park must reach disk before in-flight work drains');
console.log('quota dispatcher: in-flight retries stop after a different lane reaches quota');
