/**
 * POST /api/olympus/power/quit-cleanup — v0.0.96.
 *
 * Called by the Electron main on a real quit (X or tray → Quit). A closed
 * window must not leave a 3.4 GB preview or the chat/MCP fleet in the app
 * scope. Unlike hibernate, this stops every managed dev server and does NOT
 * write a wake-restore list.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextResponse } from 'next/server';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cleanupServerAsync } from '@/lib/opencode-session';
import { list, stop } from '@/lib/dev-server-manager';
import { listSupervisors, stopSupervisor } from '@/lib/hop-runtime/supervisor';
import { shutdownHopServers, reapOrphanHopServers } from '@/lib/hop-runtime/warm-server';
import { setPaused } from '@/lib/atlas-pause';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST() {
  const home = process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
  try { fs.writeFileSync(path.join(home, 'stopping.json'), JSON.stringify({ at: new Date().toISOString() }) + '\n', { mode: 0o600 }); } catch { /* best effort */ }
  const stopped: string[] = [];
  const failures: string[] = [];
  // v0.1.29 — CLOSE MEANS CLOSE. Stop every alive walker and pause its lane
  // before killing the lane servers; a detached walker must not survive the
  // window close. The user resumes explicitly after the next start.
  try {
    for (const view of listSupervisors()) {
      const slug = view.state?.slug;
      if (!slug || !view.alive) continue;
      try {
        setPaused(slug, 'OLYMPUS closed — campaign stopped');
        const result = stopSupervisor(slug, 'OLYMPUS closed — campaign stopped');
        if (result.ok) stopped.push(`walk:${slug}`);
        else failures.push(`walk:${slug}: ${result.reason || 'stop refused'}`);
      } catch (e: any) {
        failures.push(`walk:${slug}: ${e?.message || e}`);
      }
    }
  } catch { /* best effort */ }
  try { shutdownHopServers(); } catch { /* in-memory lanes */ }
  try { reapOrphanHopServers(); } catch { /* detached lanes whose owner died */ }
  try {
    for (const server of await list()) {
      if (!(server.state === 'running' || server.state === 'starting' || server.running)) continue;
      try {
        const result = await stop(server.slug);
        if (result.ok) stopped.push(server.slug);
        else failures.push(`${server.slug}: ${result.error || 'stop refused'}`);
      } catch (e: any) {
        failures.push(`${server.slug}: ${e?.message || e}`);
      }
    }
  } catch { /* best effort */ }
  cleanupServerAsync().catch(() => { /* the quit is already in motion */ });
  try { fs.unlinkSync(path.join(home, 'hibernation-devservers.json')); } catch { /* none */ }
  return NextResponse.json({ ok: true, stopped, failures });
}
