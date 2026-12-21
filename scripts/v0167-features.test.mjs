#!/usr/bin/env node
/**
 * v0167-features.test.mjs — v0.1.67: release hardening and roadmap to v0.2.0.
 *
 * Run: npx tsx scripts/v0167-features.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGuide } from './guide-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ' — ' + String(detail).slice(0, 240)}`);
  if (!ok) failures++;
}

const version = read('VERSION').trim();
const pkg = JSON.parse(read('package.json'));
check('R1: VERSION is semver and package.json agrees', /^\d+\.\d+\.\d+$/.test(version) && pkg.version === version, `${version} / ${pkg.version}`);
const guide = readGuide().data;
const road = guide.road || [];
const measured = ['v0.1.61', 'v0.1.62', 'v0.1.63', 'v0.1.64', 'v0.1.65', 'v0.1.66', 'v0.1.67'];
check('R2: the roadmap marks v0.1.61..v0.1.67 and the road through v0.2.0 measured, keeping v0.3.0 planned',
  measured.every((v) => road.some((r) => r[0] === v && r[5] === 'measured'))
  && ['v0.1.70', 'v0.1.80', 'v0.1.95', 'v0.1.99', 'v0.2.0'].every((v) => road.some((r) => r[0] === v && r[5] === 'measured'))
  && road.some((r) => r[0] === 'v0.3.0' && r[5] === 'planned')
  && guide.ver?.a === 'v' + version, road.map((r) => `${r[0]}:${r[5]}`).join(' '));
check('R3: every v0.1.62..v0.1.67 data block is present in the guide',
  ['v0162', 'v0163', 'v0164', 'v0165', 'v0166', 'v0167'].every((k) => guide[k] && guide[k].status === 'measured'),
  Object.keys(guide).filter((k) => /^v016/.test(k)).join(','));
const roadmap = read('ROADMAP.md');
check('R4: ROADMAP forward table carries v0.1.62..v0.1.67 and v0.2.0',
  measured.every((v) => roadmap.includes(`| ${v} |`)) && roadmap.includes('| v0.2.0 |'));
const changelog = read('CHANGELOG.md');
check('R5: CHANGELOG has entries for v0.1.61..v0.1.67',
  ['0.1.61', '0.1.62', '0.1.63', '0.1.64', '0.1.65', '0.1.66', '0.1.67'].every((v) => changelog.includes(`## [v${v}]`)));
const patch = JSON.parse(read('public/patch-notes.json'));
const releases = JSON.parse(read('public/releases.json'));
import { stableVersion } from './lib/stable-version.mjs';
const stable = JSON.parse(read('public/stable.json'));
const android = JSON.parse(read('public/android.json'));
check('R6: public manifests all name 0.1.67',
  patch.current === version && releases.latest === version && stable.version === stableVersion(version) && android.version === version
  && stable.tests?.fail === 0);
check('R7: READMEs, landing and screen manifest carry the current version',
  read('README.md').includes(`OLYMPUS v${version}`) && read('README.ko.md').includes(`OLYMPUS v${version}`)
  && read('landing/i18n.js').includes(`v${version}`) && JSON.parse(read('screenshots/assets.manifest.json')).version === `v${version}`);
check('R8: all shipped feature modules and Build F exist',
  ['src/lib/curation-flows.ts', 'src/lib/mcp-control.ts', 'src/lib/free-lanes-canary.ts', 'src/lib/run-ledger.ts', 'src/lib/isolation-profiles.ts', 'builds/f.json', 'data/curation-flows.json'].every((f) => fs.existsSync(path.join(ROOT, f))));
check('R9: packaged opt-in MCP kit remains gated',
  /mcp-guide-server\.mjs/.test(read('scripts/sync-standalone-assets.mjs')) && /packaged MCP kit/.test(read('scripts/verify-standalone.mjs'))
  && /mcp-guide-server\.mjs/.test(read('electron-builder.yml')));

console.log(failures ? `\nv0167-features: ${failures} failure(s)` : '\nv0167-features: all checks passed');
process.exit(failures ? 1 : 0);
