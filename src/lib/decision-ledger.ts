/**
 * decision-ledger.ts — v0.1.51: append-only, hash-chained decision ledger.
 *
 * Every routing / policy / BURN decision can be recorded as one JSONL line
 * in ~/.olympus/decision-ledger.jsonl:
 *   { schema, seq, ts, kind, god, phase, strategy, chosen, blocked, reason,
 *     degradation, evidenceTags, prevHash, hash }
 *
 * The hash chains prevHash + canonical(entry without hash), so editing,
 * deleting or reordering a line breaks verification at a named seq. Writes
 * happen under withFileLock and mode 0600; the ledger never stores prompts,
 * credentials, tokens, or provider keys.
 *
 * Server-only (fs); pure verification/canonical helpers are exported for tests.
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { withFileLock } from './atomic-json';

export const DECISION_LEDGER_SCHEMA = 'olympus.decision-ledger/1';
export type DecisionKind = 'router' | 'broker' | 'burn' | 'policy' | 'odometer' | 'gate';

/** Fail closed when the stored ledger is corrupt in the MIDDLE of the chain. */
export class DecisionLedgerCorruptError extends Error {
  readonly code = 'DECISION_LEDGER_CORRUPT';
  constructor(message: string) {
    super(message);
    this.name = 'DecisionLedgerCorruptError';
  }
}

export interface DecisionDegradation {
  from: string | null;
  to: string;
  reason: string;
  avoidedCostUsd: number | null;
  tag: 'DESIGN-MATH';
}

export interface DecisionInput {
  kind: DecisionKind;
  god?: string | null;
  phase?: string | null;
  strategy?: string | null;
  chosen?: string | null;
  blocked?: boolean;
  reason: string;
  degradation?: DecisionDegradation | null;
  evidenceTags?: string[];
}

export interface DecisionEntry {
  schema: typeof DECISION_LEDGER_SCHEMA;
  seq: number;
  ts: string;
  kind: DecisionKind;
  god: string | null;
  phase: string | null;
  strategy: string | null;
  chosen: string | null;
  blocked: boolean;
  reason: string;
  degradation: DecisionDegradation | null;
  evidenceTags: string[];
  prevHash: string;
  hash: string;
}

export interface DecisionLedgerRead {
  schema: typeof DECISION_LEDGER_SCHEMA;
  count: number;
  invalidLines: number;
  chainValid: boolean;
  brokenSeq: number | null;
  chainReason: string | null;
  tailHash: string;
  entries: DecisionEntry[];
}

export interface DecisionAppendOptions {
  home?: string;
  file?: string;
  now?: number;
}

function homeDir(home?: string): string {
  return home || process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}

export function decisionLedgerFile(home?: string): string {
  return path.join(homeDir(home), 'decision-ledger.jsonl');
}

/** Deterministic JSON with sorted object keys (arrays preserve order). */
export function canonicalDecisionJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalDecisionJson(v)).join(',')}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj).sort().map((k) => `${JSON.stringify(k)}:${canonicalDecisionJson(obj[k])}`).join(',')}}`;
}

function sha256Hex(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

const KINDS = new Set<DecisionKind>(['router', 'broker', 'burn', 'policy', 'odometer', 'gate']);

function cleanString(value: unknown, max = 300): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function normalizeDegradation(value: unknown): DecisionDegradation | null {
  if (!value || typeof value !== 'object') return null;
  const d = value as any;
  const to = cleanString(d.to, 200);
  const reason = cleanString(d.reason, 240);
  if (!to || !reason) return null;
  return {
    from: cleanString(d.from, 200),
    to,
    reason,
    avoidedCostUsd: typeof d.avoidedCostUsd === 'number' && Number.isFinite(d.avoidedCostUsd) ? d.avoidedCostUsd : null,
    tag: 'DESIGN-MATH',
  };
}

/** The exact body covered by the hash (no `hash`, no volatile extras). */
export function decisionBody(entry: Omit<DecisionEntry, 'hash'> | DecisionEntry): Omit<DecisionEntry, 'hash'> {
  return {
    schema: DECISION_LEDGER_SCHEMA,
    seq: entry.seq,
    ts: entry.ts,
    kind: entry.kind,
    god: entry.god ?? null,
    phase: entry.phase ?? null,
    strategy: entry.strategy ?? null,
    chosen: entry.chosen ?? null,
    blocked: entry.blocked === true,
    reason: String(entry.reason ?? '').slice(0, 400),
    degradation: normalizeDegradation(entry.degradation),
    evidenceTags: Array.isArray(entry.evidenceTags) ? entry.evidenceTags.map(String).slice(0, 12) : [],
    prevHash: String(entry.prevHash ?? ''),
  };
}

export function hashDecisionEntry(entry: Omit<DecisionEntry, 'hash'> | DecisionEntry, prevHash?: string): string {
  const body = decisionBody({ ...entry, prevHash: prevHash ?? (entry as any).prevHash ?? '' });
  return sha256Hex(`${body.prevHash}\n${canonicalDecisionJson(body)}`);
}

export function normalizeDecisionInput(input: DecisionInput): DecisionInput {
  const kind: DecisionKind = KINDS.has(input?.kind) ? input.kind : 'policy';
  return {
    kind,
    god: cleanString(input?.god, 80),
    phase: cleanString(input?.phase, 40),
    strategy: cleanString(input?.strategy, 80),
    chosen: cleanString(input?.chosen, 200),
    blocked: input?.blocked === true,
    reason: cleanString(input?.reason, 400) ?? 'unspecified',
    degradation: normalizeDegradation(input?.degradation),
    evidenceTags: Array.isArray(input?.evidenceTags) ? [...new Set(input.evidenceTags.map(String).filter(Boolean))].slice(0, 12) : [],
  };
}

function normalizeEntryForVerify(raw: any): { entry: Omit<DecisionEntry, 'hash'>; hash: string; ok: boolean } | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const seq = raw.seq;
  if (raw.schema !== DECISION_LEDGER_SCHEMA) return null;
  const ts = raw.ts;
  const kind = raw.kind;
  const hash = raw.hash;
  if (!Number.isInteger(seq) || seq < 1) return null;
  if (typeof ts !== 'string' || !Number.isFinite(Date.parse(ts))) return null;
  if (!KINDS.has(kind)) return null;
  if (typeof hash !== 'string' || !/^[0-9a-f]{64}$/.test(hash)) return null;
  if (typeof raw.prevHash !== 'string') return null;
  const entry: Omit<DecisionEntry, 'hash'> = {
    schema: DECISION_LEDGER_SCHEMA,
    seq,
    ts,
    kind,
    god: raw.god ?? null,
    phase: raw.phase ?? null,
    strategy: raw.strategy ?? null,
    chosen: raw.chosen ?? null,
    blocked: raw.blocked === true,
    reason: String(raw.reason ?? ''),
    degradation: normalizeDegradation(raw.degradation),
    evidenceTags: Array.isArray(raw.evidenceTags) ? raw.evidenceTags.map(String) : [],
    prevHash: raw.prevHash,
  };
  if (canonicalDecisionJson(raw) !== canonicalDecisionJson({ ...decisionBody(entry), hash })) return null;
  return { entry, hash, ok: true };
}

/** Verify ordering, prevHash linkage and each entry hash. Pure. */
export function verifyDecisionChain(entries: DecisionEntry[]): { valid: boolean; brokenSeq: number | null; reason: string | null; tailHash: string } {
  let prevHash = '';
  let expectedSeq = 1;
  for (const raw of entries ?? []) {
    const normalized = normalizeEntryForVerify(raw);
    if (!normalized) {
      return { valid: false, brokenSeq: expectedSeq, reason: 'malformed-entry', tailHash: prevHash };
    }
    const { entry, hash } = normalized;
    if (entry.seq !== expectedSeq) {
      return { valid: false, brokenSeq: expectedSeq, reason: `seq-out-of-order: got ${entry.seq}`, tailHash: prevHash };
    }
    if (entry.prevHash !== prevHash) {
      return { valid: false, brokenSeq: entry.seq, reason: 'prev-hash-mismatch', tailHash: prevHash };
    }
    const expected = hashDecisionEntry(entry, prevHash);
    if (hash !== expected) {
      return { valid: false, brokenSeq: entry.seq, reason: 'hash-mismatch', tailHash: prevHash };
    }
    prevHash = hash;
    expectedSeq += 1;
  }
  return { valid: true, brokenSeq: null, reason: null, tailHash: prevHash };
}

function readLedgerText(file: string): string {
  try { return fs.readFileSync(file, 'utf8'); } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return '';
    throw e;
  }
}

function readValidLines(file: string): { entries: DecisionEntry[]; invalidLines: number; totalLines: number } {
  const entries: DecisionEntry[] = [];
  let invalidLines = 0;
  let totalLines = 0;
  const raw = readLedgerText(file);
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue;
    totalLines++;
    try {
      const parsed = JSON.parse(line);
      const n = normalizeEntryForVerify(parsed);
      if (!n) invalidLines++;
      else entries.push({ ...n.entry, hash: n.hash });
    } catch {
      invalidLines++;
    }
  }
  return { entries, invalidLines, totalLines };
}

interface LedgerAppendScan {
  prev: DecisionEntry | null;
  /** Byte offset to truncate a torn/invalid TAIL, or null when healthy. */
  truncateAt: number | null;
  /** True when the last valid line is missing its newline terminator. */
  needsSeparator: boolean;
}

/**
 * Scan the stored lines for append. A crash can leave a torn final line; that
 * tail is removed before the next append (the audit's residual MED). A bad
 * line BEFORE a later valid line is real corruption and fails closed — never
 * silently re-chain a ledger that an editor or attacker broke.
 */
function scanForAppend(raw: string): LedgerAppendScan {
  if (!raw) return { prev: null, truncateAt: null, needsSeparator: false };
  let offset = 0;
  let prev: DecisionEntry | null = null;
  const segments = raw.split(/(?<=\n)/);
  for (const segment of segments) {
    const start = offset;
    offset += segment.length;
    const hasNewline = segment.endsWith('\n');
    const line = hasNewline ? segment.slice(0, -1) : segment;
    if (!line.trim()) continue;
    let valid: { entry: DecisionEntry } | null = null;
    try {
      const parsed = JSON.parse(line);
      const normalized = normalizeEntryForVerify(parsed);
      if (normalized) valid = { entry: { ...normalized.entry, hash: normalized.hash } };
    } catch {
      // The writer emits JSON objects. Never discard a complete record,
      // terminated garbage, or any part of a broken prefix.
      if (!hasNewline && line.startsWith('{') && !line.trimEnd().endsWith('}')) {
        return { prev, truncateAt: Buffer.byteLength(raw.slice(0, start)), needsSeparator: false };
      }
    }
    if (!valid) {
      throw new DecisionLedgerCorruptError(`invalid decision ledger record at offset ${start}`);
    }
    const entry = valid.entry;
    const expectedSeq = (prev?.seq ?? 0) + 1;
    const prevHash = prev?.hash ?? '';
    if (entry.seq !== expectedSeq || entry.prevHash !== prevHash) {
      throw new DecisionLedgerCorruptError(`decision ledger chain is broken at seq ${entry.seq}`);
    }
    if (hashDecisionEntry(entry, prevHash) !== entry.hash) {
      throw new DecisionLedgerCorruptError(`decision ledger hash mismatch at seq ${entry.seq}`);
    }
    prev = entry;
  }
  return { prev, truncateAt: null, needsSeparator: !raw.endsWith('\n') };
}

/** Append one entry under lock; hash chains to the last valid stored line. */
export function appendDecision(input: DecisionInput, opts: DecisionAppendOptions = {}): DecisionEntry {
  const file = opts.file || decisionLedgerFile(opts.home);
  const now = typeof opts.now === 'number' && Number.isFinite(opts.now) ? opts.now : Date.now();
  const normalized = normalizeDecisionInput(input);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  return withFileLock(`${file}.lock`, () => {
    let prevEntry: DecisionEntry | null = null;
    let needsSeparator = false;
    const raw = readLedgerText(file);
    if (raw) {
      const scan = scanForAppend(raw);
      prevEntry = scan.prev;
      needsSeparator = scan.needsSeparator;
      if (scan.truncateAt !== null) {
        fs.truncateSync(file, scan.truncateAt);
        try {
          const fd = fs.openSync(file, 'r+');
          try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
        } catch { /* best effort */ }
      }
    }
    const prevHash = prevEntry?.hash ?? '';
    const seq = (prevEntry?.seq ?? 0) + 1;
    const body = decisionBody({
      schema: DECISION_LEDGER_SCHEMA,
      seq,
      ts: new Date(now).toISOString(),
      kind: normalized.kind,
      god: normalized.god ?? null,
      phase: normalized.phase ?? null,
      strategy: normalized.strategy ?? null,
      chosen: normalized.chosen ?? null,
      blocked: normalized.blocked === true,
      reason: normalized.reason,
      degradation: normalized.degradation ?? null,
      evidenceTags: normalized.evidenceTags ?? [],
      prevHash,
    });
    const hash = hashDecisionEntry(body, prevHash);
    const entry: DecisionEntry = { ...body, hash };
    fs.appendFileSync(file, `${needsSeparator ? '\n' : ''}${JSON.stringify(entry)}\n`, { encoding: 'utf8', mode: 0o600 });
    try { fs.chmodSync(file, 0o600); } catch { /* Windows */ }
    return entry;
  });
}

/** Read + verify the ledger. `limit` caps the returned entries, not the chain check. */
export function readDecisionLedger(opts: { home?: string; file?: string; limit?: number } = {}): DecisionLedgerRead {
  const file = opts.file || decisionLedgerFile(opts.home);
  const { entries, invalidLines } = readValidLines(file);
  const chain = verifyDecisionChain(entries);
  const limitRaw = Number(opts.limit);
  const limit = Number.isFinite(limitRaw) && limitRaw >= 1 ? Math.min(1000, Math.floor(limitRaw)) : 100;
  return {
    schema: DECISION_LEDGER_SCHEMA,
    count: entries.length,
    invalidLines,
    chainValid: chain.valid && invalidLines === 0,
    brokenSeq: chain.brokenSeq,
    chainReason: chain.valid && invalidLines === 0 ? null : (chain.reason ?? 'invalid-line'),
    tailHash: chain.tailHash,
    entries: entries.slice(-limit),
  };
}

/** Convert a RouteDecision into a ledger input (only safe fields). */
export function routerDecisionLedgerInput(decision: any): DecisionInput {
  const degradation = decision?.degradation
    ? normalizeDegradation(decision.degradation)
    : null;
  return {
    kind: 'router',
    god: typeof decision?.god === 'string' ? decision.god : null,
    phase: typeof decision?.phase === 'string' ? decision.phase : null,
    strategy: typeof decision?.strategy === 'string' ? decision.strategy : null,
    chosen: typeof decision?.chosen === 'string' ? decision.chosen : null,
    blocked: decision?.blocked === true,
    reason: typeof decision?.reason === 'string' ? decision.reason : 'unspecified',
    degradation,
    evidenceTags: Array.isArray(decision?.evidenceTags) ? decision.evidenceTags : [],
  };
}
