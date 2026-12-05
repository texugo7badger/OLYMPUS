/**
 * /api/olympus/media/pack — v0.1.24: the games/marketing asset pilot.
 *
 * Generates 1–4 images from a prompt list through the SAME image ladder the
 * Atelier uses (free Pollinations by default, BYOK only when a key exists),
 * and saves each one in the Media Vault. It never touches an ad platform and
 * never spends without a BYOK model the user explicitly selected.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { saveAsset } from '@/lib/media-vault';
import {
  readImageProviderKeys, availableImageModels, buildGenerationRequest,
  parseProviderResponse, resolveImageBytes,
} from '@/lib/image-providers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const MAX_PROMPTS = 4;

export async function POST(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  try {
    const body = await req.json().catch(() => ({}));
    const raw = Array.isArray(body?.prompts) ? body.prompts : [];
    const prompts = raw
      .map((p: unknown) => String(p ?? '').trim())
      .filter(Boolean)
      .slice(0, MAX_PROMPTS);
    if (prompts.length === 0) {
      return NextResponse.json({ ok: false, error: 'prompts[] is required (1–4)' }, { status: 400, headers: NO_CACHE_HEADERS });
    }
    const keys = readImageProviderKeys();
    const catalog = availableImageModels(keys);
    const chosen = catalog.find((m) => m.id === body?.model) ?? catalog.find((m) => m.available)!;
    if (!chosen.available) {
      return NextResponse.json({
        ok: false,
        error: `model '${chosen.id}' needs ${chosen.needsKey} — set it in the API Keys dialog; the free lane is always available`,
        needsKey: chosen.needsKey,
      }, { status: 400, headers: NO_CACHE_HEADERS });
    }
    const width = Number(body?.width) || 768;
    const height = Number(body?.height) || 768;
    const assets: Array<{ id: string; filename: string; path: string; model: string; prompt: string }> = [];
    const errors: Array<{ prompt: string; error: string }> = [];
    for (let i = 0; i < prompts.length; i++) {
      const prompt = prompts[i];
      try {
        const built = buildGenerationRequest(chosen.id, { prompt, width, height, keys });
        const r = await fetch(built.url, {
          method: built.method,
          headers: built.headers,
          ...(built.body ? { body: built.body } : {}),
          signal: AbortSignal.timeout(180_000),
        });
        if (!r.ok) {
          errors.push({ prompt, error: `HTTP ${r.status}${r.status === 429 ? ' (free lane rate-limited — retry in ~15s)' : ''}` });
          continue;
        }
        const rawBytes = Buffer.from(await r.arrayBuffer());
        const parsed = parseProviderResponse(r.headers.get('content-type') || '', rawBytes);
        const { buf, mime } = await resolveImageBytes(parsed);
        const asset = saveAsset(buf, mime, `pack:${chosen.id}`);
        assets.push({ id: asset.id, filename: asset.filename, path: asset.imagePath, model: chosen.id, prompt });
      } catch (e: any) {
        errors.push({ prompt, error: e?.message || String(e) });
      }
      // The free lane is polite at ~1 image/15s; a short gap avoids a burst
      // that would 429 every remaining prompt.
      if (i < prompts.length - 1) await new Promise((r) => setTimeout(r, 1_500));
    }
    return NextResponse.json({
      ok: assets.length > 0,
      model: chosen.id,
      label: chosen.label,
      tier: chosen.tier,
      priceHint: chosen.priceHint,
      count: assets.length,
      assets,
      errors,
    }, { status: assets.length > 0 ? 200 : 502, headers: NO_CACHE_HEADERS });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || String(e) }, { status: 500, headers: NO_CACHE_HEADERS });
  }
}
