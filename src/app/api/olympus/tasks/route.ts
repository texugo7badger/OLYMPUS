/**
 * GET /api/olympus/tasks — the TASK SHEET route (v0.0.4 W1; W-D2+D3 the
 * v0.0.6 premium pass). A thin shell: the join lives in
 * src/lib/tasks-sheet.ts (buildTasksSheet) so a fixture lane can test the
 * running-hop ground truth (inFlight) + the whole-project projection.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import path from 'node:path';
import { NextResponse, NextRequest } from 'next/server';
import { buildTasksSheet } from '@/lib/tasks-sheet';
import { PROJECTS_DIR } from '@/lib/project-context';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get('lane');
  // v0.1.27 — panels pass the tab's SLUG (`aime`); the task sheet pins an
  // ABSOLUTE lane. Resolve the slug here so the pin is honored instead of
  // silently falling back to the newest campaign.
  const lane = raw && !raw.includes('/') && !raw.includes(path.sep)
    ? path.join(PROJECTS_DIR, raw)
    : raw;
  return NextResponse.json(buildTasksSheet({ lane }), { headers: NO_CACHE_HEADERS });
}
