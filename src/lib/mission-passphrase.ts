/**
 * mission-passphrase.ts — v0.1.68: persistent Mission capsule passphrase.
 *
 * The user sets one passphrase (or lets OLYMPUS generate a strong one once)
 * and it is stored locally at ~/.olympus/mission-passphrase (0600). The
 * Settings screen uses it automatically for capsule encryption; changing it
 * or exporting it is explicit. Never sent to the network or written to logs.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const MISSION_PASSPHRASE_MIN = 8;

export function passphraseHome(env: Record<string, string | undefined> = process.env): string {
  return env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}

export function passphraseFile(home = passphraseHome()): string {
  return path.join(home, 'mission-passphrase');
}

export function validatePassphrase(value: unknown): string[] {
  const s = String(value ?? '');
  const errors: string[] = [];
  if (s.length < MISSION_PASSPHRASE_MIN) errors.push(`passphrase must be at least ${MISSION_PASSPHRASE_MIN} characters`);
  if (s.length > 256) errors.push('passphrase is too long (max 256)');
  if (/[\r\n]/.test(s)) errors.push('passphrase must be a single line');
  return errors;
}

export function generatePassphrase(): string {
  // 24 URL-safe chars = 18 random bytes (144 bits).
  return crypto.randomBytes(18).toString('base64url');
}

export function readMissionPassphrase(home = passphraseHome()): string | null {
  try {
    const v = fs.readFileSync(passphraseFile(home), 'utf-8').trim();
    return validatePassphrase(v).length === 0 ? v : null;
  } catch {
    return null;
  }
}

export function writeMissionPassphrase(value: string, home = passphraseHome()): { ok: boolean; error?: string } {
  const errors = validatePassphrase(value);
  if (errors.length) return { ok: false, error: errors.join('; ') };
  try {
    fs.mkdirSync(home, { recursive: true });
    const file = passphraseFile(home);
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, value + '\n', { mode: 0o600 });
    fs.renameSync(tmp, file);
    try { fs.chmodSync(file, 0o600); } catch { /* Windows */ }
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'write failed' };
  }
}

/** Return the stored passphrase, generating and saving one on first use. */
export function ensureMissionPassphrase(home = passphraseHome()): { passphrase: string; generated: boolean } {
  const existing = readMissionPassphrase(home);
  if (existing) return { passphrase: existing, generated: false };
  const fresh = generatePassphrase();
  writeMissionPassphrase(fresh, home);
  return { passphrase: fresh, generated: true };
}
