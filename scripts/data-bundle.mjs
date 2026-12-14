#!/usr/bin/env node
/**
 * data-bundle.mjs — deterministic extraction + compression of the living guide.
 *
 * The guide's DTA block is extracted, serialized, gzip/Brotli-compressed and
 * verified round-trip BEFORE any artifact is written. The manifest carries the
 * source hash, the JSON hash and the compressed sizes, so a consumer can verify
 * exactly what it downloaded.
 *
 * Usage:
 *   node scripts/data-bundle.mjs [--out dist-site/data] [--check]
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { brotliCompressSync, brotliDecompressSync, constants, gzipSync, gunzipSync } from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readGuide } from './guide-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const version = () => fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf-8').trim();

export function buildDataBundle({ root = ROOT, out = path.join(root, 'dist-site', 'data') } = {}) {
  const guide = readGuide(path.join(root, 'docs', 'guide.html'));
  const json = `${JSON.stringify(guide.data, null, 2)}\n`;
  const source = Buffer.from(json, 'utf-8');
  const gz = gzipSync(source, { level: 9 });
  const br = brotliCompressSync(source, {
    params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
  });

  // Verify before writing: the decompressed bytes and the parsed data must be
  // identical to the source. A mismatch aborts the build; nothing is written.
  if (!gunzipSync(gz).equals(source)) throw new Error('data-bundle: gzip round-trip mismatch');
  if (!brotliDecompressSync(br).equals(source)) throw new Error('data-bundle: brotli round-trip mismatch');
  if (JSON.stringify(JSON.parse(json)) !== JSON.stringify(guide.data)) throw new Error('data-bundle: JSON round-trip mismatch');

  const manifest = {
    version: `v${version()}`,
    source: 'docs/guide.html',
    sourceBytes: guide.bytes,
    dataBytes: guide.dataBytes,
    dataSha256: guide.dataSha256,
    generatedAt: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
    json: { file: 'olympus.json', bytes: source.length, sha256: sha256(source) },
    gzip: { file: 'olympus.json.gz', bytes: gz.length, sha256: sha256(gz), encoding: 'gzip' },
    brotli: { file: 'olympus.json.br', bytes: br.length, sha256: sha256(br), encoding: 'br' },
    verified: true,
  };

  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'olympus.json'), source);
  fs.writeFileSync(path.join(out, 'olympus.json.gz'), gz);
  fs.writeFileSync(path.join(out, 'olympus.json.br'), br);
  fs.writeFileSync(path.join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

function check() {
  const tmp = fs.mkdtempSync(path.join(ROOT, '.data-bundle-'));
  try {
    const m = buildDataBundle({ out: tmp });
    const read = (f) => fs.readFileSync(path.join(tmp, f));
    if (!gunzipSync(read('olympus.json.gz')).equals(read('olympus.json'))) throw new Error('gzip mismatch');
    if (!brotliDecompressSync(read('olympus.json.br')).equals(read('olympus.json'))) throw new Error('brotli mismatch');
    console.log(`data-bundle: PASS — ${m.dataSha256.slice(0, 12)}… · json ${m.json.bytes} B · gzip ${m.gzip.bytes} B · br ${m.brotli.bytes} B`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  if (process.argv.includes('--check')) {
    check();
  } else {
    const i = process.argv.indexOf('--out');
    const out = i >= 0 ? path.resolve(process.argv[i + 1]) : path.join(ROOT, 'dist-site', 'data');
    const m = buildDataBundle({ out });
    console.log(`data-bundle: ${m.json.bytes} B JSON · ${m.gzip.bytes} B gzip · ${m.brotli.bytes} B br · ${m.dataSha256.slice(0, 12)}…`);
  }
}
