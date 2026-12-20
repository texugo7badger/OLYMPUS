#!/usr/bin/env node
/**
 * v0185-features.test.mjs — v0.1.85: sealed vault — per-category compression,
 * verify-before-discard, memory fallback, encrypted export/import.
 *
 * Run: npx tsx scripts/v0185-features.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SEALED_VAULT_SCHEMA, checksumOf, compressVault, saveWithFallback, sealVault,
  sealedVaultConfig, unsealVault, verifyBeforeDiscard,
} from '../src/lib/sealed-vault.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ' — ' + String(detail).slice(0, 240)}`);
  if (!ok) failures++;
}

const now = Date.parse('2026-12-20T00:00:00Z');
const entries = [
  { id: 'i1', category: 'instincts', confidence: 0.95, updatedAt: now, hits: 50, body: 'a' },
  { id: 'i2', category: 'instincts', confidence: 0.9, updatedAt: now - 86400000, hits: 10, body: 'b' },
  { id: 'i3', category: 'instincts', confidence: 0.8, updatedAt: now - 2 * 86400000, hits: 1, body: 'c' },
  { id: 'i4', category: 'instincts', confidence: 0.1, updatedAt: now, hits: 0, body: 'weak' },
  { id: 'k1', category: 'knowledge', confidence: 0.7, updatedAt: now, hits: 5, body: 'k' },
  { id: 'p1', category: 'patterns', confidence: 0.6, updatedAt: now, hits: 2 },
  { id: 'b1', category: 'benchmarks', confidence: 1, updatedAt: now },
  { id: 's1', category: 'sessions', confidence: 1, updatedAt: now },
];
const res = compressVault(entries, { instincts: { maxEntries: 2, minConfidence: 0.35 }, knowledge: { maxEntries: 5 } }, now);
check('V1: per-category compression keeps the top-ranked entries and prunes the rest',
  res.kept.filter((e) => e.category === 'instincts').map((e) => e.id).join(',') === 'i1,i2'
  && res.pruned.some((e) => e.id === 'i3') && res.pruned.some((e) => e.id === 'i4'));
check('V2: confidence floor drops weak entries; counts report before/kept/pruned per category',
  res.counts.instincts.before === 4 && res.counts.instincts.kept === 2 && res.counts.instincts.pruned === 2
  && res.counts.knowledge.kept === 1 && res.counts.patterns.kept === 1 && res.counts.benchmarks.kept === 1 && res.counts.sessions.kept === 1);

const archived = new Map();
const sinkOk = {
  archive(list, checksum) { archived.set(checksum, list); return true; },
  verify(checksum) { return archived.has(checksum); },
};
const pruned = res.pruned;
const d1 = verifyBeforeDiscard(pruned, sinkOk);
check('V3: verify-before-discard archives + verifies the checksum before dropping entries',
  d1.ok && d1.discarded.length === pruned.length && d1.retained.length === 0 && archived.size === 1);
const dFail = verifyBeforeDiscard(pruned, { archive: () => false });
const dBadVerify = verifyBeforeDiscard(pruned, { archive: () => true, verify: () => false });
check('V4: archive failure or checksum mismatch retains every entry (nothing discarded)',
  !dFail.ok && dFail.discarded.length === 0 && dFail.retained.length === pruned.length
  && !dBadVerify.ok && dBadVerify.discarded.length === 0 && /verification failed/.test(dBadVerify.reason || ''));
check('V5: empty prune list is a clean no-op', verifyBeforeDiscard([], sinkOk).ok);

const mem = { current: null };
const okSave = saveWithFallback(entries, () => {});
const failSave = saveWithFallback(entries, () => { throw new Error('disk full'); }, mem);
check('V6: memory fallback keeps the snapshot in memory when persistent storage fails',
  okSave.persistent && !failSave.persistent && mem.current === entries && /disk full/.test(failSave.warning || ''));

const env = sealVault(entries, 'correct-horse-battery', new Date(now));
check('V7: sealed envelope is AES-256-GCM + scrypt with schema, checksum and category counts',
  env.schema === SEALED_VAULT_SCHEMA && env.kdf === 'scrypt' && env.salt && env.iv && env.tag && env.ciphertext
  && env.checksum === checksumOf(entries.map((e) => ({ id: e.id, category: e.category })))
  && env.categories.instincts === 4 && !JSON.stringify(env).includes('correct-horse'));
const un = unsealVault(env, 'correct-horse-battery');
check('V8: unseal with the right passphrase restores the exact entries',
  un.ok && un.entries?.length === entries.length && un.entries?.[0].body === 'a');
check('V9: wrong passphrase or tampered ciphertext fails closed; short passphrase rejected',
  !unsealVault(env, 'wrong-passphrase').ok
  && !unsealVault({ ...env, ciphertext: Buffer.from('tampered').toString('base64') }, 'correct-horse-battery').ok
  && (() => { try { sealVault(entries, 'short'); return false; } catch { return true; } })());
check('V10: config lists all five categories, budgets and the four rules',
  JSON.stringify(sealedVaultConfig().categories) === JSON.stringify(['instincts', 'knowledge', 'patterns', 'benchmarks', 'sessions'])
  && Object.keys(sealedVaultConfig().rules).length === 4);
const route = read('src/app/api/olympus/vault/sealed/route.ts');
check('V11: API is auth-gated, pure (no fs writes) and exposes compress/seal/unseal',
  /requireReadAuth/.test(route) && /requireAuth/.test(route) && !/writeFileSync/.test(route)
  && /'compress'/.test(route) && /'seal'/.test(route) && /'unseal'/.test(route));

console.log(failures ? `\nv0185-features: ${failures} failure(s)` : '\nv0185-features: all checks passed');
process.exit(failures ? 1 : 0);
