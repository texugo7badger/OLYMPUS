#!/usr/bin/env node
/**
 * voice-fallback.test.mjs — v0.2.14: voice-pool ordering and failure cooldown.
 * Pure helpers; no audio, network or Python dependency.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { rotateVoicePool, orderVoiceCandidates, createVoiceCooldown } = await import('../src/lib/voice-pool.ts');

assert.deepEqual(rotateVoicePool(['a', 'b', 'c'], 1), ['b', 'c', 'a']);
assert.deepEqual(rotateVoicePool(['a', 'b', 'c'], 4), ['b', 'c', 'a'], 'index wraps around the pool');
assert.deepEqual(rotateVoicePool([], 2), []);

assert.deepEqual(orderVoiceCandidates(['a', 'b', 'c'], 0, (v) => v === 'b'), ['a', 'c', 'b'], 'cooling voice moves last, never dropped');
assert.deepEqual(orderVoiceCandidates(['a', 'b', 'c'], 0, () => true), ['a', 'b', 'c'], 'all cooling keeps the rotated order');
assert.deepEqual(orderVoiceCandidates(['a', 'b', 'c'], 0), ['a', 'b', 'c']);

let now = 1_000;
const cooldown = createVoiceCooldown(() => now, 500);
assert.equal(cooldown.isCooling('voice-a'), false);
cooldown.fail('voice-a');
assert.equal(cooldown.isCooling('voice-a'), true);
now += 499;
assert.equal(cooldown.isCooling('voice-a'), true);
now += 2;
assert.equal(cooldown.isCooling('voice-a'), false, 'cooldown expires after the TTL');
cooldown.fail('voice-b');
cooldown.succeed('voice-b');
assert.equal(cooldown.isCooling('voice-b'), false, 'a success clears the cooldown');
cooldown.fail('voice-c');
cooldown.clear();
assert.equal(cooldown.isCooling('voice-c'), false, 'clear removes all cooldowns');

const { stopSpeaking } = await import('../src/lib/voice.ts');
assert.doesNotThrow(() => stopSpeaking(), 'stopSpeaking is SSR-safe');
const voiceSrc = fs.readFileSync(path.join(ROOT, 'src/lib/voice.ts'), 'utf8');
assert.match(voiceSrc, /export function stopSpeaking\(\)/);
assert.match(voiceSrc, /stopSpeaking\(\);\s*\n\s*const spoken = toSpeech/);
assert.match(voiceSrc, /speechSynthesis\.cancel\(\)/);
const consoleSrc = fs.readFileSync(path.join(ROOT, 'src/components/olympus/global-console.tsx'), 'utf8');
assert.match(consoleSrc, /stopSpeaking\(\)/, 'turning Global voice off stops the current speech');

const route = fs.readFileSync(path.join(ROOT, 'src/app/api/olympus/voice/speak/route.ts'), 'utf8');
assert.match(route, /orderVoiceCandidates\(pool, index/);
assert.match(route, /voiceCooldown\.isCooling/);
assert.match(route, /voiceCooldown\.fail\(voice\)/);
assert.match(route, /voiceCooldown\.succeed\(voice\)/);
const enMale = route.match(/en:\s*\{\s*\/\/[^\n]*\n(?:\s*\/\/[^\n]*\n)*\s*male:\s*\[([^\]]+)\]/)?.[1] || '';
assert.ok(enMale.indexOf('en-US-BrianNeural') >= 0 && enMale.indexOf('en-US-BrianNeural') < enMale.indexOf('en-US-AndrewNeural'), 'known-good English voice is tried before Andrew');
const jaMale = route.match(/ja:\s*\{\s*male:\s*\[([^\]]+)\]/)?.[1] || '';
assert.ok(jaMale.indexOf('en-US-BrianMultilingualNeural') < jaMale.indexOf('en-US-AndrewMultilingualNeural'), 'known-good multilingual voice is tried before Andrew in Japanese fallback');

console.log('voice-fallback: pool ordering + failure cooldown PASS');
