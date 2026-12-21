/**
 * animated-mark.tsx — v0.2.4: the OLYMPUS mark with the two orbit rings
 * actually spinning (the same orbit SVG geometry as landing/orbit.svg),
 * theme-aware and disabled under stable/reduced motion.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

export default function AnimatedMark({ size = 132, className = '' }: { size?: number; className?: string }) {
  // CSS variables keep the mark in sync with the live theme (PC + mobile).
  const c = {
    gold: 'var(--olympus-gold, #D4A574)',
    cyan: 'var(--olympus-cyan, #6BAEB5)',
    purple: 'var(--olympus-purple, #9B7BAE)',
    green: 'var(--olympus-green, #7BAE8E)',
  };
  return (
    <svg width={size} height={size} viewBox="0 0 128 128" role="img" aria-label="OLYMPUS" className={`olympus-animated-mark ${className}`} data-animated-mark>
      <g fill="none" stroke={c.gold}>
        <ellipse className="oly-ring-a" transform="rotate(-24 64 64)" cx="64" cy="64" rx="56" ry="22" strokeWidth="1.8" opacity=".62" />
        <ellipse className="oly-ring-b" transform="rotate(38 64 64)" cx="64" cy="64" rx="56" ry="22" strokeWidth="1.4" stroke={c.cyan} opacity=".48" />
        <circle cx="64" cy="64" r="38" strokeWidth="1.1" opacity=".28" />
      </g>
      <path d="M64 37.5 L88 90.5 L75 90.5 L64 69.5 L53 90.5 L40 90.5 Z" fill={c.gold} />
      <circle className="oly-dot-a" cx="64" cy="28" r="2.6" fill={c.purple} />
      <circle className="oly-dot-b" cx="112" cy="52.5" r="2.8" fill={c.cyan} />
      <circle className="oly-dot-c" cx="16" cy="82.5" r="2.6" fill={c.green} />
    </svg>
  );
}
