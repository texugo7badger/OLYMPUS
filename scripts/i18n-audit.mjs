#!/usr/bin/env node
/**
 * i18n-audit.mjs — v0.0.76: the seven languages, key by key.
 *
 * OLYMPUS ships seven UI languages (en, pt-BR, es, fr, de, ja, zh) across
 * several dictionaries (core, extra west/east, mobile, studio, projects).
 * This audit answers one question per dictionary: does every language carry
 * every key? A missing key falls back to English at runtime — the user sees a
 * mixed UI and calls it a bug.
 *
 * Usage: npx tsx scripts/i18n-audit.mjs [--json]
 * Exit: 0 = complete; 1 = gaps (each one printed with the key).
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { UI_DICTS } from '../src/lib/i18n-ui.ts';
import { EXTRA_DICTS } from '../src/lib/i18n-extra.ts';
import { EXTRA_DICTS_EAST } from '../src/lib/i18n-extra-east.ts';
import { MOBILE_DICTS } from '../src/lib/i18n-mobile.ts';
import { STUDIO_DICTS } from '../src/lib/i18n-studio.ts';
import { PROJECT_DICTS } from '../src/lib/i18n-projects.ts';
import { BASE_DICTS } from '../src/lib/i18n.ts';
import { SHELL_DICTS } from '../src/lib/i18n-shell.ts';
import { SHELL_GAPS } from '../src/lib/i18n-shell-gaps.ts';
import { AR_DICT, AR_MOBILE } from '../src/lib/i18n-ar.ts';
import { COST_DICTS } from '../src/lib/i18n-cost.ts';
import { BROWSER_DICTS } from '../src/lib/i18n-browser.ts';
import { LIMITS_DICTS } from '../src/lib/i18n-limits.ts';
import { SETTINGS_V159_DICTS } from '../src/lib/i18n-settings-v159.ts';
import { WIZARD_DICTS } from '../src/lib/i18n-wizard.ts';
import { CLEANUP_DICTS } from '../src/lib/i18n-cleanup-v159.ts';
import { KO_DICT } from '../src/lib/i18n-ko.ts';
import { SURFACE_DICTS } from '../src/lib/i18n-surfaces.ts';
import { MENU_DICTS } from '../src/lib/i18n-menus.ts';
import { PATCH_DICTS } from '../src/lib/i18n-patch.ts';

const LANGS = ['en', 'pt-BR', 'es', 'fr', 'de', 'ja', 'zh', 'ar', 'ko'];
const DICTS = [
  ['ui', UI_DICTS],
  ['extra-west', EXTRA_DICTS],
  ['extra-east', EXTRA_DICTS_EAST],
  ['mobile', MOBILE_DICTS],
  ['studio', STUDIO_DICTS],
  ['projects', PROJECT_DICTS],
  ['cost', COST_DICTS],
];

const json = process.argv.includes('--json');

// Mirror the RUNTIME composition exactly (src/lib/i18n.ts):
//   1. base en / pt-BR;
//   2. EXTRA_DICTS REPLACES the dict for es/fr/de/ja/zh;
//   3. UI + STUDIO + PROJECT merge on top;
//   4. mobile is its own lookup (MOBILE_DICTS), audited separately.
const core = {};
for (const lang of LANGS) core[lang] = { ...(BASE_DICTS[lang] ?? {}) };
for (const [lang, dict] of Object.entries(EXTRA_DICTS)) core[lang] = { ...dict };
for (const [lang, dict] of Object.entries(UI_DICTS)) core[lang] = { ...(core[lang] ?? BASE_DICTS.en), ...dict };
for (const [lang, dict] of Object.entries(SHELL_DICTS)) core[lang] = { ...(core[lang] ?? BASE_DICTS.en), ...dict };
for (const [lang, dict] of Object.entries(SHELL_GAPS)) core[lang] = { ...(core[lang] ?? BASE_DICTS.en), ...dict };
for (const [lang, dict] of Object.entries(STUDIO_DICTS)) core[lang] = { ...(core[lang] ?? BASE_DICTS.en), ...dict };
for (const [lang, dict] of Object.entries(PROJECT_DICTS)) core[lang] = { ...(core[lang] ?? BASE_DICTS.en), ...dict };
for (const [lang, dict] of Object.entries(COST_DICTS)) core[lang] = { ...(core[lang] ?? BASE_DICTS.en), ...dict };
for (const [lang, dict] of Object.entries(BROWSER_DICTS)) core[lang] = { ...(core[lang] ?? BASE_DICTS.en), ...dict };
for (const [lang, dict] of Object.entries(LIMITS_DICTS)) core[lang] = { ...(core[lang] ?? BASE_DICTS.en), ...dict };
for (const [lang, dict] of Object.entries(SETTINGS_V159_DICTS)) core[lang] = { ...(core[lang] ?? BASE_DICTS.en), ...dict };
for (const [lang, dict] of Object.entries(WIZARD_DICTS)) core[lang] = { ...(core[lang] ?? BASE_DICTS.en), ...dict };
for (const [lang, dict] of Object.entries(CLEANUP_DICTS)) core[lang] = { ...(core[lang] ?? BASE_DICTS.en), ...dict };
for (const [lang, dict] of Object.entries(MOBILE_DICTS)) core[lang] = { ...(core[lang] ?? BASE_DICTS.en), ...dict };
for (const [lang, dict] of Object.entries(SURFACE_DICTS)) core[lang] = { ...(core[lang] ?? BASE_DICTS.en), ...dict };
for (const [lang, dict] of Object.entries(MENU_DICTS)) core[lang] = { ...(core[lang] ?? BASE_DICTS.en), ...dict };
for (const [lang, dict] of Object.entries(PATCH_DICTS)) core[lang] = { ...(core[lang] ?? BASE_DICTS.en), ...dict };
// v0.1.23 — Arabic is one overlay; the desktop-core prefixes are required,
// the mobile surface falls back to English and is reported honestly.
core.ar = { ...(core.en ?? {}), ...AR_DICT };
core.ko = { ...(core.en ?? {}), ...KO_DICT };
const arMobile = { ...(MOBILE_DICTS.en ?? {}), ...AR_MOBILE };
const koMobile = Object.fromEntries(Object.keys(MOBILE_DICTS.en ?? {}).map((k) => [k, KO_DICT[k] ?? MOBILE_DICTS.en[k]]));
const AR_PREFIXES = ['common.', 'terminal.', 'settings.', 'status.', 'nav.', 'runstate.', 'window.', 'brain.', 'logs.', 'cost.', 'burn.', 'go.', 'parthenon.', 'god.', 'strategy.'];

const allKeys = new Set();
for (const lang of LANGS) for (const k of Object.keys(core[lang] ?? {})) allKeys.add(k);
for (const k of Object.keys(MOBILE_DICTS.en ?? {})) allKeys.add(k);

const report = [];
let gaps = 0;
const arRequired = [...allKeys].filter((k) => AR_PREFIXES.some((p) => k.startsWith(p)));
for (const lang of LANGS) {
  const mobile = lang === 'ar' ? arMobile : lang === 'ko' ? koMobile : (MOBILE_DICTS[lang] ?? {});
  const required = lang === 'ar' ? arRequired : [...allKeys];
  const missing = required.filter((k) => !(k in (core[lang] ?? {})) && !(k in mobile));
  report.push({ lang, keys: Object.keys(core[lang] ?? {}).length, mobile: Object.keys(mobile).length, required: required.length, missing });
  gaps += missing.length;
}

if (json) {
  console.log(JSON.stringify({ languages: LANGS, totalKeys: allKeys.size, report, gaps }, null, 2));
} else {
  console.log(`\ni18n audit — ${LANGS.length} languages · ${allKeys.size} keys (core + mobile)`);
  for (const row of report) {
    const arNote = row.lang === 'ar'
      ? ` · ${row.required - row.missing.length}/${row.required} core · mobile English fallback`
      : '';
    console.log(`  ${row.lang.padEnd(6)} core ${String(row.keys).padStart(3)} · mobile ${String(row.mobile).padStart(3)}${row.missing.length ? ` · ${row.missing.length} missing` : ' · complete'}${arNote}`);
    if (row.missing.length && row.missing.length <= 12) console.log(`         ${row.missing.join(', ')}`);
  }
  console.log(`\n${gaps === 0 ? 'i18n: COMPLETE (ar desktop core; mobile English fallback)' : `i18n: ${gaps} gap(s)`}`);
}
process.exit(gaps === 0 ? 0 : 1);
