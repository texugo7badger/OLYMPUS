/**
 * /api/olympus/run-ledger — v0.1.65: optional run ledger + free-lane telemetry.
 *
 * GET  (read-auth)  → flag state (default off), consent and recent entries.
 * POST (write-auth) → { action: 'grant' | 'revoke', confirm: true, scope? }
 *                     writes ~/.olympus/run-ledger-consent.json (0600).
 *
 * With OLYMPUS_RUN_LEDGER unset/0 the flag stays off and nothing is recorded.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import {
  RUN_LEDGER_SCHEMA, readRunLedger, readRunLedgerConsent, runLedgerEnabled,
  runLedgerHome, runLedgerRoutingSnapshot, writeRunLedgerConsent, type RunLedgerConsent,
} from '@/lib/run-ledger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  const home = runLedgerHome();
  const enabled = runLedgerEnabled();
  return NextResponse.json({
    ok: true,
    schema: RUN_LEDGER_SCHEMA,
    enabled,
    defaultOff: true,
    consent: readRunLedgerConsent(home),
    routing: runLedgerRoutingSnapshot(),
    entries: enabled ? readRunLedger(50, { home }) : [],
  }, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: any = {};
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: 'invalid JSON' }, { status: 400, headers: NO_CACHE_HEADERS }); }
  if (body?.confirm !== true) return NextResponse.json({ ok: false, error: 'confirm=true is required' }, { status: 400, headers: NO_CACHE_HEADERS });
  const action = String(body?.action || '');
  const now = new Date().toISOString();
  const home = runLedgerHome();
  let consent: RunLedgerConsent;
  if (action === 'grant') {
    consent = { granted: true, grantedAt: now, scope: body?.scope === 'free-lane-telemetry' ? 'free-lane-telemetry' : 'run-ledger' };
  } else if (action === 'revoke') {
    consent = { granted: false, revokedAt: now };
  } else {
    return NextResponse.json({ ok: false, error: "action must be 'grant' or 'revoke'" }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  const written = writeRunLedgerConsent(consent, home);
  return NextResponse.json({ ok: written, consent, enabled: runLedgerEnabled() && consent.granted && !consent.revokedAt }, { status: written ? 200 : 500, headers: NO_CACHE_HEADERS });
}
