#!/usr/bin/env node
/**
 * v0168-features.test.mjs — v0.1.68: OpenCode preflight, Settings cleanup
 * (Mission last, persistent passphrase, presets, unified Brain), unique icons,
 * no diagnostic bundle, Create Screen fluidity.
 *
 * Run: npx tsx scripts/v0168-features.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ensureMissionPassphrase, generatePassphrase, readMissionPassphrase,
  validatePassphrase, writeMissionPassphrase,
} from '../src/lib/mission-passphrase.ts';
import {
  USER_PRESETS_SCHEMA, activePresetModels, defaultUserPresets, normalizeUserPresets,
  readUserPresets, validatePreset, writeUserPresets,
} from '../src/lib/user-presets.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ' — ' + String(detail).slice(0, 240)}`);
  if (!ok) failures++;
}

// OpenCode latest preflight
const pkg = JSON.parse(read('package.json'));
const preflight = read('scripts/opencode-preflight.mjs');
check('O1: preflight script checks npm latest, pins and the isolated gate report',
  pkg.scripts['opencode:preflight'] === 'node scripts/opencode-preflight.mjs'
  && /npm.*view.*@opencode\/cli/.test(preflight) && /opencode-updates/.test(preflight) && /gateApproved/.test(preflight) && /--check/.test(preflight));
check('O2: pins are 2.6.7 for CLI and plugin',
  pkg.dependencies['@opencode/cli'] === '2.6.7' && pkg.dependencies['@opencode/plugin'] === '2.6.7');

// Mission passphrase
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-pass-'));
const gen = ensureMissionPassphrase(home);
check('S1: first use generates and stores a strong passphrase (0600), then reuses it',
  gen.generated === true && gen.passphrase.length >= 16 && readMissionPassphrase(home) === gen.passphrase
  && (fs.statSync(path.join(home, 'mission-passphrase')).mode & 0o777) === 0o600
  && ensureMissionPassphrase(home).generated === false && ensureMissionPassphrase(home).passphrase === gen.passphrase);
check('S2: passphrase validation rejects short/multiline; set overrides',
  validatePassphrase('short').length > 0 && validatePassphrase('a\nb'.padEnd(10, 'x')).length > 0
  && writeMissionPassphrase('my-long-passphrase', home).ok && readMissionPassphrase(home) === 'my-long-passphrase'
  && generatePassphrase() !== generatePassphrase());
fs.rmSync(home, { recursive: true, force: true });
const passRoute = read('src/app/api/olympus/mission/passphrase/route.ts');
check('S3: passphrase API is auth-gated, auto-ensures and supports set/regenerate',
  /requireReadAuth/.test(passRoute) && /requireAuth/.test(passRoute) && /ensureMissionPassphrase/.test(passRoute) && /'regenerate'/.test(passRoute) && /'set'/.test(passRoute));

// User presets
const ph = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-presets-'));
const def = defaultUserPresets();
check('P1: automatic routing is the default and presets start empty',
  def.schema === USER_PRESETS_SCHEMA && def.activePresetId === 'auto' && def.presets.length === 0
  && activePresetModels(def) === null && def.modeNotes.eco.length > 10 && def.modeNotes.balanced.length > 10 && def.modeNotes.burn.length > 10);
const preset = { id: 'my-flow', name: 'My flow', basedOn: 'balanced', models: { apollo: 'opencode-go/deepseek-v4.1-flash', athena: 'opencode-go/glm-5.3-flash' } };
check('P2: preset validation accepts god->model maps and refuses unknown gods/bad ids',
  validatePreset(preset).length === 0 && validatePreset({ ...preset, id: 'Bad ID' }).length > 0
  && validatePreset({ ...preset, models: { zeus: 'a/b' } }).length > 0 && validatePreset({ ...preset, models: { apollo: 'not-a-model' } }).length > 0);
const saved = writeUserPresets({ ...def, activePresetId: 'my-flow', presets: [preset] }, ph);
check('P3: presets round-trip, normalize garbage and resolve active models',
  saved.ok && readUserPresets(ph).presets[0].id === 'my-flow' && activePresetModels(readUserPresets(ph))?.athena === preset.models.athena
  && normalizeUserPresets({ activePresetId: 'missing', presets: [{ id: 'x' }] }).activePresetId === 'auto');
fs.rmSync(ph, { recursive: true, force: true });
const presetsRoute = read('src/app/api/olympus/presets/route.ts');
check('P4: presets API is auth-gated with set-active/save/delete/mode-note',
  /requireReadAuth/.test(presetsRoute) && /requireAuth/.test(presetsRoute) && /set-active/.test(presetsRoute) && /'save'/.test(presetsRoute) && /'delete'/.test(presetsRoute) && /mode-note/.test(presetsRoute));

// Settings structure
const settings = read('src/components/olympus/settings-dialog.tsx');
check('U1: Settings drops Version, Autonomy and Fast hops from its surface',
  !/import VersionChannelCard/.test(settings) && !/import AutonomyCard/.test(settings) && !/import HopVariantControl/.test(settings)
  && !/<VersionChannelCard/.test(settings) && !/<AutonomyCard/.test(settings) && !/<HopVariantControl/.test(settings));
check('U2: Mission & privacy moved to the end (after presets/brain/appearance)',
  settings.indexOf('data-mission-settings') > settings.indexOf('data-presets-section')
  && settings.indexOf('data-mission-settings') > settings.indexOf('data-brain-section')
  && settings.indexOf('data-mission-settings') > settings.indexOf("t('settings.appearance'"));
check('U3: Settings has a unified Brain section with measured brain, health and Compact Brain',
  /data-brain-section/.test(settings) && /<CompactBrainButton/.test(settings) && /<BrainV2Card/.test(settings) && /<BrainHealthCard/.test(settings));
check('U4: Settings has clickable routing modes (automatic default + user presets + concise summary)',
  /data-presets-section/.test(settings) && /Routing presets/.test(settings) && /data-preset-mode=/.test(settings) && /new user preset/.test(settings) && /data-presets-summary/.test(settings));
check('U5: persistent passphrase is prefilled, copy/save/regenerate actions exist',
  /data-mission-passphrase/.test(settings) && /\/api\/olympus\/mission\/passphrase/.test(settings) && /Generate a new passphrase/.test(settings) && /Copy passphrase/.test(settings));

// Status bar: no diagnostic, no compact brain in dots, unique icons
const bar = read('src/components/olympus/status-bar.tsx');
check('B1: Status bar removes Diagnostic bundle and Compact Brain from the dots menu',
  !/Diagnostic bundle/.test(bar) && !/api\/olympus\/diagnostic/.test(bar) && !/CompactBrainButton/.test(bar));
check('B2: Status bar uses unique icons (creativity Sparkles, guide BookOpen, updater RefreshCw)',
  /<Sparkles size=\{14\} \/> \{t\('status\.artStudio'/.test(bar) && /<BookOpen size=\{14\} \/> \{t\('wiz\.guide'/.test(bar)
  && /<RefreshCw size=\{14\} \/> \{t\('surface\.patchNotes'/.test(bar) && !/StudioIcon/.test(bar));

// Create Screen fluidity
const ab = read('src/components/olympus/activity-bar.tsx');
check('C1: Create Screen closes on outside click and Escape',
  /createRef/.test(ab) && /!createRef\.current\.contains/.test(ab) && /e\.key === 'Escape'/.test(ab) && /mousedown/.test(ab));
check('C2: custom screens delete with keyboard and hover/focus affordance',
  /e\.key === 'Delete' \|\| e\.key === 'Backspace'/.test(ab) && /group-hover:opacity-100/.test(ab) && /focus:opacity-100/.test(ab));

console.log(failures ? `\nv0168-features: ${failures} failure(s)` : '\nv0168-features: all checks passed');
process.exit(failures ? 1 : 0);
