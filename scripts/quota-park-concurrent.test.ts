#!/usr/bin/env node
/** In-flight work drains after a quota refusal; no new hop is launched. */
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
process.env.OLYMPUS_HOP_CONCURRENCY = '2';
process.env.OLYMPUS_HOP_PER_POOL = '2';
process.env.OLYMPUS_HOP_AIMD = '0';

const lane = path.join(scratch, 'lane');
const state = path.join(scratch, 'state');
for (const dir of [lane, state, process.env.OLYMPUS_HOME, process.env.OLYMPUS_ROOT, process.env.OLYMPUS_VAULT]) {
  fs.mkdirSync(dir!, { recursive: true });
}
fs.writeFileSync(path.join(process.env.OLYMPUS_ROOT!, 'opencode.json'), JSON.stringify({ agent: {}, mcp: {} }));
fs.writeFileSync(path.join(process.env.OLYMPUS_HOME!, 'memory-pressure.json'), JSON.stringify({
  pressure: false, availableMB: 8192, swapFreeMB: 4096, swapUsedPct: 0, at: new Date().toISOString(),
}));

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = process.env.OLYMPUS_TEST_SOURCE_ROOT || repo;
const { walkPlan } = await import(pathToFileURL(path.join(source, 'src/lib/hop-runtime/walker.ts')).href);
let secondStarted!: () => void;
const secondReady = new Promise<void>((resolve) => { secondStarted = resolve; });
let releaseSecond!: () => void;
const quotaParked = new Promise<void>((resolve) => { releaseSecond = resolve; });
const calls: string[] = [];
const result = await walkPlan({
  plan: {
    version: 1,
    laneRoot: lane,
    hops: ['first', 'second', 'third'].map((id) => ({
      id, god: 'apollo', prompt: id, artifacts: [`${id}.txt`],
    })),
  },
  stateDir: state,
  onEvent: (event: { type: string; hop?: string }) => {
    if (event.type === 'hop_parked' && event.hop === 'first') releaseSecond();
  },
  dispatcher: async (hop: { id: string }) => {
    calls.push(hop.id);
    if (hop.id === 'first') {
      await secondReady;
      return { ok: false, exitCode: 1, output: '', tokensIn: null, tokensOut: null, retriesAbsorbed: 0, exhausted: false, error: 'HTTP 429 Too Many Requests' };
    }
    if (hop.id === 'second') {
      secondStarted();
      await quotaParked;
      return { ok: false, exitCode: 1, output: '', tokensIn: null, tokensOut: null, retriesAbsorbed: 0, exhausted: false, error: 'ECONNRESET' };
    }
    fs.writeFileSync(path.join(lane, `${hop.id}.txt`), 'unexpected');
    return { ok: true, exitCode: 0, output: '', tokensIn: 1, tokensOut: 1, retriesAbsorbed: 0, exhausted: false };
  },
});

const saved = JSON.parse(fs.readFileSync(path.join(state, '.olympus-hop-state.json'), 'utf8'));
console.log(JSON.stringify({ calls, parked: result.parked, parks: Object.keys(saved.parks ?? {}) }));
assert.deepEqual(calls, ['first', 'second'], 'no new hop may launch after the quota refusal');
assert.equal(result.parked?.hopId, 'first', 'later in-flight failures must not hide the quota stop');
assert.equal(result.parked?.failureClass, 'provider-quota');
assert.ok(saved.parks.second, 'the other in-flight failure remains available in the park map');
assert.deepEqual(saved.inFlight, []);
console.log('quota park concurrency: in-flight work drained, no new dispatch, quota remains visible');
