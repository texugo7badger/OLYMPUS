#!/usr/bin/env node
/**
 * docs-freshness.test.mjs — v0.1.59: one version across every release surface.
 *
 * Checks that the current VERSION is coherent in the places a user or the
 * updater reads:
 *   F1  VERSION == package.json == status-bar fallback
 *   F2  CHANGELOG, ROADMAP and AGENTS name the current version
 *   F3  all 8 READMEs name the current version in the Latest block
 *   F4  the living guide (DTA.ver.a, HTML version chip, manifest version)
 *       names the current version and its road has a row for it
 *   F5  public manifests (patch-notes, releases, stable, android) name the
 *       current version; releases/android URLs point at the current tag
 *   F6  landing/i18n.js mentions the current version in ex_12p
 *
 * Run: npx tsx scripts/docs-freshness.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGuide } from './guide-data.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
const readJson = (rel) => JSON.parse(read(rel));
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  -- ${detail}`}`);
  if (!ok) failures++;
}

const version = read('VERSION').trim();
const pkg = readJson('package.json');
const statusBar = read('src/components/olympus/status-bar.tsx');
const statusFallback = statusBar.match(/\|\|\s*'(\d+\.\d+\.\d+)'/)?.[1] ?? null;
check('F1: VERSION, package.json and status-bar fallback agree', pkg.version === version && statusFallback === version, `VERSION=${version} pkg=${pkg.version} bar=${statusFallback}`);

const changelog = read('CHANGELOG.md');
const roadmap = read('ROADMAP.md');
const agents = read('AGENTS.md');
check('F2: CHANGELOG, ROADMAP and AGENTS name the current version',
  changelog.includes(`## [v${version}]`) && roadmap.slice(0, 4000).includes(`v${version}`) && agents.includes(`v${version}`),
  `changelog=${changelog.includes(`## [v${version}]`)} roadmap=${roadmap.slice(0, 4000).includes(`v${version}`)} agents=${agents.includes(`v${version}`)}`);

const readmeFiles = ['README.md', 'README.pt-BR.md', 'README.es.md', 'README.fr.md', 'README.de.md', 'README.ja.md', 'README.zh.md', 'README.ar.md', 'README.ko.md'];
const readmeBad = readmeFiles.filter((f) => {
  const s = read(f);
  const i = s.indexOf('## Latest');
  const block = i >= 0 ? s.slice(i, i + 2400) : s.slice(0, 2400);
  return !block.includes(`v${version}`);
});
check('F3: all 8 READMEs name the current version in Latest', readmeBad.length === 0, readmeBad.join(', '));

const guide = readGuide().data;
const guideHtml = read('docs/guide.html');
const manifest = readJson('docs/guide.manifest.json');
const roadHas = Array.isArray(guide.road) && guide.road.some((r) => r[0] === `v${version}`);
check('F4: guide DTA, HTML chip, manifest and road carry the current version',
  guide.ver?.a === `v${version}` && guideHtml.includes(`id="ver">v${version}<`) && manifest.version === `v${version}` && roadHas,
  `DTA=${guide.ver?.a} chip=${guideHtml.includes(`id="ver">v${version}<`)} manifest=${manifest.version} road=${roadHas}`);

const patch = readJson('public/patch-notes.json');
const releases = readJson('public/releases.json');
const stable = readJson('public/stable.json');
const android = readJson('public/android.json');
const tag = `v${version}`;
const patchOk = String(patch.current) === version && Array.isArray(patch.releases) && patch.releases[0]?.version === version;
const releasesOk = String(releases.latest) === version && releases.releases?.[0]?.version === version && releases.releases?.[0]?.tag === tag && String(releases.releases?.[0]?.url || '').includes(`/download/${tag}/`);
import { stableVersion } from './lib/stable-version.mjs';
const expected = stableVersion(version);
const stableOk = String(stable.version) === expected && stable.tag === `v${expected}` && stable.stable === true && stable.tests?.fail === 0;
const androidOk = String(android.version) === version && android.tag === tag && android.asset === `OLYMPUS-${version}-android.apk` && String(android.url || '').includes(`/download/${tag}/`) && /^[a-f0-9]{64}$/.test(android.sha256 || '');
check('F5: public manifests (patch-notes, releases, stable, android) name the current version',
  patchOk && releasesOk && stableOk && androidOk,
  `patch=${patchOk} releases=${releasesOk} stable=${stableOk} android=${androidOk}`);

const i18n = read('landing/i18n.js');
check('F6: landing ex_12p names the current version', new RegExp(`v${version.replace(/\./g, '\\.')}`).test(i18n), 'landing/i18n.js ex_12p missing current version');

console.log(failures ? `\ndocs-freshness: ${failures} failure(s)` : '\ndocs-freshness: all checks passed');
process.exit(failures ? 1 : 0);
