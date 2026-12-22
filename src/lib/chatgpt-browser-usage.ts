/**
 * chatgpt-browser-usage.ts — v0.2.10: browser-measured ChatGPT 5h/month
 * limits. The user's authenticated ChatGPT page is read in the webview; only
 * percentages are stored, with provenance and freshness. When the official
 * usage endpoint is unavailable this anchor is the fallback quota evidence.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseChatGptUsageText, type ChatGptUsageReading } from './chatgpt-usage-read';

export interface ChatGptBrowserUsage extends ChatGptUsageReading {
  version: 1;
  capturedAt: string;
  source: 'browser';
}

export const CHATGPT_BROWSER_MAX_AGE_MS = 10 * 60_000;
export const CHATGPT_BROWSER_FILE = 'chatgpt-browser-usage.json';

function home(): string {
  return process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}
export function chatGptBrowserUsagePath(): string {
  return path.join(home(), CHATGPT_BROWSER_FILE);
}

function pct(value: unknown): number | undefined {
  const n = Number(value);
  if (!Number.isFinite(n)) return undefined;
  return Math.max(0, Math.min(100, Math.round(n)));
}

export function normalizeChatGptBrowserUsage(input: unknown, now = Date.now()): ChatGptBrowserUsage | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Record<string, unknown>;
  const reading: ChatGptUsageReading = {};
  let h5Used = pct(raw.h5UsedPct);
  let h5Rem = pct(raw.h5RemainingPct);
  let monthUsed = pct(raw.monthlyUsedPct);
  let monthRem = pct(raw.monthlyRemainingPct);
  if (h5Used == null && h5Rem != null) h5Used = 100 - h5Rem;
  if (h5Rem == null && h5Used != null) h5Rem = 100 - h5Used;
  if (monthUsed == null && monthRem != null) monthUsed = 100 - monthRem;
  if (monthRem == null && monthUsed != null) monthRem = 100 - monthUsed;
  if (h5Used != null) reading.h5UsedPct = h5Used;
  if (h5Rem != null) reading.h5RemainingPct = h5Rem;
  if (monthUsed != null) reading.monthlyUsedPct = monthUsed;
  if (monthRem != null) reading.monthlyRemainingPct = monthRem;
  if (reading.h5UsedPct == null && reading.monthlyUsedPct == null) return null;
  const at = Date.parse(String(raw.capturedAt ?? ''));
  const capturedAt = new Date(Number.isFinite(at) && at <= now + 60_000 ? at : now).toISOString();
  const plan = typeof raw.plan === 'string' && raw.plan.trim() ? raw.plan.trim().slice(0, 40) : undefined;
  return { version: 1, capturedAt, source: 'browser', ...reading, ...(plan ? { plan } : {}) };
}

export function writeChatGptBrowserUsage(input: unknown, now = Date.now()): ChatGptBrowserUsage | null {
  const anchor = normalizeChatGptBrowserUsage(input, now);
  if (!anchor) return null;
  try {
    const file = chatGptBrowserUsagePath();
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(anchor, null, 2) + '\n', { mode: 0o600 });
    fs.renameSync(tmp, file);
    try { fs.chmodSync(file, 0o600); } catch { /* best effort */ }
    return anchor;
  } catch { return null; }
}

export function writeChatGptBrowserText(text: string, now = Date.now()): ChatGptBrowserUsage | null {
  const parsed = parseChatGptUsageText(text);
  if (!parsed) return null;
  return writeChatGptBrowserUsage({ ...parsed, capturedAt: new Date(now).toISOString() }, now);
}

export function readChatGptBrowserUsage(): ChatGptBrowserUsage | null {
  try {
    return normalizeChatGptBrowserUsage(JSON.parse(fs.readFileSync(chatGptBrowserUsagePath(), 'utf-8')));
  } catch { return null; }
}

export function assessChatGptBrowserUsage(
  usage: ChatGptBrowserUsage | null,
  now = Date.now(),
  maxAgeMs = CHATGPT_BROWSER_MAX_AGE_MS,
): { state: 'available' | 'exhausted' | 'unknown'; reason: string; checkedAt: string | null } {
  if (!usage) return { state: 'unknown', reason: 'browser-usage-missing', checkedAt: null };
  const at = Date.parse(usage.capturedAt);
  if (!Number.isFinite(at) || now - at > maxAgeMs || at > now + 60_000) {
    return { state: 'unknown', reason: 'browser-usage-stale', checkedAt: usage.capturedAt };
  }
  for (const [id, used, remaining] of [
    ['h5', usage.h5UsedPct, usage.h5RemainingPct],
    ['monthly', usage.monthlyUsedPct, usage.monthlyRemainingPct],
  ] as const) {
    if (remaining == null && used == null) return { state: 'unknown', reason: `browser-window-${id}-unknown`, checkedAt: usage.capturedAt };
    if ((remaining != null && remaining <= 0) || (used != null && used >= 100)) {
      return { state: 'exhausted', reason: `browser-window-${id}-exhausted`, checkedAt: usage.capturedAt };
    }
  }
  return { state: 'available', reason: 'browser-usage-fresh', checkedAt: usage.capturedAt };
}
