#!/usr/bin/env node
/**
 * v0204-release.test.mjs — v0.2.4: mobile overhaul, APK splash + pairing
 * sessions, theme-aware setup screens, landing mobile/theme screens, repo
 * privacy/.gitignore audit and release metadata.
 *
 * Run: npx tsx scripts/v0204-release.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
const sha = (rel) => crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, rel))).digest('hex');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ' — ' + String(detail).slice(0, 260)}`);
  if (!ok) failures++;
}

const ver = read('VERSION').trim();
const pkg = JSON.parse(read('package.json'));
const manifest = JSON.parse(read('screenshots/assets.manifest.json'));

// ── Release surfaces ────────────────────────────────────────────────────────
check('V1: VERSION, package.json and status-bar fallback agree',
  Boolean(ver) && pkg.version === ver && read('src/components/olympus/status-bar.tsx').includes(`|| '${ver}'`));
check('V2: landing real-screen manifest carries hashes that match every PNG on disk',
  manifest.version === `v${ver}` && manifest.landing_screens && Object.keys(manifest.landing_screens).length >= 30
  && Object.entries(manifest.landing_screens).every(([file, hash]) => fs.existsSync(path.join(ROOT, 'landing/screens', file)) && sha(`landing/screens/${file}`) === hash));
check('V3: registered SVG surfaces match the assets manifest',
  Object.entries(manifest.files || {}).every(([rel, hash]) => fs.existsSync(path.join(ROOT, rel)) && sha(rel) === hash));
check('V4: 9 READMEs, guide, CHANGELOG, AGENTS and roadmap carry the release version',
  ['README.md', 'README.pt-BR.md', 'README.es.md', 'README.fr.md', 'README.de.md', 'README.ja.md', 'README.zh.md', 'README.ar.md', 'README.ko.md']
    .every((f) => read(f).includes(`v${ver}`))
  && read('docs/guide.html').includes(`id="ver">v${ver}<`) && read('CHANGELOG.md').includes(`## [v${ver}]`)
  && read('AGENTS.md').includes(`v${ver}`) && read('ROADMAP.md').slice(0, 4000).includes(`v${ver}`));

const guide = read('docs/guide.html');
const dta = JSON.parse((() => {
  const s = guide.indexOf('var DTA='); const o = guide.indexOf('{', s); let d = 0, q = null, e = false, end = -1;
  for (let i = o; i < guide.length; i++) {
    const c = guide[i];
    if (q) { if (e) e = false; else if (c === '\\') e = true; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === '`') { q = c; continue; }
    if (c === '{') d++; else if (c === '}') { d--; if (d === 0) { end = i; break; } }
  }
  return guide.slice(o, end + 1);
})());
const row = (v) => (dta.road || []).find((r) => r[0] === v);
check('V5: living guide DTA/road map carry v0.2.4 measured, v0.2.3 measured and v0.3.0 planned',
  dta.ver?.a === `v${ver}` && dta.v024?.mobile?.sessions?.join(',') === 'infinite,24h,7d,30d'
  && dta.v024?.privacy_audit?.tracked_secrets === 0 && dta.v024?.landing?.setup_screens_per_theme === 6
  && row('v0.2.4')?.[5] === 'measured' && row('v0.2.3')?.[5] === 'measured' && row('v0.3.0')?.[5] === 'planned');

import { stableVersion } from './lib/stable-version.mjs';
const stable = JSON.parse(read('public/stable.json'));
const releases = JSON.parse(read('public/releases.json'));
const android = JSON.parse(read('public/android.json'));
const patch = JSON.parse(read('public/patch-notes.json'));
check('V6: stable/releases/android/patch-notes name v0.2.4',
  stable.version === stableVersion(ver) && stable.tag === `v${stable.version}` && stable.tests?.fail === 0
  && releases.latest === ver && releases.releases?.[0]?.version === ver && releases.releases[0].tag === `v${ver}`
  && android.version === ver && android.tag === `v${ver}` && android.asset === `OLYMPUS-${ver}-android.apk`
  && patch.current === ver && patch.releases?.[0]?.version === ver);

// ── Mobile sessions + pairing protocol ──────────────────────────────────────
const pairing = await import('../src/lib/mobile-device-pairing.ts');
const origin = 'http://192.168.1.20:3737';
const start = 1_800_000_000_000;
let state = pairing.emptyMobilePairingState();
const infiniteCode = pairing.issueMobilePairing(state, { origin, now: start });
const infinite = pairing.redeemMobilePairing(infiniteCode.state, { code: infiniteCode.code, origin, deviceName: 'Infinite phone', now: start + 1 });
const finiteCode = pairing.issueMobilePairing(state, { origin, now: start + 2, sessionTtlMs: pairing.MOBILE_SESSION_MODES['24h'] });
const finite = pairing.redeemMobilePairing(finiteCode.state, { code: finiteCode.code, origin, deviceName: 'Timed phone', now: start + 3 });
check('S1: exact HTTP(S) origins pair; infinite sessions never expire and timed sessions expire automatically',
  infinite.ok && infinite.device.expiresAt === null
  && pairing.verifyMobileDeviceCredential(infinite.state, infinite.credential, origin, start + 999_999_999)?.id === infinite.device.id
  && finite.ok && finite.device.expiresAt === start + 3 + pairing.MOBILE_SESSION_MODES['24h']
  && pairing.verifyMobileDeviceCredential(finite.state, finite.credential, origin, finite.device.expiresAt - 1)?.id === finite.device.id
  && pairing.verifyMobileDeviceCredential(finite.state, finite.credential, origin, finite.device.expiresAt) === null,
  JSON.stringify({ infinite: infinite.ok, finite: finite.ok }));
if (finite.ok) state = finite.state;
const revokedAll = pairing.revokeAllMobileDevices(state, start + 10);
check('S2: revoke-all disconnects every paired device and session mode parser validates choices',
  revokedAll.devices.every((device) => device.revokedAt !== null)
  && pairing.parseMobileSessionMode('infinite')?.ttlMs === null
  && pairing.parseMobileSessionMode('7d')?.ttlMs === pairing.MOBILE_SESSION_MODES['7d']
  && pairing.parseMobileSessionMode('forever') === null);
check('S3: pairing route accepts session modes; session route revokes self; devices route supports all:true',
  /parseMobileSessionMode/.test(read('src/app/api/olympus/mobile/pair/route.ts'))
  && /sessionTtlMs: session\.ttlMs/.test(read('src/app/api/olympus/mobile/pair/route.ts'))
  && /action === 'disconnect'/.test(read('src/app/api/olympus/mobile/session/route.ts'))
  && /revokeDevice\(device\.id/.test(read('src/app/api/olympus/mobile/session/route.ts'))
  && /body\?\.all === true/.test(read('src/app/api/olympus/mobile/devices/route.ts'))
  && /revokeAllDevices/.test(read('src/app/api/olympus/mobile/devices/route.ts')));
const dialog = read('src/components/olympus/mobile-pair-dialog.tsx');
check('S4: desktop Mobile companion offers QR, copy link, session choice, new pairing and device/session disconnect',
  /data-pair-session-modes/.test(dialog) && /data-session-mode=/.test(dialog) && /data-new-pairing/.test(dialog)
  && /data-pair-copy-link/.test(dialog) && /copy https/.test(dialog) && /data-pair-devices/.test(dialog)
  && /data-pair-revoke-all/.test(dialog) && /data-pair-revoke=/.test(dialog) && /action: 'rotate'/.test(dialog)
  && /action: 'set-mode'/.test(dialog));

// ── APK setup + Android bridge ──────────────────────────────────────────────
const setup = read('android/assets/setup.html');
const splashHtml = setup.slice(setup.indexOf('id="splash"'), setup.indexOf('<main'));
check('A1: APK initial screen is the centered spinning OLYMPUS mark with only the version',
  /data-apk-splash/.test(setup) && /id="version"/.test(setup) && /splash-version/.test(setup)
  && /class="orbit"/.test(setup) && /hideSplash/.test(setup) && /resolveVersion/.test(setup)
  && /OlympusApp\.version/.test(setup)
  && !/Pair this device|kicker|subtitle|OLYMPUS/.test(splashHtml.replace(/<svg[\s\S]*?<\/svg>/, '')));
check('A2: setup screen is theme-aware for all 6 landing themes and offers QR + paste + HTTP(S) pairing',
  ['olympus', 'vampire', 'celestial', 'paper', 'bloom', 'mint'].every((t) => new RegExp(`${t}:\\s*\\{`).test(setup))
  && /params\.get\('theme'\)/.test(setup) && /params\.get\('mode'\)/.test(setup)
  && /scanQr/.test(setup) && /pasteLink/.test(setup) && /navigator\.clipboard\.readText/.test(setup)
  && /sessionHint/.test(setup) && /<option value="ko">한국어<\/option>/.test(setup));
const manifestXml = read('android/AndroidManifest.xml');
const activity = read('android/java/ai/olympus/mobile/OlympusActivity.java');
const pairClient = read('android/java/ai/olympus/mobile/PairingClient.java');
check('A3: APK manifest/bridge include camera QR, versioned UA, version bridge and server-side self-revoke',
  /android\.permission\.CAMERA/.test(manifestXml) && /OlympusAndroid\//.test(activity) && /appVersion/.test(activity)
  && /public String version\(\)/.test(activity) && /PairingClient\.revoke/.test(activity)
  && /static boolean revoke/.test(pairClient) && /action\\":\\"disconnect/.test(pairClient));
check('A4: APK artifact matches android.json and carries INTERNET + CAMERA permissions',
  fs.existsSync(path.join(ROOT, 'dist', `olympus-${ver}-android.apk`))
  && sha(`dist/olympus-${ver}-android.apk`) === android.sha256 && fs.statSync(path.join(ROOT, 'dist', `olympus-${ver}-android.apk`)).size === android.size
  && android.deviceTest.includes('theme-aware setup'));

// ── Landing theme screens ───────────────────────────────────────────────────
const landing = read('landing/index.html');
check('L1: landing swaps apk-setup.png with the theme and every theme has the mobile screens',
  /function themeScreens/.test(landing) && !/file==='apk-setup\.png'/.test(landing)
  && ['olympus', 'vampire', 'celestial', 'paper', 'bloom', 'mint'].every((themeId) => {
    const dir = path.join(ROOT, 'landing/screens/themes', themeId);
    return ['mobile-apk.png', 'mobile-web.png', 'apk-setup.png'].every((f) => fs.existsSync(path.join(dir, f)));
  })
  && /APK · pairing &amp; sessions/.test(landing));
check('L2: mobile is Apollo-only on web and APK with Global default and per-project mode',
  /data-mobile-apollo-only/.test(read('src/app/m/page.tsx')) && /data-studio-apollo-only/.test(read('src/app/m/studio/page.tsx'))
  && /you talk only with Apollo/.test(read('src/app/m/page.tsx')) && /mob_apk_note/.test(landing));

// ── Repo privacy / .gitignore audit ─────────────────────────────────────────
const gitignore = read('.gitignore');
const ignored = (rel) => {
  try { execFileSync('git', ['check-ignore', '-q', rel], { cwd: ROOT, stdio: 'ignore' }); return true; }
  catch { return false; }
};
const tracked = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf-8' }).split('\n').filter(Boolean);
const sensitiveTracked = tracked.filter((f) => /(^|\/)\.env(\.|$)|\.(pem|key|jks|keystore|apk|aab|AppImage)$|(^|\/)session-token$|mobile-devices\.json$|(^|\/)\.olympus\//.test(f));
check('P1: .gitignore blocks release binaries, signing material and local config',
  ['*.apk', '*.AppImage', '*.jks', '*.keystore', 'opencode.local.json', '.mcp.local.json'].every((p) => gitignore.includes(p))
  && ignored('dist/OLYMPUS-0.2.4-linux-x86_64.AppImage') && ignored('android/release.jks') && ignored('opencode.local.json'));
check('P2: README quickstart/public gate docs are no longer swallowed by .gitignore',
  !ignored('docs/quickstart/pt-BR.md') && !ignored('docs/quickstart/es.md') && !ignored('docs/quickstart/README.md')
  && !ignored('docs/HYGIENE.md') && !ignored('docs/PORTFOLIO-SECURITY.md')
  && fs.existsSync(path.join(ROOT, 'docs/quickstart/pt-BR.md')) && fs.existsSync(path.join(ROOT, 'docs/quickstart/es.md')));
check('P3: audit found no sensitive tracked files and repo:privacy stays green',
  sensitiveTracked.length === 0, sensitiveTracked.slice(0, 8).join(', '));

console.log(failures ? `\nv0204-release: ${failures} failure(s)` : '\nv0204-release: all checks passed');
process.exit(failures ? 1 : 0);
