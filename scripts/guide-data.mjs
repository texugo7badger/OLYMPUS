#!/usr/bin/env node
/**
 * guide-data.mjs — v0.1.41 (F0): the guide data block, extracted and hashed.
 *
 * docs/guide.html is the canonical corpus. Its `var DTA={...}` block is the
 * versioned DATA: version, roadmap, costs, benchmarks, privacy policy. This
 * script is the only reader/writer contract for that block:
 *
 *   --check            exit 0 when the block parses, names VERSION, the
 *                      manifest hash matches and pages.yml mirrors DTA.pages
 *   --hash             print the sha256 of the normalized data block
 *   --json             machine-readable summary
 *   --write-manifest    rewrite docs/guide.manifest.json (hash + provenance)
 *   --write-pages       materialize .github/workflows/pages.yml from DTA.pages
 *
 * The data block is data, never code: it is evaluated in an empty vm sandbox
 * with a 1s timeout. The hash covers the block bytes only (CRLF normalized),
 * never the HTML shell, so the guide can be restyled without invalidating it.
 *
 * Usage: node scripts/guide-data.mjs --check
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GUIDE = path.join(ROOT, 'docs', 'guide.html');
const MANIFEST = path.join(ROOT, 'docs', 'guide.manifest.json');
const PAGES = path.join(ROOT, '.github', 'workflows', 'pages.yml');
const START = 'var DTA=';

const sha256 = (s) => createHash('sha256').update(s, 'utf8').digest('hex');

/**
 * Extract the object literal assigned to `var DTA=` with a brace counter that
 * respects single, double and template strings plus escapes.
 */
export function extractBlock(html) {
  const start = html.indexOf(START);
  if (start < 0) throw new Error('guide has no `var DTA=` block');
  const open = html.indexOf('{', start);
  if (open < 0) throw new Error('guide has no data object after `var DTA=`');
  let depth = 0;
  let quote = null;
  let escaped = false;
  for (let i = open; i < html.length; i++) {
    const ch = html[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return html.slice(open, i + 1);
    }
  }
  throw new Error('unterminated data object in the guide');
}

/** Read + parse the guide. The block is data; the sandbox has no globals. */
export function readGuide(file = GUIDE) {
  const html = readFileSync(file, 'utf8');
  const block = extractBlock(html);
  let data;
  try {
    data = vm.runInNewContext(`(${block})`, Object.create(null), { timeout: 1000 });
  } catch (error) {
    throw new Error(`guide data block is not valid JS data: ${error.message}`);
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('guide data block did not evaluate to an object');
  }
  if (!data.ver || typeof data.ver.a !== 'string') {
    throw new Error('guide data block has no ver.a version');
  }
  return {
    html,
    block,
    data,
    dataSha256: sha256(block.replace(/\r\n/g, '\n')),
    fileSha256: sha256(html),
    bytes: Buffer.byteLength(html, 'utf8'),
    dataBytes: Buffer.byteLength(block, 'utf8'),
  };
}

function version() {
  return readFileSync(path.join(ROOT, 'VERSION'), 'utf8').trim();
}

function readManifest() {
  try { return JSON.parse(readFileSync(MANIFEST, 'utf8')); } catch { return null; }
}

function argValue(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : null;
}

function checksFromFlag() {
  const raw = argValue('--checks');
  if (!raw) return null;
  const out = {};
  for (const pair of raw.split(',')) {
    const [k, v] = pair.split('=');
    if (k && v) out[k.trim()] = v.trim();
  }
  return out;
}

function writeManifest(guide) {
  const v = version();
  const previous = readManifest();
  const sourceArg = argValue('--source');
  const source = sourceArg ? path.basename(sourceArg) : previous?.source || 'OLYMPUS-mission.html';
  const sourceSha = argValue('--source') && existsSync(argValue('--source'))
    ? sha256(readFileSync(argValue('--source')))
    : previous?.source_sha256 || guide.fileSha256;
  const checks = checksFromFlag() || previous?.checks || {};
  const manifest = {
    version: `v${v}`,
    source,
    source_sha256: sourceSha,
    file_sha256: guide.fileSha256,
    data_sha256: guide.dataSha256,
    bytes: guide.bytes,
    data_bytes: guide.dataBytes,
    generated_at: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
    checks,
  };
  mkdirSync(path.dirname(MANIFEST), { recursive: true });
  writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`guide:manifest written — ${manifest.version} · data ${manifest.data_sha256.slice(0, 12)}… · ${manifest.bytes} bytes`);
  return manifest;
}

function writePages(guide) {
  const pages = guide.data.pages;
  if (!Array.isArray(pages) || !pages.every((l) => typeof l === 'string')) {
    throw new Error('DTA.pages is not an array of YAML lines');
  }
  mkdirSync(path.dirname(PAGES), { recursive: true });
  writeFileSync(PAGES, `${pages.join('\n')}\n`);
  console.log(`guide:pages written — ${pages.length} lines`);
}

function check() {
  const v = version();
  const guide = readGuide();
  const manifest = readManifest();
  const problems = [];
  if (guide.data.ver.a !== `v${v}`) {
    problems.push(`DTA.ver.a=${guide.data.ver.a} VERSION=v${v}`);
  }
  if (!manifest) problems.push('docs/guide.manifest.json is missing');
  else {
    if (manifest.data_sha256 !== guide.dataSha256) problems.push('manifest data hash is stale');
    if (manifest.version !== `v${v}`) problems.push(`manifest version ${manifest.version} != v${v}`);
  }
  if (existsSync(PAGES)) {
    const expected = `${guide.data.pages.join('\n')}\n`;
    const actual = readFileSync(PAGES, 'utf8');
    if (actual !== expected) problems.push('pages.yml does not mirror DTA.pages');
  } else {
    problems.push('.github/workflows/pages.yml is missing');
  }
  const summary = {
    version: guide.data.ver.a,
    data_sha256: guide.dataSha256,
    file_sha256: guide.fileSha256,
    bytes: guide.bytes,
    data_bytes: guide.dataBytes,
    pages_lines: Array.isArray(guide.data.pages) ? guide.data.pages.length : 0,
    manifest: manifest?.generated_at || null,
    checks: manifest?.checks || {},
  };
  if (process.argv.includes('--json')) console.log(JSON.stringify(summary, null, 2));
  if (process.argv.includes('--hash')) console.log(guide.dataSha256);
  if (problems.length) {
    console.error(`guide:check FAIL — ${problems.length} problem(s)`);
    for (const p of problems) console.error(`  - ${p}`);
    process.exitCode = 1;
    return;
  }
  if (!process.argv.includes('--json') && !process.argv.includes('--hash')) {
    console.log(`guide:check PASS — ${summary.version} · data ${summary.data_sha256.slice(0, 12)}… · ${summary.bytes} bytes · pages ${summary.pages_lines} lines`);
  }
}

function main() {
  const args = new Set(process.argv.slice(2));
  if (args.has('--hash')) {
    const g = readGuide();
    console.log(g.dataSha256);
    return;
  }
  if (args.has('--write-manifest')) {
    writeManifest(readGuide());
    return;
  }
  if (args.has('--write-pages')) {
    writePages(readGuide());
    return;
  }
  check();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (error) { console.error(`guide:check FAIL — ${error.message}`); process.exit(1); }
}
