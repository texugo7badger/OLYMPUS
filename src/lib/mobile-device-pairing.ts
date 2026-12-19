/**
 * Pure state transitions for the opt-in mobile device pairing protocol.
 *
 * The caller must persist each read-modify-write transition under an exclusive
 * lock. A random one-time code and each device secret leave this module only
 * at creation time; the persisted state contains their SHA-256 verifiers.
 *
 * The HTTPS mobile-session route and locked mobile-device store use these
 * transitions; callers must persist every read-modify-write under a lock.
 * License: AGPL-3.0-or-later.
 */
import crypto from 'node:crypto';

export const PAIRING_CODE_TTL_MS = 5 * 60 * 1000;
const MAX_PENDING_PAIRINGS = 20;
const MAX_DEVICES = 100;
const MAX_DEVICE_HISTORY = 1000;
const SECRET_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const DEVICE_PREFIX = 'oly_device_';

export type MobilePairing = {
  id: string;
  verifier: string;
  origin: string;
  expiresAt: number;
};

export type MobileDevice = {
  id: string;
  name: string;
  verifier: string;
  origin: string;
  createdAt: number;
  revokedAt: number | null;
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

function httpsOrigin(value: string): string {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || value !== url.origin) {
    throw new Error('pairing requires an exact HTTPS origin');
  }
  return url.origin;
}

function deviceName(value: string): string {
  return String(value).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 80) || 'Mobile device';
}

export function issueMobilePairing(
  state: MobilePairingState,
  options: { origin: string; now: number },
): { state: MobilePairingState; pairingId: string; code: string; expiresAt: number } {
  const origin = httpsOrigin(options.origin);
  if (!Number.isFinite(options.now)) throw new Error('invalid time');
  const pending = state.pairings.filter((item) => item.expiresAt > options.now);
  if (pending.length >= MAX_PENDING_PAIRINGS) throw new Error('too many pending pairing codes');
  const code = crypto.randomBytes(32).toString('base64url');
  const pairingId = crypto.randomUUID();
  const expiresAt = options.now + PAIRING_CODE_TTL_MS;
  return {
    state: { ...state, pairings: [...pending, { id: pairingId, verifier: verifier(code), origin, expiresAt }] },
    pairingId,
    code,
    expiresAt,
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
  try { origin = httpsOrigin(options.origin); } catch { return { ok: false, state, reason: 'wrong-origin' }; }
  if (item.origin !== origin) return { ok: false, state, reason: 'wrong-origin' };
  if (state.devices.filter((device) => device.revokedAt === null).length >= MAX_DEVICES) {
    return { ok: false, state, reason: 'device-limit' };
  }
  const secret = crypto.randomBytes(32).toString('base64url');
  const credential = `${DEVICE_PREFIX}${secret}`;
  const device: MobileDevice = {
    id: crypto.randomUUID(),
    name: deviceName(options.deviceName),
    verifier: verifier(credential),
    origin,
    createdAt: options.now,
    revokedAt: null,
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

export function verifyMobileDeviceCredential(state: MobilePairingState, credential: string, origin: string): MobileDevice | null {
  if (!credential.startsWith(DEVICE_PREFIX) || !SECRET_PATTERN.test(credential.slice(DEVICE_PREFIX.length))) return null;
  try { origin = httpsOrigin(origin); } catch { return null; }
  const digest = verifier(credential);
  return state.devices.find((device) => device.revokedAt === null && device.origin === origin && sameVerifier(device.verifier, digest)) ?? null;
}

export function revokeMobileDevice(state: MobilePairingState, id: string, now: number): MobilePairingState {
  if (!Number.isFinite(now)) throw new Error('invalid time');
  return {
    ...state,
    devices: state.devices.map((device) => device.id === id && device.revokedAt === null ? { ...device, revokedAt: now } : device),
  };
}

export function publicMobileDevice(device: MobileDevice): Omit<MobileDevice, 'verifier'> {
  const { verifier: _verifier, ...safe } = device;
  return safe;
}
