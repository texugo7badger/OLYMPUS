/**
 * Browser-side storage and redemption for scoped OLYMPUS mobile credentials.
 * Web credentials live only for the current tab session; legacy desktop
 * session bearers are actively removed instead of being silently reused.
 *
 * License: AGPL-3.0-or-later.
 */

export const MOBILE_CREDENTIAL_KEY = 'olympus:mobile-device-credential';
const LEGACY_CREDENTIAL_KEY = 'olympus:mobile-token';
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
  } catch { /* private mode */ }
}

export async function redeemMobilePairingCode(options: {
  code: string;
  origin: string;
  deviceName: string;
  fetcher: MobileRedemptionFetch;
}): Promise<string> {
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
  return body.credential;
}
