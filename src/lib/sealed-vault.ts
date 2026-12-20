/**
 * sealed-vault.ts — v0.1.85: sealed vault — per-category compression,
 * verify-before-discard, memory fallback, encrypted export/import.
 *
 * The sealed vault keeps brain/vault categories bounded without losing data:
 *   1. per-category compression ranks entries (confidence × recency × hits)
 *      and keeps the top slice per category;
 *   2. verify-before-discard — an entry is only pruned after its archived copy
 *      passes a checksum verification; any archive failure keeps the entry;
 *   3. memory fallback — if persistent storage is unavailable, the sealed
 *      snapshot stays in memory instead of failing the operation;
 *   4. export/import — the whole vault is exported as a sealed AES-256-GCM
 *      envelope (scrypt-derived key) with schema + checksum, and imported
 *      only after authentication + integrity verification.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto';

export const SEALED_VAULT_SCHEMA = 'olympus.sealed-vault/1';
export const SEALED_VAULT_CATEGORIES = ['instincts', 'knowledge', 'patterns', 'benchmarks', 'sessions'] as const;
export type VaultCategory = (typeof SEALED_VAULT_CATEGORIES)[number];

export interface VaultEntry {
  id: string;
  category: VaultCategory;
  /** 0..1 confidence/quality. */
  confidence?: number;
  /** Epoch ms of last use/update. */
  updatedAt?: number;
  hits?: number;
  body?: string;
  [key: string]: unknown;
}

export interface CategoryBudget {
  maxEntries: number;
  minConfidence?: number;
}

export const DEFAULT_BUDGETS: Record<VaultCategory, CategoryBudget> = {
  instincts: { maxEntries: 120, minConfidence: 0.35 },
  knowledge: { maxEntries: 80, minConfidence: 0.2 },
  patterns: { maxEntries: 60, minConfidence: 0.3 },
  benchmarks: { maxEntries: 40 },
  sessions: { maxEntries: 60 },
};

export function checksumOf(value: unknown): string {
  return createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex');
}

function score(entry: VaultEntry, now: number): number {
  const conf = Math.max(0, Math.min(1, Number(entry.confidence ?? 0.5)));
  const hits = Math.log1p(Math.max(0, Number(entry.hits ?? 0))) / 5;
  const ageDays = entry.updatedAt ? Math.max(0, (now - entry.updatedAt) / 86_400_000) : 30;
  const recency = 1 / (1 + ageDays / 30);
  return conf * 0.6 + Math.min(1, hits) * 0.2 + recency * 0.2;
}

export interface CompressResult {
  kept: VaultEntry[];
  pruned: VaultEntry[];
  counts: Record<VaultCategory, { before: number; kept: number; pruned: number }>;
}

/** Per-category compression: rank, filter by confidence floor, keep top N. */
export function compressVault(entries: VaultEntry[], budgets: Partial<Record<VaultCategory, CategoryBudget>> = {}, now = Date.now()): CompressResult {
  const merged: Record<VaultCategory, CategoryBudget> = { ...DEFAULT_BUDGETS, ...budgets } as any;
  const kept: VaultEntry[] = [];
  const pruned: VaultEntry[] = [];
  const counts = {} as CompressResult['counts'];
  for (const cat of SEALED_VAULT_CATEGORIES) {
    const rows = entries.filter((e) => e && e.category === cat);
    const b = merged[cat];
    const eligible = rows.filter((e) => (e.confidence ?? 1) >= (b.minConfidence ?? 0));
    const ranked = [...eligible].sort((a, c) => score(c, now) - score(a, now) || String(a.id).localeCompare(String(c.id)));
    const keep = ranked.slice(0, Math.max(0, b.maxEntries));
    const keepIds = new Set(keep.map((e) => e.id));
    const drop = rows.filter((e) => !keepIds.has(e.id));
    kept.push(...keep);
    pruned.push(...drop);
    counts[cat] = { before: rows.length, kept: keep.length, pruned: drop.length };
  }
  return { kept, pruned, counts };
}

export interface ArchiveSink {
  /** Persist archived entries; returns true only when durable + verified. */
  archive(entries: VaultEntry[], checksum: string): boolean;
  /** Read back the archived copy checksum for verification (optional). */
  verify?(checksum: string): boolean;
}

export interface DiscardResult {
  ok: boolean;
  discarded: string[];
  retained: string[];
  reason?: string;
}

/**
 * Verify-before-discard: archive the pruned entries, read back their checksum,
 * and only then drop them. If archive/verify fails, every entry is retained.
 */
export function verifyBeforeDiscard(pruned: VaultEntry[], sink: ArchiveSink): DiscardResult {
  if (pruned.length === 0) return { ok: true, discarded: [], retained: [] };
  const checksum = checksumOf(pruned.map((e) => ({ id: e.id, category: e.category, body: e.body ?? null })));
  let archived = false;
  try { archived = sink.archive(pruned, checksum) === true; } catch { archived = false; }
  if (!archived) return { ok: false, discarded: [], retained: pruned.map((e) => e.id), reason: 'archive failed — nothing discarded' };
  if (typeof sink.verify === 'function') {
    let verified = false;
    try { verified = sink.verify(checksum) === true; } catch { verified = false; }
    if (!verified) return { ok: false, discarded: [], retained: pruned.map((e) => e.id), reason: 'archive checksum verification failed — nothing discarded' };
  }
  return { ok: true, discarded: pruned.map((e) => e.id), retained: [] };
}

/** Memory fallback: write to storage; if it throws, keep the snapshot in memory. */
export interface MemoryVault {
  entries: VaultEntry[];
  persistent: boolean;
  warning?: string;
}

export function saveWithFallback(entries: VaultEntry[], write: (entries: VaultEntry[]) => void, memory: { current: VaultEntry[] | null } = { current: null }): MemoryVault {
  try {
    write(entries);
    return { entries, persistent: true };
  } catch (e: any) {
    memory.current = entries;
    return { entries, persistent: false, warning: `persistent storage unavailable (${e?.message || 'error'}); kept in memory` };
  }
}

export interface SealedEnvelope {
  schema: typeof SEALED_VAULT_SCHEMA;
  kdf: 'scrypt';
  salt: string;
  iv: string;
  tag: string;
  ciphertext: string;
  checksum: string;
  createdAt: string;
  categories: Record<string, number>;
}

function deriveKey(passphrase: string, salt: Buffer): Buffer {
  if (typeof passphrase !== 'string' || passphrase.length < 8) throw new Error('passphrase must be at least 8 characters');
  return scryptSync(passphrase, salt, 32, { N: 16384, r: 8, p: 1 });
}

export function sealVault(entries: VaultEntry[], passphrase: string, now = new Date()): SealedEnvelope {
  const plaintext = JSON.stringify({ schema: SEALED_VAULT_SCHEMA, entries });
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = deriveKey(passphrase, salt);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  const categories: Record<string, number> = {};
  for (const e of entries) categories[e.category] = (categories[e.category] || 0) + 1;
  return {
    schema: SEALED_VAULT_SCHEMA,
    kdf: 'scrypt',
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: ciphertext.toString('base64'),
    checksum: checksumOf(entries.map((e) => ({ id: e.id, category: e.category }))),
    createdAt: now.toISOString(),
    categories,
  };
}

export interface UnsealResult {
  ok: boolean;
  entries?: VaultEntry[];
  reason?: string;
}

export function unsealVault(envelope: SealedEnvelope, passphrase: string): UnsealResult {
  try {
    if (!envelope || envelope.schema !== SEALED_VAULT_SCHEMA || envelope.kdf !== 'scrypt') return { ok: false, reason: 'unsupported envelope schema' };
    const key = deriveKey(passphrase, Buffer.from(envelope.salt, 'base64'));
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(envelope.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
    const plaintext = Buffer.concat([decipher.update(Buffer.from(envelope.ciphertext, 'base64')), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(plaintext);
    if (parsed?.schema !== SEALED_VAULT_SCHEMA || !Array.isArray(parsed.entries)) return { ok: false, reason: 'invalid sealed payload' };
    const expected = checksumOf(parsed.entries.map((e: VaultEntry) => ({ id: e.id, category: e.category })));
    if (expected !== envelope.checksum) return { ok: false, reason: 'checksum mismatch after decrypt' };
    return { ok: true, entries: parsed.entries };
  } catch (e: any) {
    return { ok: false, reason: e?.message || 'could not unseal the vault' };
  }
}

export function sealedVaultConfig() {
  return {
    schema: SEALED_VAULT_SCHEMA,
    categories: [...SEALED_VAULT_CATEGORIES],
    budgets: DEFAULT_BUDGETS,
    rules: {
      compression: 'per-category ranking (confidence 60%, hits 20%, recency 20%) with a confidence floor and entry cap',
      verifyBeforeDiscard: 'archived copy checksum must verify before pruning; failure retains every entry',
      memoryFallback: 'storage failure keeps the snapshot in memory with a warning',
      exportImport: 'AES-256-GCM (scrypt 16384) envelope with schema + checksum verification on import',
    },
  };
}
