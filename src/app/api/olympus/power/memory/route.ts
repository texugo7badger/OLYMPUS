/**
 * /api/olympus/power/memory — v0.1.29.
 *
 * GET  → the honest OLYMPUS-owned process census (vault/preview/Playwright/
 *        lane/walker), with RSS per process. Read-only.
 * POST → { action: 'clean' } stops every alive walker + managed preview, kills
 *        the lane/chat servers, then reaps only the remaining owned processes.
 *        It never touches the user's foreign OpenCode harness.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { censusOwnedProcesses, reapOwnedProcesses } from '@/lib/owned-processes';
import { list as listPreviews, stop as stopPreview } from '@/lib/dev-server-manager';
import { listSupervisors, stopSupervisor } from '@/lib/hop-runtime/supervisor';
import { shutdownHopServers, reapOrphanHopServers } from '@/lib/hop-runtime/warm-server';
import { cleanupServerAsync } from '@/lib/opencode-session';
import { setPaused } from '@/lib/atlas-pause';
import { resetResourceCache, sampleResourcesAsync } from '@/lib/resource-governor';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({ ok: true, census: censusOwnedProcesses() }, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  if (String(body?.action || '') !== 'clean') {
    return NextResponse.json({ ok: false, error: "action must be 'clean'" }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  const before = censusOwnedProcesses();
  const stopped: string[] = [];
  const failures: string[] = [];
  // Walkers first: pause the lane so nothing restarts the walk we are ending.
  try {
    for (const view of listSupervisors()) {
      const slug = view.state?.slug;
      if (!slug || !view.alive) continue;
      try {
        setPaused(slug, 'memory clean — campaign stopped');
        const result = stopSupervisor(slug, 'memory clean — campaign stopped');
        if (result.ok) stopped.push(`walk:${slug}`);
        else failures.push(`walk:${slug}: ${result.reason || 'stop refused'}`);
      } catch (e: any) {
        failures.push(`walk:${slug}: ${e?.message || e}`);
      }
    }
  } catch { /* best effort */ }
  // Managed previews.
  try {
    for (const server of await listPreviews()) {
      if (!(server.state === 'running' || server.state === 'starting' || server.running)) continue;
      try {
        const result = await stopPreview(server.slug);
        if (result?.ok) stopped.push(`preview:${server.slug}`);
        else failures.push(`preview:${server.slug}: ${result?.error || 'stop refused'}`);
      } catch (e: any) {
        failures.push(`preview:${server.slug}: ${e?.message || e}`);
      }
    }
  } catch { /* no managed previews */ }
  try { shutdownHopServers(); } catch { /* in-memory lanes */ }
  try { reapOrphanHopServers(); } catch { /* detached lanes */ }
  try { await cleanupServerAsync(); } catch { /* chat fleet already down */ }
  // Playwright/Chromium children of the dead fleet have no manager; reap them
  // by ownership evidence only.
  const reaped = await reapOwnedProcesses();
  resetResourceCache();
  const after = censusOwnedProcesses();
  return NextResponse.json(
    {
      ok: true,
      stopped,
      failures,
      reaped: reaped.killed,
      survived: reaped.survived,
      before,
      after,
      resources: await sampleResourcesAsync({ cacheMs: 0 }),
    },
    { headers: NO_CACHE_HEADERS },
  );
}
