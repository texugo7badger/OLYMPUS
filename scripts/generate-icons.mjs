#!/usr/bin/env node
/**
 * generate-icons.mjs — v0.1.45: one flat mark, every surface.
 *
 * Source of truth: public/logo.svg (the crossed orbits, peak and three dots
 * on a full-bleed tile). This script rasterizes the public icons, the landing/PWA icons, the
 * Android launcher, the favicons and the Windows ICO from that one file. Run
 * after any mark change; commit the generated files together.
 *
 * Usage: node scripts/generate-icons.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'public', 'logo.svg');
const svg = fs.readFileSync(SRC);
fs.copyFileSync(SRC, path.join(ROOT, 'landing/icon.svg'));
const write = async (rel, size) => {
  const out = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await sharp(svg, { density: 384 }).resize(size, size, { fit: 'contain' }).png({ compressionLevel: 9 }).toFile(out);
  console.log(`icon ${rel} ${size}×${size}`);
};

await write('public/logo.png', 512);
await write('public/logo-256x256.png', 256);
await write('public/logo-128x128.png', 128);
await write('public/logo-32x32.png', 32);
await write('landing/icon-512.png', 512);
await write('landing/icon-192.png', 192);
await write('landing/apple-touch-icon.png', 180);
await write('landing/favicon-32.png', 32);
await write('landing/og-icon.png', 512);
// v0.2.5 — the static widget manifest and the Android launcher carry the same
// modern minimalist icon (the themed /m and /m/widget manifests still repaint
// it from the active palette).
await write('public/icons/olympus-192.png', 192);
await write('public/icons/olympus-512.png', 512);
await write('android/res/drawable/ic_launcher.png', 192);
// Android 8+ adaptive icon foreground (transparent, mark inside the 66/108
// safe zone; the background comes from @color/ic_launcher_background).
const mark = svg.toString().match(/<g [\s\S]+?(?=\s*<title>)/)?.[0];
if (!mark || !mark.includes('<ellipse')) throw new Error('Missing orbital mark in logo.svg');
const adaptiveForeground = `<svg xmlns="http://www.w3.org/2000/svg" width="432" height="432" viewBox="0 0 432 432">
  <g transform="translate(84 84) scale(0.515625)">
    ${mark}
  </g>
</svg>`;
await sharp(Buffer.from(adaptiveForeground)).resize(432, 432).png({ compressionLevel: 9 }).toFile(path.join(ROOT, 'android/res/drawable/ic_launcher_foreground.png'));
console.log('icon android/res/drawable/ic_launcher_foreground.png 432×432');

// A single-file ICO with PNG entries (Vista+). Works for the Electron Windows
// icon and the browser tab; the Linux AppImage uses the SVG/PNG directly.
const icoSizes = [16, 32, 48, 64, 128, 256];
const pngs = await Promise.all(icoSizes.map(async (size) => ({
  size,
  buf: await sharp(svg, { density: 384 }).resize(size, size, { fit: 'contain' }).png({ compressionLevel: 9 }).toBuffer(),
})));
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(pngs.length, 4);
let offset = 6 + pngs.length * 16;
const entries = pngs.map(({ size, buf }) => {
  const entry = Buffer.alloc(16);
  entry.writeUInt8(size >= 256 ? 0 : size, 0);
  entry.writeUInt8(size >= 256 ? 0 : size, 1);
  entry.writeUInt8(0, 2);
  entry.writeUInt8(0, 3);
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(buf.length, 8);
  entry.writeUInt32LE(offset, 12);
  offset += buf.length;
  return entry;
});
const ico = Buffer.concat([header, ...entries, ...pngs.map((p) => p.buf)]);
for (const rel of ['public/logo.ico', 'public/favicon.ico']) {
  fs.writeFileSync(path.join(ROOT, rel), ico);
  console.log(`icon ${rel} ${icoSizes.join('/')} ICO ${ico.length} bytes`);
}
