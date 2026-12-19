#!/usr/bin/env node
/**
 * olympus-janitor.mjs — v0.1.57: reversible disk cleanup.
 *
 * Unlike a delete-based cleaner, the Janitor MOVES old logs, temp files and
 * scratch entries into a quarantine batch with a sha256 manifest. Every batch
 * can be restored to the exact original path while the file still matches its
 * recorded hash. Nothing is purged automatically.
 *
 * Safety rules:
 *   - only allowlisted roots are scanned (OLYMPUS_HOME logs/tmp/rotated logs,
 *     and the approved scratch root, default /tmp/opencode);
 *   - symlinks are never followed and never candidates;
 *   - the vault, the quarantine itself and credentials are never touched;
 *   - dry-run is the default; `--apply` quarantines; `--restore` undoes.
 *
 * Usage:
 *   node scripts/olympus-janitor.mjs --dry-run [--json] [--min-age-days 7]
 *   node scripts/olympus-janitor.mjs --apply [--json] [--min-age-days 7]
 *   node scripts/olympus-janitor.mjs --list [--json]
 *   node scripts/olympus-janitor.mjs --restore <batchId|all> [--json]
 *
 * Env: OLYMPUS_HOME, OLYMPUS_VAULT, OLYMPUS_JANITOR_TMP (scratch root),
 *      OLYMPUS_JANITOR_QUARANTINE (quarantine dir).
 *
 * License: AGPL-3.0-or-later.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const JANITOR_BATCH_SCHEMA = 'olympus.janitor.batch/1';
const DAY_MS = 24 * 60 * 60 * 1000;

function sha256File(file) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.allocUnsafe(1024 * 1024);
    let read;
    while ((read = fs.readSync(fd, buf, 0, buf.length, null)) > 0) hash.update(buf.subarray(0, read));
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

function janitorPaths(options = {}) {
  const home = path.resolve(options.home || process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus'));
  const vault = path.resolve(options.vault || process.env.OLYMPUS_VAULT || path.join(os.homedir(), 'OLYMPUS-VAULT'));
  const tmpRoot = path.resolve(options.tmpRoot || process.env.OLYMPUS_JANITOR_TMP || path.join(os.tmpdir(), 'opencode'));
  const quarantine = path.resolve(options.quarantine || process.env.OLYMPUS_JANITOR_QUARANTINE || path.join(home, 'janitor', 'quarantine'));
  return { home, vault, tmpRoot, quarantine };
}

function isInside(parent, child) {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/**
 * Collect quarantine candidates. Pure read-only scan; never follows symlinks.
 */
export function collectCandidates(options = {}) {
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const minAgeDays = Number.isFinite(options.minAgeDays) ? Math.max(0, options.minAgeDays) : 7;
  const { home, vault, tmpRoot, quarantine } = janitorPaths(options);
  const minAgeMs = minAgeDays * DAY_MS;
  const tmpMinAgeMs = Math.min(minAgeMs, DAY_MS);

  const roots = [
    { root: path.join(home, 'logs'), recursive: true, maxAgeMs: minAgeMs, reason: 'olympus-log', match: null },
    { root: path.join(home, 'tmp'), recursive: true, maxAgeMs: tmpMinAgeMs, reason: 'olympus-tmp', match: null },
    { root: home, recursive: false, maxAgeMs: minAgeMs, reason: 'rotated-log-or-tmp', match: /\.(?:log\.\d+|tmp)$/i },
    { root: tmpRoot, recursive: true, maxAgeMs: tmpMinAgeMs, reason: 'opencode-scratch', match: null },
  ];

  const candidates = [];
  const seen = new Set();
  for (const spec of roots) {
    let rootStat;
    try { rootStat = fs.lstatSync(spec.root); } catch { continue; }
    if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) continue;
    if (isInside(vault, spec.root)) continue;
    const stack = [spec.root];
    while (stack.length) {
      const dir = stack.pop();
      let entries;
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isSymbolicLink()) continue;
        if (isInside(quarantine, full)) continue;
        if (isInside(vault, full)) continue;
        if (entry.isDirectory()) {
          if (spec.recursive) stack.push(full);
          continue;
        }
        if (!entry.isFile()) continue;
        if (spec.match && !spec.match.test(entry.name)) continue;
        let stat;
        try { stat = fs.lstatSync(full); } catch { continue; }
        if (!stat.isFile() || stat.isSymbolicLink()) continue;
        const ageMs = now - stat.mtimeMs;
        if (ageMs < spec.maxAgeMs) continue;
        if (seen.has(full)) continue;
        seen.add(full);
        candidates.push({
          originalPath: full,
          size: stat.size,
          mtimeMs: stat.mtimeMs,
          ageMs,
          reason: spec.reason,
        });
      }
    }
  }
  candidates.sort((a, b) => b.size - a.size || a.originalPath.localeCompare(b.originalPath));
  const totalBytes = candidates.reduce((sum, c) => sum + c.size, 0);
  return { generatedAt: new Date(now).toISOString(), minAgeDays, roots: { home, tmpRoot, quarantine }, candidates, totalFiles: candidates.length, totalBytes };
}

function newBatchId(now) {
  const stamp = new Date(now).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  return `${stamp}-${crypto.randomBytes(3).toString('hex')}`;
}

function writeManifest(batchDir, manifest) {
  const file = path.join(batchDir, 'manifest.json');
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
}

function moveFile(source, destination) {
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  try {
    fs.renameSync(source, destination);
  } catch (err) {
    if (err?.code !== 'EXDEV') throw err;
    fs.copyFileSync(source, destination, fs.constants.COPYFILE_EXCL);
    const srcHash = sha256File(source);
    const dstHash = sha256File(destination);
    if (srcHash !== dstHash) {
      try { fs.unlinkSync(destination); } catch { /* best effort */ }
      throw new Error('cross-device copy verification failed');
    }
    fs.unlinkSync(source);
  }
}

/** Move candidates into a new quarantine batch with a sha256 manifest. */
export function applyBatch(options = {}) {
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const scan = options.scan || collectCandidates({ ...options, now });
  const { quarantine } = janitorPaths(options);
  const batchId = newBatchId(now);
  const batchDir = path.join(quarantine, batchId);
  fs.mkdirSync(path.join(batchDir, 'files'), { recursive: true, mode: 0o700 });
  const manifest = {
    schema: JANITOR_BATCH_SCHEMA,
    batchId,
    createdAt: new Date(now).toISOString(),
    quarantineDir: quarantine,
    entries: [],
    errors: [],
  };
  let movedFiles = 0;
  let movedBytes = 0;
  scan.candidates.forEach((candidate, index) => {
    const storedName = path.join('files', `${String(index).padStart(4, '0')}-${path.basename(candidate.originalPath).replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80)}`);
    try {
      const sha256 = sha256File(candidate.originalPath);
      moveFile(candidate.originalPath, path.join(batchDir, storedName));
      manifest.entries.push({
        originalPath: candidate.originalPath,
        storedName,
        size: candidate.size,
        sha256,
        mtimeMs: candidate.mtimeMs,
        reason: candidate.reason,
        movedAt: new Date(now).toISOString(),
        restoredAt: null,
      });
      movedFiles += 1;
      movedBytes += candidate.size;
    } catch (err) {
      manifest.errors.push({ originalPath: candidate.originalPath, error: err?.message || String(err) });
    }
  });
  writeManifest(batchDir, manifest);
  return { ok: manifest.errors.length === 0, batchId, batchDir, movedFiles, movedBytes, errors: manifest.errors, manifest };
}

export function listBatches(options = {}) {
  const { quarantine } = janitorPaths(options);
  let names = [];
  try { names = fs.readdirSync(quarantine, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return []; }
  const batches = [];
  for (const name of names.sort().reverse()) {
    const dir = path.join(quarantine, name);
    try {
      const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
      if (manifest?.schema !== JANITOR_BATCH_SCHEMA) continue;
      const pending = manifest.entries.filter((e) => !e.restoredAt);
      batches.push({
        batchId: manifest.batchId,
        createdAt: manifest.createdAt,
        entries: manifest.entries.length,
        pending: pending.length,
        pendingBytes: pending.reduce((sum, e) => sum + (Number(e.size) || 0), 0),
        errors: manifest.errors?.length || 0,
        dir,
      });
    } catch { /* ignore foreign dirs */ }
  }
  return batches;
}

/** Restore a batch (or all batches, newest first). Never overwrites a file. */
export function restoreBatch(batchId, options = {}) {
  const { quarantine } = janitorPaths(options);
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const ids = batchId === 'all' ? listBatches(options).map((b) => b.batchId) : [String(batchId || '')];
  const results = [];
  for (const id of ids) {
    const batchDir = path.join(quarantine, id);
    const manifestFile = path.join(batchDir, 'manifest.json');
    let manifest;
    try { manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8')); } catch {
      results.push({ batchId: id, ok: false, error: 'batch-not-found', restored: 0, conflicts: [], errors: [] });
      continue;
    }
    if (manifest?.schema !== JANITOR_BATCH_SCHEMA || !Array.isArray(manifest.entries)) {
      results.push({ batchId: id, ok: false, error: 'invalid-manifest', restored: 0, conflicts: [], errors: [] });
      continue;
    }
    const conflicts = [];
    const errors = [];
    let restored = 0;
    for (const entry of manifest.entries) {
      if (entry.restoredAt) continue;
      const stored = path.join(batchDir, entry.storedName);
      if (!fs.existsSync(stored)) {
        errors.push({ originalPath: entry.originalPath, error: 'stored file missing' });
        continue;
      }
      if (fs.existsSync(entry.originalPath)) {
        conflicts.push(entry.originalPath);
        continue;
      }
      try {
        if (sha256File(stored) !== entry.sha256) {
          errors.push({ originalPath: entry.originalPath, error: 'sha256 mismatch — refusing to restore' });
          continue;
        }
        moveFile(stored, entry.originalPath);
        try { fs.utimesSync(entry.originalPath, new Date(entry.mtimeMs), new Date(entry.mtimeMs)); } catch { /* best effort */ }
        entry.restoredAt = new Date(now).toISOString();
        restored += 1;
      } catch (err) {
        errors.push({ originalPath: entry.originalPath, error: err?.message || String(err) });
      }
    }
    writeManifest(batchDir, manifest);
    const pending = manifest.entries.filter((e) => !e.restoredAt).length;
    results.push({ batchId: id, ok: errors.length === 0 && conflicts.length === 0, restored, pending, conflicts, errors });
  }
  return { ok: results.every((r) => r.ok), results };
}

function parseArgs(argv) {
  const out = { mode: 'dry-run', json: false, minAgeDays: 7 };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dry-run') out.mode = 'dry-run';
    else if (arg === '--apply') out.mode = 'apply';
    else if (arg === '--list') out.mode = 'list';
    else if (arg === '--restore') { out.mode = 'restore'; out.batchId = argv[++i]; }
    else if (arg === '--json') out.json = true;
    else if (arg === '--min-age-days') out.minAgeDays = Number(argv[++i]);
    else if (arg === '--quarantine') out.quarantine = argv[++i];
    else if (arg === '--tmp-root') out.tmpRoot = argv[++i];
  }
  return out;
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  const args = parseArgs(process.argv.slice(2));
  const options = { minAgeDays: args.minAgeDays, quarantine: args.quarantine, tmpRoot: args.tmpRoot };
  let result;
  if (args.mode === 'apply') result = applyBatch(options);
  else if (args.mode === 'list') result = { batches: listBatches(options) };
  else if (args.mode === 'restore') result = restoreBatch(args.batchId, options);
  else result = collectCandidates(options);
  if (args.json) {
    console.log(JSON.stringify(result, null, 2));
  } else if (args.mode === 'dry-run') {
    console.log(`janitor dry-run: ${result.totalFiles} file(s), ${result.totalBytes} bytes eligible (min age ${result.minAgeDays}d)`);
    for (const c of result.candidates.slice(0, 30)) console.log(`  ${c.reason.padEnd(20)} ${String(c.size).padStart(12)}  ${c.originalPath}`);
    if (result.candidates.length > 30) console.log(`  … ${result.candidates.length - 30} more`);
    console.log(`quarantine: ${result.roots.quarantine}`);
  } else if (args.mode === 'apply') {
    console.log(`janitor apply: batch ${result.batchId} — ${result.movedFiles} file(s), ${result.movedBytes} bytes quarantined${result.ok ? '' : ' (with errors)'}`);
    console.log(`restore with: node scripts/olympus-janitor.mjs --restore ${result.batchId}`);
  } else if (args.mode === 'list') {
    if (!result.batches.length) console.log('janitor: no quarantine batches');
    for (const b of result.batches) console.log(`${b.batchId}  ${b.createdAt}  ${b.pending}/${b.entries} pending (${b.pendingBytes} bytes)`);
  } else {
    for (const r of result.results) console.log(`restore ${r.batchId}: ${r.ok ? 'ok' : 'incomplete'} — restored ${r.restored}${r.pending !== undefined ? `, pending ${r.pending}` : ''}${r.conflicts?.length ? `, conflicts ${r.conflicts.length}` : ''}${r.errors?.length ? `, errors ${r.errors.length}` : ''}${r.error ? ` (${r.error})` : ''}`);
  }
  const failed = (args.mode === 'apply' && result.ok === false) || (args.mode === 'restore' && result.ok === false);
  process.exit(failed ? 1 : 0);
}
