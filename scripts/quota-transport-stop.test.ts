#!/usr/bin/env node
/** v0.1.57 — the automatic warm-to-spawn transport must not retry after a quota stop. */
import assert from 'node:assert/strict';
import { AutoTransport } from '../src/lib/hop-runtime/transport';

for (const scenario of ['stalled', 'unavailable'] as const) {
  const transport = new AutoTransport();
  let started!: () => void;
  const warmStarted = new Promise<void>((resolve) => { started = resolve; });
  let finish!: () => void;
  const warmCanFinish = new Promise<void>((resolve) => { finish = resolve; });
  let stopped = false;
  let spawnCalls = 0;

  (transport as any).warm = {
    run: async () => {
      started();
      await warmCanFinish;
      if (scenario === 'unavailable') throw new Error('fixture warm unavailable');
      return { code: null, stdout: '', stderr: 'hop-first-byte-timeout', transport: 'warm' };
    },
  };
  (transport as any).spawn = {
    run: async () => {
      spawnCalls += 1;
      return { code: 0, stdout: '', stderr: '', transport: 'spawn' };
    },
  };
  const pending = transport.run({
    args: [], prompt: 'fixture', agent: 'apollo', cwd: '.',
    timeoutMs: 1_000, firstByteMs: 1_000, silenceMs: 1_000,
    shouldStopForQuota: () => stopped,
  } as any);
  await warmStarted;
  stopped = true;
  finish();
  const result = await pending;
  assert.equal(spawnCalls, 0, `${scenario}: no spawn retry after quota stop`);
  assert.notEqual(result.code, 0, `${scenario}: the interrupted turn must not report success`);
}

// Without a quota stop the bounded stall retry still works (no regression).
{
  const transport = new AutoTransport();
  let spawnCalls = 0;
  (transport as any).warm = { run: async () => ({ code: null, stdout: '', stderr: 'hop-first-byte-timeout', transport: 'warm' }) };
  (transport as any).spawn = { run: async () => { spawnCalls += 1; return { code: 0, stdout: '', stderr: '', transport: 'spawn' }; } };
  const result = await transport.run({ args: [], prompt: 'fixture', agent: 'apollo', cwd: '.', timeoutMs: 1_000, firstByteMs: 1_000, silenceMs: 1_000 } as any);
  assert.equal(spawnCalls, 1);
  assert.equal(result.code, 0);
}

console.log('quota transport: warm stall and setup failure cannot trigger spawn after a quota stop');
