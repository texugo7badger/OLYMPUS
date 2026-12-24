#!/usr/bin/env node
/**
 * capture-landing-themes.mjs — v0.2.4: real OLYMPUS screenshots per theme.
 *
 * Captures the clean-install screens used by the landing for every landing
 * theme (olympus, vampire, celestial, paper, bloom→blossom, mint) against an
 * isolated OLYMPUS server (OLYMPUS_HOME + empty OLYMPUS_VAULT). Output:
 *   landing/screens/themes/<landing-theme>/<screen>.png
 *
 * Usage:
 *   OLYMPUS_HOME=/tmp/olympus-capture-home OLYMPUS_VAULT=/tmp/olympus-capture-vault \
 *     PORT=3840 node .next/standalone/server.js
 *   node scripts/capture-landing-themes.mjs [themeIds...]
 *
 * Env: OLYMPUS_CAPTURE_URL (default http://127.0.0.1:3840), CDP_PORT (9274),
 *      CHROME_BIN, OLYMPUS_HOME (for the mobile token).
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import WebSocket from 'ws';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf-8').trim();
const OUT_ROOT = path.join(ROOT, 'landing', 'screens', 'themes');
const APP = (process.env.OLYMPUS_CAPTURE_URL || 'http://127.0.0.1:3840').replace(/\/$/, '');
const PORT = Number(process.env.CDP_PORT || 9274);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const THEMES = [
  { id: 'olympus', preset: 'olympus', mode: 'dark' },
  { id: 'vampire', preset: 'vampire', mode: 'dark' },
  { id: 'celestial', preset: 'celestial', mode: 'dark' },
  { id: 'paper', preset: 'paper', mode: 'light' },
  { id: 'bloom', preset: 'blossom', mode: 'light' },
  { id: 'mint', preset: 'mint', mode: 'light' },
];
const wanted = process.argv.slice(2).filter(Boolean);
const selectedThemes = wanted.length ? THEMES.filter((t) => wanted.includes(t.id)) : THEMES;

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
  try {
    const home = process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
    return fs.readFileSync(path.join(home, 'session-token'), 'utf-8').trim();
  } catch { return ''; }
}

let chrome = null;
let profile = null;
let wsUrl = null;
async function probeCdp() {
  try {
    const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
    const page = (await r.json()).find((x) => x.type === 'page');
    return page?.webSocketDebuggerUrl || null;
  } catch { return null; }
}
wsUrl = await probeCdp();
if (!wsUrl) {
  const bin = chromeCandidate();
  if (!bin) { console.error('capture-landing-themes: no Chromium found (set CHROME_BIN) and no CDP endpoint on port ' + PORT); process.exit(2); }
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-theme-shots-'));
  chrome = spawn(bin, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    `--user-data-dir=${profile}`, '--window-size=1600,1000', `--remote-debugging-port=${PORT}`, 'about:blank',
  ], { stdio: 'ignore', detached: true });
  for (let i = 0; i < 60 && !wsUrl; i++) {
    wsUrl = await probeCdp();
    if (!wsUrl) await sleep(250);
  }
  if (!wsUrl) { try { process.kill(-chrome.pid, 'SIGKILL'); } catch {} throw new Error('CDP page never appeared'); }
}

const ws = new WebSocket(wsUrl);
let id = 0;
const pending = new Map();
ws.on('message', (raw) => {
  const m = JSON.parse(String(raw));
  if (m.id && pending.has(m.id)) {
    const { resolve, reject } = pending.get(m.id);
    pending.delete(m.id);
    if (m.error) reject(new Error(m.error.message)); else resolve(m.result);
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
await send('Network.enable');

const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }))?.result?.value;
const waitFor = async (expr, ms = 15000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await ev(`(()=>{try{return Boolean(${expr})}catch{return false}})()`)) return true;
    await sleep(250);
  }
  return false;
};
const click = async (sel) => ev(`(()=>{const el=document.querySelector(${JSON.stringify(sel)}); if(!el) return false; el.click(); return true;})()`);
const clickText = async (re, root = 'document') => ev(`(()=>{const els=[...${root}.querySelectorAll('button')]; const el=els.find(b=>${re}.test((b.textContent||'').trim())); if(!el) return false; el.click(); return true;})()`);

async function setDesktop() {
  await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
}
async function setPhone() {
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
}
let shotCount = 0;
async function shot(themeId, name) {
  // v0.2.13 — never let the update/onboarding wizard or patch-notes overlay
  // sit over a landing screenshot. The wizard can mount late (async fetch),
  // so dismiss it right before every capture, not only at boot.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const acted = await ev(`(()=>{
      let acted = false;
      const click = (el) => { if (el) { try { el.click(); acted = true; } catch {} } };
      const w = document.querySelector('[data-onboarding-wizard]');
      if (w) {
        click(w.querySelector('button[aria-label]'));
        if (!acted) click([...w.querySelectorAll('button')].find((b) => /got it|later|entendi|depois/i.test(b.textContent || '')));
      }
      const p = document.querySelector('[aria-label="OLYMPUS patch notes and updates"]');
      if (p) click(p.querySelector('[data-slot="dialog-close"]') || p.querySelector('button[aria-label]'));
      return acted;
    })()`);
    if (!acted) break;
    await sleep(250);
  }
  await waitFor(`!document.querySelector('[data-onboarding-wizard]') && !document.querySelector('[aria-label="OLYMPUS patch notes and updates"]')`, 4000);
  const dir = path.join(OUT_ROOT, themeId);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${name}.png`);
  const res = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(file, Buffer.from(res.data, 'base64'));
  if (themeId === 'olympus') fs.copyFileSync(file, path.join(ROOT, 'landing/screens', `${name}.png`));
  shotCount += 1;
  console.log(`  ${themeId}/${name}.png`);
}

async function setTheme(theme) {
  const res = await fetch(`${APP}/api/olympus/theme`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ presetId: theme.preset, mode: theme.mode, accent: null, iconId: 'classic', motion: 'full' }),
  });
  if (!res.ok) throw new Error(`theme POST ${res.status}`);
}

async function bootClean(theme) {
  await setDesktop();
  await send('Page.navigate', { url: `${APP}/?s=apollo` });
  await waitFor(`document.querySelector('[data-dock]')`, 20000);
  await ev(`(()=>{try{localStorage.clear();sessionStorage.clear();localStorage.setItem('olympus:language','en');}catch{}return true;})()`);
  await send('Page.reload');
  await waitFor(`document.querySelector('[data-dock]')`, 20000);
  await waitFor(`!document.querySelector('[aria-label="OLYMPUS is loading"]')`, 20000);
  await waitFor(`document.documentElement.getAttribute('data-theme') === ${JSON.stringify(theme.preset)}`, 15000);
  // The update wizard fetches onboarding + patch notes asynchronously, so a
  // single early click can miss it and leave the modal over every capture.
  for (let attempt = 0; attempt < 8; attempt += 1) {
    await sleep(400);
    const acted = await ev(`(()=>{let acted=false; const click=(el)=>{if(el){try{el.click();acted=true}catch{}}};
      const w=document.querySelector('[data-onboarding-wizard]'); if(w) click(w.querySelector('button[aria-label]'));
      const p=document.querySelector('[aria-label="OLYMPUS patch notes and updates"]'); if(p) click(p.querySelector('[data-slot="dialog-close"]')||p.querySelector('button[aria-label]'));
      return acted;})()`);
    if (!acted && attempt >= 3 && await ev(`!document.querySelector('[data-onboarding-wizard]')`)) break;
  }
  await waitFor(`!document.querySelector('[data-onboarding-wizard]')`, 5000);
}

async function clickDock(surface) {
  const ok = await click(`[data-surface="${surface}"]`);
  if (!ok) throw new Error(`dock ${surface} missing`);
  await sleep(250);
}

async function captureMobile(theme) {
  const token = readToken();
  const frag = token ? `#t=${encodeURIComponent(token)}` : '';
  await setPhone();
  await send('Page.navigate', { url: `${APP}/m?apk=1${frag}` });
  await waitFor(`document.querySelector('[data-mobile-ring]')`, 20000);
  await sleep(1600);
  await shot(theme.id, 'mobile-apk');
  if (theme.id === 'olympus') {
    fs.mkdirSync(path.join(ROOT, 'landing', 'screens'), { recursive: true });
    fs.copyFileSync(path.join(OUT_ROOT, theme.id, 'mobile-apk.png'), path.join(ROOT, 'landing', 'screens', 'mobile-apk.png'));
  }
  await send('Page.navigate', { url: `${APP}/m${frag}` });
  await waitFor(`document.querySelector('[data-mobile-ring]')`, 20000);
  await sleep(1400);
  await shot(theme.id, 'mobile-web');
  if (theme.id === 'olympus') {
    fs.copyFileSync(path.join(OUT_ROOT, theme.id, 'mobile-web.png'), path.join(ROOT, 'landing', 'screens', 'mobile-web.png'));
  }
  // Pairing setup screen (local APK asset) — captured in every theme so the
  // landing mobile figure always matches the selected theme (v0.2.4).
  await send('Page.navigate', { url: `file://${ROOT}/android/assets/setup.html?theme=${encodeURIComponent(theme.id)}&mode=${encodeURIComponent(theme.mode)}&v=${encodeURIComponent(VERSION)}&nosplash=1` });
  await sleep(1100);
  await shot(theme.id, 'apk-setup');
  if (theme.id === 'olympus') {
    fs.copyFileSync(path.join(OUT_ROOT, theme.id, 'apk-setup.png'), path.join(ROOT, 'landing', 'screens', 'apk-setup.png'));
    console.log('  apk-setup.png');
  }
  await setDesktop();
}

async function captureTheme(theme) {
  console.log(`theme ${theme.id} (${theme.preset}/${theme.mode})`);
  await setTheme(theme);
  await bootClean(theme);

  if (process.env.ONLY_MOBILE === '1') {
    await captureMobile(theme);
    return;
  }
  // 1 · Apollo hero (empty clean install)
  await clickDock('apollo');
  if (!await waitFor(`document.querySelector('[data-apollo-empty]') && document.body.innerText.includes('v${VERSION}')`, 12000)) {
    throw new Error('Apollo or release version missing from capture');
  }
  await waitFor(`document.querySelector('[data-model-pulse]')`, 12000);
  await sleep(1400);
  await shot(theme.id, 'hero-apollo');

  // 2 · Terminal surface
  await clickDock('terminal');
  await waitFor(`document.querySelector('[data-terminal-box]')`, 12000);
  await sleep(700);
  await shot(theme.id, 'terminal');

  // 3 · Brain surface (canvas needs a beat)
  await clickDock('brain');
  await waitFor(`document.querySelector('[data-stage="brain"]')`, 12000);
  await sleep(2600);
  await shot(theme.id, 'brain');

  // 4 · Live Preview
  await clickDock('preview');
  await waitFor(`document.querySelector('[data-stage="preview"]')`, 12000);
  await sleep(1200);
  await shot(theme.id, 'preview');

  // 5 · Gods
  await clickDock('gods');
  await waitFor(`document.querySelector('[data-stage="gods"]')`, 12000);
  await sleep(800);
  await shot(theme.id, 'gods');

  // 6 · Cost
  await clickDock('cost');
  await waitFor(`document.querySelector('[data-stage="cost"]')`, 12000);
  await sleep(800);
  await shot(theme.id, 'cost');

  // 7 · More tools
  await clickDock('more');
  await waitFor(`document.querySelector('[data-more-pane]')`, 12000);
  await waitFor(`document.querySelector('[data-radar-entry]')`, 25000);
  await sleep(700);
  await shot(theme.id, 'more');

  // 8 · Apollo Global (dock surface)
  await clickDock('global');
  await waitFor(`document.querySelector('[data-global-console]')`, 12000);
  await sleep(900);
  await shot(theme.id, 'global');

  // 9 · Secondary panes through More cards
  const secondary = async (pane, name, waitExpr, after) => {
    await clickDock('more');
    await waitFor(`document.querySelector('[data-more-pane="${pane}"]')`, 12000);
    await click(`[data-more-pane="${pane}"]`);
    if (waitExpr) await waitFor(waitExpr, 12000);
    await sleep(900);
    await shot(theme.id, name);
    if (after) await after();
  };
  await secondary('strategy', 'strategy', `document.querySelector('[data-llm-strategy-page]')`);
  await secondary('skills', 'skills', `document.querySelector('[data-skills-demigods-pane]')`, async () => {
    await click('[data-skills-tab="demigods"]');
    await sleep(900);
    await shot(theme.id, 'demigods');
  });
  await secondary('benchmarks', 'benchmarks', null);
  await secondary('vault', 'vault', null);
  await secondary('timeline', 'timeline', null);
  await secondary('logs', 'logs', `document.querySelector('[data-logs-class-filter]')`);
  await secondary('craft-apps', 'craft', null);
  await secondary('references', 'references', null);
  await secondary('mcp-config', 'mcp', null);

  // 10 · Market (catalog + agents)
  await send('Page.navigate', { url: `${APP}/?s=market` });
  await waitFor(`document.querySelector('[data-market-tab="catalog"]')`, 15000);
  await waitFor(`!document.querySelector('[aria-label="OLYMPUS is loading"]')`, 12000);
  await sleep(1000);
  await shot(theme.id, 'market');
  await click('[data-market-tab="agents"]');
  await waitFor(`document.querySelector('[data-market-agents]')`, 12000);
  await sleep(1200);
  await shot(theme.id, 'market-agents');

  // 11 · Settings + presets + BURN warning
  await clickDock('more');
  await sleep(400);
  await click('[data-pane="settings"]');
  await waitFor(`document.querySelector('[data-slot="dialog-content"]')`, 12000);
  await sleep(900);
  await shot(theme.id, 'settings');
  await ev(`(()=>{const el=document.querySelector('[data-presets-section]'); if(el) el.scrollIntoView({block:'start'}); return Boolean(el);})()`);
  await sleep(500);
  await shot(theme.id, 'settings-presets');
  await click('[data-preset-mode="burn"]');
  await waitFor(`document.querySelector('[data-burn-confirm]')`, 8000);
  await sleep(350);
  await shot(theme.id, 'burn-warning');
  await click('button[aria-label="Close BURN warning"]');
  await sleep(250);
  await click('[data-slot="dialog-content"] [data-slot="dialog-close"]');
  await waitFor(`!document.querySelector('[data-slot="dialog-content"]')`, 8000);
  await sleep(400);

  // 12 · Guide wizard (step 0 + presets step)
  await click('button[aria-label="More tools"]');
  await waitFor(`document.querySelector('[data-status-menu="guide"]')`, 6000);
  await click('[data-status-menu="guide"]');
  await waitFor(`document.querySelector('[data-onboarding-wizard]')`, 10000);
  await sleep(900);
  await shot(theme.id, 'guide');
  await clickText('/^Next$/');
  await sleep(300);
  await clickText('/^Next$/');
  await waitFor(`document.querySelector('[data-preset-option]')`, 8000);
  await sleep(500);
  await shot(theme.id, 'guide-presets');
  await click('[data-onboarding-wizard] button[aria-label="Close"]');
  await waitFor(`!document.querySelector('[data-onboarding-wizard]')`, 8000);
  await sleep(300);

  // 13 · What's new (patch notes overlay)
  await click('button[aria-label="More tools"]');
  await waitFor(`document.querySelector('[data-status-menu="patch"]')`, 6000);
  await click('[data-status-menu="patch"]');
  await waitFor(`document.querySelector('[aria-label="OLYMPUS patch notes and updates"]')`, 10000);
  await sleep(1200);
  await shot(theme.id, 'whats-new');
  await click('[aria-label="Close patch notes"]');
  await waitFor(`!document.querySelector('[aria-label="OLYMPUS patch notes and updates"]')`, 8000);
  await sleep(300);

  // 14 · Pattern Studio (project + global)
  await click('button[aria-label="More tools"]');
  await waitFor(`document.querySelector('[data-status-menu="creativity"]')`, 6000);
  await click('[data-status-menu="creativity"]');
  await waitFor(`document.querySelector('[aria-label="OLYMPUS pattern studio"]')`, 10000);
  await sleep(1600);
  await shot(theme.id, 'creativity');
  await click('[data-creativity-global-toggle]');
  await sleep(1200);
  await shot(theme.id, 'creativity-global');
  await click('[aria-label="Close pattern studio"]');
  await waitFor(`!document.querySelector('[aria-label="OLYMPUS pattern studio"]')`, 8000);
  await sleep(300);

  await captureMobile(theme);
}

try {
  for (const theme of selectedThemes) await captureTheme(theme);
  console.log(`capture-landing-themes: ${shotCount} screenshots in ${path.relative(ROOT, OUT_ROOT)}`);
} finally {
  try { ws.close(); } catch { /* gone */ }
  if (chrome) { try { process.kill(-chrome.pid, 'SIGKILL'); } catch { /* gone */ } }
  if (profile) { try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* gone */ } }
}
