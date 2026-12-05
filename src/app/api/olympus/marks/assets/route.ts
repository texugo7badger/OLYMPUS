/**
 * /api/olympus/marks/assets — v0.1.13: screenshot and recording files.
 *
 * The preview webview is captured by Electron (PNG screenshot, 2 fps JPEG
 * frames for a 3–10s sample). This route writes them under
 * `~/.olympus/marks/<slug>/<mark-id>/` and assembles the frames into WebM
 * with ffmpeg when it is available. The mark JSON keeps only paths; no base64
 * ever enters the queue or the Apollo prompt.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BYTES = 20 * 1024 * 1024;
const MAX_FRAMES = 40;

function marksRoot(): string {
  const home = process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
  return path.join(home, 'marks');
}

function safePart(value: unknown, max = 80): string {
  return String(value ?? '').trim().replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, max) || '';
}

/** v0.1.21 — a human-readable, sortable file stamp (2026-12-05T21-15-30). */
function fileStamp(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return String(Date.now());
  return d.toISOString().replace(/[:.]/g, '-').slice(0, 19);
}

function decodeDataUrl(dataUrl: unknown, kind: 'image' | 'video'): { buf: Buffer; ext: string; mime: string } | null {
  if (typeof dataUrl !== 'string') return null;
  const re = kind === 'image'
    ? /^data:(image\/(png|jpeg));base64,([A-Za-z0-9+/=\s]+)$/i
    : /^data:(video\/webm);base64,([A-Za-z0-9+/=\s]+)$/i;
  const m = re.exec(dataUrl);
  if (!m) return null;
  const mime = m[1].toLowerCase();
  const ext = mime === 'image/png' ? 'png' : mime === 'image/jpeg' ? 'jpg' : 'webm';
  const base64 = kind === 'image' ? m[3] : m[2];
  if (!base64) return null;
  const buf = Buffer.from(base64, 'base64');
  if (!buf.length || buf.length > MAX_BYTES) return null;
  const magicOk = ext === 'png'
    ? buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47
    : ext === 'jpg'
      ? buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff
      : buf.length > 4 && buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
  if (!magicOk) return null;
  return { buf, ext, mime };
}

function pngSize(buf: Buffer): { width?: number; height?: number } {
  if (buf.length < 24 || buf[0] !== 0x89 || buf[1] !== 0x50) return {};
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function writeFile(dir: string, name: string, buf: Buffer): string {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  fs.writeFileSync(file, buf, { mode: 0o600 });
  return file;
}

function encodeWebm(dir: string, frames: Array<{ buf: Buffer; ext: string }>): Promise<string | null> {
  return new Promise((resolve) => {
    const out = path.join(dir, 'recording.webm');
    const codec = frames[0]?.ext === 'png' ? 'png' : 'mjpeg';
    const args = [
      '-y', '-f', 'image2pipe', '-vcodec', codec, '-framerate', '2',
      '-i', '-',
      '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuv420p', '-b:v', '1M',
      out,
    ];
    const child = spawn('ffmpeg', args, { stdio: ['pipe', 'ignore', 'ignore'] });
    let settled = false;
    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch { /* gone */ }
      finish(null);
    }, 30_000);
    child.on('error', () => finish(null));
    child.on('close', (code) => finish(code === 0 && fs.existsSync(out) ? out : null));
    try {
      for (const frame of frames) child.stdin.write(frame.buf);
      child.stdin.end();
    } catch {
      try { child.kill('SIGKILL'); } catch { /* gone */ }
      finish(null);
    }
  });
}

export async function POST(req: NextRequest) {
  const authError = requireAuth(req);
  if (authError) return authError;
  let body: any = {};
  try { body = await req.json(); } catch {
    return NextResponse.json({ ok: false, error: 'invalid JSON' }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  const slug = safePart(body?.slug);
  const markId = safePart(body?.markId, 120);
  const kind = body?.kind === 'recording' ? 'recording' : body?.kind === 'screenshot' ? 'screenshot' : null;
  if (!slug || !markId || !kind) {
    return NextResponse.json({ ok: false, error: 'slug, markId and kind (screenshot|recording) are required' }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  const dir = path.join(marksRoot(), slug, markId);
  const capturedAt = new Date().toISOString();

  if (kind === 'screenshot') {
    const decoded = decodeDataUrl(body?.dataUrl, 'image');
    if (!decoded) {
      return NextResponse.json({ ok: false, error: 'dataUrl must be a PNG/JPEG image under 20 MB' }, { status: 400, headers: NO_CACHE_HEADERS });
    }
    const label = safePart(body?.label, 24) || 'mark';
    const file = writeFile(dir, `screenshot-${fileStamp(capturedAt)}-${label}.${decoded.ext}`, decoded.buf);
    const size = decoded.ext === 'png' ? pngSize(decoded.buf) : {};
    return NextResponse.json({
      ok: true,
      asset: {
        path: file,
        format: decoded.ext,
        width: Number(body?.width) > 0 ? Number(body.width) : size.width,
        height: Number(body?.height) > 0 ? Number(body.height) : size.height,
        capturedAt,
      },
    }, { headers: NO_CACHE_HEADERS });
  }

  // Recording: either a finished WebM data URL, or the frames Electron
  // captured. Frames are kept even when ffmpeg is unavailable.
  const durationMs = Math.max(0, Math.min(15_000, Number(body?.durationMs) || 0));
  const webm = decodeDataUrl(body?.dataUrl, 'video');
  if (webm) {
    const file = writeFile(dir, `recording-${fileStamp(capturedAt)}.webm`, webm.buf);
    return NextResponse.json({ ok: true, asset: { path: file, format: 'webm', durationMs, capturedAt } }, { headers: NO_CACHE_HEADERS });
  }

  const rawFrames = Array.isArray(body?.frames) ? body.frames.slice(0, MAX_FRAMES) : [];
  const frames = rawFrames.map((f: unknown) => decodeDataUrl(f, 'image')).filter(Boolean) as Array<{ buf: Buffer; ext: string }>;
  if (!frames.length) {
    return NextResponse.json({ ok: false, error: 'frames[] (images) or a WebM dataUrl is required' }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  const framePaths = frames.map((frame, i) => writeFile(path.join(dir, 'frames'), `frame-${String(i).padStart(3, '0')}.${frame.ext}`, frame.buf));
  const webmPath = await encodeWebm(dir, frames);
  return NextResponse.json({
    ok: true,
    asset: webmPath
      ? { path: webmPath, framePaths, format: 'webm', durationMs, capturedAt }
      : { framePaths, format: 'frames', durationMs, capturedAt },
  }, { headers: NO_CACHE_HEADERS });
}
