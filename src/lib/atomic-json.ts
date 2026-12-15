/**
 * atomic-json.ts — v0.1.49: durable JSON writes + advisory file locks.
 *
 * Two separate failure modes, two separate mechanisms:
 *   1. TORN WRITE — a crash mid-write leaves a partial JSON file. Fixed by
 *      writing a temp file in the SAME directory/filesystem, fsync(file),
 *      rename over the destination, then fsync(dir). Mode 0600 preserved.
 *   2. LOST UPDATE — two read-modify-write callers race (e.g. burn-kill vs
 *      burn-confirm) and the loser overwrites the winner with stale state.
 *      Fixed by `withFileLock` (exclusive lock file, O_EXCL) + re-reading the
 *      state INSIDE the lock before deciding. Callers must not trust a read
 *      made before acquiring the lock.
 *
 * Cross-platform notes: renameSync replaces an existing destination on POSIX
 * and on Windows (libuv MoveFileExW with MOVEFILE_REPLACE_EXISTING). Directory
 * fsync is best-effort (unsupported on Windows). Stale lock files are stolen
 * only when the owner pid is no longer alive and the lock is older than
 * `staleMs`, so a crashed process cannot deadlock later writers forever.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';

export interface AtomicWriteOptions {
  /** File mode. Default 0600 (state/secrets). */
  mode?: number;
  /** Best-effort fsync of the parent directory (POSIX). Default true. */
  fsyncDir?: boolean;
}

let tmpSeq = 0;

function fsyncDirectory(dir: string): void {
  // v0.1.51 — directory fsync is POSIX-only; skip explicitly on Windows.
  if (process.platform === 'win32') return;
  let fd: number | null = null;
  try {
    fd = fs.openSync(dir, 'r');
    fs.fsyncSync(fd);
  } catch {
    /* filesystems that do not support dir fsync */
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch { /* ignore */ }
    }
  }
}

/** Write JSON atomically (temp in same dir → fsync → rename → fsync dir). */
export function atomicWriteJson(file: string, value: unknown, opts: AtomicWriteOptions = {}): void {
  const dir = path.dirname(file);
  const mode = opts.mode ?? 0o600;
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(
    dir,
    `.${path.basename(file)}.${process.pid}.${Date.now().toString(36)}.${(tmpSeq++).toString(36)}.tmp`,
  );
  const body = JSON.stringify(value, null, 2) + '\n';
  let fd: number | null = null;
  try {
    fd = fs.openSync(tmp, 'wx', mode);
    fs.writeFileSync(fd, body, 'utf8');
    try { fs.fsyncSync(fd); } catch { /* best effort on exotic FS */ }
    fs.closeSync(fd);
    fd = null;
    try { fs.chmodSync(tmp, mode); } catch { /* Windows */ }
    fs.renameSync(tmp, file);
    if (opts.fsyncDir !== false) fsyncDirectory(dir);
  } catch (error) {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch { /* ignore */ }
    }
    try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch { /* ignore */ }
    throw error;
  }
}

export function atomicWriteText(file: string, text: string, opts: AtomicWriteOptions = {}): void {
  const dir = path.dirname(file);
  const mode = opts.mode ?? 0o600;
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(
    dir,
    `.${path.basename(file)}.${process.pid}.${Date.now().toString(36)}.${(tmpSeq++).toString(36)}.tmp`,
  );
  let fd: number | null = null;
  try {
    fd = fs.openSync(tmp, 'wx', mode);
    fs.writeFileSync(fd, text, 'utf8');
    try { fs.fsyncSync(fd); } catch { /* best effort */ }
    fs.closeSync(fd);
    fd = null;
    try { fs.chmodSync(tmp, mode); } catch { /* Windows */ }
    fs.renameSync(tmp, file);
    if (opts.fsyncDir !== false) fsyncDirectory(dir);
  } catch (error) {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch { /* ignore */ }
    }
    try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch { /* ignore */ }
    throw error;
  }
}

export class LockTimeoutError extends Error {
  readonly code = 'LOCK_TIMEOUT';
  constructor(message: string) {
    super(message);
    this.name = 'LockTimeoutError';
  }
}

export interface LockOptions {
  /** How long to wait before giving up (ms). Default 5000. */
  timeoutMs?: number;
  /** A lock older than this whose owner pid is dead may be stolen (ms). Default 15000. */
  staleMs?: number;
  /** Poll interval while waiting (ms). Default 10. */
  retryMs?: number;
}

const SLEEP_CELL = new Int32Array(new SharedArrayBuffer(4));
function sleepSync(ms: number): void {
  try {
    Atomics.wait(SLEEP_CELL, 0, 0, ms);
  } catch {
    const end = Date.now() + ms;
    while (Date.now() < end) { /* fallback busy sleep */ }
  }
}

function ownerAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error: any) {
    return error?.code === 'EPERM';
  }
}

function isStaleLock(lockFile: string, staleMs: number, now: number): boolean {
  try {
    const st = fs.statSync(lockFile);
    if (now - st.mtimeMs <= staleMs) return false;
    let pid = 0;
    try {
      const raw = JSON.parse(fs.readFileSync(lockFile, 'utf-8'));
      pid = Number(raw?.pid) || 0;
    } catch { /* unreadable/torn lock: treat as stale once old enough */ }
    return pid <= 0 || !ownerAlive(pid);
  } catch {
    return false;
  }
}

/**
 * Run `fn` while holding an exclusive advisory lock file. The lock is
 * released even if `fn` throws. Callers doing read-modify-write MUST re-read
 * the state inside `fn` after the lock is acquired.
 */
export function withFileLock<T>(lockFile: string, fn: () => T, opts: LockOptions = {}): T {
  const timeoutMs = opts.timeoutMs ?? 5000;
  const staleMs = opts.staleMs ?? 15000;
  const retryMs = opts.retryMs ?? 10;
  fs.mkdirSync(path.dirname(lockFile), { recursive: true });
  const deadline = Date.now() + timeoutMs;
  let fd: number | null = null;
  while (fd === null) {
    try {
      fd = fs.openSync(lockFile, 'wx', 0o600);
      try {
        fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }) + '\n', 'utf8');
        try { fs.fsyncSync(fd); } catch { /* best effort */ }
      } catch { /* lock content is diagnostic only */ }
    } catch (error: any) {
      if (error?.code !== 'EEXIST') throw error;
      const now = Date.now();
      if (isStaleLock(lockFile, staleMs, now)) {
        try { fs.unlinkSync(lockFile); } catch { /* someone else won */ }
        continue;
      }
      if (now >= deadline) throw new LockTimeoutError(`could not acquire lock ${lockFile} within ${timeoutMs}ms`);
      sleepSync(Math.max(1, retryMs));
    }
  }
  try {
    return fn();
  } finally {
    try { fs.closeSync(fd); } catch { /* ignore */ }
    try { fs.unlinkSync(lockFile); } catch { /* already gone */ }
  }
}

/** Convenience: lock + atomic JSON write (no read-modify-write). */
export function writeLockedJson(file: string, value: unknown, opts: AtomicWriteOptions & LockOptions = {}): void {
  withFileLock(`${file}.lock`, () => atomicWriteJson(file, value, opts), opts);
}
