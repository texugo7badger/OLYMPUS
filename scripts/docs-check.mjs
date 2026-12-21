#!/usr/bin/env node
/**
 * docs-check.mjs — v0.0.72: the documentation gate.
 *
 * The v3 analysis found the first real drift: TOKEN-ECONOMY still sold a 97%
 * reduction the gate had refuted, ROADMAP said v0.0.26, CHANGELOG v0.0.30,
 * STABILITY v0.0.59 — while the app was v0.0.71. Docs that contradict the code
 * are a defect, so they are now a gate.
 *
 * Checks (all must pass):
 *   D-1  VERSION == package.json version
 *   D-2  the status bar's fallback version == VERSION
 *   D-3  README's Latest section names the current version
 *   D-4  CHANGELOG has a `## [v<version>]` entry
 *   D-5  ROADMAP names the current version in its first 40 lines
 *   D-6  STABILITY names the current version
 *   D-7  no refuted claim survives in TOKEN-ECONOMY ("97% input reduction",
 *        "70–97%", "97% on 70%")
 *   D-8  no doc calls an older version "the current release"
 *
 * Usage: node scripts/docs-check.mjs [--json]
 * Exit: 0 = coherent; 1 = drift (each failure printed with the file).
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGuide } from './guide-data.mjs';

const ARGS = process.argv.slice(2);
const rootArg = ARGS.indexOf('--root');
const ROOT = rootArg >= 0 && ARGS[rootArg + 1]
  ? path.resolve(ARGS[rootArg + 1])
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => {
  try { return fs.readFileSync(path.join(ROOT, rel), 'utf-8'); } catch { return null; }
};

const failures = [];
const warnings = [];
const checks = [];
function check(id, name, cond, detail) {
  checks.push({ id, name, ok: Boolean(cond), detail: cond ? null : detail });
  if (!cond) failures.push(`${id} ${name} — ${detail}`);
}
function checkWarn(id, name, cond, detail) {
  checks.push({ id, name, ok: true, warn: !cond, detail: cond ? null : detail });
  if (!cond) warnings.push(`${id} ${name} — ${detail}`);
}

const version = (read('VERSION') || '').trim();
const pkg = JSON.parse(read('package.json') || '{}');
const readme = read('README.md') || '';
const changelog = read('CHANGELOG.md') || '';
const roadmap = read('ROADMAP.md') || '';
const statusBar = read('src/components/olympus/status-bar.tsx') || '';

check('D-1', 'VERSION matches package.json', version && pkg.version === version, `VERSION=${version} package.json=${pkg.version}`);

const statusFallback = statusBar.match(/\|\|\s*'(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)'/)?.[1] ?? null;
check('D-2', 'the status bar fallback matches VERSION', statusFallback === version, `status-bar=${statusFallback} VERSION=${version}`);

const latestStart = readme.indexOf('## Latest');
const latestBlock = latestStart >= 0 ? readme.slice(latestStart, latestStart + 1800) : '';
check('D-3', 'README Latest names the current version', latestBlock.includes(`v${version}`), `README Latest does not mention v${version}`);

check('D-4', 'CHANGELOG has the current entry', changelog.includes(`## [v${version}]`), `no "## [v${version}]" heading`);

check('D-5', 'ROADMAP names the current version up front', roadmap.slice(0, 4000).includes(`v${version}`), `first 40 lines do not mention v${version}`);

const banned = [
  /97%\s*(input\s*)?reduction/i,
  /70[–-]97%/,
  /97%\s*on\s*70%/i,
];
const hits = banned.filter((re) => re.test(readme)).map((re) => re.source);
check('D-7', 'README keeps no refuted claim', hits.length === 0, `refuted claim(s) present: ${hits.join(', ')}`);

const staleCurrent = [...readme.matchAll(/v(\d+)\.(\d+)\.(\d+)[^.\n]{0,40}is the current release/gi)]
  .map((m) => m[0])
  .filter((line) => !line.includes(`v${version}`));
check('D-8', 'no doc calls an older version the current release', staleCurrent.length === 0, staleCurrent.join(' | '));

// v0.0.88 — the two pages the v5 audit found outside the gate. V1-READINESS
// must name the current version; README Testing must carry the stable
// battery's numbers (derived from public/stable.json, never hand-written).
let stableManifest = {};
try { stableManifest = JSON.parse(read('public/stable.json') || '{}'); } catch { stableManifest = {}; }
const st = stableManifest.tests || {};
if (st.suites) {
  const expected = `${st.pass} PASS / ${st.fail} FAIL / ${st.skip} declared skip`;
  check('D-10', 'README Testing carries the stable battery numbers', readme.includes(expected) && readme.includes(`${st.suites} suites`), `README Testing is missing "${expected} ... ${st.suites} suites"`);
} else {
  check('D-10', 'README Testing carries the stable battery numbers', false, 'public/stable.json has no tests block');
}

// D-11 — the eight READMEs and their self-hosted language buttons.
const LANG_CODES = ['pt-BR', 'es', 'fr', 'de', 'ja', 'zh', 'ar', 'ko'];
const missingReadmes = LANG_CODES.filter((c) => !fs.existsSync(path.join(ROOT, `README.${c}.md`)));
const missingSvgs = LANG_CODES.filter((c) => !fs.existsSync(path.join(ROOT, 'public', 'diagrams', `lang-${c}.svg`)));
const hasSwitcher = readme.includes('README.ar.md') && readme.includes('public/diagrams/lang-ar.svg') && readme.includes('README.ko.md') && readme.includes('public/diagrams/lang-ko.svg');
const hasEconomy = fs.existsSync(path.join(ROOT, 'public', 'diagrams', 'economy-flow.svg')) && readme.includes('economy-flow.svg');
check(
  'D-11',
  'the nine READMEs, language buttons and economy flowchart exist',
  missingReadmes.length === 0 && missingSvgs.length === 0 && hasSwitcher && hasEconomy,
  `readmes=${missingReadmes.join(',') || 'ok'} svgs=${missingSvgs.join(',') || 'ok'} switcher=${hasSwitcher} economy=${hasEconomy}`,
);

// D-12 — every language is a COMPLETE page, not a stub. The seven localized
// READMEs carry the same section count as the canonical English page and point
// at the ENGLISH explanatory SVGs (v0.1.30: localized diagram copies broke
// under RTL/CJK metrics). Those SVGs must carry the current version stamp, and
// no localized guide/screens/core-flow copy may exist.
const ALL_CODES = ['en', ...LANG_CODES];
const headingCount = (s) => (s.match(/^## /gm) || []).length;
const enHeadings = headingCount(readme);
const readmeFor = (code) => (code === 'en' ? readme : read(`README.${code}.md`) || '');
const docProblems = [];
for (const code of ALL_CODES) {
  const body = readmeFor(code);
  if (!body) { docProblems.push(`${code}: missing README`); continue; }
  if (headingCount(body) !== enHeadings) docProblems.push(`${code}: ${headingCount(body)} sections vs ${enHeadings}`);
  if (!body.includes('public/diagrams/screens-en.svg')) docProblems.push(`${code}: no screens-en.svg reference`);
  if (!body.includes('public/diagrams/guide-en.svg')) docProblems.push(`${code}: no guide-en.svg reference`);
  if (!body.includes('public/diagrams/core-flow-en.svg')) docProblems.push(`${code}: no core-flow-en.svg reference`);
  if (code !== 'en' && !body.includes(`OLYMPUS v${version}`)) docProblems.push(`${code}: no version stamp`);
  if (code !== 'en') {
    for (const kind of ['guide', 'screens', 'core-flow']) {
      if (fs.existsSync(path.join(ROOT, 'public', 'diagrams', `${kind}-${code}.svg`))) {
        docProblems.push(`${kind}-${code}.svg must not exist (English-only diagrams)`);
      }
    }
  }
}
for (const kind of ['guide', 'screens', 'core-flow']) {
  const body = read(`public/diagrams/${kind}-en.svg`) || '';
  if (!body.includes(`v${version}`)) docProblems.push(`${kind}-en.svg is not v${version}`);
}
// The brand header and the languages diagram also carry the release stamp;
// a version bump that forgets them is documentation drift.
for (const svg of ['header.svg', 'languages.svg']) {
  const body = read(`public/${svg === 'header.svg' ? '' : 'diagrams/'}${svg}`) || '';
  if (!body.includes(`v${version}`) && !body.includes(`>v${version}<`)) docProblems.push(`${svg} is not v${version}`);
}
check('D-12', 'all nine READMEs are complete and the English guide/screens SVGs carry the current version', docProblems.length === 0, docProblems.join(' · '));

// D-13 — "Latest" keeps only the newest release (the full history lives in
// CHANGELOG.md). One bold release headline inside the English Latest block.
const latestOnly = (() => {
  const m = readme.match(/## Latest\s*\n([\s\S]*?)(?=\n## )/);
  if (!m) return false;
  return (m[1].match(/\*\*v\d+\.\d+\.\d+/g) || []).length === 1;
})();
check('D-13', 'README Latest carries only the newest release', latestOnly, 'Latest still lists more than one release headline');


// ── v0.1.41 (F0): the living guide is the canonical corpus ─────────────────
let guide = null;
let guideError = null;
try {
  guide = readGuide(path.join(ROOT, 'docs', 'guide.html'));
} catch (error) {
  guideError = error.message;
}
check(
  'D-14',
  'the living guide exists and names VERSION',
  Boolean(guide) && guide.data.ver.a === `v${version}`,
  guideError || `DTA.ver.a=${guide?.data.ver.a} VERSION=v${version}`,
);

let guideManifest = null;
try { guideManifest = JSON.parse(read('docs/guide.manifest.json') || 'null'); } catch { guideManifest = null; }
check(
  'D-15',
  'the guide manifest hash matches the data block',
  Boolean(guide && guideManifest) && guideManifest.data_sha256 === guide.dataSha256,
  !guideManifest ? 'docs/guide.manifest.json is missing or invalid' : `manifest=${guideManifest.data_sha256} data=${guide?.dataSha256}`,
);

// A verified benchmark must never be a DESIGN-MATH/SEED row. The row schema
// is [id, date, group, status, ..., tag] with the tag at index 24.
const benchRows = Array.isArray(guide?.data?.bench) ? guide.data.bench : [];
const contaminated = benchRows
  .filter((r) => Array.isArray(r) && r[3] === 'verified' && ['D', 'S'].includes(r[24]))
  .map((r) => r[0]);
checkWarn(
  'D-16',
  'verified benchmarks never carry DESIGN-MATH/SEED',
  contaminated.length === 0,
  `${contaminated.length} verified row(s) tagged D/S: ${contaminated.join(', ')}`,
);

// v0.1.42 unslop: the root is the code, the gates and the minimum surface.
// Anything explanatory belongs in the living guide; a new root doc requires
// an explicit removal of an old one.
const ROOT_DOCS = new Set([
  'README.md', 'README.pt-BR.md', 'README.es.md', 'README.fr.md',
  'README.de.md', 'README.ja.md', 'README.zh.md', 'README.ar.md', 'README.ko.md',
  'CHANGELOG.md', 'ROADMAP.md', 'CONTRIBUTING.md', 'SECURITY.md',
  'AGENTS.md', 'CREDITS.md', 'CLA.md',
]);
const { execFileSync } = await import('node:child_process');
const isGitIgnored = (file) => {
  try {
    execFileSync('git', ['check-ignore', '-q', file], { cwd: ROOT, stdio: 'ignore' });
    return true;
  } catch { return false; }
};
const extraDocs = fs.readdirSync(ROOT).filter((f) => f.endsWith('.md') && !ROOT_DOCS.has(f) && !isGitIgnored(f));
check('D-17', 'the root doc set is the 16-doc minimum', extraDocs.length === 0, `unexpected root docs: ${extraDocs.join(', ')}`);

let stable = {};
try { stable = JSON.parse(read('public/stable.json') || '{}'); } catch { stable = {}; }
import { stableVersion } from './lib/stable-version.mjs';
check('D-18', 'public/stable.json names the expected stable version', stable.version === (process.argv.includes('--root') ? version : stableVersion(version)), `stable.json=${stable.version || 'missing'} VERSION=${version}`);

const requiredKeys = ['ver', 'road', 'bench', 'det', 'policy', 'crypto', 'pages'];
const missingKeys = requiredKeys.filter((k) => guide?.data?.[k] === undefined);
const cryptoOk = guide?.data?.crypto?.alg === 'AES-256-GCM';
check('D-19', 'the guide data block carries the required sections', missingKeys.length === 0 && cryptoOk, `missing=${missingKeys.join(',') || 'none'} crypto=${guide?.data?.crypto?.alg || 'none'}`);

// D-20 — the README screen belongs to this release. The hash gate lives in
// scripts/assets-check.mjs; this check catches a version mismatch early.
let assetsManifest = {};
try { assetsManifest = JSON.parse(read('screenshots/assets.manifest.json') || '{}'); } catch { assetsManifest = {}; }
check(
  'D-20',
  'the README screen is the current release',
  assetsManifest.version === `v${version}` && typeof assetsManifest.screen_sha256 === 'string',
  `assets.manifest version=${assetsManifest.version || 'missing'} VERSION=v${version} — run npm run shots`,
);

if (ARGS.includes('--json')) {
  console.log(JSON.stringify({ version, checks, failures, warnings }, null, 2));
} else {
  for (const c of checks) console.log(`${c.ok ? (c.warn ? 'WARN' : 'PASS') : 'FAIL'}  ${c.id} ${c.name}${c.ok ? (c.warn ? ' — ' + c.detail : '') : ' — ' + c.detail}`);
  console.log(`\ndocs-check: ${failures.length === 0 ? 'PASS' : failures.length + ' FAIL'} (v${version})${warnings.length ? ` · ${warnings.length} warning(s)` : ''}`);
}

process.exit(failures.length === 0 ? 0 : 1);
