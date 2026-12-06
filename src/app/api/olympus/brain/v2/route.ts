/**
 * /api/olympus/brain/v2 — v0.1.25: the measured Brain v2 scorecard.
 *
 * GET → the report written by `npm run brain:v2` (reports/brain-v2.json).
 *       Missing truth is an honest `ok:false` with the command to run,
 *       never an invented number.
 *
 * License: AGPL-3.0-or-later.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  const file = path.join(process.cwd(), 'reports', 'brain-v2.json');
  try {
    const report = JSON.parse(readFileSync(file, 'utf-8'));
    return NextResponse.json({ ok: true, report, path: file }, { headers: NO_CACHE_HEADERS });
  } catch (e: any) {
    return NextResponse.json({
      ok: false,
      error: 'brain-v2 report unavailable',
      hint: 'npm run brain:v2',
      path: file,
      detail: String(e?.message || e),
    }, { headers: NO_CACHE_HEADERS });
  }
}
