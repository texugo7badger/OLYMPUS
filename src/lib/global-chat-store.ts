/**
 * global-chat-store.ts — v0.2.2: local persistence for Apollo Global chat.
 * Stored at ~/.olympus/global-chat.json (0600), bounded to the last 60 rows.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface GlobalChatRow {
  role: 'user' | 'apollo'; text: string; ts: string; targets?: string[]; queued?: string[];
  id?: string;
  conversationId?: string;
  status?: 'queued' | 'running' | 'answered' | 'blocked' | 'interrupted' | 'attention';
}

// Next loads the chat and state routes as separate bundles on the same server.
const key = Symbol.for('olympus.global.active');
export const activeGlobalTurns: Set<string> = ((globalThis as any)[key] ??= new Set<string>());

function file(): string {
  const home = process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
  return path.join(home, 'global-chat.json');
}

export function readGlobalChat(): GlobalChatRow[] {
  try {
    const raw = JSON.parse(fs.readFileSync(file(), 'utf-8'));
    if (!Array.isArray(raw?.messages)) throw new Error('Invalid Global history');
    return raw.messages.slice(-60).map((row: GlobalChatRow) =>
      row.id && (row.status === 'running' || row.status === 'queued') && !activeGlobalTurns.has(row.id)
        ? { ...row, status: 'interrupted', text: `${row.text}\nInterrupted. Check the project before resending.` }
        : row);
  } catch (error: any) {
    if (error?.code === 'ENOENT') return [];
    throw error;
  }
}

function save(next: GlobalChatRow[]): GlobalChatRow[] {
  const target = file();
  fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
  const tmp = `${target}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ messages: next }, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, target);
  return next;
}

export function appendGlobalChat(rows: GlobalChatRow[]): GlobalChatRow[] {
  return save([...readGlobalChat(), ...rows].slice(-60));
}

export function updateGlobalTurn(id: string, status: GlobalChatRow['status'], text: string) {
  const rows = readGlobalChat();
  const turn = rows.find(row => row.id === id);
  if (!turn) throw new Error('Global turn missing');
  Object.assign(turn, { status, text });
  save(rows);
}

export function clearGlobalChat(): void {
  fs.rmSync(file(), { force: true });
}
