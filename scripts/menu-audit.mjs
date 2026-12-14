#!/usr/bin/env node
/**
 * menu-audit.mjs — v0.1.41 (F0): every menu item declares a pillar or a port.
 *
 * The UI is the source of the item ids; the manifest is the source of the
 * declaration. The audit fails on any item the UI renders without a manifest
 * entry, any manifest entry the UI no longer renders, and any item that
 * declares zero or two pillars/ports.
 *
 * It reads only two files and needs no install:
 *   docs/guide.html                              (nav tabs + view sections)
 *   src/components/olympus/activity-bar.tsx      (panes + settings modal)
 *
 * Usage: node scripts/menu-audit.mjs [--json]
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');
const json = process.argv.includes('--json');

const guide = read('docs/guide.html');
const bar = read('src/components/olympus/activity-bar.tsx');
const manifest = JSON.parse(read('scripts/f0-menu-manifest.json'));

const unique = (list) => [...new Set(list)];
const guideNav = unique([...guide.matchAll(/data-act="tab" data-v="([a-z0-9-]+)"/g)].map((m) => m[1]));
const guideViews = unique([...guide.matchAll(/id="v-([a-z0-9-]+)"/g)].map((m) => m[1]));
// v0.1.43 — the rail is data-driven (PRIMARY/MORE arrays), so the source of
// truth is every `id: '<pane>'` entry plus the literal Gods pane.
const appPanes = unique([
  ...[...bar.matchAll(/id: '([a-z0-9-]+)'/g)].map((m) => m[1]),
  ...[...bar.matchAll(/pane: '([a-z0-9-]+)'/g)].map((m) => m[1]),
  ...[...bar.matchAll(/data-pane="([a-z0-9-]+)"/g)].map((m) => m[1]),
]);
const appModal = /setSettingsOpen/.test(bar) ? ['settings'] : [];

const actual = new Map();
for (const id of guideNav) actual.set(`guide:${id}`, { surface: 'guide', id, kind: 'view' });
for (const id of appPanes) actual.set(`app:${id}`, { surface: 'app', id, kind: 'pane' });
for (const id of appModal) actual.set(`app:${id}`, { surface: 'app', id, kind: 'modal' });

const declared = new Map();
for (const item of manifest.items || []) declared.set(`${item.surface}:${item.id}`, item);

const problems = [];
const warnings = [];

for (const [key, item] of actual) {
  if (!declared.has(key)) problems.push(`undeclared ${key} (${item.kind})`);
}
for (const [key, item] of declared) {
  if (!actual.has(key)) problems.push(`stale manifest entry ${key} (the UI no longer renders it)`);
  const keys = Object.keys(item.declares || {});
  if (keys.length !== 1) problems.push(`${key} declares ${keys.length} values (exactly one pillar XOR port required)`);
  const [kind, value] = keys.length === 1 ? [keys[0], item.declares[keys[0]]] : [null, null];
  if (kind === 'pillar' && !(manifest.pillars || []).includes(value)) problems.push(`${key} has unknown pillar ${value}`);
  if (kind === 'port' && !(manifest.ports || []).includes(value)) problems.push(`${key} has unknown port ${value}`);
  if (kind && kind !== 'pillar' && kind !== 'port') problems.push(`${key} declares unknown class ${kind}`);
  const levels = item.disclosure?.levels;
  if (!Array.isArray(levels) || levels.join(',') !== '1,2,3') {
    problems.push(`${key} must declare disclosure levels 1,2,3`);
  }
  if (item.disclosure?.default !== 1) problems.push(`${key} must open at disclosure level 1`);
}

// The nav and the rendered sections must be the same set.
for (const id of guideNav) if (!guideViews.includes(id)) problems.push(`guide nav ${id} has no section id="v-${id}"`);
for (const id of guideViews) if (!guideNav.includes(id)) problems.push(`guide section v-${id} is not reachable from the nav`);

// A keyboard shortcut is a nice-to-have, never a gate (accessibility is Tab).
const shortcutBlock = guide.match(/var ord=\[([^\]]+)\]/);
if (shortcutBlock) {
  const ord = shortcutBlock[1].split(',').map((s) => s.trim().replace(/^"|"$/g, ''));
  for (const id of guideViews) if (!ord.includes(id)) warnings.push(`guide view ${id} has no number-key shortcut`);
}

const summary = {
  ok: problems.length === 0,
  counts: {
    guide_views: guideViews.length,
    app_panes: appPanes.length,
    app_modals: appModal.length,
    manifest_items: declared.size,
  },
  problems,
  warnings,
};
if (json) console.log(JSON.stringify(summary, null, 2));
else {
  console.log(`menu-audit — guide ${summary.counts.guide_views} views · app ${summary.counts.app_panes} panes + ${summary.counts.app_modals} modal · manifest ${summary.counts.manifest_items}`);
  for (const w of warnings) console.log(`WARN  ${w}`);
  if (problems.length) {
    for (const p of problems) console.error(`FAIL  ${p}`);
    console.error(`menu-audit FAILED — ${problems.length} problem(s)`);
  } else console.log('menu-audit PASS — every menu item declares exactly one pillar or port');
}
process.exit(problems.length ? 1 : 0);
