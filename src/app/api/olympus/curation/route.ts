/**
 * /api/olympus/curation — v0.1.62: weekly curation, simulations and discoveries.
 *
 * GET (read-auth): validates data/curation-flows.json and returns the public
 * view — provenance, cadence, flows and contribution prompts. The private
 * workspace path is never exposed and private content never enters the view.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import { requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { curationSummary, publicCurationView, validateCurationDocument, type CurationDocument } from '@/lib/curation-flows';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function dataFile(): string {
  const root = process.env.OLYMPUS_ROOT || process.cwd();
  return path.join(root, 'data', 'curation-flows.json');
}

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  let doc: CurationDocument;
  try {
    doc = JSON.parse(fs.readFileSync(dataFile(), 'utf-8')) as CurationDocument;
  } catch {
    return NextResponse.json({ ok: false, error: 'curation flows unavailable' }, { status: 404, headers: NO_CACHE_HEADERS });
  }
  const check = validateCurationDocument(doc);
  if (!check.ok) {
    return NextResponse.json({ ok: false, error: 'curation flows invalid', errors: check.errors }, { status: 500, headers: NO_CACHE_HEADERS });
  }
  return NextResponse.json({
    ok: true,
    ...publicCurationView(doc),
    summary: curationSummary(doc),
    privateWorkspaceSeparated: true,
  }, { headers: NO_CACHE_HEADERS });
}
