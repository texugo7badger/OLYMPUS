#!/usr/bin/env node
/** v0.2.9 — Cloudflare @namespace one-shot pin and stale server-lock recovery. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isModelId, pinnedModelArgs } from '../src/lib/model-pinning.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');

const CF = 'cloudflare-workers-ai/@cf/deepseek-ai/deepseek-v4.1-flash-1214';
assert.equal(isModelId(CF), true);
assert.deepEqual(pinnedModelArgs(CF), ['--model', CF]);
assert.equal(isModelId('openrouter/thinkingmachines/inkling:free'), true);
assert.equal(isModelId('opencode/gpt-5.3-codex#high'), true);
assert.equal(isModelId('bad model'), false);
assert.equal(isModelId('no-slash'), false);
assert.equal(pinnedModelArgs(''), null);

const session = read('src/lib/opencode-session.ts');
assert.doesNotMatch(session, /takeoverTried/);
assert.match(session, /state === 'stale' \|\| \(state === 'free' && lock\)/);
assert.match(session, /malformedServerLockIsDebris/);
assert.match(session, /location: \{ directory \}/);
assert.match(session, /existing\.directory !== directory/);
assert.match(session, /try \{ fs\.unlinkSync\(SERVER_LOCK_FILE\); \} catch/);
const route = read('src/app/api/olympus/action/route.ts');
assert.match(route, /isModelId\(decision\.chosen\)/);

console.log('PASS Cloudflare @namespace one-shot pin and stale lock recovery');
