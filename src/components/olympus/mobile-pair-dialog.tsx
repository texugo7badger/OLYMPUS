'use client';

/**
 * MobilePairDialog — the desktop half of the companion (v0.0.58, v0.2.4).
 *
 * Shows one QR that carries the LAN/HTTPS URL and a one-use pairing code in
 * the fragment, lets the user pick an infinite or timed session, copy the
 * pairing link, create a new pairing code and disconnect one or every paired
 * device/session. Mode (local/lan/tunnel) and token rotation stay here too.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Smartphone, Copy, RefreshCw, X, Loader2, Wifi, ShieldCheck, Plus, Trash2, Clock, Link2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { t, useLanguage } from '@/lib/i18n';

type Pair = {
  ok?: boolean;
  mode?: string;
  port?: number;
  addresses?: string[];
  url?: string;
  widgetUrl?: string;
  widgetSecure?: boolean;
  urlSecure?: boolean;
  qr?: string | null;
  widgetQr?: string | null;
  themeName?: string;
  qrDark?: string;
  qrLight?: string;
  qrAccent?: string;
  lanReady?: boolean;
  note?: string;
  error?: string;
  pairingId?: string;
  widgetPairingId?: string;
  expiresAt?: string;
  sessionMode?: string;
  sessionTtlMs?: number | null;
  sessionLabel?: string;
};

type PairedDevice = {
  id: string;
  name: string;
  origin: string;
  createdAt: number;
  revokedAt: number | null;
  expiresAt?: number | null;
};

const FETCH_TIMEOUT_MS = 12_000;

/** v0.2.5 — every dialog request is bounded so a slow host can never leave the companion UI stuck on a spinner. */
async function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit = {}, timeoutMs = FETCH_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(input, { ...init, signal: controller.signal });
    const data = await response.json();
    return Response.json(data, { status: response.status });
  } finally {
    clearTimeout(timer);
  }
}

const SESSION_MODES = [
  { id: 'infinite', label: 'Infinite' },
  { id: '24h', label: '24 h' },
  { id: '7d', label: '7 days' },
  { id: '30d', label: '30 days' },
] as const;

function fmtDate(value?: number | null): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'Infinite';
  try { return new Date(value).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  catch { return new Date(value).toISOString().slice(0, 16).replace('T', ' '); }
}

export default function MobilePairDialog({ onClose }: { onClose: () => void }) {
  const language = useLanguage();
  const [pair, setPair] = useState<Pair | null>(null);
  const pairRef = useRef<Pair | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [modeNote, setModeNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sessionMode, setSessionMode] = useState<string>('infinite');
  const [devices, setDevices] = useState<PairedDevice[]>([]);
  const [devicesBusy, setDevicesBusy] = useState(false);
  const [remote, setRemote] = useState<{ running?: boolean; starting?: boolean; error?: string; url?: string | null; binary?: string | null } | null>(null);
  const remoteRequest = useRef(0);
  const [remoteBusy, setRemoteBusy] = useState(false);
  // v0.0.99 — the phone's heartbeat: connected / last seen.
  const [phone, setPhone] = useState<{ connected?: boolean; lastSeen?: string | null; tokenMatches?: boolean } | null>(null);

  // v0.0.60 — in LAN mode the pair route requires the bearer token. The
  // renderer gets it from the main process over IPC (never over HTTP).
  const authHeaders = useCallback(async (): Promise<Record<string, string>> => {
    try {
      const token = await Promise.race([
        (window as any).olympus?.sessionToken?.(),
        new Promise(resolve => setTimeout(() => resolve(null), 2500)),
      ]);
      return token ? { Authorization: `Bearer ${token}` } : {};
    } catch { return {}; }
  }, []);

  const applyPair = useCallback((next: Pair | null) => {
    pairRef.current = next;
    setPair(next);
  }, []);

  const loadRemote = useCallback(async () => {
    const current = ++remoteRequest.current;
    try {
      const res = await fetchWithTimeout('/api/olympus/mobile/tunnel', { cache: 'no-store', headers: await authHeaders() });
      const d = await res.json();
      if (current === remoteRequest.current && res.ok && d?.ok) setRemote(d);
    } catch { if (current === remoteRequest.current) setError('Could not read HTTPS status.'); }
  }, [authHeaders]);

  const loadPresence = useCallback(async () => {
    try {
      const res = await fetchWithTimeout('/api/olympus/mobile/presence', { cache: 'no-store', headers: await authHeaders() });
      const d = await res.json();
      if (res.ok && d?.ok) setPhone(d);
    } catch { /* no presence yet */ }
  }, [authHeaders]);

  const loadDevices = useCallback(async () => {
    setDevicesBusy(true);
    try {
      const res = await fetchWithTimeout('/api/olympus/mobile/devices', { cache: 'no-store', headers: await authHeaders() });
      const d = await res.json();
      if (res.ok && d?.ok && Array.isArray(d.devices)) setDevices(d.devices);
    } catch { /* device list unavailable */ }
    finally { setDevicesBusy(false); }
  }, [authHeaders]);

  useEffect(() => {
    void loadPresence();
    void loadDevices();
    const timer = setInterval(() => { void loadPresence(); }, 10_000);
    return () => clearInterval(timer);
  }, [loadPresence, loadDevices]);

  const cancelPairing = useCallback(async (pairingId?: string) => {
    if (!pairingId) return;
    try {
      await fetchWithTimeout('/api/olympus/mobile/pair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
        body: JSON.stringify({ action: 'cancel', pairingId }),
      });
    } catch { /* best effort */ }
  }, [authHeaders]);

  const load = useCallback(async (session: string = sessionMode, cancelOld = true) => {
    setBusy(true);
    setError(null);
    try {
      const previous = pairRef.current;
      if (cancelOld && previous?.pairingId) {
        applyPair(null);
        await Promise.all([cancelPairing(previous.pairingId), cancelPairing(previous.widgetPairingId)]);
      }
      const res = await fetchWithTimeout(`/api/olympus/mobile/pair?session=${encodeURIComponent(session)}`, { cache: 'no-store', headers: await authHeaders() });
      const d = await res.json();
      if (!res.ok || d?.ok === false) throw new Error(d?.error || `HTTP ${res.status}`);
      applyPair(d);
      setSessionMode(typeof d.sessionMode === 'string' ? d.sessionMode : session);
    } catch (e: any) {
      setError(e?.message || 'could not build the pair payload');
    } finally {
      setBusy(false);
    }
    void loadRemote();
    void loadDevices();
  }, [applyPair, authHeaders, cancelPairing, loadDevices, loadRemote, sessionMode]);

  useEffect(() => { void load('infinite', false); }, []);

  useEffect(() => {
    if (remoteBusy) return;
    if (remote?.starting) {
      const timer = setTimeout(() => void loadRemote(), 1200);
      return () => clearTimeout(timer);
    }
    if (!busy && remote?.running && remote.url && !pair?.url?.startsWith(`${remote.url}/m#pair=`) && !error) {
      void load(sessionMode, true);
    }
  }, [remote, remoteBusy, loadRemote, busy, pair, error, load, sessionMode]);

  const post = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetchWithTimeout('/api/olympus/mobile/pair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
        body: JSON.stringify(body),
      });
      const d = await res.json();
      if (!res.ok || d?.ok === false) throw new Error(d?.error || `HTTP ${res.status}`);
      if (d?.restartRequired) setModeNote(d.note || 'Restart OLYMPUS to apply the new bind.');
      if (body.action === 'rotate' || d.restartRequired) {
        await load(sessionMode, true);
      }
    } catch (e: any) {
      setError(e?.message || 'pairing update failed');
    } finally {
      setBusy(false);
    }
  };

  const tunnelAction = async (action: 'start' | 'stop') => {
    ++remoteRequest.current;
    setRemoteBusy(true);
    setError(null);
    try {
      const res = await fetchWithTimeout('/api/olympus/mobile/tunnel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
        body: JSON.stringify({ action }),
      });
      const d = await res.json();
      if (!res.ok || d?.ok === false) throw new Error(d?.error || `HTTP ${res.status}`);
      setRemote(d);
      // Rebuild the pair payload so the QR switches between HTTPS and LAN.
      if (action === 'stop') void load(sessionMode, true);
    } catch (e: any) {
      setError(e?.message || 'tunnel failed');
    } finally { setRemoteBusy(false); }
  };

  const selectSession = (mode: string) => {
    if (busy || mode === sessionMode) return;
    setSessionMode(mode);
    void load(mode, true);
  };

  const newPairing = () => { void load(sessionMode, true); };

  const revokeDevice = async (deviceId: string) => {
    setDevicesBusy(true);
    setError(null);
    try {
      const res = await fetchWithTimeout('/api/olympus/mobile/devices', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
        body: JSON.stringify({ deviceId }),
      });
      const d = await res.json();
      if (!res.ok || d?.ok === false) throw new Error(d?.error || `HTTP ${res.status}`);
      await loadDevices();
    } catch (e: any) {
      setError(e?.message || 'device revocation failed');
    } finally { setDevicesBusy(false); }
  };

  const revokeAll = async () => {
    setDevicesBusy(true);
    setError(null);
    try {
      const res = await fetchWithTimeout('/api/olympus/mobile/devices', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
        body: JSON.stringify({ all: true }),
      });
      const d = await res.json();
      if (!res.ok || d?.ok === false) throw new Error(d?.error || `HTTP ${res.status}`);
      await load(sessionMode, false);
    } catch (e: any) {
      setError(e?.message || 'device revocation failed');
    } finally { setDevicesBusy(false); }
  };

  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      setTimeout(() => setCopied(null), 1600);
    } catch { /* clipboard denied */ }
  };

  const ago = (iso?: string | null): string => {
    if (!iso) return '—';
    const at = Date.parse(iso);
    if (!Number.isFinite(at)) return '—';
    const s = Math.max(0, Math.round((Date.now() - at) / 1000));
    if (s < 60) return `${s}s ago`;
    const m = Math.round(s / 60);
    if (m < 60) return `${m}m ago`;
    return `${Math.round(m / 60)}h ago`;
  };
  const now = Date.now();
  const activeDevices = devices.filter((device) => device.revokedAt === null && (device.expiresAt == null || device.expiresAt > now));

  return createPortal(
    <div style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties} className="fixed inset-0 z-[420] flex items-center justify-center bg-black/65 p-4" role="dialog" aria-modal="true" aria-label="OLYMPUS app pairing">
      <div className="w-full max-w-md max-h-[94vh] overflow-y-auto rounded-2xl border border-olympus-gold/20 bg-olympus-panel shadow-2xl">
        <header className="sticky top-0 z-10 flex items-center gap-2 px-4 py-3 border-b border-olympus-gold/10 bg-olympus-panel">
          <Smartphone size={14} className="text-olympus-gold" />
          <span className="text-[12px] font-mono font-semibold text-olympus-text">OLYMPUS app</span>
          <button onClick={onClose} aria-label={t('pair.close', language)} className="ml-auto text-olympus-text-dim hover:text-olympus-red">
            <X size={14} />
          </button>
        </header>

        <div className="p-4 space-y-3">
          <p className="text-[10px] font-mono text-olympus-text-dim leading-relaxed">
            {t('misc.pairIntro', language)}
          </p>

          <div className="flex items-center gap-2 rounded-lg border border-olympus-gold/10 bg-olympus-bg/40 px-2.5 py-1.5 text-[9px] font-mono">
            <span className={cn('inline-flex items-center gap-1', phone?.connected ? 'text-olympus-green' : 'text-olympus-text-dim')}>
              <span className={cn('h-1.5 w-1.5 rounded-full', phone?.connected ? 'bg-olympus-green' : 'bg-olympus-text-dim/50')} />
              {phone?.connected ? t('pair.connected', language) : t('pair.waiting', language)}
            </span>
            <span className="ml-auto text-olympus-text-dim">{phone?.lastSeen ? t('pair.lastSeen', language, { time: ago(phone.lastSeen) }) : t('pair.noSession', language)}</span>
          </div>

          {error && (
            <div className="rounded-lg border border-olympus-red/40 bg-olympus-red/10 px-2.5 py-2 text-[10px] font-mono text-olympus-red">
              {error}
            </div>
          )}

          <div className="rounded-xl border border-olympus-gold/15 bg-olympus-bg/50 px-3 py-2.5 space-y-2">
            <div className="flex items-center gap-1.5">
              <Clock size={10} className="text-olympus-gold" />
              <span className="text-[9px] font-mono uppercase tracking-wide text-olympus-text-dim">session duration</span>
              <span className="ml-auto text-[8px] font-mono text-olympus-gold">{pair?.sessionLabel || sessionMode}</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5" data-pair-session-modes>
              {SESSION_MODES.map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  data-session-mode={mode.id}
                  data-selected={sessionMode === mode.id ? 'true' : 'false'}
                  onClick={() => selectSession(mode.id)}
                  disabled={busy}
                  className={cn(
                    'rounded-lg border px-1.5 py-1.5 text-[9px] font-mono transition-colors disabled:opacity-40',
                    sessionMode === mode.id
                      ? 'border-olympus-gold/50 bg-olympus-gold/15 text-olympus-gold'
                      : 'border-olympus-gold/10 bg-olympus-bg/40 text-olympus-text-dim hover:text-olympus-text',
                  )}
                >
                  {mode.label}
                </button>
              ))}
            </div>
            <p className="text-[8px] font-mono text-olympus-text-dim leading-relaxed">
              Infinite keeps the device paired until you disconnect it. Timed sessions expire automatically on the host.
            </p>
          </div>

          <div className="flex flex-col items-center gap-2 rounded-xl border border-olympus-gold/10 bg-olympus-bg/50 p-3">
            {busy && !pair ? (
              <div className="h-40 w-40 flex items-center justify-center">
                <Loader2 size={22} className="animate-spin text-olympus-gold" />
              </div>
            ) : pair?.qr ? (
              <div
                className="rounded-2xl p-2 shadow-lg"
                style={{ background: pair?.qrLight || '#F4EFE6', border: `1px solid ${pair?.qrAccent || '#D4A574'}66` }}
              >
                <img src={pair?.qr || ''} alt="OLYMPUS app QR" width={180} height={180} className="rounded-lg" />
                <div className="mt-1.5 text-center text-[8px] font-mono uppercase tracking-[0.24em]" style={{ color: pair?.qrDark || '#0A0E16' }}>
                  {pair?.themeName || 'OLYMPUS'} · app
                </div>
              </div>
            ) : (
              <div className="h-40 w-40 flex items-center justify-center text-center text-[10px] font-mono text-olympus-text-dim px-3">
                {t('pair.noQr', language)}
              </div>
            )}
            <p className="text-center text-[8px] font-mono leading-relaxed text-olympus-text-dim" data-pair-qr-note>
              One QR for the APK and the web app: scan with the APK or open the link. The code is one-use, lives only in the URL fragment (never a query) and expires in 5 minutes; the device credential is revocable. HTTPS is optional for a direct LAN/VPS connection. The session lasts for the duration selected above; rotating the token or creating a new pairing link requires scanning the new QR again.
            </p>
            {pair && !pair.urlSecure && (
              <p className="text-center text-[8px] font-mono text-olympus-gold/80">
                {t('misc.pairTunnel', language)}
              </p>
            )}
            <div className="w-full flex items-center gap-1.5">
              <Link2 size={10} className="text-olympus-gold shrink-0" />
              <code className="flex-1 min-w-0 truncate text-[9px] font-mono text-olympus-text">{pair?.url || '—'}</code>
              <button
                onClick={() => { const u = pair?.url; if (u) void copy(u, 'url'); }}
                disabled={!pair?.url}
                data-pair-copy-link
                className="flex items-center gap-1 text-[9px] font-mono px-1.5 py-0.5 rounded bg-olympus-gold/10 text-olympus-gold disabled:opacity-40 whitespace-nowrap"
              >
                <Copy size={9} /> {copied === 'url' ? 'copied' : pair?.urlSecure ? 'copy https' : 'copy link'}
              </button>
            </div>
            <button
              type="button"
              onClick={newPairing}
              disabled={busy}
              data-new-pairing
              className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-olympus-gold/20 bg-olympus-gold/5 px-2 py-1.5 text-[9px] font-mono text-olympus-gold disabled:opacity-40"
            >
              <Plus size={10} /> {busy ? 'creating…' : 'Create new pairing code'}
            </button>
          </div>

          <div className="rounded-xl border border-olympus-gold/15 bg-olympus-bg/50 px-3 py-2.5 space-y-2" data-pair-devices>
            <div className="flex items-center gap-1.5">
              <Smartphone size={10} className="text-olympus-gold" />
              <span className="text-[9px] font-mono uppercase tracking-wide text-olympus-text-dim">devices &amp; sessions</span>
              <span className="ml-auto text-[8px] font-mono text-olympus-gold">{activeDevices.length} active</span>
              {activeDevices.length > 0 && (
                <button
                  type="button"
                  onClick={() => void revokeAll()}
                  disabled={devicesBusy}
                  data-pair-revoke-all
                  className="flex items-center gap-1 text-[8px] font-mono px-1.5 py-0.5 rounded bg-olympus-red/10 text-olympus-red disabled:opacity-40"
                >
                  <Trash2 size={8} /> disconnect all
                </button>
              )}
            </div>
            {activeDevices.length === 0 ? (
              <p className="text-[8px] font-mono text-olympus-text-dim leading-relaxed">
                No active devices or sessions. Create a new pairing code and scan it with the APK or open the link on the phone.
              </p>
            ) : (
              <div className="space-y-1.5">
                {activeDevices.map((device) => (
                  <div key={device.id} data-pair-device={device.id} className="rounded-lg border border-olympus-gold/10 bg-olympus-bg/40 px-2 py-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[9px] font-mono text-olympus-text truncate">{device.name}</span>
                      <span className="ml-auto text-[8px] font-mono text-olympus-text-dim">{device.expiresAt == null ? 'infinite' : `expires ${fmtDate(device.expiresAt)}`}</span>
                      <button
                        type="button"
                        onClick={() => void revokeDevice(device.id)}
                        disabled={devicesBusy}
                        data-pair-revoke={device.id}
                        className="flex items-center gap-1 text-[8px] font-mono px-1.5 py-0.5 rounded bg-olympus-red/10 text-olympus-red disabled:opacity-40"
                      >
                        <X size={8} /> disconnect
                      </button>
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-[8px] font-mono text-olympus-text-dim">
                      <span className="truncate">{device.origin}</span>
                      <span className="ml-auto whitespace-nowrap">paired {fmtDate(device.createdAt)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-[9px] font-mono">
            <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5', pair?.lanReady ? 'bg-olympus-green/10 text-olympus-green' : 'bg-olympus-amber-soft/10 text-olympus-amber-soft')}>
              <Wifi size={9} /> {pair?.mode || 'local'}
            </span>
            <span className="text-olympus-text-dim">port {pair?.port || 3737}</span>
            <span className="ml-auto text-olympus-text-dim">{pair?.addresses?.length || 0} LAN address(es)</span>
          </div>

          <div className="rounded-xl border border-olympus-gold/15 bg-olympus-bg/50 px-3 py-2.5 space-y-1.5">
            <div className="flex items-center gap-1.5">
              <Wifi size={10} className={remote?.running ? 'text-olympus-green' : 'text-olympus-text-dim'} />
              <span className="text-[9px] font-mono uppercase tracking-wide text-olympus-text-dim">remote · internet</span>
              <span className={cn('ml-auto text-[8px] font-mono uppercase px-1.5 py-0.5 rounded-full', remote?.running ? 'bg-olympus-green/10 text-olympus-green' : 'bg-olympus-gold/10 text-olympus-text-dim')}>
                {remote?.running ? 'online' : remote?.starting ? 'starting…' : 'off'}
              </span>
            </div>
            {remote?.error && <p role="alert" className="text-xs text-olympus-red">{remote.error}</p>}
            {remote?.starting ? (
              <button disabled={remoteBusy} onClick={() => void tunnelAction('stop')} className="text-xs text-olympus-gold">Cancel HTTPS</button>
            ) : remote?.running && remote.url ? (
              <>
                <div className="flex items-center gap-1.5">
                  <code className="flex-1 min-w-0 truncate text-[9px] font-mono text-olympus-text">{remote.url}</code>
                  <button
                    disabled={busy || !pair?.url?.startsWith(`${remote.url}/m#pair=`)}
                    onClick={() => pair?.url && void copy(pair.url, 'remote')}
                    className="flex items-center gap-1 text-[9px] font-mono px-1.5 py-0.5 rounded bg-olympus-green/10 text-olympus-green"
                  >
                    <Copy size={9} /> {copied === 'remote' ? 'copied' : 'link'}
                  </button>
                </div>
                <button onClick={() => void tunnelAction('stop')} disabled={remoteBusy} className="text-[9px] font-mono text-olympus-red/80 hover:text-olympus-red disabled:opacity-40">
                  stop the tunnel
                </button>
              </>
            ) : (
              <>
                <p className="text-[8px] font-mono text-olympus-text-dim leading-relaxed">
                  A Cloudflare quick tunnel exposes this server to the internet. Only share the one-use link with your phone.
                </p>
                <button
                  onClick={() => void tunnelAction('start')}
                  disabled={remoteBusy || !remote?.binary}
                  className="w-full rounded-lg border border-olympus-green/30 bg-olympus-green/10 text-olympus-green px-2 py-1.5 text-[9px] font-mono disabled:opacity-40"
                >
                  {remoteBusy ? 'starting…' : remote?.binary ? 'start remote tunnel' : 'cloudflared not installed'}
                </button>
              </>
            )}
          </div>

          <div className="rounded-lg border border-olympus-gold/10 bg-olympus-bg/40 px-2.5 py-2 space-y-1.5">
            <div className="flex items-center gap-1.5">
              <ShieldCheck size={10} className="text-olympus-green" />
              <span className="text-[9px] font-mono uppercase tracking-wide text-olympus-text-dim">session token</span>
              <button
                onClick={() => void post({ action: 'rotate' })}
                disabled={busy}
                aria-label="Rotate token (revokes paired phones)"
                className="flex items-center gap-1 text-[9px] font-mono px-1.5 py-0.5 rounded bg-olympus-red/10 text-olympus-red disabled:opacity-40"
              >
                <RefreshCw size={9} className={busy ? 'animate-spin' : ''} /> rotate
              </button>
            </div>
            <p className="text-[8px] font-mono text-olympus-text-dim leading-relaxed">
              Rotating revokes every paired phone. The token is stored at ~/.olympus/session-token (0600).
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => void post({ action: 'set-mode', mode: 'lan' })}
              disabled={busy || pair?.mode === 'lan'}
              className="flex-1 rounded-lg bg-olympus-gold/15 text-olympus-gold border border-olympus-gold/30 px-2 py-1.5 text-[9px] font-mono disabled:opacity-40"
            >
              enable LAN
            </button>
            <button
              onClick={() => void post({ action: 'set-mode', mode: 'local' })}
              disabled={busy || pair?.mode === 'local'}
              className="flex-1 rounded-lg bg-olympus-bg border border-olympus-gold/10 px-2 py-1.5 text-[9px] font-mono text-olympus-text-dim disabled:opacity-40"
            >
              loopback only
            </button>
          </div>

          {modeNote && (
            <p className="text-[9px] font-mono text-olympus-amber-soft leading-relaxed">{modeNote}</p>
          )}
          {pair?.note && !modeNote && (
            <p className="text-[9px] font-mono text-olympus-text-dim leading-relaxed">{pair.note}</p>
          )}
        </div>
      </div>
    </div>, document.body
  );
}
