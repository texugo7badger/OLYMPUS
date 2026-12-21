#!/usr/bin/env node
/**
 * v0174-features.test.mjs — v0.1.74: mobile companion — HTTPS optional direct
 * APK pairing, one-use QR code in fragment, Keystore revocable credential,
 * persistent PWA credential, Apollo-only web companion, full (god-switching)
 * APK experience, direct auth origin rules.
 *
 * Run: npx tsx scripts/v0174-features.test.mjs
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

const auth = read('src/lib/auth.ts');
check('A1: direct HTTP origin accepted outside tunnel mode, tunnel still requires HTTPS',
  /direct\.protocol === 'http:' && mode !== 'tunnel'/.test(auth) && /parsedOrigin\.protocol === 'http:' && mode !== 'tunnel'/.test(auth)
  && /mode === 'tunnel' && forwardedProto === 'https'/.test(auth));
const ms = read('src/lib/mobile-session.ts');
check('P1: web/PWA device credential persists in localStorage (no reconnect each open)',
  /persistentStorage\?\.getItem\(MOBILE_CREDENTIAL_KEY\)/.test(ms) && /persistentStorage\?\.removeItem\(MOBILE_CREDENTIAL_KEY\)/.test(ms));
const m = read('src/app/m/page.tsx');
check('W1: web companion pairs over http(s) and persists the credential',
  /window\.location\.protocol !== 'https:' && window\.location\.protocol !== 'http:'/.test(m)
  && /writeMobileCredential\(window\.localStorage, credential\)/.test(m) && !/Secure HTTPS is required to pair/.test(m));
check('W2: web and APK companions talk only with Apollo (no god switching on mobile)',
  /data-mobile-apollo-only/.test(m) && /you talk only with Apollo/.test(m) && /m\.apolloOnly/.test(m)
  && !/data-mobile-god-row/.test(m) && !/setGod\(/.test(m) && !/pushStudio\(/.test(m));
const widget = read('src/app/m/widget/page.tsx');
check('W3: widget pairs over http(s) and persists the credential',
  /window\.location\.protocol !== 'https:' && window\.location\.protocol !== 'http:'/.test(widget)
  && /writeMobileCredential\(window\.localStorage, credential\)/.test(widget));
const dialog = read('src/components/olympus/mobile-pair-dialog.tsx');
check('Q1: pairing dialog explains one QR for APK + web, one-use fragment code, revocable credential, HTTPS optional',
  /data-pair-qr-note/.test(dialog) && /One QR for the APK and the web app/.test(dialog) && /never a query/.test(dialog)
  && /revocable/.test(dialog) && /HTTPS is optional/.test(dialog));

const manifest = read('android/AndroidManifest.xml');
const pair = read('android/java/ai/olympus/mobile/PairingClient.java');
const vault = read('android/java/ai/olympus/mobile/CredentialVault.java');
const act = read('android/java/ai/olympus/mobile/OlympusActivity.java');
check('D1: APK allows optional cleartext for direct LAN/VPS connection',
  /android:usesCleartextTraffic="true"/.test(manifest) && /HTTPS is optional/.test(manifest));
check('D2: native pairing accepts http(s), keeps code in fragment + POST body and validates it',
  /"https"\.equals\(scheme\) && !"http"\.equals\(scheme\)/.test(pair) && /parsed\.getRef\(\)/.test(pair)
  && /payload\.put\("code", code\)/.test(pair) && /oly_device_/.test(pair) && !/getQuery/.test(pair));
check('D3: credential vault keeps AES-GCM Keystore encryption and binds http(s) origins',
  /AndroidKeyStore/.test(vault) && /AES\/GCM\/NoPadding/.test(vault) && /\^https\?:\/\/\[A-Za-z0-9\.-\]\+/.test(vault));
check('D4: WebView intercepts http(s) paired origin, injects credential into session+localStorage',
  /"https"\.equals\(scheme\) && !"http"\.equals\(scheme\)/.test(act) && /localStorage\.setItem/.test(act)
  && /sessionStorage\.setItem/.test(act) && /OlympusAndroid\/0\.1\.74/.test(act));
check('D5: APK never puts the credential in a query string',
  !/[?&]t=/.test(act) && !/pair=.*\?/.test(pair) && /isPairedOriginUrl/.test(act));

console.log(failures ? `\nv0174-features: ${failures} failure(s)` : '\nv0174-features: all checks passed');
process.exit(failures ? 1 : 0);
