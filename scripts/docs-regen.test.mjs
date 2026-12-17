#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

const result = spawnSync(process.execPath, ['scripts/docs-regen.mjs', '--check'], {
  encoding: 'utf8',
});
const output = `${result.stdout}\n${result.stderr}`;

assert.doesNotMatch(output, /guide has no road\[\] data/);
if (result.status !== 0) {
  assert.match(output, /surface\(s\) out of date/);
}

console.log('docs-regen: roadmap extraction accepts the quoted DTA road key PASS');
