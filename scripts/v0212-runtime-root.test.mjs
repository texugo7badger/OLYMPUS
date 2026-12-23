#!/usr/bin/env node
/**
 * v0.2.12 — runtime data root resolution (packaged AppImage + fail closed).
 *
 * Scenario: OLYMPUS_ROOT points at the AppImage mount root (which does not
 * carry the marker) while cwd is resources/next-standalone (which does).
 * The standalone tree must win. When no candidate carries the marker, the
 * resolver must throw RuntimeRootError instead of returning an invalid root.
 *
 * Run: npx tsx scripts/v0212-runtime-root.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures += 1;
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-runtime-root-'));
const mount = path.join(tmp, 'mount');
const standalone = path.join(tmp, 'next-standalone');
const explicit = path.join(tmp, 'explicit');
const empty = path.join(tmp, 'empty');
for (const dir of [mount, standalone, explicit, empty]) fs.mkdirSync(dir, { recursive: true });
fs.mkdirSync(path.join(standalone, 'data'), { recursive: true });
fs.writeFileSync(path.join(standalone, 'data', 'free-lanes.json'), '{}\n');
fs.writeFileSync(path.join(standalone, 'opencode.json'), '{}\n');
fs.writeFileSync(path.join(explicit, 'opencode.json'), '{}\n');

const previousCwd = process.cwd();
const previousRoot = process.env.OLYMPUS_ROOT;
try {
  const { resolveRuntimeRoot, RuntimeRootError } = await import('../src/lib/runtime-root.ts');
  const { readFreeLanes } = await import('../src/lib/free-lanes-store.ts');
  const { readFreeRadar } = await import('../src/lib/free-api-radar-store.ts');

  process.chdir(standalone);
  process.env.OLYMPUS_ROOT = mount;
  check('R1: mount root without marker falls through to standalone cwd',
    resolveRuntimeRoot('opencode.json') === standalone,
    resolveRuntimeRoot('opencode.json'));

  fs.writeFileSync(path.join(mount, 'opencode.json'), '{}\n');
  check('R2: a candidate carrying the marker wins over cwd',
    resolveRuntimeRoot('opencode.json') === mount,
    resolveRuntimeRoot('opencode.json'));

  check('R3: explicit root wins when it carries the marker',
    resolveRuntimeRoot('opencode.json', explicit) === explicit,
    resolveRuntimeRoot('opencode.json', explicit));

  let explicitError = null;
  try { resolveRuntimeRoot('opencode.json', empty); } catch (e) { explicitError = e; }
  check('R3b: an explicit root missing the marker fails closed without cwd fallback',
    explicitError instanceof RuntimeRootError && explicitError.candidates.length === 1 && explicitError.candidates[0] === empty,
    explicitError ? `${explicitError.name}: ${explicitError.message}` : 'no error thrown');

  fs.rmSync(path.join(mount, 'opencode.json'));
  fs.rmSync(path.join(standalone, 'opencode.json'));
  let error = null;
  try { resolveRuntimeRoot('opencode.json'); } catch (e) { error = e; }
  check('R4: missing marker in every candidate fails closed with RuntimeRootError',
    error instanceof RuntimeRootError && error.code === 'runtime-root-missing'
    && /opencode\.json/.test(error.message) && Array.isArray(error.candidates),
    error ? `${error.name}: ${error.message}` : 'no error thrown');

  process.chdir(empty);
  process.env.OLYMPUS_ROOT = mount;
  const lanes = readFreeLanes();
  const radar = readFreeRadar();
  check('R5: free-lanes store fails closed on missing runtime root',
    lanes.ok === false && lanes.doc === null && lanes.problems.some((p) => /runtime-root|unreadable/.test(p)),
    JSON.stringify(lanes.problems));
  check('R6: free-radar store fails closed on missing runtime root',
    radar.ok === false && radar.doc === null && radar.problems.some((p) => /runtime-root|unreadable/.test(p)),
    JSON.stringify(radar.problems));
} finally {
  process.chdir(previousCwd);
  if (previousRoot === undefined) delete process.env.OLYMPUS_ROOT;
  else process.env.OLYMPUS_ROOT = previousRoot;
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(failures === 0
  ? '\nv0.2.12 runtime root: all checks passed'
  : `\nv0.2.12 runtime root: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
