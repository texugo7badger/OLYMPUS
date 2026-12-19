import assert from 'node:assert/strict';
import { readConnectionDiagnostics } from '../src/lib/quota-connection';

let calls = 0;
const secret = 'do-not-disclose-this';
const source = {
  active: async (provider: string) => {
    calls++;
    return provider === 'openai'
      ? { type: 'credential', id: secret, label: secret, method: 'oauth' }
      : undefined;
  },
};

assert.deepEqual(await readConnectionDiagnostics(false, source), { state: 'disabled', providers: [] });
assert.equal(calls, 0);
const result = await readConnectionDiagnostics(true, source);
assert.deepEqual(result, { state: 'enabled', providers: [
  { id: 'opencode-go', connection: 'absent', method: null, quota: 'unknown' },
  { id: 'openai', connection: 'present', method: 'oauth', quota: 'unknown' },
] });
assert.equal(JSON.stringify(result).includes(secret), false);
assert.deepEqual(await readConnectionDiagnostics(true, { active: async () => { throw new Error(secret); } }), {
  state: 'enabled', providers: [
    { id: 'opencode-go', connection: 'unknown', method: null, quota: 'unknown' },
    { id: 'openai', connection: 'unknown', method: null, quota: 'unknown' },
  ],
});
assert.deepEqual(await readConnectionDiagnostics(true, { active: async () => ({ type: 'credential', method: 'unexpected', label: secret }) }), {
  state: 'enabled', providers: [
    { id: 'opencode-go', connection: 'unknown', method: null, quota: 'unknown' },
    { id: 'openai', connection: 'unknown', method: null, quota: 'unknown' },
  ],
});
console.log('connection diagnostics: 6 assertions passed');
