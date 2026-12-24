/**
 * Route-level capability boundary for revocable mobile device credentials.
 *
 * This is deliberately an exact method/path allowlist. Device credentials do
 * not inherit the full desktop session-token authority.
 *
 * License: AGPL-3.0-or-later.
 */

const MOBILE_DEVICE_ROUTES: Readonly<Record<string, ReadonlySet<string>>> = {
  GET: new Set([
    '/api/olympus/atlas/warden',
    '/api/olympus/briefing',
    '/api/olympus/costs',
    '/api/olympus/go-usage',
    '/api/olympus/global/resume',
    '/api/olympus/global/state',
    '/api/olympus/language',
    '/api/olympus/mobile/android',
    '/api/olympus/mobile/presence',
    '/api/olympus/mobile/tunnel',
    '/api/olympus/model-pulse',
    '/api/olympus/notify',
    '/api/olympus/projects',
    '/api/olympus/projects/github',
    '/api/olympus/projects/preview',
    '/api/olympus/prompt-queue',
    '/api/olympus/run-state',
    '/api/olympus/studio/state',
    '/api/olympus/theme',
    '/api/olympus/token-speed',
    '/api/olympus/version',
  ]),
  POST: new Set([
    '/api/olympus/action',
    '/api/olympus/atlas/warden',
    '/api/olympus/global/resume',
    '/api/olympus/global/chat',
    '/api/olympus/marks/send',
    '/api/olympus/mobile/presence',
    '/api/olympus/mobile/tunnel',
    '/api/olympus/projects/preview',
    '/api/olympus/prompt-queue',
    '/api/olympus/strategy-controls',
    '/api/olympus/studio/chat',
    '/api/olympus/studio/converse',
    '/api/olympus/studio/state',
    '/api/olympus/voice/listen',
    '/api/olympus/voice/speak',
    '/api/olympus/theme',
    '/api/olympus/walk/plan',
    '/api/olympus/walk/supervisor',
  ]),
  PUT: new Set(['/api/olympus/projects/active']),
  PATCH: new Set(['/api/olympus/prompt-queue']),
  DELETE: new Set(['/api/olympus/prompt-queue']),
};

export function isMobileDeviceRouteAllowed(method: string, pathname: string): boolean {
  if (typeof method !== 'string' || typeof pathname !== 'string') return false;
  if (!pathname.startsWith('/api/olympus/') || pathname.includes('\\') || pathname.includes('?') || pathname.includes('#')) {
    return false;
  }
  return MOBILE_DEVICE_ROUTES[method.toUpperCase()]?.has(pathname) ?? false;
}

export function isMobileDeviceActionAllowed(method: string, pathname: string, action: string): boolean {
  if (!isMobileDeviceRouteAllowed(method, pathname)) return false;
  if (method.toUpperCase() === 'POST' && pathname === '/api/olympus/projects/preview') {
    return action === 'start' || action === 'stop' || action === 'stop-tunnel';
  }
  if (method.toUpperCase() === 'POST' && pathname === '/api/olympus/global/resume') {
    return action === 'request-resume-all' || action === 'approve-resume';
  }
  if (method.toUpperCase() === 'POST' && pathname === '/api/olympus/global/chat') {
    return action === 'prompt' || action === 'clear';
  }
  return true;
}
