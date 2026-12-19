#!/usr/bin/env node
/**
 * A previously quota-parked hop cannot be completed from stale disk artifacts,
 * and an automatic retry cannot dispatch it without renewed authorization.
 * The injected dispatcher performs no model or network calls.
 * License: AGPL-3.0-or-later.
 */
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
const plan = {
  version: 1,
  laneRoot: lane,
  hops: [
    { id: 'first', god: 'apollo', prompt: 'first', artifacts: ['first.txt'], verify: { review: 'deterministic', checks: ['file-exists:first.txt'] } },
    { id: 'second', god: 'apollo', prompt: 'second', artifacts: ['second.txt'], after: ['first'] },
  ],
};
const first = await walkPlan({
  plan, stateDir: state,
  dispatcher: async () => ({
    ok: false, exitCode: 1, output: '', tokensIn: null, tokensOut: null,
    retriesAbsorbed: 0, exhausted: false, error: 'provider quota exhausted', errorClass: 'provider.quota',
  }),
});
assert.equal(first.parked?.failureClass, 'provider-quota');
fs.writeFileSync(path.join(lane, 'first.txt'), 'untrusted artifact after the quota refusal');

const automaticCalls: string[] = [];
const automatic = await walkPlan({
  plan, stateDir: state, resume: true, keepQuarantine: true, retryParkedHop: true, unattended: true,
  dispatcher: async (hop: { id: string; artifacts: string[] }) => {
    automaticCalls.push(hop.id);
    fs.writeFileSync(path.join(lane, hop.artifacts[0]), 'unexpected automatic dispatch');
    return { ok: true, exitCode: 0, output: '', tokensIn: 1, tokensOut: 1, retriesAbsorbed: 0, exhausted: false };
  },
});
console.log(JSON.stringify({ automaticCalls, completed: automatic.completed, parked: automatic.parked }));
assert.deepEqual(automaticCalls, [], 'automatic retry must not dispatch after a quota park');
assert.equal(automatic.completed.includes('first'), false, 'preflight must not rescue the quota-parked hop');
assert.equal(automatic.parked?.failureClass, 'provider-quota');

const manualCalls: string[] = [];
const manual = await walkPlan({
  plan, stateDir: state, resume: true,
  dispatcher: async (hop: { id: string; artifacts: string[] }) => {
    manualCalls.push(hop.id);
    fs.writeFileSync(path.join(lane, hop.artifacts[0]), 'new, verified fixture output');
    return { ok: true, exitCode: 0, output: '', tokensIn: 1, tokensOut: 1, retriesAbsorbed: 0, exhausted: false };
  },
});
assert.deepEqual(manualCalls, ['first', 'second'], 'explicit resume must execute the failed hop before its dependent');
assert.deepEqual(manual.completed, ['first', 'second']);
assert.equal(manual.parked, null);
console.log('quota park resume: automatic retry held; explicit retry ran the correct hop');
