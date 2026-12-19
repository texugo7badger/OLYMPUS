import assert from 'node:assert/strict';
import fs from 'node:fs';

const version = fs.readFileSync('VERSION', 'utf8').trim();
const badge = fs.readFileSync('public/badge-bar.svg', 'utf8');
const header = fs.readFileSync('public/header.svg', 'utf8');
const readme = fs.readFileSync('README.md', 'utf8');
assert.equal(badge.match(/data-field="version">([^<]+)</)?.[1], version, 'badge value must match VERSION');
assert.ok(badge.includes(`aria-label="OLYMPUS v${version} `), 'badge accessible name must match VERSION');
assert.ok(header.includes(`>v${version}</text>`), 'header version must match VERSION');
assert.ok(readme.includes(`OLYMPUS v${version} · README.md`), 'README must match VERSION');
console.log('badge version: 4 checks passed');
