/**
 * desktop-notify.ts — v0.0.32 (Epic M): tray colors per notification type.
 *
 * The tray icon is the app's ambient state. A hop that finishes, a park, a
 * design question, a walk restart, a chat compaction and Callimachus cleaning
 * must be distinguishable at a glance, in the OLYMPUS palette — without
 * opening the window.
 *
 * This module lives in `electron/` on purpose: the Electron tsconfig compiles
 * only this directory, so importing `../src/lib/...` would move the common
 * root and break `dist-electron-tsc/main.js`. `src/lib/desktop-notify.ts`
 * mirrors the taxonomy for the API; `desktop-notify.test.mjs` pins both.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { deflateSync } from 'node:zlib';

export type NotifyType = 'ready' | 'error' | 'design' | 'walk' | 'compact' | 'curate' | 'learning';

export const NOTIFY_TYPES: NotifyType[] = ['ready', 'error', 'design', 'walk', 'compact', 'curate', 'learning'];

/** The OLYMPUS palette (src/app/globals.css) — no invented colors. */
export const NOTIFY_COLORS: Record<NotifyType, string> = {
  ready: '#7BAE8E',   // olympus-green — something is ready
  error: '#C4756A',   // olympus-red — an error is being investigated
  design: '#9B7BAE',  // olympus-purple — Athena / Hephaestus design
  walk: '#6BAEB5',    // olympus-cyan — the walk is (re)starting
  compact: '#C4A265', // olympus-amber-soft — chat/terminal compacting
  curate: '#D4A574',  // olympus-gold — Callimachus curating
  learning: '#9B7BAE', // olympus-purple — a new proven instinct
};

export const NOTIFY_LABELS: Record<NotifyType, string> = {
  ready: 'ready',
  error: 'error',
  design: 'design',
  walk: 'walk',
  compact: 'compact',
  curate: 'curate',
  learning: 'learning',
};

export function isNotifyType(value: unknown): value is NotifyType {
  return typeof value === 'string' && (NOTIFY_TYPES as string[]).includes(value);
}

const GOLD = '#D4A574';

function hexToRgb(hex: string): [number, number, number] {
  const v = hex.replace('#', '');
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}

// ── a minimal PNG encoder (no dependency) ────────────────────────────────
let crcTable: number[] | null = null;
function crc32(buf: Buffer): number {
  if (!crcTable) {
    crcTable = [];
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const byte of buf) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xff];
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(kind: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const type = Buffer.from(kind, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([type, data])), 0);
  return Buffer.concat([len, type, data, crc]);
}

export function encodePng(width: number, height: number, rgba: Buffer): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // RGBA
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 4 + 1)] = 0; // filter none
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * A 32×32 tray dot: the type color, a 2 px gold ring, transparent outside.
 * Simple on purpose — it must read at 16 px in a dark tray.
 */
export function trayPng(color: string, size = 32, ringColor = GOLD): Buffer {
  const [r, g, b] = hexToRgb(color);
  const [gr, gg, gb] = hexToRgb(ringColor);
  const rgba = Buffer.alloc(size * size * 4);
  const c = (size - 1) / 2;
  const outer = c - 0.5;
  const inner = outer - Math.max(2, Math.round(size / 10));
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = (y * size + x) * 4;
      const d = Math.hypot(x - c, y - c);
      if (d > outer || d < inner) continue; // transparent
      const isRing = d > inner + 1.5;
      rgba[i] = isRing ? gr : r;
      rgba[i + 1] = isRing ? gg : g;
      rgba[i + 2] = isRing ? gb : b;
      rgba[i + 3] = 255;
    }
  }
  return encodePng(size, size, rgba);
}

export interface ThemeMarkColors {
  accent: string;
  purple: string;
  bg: string;
  /** Chameleon marks (v0.0.36) — optional for old callers. */
  cyan?: string;
  green?: string;
  red?: string;
  amber?: string;
  blue?: string;
  teal?: string;
}

/**
 * Geometry mirrors public/logo.svg: two crossed orbits, a flat peak
 * and three dots on the theme background. Rendered 4x supersampled then
 * box-filtered so the 16px tray still reads and the 256px window/dock icon
 * stays crisp. No SVG rasterizer, no dependency.
 */
function originalMarkPng(colors: ThemeMarkColors, size: number): Buffer {
  const ss = 4;
  const S = Math.max(32, size * ss);
  const [ar, ag, ab] = hexToRgb(colors.accent);
  const [pr, pg, pb] = hexToRgb(colors.purple);
  const [br, bgc, bb] = hexToRgb(colors.bg);
  const P = (v: number) => v * S;
  const cx = P(0.5);
  const cy = P(0.5);
  const [cr, cg, cb] = hexToRgb(colors.cyan ?? colors.accent);
  const [gr, gg, gb] = hexToRgb(colors.green ?? colors.accent);
  const half = Math.max(1.5, S * 3 / 512);
  function orbit(angle: number) {
    const a = angle * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
    const rx = S * 224 / 512, ry = S * 86 / 512;
    return (x: number, y: number) => {
      const u = (x * cos + y * sin) / rx, v = (y * cos - x * sin) / ry;
      const error = u * u + v * v - 1;
      return error * error <= 4 * half * half * (u * u / (rx * rx) + v * v / (ry * ry));
    };
  }
  const ringA = orbit(-24), ringB = orbit(38);
  const peak: Array<[number, number]> = ([
    [256, 150], [352, 362], [300, 362], [256, 278], [212, 362], [160, 362],
  ] as Array<[number, number]>).map(([x, y]) => [P(x / 512), P(y / 512)] as [number, number]);
  function inPeak(x: number, y: number): boolean {
    let inside = false;
    for (let i = 0, j = peak.length - 1; i < peak.length; j = i, i += 1) {
      const [xi, yi] = peak[i];
      const [xj, yj] = peak[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  const rgba = Buffer.alloc(S * S * 4);
  const blend = (i: number, r: number, g: number, b: number, a: number): void => {
    const da = rgba[i + 3] / 255;
    const outA = a + da * (1 - a);
    if (outA <= 0) return;
    rgba[i] = Math.round((r * a + rgba[i] * da * (1 - a)) / outA);
    rgba[i + 1] = Math.round((g * a + rgba[i + 1] * da * (1 - a)) / outA);
    rgba[i + 2] = Math.round((b * a + rgba[i + 2] * da * (1 - a)) / outA);
    rgba[i + 3] = Math.round(outA * 255);
  };
  for (let y = 0; y < S; y += 1) {
    for (let x = 0; x < S; x += 1) {
      const i = (y * S + x) * 4;
      const d = Math.hypot(x - cx, y - cy);
      // Full-bleed opaque tile: no transparent corners / white launcher frame.
      blend(i, br, bgc, bb, 1);
      if (Math.abs(d - P(150 / 512)) <= half * .45) blend(i, ar, ag, ab, .28);
      if (ringA(x - cx, y - cy)) blend(i, ar, ag, ab, .62);
      if (ringB(x - cx, y - cy)) blend(i, cr, cg, cb, .48);
      if (inPeak(x, y)) blend(i, ar, ag, ab, 1);
      if ((x - cx) ** 2 + (y - P(112 / 512)) ** 2 <= P(9 / 512) ** 2) blend(i, pr, pg, pb, 1);
      if ((x - P(448 / 512)) ** 2 + (y - P(210 / 512)) ** 2 <= P(10 / 512) ** 2) blend(i, cr, cg, cb, 1);
      if ((x - P(64 / 512)) ** 2 + (y - P(330 / 512)) ** 2 <= P(9 / 512) ** 2) blend(i, gr, gg, gb, 1);
    }
  }
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0; let g = 0; let b = 0; let a = 0;
      for (let sy = 0; sy < ss; sy += 1) {
        for (let sx = 0; sx < ss; sx += 1) {
          const i = ((y * ss + sy) * S + (x * ss + sx)) * 4;
          const al = rgba[i + 3] / 255;
          r += rgba[i] * al;
          g += rgba[i + 1] * al;
          b += rgba[i + 2] * al;
          a += al;
        }
      }
      const n = ss * ss;
      const oi = (y * size + x) * 4;
      if (a > 0) {
        out[oi] = Math.round(r / a);
        out[oi + 1] = Math.round(g / a);
        out[oi + 2] = Math.round(b / a);
        out[oi + 3] = Math.round((a / n) * 255);
      }
    }
  }
  return encodePng(size, size, out);
}

/**
 * The window/taskbar icon in the user's palette: the OLYMPUS mark (a peak
 * inside a disc) rendered with the PNG encoder — no dependency, no SVG
 * rasterizer. 256px by default; the taskbar downsamples cleanly.
 */
export function themeMarkPng(colors: ThemeMarkColors, size = 256, iconId = 'classic'): Buffer {
  if (iconId === 'classic' || iconId === 'orbit') return originalMarkPng(colors, size);
  const [ar, ag, ab] = hexToRgb(colors.accent);
  const [pr, pg, pb] = hexToRgb(colors.purple);
  const [br, bgc, bb] = hexToRgb(colors.bg);
  const [cnr, cng, cnb] = hexToRgb(colors.cyan ?? colors.accent);
  const [gr, gg, gb] = hexToRgb(colors.green ?? colors.accent);
  const [rr, rg, rb] = hexToRgb(colors.red ?? colors.purple);
  const [amr, amg, amb] = hexToRgb(colors.amber ?? colors.accent);
  const [blr, blg, blb] = hexToRgb(colors.blue ?? colors.purple);
  const [tr, tg, tb] = hexToRgb(colors.teal ?? colors.cyan ?? colors.accent);
  const mix = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] => [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
  const accents: Array<[number, number, number]> = [
    [ar, ag, ab], [rr, rg, rb], [cnr, cng, cnb], [gr, gg, gb],
    [amr, amg, amb], [pr, pg, pb], [tr, tg, tb], [blr, blg, blb],
  ];
  const rgba = Buffer.alloc(size * size * 4);
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;
  const outer = size * 0.48;
  const ring = size * 0.035;
  // Triangle: apex (0.5, 0.24), base (0.24, 0.80)–(0.76, 0.80).
  const ax = size * 0.5, ay = size * 0.24;
  const bx = size * 0.24, by = size * 0.80;
  const dx = size * 0.76, dy = size * 0.80;
  const insideTriangle = (x: number, y: number): boolean => {
    const d1 = (x - dx) * (ay - dy) - (ax - dx) * (y - dy);
    const d2 = (x - bx) * (by - dy) - (bx - dx) * (y - dy);
    const d3 = (x - ax) * (ay - by) - (ax - bx) * (y - by);
    const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
    const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
    return !(hasNeg && hasPos);
  };
  const dotR = size * 0.035;
  const dotY = size * 0.17;
  // The selected logo family must reach the OS icon too.
  const orbit = iconId === 'orbit';
  const peakOnly = iconId === 'peak';
  const monogram = iconId === 'monogram';
  const orbitDots = orbit
    ? [[0.5, 0.20], [0.78, 0.5], [0.5, 0.80], [0.22, 0.5]].map(([x, y]) => [size * x, size * y])
    : [];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = (y * size + x) * 4;
      const d = Math.hypot(x - cx, y - cy);
      if (d > outer) continue;
      // ring
      const isRing = d > outer - ring;
      let r = br, g = bgc, b = bb;
      if (isRing) { r = ar; g = ag; b = ab; }
      if (monogram && !isRing && Math.abs(Math.hypot(x - cx, y - cy) - size * 0.30) < size * 0.012) { r = ar; g = ag; b = ab; }
      if (!peakOnly && !orbit && !monogram && !isRing && insideTriangle(x, y)) { r = ar; g = ag; b = ab; }
      if (peakOnly && !isRing && insideTriangle(x, y)) { r = ar; g = ag; b = ab; }
      if (orbit) {
        for (const [ox, oy] of orbitDots) {
          if (Math.hypot(x - ox, y - oy) <= size * 0.045) { r = ar; g = ag; b = ab; }
        }
      }
      if (!orbit && Math.hypot(x - cx, y - dotY) <= dotR) { r = pr; g = pg; b = pb; }
      rgba[i] = r; rgba[i + 1] = g; rgba[i + 2] = b; rgba[i + 3] = 255;
    }
  }
  return encodePng(size, size, rgba);
}

// ── notification policy (v0.0.52) ─────────────────────────────────────────
// The OS badge is not a log: it is a request for attention. One park is an
// event; 18 replayed historical parks are noise. This pure policy decides
// what deserves a native notification, without importing Electron.
export const NOTIFY_DUPLICATE_MS = 5 * 60_000;
export const NOTIFY_WALK_COOLDOWN_MS = 10 * 60_000;

export interface NotifyPolicyState {
  lastWalkAt: number;
  lastKey: string;
  lastKeyAt: number;
}

export const EMPTY_NOTIFY_STATE: NotifyPolicyState = { lastWalkAt: 0, lastKey: '', lastKeyAt: 0 };

export function decideNotification(input: {
  type: NotifyType;
  title: string;
  body: string;
  now: number;
  focused: boolean;
  state: NotifyPolicyState;
}): { show: boolean; reason: string; state: NotifyPolicyState } {
  const key = `${input.type}\u0000${input.title}\u0000${input.body}`;
  const state = { ...input.state };
  if (input.type === 'compact') return { show: false, reason: 'compaction is ambient', state };
  if (input.focused && input.type !== 'error') return { show: false, reason: 'window is focused', state };
  if (state.lastKey === key && input.now - state.lastKeyAt < NOTIFY_DUPLICATE_MS) {
    return { show: false, reason: 'duplicate within 5 min', state };
  }
  if (input.type === 'walk') {
    if (input.now - state.lastWalkAt < NOTIFY_WALK_COOLDOWN_MS) {
      return { show: false, reason: 'walk already announced', state };
    }
    state.lastWalkAt = input.now;
  }
  state.lastKey = key;
  state.lastKeyAt = input.now;
  return { show: true, reason: 'show', state };
}

/** The boot tail starts at the current file size: history is never replayed. */
export function initialNotifyOffset(size: number): number {
  return Number.isFinite(size) && size > 0 ? Math.floor(size) : 0;
}
