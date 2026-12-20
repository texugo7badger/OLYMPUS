#!/usr/bin/env node
/**
 * gpu-diagnose.mjs — v0.1.70: GPU / hardware acceleration diagnosis.
 *
 * Hardware acceleration is the default (safe flags: GPU rasterization,
 * ignore-gpu-blocklist, zero-copy, VA-API on Linux, background throttling off).
 * Software fallback is only the crash recovery (marker after 2 GPU crashes,
 * or explicit --disable-gpu / --olympus-disable-gpu). This script reports the
 * marker and can clear it (`--reset`) so the next launch retries the GPU.
 *
 * Usage: node scripts/gpu-diagnose.mjs [--json] [--reset]
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const JSON_OUT = args.includes('--json');
const RESET = args.includes('--reset');
const marker = path.join(os.homedir(), '.olympus', 'gpu-fallback');
let markerData = null;
let active = false;
try {
  const raw = fs.readFileSync(marker, 'utf-8').trim();
  try { markerData = JSON.parse(raw); } catch { markerData = { createdAt: raw }; }
  active = true;
} catch { /* no marker: hardware acceleration is enabled */ }
if (RESET && active) {
  try { fs.unlinkSync(marker); active = false; markerData = null; } catch { /* ignore */ }
}
const report = {
  schema: 'olympus.gpu-diagnose/1',
  hardwareAcceleration: active ? 'software-fallback' : 'enabled',
  fallbackMarker: marker,
  markerActive: active,
  marker: markerData,
  flags: ['enable-gpu-rasterization', 'ignore-gpu-blocklist', 'enable-zero-copy', 'backgroundThrottling:false'],
  recovery: active ? 'run with --reset-gpu or `node scripts/gpu-diagnose.mjs --reset` to retry hardware acceleration' : 'none needed',
};
if (JSON_OUT) console.log(JSON.stringify(report, null, 2));
else {
  console.log(`gpu-diagnose — hardware acceleration ${active ? 'DISABLED (software fallback)' : 'ENABLED'}`);
  if (active) console.log(`  marker: ${marker} · ${JSON.stringify(markerData)}\n  recovery: ${report.recovery}`);
}
process.exit(0);
