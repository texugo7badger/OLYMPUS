/**
 * community-exchange.ts — v0.1.88: community exchange via encrypted capsules.
 *
 * A community capsule is a portable, sealed unit of curated knowledge
 * (instinct, skill, knowledge doc or benchmark summary) that a user can share
 * without exposing their private workspace:
 *   - the payload is encrypted with AES-256-GCM using a scrypt-derived key
 *     from a one-time capsule passphrase (never stored in the capsule);
 *   - the envelope carries a schema, a pseudonymous author, provenance,
 *     license and a plaintext checksum over the payload identity;
 *   - createCapsule refuses payloads that look like secrets (private keys,
 *     provider API keys, bearer tokens);
 *   - reviewCapsule inspects a capsule BEFORE import and returns a quarantine
 *     verdict with named reasons (unknown schema, oversize, bad license,
 *     missing provenance, unsafe payload patterns);
 *   - importCapsule requires an explicit approval flag and only returns data
 *     after openCapsule succeeds (authentication + checksum).
 *
 * Pure module (node:crypto only) — nothing here writes to disk or publishes.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto';

export const COMMUNITY_CAPSULE_SCHEMA = 'olympus.community-capsule/1';
export const CAPSULE_KINDS = ['instinct', 'skill', 'knowledge', 'benchmark'] as const;
export type CapsuleKind = (typeof CAPSULE_KINDS)[number];
export const CAPSULE_LICENSES = ['CC-BY-4.0', 'CC0-1.0', 'AGPL-3.0-or-later', 'MIT'] as const;
export const MAX_CAPSULE_BYTES = 256 * 1024;

export interface CapsuleMeta {
  kind: CapsuleKind;
  title: string;
  author: string;
  provenance: string;
  license: (typeof CAPSULE_LICENSES)[number];
  god?: string;
  tags?: string[];
}

export interface CommunityCapsule {
  schema: typeof COMMUNITY_CAPSULE_SCHEMA;
  id: string;
  kdf: 'scrypt';
  salt: string;
  iv: string;
  tag: string;
  ciphertext: string;
  payloadChecksum: string;
  meta: CapsuleMeta;
  createdAt: string;
}

export interface CapsulePayload {
  kind: CapsuleKind;
  title: string;
  content: string;
  notes?: string;
  evidence?: Array<{ label: string; value: string }>;
}

const SECRET_PATTERNS: Array<{ name: string; re: RegExp }> = [
  { name: 'private key block', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: 'provider API key', re: /\b(?:sk-[A-Za-z0-9_-]{20,}|gsk_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,}|ghp_[A-Za-z0-9]{30,})\b/ },
  { name: 'bearer token', re: /\bBearer\s+[A-Za-z0-9._-]{24,}/i },
  { name: 'AWS access key', re: /\bAKIA[0-9A-Z]{16}\b/ },
];

export function findSecrets(text: string): string[] {
  const hits: string[] = [];
  for (const p of SECRET_PATTERNS) if (p.re.test(text)) hits.push(p.name);
  return hits;
}

export function capsuleChecksum(payload: CapsulePayload): string {
  return createHash('sha256').update(JSON.stringify({ kind: payload.kind, title: payload.title, content: payload.content })).digest('hex');
}

function deriveKey(passphrase: string, salt: Buffer): Buffer {
  if (typeof passphrase !== 'string' || passphrase.length < 10) throw new Error('capsule passphrase must be at least 10 characters');
  return scryptSync(passphrase, salt, 32, { N: 16384, r: 8, p: 1 });
}

function validMeta(meta: CapsuleMeta): string | null {
  if (!meta || typeof meta !== 'object') return 'meta is required';
  if (!CAPSULE_KINDS.includes(meta.kind)) return 'meta.kind must be instinct | skill | knowledge | benchmark';
  if (!String(meta.title || '').trim()) return 'meta.title is required';
  if (!String(meta.author || '').trim()) return 'meta.author is required (pseudonym allowed)';
  if (!/^https?:\/\//.test(String(meta.provenance || ''))) return 'meta.provenance must be an http(s) URL';
  if (!CAPSULE_LICENSES.includes(meta.license)) return 'meta.license must be a supported license';
  return null;
}

export function createCapsule(payload: CapsulePayload, passphrase: string, meta: CapsuleMeta, now = new Date()): CommunityCapsule {
  const metaError = validMeta(meta);
  if (metaError) throw new Error(metaError);
  if (!payload || typeof payload.content !== 'string' || !payload.content.trim()) throw new Error('payload.content is required');
  const text = JSON.stringify({ ...payload, kind: meta.kind, title: meta.title });
  if (Buffer.byteLength(text, 'utf8') > MAX_CAPSULE_BYTES) throw new Error(`capsule exceeds ${MAX_CAPSULE_BYTES} bytes`);
  const secrets = findSecrets(text);
  if (secrets.length) throw new Error(`capsule refused: payload looks like it contains ${secrets.join(', ')}`);
  const normalized: CapsulePayload = { ...payload, kind: meta.kind, title: meta.title };
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = deriveKey(passphrase, salt);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(normalized), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  const checksum = capsuleChecksum(normalized);
  const id = createHash('sha256').update(checksum + meta.author + meta.title).digest('hex').slice(0, 16);
  return {
    schema: COMMUNITY_CAPSULE_SCHEMA,
    id,
    kdf: 'scrypt',
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: ciphertext.toString('base64'),
    payloadChecksum: checksum,
    meta: {
      kind: meta.kind,
      title: String(meta.title).trim().slice(0, 120),
      author: String(meta.author).trim().slice(0, 80),
      provenance: String(meta.provenance).trim(),
      license: meta.license,
      ...(meta.god ? { god: String(meta.god).slice(0, 40) } : {}),
      ...(Array.isArray(meta.tags) ? { tags: meta.tags.filter((t) => typeof t === 'string').slice(0, 12) } : {}),
    },
    createdAt: now.toISOString(),
  };
}

export interface OpenResult {
  ok: boolean;
  payload?: CapsulePayload;
  reason?: string;
}

export function openCapsule(capsule: CommunityCapsule, passphrase: string): OpenResult {
  try {
    if (!capsule || capsule.schema !== COMMUNITY_CAPSULE_SCHEMA || capsule.kdf !== 'scrypt') return { ok: false, reason: 'unsupported capsule schema' };
    const key = deriveKey(passphrase, Buffer.from(capsule.salt, 'base64'));
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(capsule.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(capsule.tag, 'base64'));
    const plaintext = Buffer.concat([decipher.update(Buffer.from(capsule.ciphertext, 'base64')), decipher.final()]).toString('utf8');
    const payload = JSON.parse(plaintext) as CapsulePayload;
    if (!payload || typeof payload.content !== 'string' || payload.kind !== capsule.meta?.kind) return { ok: false, reason: 'payload does not match capsule metadata' };
    if (capsuleChecksum(payload) !== capsule.payloadChecksum) return { ok: false, reason: 'payload checksum mismatch' };
    return { ok: true, payload };
  } catch {
    return { ok: false, reason: 'wrong passphrase or tampered capsule' };
  }
}

export interface CapsuleReview {
  accepted: boolean;
  quarantined: boolean;
  problems: string[];
  meta?: CapsuleMeta;
}

/** Inspect a capsule BEFORE import (no decryption needed). */
export function reviewCapsule(capsule: CommunityCapsule): CapsuleReview {
  const problems: string[] = [];
  if (!capsule || typeof capsule !== 'object') return { accepted: false, quarantined: true, problems: ['capsule is not an object'] };
  if (capsule.schema !== COMMUNITY_CAPSULE_SCHEMA) problems.push('unknown capsule schema');
  if (capsule.kdf !== 'scrypt') problems.push('unsupported kdf');
  const metaError = validMeta(capsule.meta);
  if (metaError) problems.push(metaError);
  for (const field of ['salt', 'iv', 'tag', 'ciphertext', 'payloadChecksum'] as const) {
    if (typeof (capsule as any)[field] !== 'string' || !(capsule as any)[field]) problems.push(`missing ${field}`);
  }
  if (typeof capsule.ciphertext === 'string' && Buffer.byteLength(capsule.ciphertext, 'base64') > MAX_CAPSULE_BYTES + 4096) problems.push('ciphertext exceeds capsule size cap');
  if (capsule.meta && capsule.meta.kind && !CAPSULE_KINDS.includes(capsule.meta.kind)) problems.push('unknown capsule kind');
  return { accepted: problems.length === 0, quarantined: problems.length > 0, problems, meta: capsule.meta };
}

export interface ImportResult {
  ok: boolean;
  imported?: CapsulePayload;
  quarantined?: boolean;
  reason?: string;
}

/**
 * Import requires explicit approval; the capsule must pass review AND open
 * with the passphrase, and the decrypted payload is scanned for secrets again.
 */
export function importCapsule(capsule: CommunityCapsule, passphrase: string, approve: boolean): ImportResult {
  if (approve !== true) return { ok: false, quarantined: true, reason: 'explicit approval is required before importing a community capsule' };
  const review = reviewCapsule(capsule);
  if (!review.accepted) return { ok: false, quarantined: true, reason: `quarantine: ${review.problems.join('; ')}` };
  const opened = openCapsule(capsule, passphrase);
  if (!opened.ok || !opened.payload) return { ok: false, quarantined: true, reason: opened.reason || 'could not open capsule' };
  const secrets = findSecrets(JSON.stringify(opened.payload));
  if (secrets.length) return { ok: false, quarantined: true, reason: `quarantine: decrypted payload looks like it contains ${secrets.join(', ')}` };
  return { ok: true, imported: opened.payload };
}

export function communityExchangeConfig() {
  return {
    schema: COMMUNITY_CAPSULE_SCHEMA,
    kinds: [...CAPSULE_KINDS],
    licenses: [...CAPSULE_LICENSES],
    maxBytes: MAX_CAPSULE_BYTES,
    encryption: 'AES-256-GCM + scrypt (N=16384)',
    rules: {
      seal: 'payloads containing secrets (private keys, provider keys, bearer tokens, AWS keys) are refused',
      review: 'every capsule is reviewed before import; problems quarantine it with named reasons',
      approval: 'import requires explicit approval; nothing is published automatically',
      verify: 'authentication + payload checksum + metadata match before accepting',
    },
  };
}
