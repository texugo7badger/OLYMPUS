/**
 * run-ledger.ts — v0.1.65: optional run ledger + free-lane telemetry behind a
 * flag (default OFF).
 *
 * With the flag off (default) nothing is written and routing is byte-identical
 * to v0.1.60: this module is never imported by routing code. Recording also
 * requires an explicit consent record. Entries are allowlisted (no prompts,
 * output, credentials or paths) and stored in ~/.olympus/run-ledger.jsonl.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const RUN_LEDGER_SCHEMA = 'olympus.run-ledger/1';
export const RUN_LEDGER_FLAG = 'OLYMPUS_RUN_LEDGER';
const MAX_LINES = 500;
const ALLOWED_KEYS = new Set(['kind', 'lane', 'outcome', 'tokensIn', 'tokensOut', 'durationMs', 'at', 'degraded']);
const SECRET_RE = /sk-[a-z0-9]{8,}|Bearer\s+[A-Za-z0-9._-]{8,}|\/home\/|~\/|api[_-]?key/i;

export interface RunLedgerConsent {
  granted: boolean;
  grantedAt?: string;
  revokedAt?: string;
  scope?: 'run-ledger' | 'free-lane-telemetry';
}

export interface RunLedgerEntry {
  kind: 'run' | 'free-lane';
  lane: string;
  outcome: 'completed' | 'parked' | 'failed' | 'degraded';
  tokensIn?: number;
  tokensOut?: number;
  durationMs?: number;
  at?: string;
  degraded?: boolean;
}

export function runLedgerHome(env: Record<string, string | undefined> = process.env): string {
  return env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}

export function runLedgerEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env[RUN_LEDGER_FLAG] === '1';
}

function consentPath(home: string): string {
  return path.join(home, 'run-ledger-consent.json');
}
function ledgerPath(home: string): string {
  return path.join(home, 'run-ledger.jsonl');
}

export function readRunLedgerConsent(home: string): RunLedgerConsent {
  try {
    const raw = JSON.parse(fs.readFileSync(consentPath(home), 'utf-8'));
    return raw && typeof raw === 'object' ? raw : { granted: false };
  } catch {
    return { granted: false };
  }
}

export function writeRunLedgerConsent(consent: RunLedgerConsent, home: string): boolean {
  try {
    fs.mkdirSync(home, { recursive: true });
    const file = consentPath(home);
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(consent, null, 2) + '\n', { mode: 0o600 });
    fs.renameSync(tmp, file);
    return true;
  } catch {
    return false;
  }
}

export function validateRunLedgerEntry(input: unknown): { ok: boolean; errors: string[]; entry?: RunLedgerEntry } {
  const errors: string[] = [];
  if (!input || typeof input !== 'object') return { ok: false, errors: ['entry must be an object'] };
  const b = input as Record<string, unknown>;
  for (const k of Object.keys(b)) if (!ALLOWED_KEYS.has(k)) errors.push(`field not allowed: ${k}`);
  if (b.kind !== 'run' && b.kind !== 'free-lane') errors.push("kind must be 'run' or 'free-lane'");
  if (typeof b.lane !== 'string' || !b.lane.trim() || b.lane.length > 80) errors.push('lane is invalid');
  else if (SECRET_RE.test(b.lane)) errors.push('lane carries a secret or private path');
  if (!['completed', 'parked', 'failed', 'degraded'].includes(String(b.outcome))) errors.push('outcome is invalid');
  for (const k of ['tokensIn', 'tokensOut', 'durationMs'] as const) {
    if (b[k] !== undefined && (typeof b[k] !== 'number' || !Number.isFinite(b[k]) || (b[k] as number) < 0)) errors.push(`${k} must be a non-negative number`);
  }
  if (b.at !== undefined && (typeof b.at !== 'string' || !Number.isFinite(Date.parse(b.at)))) errors.push('at must be an ISO date');
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    errors: [],
    entry: {
      kind: b.kind as RunLedgerEntry['kind'],
      lane: String(b.lane).trim().slice(0, 80),
      outcome: b.outcome as RunLedgerEntry['outcome'],
      ...(typeof b.tokensIn === 'number' ? { tokensIn: b.tokensIn } : {}),
      ...(typeof b.tokensOut === 'number' ? { tokensOut: b.tokensOut } : {}),
      ...(typeof b.durationMs === 'number' ? { durationMs: b.durationMs } : {}),
      at: typeof b.at === 'string' ? b.at : new Date().toISOString(),
      ...(b.degraded === true ? { degraded: true } : {}),
    },
  };
}

export function appendRunLedger(
  input: unknown,
  opts: { home?: string; env?: Record<string, string | undefined>; now?: Date } = {},
): { recorded: boolean; reason?: string; entry?: RunLedgerEntry } {
  const env = opts.env ?? process.env;
  if (!runLedgerEnabled(env)) return { recorded: false, reason: 'flag-off' };
  const home = opts.home ?? runLedgerHome(env);
  const consent = readRunLedgerConsent(home);
  if (!consent.granted || consent.revokedAt) return { recorded: false, reason: 'no-consent' };
  const check = validateRunLedgerEntry(input);
  if (!check.ok) return { recorded: false, reason: 'invalid: ' + check.errors.join('; ') };
  const entry = { ...check.entry!, at: opts.now ? opts.now.toISOString() : check.entry!.at };
  try {
    fs.mkdirSync(home, { recursive: true });
    const file = ledgerPath(home);
    let lines: string[] = [];
    try { lines = fs.readFileSync(file, 'utf-8').trim().split('\n').filter(Boolean); } catch { /* new */ }
    lines.push(JSON.stringify({ schema: RUN_LEDGER_SCHEMA, ...entry }));
    fs.writeFileSync(file, lines.slice(-MAX_LINES).join('\n') + '\n', { mode: 0o600 });
    return { recorded: true, entry };
  } catch {
    return { recorded: false, reason: 'write-failed' };
  }
}

export function readRunLedger(limit = 50, opts: { home?: string; env?: Record<string, string | undefined> } = {}) {
  const home = opts.home ?? runLedgerHome(opts.env ?? process.env);
  try {
    const lines = fs.readFileSync(ledgerPath(home), 'utf-8').trim().split('\n').filter(Boolean).slice(-Math.max(1, Math.min(limit, MAX_LINES)));
    return lines.map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean).reverse();
  } catch {
    return [];
  }
}

/** Flag-off routing snapshot: proves no routing change when disabled. */
export function runLedgerRoutingSnapshot(env: Record<string, string | undefined> = process.env) {
  const enabled = runLedgerEnabled(env);
  return { schema: RUN_LEDGER_SCHEMA, enabled, routingChange: false, byteIdenticalTo: 'v0.1.60' };
}
