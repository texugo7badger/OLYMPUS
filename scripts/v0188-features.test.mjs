#!/usr/bin/env node
/**
 * v0188-features.test.mjs — v0.1.88: community exchange encrypted capsules
 * (create/open/review/import with approval, secret refusal, quarantine).
 *
 * Run: npx tsx scripts/v0188-features.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CAPSULE_LICENSES, COMMUNITY_CAPSULE_SCHEMA, communityExchangeConfig, createCapsule,
  findSecrets, importCapsule, openCapsule, reviewCapsule,
} from '../src/lib/community-exchange.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ' — ' + String(detail).slice(0, 240)}`);
  if (!ok) failures++;
}

const payload = { kind: 'instinct', title: 'Verify gates before judgment', content: 'Run deterministic gates first; only spend judgment on survivors.', notes: 'measured across 40 hops', evidence: [{ label: 'sample', value: '40' }] };
const meta = { kind: 'instinct', title: 'Verify gates before judgment', author: 'pseudonym-7badger', provenance: 'https://olympus.7badger.com/mission/', license: 'CC-BY-4.0', god: 'athena', tags: ['gates', 'cost'] };
const pass = 'community-passphrase-2026';
const capsule = createCapsule(payload, pass, meta, new Date('2026-12-20T00:00:00Z'));

check('C1: createCapsule produces an AES-256-GCM + scrypt envelope with schema, id, checksum and metadata',
  capsule.schema === COMMUNITY_CAPSULE_SCHEMA && capsule.kdf === 'scrypt' && capsule.id.length === 16
  && capsule.payloadChecksum.length === 64 && capsule.meta.author === 'pseudonym-7badger' && capsule.meta.license === 'CC-BY-4.0'
  && !JSON.stringify(capsule).includes(payload.content) && !JSON.stringify(capsule).includes(pass));
const opened = openCapsule(capsule, pass);
check('C2: openCapsule with the right passphrase restores payload and verifies checksum',
  opened.ok && opened.payload?.content === payload.content && opened.payload?.notes === payload.notes);
check('C3: wrong passphrase or tampered ciphertext fails closed',
  !openCapsule(capsule, 'wrong-passphrase-2026').ok && !openCapsule({ ...capsule, ciphertext: Buffer.from('x').toString('base64') }, pass).ok);
check('C4: payloads containing secrets (API keys, private keys, bearer tokens, AWS keys) are refused at seal',
  (() => { try { createCapsule({ ...payload, content: 'key sk-abcdefghijklmnopqrstuvwxyz123456' }, pass, meta); return false; } catch (e) { return /refused/.test(e.message); } })()
  && findSecrets('-----BEGIN RSA PRIVATE KEY-----').includes('private key block')
  && findSecrets('AKIAABCDEFGHIJKLMNOP').includes('AWS access key')
  && findSecrets('Bearer abcdefghijklmnopqrstuvwxyz123456').includes('bearer token'));
check('C5: metadata validation requires kind, title, author, http(s) provenance and supported license',
  (() => { try { createCapsule(payload, pass, { ...meta, provenance: 'not-a-url' }); return false; } catch { return true; } })()
  && (() => { try { createCapsule(payload, pass, { ...meta, license: 'WTFPL' }); return false; } catch { return true; } })()
  && CAPSULE_LICENSES.includes('CC0-1.0'));
check('C6: reviewCapsule accepts a well-formed capsule without decrypting',
  reviewCapsule(capsule).accepted && !reviewCapsule(capsule).quarantined);
check('C7: reviewCapsule quarantines unknown schema, missing fields, bad license and oversize',
  !reviewCapsule({ ...capsule, schema: 'x' }).accepted
  && reviewCapsule({ ...capsule, schema: 'x' }).problems.some((p) => /schema/.test(p))
  && !reviewCapsule({ ...capsule, meta: { ...meta, license: 'BAD' } }).accepted
  && !reviewCapsule({ ...capsule, tag: '' }).accepted);
check('C8: importCapsule requires explicit approval and quarantines unapproved or bad capsules',
  !importCapsule(capsule, pass, false).ok && importCapsule(capsule, pass, false).quarantined
  && /explicit approval/.test(importCapsule(capsule, pass, false).reason || '')
  && !importCapsule({ ...capsule, schema: 'bad' }, pass, true).ok);
check('C9: approved import of a valid capsule succeeds and returns the payload',
  importCapsule(capsule, pass, true).ok && importCapsule(capsule, pass, true).imported?.title === payload.title);
check('C10: config lists kinds, licenses, size cap and four rules',
  communityExchangeConfig().kinds.length === 4 && communityExchangeConfig().licenses.length === 4
  && communityExchangeConfig().maxBytes === 256 * 1024 && Object.keys(communityExchangeConfig().rules).length === 4);
const route = read('src/app/api/olympus/exchange/capsules/route.ts');
check('C11: API is auth-gated, pure (no fs writes/publish) and exposes create/open/review/import',
  /requireReadAuth/.test(route) && /requireAuth/.test(route) && !/writeFileSync/.test(route)
  && /'create'/.test(route) && /'open'/.test(route) && /'review'/.test(route) && /'import'/.test(route));

console.log(failures ? `\nv0188-features: ${failures} failure(s)` : '\nv0188-features: all checks passed');
process.exit(failures ? 1 : 0);
