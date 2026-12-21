import type { Metadata, Viewport } from 'next';
import { readThemeState, themeVersion } from '@/lib/theme-manifest';
import { resolvePalette } from '@/lib/theme';

/**
 * /m — the installable OLYMPUS mobile companion (v0.0.85).
 *
 * The manifest is generated per request from the active theme; the icon route
 * renders the same mark in that palette. `scope: /m` covers the live widget
 * too, so the in-app switcher stays inside the installed window.
 *
 * v0.2.4 — the icon URLs carry the theme hash so the browser/PWA favicon and
 * apple-touch icon follow the active theme (violet, paper, ...) instead of a
 * stale gold icon, and the status-bar theme color matches the palette.
 */
export const dynamic = 'force-dynamic';

export function generateMetadata(): Metadata {
  const state = readThemeState();
  const version = themeVersion(state);
  return {
    title: 'OLYMPUS · mobile',
    description: 'The OLYMPUS companion — campaign, projects, prompts and voice.',
    applicationName: 'OLYMPUS Mobile',
    manifest: '/m/manifest.webmanifest',
    appleWebApp: {
      capable: true,
      statusBarStyle: 'black-translucent',
      title: 'OLYMPUS',
    },
    icons: {
      icon: [{ url: `/m/icon/192?v=${version}`, sizes: '192x192', type: 'image/png' }],
      apple: [{ url: `/m/icon/180?v=${version}`, sizes: '180x180', type: 'image/png' }],
    },
    formatDetection: { telephone: false, email: false, address: false },
  };
}

export function generateViewport(): Viewport {
  const palette = resolvePalette(readThemeState());
  return {
    width: 'device-width',
    initialScale: 1,
    // v0.0.63 — pinch-zoom stays available (WCAG 1.4.4). The old maximumScale:1
    // locked the page at 100% on a phone.
    maximumScale: 5,
    userScalable: true,
    viewportFit: 'cover',
    themeColor: palette.bg,
  };
}

export default function MobileLayout({ children }: { children: React.ReactNode }) {
  return children;
}
