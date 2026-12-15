/**
 * olympus-guide-lib.mjs — v0.1.53: safe, local-first operations behind the
 * opt-in olympus-guide MCP kit.
 *
 * Public writes touch only the guide's data block (`docs/guide.html#olympus-data`)
 * and its manifest. Private material — benchmarks, daily rows, plans, sealed
 * categories, capsules and quarantine — lives under the user's vault
 * (`07_Reviews/mission`) and is never written into the repo or sent anywhere.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractBlock, readGuide } from './guide-data.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const GUIDE_SCHEMA = 'olympus.guide/1';
export const CAPSULE_SCHEMA = 'olympus.capsule/1';
export const CANDIDATE_SCHEMA = 'olympus.candidate/1';

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
const mode = (file, m = 0o600) => { try { fs.chmodSync(file, m); } catch { /* Windows */ } };

export function guideFile(opts = {}) {
  return opts.guideFile || process.env.OLYMPUS_GUIDE_PATH || path.join(ROOT, 'docs', 'guide.html');
}
export function manifestFile(opts = {}) {
  return opts.manifestFile || path.join(path.dirname(guideFile(opts)), 'guide.manifest.json');
}
export function versionFile(opts = {}) {
  return opts.versionFile || process.env.OLYMPUS_VERSION_FILE || path.join(opts.root || ROOT, 'VERSION');
}
export function vaultRoot() {
  if (process.env.OLYMPUS_VAULT) return path.resolve(process.env.OLYMPUS_VAULT);
  if (process.env.OLYMPUS_VAULT_DIR) return path.resolve(process.env.OLYMPUS_VAULT_DIR);
  try {
    const rootFile = path.join(process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus'), 'vault-root.txt');
    const custom = fs.readFileSync(rootFile, 'utf8').trim();
    if (custom) return path.resolve(custom);
  } catch { /* default */ }
  return path.join(os.homedir(), 'OLYMPUS-VAULT');
}
export function missionDir(opts = {}) {
  return opts.workspace || process.env.OLYMPUS_MISSION_DIR || path.join(vaultRoot(), '07_Reviews', 'mission');
}
export function kitMarkerFile() {
  return process.env.OLYMPUS_GUIDE_KIT_FILE || path.join(process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus'), 'guide-kit.json');
}
export function readGuideData(file = guideFile()) {
  return readGuide(file);
}
export function kitEnabled() {
  let data;
  try { data = readGuide(guideFile()).data; } catch { throw new Error('guide unreadable'); }
  if (data?.kit?.enabled === false) return { enabled: false, reason: 'disabled in guide data (kit.enabled=false)' };
  if (data?.kit?.enabled === true) return { enabled: true, reason: 'enabled in guide data' };
  try {
    const marker = JSON.parse(fs.readFileSync(kitMarkerFile(), 'utf8'));
    if (marker?.enabled === true) return { enabled: true, reason: 'local opt-in marker' };
  } catch { /* not opted in */ }
  return { enabled: false, reason: 'opt-in required: run `npm run guide:install` or set kit.enabled=true' };
}

export function initializeWorkspace(opts = {}) {
  const base = missionDir(opts);
  for (const dir of ['inbox/benchmarks', 'inbox/daily', 'inbox/simulations', 'inbox/discoveries', 'plans',
    'library', 'sealed', 'capsules', 'quarantine', 'prices', 'benchmarks/projects']) {
    fs.mkdirSync(path.join(base, dir), { recursive: true, mode: 0o700 });
  }
  mode(base, 0o700);
  return base;
}

export function relativeMissionPath(file, opts = {}) {
  const base = missionDir(opts);
  const rel = path.relative(base, file);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return path.basename(file);
  return `07_Reviews/mission/${rel.split(path.sep).join('/')}`;
}

function safeSlug(value, label = 'name') {
  const s = String(value ?? '').trim();
  if (!/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(s)) throw new Error(`invalid ${label}`);
  return s;
}
function isPlainObject(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  return Object.prototype.toString.call(v) === '[object Object]';
}
function assertPlain(value, depth = 0) {
  if (depth > 10) throw new Error('payload too deep');
  if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) {
    if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('non-finite number');
    return;
  }
  if (Array.isArray(value)) { for (const item of value) assertPlain(item, depth + 1); return; }
  if (!isPlainObject(value)) throw new Error('non-plain object');
  for (const key of Object.keys(value)) {
    if (['__proto__', 'constructor', 'prototype'].includes(key)) throw new Error('forbidden key');
    assertPlain(value[key], depth + 1);
  }
}
function canonical(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
}
function atomicWrite(file, text, fileMode = 0o600) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const fd = fs.openSync(tmp, 'w', fileMode);
  try { fs.writeFileSync(fd, text, 'utf8'); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
  mode(file, fileMode);
}
function writePrivate(dir, name, value, opts = {}) {
  const base = opts.workspace || missionDir(opts);
  const file = path.join(base, dir, name);
  atomicWrite(file, typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`, 0o600);
  return file;
}

const SECRET_PATTERNS = [
  ['credential', /(sk-[A-Za-z0-9_\-]{12,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{12,}|AIza[0-9A-Za-z_\-]{20,}|Bearer\s+[A-Za-z0-9._\-]{12,})/i],
  ['email', /[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g],
  ['hostpath', /(\/home\/[^\s"']+|\/Users\/[^\s"']+|OLYMPUS-VAULT|[A-Za-z]:\\\\[^\s"']+)/g],
  ['ip', /\b(?:\d{1,3}\.){3}\d{1,3}\b/g],
  ['phone', /(\+\d[\d\s().\-]{8,}\d|\b\d{11,}\b)/g],
];
const CAPSULE_PATTERNS = [
  ...SECRET_PATTERNS,
  ['url', /((https?:\/\/|www\.)[^\s"']+|(github|gitlab|bitbucket)\.com\/[^\s"']+|localhost:\d+)/ig],
  ['path', /(\/home\/[^\s"']+|\/Users\/[^\s"']+|[A-Za-z]:\\[^\s"']+|~\/[^\s"']+)/g],
  ['prompt', /(prompt\s*:|system\s*:|you are |act as |```)/ig],
  ['hexid', /\b[0-9a-f]{24,}\b/ig],
  ['project', /\b(client|cliente|project name|codename|my app|meu app)\b/ig],
  ['caps', /\b[A-Z][a-z]{2,}\s+[A-Z][a-z]{2,}\b/g],
];

export function scanPayload(value, opts = {}) {
  assertPlain(value);
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  if (text.length > (opts.maxChars ?? 256 * 1024)) throw new Error('payload too large');
  const patterns = opts.strict ? CAPSULE_PATTERNS : SECRET_PATTERNS;
  const findings = [];
  for (const [kind, re] of patterns) {
    re.lastIndex = 0;
    if (re.test(text)) findings.push(kind);
  }
  return { ok: findings.length === 0, findings };
}

export function validateData(data) {
  const errors = [];
  if (!isPlainObject(data)) return { ok: false, errors: ['data must be a plain object'] };
  try { assertPlain(data); } catch (e) { errors.push(e.message); }
  if (typeof data.ver?.a !== 'string' || !/^v?\d+\.\d+\.\d+$/.test(data.ver.a)) errors.push('ver.a must be a version');
  for (const key of ['road', 'bench', 'daily', 'cats', 'docs']) {
    if (!Array.isArray(data[key])) errors.push(`${key} must be an array`);
  }
  if (Array.isArray(data.road) && !data.road.every((r) => Array.isArray(r) && r.length >= 6)) errors.push('road rows must have six columns');
  if (Array.isArray(data.bench) && !data.bench.every((r) => Array.isArray(r))) errors.push('bench rows must be arrays');
  if (Array.isArray(data.daily) && !data.daily.every((r) => Array.isArray(r) && r.length === 13)) errors.push('daily rows must have 13 columns');
  if (Array.isArray(data.pages) && !data.pages.every((p) => typeof p === 'string')) errors.push('pages must be strings');
  const bytes = Buffer.byteLength(JSON.stringify(data), 'utf8');
  if (bytes > 512 * 1024) errors.push('data exceeds 512 KB');
  return { ok: errors.length === 0, errors, bytes, keys: Object.keys(data) };
}

/** Apply a top-level patch to the public guide data block and refresh its manifest. */
export function patchData(patch, version, opts = {}) {
  if (!isPlainObject(patch)) throw new Error('patch must be an object');
  assertPlain(patch);
  const expected = fs.readFileSync(versionFile(opts), 'utf8').trim();
  if (String(version ?? '').replace(/^v/, '') !== expected) throw new Error(`version mismatch (expected ${expected})`);
  const file = guideFile(opts);
  const guide = readGuide(file);
  const keys = Object.keys(patch);
  if (keys.length === 0) throw new Error('empty patch');
  for (const key of keys) {
    if (!(key in guide.data)) throw new Error(`unknown data key: ${key}`);
    if (key === 'kit') throw new Error('kit data is managed by the installer');
  }
  const scan = scanPayload(patch, { strict: false });
  if (!scan.ok) throw new Error(`refused: ${scan.findings.join(', ')}`);
  const merged = { ...guide.data };
  for (const key of keys) merged[key] = patch[key];
  const check = validateData(merged);
  if (!check.ok) throw new Error(`invalid data: ${check.errors.join('; ')}`);
  const newBlock = JSON.stringify(merged);
  const html = guide.html.replace(guide.block, newBlock);
  const dataSha = sha256(newBlock.replace(/\r\n/g, '\n'));
  const fileSha = sha256(html);
  atomicWrite(file, html, 0o644);
  let manifest = {};
  try { manifest = JSON.parse(fs.readFileSync(manifestFile(opts), 'utf8')); } catch { /* first */ }
  const nextManifest = {
    ...manifest,
    version: `v${expected}`,
    source: manifest.source || 'OLYMPUS-mission.html',
    source_sha256: manifest.source_sha256 || fileSha,
    file_sha256: fileSha,
    data_sha256: dataSha,
    bytes: Buffer.byteLength(html, 'utf8'),
    data_bytes: Buffer.byteLength(newBlock, 'utf8'),
    generated_at: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
    checks: manifest.checks || {},
  };
  atomicWrite(manifestFile(opts), `${JSON.stringify(nextManifest, null, 2)}\n`, 0o644);
  return { ok: true, version: `v${expected}`, changedKeys: keys, dataSha256: dataSha, bytes: nextManifest.bytes };
}

// ── LZW sealing (OLY1 header, 16-bit codes packed into 15-bit chunks + 32) ──
const END_CODE = 257;
function pack15(bytes) {
  let value = 0, bits = 0;
  const chunks = [];
  for (const byte of bytes) {
    value |= byte << bits;
    bits += 8;
    while (bits >= 15) { chunks.push(value & 0x7fff); value >>>= 15; bits -= 15; }
  }
  if (bits > 0) chunks.push(value & 0x7fff);
  let out = '';
  for (const c of chunks) out += String.fromCharCode(c + 32);
  return out;
}
function unpack15(packed, byteLength) {
  const out = [];
  let value = 0, bits = 0;
  for (let i = 0; i < packed.length && out.length < byteLength; i++) {
    const c = packed.charCodeAt(i) - 32;
    if (c < 0 || c > 0x7fff) throw new Error('invalid packed character');
    value |= c << bits;
    bits += 15;
    while (bits >= 8 && out.length < byteLength) {
      out.push(value & 0xff);
      value >>>= 8;
      bits -= 8;
    }
  }
  if (out.length !== byteLength) throw new Error('packed length mismatch');
  return Buffer.from(out);
}
export function lzwCompress(text) {
  const input = Buffer.from(text, 'utf8');
  const dict = new Map();
  for (let i = 0; i < 256; i++) dict.set(String.fromCharCode(i), i);
  let next = 258;
  let w = '';
  const codes = [];
  for (const byte of input) {
    const c = String.fromCharCode(byte);
    const wc = w + c;
    if (dict.has(wc)) { w = wc; continue; }
    if (w) codes.push(dict.get(w));
    if (next <= 0xffff) dict.set(wc, next++);
    w = c;
  }
  if (w) codes.push(dict.get(w));
  codes.push(END_CODE);
  const bytes = Buffer.alloc(codes.length * 2);
  codes.forEach((code, i) => bytes.writeUInt16BE(code, i * 2));
  const packed = pack15(bytes);
  return { codeCount: codes.length, byteLength: input.length, packed };
}
export function lzwDecompress(packed, codeCount, byteLength) {
  if (!Number.isInteger(codeCount) || codeCount < 1 || !Number.isInteger(byteLength) || byteLength < 0) throw new Error('invalid archive header');
  const expectedChunks = Math.ceil((codeCount * 2 * 8) / 15);
  if (packed.length !== expectedChunks) throw new Error('archive packed length mismatch');
  const raw = unpack15(packed, codeCount * 2);
  const codes = [];
  for (let i = 0; i < codeCount; i++) codes.push(raw.readUInt16BE(i * 2));
  const dict = [];
  for (let i = 0; i < 256; i++) dict[i] = String.fromCharCode(i);
  let next = 258;
  const out = [];
  let pos = 0;
  let code = codes[pos++];
  if (code === END_CODE) return Buffer.alloc(0);
  if (code === undefined || code > 255) throw new Error('invalid first LZW code');
  let prev = dict[code];
  out.push(prev);
  while (pos < codes.length) {
    code = codes[pos++];
    if (code === END_CODE) break;
    let entry;
    if (dict[code] !== undefined) entry = dict[code];
    else if (code === next) entry = prev + prev[0];
    else throw new Error('invalid LZW code');
    out.push(entry);
    if (next <= 0xffff) dict[next++] = prev + entry[0];
    prev = entry;
  }
  const buffer = Buffer.from(out.join(''), 'latin1');
  if (buffer.length !== byteLength) throw new Error('byte length mismatch');
  return buffer;
}
function archiveText({ codeCount, byteLength, packed }) {
  return `OLY1.${codeCount}.${byteLength}.${packed}`;
}
function parseArchive(text) {
  const m = /^OLY1\.(\d+)\.(\d+)\.([\s\S]*)$/.exec(text);
  if (!m) throw new Error('invalid archive header');
  return { codeCount: Number(m[1]), byteLength: Number(m[2]), packed: m[3] };
}

export function sealCategory(category, opts = {}) {
  const slug = safeSlug(category, 'category');
  const base = opts.workspace || missionDir(opts);
  const source = path.join(base, 'library', `${slug}.json`);
  const text = fs.readFileSync(source, 'utf8');
  const archived = lzwCompress(text);
  const roundTrip = lzwDecompress(archived.packed, archived.codeCount, archived.byteLength).toString('utf8');
  if (roundTrip !== text) throw new Error('round-trip verification failed; expanded copy kept');
  const file = writePrivate('sealed', `${slug}.olyvault`, archiveText(archived), opts);
  return {
    ok: true, category: slug, verified: true, bytes: archived.byteLength,
    sha256: sha256(text), codeCount: archived.codeCount, path: relativeMissionPath(file, opts),
  };
}
export function expandCategory(category, opts = {}) {
  const slug = safeSlug(category, 'category');
  const base = opts.workspace || missionDir(opts);
  const file = path.join(base, 'sealed', `${slug}.olyvault`);
  const raw = fs.readFileSync(file);
  const parsed = parseArchive(raw.toString('utf8'));
  const buffer = lzwDecompress(parsed.packed, parsed.codeCount, parsed.byteLength);
  const text = buffer.toString('utf8');
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('sealed category is not JSON'); }
  return { ok: true, category: slug, bytes: buffer.length, sha256: sha256(text), data, verified: true };
}

// ── Capsules: AES-256-GCM + PBKDF2-SHA256 150k; passphrase never stored ──
function capsuleId(capsule) {
  return `cap_${sha256(capsule.ciphertext + capsule.tag + capsule.digest).slice(0, 16)}`;
}
function assertCapsule(capsule) {
  if (!isPlainObject(capsule)) throw new Error('capsule must be an object');
  if (capsule.schema !== CAPSULE_SCHEMA || capsule.alg !== 'AES-256-GCM' || capsule.kdf !== 'PBKDF2-SHA256') throw new Error('invalid capsule header');
  if (capsule.iterations !== 150000 || capsule.digestAlg !== 'SHA-256') throw new Error('invalid capsule parameters');
  for (const field of ['salt', 'iv', 'tag', 'ciphertext', 'digest']) {
    if (typeof capsule[field] !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(capsule[field])) throw new Error(`invalid capsule ${field}`);
  }
  if (typeof capsule.createdAt !== 'string' || !Number.isFinite(Date.parse(capsule.createdAt))) throw new Error('invalid capsule date');
  return capsule;
}
export function sealCapsule(payload, passphrase, opts = {}) {
  if (typeof passphrase !== 'string' || passphrase.length < 8) throw new Error('passphrase must be at least 8 characters');
  assertPlain(payload);
  const scan = scanPayload(payload, { strict: true });
  if (!scan.ok) throw new Error(`refused by privacy scan: ${scan.findings.join(', ')}`);
  const plain = canonical(payload);
  if (Buffer.byteLength(plain, 'utf8') > 128 * 1024) throw new Error('payload too large');
  const digest = sha256(plain);
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.pbkdf2Sync(passphrase, salt, 150000, 32, 'sha256');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  const capsule = {
    schema: CAPSULE_SCHEMA, alg: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', iterations: 150000,
    digestAlg: 'SHA-256', digest, salt: salt.toString('base64'), iv: iv.toString('base64'),
    tag: tag.toString('base64'), ciphertext: ciphertext.toString('base64'),
    createdAt: new Date(opts.now ?? Date.now()).toISOString(),
  };
  const id = capsuleId(capsule);
  const file = writePrivate('capsules', `${id}.olycap`, { id, capsule }, opts);
  return { ok: true, id, path: relativeMissionPath(file, opts), capsule, digest, bytes: Buffer.byteLength(plain, 'utf8') };
}
export function openCapsule(capsuleOrPath, passphrase, opts = {}) {
  if (typeof passphrase !== 'string' || passphrase.length < 8) throw new Error('invalid passphrase');
  let capsule = capsuleOrPath;
  if (typeof capsuleOrPath === 'string') {
    const base = path.join(opts.workspace || missionDir(opts), 'capsules');
    const name = path.basename(capsuleOrPath);
    const stored = JSON.parse(fs.readFileSync(path.join(base, name), 'utf8'));
    capsule = stored.capsule ?? stored;
  } else if (isPlainObject(capsuleOrPath) && capsuleOrPath.capsule) {
    capsule = capsuleOrPath.capsule;
  }
  assertCapsule(capsule);
  const salt = Buffer.from(capsule.salt, 'base64');
  const iv = Buffer.from(capsule.iv, 'base64');
  const tag = Buffer.from(capsule.tag, 'base64');
  const ciphertext = Buffer.from(capsule.ciphertext, 'base64');
  const key = crypto.pbkdf2Sync(passphrase, salt, 150000, 32, 'sha256');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
  decipher.setAuthTag(tag);
  let plain;
  try { plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8'); }
  catch { throw new Error('capsule authentication failed (wrong passphrase or tampered capsule)'); }
  if (sha256(plain) !== capsule.digest) throw new Error('capsule digest mismatch');
  const payload = JSON.parse(plain);
  assertPlain(payload);
  const scan = scanPayload(payload, { strict: true });
  if (!scan.ok) throw new Error(`quarantine refused: ${scan.findings.join(', ')}`);
  const id = `Q-${sha256(plain).slice(0, 16)}`;
  const candidate = {
    schema: CANDIDATE_SCHEMA, kind: 'capsule', id, status: 'quarantine',
    createdAt: new Date(opts.now ?? Date.now()).toISOString(), digest: capsule.digest, payload,
  };
  const file = writePrivate('quarantine', `${id}.json`, candidate, opts);
  return { ok: true, id, status: 'quarantine', path: relativeMissionPath(file, opts), scan, payload };
}

// ── Private curation queue (never auto-applied to the public guide) ──
export function emitBenchmark(record, opts = {}) {
  if (!isPlainObject(record)) throw new Error('record must be an object');
  assertPlain(record);
  if (Buffer.byteLength(JSON.stringify(record), 'utf8') > 16 * 1024) throw new Error('benchmark record too large');
  const scan = scanPayload(record, { strict: true });
  if (!scan.ok) throw new Error(`refused by privacy scan: ${scan.findings.join(', ')}`);
  const id = typeof record.id === 'string' && /^[A-Za-z0-9_-]{1,48}$/.test(record.id)
    ? record.id : `BMC-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
  const candidate = {
    schema: CANDIDATE_SCHEMA, kind: 'benchmark', id, status: 'candidate',
    createdAt: new Date(opts.now ?? Date.now()).toISOString(), record,
  };
  const file = writePrivate('inbox/benchmarks', `${id}.json`, candidate, opts);
  return { ok: true, status: 'candidate', id, path: relativeMissionPath(file, opts), note: 'Candidate only; not canonical until reviewed.' };
}

const DAILY_FIELDS = ['date', 'build', 'walks', 'hops', 'tin', 'tout', 'cache', 'gates', 'ram', 'ttfv', 'deliver', 'intr', 'ledger'];
export function recordDay(row, priceSources = [], opts = {}) {
  if (!isPlainObject(row)) throw new Error('row must be an object');
  assertPlain(row);
  for (const key of Object.keys(row)) if (!DAILY_FIELDS.includes(key)) throw new Error(`unknown daily field: ${key}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(row.date ?? ''))) throw new Error('date must be YYYY-MM-DD');
  for (const [key, value] of Object.entries(row)) {
    if (['date', 'build'].includes(key)) { if (typeof value !== 'string' || value.length > 32) throw new Error(`invalid ${key}`); }
    else if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new Error(`invalid ${key}`);
  }
  if (!Array.isArray(priceSources)) throw new Error('price_sources must be an array');
  for (const source of priceSources) {
    assertPlain(source);
    if (Buffer.byteLength(JSON.stringify(source), 'utf8') > 4096) throw new Error('price source too large');
  }
  const scan = scanPayload({ row, priceSources }, { strict: true });
  if (!scan.ok) throw new Error(`refused by privacy scan: ${scan.findings.join(', ')}`);
  const id = `DAY-${row.date}-${crypto.randomBytes(3).toString('hex')}`;
  const candidate = {
    schema: CANDIDATE_SCHEMA, kind: 'daily', id, status: 'candidate',
    createdAt: new Date(opts.now ?? Date.now()).toISOString(), row, price_sources: priceSources,
  };
  const file = writePrivate('inbox/daily', `${id}.json`, candidate, opts);
  return { ok: true, status: 'candidate', id, path: relativeMissionPath(file, opts) };
}

export function planVersion(version, scope, opts = {}) {
  const v = String(version ?? '').replace(/^v/, '');
  if (!/^\d+\.\d+\.\d+$/.test(v)) throw new Error('invalid version');
  if (typeof scope !== 'string' || !scope.trim() || scope.length > 500) throw new Error('invalid scope');
  const scan = scanPayload(scope, { strict: true });
  if (!scan.ok) throw new Error(`refused by privacy scan: ${scan.findings.join(', ')}`);
  let current = null;
  try { current = fs.readFileSync(versionFile(opts), 'utf8').trim(); } catch { /* none */ }
  let road = [];
  try { road = readGuideData(guideFile(opts)).data.road || []; } catch { /* none */ }
  const match = road.find((r) => r[0] === `v${v}`) ?? null;
  const plan = {
    schema: 'olympus.version-plan/1', version: `v${v}`, scope: scope.trim(),
    currentVersion: current ? `v${current}` : null, status: 'draft',
    roadmapEntry: match, createdAt: new Date(opts.now ?? Date.now()).toISOString(),
    privacy: 'Private draft stored in the local vault. Review before any public patch.',
  };
  const id = `PLAN-v${v}`;
  const file = writePrivate('plans', `${id}.json`, plan, opts);
  return { ok: true, id, path: relativeMissionPath(file, opts), plan };
}

export function triageQueue(opts = {}) {
  const base = opts.workspace || missionDir(opts);
  initializeWorkspace(opts);
  const list = [];
  for (const [kind, sub] of [['benchmark', 'inbox/benchmarks'], ['daily', 'inbox/daily'], ['quarantine', 'quarantine']]) {
    let names = [];
    try { names = fs.readdirSync(path.join(base, sub)).filter((n) => n.endsWith('.json')).sort().slice(0, 100); } catch { /* none */ }
    for (const name of names) {
      try {
        const item = JSON.parse(fs.readFileSync(path.join(base, sub, name), 'utf8'));
        list.push({ kind: sub === 'quarantine' ? 'quarantine' : (item.kind || kind), id: String(item.id || name.slice(0, -5)), status: item.status || 'candidate', createdAt: item.createdAt || null, path: relativeMissionPath(path.join(base, sub, name), opts) });
      } catch { /* skip unreadable */ }
    }
  }
  const count = (sub) => { try { return fs.readdirSync(path.join(base, sub)).length; } catch { return 0; } };
  return {
    ok: true, queue: list.slice(0, 200),
    counts: {
      inbox: list.filter((i) => i.kind !== 'quarantine').length,
      quarantine: count('quarantine'), plans: count('plans'), sealed: count('sealed'), capsules: count('capsules'),
    },
  };
}

// ── Public HTTPS price refresh (private snapshot, no SSRF) ──
function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const p = ip.split('.').map(Number);
    return p[0] === 10 || p[0] === 127 || p[0] === 0 || (p[0] === 169 && p[1] === 254)
      || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168)
      || (p[0] === 100 && p[1] >= 64 && p[1] <= 127);
  }
  if (net.isIPv6(ip)) {
    const s = ip.toLowerCase();
    return s === '::1' || s === '::' || s.startsWith('fc') || s.startsWith('fd') || s.startsWith('fe80');
  }
  return true;
}
export async function assertPublicHttpsUrl(raw) {
  let url;
  try { url = new URL(raw); } catch { throw new Error('invalid url'); }
  if (url.protocol !== 'https:') throw new Error('only https URLs are allowed');
  if (url.username || url.password) throw new Error('credentials in URL refused');
  const host = url.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) throw new Error('private host refused');
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error('private IP refused');
    return url;
  }
  const addresses = await dns.lookup(host, { all: true, verbatim: true });
  if (!addresses.length || addresses.some((a) => isPrivateIp(a.address))) throw new Error('host resolves to a private address');
  return url;
}
export async function refreshPrices(urls, opts = {}) {
  if (!Array.isArray(urls) || urls.length === 0 || urls.length > 10) throw new Error('urls must contain 1..10 URLs');
  const out = [];
  for (const raw of urls) {
    if (typeof raw !== 'string' || raw.length > 500) { out.push({ ok: false, error: 'invalid url' }); continue; }
    try {
      const url = await assertPublicHttpsUrl(raw);
      const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(10000), headers: { accept: 'text/csv, application/json, text/plain' } });
      const buffer = Buffer.from(await res.arrayBuffer());
      if (buffer.length > 2 * 1024 * 1024) throw new Error('response exceeds 2 MB');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = buffer.toString('utf8');
      const id = `PRICE-${new Date(opts.now ?? Date.now()).toISOString().slice(0, 10)}-${sha256(`${url}\n${text}`).slice(0, 12)}`;
      const snapshot = { schema: 'olympus.price-snapshot/1', id, url: url.toString(), fetchedAt: new Date(opts.now ?? Date.now()).toISOString(), bytes: buffer.length, sha256: sha256(text), text };
      const file = writePrivate('prices', `${id}.json`, snapshot, opts);
      out.push({ ok: true, url: url.toString(), id, bytes: buffer.length, sha256: snapshot.sha256, path: relativeMissionPath(file, opts) });
    } catch (e) {
      out.push({ ok: false, url: raw, error: e?.message || String(e) });
    }
  }
  return { ok: out.some((r) => r.ok), results: out };
}

export { canonical, assertPlain };
