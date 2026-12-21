/**
 * /api/olympus/mobile/android — v0.2.5.
 *
 * Public metadata for the signed Android companion APK shown on the /m
 * connect screen (version, asset, size, SHA-256, signing). With
 * `?download=1` it redirects to the pinned GitHub release asset; the URL is
 * validated to be the OLYMPUS GitHub release host before redirecting.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type AndroidMeta = {
  version?: string;
  tag?: string;
  asset?: string;
  url?: string;
  size?: number;
  sha256?: string;
  minSdk?: number;
  targetSdk?: number;
  signing?: string;
};

function readAndroidMeta(): AndroidMeta | null {
  const roots = [process.env.OLYMPUS_ROOT, process.cwd()].filter((x): x is string => Boolean(x));
  for (const root of roots) {
    for (const rel of ['public/android.json', 'android.json']) {
      try {
        const raw = fs.readFileSync(path.join(root, rel), 'utf-8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.url === 'string' && typeof parsed.asset === 'string') return parsed;
      } catch { /* try the next location */ }
    }
  }
  return null;
}

export async function GET(req: NextRequest) {
  const meta = readAndroidMeta();
  if (!meta?.url) {
    return NextResponse.json({ ok: false, error: 'APK metadata is unavailable.' }, { status: 503, headers: NO_CACHE_HEADERS });
  }
  if (req.nextUrl.searchParams.get('download') === '1') {
    try {
      const target = new URL(meta.url);
      if (target.protocol !== 'https:' || target.hostname !== 'github.com' || !target.pathname.includes('/texugo7badger/OLYMPUS/releases/')) {
        return NextResponse.json({ ok: false, error: 'APK download URL is invalid.' }, { status: 502, headers: NO_CACHE_HEADERS });
      }
      return NextResponse.redirect(target.toString(), 302);
    } catch {
      return NextResponse.json({ ok: false, error: 'APK download URL is invalid.' }, { status: 502, headers: NO_CACHE_HEADERS });
    }
  }
  return NextResponse.json({
    ok: true,
    version: meta.version ?? '',
    tag: meta.tag ?? '',
    asset: meta.asset,
    url: meta.url,
    size: meta.size ?? 0,
    sha256: meta.sha256 ?? '',
    minSdk: meta.minSdk ?? 26,
    targetSdk: meta.targetSdk ?? 34,
    signing: meta.signing ?? 'APK Signature Scheme v2/v3',
  }, { headers: NO_CACHE_HEADERS });
}
