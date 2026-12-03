/**
 * /api/olympus/preview/share — v0.0.79: create, list and revoke share links.
 *
 * POST   { project, ttlHours? } → a scoped, expiring link to the running preview
 * GET    ?project               → the metadata (never the token/hash)
 * DELETE { id }                 → revoke (the record stays, revokedAt set)
 *
 * The link is a capability for ONE preview; it never carries the OLYMPUS
 * session. The public URL is built from the request host (the tunnel when the
 * request came through it), so the same call works locally and remotely.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { status as managerStatus, start as startDevServer } from '@/lib/dev-server-manager';
import { probeDevServer } from '@/lib/dev-server-probe';
import { getProject } from '@/lib/project-context';
import { createShare, listShares, revokeShare } from '@/lib/preview-share';
import { startPreviewTunnel, stopPreviewTunnel } from '@/lib/preview-tunnel';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function publicOrigin(req: NextRequest): string {
  const proto = req.headers.get('x-forwarded-proto') || req.nextUrl.protocol.replace(':', '') || 'http';
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || req.nextUrl.host;
  return `${proto}://${host}`;
}

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  const project = req.nextUrl.searchParams.get('project') || undefined;
  return NextResponse.json({ ok: true, shares: listShares(project) }, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: 'invalid JSON' }, { status: 400 }); }
  const project = String(body?.project || '').trim();
  if (!project) return NextResponse.json({ ok: false, error: 'project is required' }, { status: 400 });

  // v0.1.17 — the share must be SELF-SUFFICIENT. The old route returned 409
  // whenever the preview was closed, and on a tunnel timeout it fell back to
  // the HTML-rewriting proxy — which breaks a Next app's chunks, API calls and
  // login. Now the preview starts from the share request and the link is only
  // returned after cloudflared publishes a healthy URL.
  let st = await managerStatus(project).catch(() => null);
  let port = st?.port ?? getProject(project)?.livePreviewPort ?? null;
  let probe = port ? await probeDevServer(port, 2500) : null;

  if (!probe?.running) {
    const started = await startDevServer(project, port ?? undefined).catch((e: any) => ({ ok: false, error: e?.message || String(e), port: null }));
    if (!started?.ok) {
      return NextResponse.json({
        ok: false,
        error: `the preview could not start — ${started?.error || 'the dev server refused the start'}`,
      }, { status: 502, headers: NO_CACHE_HEADERS });
    }
    port = started.port ?? port ?? getProject(project)?.livePreviewPort ?? null;
    if (!port) {
      return NextResponse.json({ ok: false, error: 'the preview started without a port' }, { status: 502, headers: NO_CACHE_HEADERS });
    }
    // Start/probe the real app before opening a public door to it.
    const deadline = Date.now() + 75_000;
    while (Date.now() < deadline) {
      probe = await probeDevServer(port, 2500);
      if (probe.running) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }

  if (!port || !probe?.running) {
    return NextResponse.json({
      ok: false,
      error: `the preview server did not answer on :${port ?? '?'} — start it once from Live Preview and retry`,
    }, { status: 502, headers: NO_CACHE_HEADERS });
  }

  const ttlHours = Number(body?.ttlHours) || 24;
  // The cloudflared quick tunnel gives the ANIMATED app at the root of an
  // HTTPS host. No HTML rewrite, no OLYMPUS session, and the recipient can
  // use the app's own login/cookies (AIME friends sign in on the real origin).
  const tunnel = await startPreviewTunnel(port, 90_000).catch((e: any) => null);
  if (!tunnel?.running || !tunnel.url) {
    return NextResponse.json({
      ok: false,
      error: 'cloudflared did not publish a healthy tunnel URL — see ~/.olympus/preview-tunnel-' + port + '.log',
    }, { status: 502, headers: NO_CACHE_HEADERS });
  }

  const { share, token } = createShare({ project, port, url: tunnel.url, ttlHours });
  const proxyUrl = `${publicOrigin(req)}/share/preview/${token}`;
  return NextResponse.json({
    ok: true,
    id: share.id,
    url: tunnel.url,
    proxyUrl,
    mode: 'live-tunnel',
    live: true,
    expiresAt: share.expiresAt,
    project,
    port,
    tunnelPid: tunnel.pid,
    note: 'Live animated app through an unguessable HTTPS quick tunnel. The recipient uses the app login; the OLYMPUS session/vault is never exposed. Revoke kills the tunnel.',
  }, { headers: NO_CACHE_HEADERS });
}

export async function DELETE(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: 'invalid JSON' }, { status: 400 }); }
  const id = String(body?.id || '').trim();
  if (!id) return NextResponse.json({ ok: false, error: 'id is required' }, { status: 400 });
  const share = listShares().find((s) => s.id === id);
  const revoked = revokeShare(id);
  // v0.0.84 — revoke means the animated link dies too, not just the audit row.
  if (share?.port) {
    try { stopPreviewTunnel(share.port); } catch { /* the tunnel is best-effort */ }
  }
  return NextResponse.json({ ok: revoked, id, tunnelStopped: Boolean(share?.port) }, { status: revoked ? 200 : 404, headers: NO_CACHE_HEADERS });
}
