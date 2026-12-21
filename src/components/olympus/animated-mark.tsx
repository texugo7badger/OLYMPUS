/**
 * animated-mark.tsx — v0.2.4 / v0.2.5: the modern minimalist OLYMPUS mark
 * (one thin ring, the flat peak and one orbital dot) with a subtle rotating
 * dashed ring, theme-aware and disabled under stable/reduced motion.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

export default function AnimatedMark({ size = 132, className = '' }: { size?: number; className?: string }) {
  // CSS variables keep the mark in sync with the live theme (PC + mobile).
  const c = {
    gold: 'var(--olympus-gold, #D4A574)',
    purple: 'var(--olympus-purple, #9B7BAE)',
  };
  return (
    <svg width={size} height={size} viewBox="0 0 128 128" role="img" aria-label="OLYMPUS" className={`olympus-animated-mark ${className}`} data-animated-mark>
      <circle className="oly-ring-a" cx="64" cy="64" r="54" fill="none" stroke={c.gold} strokeWidth="2.5" strokeDasharray="4 6" opacity=".55" />
      <path d="M64 24 L104 104 L81 104 L64 64 L47 104 L24 104 Z" fill={c.gold} />
      <circle className="oly-dot-a" cx="64" cy="16" r="3.5" fill={c.purple} />
    </svg>
  );
}
