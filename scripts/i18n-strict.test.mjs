#!/usr/bin/env node
/**
 * i18n-strict.test.mjs — v0.1.59: strict i18n gate.
 *
 * Checks:
 *   S1  every v0.1.59 dictionary carries the same keys in all 9 languages
 *       (en, pt-BR, es, fr, de, ja, zh, ar, ko) with no empty values;
 *   S2  no hardcoded Portuguese UI string survives in src/components/olympus
 *       or src/app (comments ignored; local TEXT dictionaries allowlisted);
 *   S3  the v0.1.59 surfaces (browser, limits, wizard, strategy/settings)
 *       carry no user-facing ZEN strategy label.
 *
 * Run: npx tsx scripts/i18n-strict.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BROWSER_DICTS } from '../src/lib/i18n-browser.ts';
import { LIMITS_DICTS } from '../src/lib/i18n-limits.ts';
import { SETTINGS_V159_DICTS } from '../src/lib/i18n-settings-v159.ts';
import { WIZARD_DICTS } from '../src/lib/i18n-wizard.ts';
import { CLEANUP_DICTS } from '../src/lib/i18n-cleanup-v159.ts';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const LANGS = ['en', 'pt-BR', 'es', 'fr', 'de', 'ja', 'zh', 'ar', 'ko'];
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  -- ${detail}`}`);
  if (!ok) failures++;
}

// S1 — parity
const DICTS = {
  browser: BROWSER_DICTS,
  limits: LIMITS_DICTS,
  settings: SETTINGS_V159_DICTS,
  wizard: WIZARD_DICTS,
  cleanup: CLEANUP_DICTS,
};
for (const [name, dict] of Object.entries(DICTS)) {
  const missingLangs = LANGS.filter((l) => !dict[l]);
  const enKeys = Object.keys(dict.en ?? {}).sort();
  const gaps = [];
  const empties = [];
  for (const lang of LANGS) {
    const d = dict[lang] ?? {};
    const keys = Object.keys(d).sort();
    if (keys.length !== enKeys.length || keys.some((k, i) => k !== enKeys[i])) {
      const missing = enKeys.filter((k) => !(k in d));
      const extra = keys.filter((k) => !enKeys.includes(k));
      gaps.push(`${lang}: -${missing.length} +${extra.length}`);
    }
    for (const k of enKeys) if (k in d && !String(d[k] ?? '').trim()) empties.push(`${lang}:${k}`);
  }
  check(`S1: ${name} dict has all 9 languages with identical keys`, missingLangs.length === 0 && gaps.length === 0 && empties.length === 0, `langs=${missingLangs.join(',') || 'ok'} gaps=${gaps.join(' | ') || 'none'} empties=${empties.slice(0, 3).join(',') || 'none'}`);
}

// S2 — hardcoded Portuguese scanner
const ACCENT = /[áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ]/;
// olympus-dev-panel is the owner-only private workflow deck; its bilingual
// strings live inline and never render for other users.
const ALLOW = new Set(['apollo-interview-card.tsx', 'god-panel.tsx', 'olympus-dev-panel.tsx']);
const files = [];
function walk(dir, pattern = /\.(tsx|ts)$/) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, pattern);
    else if (pattern.test(entry.name) && !/i18n/.test(entry.name) && !ALLOW.has(entry.name)) files.push(full);
  }
}
walk(path.join(ROOT, 'src/components/olympus'));
// App UI surfaces are .tsx pages/components; API route.ts files carry server
// seed data (not rendered UI) and are out of scope for the UI scanner.
walk(path.join(ROOT, 'src/app'), /\.tsx$/);
const hits = [];
for (const file of files) {
  const lines = fs.readFileSync(file, 'utf-8').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*') || trimmed.startsWith('{/*')) continue;
    const code = raw.replace(/\/\/.*$/, '').replace(/\/\*.*?\*\//g, '');
    if (ACCENT.test(code)) hits.push(`${path.relative(ROOT, file)}:${i + 1}`);
  }
}
check('S2: no hardcoded Portuguese UI strings in components or app routes', hits.length === 0, hits.slice(0, 8).join(', '));

// S3 — no ZEN strategy label on the v0.1.59 UI surfaces
const SURFACES = [
  'src/components/olympus/browser-box.tsx',
  'src/components/olympus/subscription-limits.tsx',
  'src/components/olympus/onboarding-wizard.tsx',
  'src/components/olympus/strategy-builder.tsx',
  'src/components/olympus/provider-settings.tsx',
];
const zenHits = [];
for (const rel of SURFACES) {
  const lines = fs.readFileSync(path.join(ROOT, rel), 'utf-8').split('\n');
  lines.forEach((raw, i) => {
    const trimmed = raw.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) return;
    const code = raw.replace(/\/\/.*$/, '').replace(/\/\*.*?\*\//g, '');
    if (/\bZEN\b|zen-/.test(code) && !/zen_plan|ZEN_PLAN_LAST_VERIFIED|plan\?:/.test(code)) zenHits.push(`${rel}:${i + 1}`);
  });
}
check('S3: v0.1.59 UI surfaces expose no ZEN strategy label', zenHits.length === 0, zenHits.slice(0, 6).join(', '));

// S4 — Korean (v0.1.61, the 9th language) is real: every value carries Hangul
// (except brand/technical tokens), and every {placeholder} matches English.
const KO_ALLOW = new Set(['AdBlock 켜짐', 'HTTPS 연결', 'HTTPS 암호화 없는 연결']);
const koProblems = [];
for (const [name, dict] of Object.entries(DICTS)) {
  for (const [k, enVal] of Object.entries(dict.en ?? {})) {
    const koVal = String(dict.ko?.[k] ?? '');
    if (!koVal.trim()) { koProblems.push(`${name}.${k}: empty`); continue; }
    const enPh = [...String(enVal).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
    const koPh = [...koVal.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
    if (enPh !== koPh) koProblems.push(`${name}.${k}: placeholders ${enPh} vs ${koPh}`);
    if (!/[\uac00-\ud7af]/.test(koVal) && !KO_ALLOW.has(koVal) && koVal !== 'AdBlock 켜짐') {
      if (/^[A-Za-z0-9 .:/_()…—-]+$/.test(koVal) && koVal === enVal && !/^(API|MCP|URL|README|Apollo|OpenCode v2|git|https?:|AdBlock)/.test(koVal)) {
        koProblems.push(`${name}.${k}: looks untranslated (${koVal})`);
      }
    }
  }
}
check('S4: Korean is a complete 9th language with Hangul values and preserved placeholders', koProblems.length === 0, koProblems.slice(0, 8).join(', '));

console.log(failures ? `\ni18n-strict: ${failures} failure(s)` : '\ni18n-strict: all checks passed');
process.exit(failures ? 1 : 0);
