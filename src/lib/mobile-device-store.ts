/**
 * Locked local persistence for the mobile pairing protocol. State contains
 * hashes only; malformed state fails closed, never self-resets.
 *
 * v0.2.4 — sessions may be infinite (expiresAt: null) or finite, and the
 * desktop can revoke one device or every paired device at once.
 * License: AGPL-3.0-or-later.
 */
import fs from 'node:fs';
import path from 'node:path';
import { atomicWriteJson, withFileLock } from './atomic-json';
import {
  MAX_SESSION_TTL_MS,
  emptyMobilePairingState,
  issueMobilePairing,
  publicMobileDevice,
  redeemMobilePairing,
  revokeAllMobileDevices,
  revokeMobileDevice,
  revokeMobilePairing,
  verifyMobileDeviceCredential,
  type MobilePairingState,
} from './mobile-device-pairing';

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const DIGEST = /^[a-f0-9]{64}$/;
const MAX_FILE_BYTES = 512 * 1024;

function validOrigin(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.origin === value && !url.username && !url.password;
  } catch { return false; }
}

function validSessionTtl(value: unknown): boolean {
  return value === undefined || value === null
    || (typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= MAX_SESSION_TTL_MS);
}

function validExpiry(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === 'number' && Number.isFinite(value) && value > 0);
}

function validState(value: any): value is MobilePairingState {
  if (!value || value.version !== 1 || !Array.isArray(value.pairings) || value.pairings.length > 20 ||
      !Array.isArray(value.devices) || value.devices.length > 1000) return false;
  const ids = new Set<string>();
  const validBase = (item: any) => item && typeof item.id === 'string' && UUID.test(item.id) &&
    !ids.has(item.id) && Boolean(ids.add(item.id)) && typeof item.verifier === 'string' &&
    DIGEST.test(item.verifier) && validOrigin(item.origin);
  return value.pairings.every((item: any) => validBase(item) && Number.isFinite(item.expiresAt) && validSessionTtl(item.sessionTtlMs)) &&
    value.devices.every((item: any) => validBase(item) && typeof item.name === 'string' &&
      item.name.length > 0 && item.name.length <= 80 && Number.isFinite(item.createdAt) &&
      (item.revokedAt === null || Number.isFinite(item.revokedAt)) && validExpiry(item.expiresAt));
}

export function createMobileDeviceStore(directory: string) {
  const file = path.join(directory, 'mobile-devices.json');
  const lock = `${file}.lock`;
  const load = (): MobilePairingState => {
    let text: string;
    try {
      if (fs.statSync(file).size > MAX_FILE_BYTES) throw new Error('invalid pairing state');
      text = fs.readFileSync(file, 'utf8');
    } catch (error: any) {
      if (error?.code === 'ENOENT') return emptyMobilePairingState();
      throw new Error('invalid pairing state');
    }
    let state: unknown;
    try { state = JSON.parse(text); } catch { throw new Error('invalid pairing state'); }
    if (!validState(state)) throw new Error('invalid pairing state');
    return state;
  };
  const save = (state: MobilePairingState) => atomicWriteJson(file, state, { mode: 0o600 });

  return {
    issue(options: { origin: string; now: number; sessionTtlMs?: number | null }) {
      return withFileLock(lock, () => {
        const result = issueMobilePairing(load(), options);
        save(result.state);
        return { pairingId: result.pairingId, code: result.code, expiresAt: result.expiresAt, sessionTtlMs: result.sessionTtlMs };
      });
    },
    redeem(options: { code: string; origin: string; deviceName: string; now: number }) {
      return withFileLock(lock, () => {
        const state = load();
        const result = redeemMobilePairing(state, options);
        if (result.state !== state) save(result.state);
        if (!result.ok) return { ok: false as const, reason: result.reason };
        return { ok: true as const, credential: result.credential, device: publicMobileDevice(result.device) };
      });
    },
    revokePairing(pairingId: string) {
      return withFileLock(lock, () => { save(revokeMobilePairing(load(), pairingId)); });
    },
    revokeDevice(deviceId: string, now: number) {
      return withFileLock(lock, () => { save(revokeMobileDevice(load(), deviceId, now)); });
    },
    revokeAllDevices(now: number) {
      return withFileLock(lock, () => {
        const state = load();
        const active = state.devices.filter((device) => device.revokedAt === null).length;
        save(revokeAllMobileDevices(state, now));
        return { revoked: active };
      });
    },
    listDevices() {
      return load().devices.map(publicMobileDevice);
    },
    verify(credential: string, origin: string, now: number = Date.now()) {
      const device = verifyMobileDeviceCredential(load(), credential, origin, now);
      return device ? publicMobileDevice(device) : null;
    },
  };
}
