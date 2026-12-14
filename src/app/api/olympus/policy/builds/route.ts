/**
 * /api/olympus/policy/builds — v0.1.48: builds are data, validated on save,
 * refused on install when a required subscription is missing.
 *
 * GET  → shipped + user builds with hashes + installed record + subscriptions.
 * POST → { action: 'save', build } (validate + write user build)
 *        { action: 'install', id } (refuse if a required subscription is absent)
 *        { action: 'delete', id } (remove a user build only)
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import {
  detectInstalledSubscriptions,
  installPolicyBuild,
  listUserBuilds,
  readBuildRecords,
  saveUserBuild,
  userBuildsDir,
} from '@/lib/policy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function publicRecord(r: { file: string; build: any; hash: string | null; valid: boolean; problems: string[] }) {
  return {
    file: r.file,
    id: r.build?.id ?? null,
    name: r.build?.name ?? null,
    base: r.build?.base ?? null,
    strategy: r.build?.strategy ?? null,
    requires: r.build?.requires ?? [],
    hash: r.hash,
    valid: r.valid,
    problems: r.problems,
  };
}

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  let installed: unknown = null;
  try { installed = JSON.parse(fs.readFileSync(path.join(userBuildsDir(), 'installed.json'), 'utf-8')); } catch { /* none */ }
  const shipped = readBuildRecords();
  const user = listUserBuilds();
  return NextResponse.json({
    ok: true,
    shipped: shipped.map(publicRecord),
    user: user.map(publicRecord),
    installed,
    subscriptions: detectInstalledSubscriptions(),
  }, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  const body = await req.json().catch(() => ({} as any));
  const action = typeof body?.action === 'string' ? body.action : '';
  try {
    if (action === 'save') {
      const result = saveUserBuild(body?.build);
      if (!result.ok) {
        return NextResponse.json({ ok: false, code: 'INVALID_BUILD', error: result.error, problems: result.problems }, { status: 400, headers: NO_CACHE_HEADERS });
      }
      return NextResponse.json({ ok: true, build: result.build, hash: result.hash }, { headers: NO_CACHE_HEADERS });
    }
    if (action === 'install') {
      const id = typeof body?.id === 'string' ? body.id : '';
      const result = installPolicyBuild(id, {
        available: Array.isArray(body?.available) ? body.available.map(String) : undefined,
      });
      if (!result.ok) {
        return NextResponse.json({ ...result, ok: false }, {
          status: result.code === 'MISSING_SUBSCRIPTION' ? 409 : result.code === 'BUILD_NOT_FOUND' ? 404 : 400,
          headers: NO_CACHE_HEADERS,
        });
      }
      return NextResponse.json({ ...result, ok: true }, { headers: NO_CACHE_HEADERS });
    }
    if (action === 'delete') {
      const id = typeof body?.id === 'string' ? body.id : '';
      if (!/^[a-z0-9][a-z0-9-]{0,31}$/.test(id)) {
        return NextResponse.json({ ok: false, error: 'invalid id' }, { status: 400, headers: NO_CACHE_HEADERS });
      }
      const file = path.join(userBuildsDir(), `${id}.json`);
      if (!fs.existsSync(file)) return NextResponse.json({ ok: false, error: 'user build not found' }, { status: 404, headers: NO_CACHE_HEADERS });
      fs.unlinkSync(file);
      return NextResponse.json({ ok: true, deleted: id }, { headers: NO_CACHE_HEADERS });
    }
    return NextResponse.json({ ok: false, error: `unknown action: ${action || '(missing)'}` }, { status: 400, headers: NO_CACHE_HEADERS });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || String(e) }, { status: 500, headers: NO_CACHE_HEADERS });
  }
}
