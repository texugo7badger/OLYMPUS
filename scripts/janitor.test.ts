#!/usr/bin/env node
/** v0.1.57 — reversible Janitor: dry-run, quarantine with sha256, restore, safety. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { collectCandidates, applyBatch, restoreBatch, listBatches, JANITOR_BATCH_SCHEMA } = await import('../scripts/olympus-janitor.mjs');

const NOW = Date.parse('2026-12-19T12:00:00.000Z');
const DAY = 86_400_000;
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-janitor-'));
const home = path.join(scratch, 'home');
const tmpRoot = path.join(scratch, 'tmp');
const vault = path.join(scratch, 'vault');
const quarantine = path.join(home, 'janitor', 'quarantine');
fs.mkdirSync(path.join(home, 'logs'), { recursive: true });
fs.mkdirSync(path.join(home, 'tmp'), { recursive: true });
fs.mkdirSync(tmpRoot, { recursive: true });
fs.mkdirSync(vault, { recursive: true });

function oldFile(file: string, content: string, ageDays: number) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  const at = new Date(NOW - ageDays * DAY);
  fs.utimesSync(file, at, at);
}

try {
  oldFile(path.join(home, 'logs', 'old.log'), 'old log content', 10);
  oldFile(path.join(home, 'logs', 'fresh.log'), 'fresh log', 0.1);
  oldFile(path.join(home, 'errors.log.1'), 'rotated', 10);
  oldFile(path.join(home, 'scratch.tmp'), 'temp', 10);
  oldFile(path.join(home, 'tmp', 'stale.bin'), 'stale tmp', 3);
  oldFile(path.join(tmpRoot, 'old-scratch.txt'), 'scratch', 3);
  oldFile(path.join(tmpRoot, 'fresh-scratch.txt'), 'fresh', 0.1);
  oldFile(path.join(vault, 'note.md'), 'vault note', 30);
  // A symlink inside the logs dir must never be followed or quarantined.
  const outside = path.join(scratch, 'outside.log');
  oldFile(outside, 'outside', 30);
  fs.symlinkSync(outside, path.join(home, 'logs', 'link.log'));
  // A symlinked directory must not be traversed.
  fs.symlinkSync(vault, path.join(home, 'logs', 'vault-link'));

  const options = { home, tmpRoot, vault, quarantine, now: NOW, minAgeDays: 7 };
  const scan = collectCandidates(options);
  const paths = scan.candidates.map((c: any) => c.originalPath).sort();
  assert.deepEqual(paths, [
    path.join(home, 'errors.log.1'),
    path.join(home, 'logs', 'old.log'),
    path.join(home, 'scratch.tmp'),
    path.join(home, 'tmp', 'stale.bin'),
    path.join(tmpRoot, 'old-scratch.txt'),
  ].sort());
  assert.equal(scan.totalFiles, 5);
  assert.equal(fs.existsSync(path.join(home, 'logs', 'old.log')), true, 'dry-run never moves files');

  const applied = applyBatch({ ...options, scan });
  assert.equal(applied.ok, true);
  assert.equal(applied.movedFiles, 5);
  assert.equal(fs.existsSync(path.join(home, 'logs', 'old.log')), false);
  assert.equal(fs.existsSync(path.join(home, 'logs', 'fresh.log')), true, 'fresh files stay');
  assert.equal(fs.existsSync(path.join(vault, 'note.md')), true, 'vault stays');
  assert.equal(fs.existsSync(outside), true, 'symlink target stays');
  assert.equal(fs.existsSync(path.join(home, 'logs', 'link.log')), true, 'symlink itself stays');
  const manifest = JSON.parse(fs.readFileSync(path.join(applied.batchDir, 'manifest.json'), 'utf8'));
  assert.equal(manifest.schema, JANITOR_BATCH_SCHEMA);
  assert.equal(manifest.entries.length, 5);
  for (const entry of manifest.entries) {
    assert.match(entry.sha256, /^[a-f0-9]{64}$/);
    const stored = path.join(applied.batchDir, entry.storedName);
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(stored)).digest('hex'), entry.sha256);
  }
  const batches = listBatches(options);
  assert.equal(batches.length, 1);
  assert.equal(batches[0].pending, 5);
  assert.equal(batches[0].pendingBytes, scan.totalBytes);

  // Conflict: a new file at the original path is never overwritten.
  fs.writeFileSync(path.join(home, 'logs', 'old.log'), 'new content');
  const restored = restoreBatch(applied.batchId, { ...options, now: NOW + 1000 });
  assert.equal(restored.ok, false, 'conflict makes the restore incomplete');
  const result = restored.results[0];
  assert.equal(result.restored, 4);
  assert.equal(result.conflicts.length, 1);
  assert.equal(result.conflicts[0], path.join(home, 'logs', 'old.log'));
  assert.equal(fs.readFileSync(path.join(home, 'logs', 'old.log'), 'utf8'), 'new content', 'existing file untouched');
  assert.equal(fs.readFileSync(path.join(home, 'errors.log.1'), 'utf8'), 'rotated');
  assert.equal(fs.readFileSync(path.join(home, 'scratch.tmp'), 'utf8'), 'temp');
  assert.equal(fs.readFileSync(path.join(home, 'tmp', 'stale.bin'), 'utf8'), 'stale tmp');
  assert.equal(fs.readFileSync(path.join(tmpRoot, 'old-scratch.txt'), 'utf8'), 'scratch');
  assert.equal(Math.abs(fs.statSync(path.join(home, 'errors.log.1')).mtimeMs - (NOW - 10 * DAY)), 0, 'mtime restored');
  assert.equal(listBatches(options)[0].pending, 1);

  // Remove the conflict and restore again -> complete.
  fs.rmSync(path.join(home, 'logs', 'old.log'));
  const restored2 = restoreBatch(applied.batchId, { ...options, now: NOW + 2000 });
  assert.equal(restored2.ok, true);
  assert.equal(fs.readFileSync(path.join(home, 'logs', 'old.log'), 'utf8'), 'old log content');
  assert.equal(listBatches(options)[0].pending, 0);

  // Tampered quarantine file is refused (isolated fixture so restored old
  // files with their original mtime do not re-enter the scan).
  const home2 = path.join(scratch, 'home2');
  const tmp2 = path.join(scratch, 'tmp2');
  const vault2 = path.join(scratch, 'vault2');
  const quarantine2 = path.join(home2, 'janitor', 'quarantine');
  fs.mkdirSync(tmp2, { recursive: true });
  fs.mkdirSync(vault2, { recursive: true });
  oldFile(path.join(home2, 'logs', 'tamper.log'), 'original', 10);
  const options2 = { home: home2, tmpRoot: tmp2, vault: vault2, quarantine: quarantine2, now: NOW, minAgeDays: 7 };
  const scan2 = collectCandidates(options2);
  const applied2 = applyBatch({ ...options2, scan: scan2 });
  assert.equal(applied2.movedFiles, 1);
  const stored2 = path.join(applied2.batchDir, applied2.manifest.entries[0].storedName);
  fs.writeFileSync(stored2, 'tampered!');
  const restoredTamper = restoreBatch(applied2.batchId, { ...options2, now: NOW + 3000 });
  assert.equal(restoredTamper.ok, false);
  assert.ok(restoredTamper.results[0].errors.some((e: any) => e.error.includes('sha256 mismatch')));
  assert.equal(fs.existsSync(path.join(home2, 'logs', 'tamper.log')), false, 'tampered file not restored');

  // Unknown batch and restore all.
  const missing = restoreBatch('does-not-exist', options);
  assert.equal(missing.ok, false);
  assert.equal(missing.results[0].error, 'batch-not-found');
  const home3 = path.join(scratch, 'home3');
  const tmp3 = path.join(scratch, 'tmp3');
  const vault3 = path.join(scratch, 'vault3');
  const quarantine3 = path.join(home3, 'janitor', 'quarantine');
  fs.mkdirSync(tmp3, { recursive: true });
  fs.mkdirSync(vault3, { recursive: true });
  oldFile(path.join(home3, 'logs', 'a.log'), 'a', 10);
  oldFile(path.join(home3, 'logs', 'b.log'), 'b', 10);
  const options3 = { home: home3, tmpRoot: tmp3, vault: vault3, quarantine: quarantine3, now: NOW, minAgeDays: 7 };
  const applied3 = applyBatch({ ...options3, scan: collectCandidates(options3) });
  assert.equal(applied3.movedFiles, 2);
  const restoreAll = restoreBatch('all', options3);
  assert.equal(restoreAll.ok, true);
  assert.equal(restoreAll.results.length, 1);
  assert.equal(restoreAll.results[0].restored, 2);
  assert.equal(fs.readFileSync(path.join(home3, 'logs', 'a.log'), 'utf8'), 'a');
  assert.equal(fs.readFileSync(path.join(home3, 'logs', 'b.log'), 'utf8'), 'b');

  // CLI: dry-run --json is read-only and exits 0.
  const cliDry = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'olympus-janitor.mjs'), '--dry-run', '--json'], {
    env: { ...process.env, OLYMPUS_HOME: home, OLYMPUS_VAULT: vault, OLYMPUS_JANITOR_TMP: tmpRoot, OLYMPUS_JANITOR_QUARANTINE: quarantine },
    encoding: 'utf8',
  });
  assert.equal(cliDry.status, 0, cliDry.stderr);
  const parsed = JSON.parse(cliDry.stdout);
  assert.ok(Array.isArray(parsed.candidates));
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}

console.log('janitor: dry-run, reversible quarantine/restore and safety boundaries PASS');
