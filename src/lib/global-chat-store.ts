/**
 * global-chat-store.ts — v0.2.2: local persistence for Apollo Global chat.
 * Stored at ~/.olympus/global-chat.json (0600), bounded to the last 60 rows.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface GlobalChatRow { role: 'user' | 'apollo'; text: string; ts: string; targets?: string[]; queued?: string[] }

function file(): string {
  const home = process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
  return path.join(home, 'global-chat.json');
}

export function readGlobalChat(): GlobalChatRow[] {
  try {
    const raw = JSON.parse(fs.readFileSync(file(), 'utf-8'));
    return Array.isArray(raw?.messages) ? raw.messages.slice(-60) : [];
  } catch { return []; }
}

export function appendGlobalChat(rows: GlobalChatRow[]): GlobalChatRow[] {
  const next = [...readGlobalChat(), ...rows].slice(-60);
  try {
    const target = file();
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const tmp = `${target}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ messages: next }, null, 2) + '\n', { mode: 0o600 });
    fs.renameSync(tmp, target);
  } catch { /* best-effort persistence */ }
  return next;
}

export function clearGlobalChat(): void {
  try { fs.unlinkSync(file()); } catch { /* already gone */ }
}
