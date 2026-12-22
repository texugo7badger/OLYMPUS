/**
 * global-tooltip.tsx — ONE portal tooltip for every `data-tip` (v0.0.24; v0.2.4).
 *
 * Renders ONE tooltip into <body> with `position: fixed`, delegated listeners,
 * edge detection, horizontal wrapping and **actual-size clamping** so narrow
 * tooltips on the left dock sit next to their icon instead of being pushed
 * to the center of the screen (the old clamp assumed MAX_W for every tip).
 * Themed with the active theme's CSS variables; 16px gap from the target.
 *
 * Contract:
 *   - any element with `data-tip="text"` gets a tooltip;
 *   - `data-tip-side="top|bottom|left|right"` sets the preference;
 *   - 400ms delay, 120ms fade, pointer-events none, aria-hidden;
 *   - hides on scroll, pointerdown, blur, visibilitychange.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

'use client';

import { useEffect, useRef, useState } from 'react';

type Side = 'top' | 'bottom' | 'left' | 'right';
type Rect = { left: number; top: number; right: number; bottom: number; width: number; height: number };

interface TipState {
  text: string;
  side: Side;
  rect: Rect;
  x: number;
  y: number;
  arrow: number;
  visible: boolean;
  placed: boolean;
}

const DELAY_MS = 400;
const GAP = 8;
const MAX_W = 320;
const EDGE = 8;

/**
 * Anchor to the visible text/children, not the full hit box. A flex-1 row
 * span can be hundreds of pixels wider than a short filename (e.g. Dockerfile)
 * — centering the tip on the row left the label floating far away from the
 * text the user was hovering.
 */
function targetRect(target: Element): Rect | null {
  const r = target.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  const fallback: Rect = { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  try {
    const range = document.createRange();
    range.selectNodeContents(target);
    const tr = range.getBoundingClientRect();
    range.detach?.();
    if (tr.width > 0 && tr.height > 0) {
      const left = Math.max(r.left, tr.left);
      const right = Math.min(r.right, tr.right);
      const top = Math.max(r.top, tr.top);
      const bottom = Math.min(r.bottom, tr.bottom);
      if (right - left > 0 && bottom - top > 0) {
        return { left, top, right, bottom, width: right - left, height: bottom - top };
      }
    }
  } catch { /* non-DOM / detached */ }
  return fallback;
}

function place(rect: Rect, preferred: Side, w: number, h: number): { side: Side; x: number; y: number; arrow: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let side = preferred;

  if (side === 'top' && rect.top - GAP - h < EDGE) side = 'bottom';
  else if (side === 'bottom' && rect.bottom + GAP + h > vh - EDGE) side = 'top';
  else if (side === 'left' && rect.left - GAP - w < EDGE) side = 'right';
  else if (side === 'right' && rect.right + GAP + w > vw - EDGE) side = 'left';

  if (side === 'left' || side === 'right') {
    const anchorY = rect.top + rect.height / 2;
    const x = side === 'left' ? rect.left - GAP : rect.right + GAP;
    const half = h / 2;
    const y = Math.min(Math.max(anchorY, half + EDGE), vh - half - EDGE);
    return { side, x, y, arrow: Math.max(6, Math.min(h - 6, anchorY - (y - half))) };
  }
  const anchorX = rect.left + rect.width / 2;
  const y = side === 'top' ? rect.top - GAP : rect.bottom + GAP;
  const half = w / 2;
  const x = Math.min(Math.max(anchorX, half + EDGE), vw - half - EDGE);
  return { side, x, y, arrow: Math.max(6, Math.min(w - 6, anchorX - (x - half))) };
}

function transformFor(side: Side): string {
  if (side === 'top') return 'translate(-50%, -100%)';
  if (side === 'bottom') return 'translate(-50%, 0)';
  if (side === 'left') return 'translate(-100%, -50%)';
  return 'translate(0, -50%)';
}

export default function GlobalTooltip() {
  const [tip, setTip] = useState<TipState | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const targetRef = useRef<Element | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);

  // Measure the real tooltip box, then clamp it against the viewport edges.
  useEffect(() => {
    if (!tip || tip.placed) return;
    const el = tipRef.current;
    if (!el) return;
    const w = el.offsetWidth || 160;
    const h = el.offsetHeight || 32;
    const next = place(tip.rect, tip.side, w, h);
    setTip((cur) => (cur ? { ...cur, ...next, placed: true, visible: true } : cur));
  }, [tip]);

  useEffect(() => {
    const clearTimer = () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const hide = () => {
      clearTimer();
      targetRef.current = null;
      setTip(null);
    };

    const onOver = (e: PointerEvent) => {
      const target = (e.target as Element | null)?.closest?.('[data-tip]') ?? null;
      if (!target) return;
      const text = target.getAttribute('data-tip')?.trim();
      if (!text) return;
      if (targetRef.current === target) return;
      clearTimer();
      targetRef.current = target;
      const preferred = (target.getAttribute('data-tip-side') as Side | null) || 'top';

      timerRef.current = setTimeout(() => {
        if (!target.isConnected) return;
        const rect = targetRect(target);
        if (!rect) return;
        setTip({ text, side: preferred, rect, x: -9999, y: -9999, arrow: 16, visible: false, placed: false });
      }, DELAY_MS);
    };

    const onOut = (e: PointerEvent) => {
      const target = (e.target as Element | null)?.closest?.('[data-tip]') ?? null;
      if (!target) return;
      if (targetRef.current === target) hide();
    };

    const onScroll = () => hide();
    const onDown = () => hide();
    const onVis = () => { if (document.hidden) hide(); };
    const onBlur = () => hide();

    document.addEventListener('pointerover', onOver, true);
    document.addEventListener('pointerout', onOut, true);
    document.addEventListener('scroll', onScroll, true);
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('blur', onBlur);
    return () => {
      clearTimer();
      document.removeEventListener('pointerover', onOver, true);
      document.removeEventListener('pointerout', onOut, true);
      document.removeEventListener('scroll', onScroll, true);
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  if (!tip) return null;
  const arrowStyle: React.CSSProperties = tip.side === 'top'
    ? { left: tip.arrow - 4, bottom: -5, borderTop: 'none', borderInlineStart: 'none' }
    : tip.side === 'bottom'
      ? { left: tip.arrow - 4, top: -5, borderBottom: 'none', borderInlineEnd: 'none' }
      : tip.side === 'left'
        ? { top: tip.arrow - 4, right: -5, borderBottom: 'none', borderInlineStart: 'none' }
        : { top: tip.arrow - 4, left: -5, borderTop: 'none', borderInlineEnd: 'none' };

  return (
    <div
      ref={tipRef}
      aria-hidden="true"
      className="olympus-tooltip fixed z-[300] pointer-events-none rounded-lg px-3 py-2 text-[10px] font-mono shadow-2xl"
      data-tooltip-side={tip.side}
      style={{
        left: tip.x,
        top: tip.y,
        transform: transformFor(tip.side),
        width: 'max-content',
        maxWidth: `min(${MAX_W}px, calc(100vw - 24px))`,
        whiteSpace: 'normal',
        overflowWrap: 'break-word',
        lineHeight: 1.5,
        color: 'var(--olympus-text, #E8E4DC)',
        background: 'linear-gradient(180deg, color-mix(in oklab, var(--olympus-panel, #111622) 94%, var(--olympus-gold, #D4A574) 6%), color-mix(in oklab, var(--olympus-bg, #0A0E16) 92%, var(--olympus-gold, #D4A574) 8%))',
        border: '1px solid color-mix(in oklab, var(--olympus-gold, #D4A574) 48%, transparent)',
        boxShadow: '0 12px 34px -12px rgba(0,0,0,.65), 0 0 0 1px color-mix(in oklab, var(--olympus-gold, #D4A574) 10%, transparent) inset, 0 0 22px -10px color-mix(in oklab, var(--olympus-gold, #D4A574) 55%, transparent)',
        opacity: tip.visible ? 1 : 0,
        transition: 'opacity 120ms ease',
      }}
    >
      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          insetInlineStart: 10,
          top: 0,
          height: 2,
          width: 22,
          borderRadius: 2,
          background: 'linear-gradient(90deg, var(--olympus-gold, #D4A574), color-mix(in oklab, var(--olympus-cyan, #6BAEB5) 70%, transparent))',
        }}
      />
      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          width: 8,
          height: 8,
          background: 'var(--olympus-panel, #111622)',
          border: '1px solid color-mix(in oklab, var(--olympus-gold, #D4A574) 48%, transparent)',
          transform: 'rotate(45deg)',
          ...arrowStyle,
        }}
      />
      {tip.text}
    </div>
  );
}
