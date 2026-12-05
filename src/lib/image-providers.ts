/**
 * image-providers.ts — W-B IMAGE-GEN (v0.0.6-premio): the provider engine
 * behind the Atelier's generation + editing lanes. FREE + BYOK, exactly as
 * the user asked — the free lane always works (anonymous Pollinations), the
 * premium rungs unlock behind keys (the canonical ~/.olympus/api-configs
 * store set via the API Keys dialog; the legacy ~/.olympus/atelier.json
 * still satisfies, canonical wins).
 *
 *   FREE:      pollinations/flux        — anonymous, no key, $0 (the lane
 *                                          that carried every release).
 *   FAL (FAL_KEY):
 *     draft:   byok/sdxl-turbo          — fal-ai/fast-sdxl, ~$0.0002/img
 *     draft:   byok/flux-schnell        — fal-ai/flux/schnell, ~$0.003/img
 *     final:   byok/nano-banana-edit    — fal-ai/nano-banana/edit, ~$0.02
 *                                         (generation + img2img — the edit
 *                                         rung carries the source image).
 *   GOOGLE (GOOGLE_AI_KEY, legacy google_key):
 *     final:   byok/nano-banana        — gemini-3-pro-image-preview
 *                                         (generateContent, image modality —
 *                                         t2i + img2img via inline parts).
 *   LOCAL (ComfyUI on :8188 — no key):
 *     draft:   local/comfyui           — the user's GPU; a standard
 *                                         checkpoint + KSampler workflow.
 *   MUAPI (MUAPI_KEY — opt-in, pay-per-use):
 *     draft:   byok/muapi-flux-schnell / muapi-flux-dev / muapi-sdxl
 *     final:   byok/muapi-nano-banana / muapi-ideogram
 *                                         (submit + poll; the key stays on
 *                                         the server, never the browser).
 *
 * The request builders are PURE (testable shapes, no I/O); the response
 * parser handles the wire shapes. ComfyUI and Muapi use submit + poll, so
 * `generateImage()` is the single executor for every rung.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import fs from 'fs';
import path from 'path';
import os from 'os';

// ─── Keys: canonical store first, legacy fallback (the W-A doctrine) ───────

export interface ImageProviderKeys {
  pollinations?: string;
  fal?: string;
  google?: string;
  muapi?: string;
}

/** Read the image keys: api-configs.json canonical, atelier.json legacy. */
export function readImageProviderKeys(homeDir?: string): ImageProviderKeys {
  const home = homeDir ?? os.homedir();
  let keys: ImageProviderKeys = {};
  try {
    keys = JSON.parse(fs.readFileSync(path.join(home, '.olympus', 'atelier.json'), 'utf-8')) as ImageProviderKeys;
    // normalize the legacy field names onto the engine's
    if ((keys as any).pollinations_key) keys.pollinations = (keys as any).pollinations_key;
    if ((keys as any).google_key) keys.google = (keys as any).google_key;
  } catch { keys = {}; }
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(home, '.olympus', 'api-configs.json'), 'utf-8'));
    const pick = (k: string) => (typeof cfg?.[k] === 'string' && cfg[k].trim() ? cfg[k].trim() : null);
    const pk = pick('POLLINATIONS_KEY');
    const fk = pick('FAL_KEY');
    const gk = pick('GOOGLE_AI_KEY');
    const mk = pick('MUAPI_KEY');
    if (pk) keys.pollinations = pk;
    if (fk) keys.fal = fk;
    if (gk) keys.google = gk;
    if (mk) keys.muapi = mk;
  } catch { /* no canonical store — the legacy shape stands alone */ }
  return keys;
}

// ─── The catalog (the ladder, alive) ────────────────────────────────────────

export interface ImageModelOption {
  id: string;
  label: string;
  tier: 'free' | 'draft' | 'final';
  priceHint: string;
  /** Honest wall-clock estimate for this lane (not a guarantee). */
  timeHint: string;
  provider: 'pollinations' | 'fal' | 'google' | 'comfyui' | 'muapi';
  /** The env var that gates the rung (null = no key required). */
  needsKey: string | null;
  /** What is missing when the rung is not available (a key or a local service). */
  needs?: string;
  /** Unlocked by the keys in hand. */
  available: boolean;
  /** img2img (the edit lane). */
  supportsEdit: boolean;
}

export const IMAGE_MODELS: Omit<ImageModelOption, 'available'>[] = [
  { id: 'pollinations/flux', label: 'Pollinations FLUX', tier: 'free', priceHint: '$0', timeHint: '~10–20s', provider: 'pollinations', needsKey: null, supportsEdit: false },
  { id: 'local/comfyui', label: 'ComfyUI (local)', tier: 'draft', priceHint: '$0 · local GPU', timeHint: '~20–60s local', provider: 'comfyui', needsKey: null, needs: 'ComfyUI on :8188', supportsEdit: false },
  { id: 'byok/sdxl-turbo', label: 'SDXL Turbo', tier: 'draft', priceHint: '~$0.0002/img', timeHint: '~3–8s', provider: 'fal', needsKey: 'FAL_KEY', supportsEdit: false },
  { id: 'byok/flux-schnell', label: 'FLUX schnell', tier: 'draft', priceHint: '~$0.003/img', timeHint: '~5–12s', provider: 'fal', needsKey: 'FAL_KEY', supportsEdit: false },
  { id: 'byok/nano-banana-edit', label: 'Nano Banana (edit)', tier: 'final', priceHint: '~$0.02/img', timeHint: '~10–30s', provider: 'fal', needsKey: 'FAL_KEY', supportsEdit: true },
  { id: 'byok/nano-banana', label: 'Nano Banana (Google)', tier: 'final', priceHint: '~$0.02/img', timeHint: '~10–30s', provider: 'google', needsKey: 'GOOGLE_AI_KEY', supportsEdit: true },
  { id: 'byok/muapi-flux-schnell', label: 'Muapi · FLUX schnell', tier: 'draft', priceHint: 'Muapi credit', timeHint: '~15–60s', provider: 'muapi', needsKey: 'MUAPI_KEY', supportsEdit: false },
  { id: 'byok/muapi-flux-dev', label: 'Muapi · FLUX dev', tier: 'draft', priceHint: 'Muapi credit', timeHint: '~15–60s', provider: 'muapi', needsKey: 'MUAPI_KEY', supportsEdit: false },
  { id: 'byok/muapi-sdxl', label: 'Muapi · SDXL', tier: 'draft', priceHint: 'Muapi credit', timeHint: '~15–60s', provider: 'muapi', needsKey: 'MUAPI_KEY', supportsEdit: false },
  { id: 'byok/muapi-nano-banana', label: 'Muapi · Nano Banana', tier: 'final', priceHint: 'Muapi credit', timeHint: '~15–60s', provider: 'muapi', needsKey: 'MUAPI_KEY', supportsEdit: false },
  { id: 'byok/muapi-ideogram', label: 'Muapi · Ideogram V2', tier: 'final', priceHint: 'Muapi credit', timeHint: '~15–60s', provider: 'muapi', needsKey: 'MUAPI_KEY', supportsEdit: false },
];

/** The catalog + availability for the keys in hand and a live ComfyUI probe. */
export function availableImageModels(
  keys: ImageProviderKeys,
  opts: { comfyui?: boolean } = {},
): ImageModelOption[] {
  return IMAGE_MODELS.map((m) => {
    const available = m.provider === 'pollinations'
      ? true
      : m.provider === 'comfyui'
        ? opts.comfyui === true
        : m.provider === 'fal'
          ? !!keys.fal
          : m.provider === 'google'
            ? !!keys.google
            : !!keys.muapi;
    return { ...m, available };
  });
}

/** The local ComfyUI base URL (env override; the canonical default). */
export function comfyuiBase(): string {
  return (process.env.COMFYUI_URL || 'http://127.0.0.1:8188').replace(/\/+$/, '');
}

/** Is a ComfyUI server answering? Read-only; never installs anything. */
export async function probeComfyUi(fetchImpl: typeof fetch = fetch): Promise<boolean> {
  try {
    const r = await fetchImpl(`${comfyuiBase()}/system_stats`, { signal: AbortSignal.timeout(1_500) });
    return r.ok;
  } catch { return false; }
}

// ─── The pure request builders (no I/O — the shapes are the contract) ──────

export interface BuiltRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: string;
}

const FALLBACK_FREE = 'pollinations/flux';

export function buildGenerationRequest(
  modelId: string,
  opts: { prompt: string; width?: number; height?: number; seed?: number; keys: ImageProviderKeys },
): BuiltRequest {
  const m = IMAGE_MODELS.find((x) => x.id === modelId) ?? IMAGE_MODELS.find((x) => x.id === FALLBACK_FREE)!;
  const prompt = String(opts.prompt || '').trim();
  const w = Math.min(Math.max(Number(opts.width) || 768, 256), 1536);
  const h = Math.min(Math.max(Number(opts.height) || 768, 256), 1536);
  const seedQ = typeof opts.seed === 'number' && Number.isFinite(opts.seed) ? `&seed=${Math.floor(opts.seed)}` : '';

  if (m.provider === 'pollinations') {
    // The free lane — anonymous, no key. (POLLINATIONS_KEY powers the
    // EMBEDDINGS lane, not generation — the free tier IS the free tier.)
    return {
      method: 'GET',
      url: `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${w}&height=${h}&nologo=true${seedQ}`,
      headers: {},
    };
  }
  if (m.provider === 'comfyui' || m.provider === 'muapi') {
    // These rungs use submit + poll; generateImage() is the executor.
    throw new Error(`${m.label} uses submit + poll — call generateImage()`);
  }
  if (m.provider === 'fal') {
    const endpoint = m.id === 'byok/sdxl-turbo' ? 'https://fal.run/fal-ai/fast-sdxl' : 'https://fal.run/fal-ai/flux/schnell';
    return {
      method: 'POST',
      url: endpoint,
      headers: { Authorization: `Key ${opts.keys.fal}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, image_size: { width: w, height: h }, ...(typeof opts.seed === 'number' && Number.isFinite(opts.seed) ? { seed: Math.floor(opts.seed) } : {}) }),
    };
  }
  // Google — Nano Banana via generateContent (the image modality).
  return {
    method: 'POST',
    url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3-pro-image-preview:generateContent',
    headers: { 'x-goog-api-key': String(opts.keys.google ?? ''), 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
  };
}

export function buildEditRequest(
  modelId: string,
  opts: { prompt: string; imageDataUri: string; keys: ImageProviderKeys },
): BuiltRequest {
  const prompt = String(opts.prompt || '').trim();
  if (modelId === 'byok/nano-banana-edit') {
    return {
      method: 'POST',
      url: 'https://fal.run/fal-ai/nano-banana/edit',
      headers: { Authorization: `Key ${opts.keys.fal}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, image_url: opts.imageDataUri }),
    };
  }
  // Google Nano Banana edit — the source image rides as an inline part.
  const [meta, data] = String(opts.imageDataUri).split(',');
  const mimeMatch = meta.match(/^data:([^;]+)/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  return {
    method: 'POST',
    url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3-pro-image-preview:generateContent',
    headers: { 'x-goog-api-key': String(opts.keys.google ?? ''), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{
        parts: [
          { inline_data: { mime_type: mime, data: data ?? '' } },
          { text: prompt },
        ],
      }],
    }),
  };
}

// ─── The response parser (the three wire shapes) ────────────────────────────

export type ParsedProviderResponse =
  | { kind: 'image-bytes'; buf: Buffer; mime: string }
  | { kind: 'image-url'; url: string };

export function parseProviderResponse(contentType: string, raw: Buffer): ParsedProviderResponse {
  const ct = String(contentType || '').toLowerCase();
  if (ct.startsWith('image/')) {
    return { kind: 'image-bytes', buf: raw, mime: ct.split(';')[0] };
  }
  // JSON shapes: fal {images:[{url}]} | Google {candidates:[{content:{parts:[{inlineData}]}}]}
  let json: any = null;
  try { json = JSON.parse(raw.toString('utf-8')); } catch { return { kind: 'image-bytes', buf: raw, mime: 'image/png' }; }
  const falUrl = json?.images?.[0]?.url;
  if (typeof falUrl === 'string' && falUrl) return { kind: 'image-url', url: falUrl };
  const inline = json?.candidates?.[0]?.content?.parts?.find((p: any) => p?.inlineData?.data || p?.inline_data?.data);
  const b64 = inline?.inlineData?.data ?? inline?.inline_data?.data;
  const mime = inline?.inlineData?.mimeType ?? inline?.inline_data?.mime_type ?? 'image/png';
  if (typeof b64 === 'string' && b64) {
    return { kind: 'image-bytes', buf: Buffer.from(b64, 'base64'), mime };
  }
  // Google predict shapes (imagen): {predictions:[{bytesBase64Encoded}]}
  const imagenB64 = json?.predictions?.[0]?.bytesBase64Encoded;
  if (typeof imagenB64 === 'string' && imagenB64) {
    return { kind: 'image-bytes', buf: Buffer.from(imagenB64, 'base64'), mime: 'image/png' };
  }
  throw new Error(`unrecognized provider response shape (content-type ${contentType || 'none'})`);
}

/** Resolve bytes for a parsed response (fetching the image-url shape). */
export async function resolveImageBytes(
  parsed: ParsedProviderResponse,
  fetchImpl: typeof fetch = fetch,
): Promise<{ buf: Buffer; mime: string }> {
  if (parsed.kind === 'image-bytes') return { buf: parsed.buf, mime: parsed.mime };
  const r = await fetchImpl(parsed.url, { signal: AbortSignal.timeout(120_000) });
  if (!r.ok) throw new Error(`the provider's image fetch failed: HTTP ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  const mime = r.headers.get('content-type')?.startsWith('image/') ? r.headers.get('content-type')!.split(';')[0] : 'image/png';
  return { buf, mime };
}

// ─── ComfyUI — the local lane (submit + poll + /view) ──────────────────────

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The checkpoint: env override, else the first installed one (asked live). */
export async function resolveComfyCheckpoint(fetchImpl: typeof fetch = fetch): Promise<string> {
  const fromEnv = (process.env.COMFYUI_CHECKPOINT || '').trim();
  if (fromEnv) return fromEnv;
  try {
    const r = await fetchImpl(`${comfyuiBase()}/object_info/CheckpointLoaderSimple`, { signal: AbortSignal.timeout(3_000) });
    if (!r.ok) return '';
    const info: any = await r.json();
    const list = info?.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0];
    return Array.isArray(list) && list.length ? String(list[0]) : '';
  } catch { return ''; }
}

/** A standard SDXL/FLUX-compatible text-to-image workflow (pure shape). */
export function buildComfyWorkflow(opts: {
  prompt: string;
  negative?: string;
  width?: number;
  height?: number;
  seed?: number;
  checkpoint: string;
}): Record<string, any> {
  const w = Math.min(Math.max(Number(opts.width) || 1024, 256), 1536);
  const h = Math.min(Math.max(Number(opts.height) || 1024, 256), 1536);
  const seed = typeof opts.seed === 'number' && Number.isFinite(opts.seed) ? Math.floor(opts.seed) : Math.floor(Math.random() * 1_000_000_000);
  return {
    '3': { class_type: 'KSampler', inputs: { seed, steps: 25, cfg: 7, sampler_name: 'dpmpp_2m', scheduler: 'karras', denoise: 1, model: ['4', 0], positive: ['6', 0], negative: ['7', 0], latent_image: ['5', 0] } },
    '4': { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: opts.checkpoint } },
    '5': { class_type: 'EmptyLatentImage', inputs: { width: w, height: h, batch_size: 1 } },
    '6': { class_type: 'CLIPTextEncode', inputs: { text: String(opts.prompt || '').trim(), clip: ['4', 1] } },
    '7': { class_type: 'CLIPTextEncode', inputs: { text: String(opts.negative || 'blurry, low quality, watermark, text').trim(), clip: ['4', 1] } },
    '8': { class_type: 'VAEDecode', inputs: { samples: ['3', 0], vae: ['4', 2] } },
    '9': { class_type: 'SaveImage', inputs: { filename_prefix: 'olympus', images: ['8', 0] } },
  };
}

export async function generateComfyImage(opts: {
  prompt: string;
  negative?: string;
  width?: number;
  height?: number;
  seed?: number;
  checkpoint?: string;
}, fetchImpl: typeof fetch = fetch): Promise<{ buf: Buffer; mime: string; model: string }> {
  const base = comfyuiBase();
  const checkpoint = (opts.checkpoint || '').trim() || await resolveComfyCheckpoint(fetchImpl);
  if (!checkpoint) {
    throw new Error('ComfyUI has no checkpoint — add one to models/checkpoints or set COMFYUI_CHECKPOINT');
  }
  const workflow = buildComfyWorkflow({ ...opts, checkpoint });
  const submit = await fetchImpl(`${base}/prompt`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: workflow, client_id: 'olympus' }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!submit.ok) {
    const text = (await submit.text().catch(() => '')).slice(0, 300);
    throw new Error(`ComfyUI /prompt HTTP ${submit.status}${text ? `: ${text}` : ''}`);
  }
  const sj: any = await submit.json().catch(() => ({}));
  const promptId = sj?.prompt_id || sj?.id;
  if (!promptId) throw new Error('ComfyUI did not return a prompt_id');
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    await sleep(1_200);
    const h = await fetchImpl(`${base}/history/${encodeURIComponent(promptId)}`, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
    if (!h?.ok) continue;
    const hist: any = await h.json().catch(() => ({}));
    const entry = hist?.[promptId];
    if (!entry) continue;
    const images = entry?.outputs
      ? Object.values(entry.outputs as Record<string, any>).flatMap((o) => Array.isArray(o?.images) ? o.images : [])
      : [];
    const img: any = images[0];
    if (img?.filename) {
      const q = new URLSearchParams({
        filename: String(img.filename),
        subfolder: String(img.subfolder || ''),
        type: String(img.type || 'output'),
      });
      const v = await fetchImpl(`${base}/view?${q.toString()}`, { signal: AbortSignal.timeout(60_000) });
      if (!v.ok) throw new Error(`ComfyUI /view HTTP ${v.status}`);
      const buf = Buffer.from(await v.arrayBuffer());
      const mime = v.headers.get('content-type')?.split(';')[0] || 'image/png';
      return { buf, mime, model: 'local/comfyui' };
    }
    const status = String(entry?.status?.status_str || '');
    if (status === 'error') {
      const detail = JSON.stringify(entry?.status?.messages || {}).slice(0, 300);
      throw new Error(`ComfyUI generation failed${detail ? `: ${detail}` : ''}`);
    }
  }
  throw new Error('ComfyUI generation timed out (180s)');
}

// ─── Muapi — the opt-in cloud lane (submit + poll + result URL) ────────────

/** The Muapi base URL (env override for a proxy or a test server). */
export function muapiBase(): string {
  return (process.env.MUAPI_BASE || 'https://api.muapi.ai').replace(/\/+$/, '');
}

export const MUAPI_ENDPOINTS: Record<string, string> = {
  'byok/muapi-flux-schnell': 'flux-schnell-image',
  'byok/muapi-flux-dev': 'flux-dev-image',
  'byok/muapi-sdxl': 'sdxl',
  'byok/muapi-nano-banana': 'nano-banana',
  'byok/muapi-ideogram': 'ideogram-v2',
};

/** The submit body (pure shape; the key never leaves the server). */
export function buildMuapiRequest(modelId: string, opts: { prompt: string; width?: number; height?: number; seed?: number }) {
  const endpoint = MUAPI_ENDPOINTS[modelId];
  if (!endpoint) throw new Error(`unknown Muapi model '${modelId}'`);
  const w = Math.min(Math.max(Number(opts.width) || 1024, 256), 1536);
  const h = Math.min(Math.max(Number(opts.height) || 1024, 256), 1536);
  return {
    endpoint,
    url: `${muapiBase()}/api/v1/${endpoint}`,
    body: JSON.stringify({
      prompt: String(opts.prompt || '').trim(),
      width: w,
      height: h,
      ...(typeof opts.seed === 'number' && Number.isFinite(opts.seed) ? { seed: Math.floor(opts.seed) } : {}),
    }),
  };
}

function extractMuapiUrl(payload: any): string | null {
  const candidates = [
    payload?.outputs?.[0]?.url,
    payload?.outputs?.[0],
    payload?.output?.url,
    payload?.output,
    payload?.url,
    payload?.images?.[0]?.url,
    payload?.images?.[0],
    payload?.result?.url,
    payload?.result,
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && /^https?:\/\//i.test(c)) return c;
  }
  return null;
}

export async function generateMuapiImage(
  modelId: string,
  opts: { prompt: string; width?: number; height?: number; seed?: number; key: string },
  fetchImpl: typeof fetch = fetch,
): Promise<{ buf: Buffer; mime: string; model: string }> {
  const key = String(opts.key || '').trim();
  if (!key) throw new Error('MUAPI_KEY is not configured — set it in API Keys; the free/ComfyUI lanes stay available');
  const req = buildMuapiRequest(modelId, opts);
  const submit = await fetchImpl(req.url, {
    method: 'POST',
    headers: { 'x-api-key': key, 'Content-Type': 'application/json' },
    body: req.body,
    signal: AbortSignal.timeout(60_000),
  });
  if (!submit.ok) {
    const text = (await submit.text().catch(() => '')).slice(0, 300);
    throw new Error(`Muapi ${req.endpoint} HTTP ${submit.status}${text ? `: ${text}` : ''}`);
  }
  const sj: any = await submit.json().catch(() => ({}));
  const id = sj?.request_id || sj?.prediction_id || sj?.id;
  if (!id) throw new Error('Muapi did not return a request_id');
  const deadline = Date.now() + 240_000;
  while (Date.now() < deadline) {
    await sleep(1_500);
    const poll = await fetchImpl(`${muapiBase()}/api/v1/predictions/${encodeURIComponent(String(id))}/result`, {
      headers: { 'x-api-key': key },
      signal: AbortSignal.timeout(30_000),
    }).catch(() => null);
    if (!poll?.ok) continue;
    const payload: any = await poll.json().catch(() => ({}));
    const status = String(payload?.status || payload?.state || '').toLowerCase();
    if (['failed', 'error', 'cancelled'].includes(status)) {
      throw new Error(`Muapi generation ${status}: ${String(payload?.error || payload?.message || '').slice(0, 240)}`);
    }
    const url = extractMuapiUrl(payload);
    if (url) {
      const img = await fetchImpl(url, { signal: AbortSignal.timeout(120_000) });
      if (!img.ok) throw new Error(`Muapi result fetch HTTP ${img.status}`);
      const buf = Buffer.from(await img.arrayBuffer());
      const mime = img.headers.get('content-type')?.split(';')[0] || 'image/png';
      return { buf, mime, model: modelId };
    }
    if (['completed', 'succeeded', 'success', 'done'].includes(status) && !url) {
      throw new Error('Muapi completed without an image URL');
    }
  }
  throw new Error('Muapi generation timed out (240s)');
}

// ─── The single executor for every rung ────────────────────────────────────

export async function generateImage(
  modelId: string,
  opts: { prompt: string; width?: number; height?: number; seed?: number; keys: ImageProviderKeys; checkpoint?: string; negative?: string },
  fetchImpl: typeof fetch = fetch,
): Promise<{ buf: Buffer; mime: string; model: string }> {
  const m = IMAGE_MODELS.find((x) => x.id === modelId);
  if (!m) throw new Error(`unknown model '${modelId}'`);
  if (m.provider === 'comfyui') {
    return generateComfyImage(opts, fetchImpl);
  }
  if (m.provider === 'muapi') {
    return generateMuapiImage(modelId, { ...opts, key: String(opts.keys.muapi || '') }, fetchImpl);
  }
  const built = buildGenerationRequest(modelId, opts);
  const r = await fetchImpl(built.url, {
    method: built.method,
    headers: built.headers,
    ...(built.body ? { body: built.body } : {}),
    signal: AbortSignal.timeout(180_000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}${r.status === 429 ? ' (rate-limited — retry in ~15s)' : ''}`);
  const parsed = parseProviderResponse(r.headers.get('content-type') || '', Buffer.from(await r.arrayBuffer()));
  const { buf, mime } = await resolveImageBytes(parsed, fetchImpl);
  return { buf, mime, model: modelId };
}
