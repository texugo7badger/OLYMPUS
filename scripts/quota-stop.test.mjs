#!/usr/bin/env node
/**
 * Offline quota-stop regressions. Each fixture gets its own empty HOME, vault,
 * root and temporary directory; dispatches and HTTP are fakes.
 * License: AGPL-3.0-or-later.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scratch = mkdtempSync(path.join(tmpdir(), 'olympus-quota-stop-'));
const cases = [
  'quota-park-contract.test.ts',
  'quota-park-resume.test.ts',
  'quota-park-concurrent.test.ts',
  'quota-dispatch-stop.test.ts',
  'quota-dispatch-race.test.ts',
  'quota-dispatch-drain.test.ts',
  'quota-transport-stop.test.ts',
  'quota-warm-boundary.test.ts',
];

let failed = 0;
for (const [index, test] of cases.entries()) {
  const fixture = path.join(scratch, String(index));
  const temporary = path.join(fixture, 'tmp');
  mkdirSync(temporary, { recursive: true });
  const env = {
    PATH: process.env.PATH ?? '',
    ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
    HOME: fixture,
    TMPDIR: temporary,
    TMP: temporary,
    TEMP: temporary,
    XDG_CONFIG_HOME: path.join(fixture, 'config'),
    XDG_DATA_HOME: path.join(fixture, 'data'),
    XDG_CACHE_HOME: path.join(fixture, 'cache'),
    OLYMPUS_QUOTA_FIXTURE: fixture,
    OLYMPUS_HOME: path.join(fixture, 'home'),
    OLYMPUS_ROOT: path.join(fixture, 'root'),
    OLYMPUS_VAULT: path.join(fixture, 'vault'),
  };
  const result = spawnSync(process.execPath, ['--import', 'tsx', path.join(root, 'scripts', test)], {
    cwd: root, env, encoding: 'utf8', timeout: 90_000,
  });
  if (result.status === 0) {
    console.log(`PASS ${test}`);
  } else {
    failed++;
    console.error(`FAIL ${test} (${result.error?.message ?? `exit ${result.status}`})`);
    if (result.stdout) console.error(result.stdout);
    if (result.stderr) console.error(result.stderr);
  }
}
if (failed) {
  console.error(`quota stop: ${failed}/${cases.length} failed`);
  process.exit(1);
}
console.log(`quota stop: ${cases.length}/${cases.length} offline fixtures passed`);
