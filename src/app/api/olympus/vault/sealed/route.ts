/**
 * /api/olympus/vault/sealed — v0.1.85: sealed vault (per-category compression,
 * verify-before-discard, memory fallback, encrypted export/import).
 *
 * GET  (read-auth)  → categories, budgets and rules.
 * POST (write-auth) → { action: 'compress', entries, budgets? }
 *                     { action: 'seal', entries, passphrase }
 *                     { action: 'unseal', envelope, passphrase }
 *
 * Pure computation: nothing is written to disk by this route.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { compressVault, sealVault, sealedVaultConfig, unsealVault, type VaultEntry } from '@/lib/sealed-vault';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  return NextResponse.json({ ok: true, ...sealedVaultConfig() }, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: any = {};
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: 'invalid JSON' }, { status: 400, headers: NO_CACHE_HEADERS }); }
  const entries: VaultEntry[] = Array.isArray(body?.entries) ? body.entries : [];
  const action = String(body?.action || '');
  if (action === 'compress') {
    const result = compressVault(entries, body?.budgets && typeof body.budgets === 'object' ? body.budgets : {});
    return NextResponse.json({ ok: true, kept: result.kept, pruned: result.pruned, counts: result.counts }, { headers: NO_CACHE_HEADERS });
  }
  if (action === 'seal') {
    try {
      const envelope = sealVault(entries, String(body?.passphrase || ''));
      return NextResponse.json({ ok: true, envelope }, { headers: NO_CACHE_HEADERS });
    } catch (e: any) {
      return NextResponse.json({ ok: false, error: e?.message || 'could not seal the vault' }, { status: 400, headers: NO_CACHE_HEADERS });
    }
  }
  if (action === 'unseal') {
    const result = unsealVault(body?.envelope, String(body?.passphrase || ''));
    return NextResponse.json({ ...result }, { status: result.ok ? 200 : 400, headers: NO_CACHE_HEADERS });
  }
  return NextResponse.json({ ok: false, error: "action must be 'compress' | 'seal' | 'unseal'" }, { status: 400, headers: NO_CACHE_HEADERS });
}
