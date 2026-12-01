/**
 * /api/olympus/ping — v0.1.13: the minimal liveness probe.
 *
 * Unlike `/health` (which audits ports, auth, MCP, queue and brain state),
 * this route does no I/O: the Electron boot/watchdog can ask "is the server
 * answering?" without waiting for a subsystem audit or a dead-port timeout.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextResponse } from 'next/server';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET() {
  return NextResponse.json({ ok: true, now: Date.now() }, { headers: NO_CACHE_HEADERS });
}
