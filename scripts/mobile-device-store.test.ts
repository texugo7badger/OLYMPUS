#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const file = fileURLToPath(import.meta.url);
const root = path.resolve(path.dirname(file), '..');
let createStore;
try {
  ({ createMobileDeviceStore: createStore } = await import(`${root}/src/lib/mobile-device-store.ts`));
} catch (error) {
  assert.fail(`mobile-device-store module is missing: ${error.code || error.message}`);
}

if (process.argv[2] === '--worker') {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  const args = JSON.parse(input);
  const result = createStore(args.directory).redeem(args);
  process.stdout.write(JSON.stringify(result));
} else {
  const tempRoot = fs.existsSync('/tmp/opencode') ? '/tmp/opencode' : os.tmpdir();
  const directory = fs.mkdtempSync(path.join(tempRoot, 'olympus-pair-store-'));
  const store = createStore(directory);
  const origin = 'https://companion.example.org';
  const now = 1_800_000_000_000;
  const issued = store.issue({ origin, now });
  const persisted = path.join(directory, 'mobile-devices.json');
  assert.equal(fs.statSync(persisted).mode & 0o777, 0o600);
  assert.equal(fs.readFileSync(persisted, 'utf8').includes(issued.code), false);

  function redeem() {
    const child = spawn(process.execPath, [...process.execArgv, file, '--worker'], {
      cwd: root,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '', stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.stdin.end(JSON.stringify({ directory, code: issued.code, origin, deviceName: 'Phone', now: now + 1 }));
    return new Promise((resolve, reject) => {
      child.on('error', reject);
      child.on('close', (code) => code === 0 ? resolve(JSON.parse(stdout)) : reject(new Error(stderr || `worker exit ${code}`)));
    });
  }

  const results = await Promise.all([redeem(), redeem()]);
  const winner = results.find((result) => result.ok);
  assert.equal(results.filter((result) => result.ok).length, 1, 'simultaneous redemption succeeds once');
  assert.equal(results.find((result) => !result.ok).reason, 'invalid-code');
  assert.ok(winner?.credential);
  assert.equal(fs.readFileSync(persisted, 'utf8').includes(winner.credential), false);

  const restarted = createStore(directory);
  assert.equal(restarted.verify(winner.credential, origin)?.id, winner.device.id);
  assert.equal(restarted.verify(winner.credential, 'https://attacker.example'), null);
  assert.equal(JSON.stringify(restarted.listDevices()).includes('verifier'), false);
  restarted.revokeDevice(winner.device.id, now + 2);
  assert.equal(createStore(directory).verify(winner.credential, origin), null);

  const second = restarted.issue({ origin, now: now + 3 });
  restarted.revokePairing(second.pairingId);
  assert.equal(restarted.redeem({ code: second.code, origin, deviceName: 'Phone', now: now + 4 }).ok, false);

  fs.writeFileSync(persisted, '{"version":1,"pairings":"corrupt","devices":[]}', { mode: 0o600 });
  assert.throws(() => restarted.issue({ origin, now: now + 5 }), /invalid pairing state/i);
  assert.throws(() => restarted.verify(winner.credential, origin), /invalid pairing state/i);

  fs.unlinkSync(persisted);
  fs.rmdirSync(directory);
  console.log('mobile-device-store: concurrent one-use redemption, persistence, revocation and fail-closed PASS');
}
