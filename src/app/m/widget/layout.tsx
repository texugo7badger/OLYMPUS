import type { Metadata, Viewport } from 'next';
import { readThemeState, themeVersion } from '@/lib/theme-manifest';
import { resolvePalette } from '@/lib/theme';

/**
 * /m/widget — the installable OLYMPUS live widget (v0.0.85).
 *
 * Same icon and palette as /m; only the start surface differs. The manifest
 * is generated per request from the active theme. v0.2.4 — versioned icon
 * URLs and palette theme-color so the mobile icon follows the active theme.
 */
export const dynamic = 'force-dynamic';

export function generateMetadata(): Metadata {
  const state = readThemeState();
  const version = themeVersion(state);
  return {
    title: 'OLYMPUS · live widget',
    description: 'A live view of the campaign: progress, GO Plus buckets, hops and the terminal queue.',
    applicationName: 'OLYMPUS Live',
    manifest: '/m/widget/manifest.webmanifest',
    appleWebApp: {
      capable: true,
      statusBarStyle: 'black-translucent',
      title: 'OLYMPUS Live',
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
    maximumScale: 5,
    userScalable: true,
    viewportFit: 'cover',
    themeColor: palette.bg,
  };
}

export default function WidgetLayout({ children }: { children: React.ReactNode }) {
  return children;
}
