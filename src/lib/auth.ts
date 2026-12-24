/**
 * Olympus Auth Middleware — bearer-token authentication for mutating API
 * routes when running in `lan` or `tunnel` network mode. In `local` mode no
 * token is required, but the Origin/IP checks below still apply.
 *
 * IMPORTANT (issue #29): nothing actually pins the HTTP bind to 127.0.0.1.
 * The Next server is started as `next dev -p 3737` / `next start -p 3737`
 * with no `--hostname` flag (see electron/main.ts and package.json), so
 * Next's default applies and the server binds 0.0.0.0. `local` mode's
 * protection therefore rests on the Origin/IP checks plus the token in
 * lan/tunnel mode — not on loopback-only reachability. Routes that skip
 * requireAuth/requireReadAuth (as the fs/* family did before #29) have no
 * CSRF defense at all.
 *
 * Token lifecycle: generated at ~/.olympus/session-token, checked against
 * Authorization: Bearer <token> or X-Olympus-Token header.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { createMobileDeviceStore } from './mobile-device-store';
import { isMobileDeviceRouteAllowed } from './mobile-device-access';
import { tunnelStatus } from './mobile-tunnel';

// v0.0.85 — the dev lane sets OLYMPUS_HOME; the stable app keeps the default.
const OLYMPUS_HOME = process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
const TOKEN_FILE = path.join(OLYMPUS_HOME, 'session-token');
const MODE_FILE = path.join(OLYMPUS_HOME, 'network-mode');
/**
 * Strict loopback/link-local hostname check (no string-prefix matching).
 * Allows localhost / *.localhost, 127.0.0.0/8, 169.254.0.0/16, ::1 and fe80::.
 * Rejects lookalikes such as `localhost.evil.com` or `127.evil.com` that a
 * startsWith() allowlist used to accept (audit finding: localhost Origin
 * allowlist).
 */
function isLocalHostname(raw: string): boolean {
  const name = raw.trim().toLowerCase().replace(/^\[/, '').replace(/\]$/, '');
  if (!name) return false;
  if (name === 'localhost' || name.endsWith('.localhost')) return true;
  if (name === '::1') return true;
  if (name.startsWith('fe80:')) return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(name);
  if (!m) return false;
  const [a, b, c, d] = m.slice(1).map(Number);
  if ([a, b, c, d].some((n) => n > 255)) return false;
  return a === 127 || (a === 169 && b === 254);
}

/**
 * Read the current network mode. Defaults to 'local' if not configured.
 *   'local'   → 127.0.0.1 bind, no auth required
 *   'lan'     → 0.0.0.0 bind, bearer token required
 *   'tunnel'  → 127.0.0.1 bind + Tailscale/SSH, bearer token required (defense in depth)
 */
export function getNetworkMode(): string {
  try {
    return fs.readFileSync(MODE_FILE, 'utf-8').trim() || 'local';
  } catch {
    return 'local';
  }
}

/**
 * Read the current session token. Returns null if no token file exists.
 */
export function getSessionToken(): string | null {
  try {
    return fs.readFileSync(TOKEN_FILE, 'utf-8').trim() || null;
  } catch {
    return null;
  }
}

function authHome(): string {
  return process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}

/**
 * v0.1.57 — resolve the exact HTTPS origin for a paired-device request.
 *
 * Direct HTTPS is taken from NextRequest's URL. The only forwarded-HTTPS
 * exception is tunnel mode, where the desktop listener is loopback-only and
 * cloudflared is the configured TLS terminator. Forwarded headers are never
 * accepted in LAN mode.
 */
export function resolveMobileRequestOrigin(req: NextRequest, mode = getNetworkMode()): string | null {
  try {
    const direct = new URL(String(req.nextUrl || req.url));
    let origin: string;
    let expectedHost: string;
    const forwardedProto = req.headers.get('x-forwarded-proto');
    const forwardedHost = (req.headers.get('x-forwarded-host') || '').trim().toLowerCase();
    const hostHeader = (req.headers.get('host') || '').trim().toLowerCase();
    if (mode === 'lan' && forwardedProto === 'https' && hostHeader.endsWith('.trycloudflare.com')
      && (!forwardedHost || forwardedHost === hostHeader) && tunnelStatus().url === `https://${hostHeader}`) {
      origin = `https://${hostHeader}`;
      expectedHost = hostHeader;
    } else if (mode === 'tunnel' && forwardedProto === 'https' && forwardedHost) {
      if (forwardedHost.includes(',') || /[\s/@\\]/.test(forwardedHost)) return null;
      const parsedForwarded = new URL(`https://${forwardedHost}`);
      if (parsedForwarded.host.toLowerCase() !== forwardedHost || parsedForwarded.username || parsedForwarded.password) return null;
      const hostUrl = new URL(`http://${hostHeader}`);
      const hostIsLoopback = isLocalHostname(hostUrl.hostname);
      if (hostHeader !== forwardedHost && !hostIsLoopback) return null;
      origin = parsedForwarded.origin;
      expectedHost = forwardedHost;
    } else if (direct.protocol === 'https:' || (direct.protocol === 'http:' && mode !== 'tunnel')) {
      // v0.1.74 — HTTPS is optional for direct pairing/companion (desktop or
      // VPS over LAN): a direct http origin is accepted outside tunnel mode.
      // Tunnel mode still requires forwarded HTTPS; downgrades are refused.
      //
      // v0.2.5 — when the server binds 0.0.0.0 (LAN mode), NextRequest's
      // nextUrl carries the server's own LAN address (e.g. 192.168.x.x) while
      // the browser reached it via localhost/127.0.0.1 or another interface.
      // The request's Host header is the authority the client actually used
      // (and the Origin header must match it); validate it strictly and build
      // the origin from Host instead of trusting Next's internal host.
      if (!hostHeader || /[\s/@\\,]/.test(hostHeader)) return null;
      let hostUrl: URL;
      try { hostUrl = new URL(`${direct.protocol}//${hostHeader}`); } catch { return null; }
      if (hostUrl.host.toLowerCase() !== hostHeader || hostUrl.username || hostUrl.password) return null;
      origin = hostUrl.origin;
      expectedHost = hostHeader;
    } else {
      return null;
    }
    const parsedOrigin = new URL(origin);
    const schemeOk = parsedOrigin.protocol === 'https:' || (parsedOrigin.protocol === 'http:' && mode !== 'tunnel');
    if (!schemeOk || parsedOrigin.origin !== origin || !expectedHost) return null;
    if (expectedHost !== parsedOrigin.host.toLowerCase()) return null;

    const requestOrigin = req.headers.get('origin');
    if (requestOrigin !== null && requestOrigin !== origin) return null;
    const referer = req.headers.get('referer');
    if (requestOrigin === null && referer) {
      if (new URL(referer).origin !== origin) return null;
    }
    return origin;
  } catch {
    return null;
  }
}

function presentedToken(req: NextRequest): string {
  const authHeader = req.headers.get('authorization') || '';
  const xOlympusToken = req.headers.get('x-olympus-token') || '';
  // v0.0.61 — the DESKTOP renderer authenticates with an HttpOnly cookie set
  // by the Electron main. The phone still uses the header.
  const cookieToken = (() => { try { return req.cookies?.get?.('olympus_token')?.value || ''; } catch { return ''; } })();
  return authHeader.startsWith('Bearer ') ? authHeader.slice(7) : (xOlympusToken || cookieToken);
}

/** True when the request presents a scoped mobile device credential. */
export function isMobileDeviceCredentialRequest(req: NextRequest): boolean {
  return presentedToken(req).startsWith('oly_device_');
}

/**
 * Device credentials stay scoped even in local mode, whose normal browser
 * requests are otherwise allowed by loopback Host/Origin checks.
 * `undefined` means this is not a device credential and normal auth continues.
 */
function authenticateMobileDevice(req: NextRequest, mode: string): NextResponse | null | undefined {
  const credential = presentedToken(req);
  if (!credential.startsWith('oly_device_')) return undefined;
  const origin = resolveMobileRequestOrigin(req, mode);
  const device = origin
    ? createMobileDeviceStore(authHome()).verify(credential, origin)
    : null;
  if (!device) {
    return NextResponse.json(
      { error: 'Unauthorized: invalid or missing device credential' },
      { status: 401 },
    );
  }
  // v0.2.13 — "Open the full shell": a paired device that exchanged its
  // credential for the httpOnly session cookie gets the same Shell 2.0
  // surface. The device credential is still verified on every request
  // (revocation and origin binding stay in force).
  const shell = (() => { try { return req.cookies?.get?.('olympus_shell')?.value === '1'; } catch { return false; } })();
  if (!shell && !isMobileDeviceRouteAllowed(req.method || '', req.nextUrl.pathname)) {
    return NextResponse.json(
      { error: 'Forbidden: this route is outside the mobile device scope' },
      { status: 403 },
    );
  }
  return null;
}

/**
 * Check if the request's Origin header is a localhost origin.
 * Used to allow same-machine browser requests without a bearer token
 * (CSRF protection relies on Origin checking, not just IP).
 *
 * Also allows requests with NO Origin header. Same-machine browser
 * fetch() sometimes omits the Origin header for same-origin requests
 * (e.g. POST to /api/... from a page on localhost:3737). Since we're
 * in 'local' mode (127.0.0.1 bind only), a missing Origin is safe.
 */
export function isLocalOrigin(req: NextRequest): boolean {
  const raw = req.headers.get('origin') || req.headers.get('referer') || '';
  // No Origin header = same-machine same-origin request. Allow it in
  // local mode (the browser omits Origin for same-origin POSTs).
  if (!raw) return true;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  // Parse the hostname and compare it whole — never a prefix match, which
  // would accept http://localhost.evil.com or http://127.evil.com.
  return isLocalHostname(url.hostname);
}

/**
 * Check if the request's IP is a localhost IP.
 * In Next.js, the IP is available via the `x-forwarded-for` header (when behind
 * a proxy) or `x-real-ip`.
 *
 * Issue #34: this used to `return true` when neither header was present,
 * reasoning "no IP info = same machine (dev server)". That is wrong: Next
 * binds every interface (issue #33), so a direct LAN connection also arrives
 * with no proxy headers — the absence of a header proves nothing about the
 * peer. Treating unknown as local made this check a no-op that silently
 * OR-ed "allow" into every local-mode GET gate, so the Origin check became
 * decorative.
 *
 * Unknown is now NOT local. A genuine same-machine request with no proxy
 * headers is still allowed, because `isLocalOrigin` covers that case (the
 * browser omits Origin on same-origin requests) — this function only narrows
 * what counts as a resolved localhost address, it never widens access.
 */
export function isLocalIp(req: NextRequest): boolean {
  const xff = req.headers.get('x-forwarded-for') || '';
  const xri = req.headers.get('x-real-ip') || '';
  const ip = (xri || xff.split(',')[0] || '').trim();
  // No proxy headers => peer address unresolved. Not evidence of locality.
  if (!ip) return false;
  return ip === '127.0.0.1' || ip === '::1' || ip === 'localhost' || ip.startsWith('127.');
}

/**
 * Check the `Host` header against loopback names (issue #34).
 *
 * Origin and IP checks cannot see a DNS-rebinding attack: the victim's browser
 * has been convinced that `evil.com` IS `127.0.0.1`, so the request arrives as
 * same-origin (no Origin header) from a resolved loopback peer — every other
 * check passes. What the attacker cannot forge is that the browser must still
 * address us by the hostname it thinks it is talking to, so the `Host` header
 * carries the rebinding domain. Requiring a loopback Host closes that hole for
 * both reads and writes, and is independent of issue #33's bind.
 */
function isLocalHostHeader(value: string | undefined | null): boolean {
  const host = (value || '').trim().toLowerCase();
  if (!host) return false;
  // Strip the port, keeping bracketed IPv6 literals intact; isLocalHostname
  // drops the brackets so "::1" and "[::1]" compare equal.
  const raw = host.startsWith('[')
    ? host.slice(0, host.indexOf(']') + 1)
    : host.split(':')[0];
  return isLocalHostname(raw);
}

export function isLocalHost(req: NextRequest): boolean {
  return isLocalHostHeader(req.headers.get('host'));
}

/** Browser sockets must come from the local OLYMPUS UI, not another page. */
export function isLocalBridgeRequest(host: string | undefined, origin: string | undefined, appPort: string): boolean {
  if (!isLocalHostHeader(host)) return false;
  if (origin === undefined) return true; // Non-browser loopback clients.
  try {
    const url = new URL(origin);
    return url.protocol === 'http:' && isLocalHostname(url.hostname) && url.port === appPort;
  } catch {
    return false;
  }
}

/**
 * Check auth for a mutating request.
 *
 * Returns null if auth passes, or a NextResponse (401/403) if it fails.
 *
 * Auth logic:
 *   1. If network mode is 'local' AND origin is localhost → allow (no token needed)
 *   2. If network mode is 'lan' or 'tunnel' → require bearer token
 *   3. Token checked against ~/.olympus/session-token
 *   4. If no token file exists but mode is lan/tunnel → refuse (misconfigured)
 */
export function requireAuth(req: NextRequest): NextResponse | null {
  const mode = getNetworkMode();
  const deviceAuth = authenticateMobileDevice(req, mode);
  if (deviceAuth !== undefined) return deviceAuth;

  // Local mode → localhost Host only, then localhost origin (issue #34).
  if (mode === 'local') {
    if (!isLocalHost(req)) {
      return NextResponse.json(
        { error: 'Forbidden: non-loopback Host header in local mode' },
        { status: 403 },
      );
    }
    if (isLocalOrigin(req)) return null;
    return NextResponse.json(
      { error: 'Forbidden: non-localhost origin in local mode' },
      { status: 403 },
    );
  }

  // lan/tunnel mode → require bearer token
  const expectedToken = getSessionToken();
  if (!expectedToken) {
    return NextResponse.json(
      { error: 'Server misconfigured: no session token for lan/tunnel mode. Write a token to ~/.olympus/session-token and set ~/.olympus/network-mode to "lan" or "tunnel".' },
      { status: 500 },
    );
  }

  const providedToken = presentedToken(req);

  const provided = Buffer.from(providedToken);
  const expected = Buffer.from(expectedToken);
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return NextResponse.json(
      { error: 'Unauthorized: invalid or missing bearer token' },
      { status: 401 },
    );
  }

  return null;  // auth passed
}

/**
 * Check auth for a read-only (GET) request.
 *
 * Same logic as requireAuth, but allows GET requests from any localhost origin
 * without a token (read access is less sensitive than write access).
 */
export function requireReadAuth(req: NextRequest): NextResponse | null {
  const mode = getNetworkMode();
  const deviceAuth = authenticateMobileDevice(req, mode);
  if (deviceAuth !== undefined) return deviceAuth;

  // Local mode → allow all GET from localhost (issue #34).
  if (mode === 'local') {
    // Host first: a rebound domain arrives same-origin with no Origin header
    // and no proxy headers, so it would otherwise sail through both checks.
    if (isLocalHost(req) && (isLocalOrigin(req) || isLocalIp(req))) {
      return null;
    }
    return NextResponse.json(
      { error: 'Forbidden: non-localhost request in local mode' },
      { status: 403 },
    );
  }

  // lan/tunnel mode → require token even for GET
  return requireAuth(req);
}
