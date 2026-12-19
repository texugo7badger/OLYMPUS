#!/usr/bin/env node
/**
 * verify-updater-metadata.mjs — v0.1.57.
 *
 * The updater reads latest-linux.yml from the published release. A missing,
 * stale or mismatched metadata file (wrong version, sha512, size or path)
 * makes electron-updater fail or, worse, install a different binary. This
 * gate verifies the metadata against the AppImage actually built.
 *
 * Usage:
 *   node scripts/verify-updater-metadata.mjs [--dir dist-electron] [--version X.Y.Z]
 *
 * Exit 0 = metadata matches the AppImage; exit 1 = named problems.
 * License: AGPL-3.0-or-later.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function unquote(value) {
  const v = String(value ?? '').trim();
  if ((v.startsWith("'") && v.endsWith("'")) || (v.startsWith('"') && v.endsWith('"'))) return v.slice(1, -1);
  return v;
}

/** Minimal, strict parser for electron-builder's latest-linux.yml shape. */
export function parseLatestLinuxYml(text) {
  const top = {};
  const files = [];
  let inFiles = false;
  let current = null;
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    if (!rawLine.trim() || rawLine.trim().startsWith('#')) continue;
    const indent = rawLine.match(/^\s*/)[0].length;
    const line = rawLine.trim();
    if (indent === 0) {
      inFiles = false;
      current = null;
      const m = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
      if (!m) continue;
      top[m[1]] = unquote(m[2]);
      if (m[1] === 'files') inFiles = true;
    } else if (inFiles) {
      if (line.startsWith('- ')) {
        current = {};
        files.push(current);
        const m = /^-\s+([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
        if (m) current[m[1]] = unquote(m[2]);
      } else if (current) {
        const m = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
        if (m) current[m[1]] = unquote(m[2]);
      }
    }
  }
  return { top, files };
}

export function verifyUpdaterMetadata(options = {}) {
  const dir = path.resolve(options.dir || path.join(ROOT, 'dist-electron'));
  const version = String(options.version || fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf8')).trim().replace(/^v/, '');
  const problems = [];
  const metadataFile = path.join(dir, 'latest-linux.yml');
  if (!fs.existsSync(metadataFile)) {
    return { ok: false, version, metadataFile, appImage: null, problems: [`latest-linux.yml not found in ${dir}`] };
  }
  const { top, files } = parseLatestLinuxYml(fs.readFileSync(metadataFile, 'utf8'));
  if (top.version !== version) problems.push(`metadata version '${top.version || '(missing)'}' does not match VERSION '${version}'`);
  const expectedName = `OLYMPUS-${version}-linux-x86_64.AppImage`;
  const appImage = path.join(dir, expectedName);
  if (!fs.existsSync(appImage)) {
    problems.push(`AppImage not found: ${expectedName}`);
    return { ok: false, version, metadataFile, appImage, problems };
  }
  const stat = fs.statSync(appImage);
  if (!stat.isFile() || stat.size <= 0) problems.push(`AppImage is empty: ${expectedName}`);
  const sha512 = crypto.createHash('sha512').update(fs.readFileSync(appImage)).digest('base64');
  if (top.path && top.path !== expectedName) problems.push(`metadata path '${top.path}' does not match '${expectedName}'`);
  if (!top.sha512) problems.push('metadata is missing top-level sha512');
  else if (top.sha512 !== sha512) problems.push('metadata top-level sha512 does not match the AppImage');
  if (!Array.isArray(files) || files.length === 0) {
    problems.push('metadata files[] is empty');
  } else {
    const entry = files.find((f) => (f.url || f.path) === expectedName) || files[0];
    if (!entry) {
      problems.push('metadata files[] has no entry');
    } else {
      const entryName = entry.url || entry.path;
      if (entryName !== expectedName) problems.push(`metadata files[0] url '${entryName || '(missing)'}' does not match '${expectedName}'`);
      if (!entry.sha512) problems.push('metadata files[0] is missing sha512');
      else if (entry.sha512 !== sha512) problems.push('metadata files[0] sha512 does not match the AppImage');
      if (!entry.size) problems.push('metadata files[0] is missing size');
      else if (Number(entry.size) !== stat.size) problems.push(`metadata files[0] size ${entry.size} does not match AppImage size ${stat.size}`);
    }
  }
  return { ok: problems.length === 0, version, metadataFile, appImage, size: stat.size, sha512, problems };
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dir') out.dir = argv[++i];
    else if (argv[i] === '--version') out.version = argv[++i];
  }
  return out;
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  const result = verifyUpdaterMetadata(parseArgs(process.argv.slice(2)));
  if (!result.ok) {
    console.error(`verify-updater-metadata: FAIL for v${result.version}`);
    for (const problem of result.problems) console.error(`  - ${problem}`);
    process.exit(1);
  }
  console.log(`verify-updater-metadata: PASS — latest-linux.yml matches ${path.basename(result.appImage)} (size ${result.size}, sha512 verified)`);
}
