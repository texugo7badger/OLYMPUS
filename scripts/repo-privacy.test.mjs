#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { privacyContentLabels, stripDetectorBlock } from './lib/privacy-scan.mjs';
import { readGuide } from './guide-data.mjs';

const html = [
  '<script>var DTA={"det":[{"pattern":"maintainer-fixture","path":"/private/home"}],',
  '"release":{"note":"synthetic public release"}};</script>',
  '<footer>private-home-marker</footer>',
].join('');
const stripped = stripDetectorBlock(html);
assert.equal(stripped.includes('maintainer-fixture'), false);
assert.equal(stripped.includes('/private/home'), false);
assert.equal(stripped.includes('synthetic public release'), true);
assert.equal(stripped.includes('private-home-marker'), true);
assert.equal(stripDetectorBlock('<html>no detector field</html>'), '<html>no detector field</html>');
assert.equal(stripDetectorBlock('<html>"det":[broken</html>').includes('broken'), true);
const nested = 'var DTA={"release":{"det":["private-nested"]},"det":["public-detector-example"]};';
assert.equal(stripDetectorBlock(nested).includes('private-nested'), true);
assert.equal(stripDetectorBlock(nested).includes('public-detector-example'), false);
assert.deepEqual(
  privacyContentLabels([
    'Local path: /home/example/private-project',
    'Private project alias: synthetic-project-alpha',
    'Credential-shaped: sk-proj-12345678901234567890',
    'Selfdev observation: 69s, 69523 tokens, MEASURED',
    'LOCAL · 2026-12-16: owner-approved private Mission scope and release notes',
  ].join(' '), ['synthetic-project-alpha']),
  ['local home path', 'private project name', 'private session measurement', 'private local mission note', 'credential-shaped string'],
);
assert.deepEqual(privacyContentLabels('Public product docs without private data.'), []);
assert.deepEqual(privacyContentLabels('SYNTHETIC-PROJECT-ALPHA', ['synthetic-project-alpha']), ['private project name']);
const guideData = readGuide().data;
assert.equal(Object.hasOwn(guideData.v0154?.empirical ?? {}, 'selfdev_observation'), false);
assert.equal(Object.hasOwn(guideData.v0154?.empirical ?? {}, 'selfdev_plan'), false);
assert.equal(JSON.stringify(guideData.gaps).includes('LOCAL · 2026-12-16'), false);

// Simulate both tracked and not-yet-staged source in an isolated Git repo.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempRoot = fs.existsSync('/tmp/opencode') ? '/tmp/opencode' : os.tmpdir();
const fixture = fs.mkdtempSync(path.join(tempRoot, 'olympus-privacy-'));
try {
  assert.equal(spawnSync('git', ['init', '-q'], { cwd: fixture }).status, 0);
  fs.mkdirSync(path.join(fixture, 'src'));
  fs.mkdirSync(path.join(fixture, 'reports'));
  fs.writeFileSync(path.join(fixture, '.gitignore'), 'docs/\nreports/\nresearch/\n');
  fs.writeFileSync(path.join(fixture, 'src', 'tracked.ts'), '// synthetic-project-alpha\n');
  fs.writeFileSync(path.join(fixture, 'src', 'candidate.ts'), '// synthetic-project-alpha\n');
  fs.writeFileSync(path.join(fixture, 'src', 'synthetic-project-alpha.ts'), '// synthetic-project-alpha\n');
  fs.writeFileSync(path.join(fixture, 'reports', 'terms.json'), JSON.stringify(['synthetic-project-alpha']));
  assert.equal(spawnSync('git', ['add', '.gitignore', 'src/tracked.ts'], { cwd: fixture }).status, 0);
  const scan = spawnSync(process.execPath, [path.join(root, 'scripts/check-repo-privacy.mjs')], {
    cwd: fixture,
    encoding: 'utf8',
    env: { ...process.env, OLYMPUS_PRIVACY_TERMS_FILE: path.join(fixture, 'reports', 'terms.json') },
  });
  assert.equal(scan.status, 1, 'private terms in source must block publication');
  assert.match(scan.stderr, /src\/tracked\.ts/);
  assert.match(scan.stderr, /src\/candidate\.ts/);
  assert.match(scan.stderr, /private project name in a candidate path/);
  assert.doesNotMatch(scan.stderr, /synthetic-project-alpha/, 'scanner reports locations, not private terms');
} finally {
  fs.rmSync(fixture, { recursive: true, force: true });
}

console.log('repo-privacy: detector data is narrowly excluded from content scan PASS');
