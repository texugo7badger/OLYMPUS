/**
 * themed-logo.tsx — v0.0.32: the OLYMPUS mark in the active theme.
 *
 * The static /logo.svg is gold; the status bar must show the palette the user
 * picked (and the icon family: classic, orbit, peak, monogram). Inline SVG,
 * four shapes, zero requests.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { resolvePalette } from '@/lib/theme';
import { useTheme } from '@/lib/theme-store';

export default function ThemedLogo({ iconId, size = 20 }: { iconId?: string; size?: number }) {
  const [theme] = useTheme();
  // CSS variables repaint instantly when the theme changes (even before React);
  // resolvePalette supplies the fallback values for the current theme.
  const palette = resolvePalette(theme);
  const c = {
    gold: `var(--olympus-gold, ${palette.gold})`,
    purple: `var(--olympus-purple, ${palette.purple})`,
    cyan: `var(--olympus-cyan, ${palette.cyan})`,
    green: `var(--olympus-green, ${palette.green})`,
  };
  const activeIcon = iconId || theme.iconId || 'classic';
  const common = { width: size, height: size, viewBox: '0 0 128 128', role: 'img' as const, 'aria-label': 'OLYMPUS', 'data-themed-logo': activeIcon };
  if (activeIcon === 'peak') {
    return (
      <svg {...common}>
        <circle cx="64" cy="64" r="54" fill="none" stroke={c.gold} strokeWidth="2.5" opacity=".38" />
        <path d="M64 24 L104 104 L81 104 L64 64 L47 104 L24 104 Z" fill={c.gold} />
        <circle cx="64" cy="16" r="3.5" fill={c.purple} />
      </svg>
    );
  }
  if (activeIcon === 'orbit') {
    return (
      <svg {...common}>
        <g fill="none" stroke={c.gold}>
          <ellipse cx="64" cy="64" rx="56" ry="22" strokeWidth="1.2" opacity=".45" transform="rotate(-24 64 64)" />
          <ellipse cx="64" cy="64" rx="56" ry="22" strokeWidth="1" opacity=".28" transform="rotate(38 64 64)" />
          <circle cx="64" cy="64" r="34" strokeWidth="1" opacity=".35" />
        </g>
        <path d="M 64 42 L 84 88 L 71 88 L 64 70 L 57 88 L 44 88 Z" fill={c.gold} />
        <circle cx="64" cy="34" r="2.6" fill={c.purple} />
        <circle cx="112" cy="48" r="3" fill={c.cyan} />
        <circle cx="20" cy="86" r="2.6" fill={c.green} />
      </svg>
    );
  }
  if (activeIcon === 'monogram') {
    return (
      <svg {...common}>
        <circle cx="64" cy="64" r="50" fill="none" stroke={c.gold} strokeWidth="2" opacity=".55" />
        <path d="M 64 22 L 92 96 L 36 96 Z" fill="none" stroke={c.gold} strokeWidth="4" strokeLinejoin="round" />
        <path d="M 64 54 L 76 82 L 52 82 Z" fill={c.gold} opacity=".8" />
        <circle cx="64" cy="22" r="4" fill={c.purple} />
      </svg>
    );
  }
  // classic — v0.2.5 canonical minimalist mark (public/logo.svg): one thin
  // ring, the flat peak and one orbital dot. No gradient, no glow, no extra
  // dots; the ring/peak follow the theme accent and the dot follows the theme.
  return (
    <svg {...common}>
      <circle cx="64" cy="64" r="54" fill="none" stroke={c.gold} strokeWidth="2.5" opacity=".38" />
      <path d="M64 24 L104 104 L81 104 L64 64 L47 104 L24 104 Z" fill={c.gold} />
      <circle cx="64" cy="16" r="3.5" fill={c.purple} />
    </svg>
  );
}
