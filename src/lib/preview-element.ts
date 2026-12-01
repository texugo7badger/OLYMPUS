/**
 * preview-element.ts — v0.1.12: turn a mark into an element, not a guess.
 *
 * The old mark carried only (x,y). Apollo had to infer the element from a
 * coordinate and was forbidden from opening the browser. This helper runs
 * inside the Electron <webview> and returns the element under the click:
 * stable selector, tag, id/classes, role, aria-label, text, rect, a small set
 * of computed styles and a short HTML snippet.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
export interface PreviewElement {
  selector: string;
  tag: string;
  id?: string;
  classes: string[];
  role?: string;
  ariaLabel?: string;
  testId?: string;
  text?: string;
  rect?: { x: number; y: number; width: number; height: number };
  styles?: Record<string, string>;
  html?: string;
}

function probeScript(x: number, y: number): string {
  return `(() => {
    try {
      const el = document.elementFromPoint(${Number(x) || 0}, ${Number(y) || 0});
      if (!el || el.nodeType !== 1) return null;
      const esc = (s) => (window.CSS && CSS.escape ? CSS.escape(String(s)) : String(s));
      const parts = [];
      let cur = el;
      while (cur && cur.nodeType === 1 && parts.length < 7) {
        let part = cur.tagName.toLowerCase();
        if (cur.id) { part = '#' + esc(cur.id); parts.unshift(part); break; }
        if (cur.classList && cur.classList.length) part += '.' + [...cur.classList].slice(0, 3).map(esc).join('.');
        let sib = cur, nth = 1;
        while ((sib = sib.previousElementSibling)) if (sib.tagName === cur.tagName) nth++;
        part += ':nth-of-type(' + nth + ')';
        parts.unshift(part);
        cur = cur.parentElement;
      }
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const styles = {};
      for (const k of ['color','backgroundColor','fontFamily','fontSize','fontWeight','display','position','borderRadius']) styles[k] = cs[k];
      return JSON.stringify({
        selector: parts.join(' > '),
        tag: el.tagName.toLowerCase(),
        id: el.id || undefined,
        classes: el.classList ? [...el.classList].slice(0, 12) : [],
        role: el.getAttribute('role') || undefined,
        ariaLabel: el.getAttribute('aria-label') || undefined,
        testId: el.getAttribute('data-testid') || el.getAttribute('data-test-id') || undefined,
        text: (el.innerText || el.textContent || '').trim().slice(0, 300) || undefined,
        rect: { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) },
        styles,
        html: el.outerHTML ? el.outerHTML.slice(0, 1800) : undefined,
      });
    } catch (e) { return null; }
  })()`;
}

export interface PreviewScreenshot {
  dataUrl: string;
  width?: number;
  height?: number;
}

export interface PreviewRecording {
  frames: string[];
  durationMs: number;
}

/** v0.1.13 — capture the preview surface as a PNG (Electron webview only). */
export async function capturePreviewScreenshot(url: string, width: number, height: number): Promise<PreviewScreenshot | null> {
  try {
    const api = (globalThis as any)?.window?.olympus?.captureWebview;
    if (typeof api !== 'function' || !url) return null;
    const rect = { x: 0, y: 0, width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
    const raw = await api(url, rect);
    if (!raw || typeof raw.dataUrl !== 'string' || !raw.dataUrl.startsWith('data:image/')) return null;
    return {
      dataUrl: raw.dataUrl,
      width: Number.isFinite(Number(raw.width)) ? Number(raw.width) : rect.width,
      height: Number.isFinite(Number(raw.height)) ? Number(raw.height) : rect.height,
    };
  } catch { return null; }
}

/** v0.1.13 — a 3–10s visual sample (JPEG frames) of the preview surface. */
export async function capturePreviewRecording(url: string, width: number, height: number, durationMs = 6000): Promise<PreviewRecording | null> {
  try {
    const api = (globalThis as any)?.window?.olympus?.recordWebview;
    if (typeof api !== 'function' || !url) return null;
    const rect = { x: 0, y: 0, width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
    const raw = await api(url, rect, durationMs);
    if (!raw || !Array.isArray(raw.frames) || raw.frames.length === 0) return null;
    const frames = raw.frames.filter((f: unknown) => typeof f === 'string' && String(f).startsWith('data:image/'));
    if (!frames.length) return null;
    return { frames, durationMs: Math.max(0, Number(raw.durationMs) || durationMs) };
  } catch { return null; }
}

/** Best-effort: the browser iframe lane cannot inspect a cross-origin DOM. */
export async function capturePreviewElement(url: string, x: number, y: number): Promise<PreviewElement | null> {
  try {
    const api = (globalThis as any)?.window?.olympus?.executeWebviewJs;
    if (typeof api !== 'function' || !url) return null;
    const raw = await api(url, probeScript(x, y));
    if (!raw) return null;
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed.selector !== 'string') return null;
    return parsed as PreviewElement;
  } catch {
    return null;
  }
}
