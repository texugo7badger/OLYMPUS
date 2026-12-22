#!/usr/bin/env node
/**
 * capture-olympus-screen.mjs — v0.1.45: the ONE repository screenshot.
 *
 * The README carries the Shell 2.0 hero: the fullscreen Apollo stage, the
 * quiet dock and the brain box one click away. The capture is reproducible
 * (`npm run shots`) and writes screenshots/assets.manifest.json so a stale
 * screen can never ship: the version + sha256 are part of the release gate.
 *
 * Usage: npm run shots   (the app must be running on :3737)
 * Env: OLYMPUS_URL, CDP_PORT, CHROME_BIN
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import WebSocket from 'ws';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.CDP_PORT || 9273);
const OUT = path.join(ROOT, 'screenshots', 'olympus.png');
const MANIFEST = path.join(ROOT, 'screenshots', 'assets.manifest.json');
const VERSION = fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf-8').trim();
const CHROME = process.env.CHROME_BIN || [
  path.join(os.homedir(), '.cache/ms-playwright/chromium-1259/chrome-linux64/chrome'),
  path.join(os.homedir(), '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'),
].find((file) => fs.existsSync(file)) || path.join(os.homedir(), '.cache/ms-playwright/chromium-1259/chrome-linux64/chrome');
const APP_URL = process.env.OLYMPUS_URL || 'http://127.0.0.1:3737/?s=apollo';
const OLYMPUS_HOME = process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

const PROFILE = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-shot-profile-'));
const chrome = spawn(CHROME, [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
  `--user-data-dir=${PROFILE}`, '--window-size=1920,1080',
  `--remote-debugging-port=${PORT}`, 'about:blank',
], { stdio: 'ignore', detached: true });

let wsUrl = null;
for (let i = 0; i < 40; i++) {
  try {
    const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
    const page = (await r.json()).find((x) => x.type === 'page');
    if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
  } catch { /* not up yet */ }
  await sleep(250);
}
if (!wsUrl) { try { process.kill(-chrome.pid, 'SIGKILL'); } catch {}
try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch {} throw new Error('CDP page never appeared'); }

const ws = new WebSocket(wsUrl);
let id = 0;
const pending = new Map();
ws.on('message', (raw) => {
  const m = JSON.parse(String(raw));
  if (m.id && pending.has(m.id)) {
    const { resolve, reject } = pending.get(m.id);
    pending.delete(m.id);
    if (m.error) reject(new Error(m.error.message));
    else resolve(m.result);
  }
});
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const n = ++id;
  pending.set(n, { resolve, reject });
  ws.send(JSON.stringify({ id: n, method, params }));
});
await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Network.enable');
try {
  const token = fs.readFileSync(path.join(OLYMPUS_HOME, 'session-token'), 'utf-8').trim();
  await send('Network.setCookie', {
    name: 'olympus_token', value: token, domain: '127.0.0.1', path: '/', httpOnly: true, sameSite: 'Strict',
  });
} catch { /* a local build without a token still renders the public shell */ }

const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }))?.result?.value;
const waitFor = async (expr, ms = 30000) => {
  for (let i = 0; i < Math.ceil(ms / 500); i++) {
    if (await ev(`(()=>{try{return Boolean(${expr})}catch{return false}})()`)) return true;
    await sleep(500);
  }
  return false;
};

await send('Page.navigate', { url: APP_URL });
if (!(await waitFor(`document.querySelector('[data-dock]')`))) {
  throw new Error('the Shell 2.0 dock never appeared — is the dev server the v0.1.45 build?');
}
if (!(await waitFor(`!document.querySelector('[aria-label="OLYMPUS is loading"]')`))) {
  throw new Error('the boot loader never left');
}
// The repository screenshot is English so contributors read the same labels.
await ev(`(async()=>{try{
  localStorage.setItem('olympus:language','en');
  localStorage.setItem('olympus:language-updated-at',new Date().toISOString());
  await fetch('/api/olympus/language',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({language:'en'})});
}catch{}return true;})()`);
await send('Page.reload');
await waitFor(`document.querySelector('[data-dock]')`);
await waitFor(`!document.querySelector('[aria-label="OLYMPUS is loading"]')`);
await waitFor(`document.querySelector('[data-surface="apollo"][aria-current="page"]')`);
await sleep(3500);
// The restore banner, the once-per-version "What's new" wizard and patch
// notes are honest but not part of the product shot. Close them in any
// language and retry briefly in case the async patch fetch mounts late.
for (let attempt = 0; attempt < 4; attempt += 1) {
  const dismissed = await ev(`(()=>{
    let acted = false;
    const click = (el) => { if (el) { try { el.click(); acted = true; } catch {} } };
    for (const b of document.querySelectorAll('button[aria-label]')) {
      const label = b.getAttribute('aria-label') || '';
      if (/dismiss restore|dispensar aviso|descartar aviso/i.test(label)) { click(b); break; }
    }
    const wizard = document.querySelector('[data-onboarding-wizard]');
    if (wizard) click(wizard.querySelector('button[aria-label]') || wizard.querySelector('[data-slot="dialog-close"]'));
    const patch = document.querySelector('[aria-label="Close patch notes"], [aria-label="OLYMPUS patch notes and updates"]');
    if (patch) click(patch.querySelector('[data-slot="dialog-close"]') || patch.querySelector('button[aria-label]'));
    return acted;
  })()`);
  if (!dismissed) break;
  await sleep(500);
}
// The boot/system lines are not the subject; the empty state is. Clear the
// visible transcript, then hide the remaining system rows for the shot.
await ev(`(()=>{const b=document.querySelector('[aria-label="Clear chat view (conversation preserved)"]'); if(b){b.click(); return true;} return false;})()`);
await sleep(700);
await ev(`(()=>{const empty=document.querySelector('[data-apollo-empty]'); if(!empty)return false; let n=empty.nextElementSibling; while(n){ n.style.display='none'; n=n.nextElementSibling; } return true;})()`);
await sleep(400);

const shot = await send('Page.captureScreenshot', { format: 'png' });
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, Buffer.from(shot.data, 'base64'));

const boot = await ev(`fetch('/api/olympus/boot-check',{cache:'no-store'}).then(r=>r.ok?r.json():null).catch(()=>null)`);
const assets = {
  version: `v${VERSION}`,
  build_id: boot?.buildId || boot?.build_id || boot?.version || null,
  captured_at: new Date().toISOString(),
  surface: 'apollo',
  width: 1600,
  height: 1000,
  screen_sha256: sha256(OUT),
  landing_screens: Object.fromEntries(fs.readdirSync(path.join(ROOT, 'landing/screens'), { recursive: true })
    .filter(file => file.endsWith('.png')).sort()
    .map(file => [file, sha256(path.join(ROOT, 'landing/screens', file))])),
  files: Object.fromEntries([
    'public/header.svg',
    'public/diagrams/screens-en.svg',
    'public/diagrams/guide-en.svg',
    'public/diagrams/core-flow-en.svg',
    'public/diagrams/languages.svg',
  ].filter((rel) => fs.existsSync(path.join(ROOT, rel))).map((rel) => [rel, sha256(path.join(ROOT, rel))])),
};
fs.writeFileSync(MANIFEST, `${JSON.stringify(assets, null, 2)}\n`);
console.log(`shot ${path.relative(ROOT, OUT)} · v${VERSION} · ${assets.screen_sha256.slice(0, 12)}`);

try { process.kill(-chrome.pid, 'SIGKILL'); } catch {}
try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch {}
