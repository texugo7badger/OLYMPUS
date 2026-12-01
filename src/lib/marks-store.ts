/**
 * marks-store.ts — v0.0.92: marks survive the window, the reload and the app.
 *
 * The large preview window used to keep the mark queue in localStorage only:
 * close the window, change machine, or open the phone and the batch was gone.
 * This store keeps one JSON file per project under ~/.olympus/marks, written
 * atomically, so the queue can be copied to Apollo (or Athena) later.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { PreviewMark } from './marks-format';

export type { PreviewMark };

const MAX_MARKS = 100;
const MAX_INSTRUCTION = 2000;
const MAX_PAGE = 1000;

function marksDir(): string {
  const home = process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
  return path.join(home, 'marks');
}

function safeSlug(slug: string): string {
  const clean = String(slug || '').trim().replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  return clean || '_global';
}

function marksPath(slug: string): string {
  return path.join(marksDir(), `${safeSlug(slug)}.json`);
}

/** Only paths inside the marks root are allowed into a prompt. */
function safeAssetPath(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value) return undefined;
  const root = path.resolve(marksDir());
  const resolved = path.resolve(value);
  return resolved === root || resolved.startsWith(root + path.sep) ? resolved : undefined;
}

function cleanScreenshot(input: any): PreviewMark['screenshot'] {
  if (!input || typeof input !== 'object') return undefined;
  const file = safeAssetPath(input.path);
  if (!file) return undefined;
  const width = Number(input.width);
  const height = Number(input.height);
  return {
    path: file,
    ...(Number.isFinite(width) && width > 0 ? { width: Math.round(width) } : {}),
    ...(Number.isFinite(height) && height > 0 ? { height: Math.round(height) } : {}),
    ...(typeof input.format === 'string' ? { format: input.format.slice(0, 12) } : {}),
    capturedAt: typeof input.capturedAt === 'string' ? input.capturedAt : new Date().toISOString(),
  };
}

function cleanRecording(input: any): PreviewMark['recording'] {
  if (!input || typeof input !== 'object') return undefined;
  const file = safeAssetPath(input.path);
  const framePaths = Array.isArray(input.framePaths)
    ? input.framePaths.map(safeAssetPath).filter((p: string | undefined): p is string => Boolean(p)).slice(0, 40)
    : [];
  if (!file && framePaths.length === 0) return undefined;
  const durationMs = Number(input.durationMs);
  return {
    ...(file ? { path: file } : {}),
    ...(framePaths.length ? { framePaths } : {}),
    durationMs: Number.isFinite(durationMs) ? Math.max(0, Math.round(durationMs)) : 0,
    format: file ? 'webm' : 'frames',
    capturedAt: typeof input.capturedAt === 'string' ? input.capturedAt : new Date().toISOString(),
  };
}

function cleanMark(input: any, slug: string): PreviewMark | null {
  const x = Number(input?.x);
  const y = Number(input?.y);
  const instruction = String(input?.instruction ?? '').trim().slice(0, MAX_INSTRUCTION);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !instruction) return null;
  const vw = Number(input?.viewport?.width);
  const vh = Number(input?.viewport?.height);
  return {
    id: typeof input?.id === 'string' && input.id.trim() ? input.id.trim().slice(0, 120) : `mark-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    x: Math.round(x),
    y: Math.round(y),
    page: String(input?.page ?? '/').trim().slice(0, MAX_PAGE) || '/',
    instruction,
    viewport: Number.isFinite(vw) && Number.isFinite(vh)
      ? { width: Math.max(0, Math.round(vw)), height: Math.max(0, Math.round(vh)) }
      : undefined,
    url: input?.url ? String(input.url).slice(0, MAX_PAGE) : undefined,
    element: input?.element && typeof input.element === 'object'
      ? {
        selector: String(input.element.selector ?? '').slice(0, 500),
        tag: String(input.element.tag ?? '').slice(0, 40),
        id: input.element.id ? String(input.element.id).slice(0, 200) : undefined,
        classes: Array.isArray(input.element.classes) ? input.element.classes.map(String).slice(0, 12) : [],
        role: input.element.role ? String(input.element.role).slice(0, 80) : undefined,
        ariaLabel: input.element.ariaLabel ? String(input.element.ariaLabel).slice(0, 300) : undefined,
        testId: input.element.testId ? String(input.element.testId).slice(0, 200) : undefined,
        text: input.element.text ? String(input.element.text).slice(0, 300) : undefined,
        rect: input.element.rect,
        styles: input.element.styles,
        html: input.element.html ? String(input.element.html).slice(0, 1800) : undefined,
      }
      : undefined,
    screenshot: cleanScreenshot(input?.screenshot),
    recording: cleanRecording(input?.recording),
    vision: input?.vision ? String(input.vision).slice(0, 2000) : undefined,
    createdAt: typeof input?.createdAt === 'string' ? input.createdAt : new Date().toISOString(),
  };
}

export function readMarks(slug: string): PreviewMark[] {
  try {
    const raw = JSON.parse(fs.readFileSync(marksPath(slug), 'utf-8'));
    if (!Array.isArray(raw)) return [];
    return raw.map((m) => cleanMark(m, slug)).filter((m): m is PreviewMark => Boolean(m)).slice(-MAX_MARKS);
  } catch {
    return [];
  }
}

export function writeMarks(slug: string, marks: any[]): PreviewMark[] {
  const clean = (Array.isArray(marks) ? marks : [])
    .map((m) => cleanMark(m, slug))
    .filter((m): m is PreviewMark => Boolean(m))
    .slice(-MAX_MARKS);
  const file = marksPath(slug);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(clean, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
  try { fs.chmodSync(file, 0o600); } catch { /* best effort */ }
  return clean;
}

export function addMark(slug: string, mark: any): PreviewMark[] {
  const next = cleanMark(mark, slug);
  if (!next) return readMarks(slug);
  return writeMarks(slug, [...readMarks(slug), next]);
}

export function removeMark(slug: string, id: string): PreviewMark[] {
  return writeMarks(slug, readMarks(slug).filter((m) => m.id !== id));
}

export function clearMarks(slug: string): PreviewMark[] {
  return writeMarks(slug, []);
}
