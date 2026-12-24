#!/usr/bin/env node
/**
 * onboarding-home.test.mjs — v0.2.14: the onboarding wizard honors OLYMPUS_HOME.
 *
 * The v0.2.13 route hard-coded ~/.olympus/onboarding-completed. Isolated runs
 * and screenshot captures therefore read the real user's state and the wizard
 * reappeared over the captured screens. This exercises the real route with a
 * temporary OLYMPUS_HOME and asserts read/write/reset stay inside it.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NextRequest } from 'next/server';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmpBase = fs.existsSync('/tmp/opencode') ? '/tmp/opencode' : os.tmpdir();
const home = fs.mkdtempSync(path.join(tmpBase, 'olympus-onboarding-home-'));
const previous = process.env.OLYMPUS_HOME;
process.env.OLYMPUS_HOME = home;

const post = (body) => new NextRequest('http://localhost/api/olympus/onboarding', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

try {
  const { GET, POST } = await import(`${root}/src/app/api/olympus/onboarding/route.ts`);

  const initial = await (await GET()).json();
  assert.equal(initial.ok, true);
  assert.equal(initial.completed, false, 'fresh OLYMPUS_HOME starts not completed');

  const saved = await (await POST(post({ completed: true, seenVersion: '9.9.9' }))).json();
  assert.equal(saved.ok, true);
  assert.equal(saved.completed, true);
  assert.equal(saved.seenVersion, '9.9.9');

  const stateFile = path.join(home, 'onboarding-completed');
  assert.ok(fs.existsSync(stateFile), 'state is written under OLYMPUS_HOME');
  assert.equal(JSON.parse(fs.readFileSync(stateFile, 'utf8')).completed, true);
  assert.equal(fs.statSync(stateFile).mode & 0o777, 0o600, 'state file stays owner-only');

  const after = await (await GET()).json();
  assert.equal(after.completed, true, 'GET reads the state from OLYMPUS_HOME');
  assert.equal(after.seenVersion, '9.9.9');

  const reset = await (await POST(post({ completed: false }))).json();
  assert.equal(reset.ok, true);
  assert.equal(reset.completed, false);
  assert.equal(fs.existsSync(stateFile), false, 'reset removes the file under OLYMPUS_HOME');

  const source = fs.readFileSync(path.join(root, 'src/app/api/olympus/onboarding/route.ts'), 'utf8');
  assert.match(source, /process\.env\.OLYMPUS_HOME/, 'route resolves OLYMPUS_HOME');
  assert.doesNotMatch(source, /join\(homedir\(\),\s*'\.olympus',\s*'onboarding-completed'\)/, 'no hard-coded home path');
} finally {
  if (previous === undefined) delete process.env.OLYMPUS_HOME;
  else process.env.OLYMPUS_HOME = previous;
  fs.rmSync(home, { recursive: true, force: true });
}

console.log('onboarding-home: OLYMPUS_HOME isolation PASS');
