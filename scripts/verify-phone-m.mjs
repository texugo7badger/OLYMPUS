#!/usr/bin/env node
/**
 * verify-phone-m.mjs — v0.2.4 (#375): CDP smoke for the phone /m route.
 *
 * Sets a 390x844 viewport, injects the desktop session token (via the
 * one-time #t= fragment handled by /m), opens /m and asserts:
 *   - the Apollo ring is visible;
 *   - the god row (APK full deck) or the Apollo-only web marker is present;
 *   - the campaign state line renders;
 *   - no uncaught exception was logged.
 *
 * No new dependency: uses ws + the local Chromium/Electron CDP endpoint.
 * Usage: node scripts/verify-phone-m.mjs
 * Env: OLYMPUS_URL (default http://127.0.0.1:3737), OLYMPUS_TOKEN,
 *      CDP_PORT (default 9273), CHROME_BIN. If a CDP endpoint is already
 *      listening on CDP_PORT it is reused (e.g. Electron --remote-debugging-port).
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import WebSocket from 'ws';

const PORT = Number(process.env.CDP_PORT || 9273);
const APP_URL = (process.env.OLYMPUS_URL || 'http://127.0.0.1:3737').replace(/\/$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function chromeCandidate() {
  if (process.env.CHROME_BIN) return process.env.CHROME_BIN;
  const cache = path.join(os.homedir(), '.cache', 'ms-playwright');
  try {
    for (const dir of fs.readdirSync(cache).filter((d) => d.startsWith('chromium-')).sort().reverse()) {
      for (const rel of ['chrome-linux64/chrome', 'chrome-linux/chrome', 'chrome-linux/headless_shell']) {
        const p = path.join(cache, dir, rel);
        if (fs.existsSync(p)) return p;
      }
    }
  } catch { /* no cache */ }
  for (const p of ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome']) if (fs.existsSync(p)) return p;
  return null;
}
function readToken() {
  if (process.env.OLYMPUS_TOKEN) return process.env.OLYMPUS_TOKEN.trim();
  const home = process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
  try { return fs.readFileSync(path.join(home, 'session-token'), 'utf-8').trim(); } catch { return ''; }
}

let failures = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ' — ' + detail}`);
  if (!ok) failures++;
};

async function cdpAvailable() {
  try {
    const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
    return r.ok ? (await r.json()).find((x) => x.type === 'page') ?? null : null;
  } catch { return null; }
}

let chrome = null;
let profile = null;
let page = await cdpAvailable();
if (!page) {
  const bin = chromeCandidate();
  if (!bin) {
    console.error('verify-phone-m: no CDP endpoint on port ' + PORT + ' and no Chromium found (set CHROME_BIN or start Electron with --remote-debugging-port)');
    process.exit(2);
  }
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-phone-smoke-'));
  chrome = spawn(bin, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    `--user-data-dir=${profile}`, '--window-size=390,844', `--remote-debugging-port=${PORT}`, 'about:blank',
  ], { stdio: 'ignore', detached: true });
  for (let i = 0; i < 40 && !page; i++) { await sleep(250); page = await cdpAvailable(); }
}
if (!page) {
  console.error('verify-phone-m: CDP page never appeared');
  process.exit(2);
}

const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();
const exceptions = [];
ws.on('message', (raw) => {
  const m = JSON.parse(String(raw));
  if (m.id && pending.has(m.id)) {
    const { resolve, reject } = pending.get(m.id);
    pending.delete(m.id);
    if (m.error) reject(new Error(m.error.message)); else resolve(m.result);
  }
  if (m.method === 'Runtime.exceptionThrown') {
    exceptions.push(String(m.params?.exceptionDetails?.exception?.description || m.params?.exceptionDetails?.text || 'exception'));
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
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
const token = readToken();
const target = token ? `${APP_URL}/m#t=${encodeURIComponent(token)}` : `${APP_URL}/m`;
await send('Page.navigate', { url: target });

const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }))?.result?.value;
let ready = false;
for (let i = 0; i < 60; i++) {
  if (await ev(`(()=>{try{return Boolean(document.querySelector('[data-mobile-ring]'))}catch{return false}})()`)) { ready = true; break; }
  await sleep(500);
}
await sleep(1200);

const ring = await ev(`(()=>{const el=document.querySelector('[data-mobile-ring]'); if(!el) return null; const r=el.getBoundingClientRect(); const cs=getComputedStyle(el); return {w:r.width,h:r.height,vis:cs.visibility,disp:cs.display,op:cs.opacity};})()`);
check('phone smoke: /m renders the Apollo ring (visible, non-zero box)', ready && ring && ring.w > 40 && ring.h > 40 && ring.vis !== 'hidden' && ring.disp !== 'none' && Number(ring.op) > 0, JSON.stringify(ring));
const godRow = await ev(`(()=>{const el=document.querySelector('[data-mobile-god-row]'); const web=document.querySelector('[data-mobile-apollo-only]'); const pick=el||web; if(!pick) return null; const r=pick.getBoundingClientRect(); return {kind: el?'apk-god-row':'web-apollo-only', w:r.width, h:r.height, text:(pick.textContent||'').trim().slice(0,80)};})()`);
check('phone smoke: god row (APK deck) or Apollo-only web marker is present', !!godRow && godRow.w > 0 && godRow.h > 0, JSON.stringify(godRow));
const campaign = await ev(`(()=>{const el=document.querySelector('[data-mobile-campaign-state]'); if(!el) return null; const r=el.getBoundingClientRect(); return {w:r.width,h:r.height,text:(el.textContent||'').trim()};})()`);
check('phone smoke: campaign state renders with text', !!campaign && campaign.w > 0 && campaign.text.length > 0, JSON.stringify(campaign));
check('phone smoke: no uncaught exception logged', exceptions.length === 0, exceptions.slice(0, 2).join(' | '));

try { ws.close(); } catch { /* gone */ }
if (chrome) { try { process.kill(-chrome.pid, 'SIGKILL'); } catch { /* gone */ } }
if (profile) { try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* gone */ } }
console.log(failures ? `\nverify-phone-m: ${failures} failure(s)` : '\nverify-phone-m: all checks passed');
process.exit(failures ? 1 : 0);
