#!/usr/bin/env node
/**
 * v0171-features.test.mjs — v0.1.71: Gods legend + base/acquired split,
 * Logs category filter + Esc, notification taxonomy/filter.
 *
 * Run: npx tsx scripts/v0171-features.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ' — ' + String(detail).slice(0, 240)}`);
  if (!ok) failures++;
}

const gd = read('src/components/olympus/god-detail.tsx');
check('G1: God detail shows a legend for base vs acquired arsenal and Callimachus/local hybrid retrieval',
  /data-god-legend/.test(gd) && /Base arsenal/.test(gd) && /Acquired arsenal/.test(gd)
  && /local hybrid retrieval/i.test(gd) && /FTS5 \+ dense vectors/.test(gd) && /768d/.test(gd) && /RRF/.test(gd));
check('G2: God detail separates base (shipped) and acquired (proven) arsenals explicitly',
  /data-arsenal="base"/.test(gd) && /data-arsenal="acquired"/.test(gd) && /Base \{t\('god\.demigods'/.test(gd)
  && /Acquired arsenal · proven/.test(gd) && /data-callimachus-legend/.test(gd));
const gi = read('src/components/olympus/god-intelligence-dashboard.tsx');
check('G3: God Intelligence has a plain-language legend for Callimachus maintenance and local hybrid retrieval',
  /data-god-loops-legend/.test(gi) && /VaultBrain maintenance/.test(gi) && /Local hybrid retrieval/.test(gi)
  && /FTS5/.test(gi) && /RRF/.test(gi) && /deterministic passes/.test(gi));
const logs = read('src/components/olympus/logs-dashboard.tsx');
check('L1: Logs has outcome category filter chips with counts',
  /data-logs-category-filter/.test(logs) && /hopStatus/.test(logs) && /hopCounts/.test(logs)
  && /\['all', 'completed', 'parked', 'running'\]/.test(logs));
check('L2: Logs detail closes with Escape and keeps export/pagination',
  /ev\.key === 'Escape'/.test(logs) && /exportHops/.test(logs) && /logs\.showMore/.test(logs));
const nc = read('src/components/olympus/notification-center.tsx');
check('N1: Notifications have four categories (instincts, knowledge, tools, talents) with icons',
  /NOTIFY_CATEGORY/.test(nc) && /instincts/.test(nc) && /knowledge/.test(nc) && /tools/.test(nc) && /talents/.test(nc)
  && /data-notif-categories/.test(nc) && /data-notif-category=/.test(nc) && /Brain, BookOpen, Wrench, Award/.test(nc));
check('N2: Notification rows show category badge and can be filtered',
  /NOTIFY_CATEGORY\[e\.type\] === category/.test(nc) && /NOTIFY_CATEGORY\[e\.type\]/.test(nc));

console.log(failures ? `\nv0171-features: ${failures} failure(s)` : '\nv0171-features: all checks passed');
process.exit(failures ? 1 : 0);
