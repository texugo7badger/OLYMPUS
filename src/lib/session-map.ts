/**
 * session-map.ts — v0.1.40: conversation → session is PER PROJECT.
 *
 * The v0.1.39 map was ONE global file (`~/.olympus/opencode-sessions.json`)
 * keyed only by conversationId. Two failures followed:
 *   - two project tabs sharing a conversationId (the legacy migration copied
 *     it) wrote into whichever session the map pointed at last — the AIME /
 *     7badger / subalchemy cross-talk;
 *   - the app chat serve and every lane warm serve wrote the SAME file with
 *     load→save and no lock, so the last writer erased the others. The live
 *     map held 3 of 40 chat conversations, and a missing entry made the next
 *     turn create a brand-new session (the "other projects run without
 *     context" symptom).
 *
 * This module stores one file per project (`~/.olympus/sessions/<slug>.json`),
 * merges on save under a cross-process lock, writes atomically and migrates
 * only records whose `project` matches. A record without a project is never
 * adopted by a project file: a clean context beats a contaminated one.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface SessionRecord {
  sessionId: string;
  createdAt: string;
  lastUsedAt: string;
  project?: string | null;
  /** The serve port that last used the session; a port change triggers a
   *  one-time existence probe before reuse. */
  serverPort?: number | null;
  validatedAt?: string | null;
}

export type SessionMap = Record<string, SessionRecord>;

const MAX_CONVERSATIONS = 50;
const CONVERSATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const LOCK_STALE_MS = 5_000;

export function olympusHome(): string {
  return process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}

export function legacyMapFile(): string {
  return path.join(olympusHome(), 'opencode-sessions.json');
}

export function projectMapFile(project?: string | null): string {
  const safe = String(project || '_global').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').slice(0, 64) || '_global';
  return path.join(olympusHome(), 'sessions', `${safe}.json`);
}

function readJson(file: string): SessionMap {
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf-8'));
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as SessionMap : {};
  } catch {
    return {};
  }
}

function prune(map: SessionMap): SessionMap {
  const now = Date.now();
  return Object.fromEntries(Object.entries(map)
    .filter(([, v]) => {
      if (!v?.sessionId) return false;
      const at = Date.parse(v.lastUsedAt || v.createdAt || '');
      return Number.isFinite(at) && now - at < CONVERSATION_TTL_MS;
    })
    .sort((a, b) => Date.parse(b[1].lastUsedAt || '') - Date.parse(a[1].lastUsedAt || ''))
    .slice(0, MAX_CONVERSATIONS));
}

function sleepSync(ms: number): void {
  try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch { /* fallback: no wait */ }
}

/** Cross-process lock; atomic create is the mutex. A crashed holder is
 *  reclaimed after 5s so a dead turn can never wedge the map forever. */
function withLock<T>(file: string, fn: () => T): T {
  const lock = `${file}.lock`;
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  let fd: number | null = null;
  for (let i = 0; i < 80; i++) {
    try {
      fd = fs.openSync(lock, 'wx', 0o600);
      break;
    } catch (err: any) {
      if (err?.code !== 'EEXIST') break;
      try {
        const st = fs.statSync(lock);
        if (Date.now() - st.mtimeMs > LOCK_STALE_MS) fs.unlinkSync(lock);
      } catch { /* raced */ }
      sleepSync(15);
    }
  }
  try {
    return fn();
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch { /* gone */ }
      try { fs.unlinkSync(lock); } catch { /* gone */ }
    }
  }
}

function atomicWrite(file: string, map: SessionMap): void {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.tmp-${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
  fs.writeFileSync(tmp, JSON.stringify(map, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
}

/** v0.1.39 records whose project matches this file. Never adopt an unknown
 *  project: the whole point is to stop cross-project inheritance. */
function migrateLegacy(project: string | null): SessionMap {
  const legacy = readJson(legacyMapFile());
  const wanted = project || null;
  const migrated: SessionMap = {};
  for (const [conv, rec] of Object.entries(legacy)) {
    if (!rec?.sessionId) continue;
    const recProject = rec.project || null;
    if (wanted === null ? recProject === null : recProject === wanted) {
      migrated[conv] = { ...rec, project: wanted };
    }
  }
  return migrated;
}

export function loadProjectSessions(project?: string | null): SessionMap {
  const file = projectMapFile(project);
  if (!fs.existsSync(file)) {
    const migrated = prune(migrateLegacy(project || null));
    if (Object.keys(migrated).length) {
      try { atomicWrite(file, migrated); } catch { /* read-only home */ }
    }
    return migrated;
  }
  return prune(readJson(file));
}

/** Merge-on-save: a concurrent writer's new entries survive instead of being
 *  erased by this process's stale copy. */
export function saveProjectSessions(project: string | null | undefined, incoming: SessionMap): void {
  const file = projectMapFile(project);
  withLock(file, () => {
    const disk = fs.existsSync(file) ? readJson(file) : migrateLegacy(project || null);
    atomicWrite(file, prune({ ...disk, ...incoming }));
  });
}

export function forgetProjectConversation(project: string | null | undefined, conversationId: string): boolean {
  if (!conversationId) return false;
  const file = projectMapFile(project);
  let forgotten = false;
  withLock(file, () => {
    const map = fs.existsSync(file) ? readJson(file) : migrateLegacy(project || null);
    if (conversationId in map) {
      delete map[conversationId];
      atomicWrite(file, map);
      forgotten = true;
    }
  });
  return forgotten;
}

export function conversationProjectMismatch(rec: SessionRecord | undefined, project: string | null | undefined): boolean {
  if (!rec || !project) return false;
  return Boolean(rec.project && rec.project !== project);
}
