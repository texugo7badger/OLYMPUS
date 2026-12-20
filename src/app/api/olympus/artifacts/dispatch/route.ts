/**
 * /api/olympus/artifacts/dispatch — v0.1.80: artifact dispatch + routed
 * previews + Blender/Godot/Playwright MCP canary.
 *
 * GET  (read-auth)  → lane config + canary state (off by default).
 * POST (write-auth) → { action: 'route', path, kind?, mime?, projectSlug? }
 *                     { action: 'consent', mcp, granted: true|false }
 *                     { action: 'dispatch', path, ... } (validates canary consent)
 *
 * Consent lives in ~/.olympus/mcp-canary-consent.json (0600). The kill switch
 * env OLYMPUS_MCP_CANARY=0 / OLYMPUS_MCP_CANARY_KILL=1 overrides everything.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import {
  artifactDispatchConfig,
  canaryKillSwitch,
  canaryMcpEnabled,
  dispatchArtifact,
  routeArtifact,
  type CanaryConsent,
  type CanaryMcp,
} from '@/lib/artifact-dispatch';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function home(): string { return process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus'); }
function consentFile(): string { return path.join(home(), 'mcp-canary-consent.json'); }
function readConsent(): CanaryConsent {
  try {
    const raw = JSON.parse(fs.readFileSync(consentFile(), 'utf-8'));
    return raw && typeof raw === 'object' ? raw : {};
  } catch { return {}; }
}
function writeConsent(value: CanaryConsent): void {
  fs.mkdirSync(home(), { recursive: true });
  const file = consentFile();
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
}

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  const consent = readConsent();
  const kill = canaryKillSwitch();
  return NextResponse.json({
    ok: true,
    ...artifactDispatchConfig(),
    killSwitch: kill,
    canary: {
      blender: canaryMcpEnabled('blender', consent),
      godot: canaryMcpEnabled('godot', consent),
      playwright: canaryMcpEnabled('playwright', consent),
    },
  }, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: any = {};
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: 'invalid JSON' }, { status: 400, headers: NO_CACHE_HEADERS }); }
  const action = String(body?.action || '');
  if (action === 'route') {
    try {
      const artifact = routeArtifact({ path: body.path, kind: body.kind, mime: body.mime, projectSlug: body.projectSlug });
      return NextResponse.json({ ok: true, artifact }, { headers: NO_CACHE_HEADERS });
    } catch (e: any) {
      return NextResponse.json({ ok: false, error: e?.message || 'invalid artifact' }, { status: 400, headers: NO_CACHE_HEADERS });
    }
  }
  if (action === 'consent') {
    const mcp = String(body?.mcp || '') as CanaryMcp;
    if (!['blender', 'godot', 'playwright'].includes(mcp)) {
      return NextResponse.json({ ok: false, error: 'mcp must be blender | godot | playwright' }, { status: 400, headers: NO_CACHE_HEADERS });
    }
    const next: CanaryConsent = { ...readConsent(), [mcp]: body?.granted === true };
    writeConsent(next);
    return NextResponse.json({ ok: true, consent: next, enabled: canaryMcpEnabled(mcp, next) }, { headers: NO_CACHE_HEADERS });
  }
  if (action === 'dispatch') {
    const decision = dispatchArtifact({ path: body.path, kind: body.kind, mime: body.mime, projectSlug: body.projectSlug }, readConsent());
    return NextResponse.json({ ...decision }, { status: decision.ok ? 200 : 403, headers: NO_CACHE_HEADERS });
  }
  return NextResponse.json({ ok: false, error: "action must be 'route' | 'consent' | 'dispatch'" }, { status: 400, headers: NO_CACHE_HEADERS });
}
