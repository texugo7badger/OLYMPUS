/**
 * /api/olympus/presets — v0.1.68: optional user routing presets.
 *
 * GET  (read-auth)  → current preset document (automatic is the default).
 * POST (write-auth) → set-active | save | delete | mode-note
 *
 * Stored at ~/.olympus/user-presets.json (0600). Automatic routing stays the
 * default; presets are explicit opt-in configuration.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { PRESET_MODES, normalizePresetMode, readUserPresets, validatePreset, writeUserPresets } from '@/lib/user-presets';
import { strategyChangeGate } from '@/lib/strategy-gate';
import { freeActivationStatus } from '@/lib/strategy-controls';
import { readWeeklyPresets } from '@/lib/weekly-presets-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function weeklySafe() {
  try { return readWeeklyPresets(); } catch { return null; }
}

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  return NextResponse.json({
    ok: true,
    default: 'auto',
    ...readUserPresets(),
    weekly: weeklySafe(),
    free: freeActivationStatus(),
    gate: strategyChangeGate(),
  }, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: any = {};
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: 'invalid JSON' }, { status: 400, headers: NO_CACHE_HEADERS }); }
  // v0.2.11 — preset changes are routing changes: only while execution is paused.
  const gate = strategyChangeGate();
  if (!gate.allowed) {
    return NextResponse.json({ ok: false, code: gate.code, error: gate.reason, gate }, { status: 409, headers: NO_CACHE_HEADERS });
  }
  const action = String(body?.action || '');
  const doc = readUserPresets();
  const now = new Date().toISOString();
  if (action === 'set-active') {
    const normalized = String(body?.id || 'auto') === 'moderate' ? 'balanced' : String(body?.id || 'auto');
    const id = normalized;
    if (id !== 'auto' && !(PRESET_MODES as readonly string[]).includes(id) && !doc.presets.some((p) => p.id === id)) {
      return NextResponse.json({ ok: false, error: 'preset not found' }, { status: 404, headers: NO_CACHE_HEADERS });
    }
    doc.activePresetId = id;
  } else if (action === 'save') {
    const preset = { ...(body?.preset || {}), updatedAt: now };
    const errors = validatePreset(preset);
    if (errors.length) return NextResponse.json({ ok: false, error: errors.join('; ') }, { status: 400, headers: NO_CACHE_HEADERS });
    const idx = doc.presets.findIndex((p) => p.id === preset.id);
    if (idx >= 0) doc.presets[idx] = preset; else doc.presets = [...doc.presets, preset].slice(-20);
  } else if (action === 'delete') {
    const id = String(body?.id || '');
    doc.presets = doc.presets.filter((p) => p.id !== id);
    if (doc.activePresetId === id) doc.activePresetId = 'auto';
  } else if (action === 'mode-note') {
    const mode = normalizePresetMode(body?.mode);
    if (!mode || mode === 'custom') return NextResponse.json({ ok: false, error: 'unknown mode' }, { status: 400, headers: NO_CACHE_HEADERS });
    doc.modeNotes[mode] = String(body?.note || '').trim().slice(0, 280);
  } else {
    return NextResponse.json({ ok: false, error: "action must be set-active, save, delete or mode-note" }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  const saved = writeUserPresets(doc);
  if (!saved.ok) return NextResponse.json({ ok: false, error: saved.error }, { status: 500, headers: NO_CACHE_HEADERS });
  return NextResponse.json({
    ok: true,
    ...saved.doc,
    weekly: weeklySafe(),
    free: freeActivationStatus(),
    gate: strategyChangeGate(),
  }, { headers: NO_CACHE_HEADERS });
}
