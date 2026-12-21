'use client';

/**
 * preview-surface.tsx — v0.0.99: one preview surface, two runtimes.
 *
 * WHY: the old embedded preview used a 127.0.0.2 iframe to force Chromium to
 * give it its own renderer (OOPIF). That bought FPS and cost the SESSION:
 * cookies are scoped to the HOST, not the port, so an app logged in on
 * 127.0.0.1:3038 arrived at 127.0.0.2:3038 logged out — a static mirror the
 * user could not click through.
 *
 * Electron now uses a <webview>: its own process (the same isolation win) AND
 * the default session, so 127.0.0.1 cookies/localStorage are shared with the
 * shell. Browsers keep a plain iframe on the real origin (cookies are shared
 * by host across ports), which is fully interactive.
 *
 * The caller owns the wrapper and the mark overlay; this component only owns
 * the surface and its load/fail events.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import { createElement, memo, useEffect, useRef, useState } from 'react';
import { inElectron } from '@/lib/preview-isolation';

export interface PreviewSurfaceProps {
  src: string;
  frameTitle: string;
  /** Bump to reload the surface without losing the host page. */
  reloadKey?: number;
  className?: string;
  /** Hidden while the branded loader owns the pane. */
  hidden?: boolean;
  /**
   * v0.2.5 — power policy: `live=false` throttles/mutes the guest; `suspended`
   * unmounts it entirely (dynamic mode) so its renderer process and RAM are
   * released while the preview is off-screen or the window is hidden.
   */
  live?: boolean;
  suspended?: boolean;
  /**
   * v0.1.0 — a popup created by `window.open` does not inherit `webviewTag`;
   * a <webview> inside it renders black. The dedicated preview window opts
   * into the browser iframe (same host cookies, interactive, no black).
   */
  forceBrowser?: boolean;
  onLoad?: () => void;
  onFail?: (message: string) => void;
  /** v0.1.70 — in-page navigation updates the Live Preview URL bar. */
  onNavigate?: (url: string) => void;
}

function PreviewSurface({
  src,
  frameTitle,
  reloadKey = 0,
  className = 'w-full h-full border-0',
  hidden = false,
  live = true,
  suspended = false,
  forceBrowser = false,
  onLoad,
  onFail,
  onNavigate,
}: PreviewSurfaceProps) {
  const electron = !forceBrowser && inElectron();
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [browserKey, setBrowserKey] = useState(0);
  const firstReload = useRef(true);
  // v0.1.40 — once did-fail-load fires, the subsequent did-stop-loading is
  // the ERROR page finishing, not a successful preview. The old listener
  // called onLoad for both, wiped the failure and left the user on Chrome's
  // ERR_EMPTY_RESPONSE page (the "às vezes só não abre" specimen).
  const failedRef = useRef(false);
  const onLoadRef = useRef(onLoad);
  const onFailRef = useRef(onFail);

  useEffect(() => { onLoadRef.current = onLoad; }, [onLoad]);
  useEffect(() => { onFailRef.current = onFail; }, [onFail]);

  // Electron: a <webview> is a real guest process. It shares the default
  // session (cookies, localStorage) with the shell because it loads the SAME
  // 127.0.0.1 origin the user logged into.
  useEffect(() => {
    if (!electron || suspended) return;
    const el = wrapperRef.current?.querySelector('webview') as any;
    if (!el) return;
    const ready = () => { if (!failedRef.current) onLoadRef.current?.(); };
    const fail = (event: any) => {
      // -3 is ERR_ABORTED (a navigation superseded by another one) — not a
      // failure the user should see.
      if (Number(event?.errorCode) === -3 || Number(event?.errorCode) === 0) return;
      failedRef.current = true;
      const detail = event?.errorDescription ? String(event.errorDescription) : 'the preview did not load';
      onFailRef.current?.(detail);
    };
    el.addEventListener('dom-ready', ready);
    el.addEventListener('did-stop-loading', ready);
    el.addEventListener('did-fail-load', fail);
    return () => {
      try {
        el.removeEventListener('dom-ready', ready);
        el.removeEventListener('did-stop-loading', ready);
        el.removeEventListener('did-fail-load', fail);
      } catch { /* guest already gone */ }
    };
  }, [electron, suspended]);

  // v0.2.5 — tell the main process whether this guest is live (unthrottled)
  // or sleeping (throttled + muted). Hidden guests are unmounted in dynamic
  // mode; this covers the remaining transitions (e.g. all-live vs off-screen).
  useEffect(() => {
    if (!electron || suspended) return;
    const el = wrapperRef.current?.querySelector('webview') as any;
    if (!el) return;
    const apply = () => {
      try {
        const id = typeof el.getWebContentsId === 'function' ? el.getWebContentsId() : 0;
        if (id) (window as any).olympus?.setWebviewPower?.(id, live);
      } catch { /* guest not ready */ }
    };
    apply();
    el.addEventListener('dom-ready', apply);
    return () => { try { el.removeEventListener('dom-ready', apply); } catch { /* gone */ } };
  }, [electron, live, suspended]);

  // Reload without remounting the host page. The first effect pass is the
  // initial load, not a reload request.
  useEffect(() => {
    if (firstReload.current) { firstReload.current = false; return; }
    if (!electron) { setBrowserKey((k) => k + 1); return; }
    const el = wrapperRef.current?.querySelector('webview') as any;
    if (!el) return;
    try { el.reload(); } catch { try { el.src = src; } catch { /* guest gone */ } }
  }, [reloadKey]);

  // A new URL means a fresh load. In the browser the iframe key includes the
  // URL, so React never reuses a stale document; Electron navigates the
  // existing guest through the src attribute.
  useEffect(() => { failedRef.current = false; }, [src, reloadKey]);
  useEffect(() => {
    if (!electron || suspended || !onNavigate) return;
    const view = wrapperRef.current?.querySelector('webview') as any;
    if (!view || typeof view.addEventListener !== 'function') return;
    const onNav = (e: any) => { const u = e?.url; if (typeof u === 'string' && /^https?:\/\//i.test(u)) onNavigate(u); };
    view.addEventListener('did-navigate', onNav);
    view.addEventListener('did-navigate-in-page', onNav);
    return () => { try { view.removeEventListener('did-navigate', onNav); view.removeEventListener('did-navigate-in-page', onNav); } catch { /* gone */ } };
  }, [electron, onNavigate, src, reloadKey, suspended]);

  if (suspended) {
    return <div ref={wrapperRef} className={className} data-preview-suspended="true" data-preview-power="sleep" style={hidden ? { display: 'none' } : undefined} />;
  }

  if (electron) {
    return (
      <div ref={wrapperRef} className={className} data-preview-power={live ? 'live' : 'sleep'} style={hidden ? { display: 'none' } : undefined}>
        {createElement('webview', {
          src,
          title: frameTitle,
          className: 'w-full h-full border-0',
          // Links may open a real window; the main process routes non-app
          // origins to the user's browser.
          allowpopups: 'true',
          webpreferences: `contextIsolation=yes, sandbox=yes, backgroundThrottling=${live ? 'no' : 'yes'}`,
          style: { border: 'none' },
        })}
      </div>
    );
  }

  return (
    <iframe
      key={`${src}-${browserKey}`}
      src={src}
      title={frameTitle}
      className={className}
      sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads allow-modals allow-presentation"
      allow="clipboard-read; clipboard-write; fullscreen; encrypted-media; picture-in-picture; autoplay"
      onLoad={() => onLoadRef.current?.()}
      style={hidden ? { display: 'none' } : undefined}
    />
  );
}

// v0.1.60 — memo: parent state changes (address bar, probe jitter) must not
// reconcile the heavy webview/iframe subtree.
export default memo(PreviewSurface);
