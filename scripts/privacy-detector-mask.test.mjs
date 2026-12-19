#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-privacy-detector-'));
try {
  fs.mkdirSync(path.join(temp, 'docs'));
  fs.writeFileSync(path.join(temp, '.gitignore'), 'docs/\nreports/\nresearch/\n');
  const username = ['tex', 'ugo'].join('');
  const shapedCredential = ['sk', 'a'.repeat(15)].join('-');
  fs.writeFileSync(path.join(temp, 'docs', 'guide.html'),
    `var DTA={"det":[["maintainer","${username}"],["credential","${shapedCredential}"]],"ver":{"a":"v0.1.54"}};`);
  for (const args of [['init', '-q'], ['add', '.gitignore'], ['add', '-f', 'docs/guide.html']]) {
    const result = spawnSync('git', args, { cwd: temp, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  }
  const result = spawnSync(process.execPath, [path.join(ROOT, 'scripts/check-repo-privacy.mjs')], {
    cwd: temp,
    encoding: 'utf8',
    env: { ...process.env, OLYMPUS_PRIVACY_TERMS_FILE: '' },
  });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout, /repo-privacy: clean/);
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}

console.log('privacy-detector-mask: quoted DTA detector data is excluded from content scanning PASS');
