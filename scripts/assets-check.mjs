#!/usr/bin/env node
/**
 * assets-check.mjs — v0.1.45: assets move with the release.
 *
 * The README screen and the SVG/flowchart set are version-stamped. A capture
 * writes screenshots/assets.manifest.json (version, build id, sha256). This
 * gate fails when the screenshot or any registered surface is stale, so a
 * release cannot ship an old image with a new version.
 *
 * Usage: node scripts/assets-check.mjs [--json]
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const json = process.argv.includes('--json');
const VERSION = fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf-8').trim();
const MANIFEST = path.join(ROOT, 'screenshots', 'assets.manifest.json');
const SCREEN = path.join(ROOT, 'screenshots', 'olympus.png');
const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

const problems = [];
let manifest = null;
try { manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf-8')); } catch {
  problems.push('screenshots/assets.manifest.json is missing — run `npm run shots` on a fresh build');
}
if (!fs.existsSync(SCREEN)) problems.push('screenshots/olympus.png is missing — run `npm run shots`');
if (!fs.existsSync(path.join(ROOT, 'README.md'))) problems.push('README.md is missing');

if (manifest) {
  if (manifest.version !== `v${VERSION}`) {
    problems.push(`manifest version ${manifest.version || 'missing'} != v${VERSION} — recapture the screen after the bump`);
  }
  if (manifest.surface !== 'apollo') problems.push(`manifest surface ${manifest.surface || 'missing'} — the hero is the Apollo stage`);
  if (fs.existsSync(SCREEN) && manifest.screen_sha256 !== sha256(SCREEN)) {
    problems.push('screenshots/olympus.png does not match the manifest sha256 — recapture it');
  }
  for (const [rel, hash] of Object.entries(manifest.files || {})) {
    const file = path.join(ROOT, rel);
    if (!fs.existsSync(file)) { problems.push(`${rel} is missing`); continue; }
    if (sha256(file) !== hash) problems.push(`${rel} changed after the capture — regenerate the manifest`);
  }
}

const readme = fs.existsSync(path.join(ROOT, 'README.md')) ? fs.readFileSync(path.join(ROOT, 'README.md'), 'utf-8') : '';
if (readme && !readme.includes('screenshots/olympus.png')) problems.push('README.md does not reference screenshots/olympus.png');
if (readme && !readme.includes('public/diagrams/screens-en.svg')) problems.push('README.md does not reference the screens SVG');
if (readme && !readme.includes(`OLYMPUS v${VERSION} · README.md`)) {
  problems.push('README.md version does not match VERSION');
}

const badgePath = path.join(ROOT, 'public', 'badge-bar.svg');
if (!fs.existsSync(badgePath)) {
  problems.push('public/badge-bar.svg is missing');
} else {
  const badge = fs.readFileSync(badgePath, 'utf8');
  const displayed = badge.match(/data-field="version">([^<]+)</)?.[1];
  if (displayed !== VERSION) problems.push(`badge version ${displayed ?? 'missing'} != ${VERSION}`);
  if (!badge.includes(`aria-label="OLYMPUS v${VERSION} `)) problems.push('badge accessible version does not match VERSION');
}
const headerPath = path.join(ROOT, 'public', 'header.svg');
if (fs.existsSync(headerPath) && !fs.readFileSync(headerPath, 'utf8').includes(`>v${VERSION}</text>`)) {
  problems.push('header visible version does not match VERSION');
}

if (json) {
  console.log(JSON.stringify({ ok: problems.length === 0, version: `v${VERSION}`, problems }, null, 2));
} else {
  if (problems.length) {
    for (const p of problems) console.error(`FAIL  ${p}`);
    console.error(`assets-check FAILED — ${problems.length} problem(s)`);
  } else {
    console.log(`assets-check PASS — v${VERSION} · screen ${manifest.screen_sha256.slice(0, 12)} · ${Object.keys(manifest.files || {}).length} SVG surfaces current`);
  }
}
process.exit(problems.length === 0 ? 0 : 1);
