#!/usr/bin/env node
/**
 * v0113-runtime.test.mjs — v0.1.13: Marks 2.0.
 *
 * Pins the artifact contract:
 *   1. a mark stores the element, screenshot and recording paths;
 *   2. only paths inside the marks root reach a prompt;
 *   3. the prompt names the selector/screenshot and no longer forbids the
 *      browser as a blanket rule;
 *   4. Electron captures the webview surface (PNG + JPEG frames);
 *   5. the asset route assembles WebM with ffmpeg and keeps frames as fallback;
 *   6. both preview surfaces upload the capture.
 *
 * Run: npx tsx scripts/v0113-runtime.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-v0113-'));
process.env.OLYMPUS_HOME = HOME;
const ROOT_MARKS = path.join(HOME, 'marks');
const shotPath = path.join(ROOT_MARKS, 'aime', 'mark-1', 'screenshot.png');
const webmPath = path.join(ROOT_MARKS, 'aime', 'mark-1', 'recording.webm');
fs.mkdirSync(path.dirname(shotPath), { recursive: true });
fs.writeFileSync(shotPath, 'png');
fs.writeFileSync(webmPath, 'webm');

let passed = 0;
function ok(name, fn) {
  try { fn(); console.log('PASS ', name); passed++; }
  catch (e) { console.log('FAIL ', name, '—', e?.message || e); process.exitCode = 1; }
}
const src = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');

const marks = await import(ROOT + '/src/lib/marks-store.ts');
const format = await import(ROOT + '/src/lib/marks-format.ts');

ok('M1: element + screenshot + recording survive the store', () => {
  marks.writeMarks('aime', [{
    x: 100, y: 80, page: '/', instruction: 'fix the hero',
    viewport: { width: 1600, height: 1000 },
    element: { selector: 'main > section.hero > button.cta', tag: 'button', text: 'Start', testId: 'cta-start' },
    screenshot: { path: shotPath, width: 1600, height: 1000, format: 'png', capturedAt: new Date().toISOString() },
    recording: { path: webmPath, durationMs: 6000, format: 'webm', capturedAt: new Date().toISOString() },
    vision: 'A dark hero with a gold CTA in the lower right.',
  }]);
  const [mark] = marks.readMarks('aime');
  assert.equal(mark.element.selector, 'main > section.hero > button.cta');
  assert.equal(mark.screenshot.path, shotPath);
  assert.equal(mark.recording.path, webmPath);
  assert.equal(mark.recording.durationMs, 6000);
  assert.match(mark.vision, /gold CTA/);
});

ok('M2: a path outside the marks root never reaches a prompt', () => {
  marks.writeMarks('aime', [{
    x: 1, y: 2, page: '/', instruction: 'do not leak /etc',
    screenshot: { path: '/etc/passwd', capturedAt: new Date().toISOString() },
    recording: { framePaths: ['/etc/passwd'], durationMs: 1000, format: 'frames', capturedAt: new Date().toISOString() },
  }]);
  const [mark] = marks.readMarks('aime');
  assert.equal(mark.screenshot, undefined);
  assert.equal(mark.recording, undefined);
});

ok('M3: the Apollo prompt names the artifacts and drops the blanket ban', () => {
  marks.writeMarks('aime', [{
    x: 100, y: 80, page: '/', instruction: 'fix the hero',
    element: { selector: 'main > section.hero > button.cta', tag: 'button', text: 'Start', testId: 'cta-start' },
    screenshot: { path: shotPath, capturedAt: new Date().toISOString() },
    recording: { path: webmPath, durationMs: 6000, format: 'webm', capturedAt: new Date().toISOString() },
  }]);
  const prompt = format.marksPrompt('aime', marks.readMarks('aime'), 'http://127.0.0.1:3038/', 'apollo');
  assert.match(prompt, /main > section\.hero/);
  assert.match(prompt, /screenshot:/);
  assert.match(prompt, /recording:/);
  assert.match(prompt, /do not guess an element from a coordinate/i);
  assert.doesNotMatch(prompt, /Do NOT launch a browser/i);
  assert.match(prompt, /screenshot: .*screenshot\.png/);
});

ok('M4: the Electron capture surface returns PNG and bounded JPEG frames', () => {
  const main = src('electron/main.ts');
  assert.match(main, /olympus:capture-webview/);
  assert.match(main, /olympus:record-webview/);
  assert.match(main, /capturePage/);
  assert.match(main, /toPNG\(\)/);
  assert.match(main, /toJPEG\(72\)/);
  assert.match(main, /Math\.min\(10_000/);
  const preload = src('electron/preload.ts');
  assert.match(preload, /captureWebview/);
  assert.match(preload, /recordWebview/);
  const probe = src('src/lib/preview-element.ts');
  assert.match(probe, /capturePreviewScreenshot/);
  assert.match(probe, /capturePreviewRecording/);
});

ok('M5: the asset route writes PNG/WebM and keeps frames as fallback', () => {
  const route = src('src/app/api/olympus/marks/assets/route.ts');
  assert.match(route, /screenshot\./);
  assert.match(route, /recording\.webm/);
  assert.match(route, /libvpx-vp9/);
  assert.match(route, /frames/);
  assert.match(route, /MAX_FRAMES/);
  assert.match(route, /safePart/);
  assert.match(route, /format: 'frames'/);
});

ok('M6: both preview surfaces capture and upload the artifacts', () => {
  const live = src('src/components/olympus/live-preview.tsx');
  assert.match(live, /capturePreviewScreenshot/);
  assert.match(live, /capturePreviewRecording/);
  assert.match(live, /uploadMarkAssets/);
  assert.match(live, /Record 6s/);
  const large = src('src/app/preview-window/page.tsx');
  assert.match(large, /capturePreviewElement/);
  assert.match(large, /capturePreviewScreenshot/);
  assert.match(large, /marks\/assets/);
});

ok('M7: ping is I/O-free and health caps each dead-port probe at 300ms', () => {
  const ping = src('src/app/api/olympus/ping/route.ts');
  assert.match(ping, /ok: true/);
  assert.doesNotMatch(ping, /readFileSync|spawnSync|execSync|checkPort/);
  const health = src('src/app/api/olympus/health/route.ts');
  assert.match(health, /socket\.setTimeout\(300\)/);
});

console.log(`\nv0113-runtime: ${passed} passed${process.exitCode ? ', failures' : ', all green'}.`);
