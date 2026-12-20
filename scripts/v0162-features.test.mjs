#!/usr/bin/env node
/**
 * v0162-features.test.mjs — v0.1.62: weekly curation, simulations and
 * discoveries flow; public provenance; private workspace separated;
 * verified contribution prompts.
 *
 * Run: npx tsx scripts/v0162-features.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGuide } from './guide-data.mjs';
import {
  CURATION_SCHEMA, publicCurationView, validateContributionPrompt,
  validateCurationDocument, validateProvenance,
} from '../src/lib/curation-flows.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ' — ' + String(detail).slice(0, 240)}`);
  if (!ok) failures++;
}

const doc = JSON.parse(read('data/curation-flows.json'));
const valid = validateCurationDocument(doc);
check('C1: curation-flows@1 validates and declares curation, simulation and discovery',
  valid.ok && doc.schema === CURATION_SCHEMA && ['curation', 'simulation', 'discovery'].every((k) => doc.flows.some((f) => f.kind === k)),
  valid.errors.join('; '));
check('C2: every flow carries https provenance with source, checkedAt and tag',
  doc.flows.every((f) => validateProvenance(f.provenance).length === 0 && f.approval === 'explicit'),
  JSON.stringify(doc.flows.map((f) => f.provenance)));
check('C3: contribution prompts are verified (schema, quarantine, provenance, approval)',
  doc.contributions.length >= 3 && doc.contributions.every((c) => validateContributionPrompt(c).length === 0),
  JSON.stringify(doc.contributions.map((c) => validateContributionPrompt(c))));
check('C4: validation refuses missing provenance, quarantine off and private paths',
  validateCurationDocument({ ...doc, flows: [{ ...doc.flows[0], provenance: { source: 'x', url: 'http://x', checkedAt: 'bad', tag: '' } }] }).ok === false
  && validateContributionPrompt({ ...doc.contributions[0], quarantine: false }).length > 0
  && validateContributionPrompt({ ...doc.contributions[0], prompt: 'see /home/user/.env' }).length > 0);

const pub = publicCurationView(doc);
const pubJson = JSON.stringify(pub);
check('C5: the public view strips private workspace paths and keeps provenance',
  !pubJson.includes('07_Reviews') && !pubJson.includes('"privateWorkspace"') && pub.flows.every((f) => f.workspace === 'private' && f.provenance.url.startsWith('https://'))
  && pub.privacy.publicContainsPrivate === false && pub.privacy.privateWorkspaceSeparated === true,
  pubJson.slice(0, 200));
const route = read('src/app/api/olympus/curation/route.ts');
check('C6: curation API is read-auth, no-store, validates and returns the public view',
  /requireReadAuth/.test(route) && /NO_CACHE_HEADERS/.test(route) && /validateCurationDocument/.test(route) && /publicCurationView/.test(route) && /privateWorkspaceSeparated/.test(route));

const guide = readGuide().data;
check('C7: guide DTA carries public curation + discoveries with provenance and no private path',
  guide.curation?.schema === CURATION_SCHEMA && guide.curation.flows?.every((f) => f.provenance?.url?.startsWith('https://'))
  && Array.isArray(guide.disc) && guide.disc.length >= 3 && !JSON.stringify(guide.curation).includes('07_Reviews')
  && !!guide.v0162 && guide.v0162.status === 'measured');

const landing = read('landing/index.html');
const i18n = read('landing/i18n.js');
check('C8: landing expands with the curation section in 9 languages',
  landing.includes('id="curation"') && landing.includes('data-i18n="curation_title"') && landing.includes('data-i18n="curation_contrib"')
  && ['curation_title', 'curation_1p', 'curation_2p', 'curation_3p', 'curation_contrib'].every((k) => i18n.includes(k + ':') || i18n.includes('"' + k + '"')));

console.log(failures ? `\nv0162-features: ${failures} failure(s)` : '\nv0162-features: all checks passed');
process.exit(failures ? 1 : 0);
