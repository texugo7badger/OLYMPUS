#!/usr/bin/env node
/**
 * docs-regen.mjs — v0.1.41 (F0): deterministic version surfaces.
 *
 * One release id, two writers of truth: VERSION (release) and
 * docs/guide.html (data block). This script only touches the registered
 * surfaces below — never the kernel, never narrative prose beyond the
 * forward roadmap table that is generated from DTA.road.
 *
 * Surfaces:
 *   1. ARCHITECTURE header version (v0.1.5 → current)
 *   2. release stamp line in the technical docs without a generated heading
 *   3. version strings in the brand/guide SVGs
 *   4. the living-guide link in README.md
 *   5. the forward roadmap table in ROADMAP.md (markers, generated)
 *
 * Usage:
 *   node scripts/docs-regen.mjs --check   # exit 1, lists drifts, writes nothing
 *   node scripts/docs-regen.mjs --write   # idempotent; a second run is a no-op
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGuide } from './guide-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');
const write = (rel, body) => writeFileSync(path.join(ROOT, rel), body);

const VERSION = read('VERSION').trim();
const MANIFEST = (() => {
  try { return JSON.parse(read('docs/guide.manifest.json')); } catch { return {}; }
})();
const GUIDE = (() => {
  try { return readGuide().data; } catch { return null; }
})();
const STAMP_DATE = (MANIFEST.generated_at || new Date().toISOString()).slice(0, 10);
const STAMP_HASH = (MANIFEST.data_sha256 || 'unknown').slice(0, 8);

const STAMPS = [];

const SVGS = [
  'public/header.svg',
  'public/diagrams/languages.svg',
  'public/diagrams/guide-en.svg',
  'public/diagrams/screens-en.svg',
  'public/diagrams/core-flow-en.svg',
  'public/badge-bar.svg',
];

const GUIDE_LINK = '> **Living guide — benchmarks, costs, roadmap and community exchange:** [olympus.7badger.com/mission](https://olympus.7badger.com/mission)';
const ROAD_BEGIN = '<!-- OLYMPUS:FORWARD:BEGIN (generated from docs/guide.html — do not edit by hand) -->';
const ROAD_END = '<!-- OLYMPUS:FORWARD:END -->';

function stampLine(review) {
  return `> Release stamp: v${VERSION} · content ${review} · guide ${STAMP_HASH} · ${STAMP_DATE}`;
}

function withStamp(rel, review, body) {
  const line = stampLine(review);
  const existing = /^> Release stamp: v[0-9][^\n]*$/m;
  if (existing.test(body)) return body.replace(existing, line);
  const firstBreak = body.indexOf('\n');
  if (firstBreak < 0) return `${body}\n\n${line}\n`;
  // After the first heading line and its following blank line.
  const afterHeading = body.slice(0, firstBreak + 1);
  const rest = body.slice(firstBreak + 1).replace(/^\n/, '');
  return `${afterHeading}\n${line}\n\n${rest}`;
}

function roadmapTable() {
  // readGuide parses the DTA object as data, so quoted keys and text containing
  // "road:[" cannot confuse roadmap extraction.
  const rows = GUIDE?.road;
  if (!Array.isArray(rows)) throw new Error('guide has no valid road[] data');
  const esc = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const lines = [
    ROAD_BEGIN,
    '## Forward plan (from the guide data block)',
    '',
    '| Version | Sprint | Theme | Evidence | Gate | Status |',
    '|---|---|---|---|---|---|',
    ...rows.map((r) => `| ${esc(r[0])} | ${esc(r[1])} | ${esc(r[2])} | ${esc(r[3])} | ${esc(r[4])} | ${esc(r[5])} |`),
    '',
    ROAD_END,
  ];
  return lines.join('\n');
}

function expected() {
  const out = new Map();

  // 1 + 2. ARCHITECTURE header and stamps
  for (const [rel, review] of STAMPS) {
    let body = read(rel);
    if (rel === 'ARCHITECTURE.md') {
      body = body.replace(/^> OLYMPUS v[0-9]+\.[0-9]+\.[0-9]+ —/m, `> OLYMPUS v${VERSION} —`);
      body = body.replace(/the v[0-9]+\.[0-9]+\.[0-9]+ truth/g, `the v${VERSION} truth`);
    }
    out.set(rel, withStamp(rel, review, body));
  }

  // 3. SVGs
  for (const rel of SVGS) {
    const body = read(rel);
    let stamped = body.replace(/v0\.1\.[0-9]{2}/g, `v${VERSION}`);
    if (rel === 'public/badge-bar.svg') {
      stamped = stamped.replace(/(data-field="version">)[^<]*(<)/, (_, start, end) => `${start}${VERSION}${end}`);
    }
    out.set(rel, stamped);
  }

  // 4. README guide link
  {
    let body = read('README.md');
    if (!body.includes('https://olympus.7badger.com/mission')) {
      const anchor = body.indexOf('\n---\n');
      if (anchor < 0) throw new Error('README has no first horizontal rule for the guide link');
      body = `${body.slice(0, anchor)}\n\n${GUIDE_LINK}\n${body.slice(anchor)}`;
    }
    out.set('README.md', body);
  }

  // 5. the living guide's static version chip (#ver). The data block has its
  // own ver.a; this is the header the user sees before the first render.
  {
    const body = read('docs/guide.html');
    out.set('docs/guide.html', body.replace(/(<span class="vc" id="ver">)v[0-9.]+(<\/span>)/, `$1v${VERSION}$2`));
  }

  // 6. ROADMAP forward table
  {
    let body = read('ROADMAP.md');
    const table = roadmapTable();
    const begin = body.indexOf(ROAD_BEGIN);
    const end = body.indexOf(ROAD_END);
    if (begin >= 0 && end > begin) {
      body = body.slice(0, begin) + table + body.slice(end + ROAD_END.length);
    } else {
      const intro = 'the post-v0.1.0 community work.';
      const at = body.indexOf(intro);
      if (at < 0) throw new Error('ROADMAP intro paragraph not found');
      const insertAt = at + intro.length;
      body = `${body.slice(0, insertAt)}\n\n${table}${body.slice(insertAt)}`;
    }
    out.set('ROADMAP.md', body);
  }

  return out;
}

function main() {
  const writeMode = process.argv.includes('--write');
  const expectedFiles = expected();
  const drifts = [];
  for (const [rel, want] of expectedFiles) {
    let have = '';
    try { have = read(rel); } catch { have = null; }
    if (have !== want) drifts.push(rel);
  }
  if (!writeMode) {
    if (drifts.length) {
      console.error(`docs:regen FAIL — ${drifts.length} surface(s) out of date`);
      for (const f of drifts) console.error(`  - ${f}`);
      process.exit(1);
    }
    console.log('docs:regen PASS — every registered surface is current');
    return;
  }
  let changed = 0;
  for (const [rel, want] of expectedFiles) {
    const have = (() => { try { return read(rel); } catch { return null; } })();
    if (have !== want) { write(rel, want); changed++; }
  }
  console.log(changed ? `docs:regen wrote ${changed} file(s)` : 'docs:regen — no changes');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (error) { console.error(`docs:regen FAIL — ${error.message}`); process.exit(1); }
}
