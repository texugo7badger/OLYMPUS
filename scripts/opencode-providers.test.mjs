#!/usr/bin/env node
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  parseAuthListProviders,
  registeredProviders,
} from '../src/lib/opencode-providers.ts';

const secretFixture = 'fixture-secret-that-must-never-escape';
const cliRows = JSON.stringify([
  { id: 'openai', name: 'OpenAI', connections: [{ type: 'oauth', token: secretFixture }] },
  { id: 'opencode-go', name: 'OpenCode Go', connections: [{ type: 'oauth' }] },
  { id: 'empty-provider', name: 'Not connected', connections: [] },
]);

const parsed = parseAuthListProviders(cliRows);
assert.deepEqual([...parsed].sort(), ['openai', 'opencode-go']);
assert.equal(JSON.stringify([...parsed]).includes(secretFixture), false);
assert.deepEqual([...parseAuthListProviders('{not-json')], []);
assert.deepEqual([...parseAuthListProviders(JSON.stringify([{ id: 'openai', connections: [] }]))], []);
assert.deepEqual([...parseAuthListProviders(JSON.stringify([{ id: 'openai', connections: [null, {}] }]))], []);
assert.deepEqual([...parseAuthListProviders(JSON.stringify([{ id: '../openai', connections: [{}] }]))], []);
assert.deepEqual([...parseAuthListProviders(JSON.stringify({ providers: { openai: { name: 'not connection metadata' } } }))], []);

const root = mkdtempSync(path.join(os.tmpdir(), 'olympus-provider-test-'));
try {
  writeFileSync(path.join(root, 'opencode.json'), JSON.stringify({
    provider: { local: { name: 'Local test provider' } },
  }));
  const providers = await registeredProviders(root, async () => cliRows);
  assert.equal(providers.has('openai'), true);
  assert.equal(providers.has('opencode-go'), true);
  assert.equal(providers.has('local'), true);
  const unavailable = await registeredProviders(root, async () => { throw new Error(secretFixture); });
  assert.equal(unavailable.has('openai'), false);
} finally {
  rmSync(root, { recursive: true, force: true });
}

console.log('opencode-providers: metadata-only auth detection PASS');
