#!/usr/bin/env node
/**
 * build-site.mjs — v0.1.41: the public static site (landing + mission).
 *
 * One host: olympus.7badger.com
 *   /          landing (landing/index.html)
 *   /mission/  the living guide (docs/guide.html)
 *
 * Vercel runs this from the repository root:
 *   installCommand: echo 'no install'
 *   buildCommand:   node scripts/build-site.mjs
 *   outputDirectory: dist-site
 *
 * The landing is a template: VERSION, battery and hygiene are injected from
 * the release artifacts so the front door never drifts from the repo. The
 * guide is copied verbatim: docs/guide.html stays the single source.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { cpSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const out = path.join(root, 'dist-site');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
const readJson = (rel) => { try { return JSON.parse(read(rel)); } catch { return null; } };

const version = read('VERSION').trim();
const stable = readJson('public/stable.json');
const hygiene = readJson('public/hygiene.json');
const battery = stable?.tests?.suites
  ? `${stable.tests.pass}/${stable.tests.suites}`
  : '—';
const hygieneGates = Array.isArray(hygiene?.gates) ? hygiene.gates : [];
const hygieneScore = hygieneGates.length
  ? `${hygieneGates.filter((g) => g.ok).length}/${hygieneGates.length}`
  : '—';

rmSync(out, { recursive: true, force: true });
mkdirSync(path.join(out, 'mission'), { recursive: true });

let landing = read('landing/index.html');
landing = landing
  .replaceAll('{{VERSION}}', version)
  .replaceAll('{{BATTERY}}', battery)
  .replaceAll('{{HYGIENE}}', hygieneScore);
writeFileSync(path.join(out, 'index.html'), landing);

for (const [from, to] of [
  ['docs/guide.html', 'mission/index.html'],
  ['docs/header.svg', 'mission/header.svg'],
  ['docs/guide.manifest.json', 'mission/guide.manifest.json'],
]) {
  cpSync(path.join(root, from), path.join(out, to));
}

const guideBytes = statSync(path.join(root, 'docs/guide.html')).size;
console.log(`build-site: dist-site ready — landing + ${Math.round(guideBytes / 1024)} KB mission · v${version} · battery ${battery} · hygiene ${hygieneScore}`);
