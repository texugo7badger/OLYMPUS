/**
 * Browser-side storage and redemption for scoped OLYMPUS mobile credentials.
 * Web credentials live only for the current tab session; legacy desktop
 * session bearers are actively removed instead of being silently reused.
 *
 * License: AGPL-3.0-or-later.
 */

export const MOBILE_CREDENTIAL_KEY = 'olympus:mobile-device-credential';
export const MOBILE_SESSION_META_KEY = 'olympus:mobile-session-meta';
const LEGACY_CREDENTIAL_KEY = 'olympus:mobile-token';

export interface MobileSessionMeta {
  /** null = infinite session; epoch ms = automatic expiry chosen on the desktop. */
  expiresAt: number | null;
  pairedAt: string;
}

export interface MobilePairedDevice {
  id?: string;
  name?: string;
  expiresAt?: number | null;
}
const DEVICE_CREDENTIAL = /^oly_device_[A-Za-z0-9_-]{43}$/;
const PAIRING_CODE = /^[A-Za-z0-9_-]{43}$/;

export interface MobileCredentialStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface MobileRedemptionResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}

export type MobileRedemptionFetch = (
  url: string,
  init: {
    method: 'POST';
    cache: 'no-store';
    redirect: 'error';
    headers: { 'Content-Type': 'application/json' };
    body: string;
  },
) => Promise<MobileRedemptionResponse>;

export function readMobileCredential(
  sessionStorage: MobileCredentialStorage,
  persistentStorage?: MobileCredentialStorage,
): string | null {
  try { persistentStorage?.removeItem(LEGACY_CREDENTIAL_KEY); } catch { /* private mode */ }
  try {
    const value = sessionStorage.getItem(MOBILE_CREDENTIAL_KEY);
    if (value && DEVICE_CREDENTIAL.test(value)) return value;
    if (value) sessionStorage.removeItem(MOBILE_CREDENTIAL_KEY);
  } catch { /* storage disabled */ }
  // v0.1.74 — PWA persistence: the scoped device credential survives reopen.
  try {
    const persisted = persistentStorage?.getItem(MOBILE_CREDENTIAL_KEY);
    if (persisted && DEVICE_CREDENTIAL.test(persisted)) return persisted;
    if (persisted) persistentStorage?.removeItem(MOBILE_CREDENTIAL_KEY);
  } catch { /* storage disabled */ }
  return null;
}

export function writeMobileCredential(storage: MobileCredentialStorage, credential: string): void {
  if (typeof credential !== 'string' || !DEVICE_CREDENTIAL.test(credential)) {
    throw new Error('invalid mobile credential');
  }
  storage.setItem(MOBILE_CREDENTIAL_KEY, credential);
}

export function clearMobileCredential(
  sessionStorage: MobileCredentialStorage,
  persistentStorage?: MobileCredentialStorage,
): void {
  try { sessionStorage.removeItem(MOBILE_CREDENTIAL_KEY); } catch { /* private mode */ }
  try { persistentStorage?.removeItem(MOBILE_CREDENTIAL_KEY); } catch { /* private mode */ }
  try {
    sessionStorage.removeItem(LEGACY_CREDENTIAL_KEY);
    persistentStorage?.removeItem(LEGACY_CREDENTIAL_KEY);
    sessionStorage.removeItem(MOBILE_SESSION_META_KEY);
    persistentStorage?.removeItem(MOBILE_SESSION_META_KEY);
  } catch { /* private mode */ }
}

/** v0.2.14 — a finite session past its expiry is cleared on boot instead of
 *  being presented as connected until the first 401. */
export function mobileSessionExpired(
  meta: Pick<MobileSessionMeta, 'expiresAt'> | null | undefined,
  now = Date.now(),
): boolean {
  return Boolean(meta && typeof meta.expiresAt === 'number' && Number.isFinite(meta.expiresAt) && meta.expiresAt <= now);
}

export function readMobileSessionMeta(storage?: MobileCredentialStorage): MobileSessionMeta | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(MOBILE_SESSION_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MobileSessionMeta>;
    const expiresAt = parsed.expiresAt === null || typeof parsed.expiresAt === 'number' ? parsed.expiresAt : null;
    if (typeof expiresAt === 'number' && !Number.isFinite(expiresAt)) return null;
    return { expiresAt, pairedAt: typeof parsed.pairedAt === 'string' ? parsed.pairedAt : new Date().toISOString() };
  } catch { return null; }
}

export function writeMobileSessionMeta(storage: MobileCredentialStorage, meta: MobileSessionMeta): void {
  try { storage.setItem(MOBILE_SESSION_META_KEY, JSON.stringify(meta)); } catch { /* private mode */ }
}

export async function redeemMobilePairingSession(options: {
  code: string;
  origin: string;
  deviceName: string;
  fetcher: MobileRedemptionFetch;
}): Promise<{ credential: string; device: MobilePairedDevice | null }> {
  if (!PAIRING_CODE.test(options.code)) throw new Error('Invalid pairing code.');
  let origin: URL;
  try { origin = new URL(options.origin); } catch { throw new Error('Pairing requires an HTTP(S) origin.'); }
  if ((origin.protocol !== 'https:' && origin.protocol !== 'http:') || origin.origin !== options.origin || origin.username || origin.password) {
    throw new Error('Pairing requires an HTTP(S) origin.');
  }

  const response = await options.fetcher('/api/olympus/mobile/session', {
    method: 'POST',
    cache: 'no-store',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: options.code, deviceName: options.deviceName.slice(0, 256) }),
  });
  let body: any = null;
  try { body = await response.json(); } catch { /* generic rejection below */ }
  if (!response.ok || body?.ok !== true || typeof body.credential !== 'string' || !DEVICE_CREDENTIAL.test(body.credential)) {
    throw new Error('Pairing code was rejected. Scan a current QR code and try again.');
  }
  const rawDevice = body.device && typeof body.device === 'object' ? body.device : null;
  const device: MobilePairedDevice | null = rawDevice ? {
    id: typeof rawDevice.id === 'string' ? rawDevice.id : undefined,
    name: typeof rawDevice.name === 'string' ? rawDevice.name : undefined,
    expiresAt: rawDevice.expiresAt === null || typeof rawDevice.expiresAt === 'number' ? rawDevice.expiresAt : null,
  } : null;
  return { credential: body.credential, device };
}

export async function redeemMobilePairingCode(options: {
  code: string;
  origin: string;
  deviceName: string;
  fetcher: MobileRedemptionFetch;
}): Promise<string> {
  const result = await redeemMobilePairingSession(options);
  return result.credential;
}
