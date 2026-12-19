import type { Session } from 'electron';

export const BROWSER_SESSION_PARTITION = 'persist:olympus-browserbox-v1';

const TRACKER_HOSTS = [
  'doubleclick.net',
  'googletagmanager.com',
  'google-analytics.com',
  'googlesyndication.com',
  'connect.facebook.net',
  'hotjar.com',
  'segment.io',
  'mixpanel.com',
  'amplitude.com',
  'scorecardresearch.com',
  'taboola.com',
  'outbrain.com',
  'criteo.com',
  'adsystem.com',
  'fingerprintjs.com',
];

function parsedUrl(raw: string): URL | null {
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

export function isAllowedBrowserUrl(raw: string): boolean {
  const url = parsedUrl(raw);
  return Boolean(
    url &&
    (url.protocol === 'https:' || url.protocol === 'http:') &&
    url.hostname &&
    !url.username &&
    !url.password,
  );
}

export function isBlockedTrackerRequest(raw: string): boolean {
  const url = parsedUrl(raw);
  if (!url || (url.protocol !== 'https:' && url.protocol !== 'http:')) return false;

  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  const isTrackerHost = TRACKER_HOSTS.some((domain) => host === domain || host.endsWith(`.${domain}`));
  const isFacebookPixel = (host === 'facebook.net' || host.endsWith('.facebook.net')) &&
    /\/.*\/fbevents(?:\.|\/|$)/i.test(url.pathname);
  return isTrackerHost || isFacebookPixel;
}

type BrowserSecurityApp = {
  on: (event: 'web-contents-created', listener: (event: unknown, contents: any) => void) => void;
};

/**
 * Apply browser-only controls to the dedicated BrowserBox session. The OLYMPUS
 * renderer session keeps its own permissions and response headers unchanged.
 */
export function installBrowserBoxSecurity(
  app: BrowserSecurityApp,
  browserSession: Session,
  appOrigin: string,
  openExternal: (url: string) => void,
): void {
  const trustedOrigin = parsedUrl(appOrigin)?.origin;
  if (!trustedOrigin) throw new Error('BrowserBox security requires a valid app origin');

  let sessionPolicyReady = false;
  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-attach-webview', (event: { preventDefault: () => void }, webPreferences: Record<string, any>, params: Record<string, any>) => {
      // Other app-owned webviews (previews/custom frames) keep their existing
      // behavior. This policy exclusively governs the named BrowserBox profile.
      if (params.partition !== BROWSER_SESSION_PARTITION) return;

      const embedderOrigin = parsedUrl(String(contents.getURL?.() || ''))?.origin;
      if (!sessionPolicyReady || embedderOrigin !== trustedOrigin || !isAllowedBrowserUrl(String(params.src || ''))) {
        event.preventDefault();
        return;
      }

      delete webPreferences.preload;
      delete webPreferences.additionalArguments;
      delete webPreferences.enableBlinkFeatures;
      webPreferences.nodeIntegration = false;
      webPreferences.nodeIntegrationInSubFrames = false;
      webPreferences.nodeIntegrationInWorker = false;
      webPreferences.contextIsolation = true;
      webPreferences.sandbox = true;
      webPreferences.webSecurity = true;
      webPreferences.allowRunningInsecureContent = false;
      webPreferences.webviewTag = false;
      webPreferences.plugins = false;
      params.allowpopups = false;
      params.partition = BROWSER_SESSION_PARTITION;
      webPreferences.partition = BROWSER_SESSION_PARTITION;
    });

    // Configure only the BrowserBox guest, not previews or custom frames that
    // deliberately use their own sessions.
    if (contents.session !== browserSession) return;

    contents.setWindowOpenHandler(({ url }: { url: string }) => {
      if (isAllowedBrowserUrl(url)) openExternal(url);
      return { action: 'deny' };
    });

    const blockUnsafeNavigation = (event: { preventDefault: () => void }, rawUrl: string) => {
      if (!isAllowedBrowserUrl(String(rawUrl || ''))) event.preventDefault();
    };
    contents.on('will-navigate', blockUnsafeNavigation);
    contents.on('will-redirect', blockUnsafeNavigation);
    contents.on('will-frame-navigate', blockUnsafeNavigation);
  });

  browserSession.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, (details, callback) => {
    callback({ cancel: isBlockedTrackerRequest(String(details.url || '')) });
  });
  browserSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  browserSession.setPermissionCheckHandler(() => false);
  sessionPolicyReady = true;
}
