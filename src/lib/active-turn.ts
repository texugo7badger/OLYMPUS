/**
 * active-turn.ts — v0.1.14: one durable marker for an in-flight Apollo turn.
 *
 * The watchdog used to see a busy Next.js as "silent" and respawn it while a
 * planning turn was active. The renderer and Electron both need the same
 * process-independent truth, so the session layer writes this small marker on
 * the first active run, heartbeats it, and removes it when the last run ends.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface ActiveTurn {
  id: string;
  god?: string;
  sessionId?: string;
  startedAt: string;
}

interface ActiveTurnFile {
  version: 1;
  count: number;
  startedAt: string;
  updatedAt: string;
  turns: ActiveTurn[];
}

const TTL_MS = 120_000;

function home(): string {
  return process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}
export function activeTurnPath(): string { return path.join(home(), 'active-turn.json'); }

function readRaw(): ActiveTurnFile | null {
  try {
    const d = JSON.parse(fs.readFileSync(activeTurnPath(), 'utf-8'));
    if (!d || d.version !== 1 || !Array.isArray(d.turns)) return null;
    return d;
  } catch { return null; }
}

function write(file: ActiveTurnFile): void {
  try {
    fs.mkdirSync(path.dirname(activeTurnPath()), { recursive: true });
    const tmp = `${activeTurnPath()}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(file), { mode: 0o600 });
    fs.renameSync(tmp, activeTurnPath());
  } catch { /* the marker is best effort; never block a turn */ }
}

export function beginActiveTurn(turn: ActiveTurn): void {
  const now = new Date().toISOString();
  const prev = readActiveTurn();
  const turns = (prev?.turns ?? []).filter((t) => t.id !== turn.id);
  turns.push({ ...turn, startedAt: turn.startedAt || now });
  write({ version: 1, count: turns.length, startedAt: prev?.startedAt || now, updatedAt: now, turns });
}

export function endActiveTurn(id: string): void {
  const prev = readRaw();
  if (!prev) return;
  const turns = prev.turns.filter((t) => t.id !== id);
  const now = new Date().toISOString();
  if (turns.length === 0) {
    try { fs.unlinkSync(activeTurnPath()); } catch { /* already gone */ }
    return;
  }
  write({ version: 1, count: turns.length, startedAt: prev.startedAt, updatedAt: now, turns });
}

export function heartbeatActiveTurns(): void {
  const prev = readActiveTurn();
  if (!prev || prev.turns.length === 0) return;
  write({ ...prev, count: prev.turns.length, updatedAt: new Date().toISOString() });
}

/** A marker older than TTL is a dead process's residue, not a live turn. */
export function readActiveTurn(now = Date.now(), ttlMs = TTL_MS): ActiveTurnFile | null {
  const d = readRaw();
  if (!d || d.count <= 0) return null;
  const at = Date.parse(d.updatedAt);
  if (!Number.isFinite(at) || now - at > ttlMs) return null;
  return d;
}

export function hasActiveTurn(now = Date.now(), ttlMs = TTL_MS): boolean {
  return readActiveTurn(now, ttlMs) !== null;
}
