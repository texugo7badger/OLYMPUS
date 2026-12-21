/**
 * Pure state transitions for the opt-in mobile device pairing protocol.
 *
 * The caller must persist each read-modify-write transition under an exclusive
 * lock. A random one-time code and each device secret leave this module only
 * at creation time; the persisted state contains their SHA-256 verifiers.
 *
 * v0.2.4 — sessions: a pairing code may carry a finite session TTL (for
 * example 24h / 7d / 30d) or `null` for an infinite session. Infinite is the
 * default and preserves the original behaviour: the device stays paired until
 * the desktop explicitly disconnects it.
 *
 * The mobile-session route and locked mobile-device store use these
 * transitions; callers must persist every read-modify-write under a lock.
 * License: AGPL-3.0-or-later.
 */
import crypto from 'node:crypto';

export const PAIRING_CODE_TTL_MS = 5 * 60 * 1000;
export const MAX_SESSION_TTL_MS = 365 * 24 * 60 * 60 * 1000;
const MAX_PENDING_PAIRINGS = 20;
const MAX_DEVICES = 100;
const MAX_DEVICE_HISTORY = 1000;
const SECRET_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const DEVICE_PREFIX = 'oly_device_';

/** Supported session lengths shown by the desktop Mobile companion. */
export const MOBILE_SESSION_MODES = {
  infinite: null,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
} as const;

export type MobileSessionMode = keyof typeof MOBILE_SESSION_MODES;

export function parseMobileSessionMode(raw: unknown): { mode: MobileSessionMode; ttlMs: number | null } | null {
  const key = raw === undefined || raw === null || raw === '' ? 'infinite' : String(raw).trim().toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(MOBILE_SESSION_MODES, key)) return null;
  const mode = key as MobileSessionMode;
  return { mode, ttlMs: MOBILE_SESSION_MODES[mode] };
}

export type MobilePairing = {
  id: string;
  verifier: string;
  origin: string;
  expiresAt: number;
  /** null / undefined = infinite session; finite ms = device expires after redemption. */
  sessionTtlMs?: number | null;
};

export type MobileDevice = {
  id: string;
  name: string;
  verifier: string;
  origin: string;
  createdAt: number;
  revokedAt: number | null;
  /** null / undefined = infinite session; finite epoch ms = automatic expiry. */
  expiresAt?: number | null;
};

export type MobilePairingState = {
  version: 1;
  pairings: MobilePairing[];
  devices: MobileDevice[];
};

export type MobilePairingRedemption =
  | { ok: true; state: MobilePairingState; credential: string; device: MobileDevice }
  | { ok: false; state: MobilePairingState; reason: 'invalid-code' | 'wrong-origin' | 'expired' | 'device-limit' };

export function emptyMobilePairingState(): MobilePairingState {
  return { version: 1, pairings: [], devices: [] };
}

function verifier(secret: string): string {
  return crypto.createHash('sha256').update(secret).digest('hex');
}

function sameVerifier(a: string, b: string): boolean {
  if (!/^[a-f0-9]{64}$/.test(a) || !/^[a-f0-9]{64}$/.test(b)) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

function mobileOrigin(value: string): string {
  const url = new URL(value);
  const scheme = url.protocol === 'https:' || url.protocol === 'http:';
  if (!scheme || url.username || url.password || value !== url.origin) {
    throw new Error('pairing requires an exact HTTP(S) origin');
  }
  return url.origin;
}

function normalizeSessionTtl(value: unknown): number | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > MAX_SESSION_TTL_MS) {
    throw new Error('invalid session duration');
  }
  return Math.floor(value);
}

function deviceName(value: string): string {
  return String(value).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 80) || 'Mobile device';
}

export function mobileDeviceExpired(device: Pick<MobileDevice, 'expiresAt'>, now: number): boolean {
  return typeof device.expiresAt === 'number' && Number.isFinite(device.expiresAt) && device.expiresAt <= now;
}

export function issueMobilePairing(
  state: MobilePairingState,
  options: { origin: string; now: number; sessionTtlMs?: number | null },
): { state: MobilePairingState; pairingId: string; code: string; expiresAt: number; sessionTtlMs: number | null } {
  const origin = mobileOrigin(options.origin);
  if (!Number.isFinite(options.now)) throw new Error('invalid time');
  const sessionTtlMs = normalizeSessionTtl(options.sessionTtlMs);
  const pending = state.pairings.filter((item) => item.expiresAt > options.now);
  if (pending.length >= MAX_PENDING_PAIRINGS) throw new Error('too many pending pairing codes');
  const code = crypto.randomBytes(32).toString('base64url');
  const pairingId = crypto.randomUUID();
  const expiresAt = options.now + PAIRING_CODE_TTL_MS;
  return {
    state: { ...state, pairings: [...pending, { id: pairingId, verifier: verifier(code), origin, expiresAt, sessionTtlMs }] },
    pairingId,
    code,
    expiresAt,
    sessionTtlMs,
  };
}

export function revokeMobilePairing(state: MobilePairingState, pairingId: string): MobilePairingState {
  return { ...state, pairings: state.pairings.filter((item) => item.id !== pairingId) };
}

export function redeemMobilePairing(
  state: MobilePairingState,
  options: { code: string; origin: string; deviceName: string; now: number },
): MobilePairingRedemption {
  if (!SECRET_PATTERN.test(options.code) || !Number.isFinite(options.now)) {
    return { ok: false, state, reason: 'invalid-code' };
  }
  const codeVerifier = verifier(options.code);
  const index = state.pairings.findIndex((item) => sameVerifier(item.verifier, codeVerifier));
  if (index < 0) return { ok: false, state, reason: 'invalid-code' };
  const item = state.pairings[index];
  if (item.expiresAt <= options.now) {
    return { ok: false, state: { ...state, pairings: state.pairings.filter((_, i) => i !== index) }, reason: 'expired' };
  }
  let origin: string;
  try { origin = mobileOrigin(options.origin); } catch { return { ok: false, state, reason: 'wrong-origin' }; }
  if (item.origin !== origin) return { ok: false, state, reason: 'wrong-origin' };
  if (state.devices.filter((device) => device.revokedAt === null && !mobileDeviceExpired(device, options.now)).length >= MAX_DEVICES) {
    return { ok: false, state, reason: 'device-limit' };
  }
  const secret = crypto.randomBytes(32).toString('base64url');
  const credential = `${DEVICE_PREFIX}${secret}`;
  const sessionTtlMs = normalizeSessionTtl(item.sessionTtlMs);
  const device: MobileDevice = {
    id: crypto.randomUUID(),
    name: deviceName(options.deviceName),
    verifier: verifier(credential),
    origin,
    createdAt: options.now,
    revokedAt: null,
    expiresAt: sessionTtlMs === null ? null : options.now + sessionTtlMs,
  };
  return {
    ok: true,
    state: {
      ...state,
      pairings: state.pairings.filter((_, i) => i !== index),
      // Revoked verifiers may be discarded: absence also rejects a credential.
      // Keep active devices and bound retained revocation history.
      devices: [...state.devices.filter((d) => d.revokedAt !== null).slice(-(MAX_DEVICE_HISTORY - MAX_DEVICES)), ...state.devices.filter((d) => d.revokedAt === null), device],
    },
    credential,
    device,
  };
}

export function verifyMobileDeviceCredential(
  state: MobilePairingState,
  credential: string,
  origin: string,
  now: number = Date.now(),
): MobileDevice | null {
  if (!credential.startsWith(DEVICE_PREFIX) || !SECRET_PATTERN.test(credential.slice(DEVICE_PREFIX.length))) return null;
  if (!Number.isFinite(now)) return null;
  try { origin = mobileOrigin(origin); } catch { return null; }
  const digest = verifier(credential);
  return state.devices.find((device) => device.revokedAt === null && !mobileDeviceExpired(device, now) && device.origin === origin && sameVerifier(device.verifier, digest)) ?? null;
}

export function revokeMobileDevice(state: MobilePairingState, id: string, now: number): MobilePairingState {
  if (!Number.isFinite(now)) throw new Error('invalid time');
  return {
    ...state,
    devices: state.devices.map((device) => device.id === id && device.revokedAt === null ? { ...device, revokedAt: now } : device),
  };
}

export function revokeAllMobileDevices(state: MobilePairingState, now: number): MobilePairingState {
  if (!Number.isFinite(now)) throw new Error('invalid time');
  return {
    ...state,
    pairings: [],
    devices: state.devices.map((device) => device.revokedAt === null ? { ...device, revokedAt: now } : device),
  };
}

export function publicMobileDevice(device: MobileDevice): Omit<MobileDevice, 'verifier'> {
  const { verifier: _verifier, ...safe } = device;
  return { ...safe, expiresAt: typeof safe.expiresAt === 'number' ? safe.expiresAt : null };
}
