#!/usr/bin/env node
/**
 * Contract regression for a quota refusal when an old artifact already exists.
 * Uses an injected dispatcher and a scratch project; never calls a provider.
 * Run with isolated HOME, OLYMPUS_HOME, OLYMPUS_ROOT and OLYMPUS_VAULT.
 * License: AGPL-3.0-or-later.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const scratch = process.env.OLYMPUS_QUOTA_FIXTURE;
assert.ok(scratch && path.isAbsolute(scratch), 'OLYMPUS_QUOTA_FIXTURE must be an isolated absolute path');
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
fs.writeFileSync(path.join(lane, 'first.txt'), 'artifact from an earlier attempt');

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = process.env.OLYMPUS_TEST_SOURCE_ROOT || repo;
const { walkPlan } = await import(pathToFileURL(path.join(source, 'src/lib/hop-runtime/walker.ts')).href);
const calls: string[] = [];
const result = await walkPlan({
  plan: {
    version: 1,
    laneRoot: lane,
    hops: [
      { id: 'first', god: 'apollo', prompt: 'first', artifacts: ['first.txt'] },
      { id: 'second', god: 'apollo', prompt: 'second', artifacts: ['second.txt'], after: ['first'] },
    ],
  },
  stateDir: state,
  dispatcher: async (hop: { id: string; artifacts: string[] }) => {
    calls.push(hop.id);
    if (hop.id === 'first') {
      return {
        ok: false, exitCode: 1, output: '', tokensIn: null, tokensOut: null,
        retriesAbsorbed: 0, exhausted: false, error: 'HTTP 429 Too Many Requests', errorClass: 'provider-quota',
      };
    }
    fs.writeFileSync(path.join(lane, hop.artifacts[0]), 'dispatcher ran after quota refusal');
    return { ok: true, exitCode: 0, output: '', tokensIn: 1, tokensOut: 1, retriesAbsorbed: 0, exhausted: false };
  },
});

console.log(JSON.stringify({ calls, completed: result.completed, parked: result.parked }));
assert.equal(result.completed.includes('first'), false, 'old artifacts must not rescue a refused quota hop');
assert.equal(calls.includes('second'), false, 'dependent hops must not run after quota refusal');
assert.equal(result.parked?.hopId, 'first', 'the quota refusal must park with the failed hop');
