'use client';

/**
 * /m — the mobile companion, v0.0.70: ONE SCREEN, VOICE FIRST.
 *
 * The phone is not a dashboard. The whole screen is the plasma ring: hold the
 * mic in the middle, speak, release — the server STT transcribes and the
 * request goes to Apollo in the active project's lane. Pick a god below the
 * ring (the voice/persona of the answer); everything else (campaign, project,
 * preview, git, cost, theme, language) lives in the details sheet.
 *
 * v0.0.70 — the old /m was a stack of cards on a page that could not scroll
 * (the root <body> carried overflow-hidden). This screen is a fixed h-dvh
 * surface: no page scroll is needed, the sheet scrolls, the god row scrolls
 * horizontally, and the ring is the only canvas (60 FPS on a phone).
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowUpRight, Bell, Boxes, Check, Download, ExternalLink, Eye, FolderKanban, Loader2, Lock, Mic, Orbit, Palette, Play,
  MousePointerClick, Radio, RefreshCw, ScanLine, Send, Settings2, Smartphone, Sparkles, Square, SquareTerminal, Volume2, Workflow, X, MonitorUp,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import PlasmaRing from '@/components/olympus/plasma-ring';
import AnimatedMark from '@/components/olympus/animated-mark';
import TaskSheetModal from '@/components/olympus/task-sheet-modal';
import SubscriptionLimits from '@/components/olympus/subscription-limits';
import MobileParthenon from '@/components/olympus/mobile-parthenon';
import MobileTerminalSheet from '@/components/olympus/mobile-terminal-sheet';
import ModelPulse from '@/components/olympus/model-pulse';
import PreviewSurface from '@/components/olympus/preview-surface';
import MobileQrScan from '@/components/olympus/mobile-qr-scan';
import { THEME_PRESETS, applyTheme, normalizeThemeState, resolvePalette, themedFaviconSvg, type ThemeState } from '@/lib/theme';
import { getPerformanceMode, setPerformanceMode } from '@/lib/performance-mode';
import { LANGUAGES, setLanguage, t, useLanguage, type Language } from '@/lib/i18n';
import { speakAs, unlockVoice } from '@/lib/voice';
import { useHoldToTalk } from '@/lib/use-hold-to-talk';
import { mobileFetch } from '@/lib/mobile-fetch';
import { createAnswerAccumulator } from '@/lib/stream-answer';
import { godTintHex } from '@/lib/god-tint';
import { useMobilePwa } from '@/lib/use-mobile-pwa';
import { useCompanionNotifications } from '@/lib/use-companion-notifications';
import CompanionBriefing from '@/components/olympus/companion-briefing';
import { CompanionNotificationsSheet, CompanionToast } from '@/components/olympus/companion-notifications';
import type { ProjectBriefing } from '@/lib/project-briefing';
import { briefingSpeech, isBriefingIntent } from '@/lib/companion-text';
import { clearMobileCredential, mobileSessionExpired, readMobileCredential, readMobileSessionMeta, redeemMobilePairingSession, writeMobileCredential, writeMobileSessionMeta, type MobileSessionMeta } from '@/lib/mobile-session';

type Project = {
  slug: string;
  name: string;
  path?: string;
  livePreviewPort?: number;
  brief?: { status?: string; completed?: number; total?: number };
};

type RunState = {
  line?: string;
  verdict?: string;
  campaign?: { state?: string; lane?: string };
  hops?: {
    completed?: number;
    total?: number;
    inFlight?: number;
    inFlightList?: Array<{ hopId: string; god?: string; startedAt?: string }>;
    campaignHealth?: { verdict?: string; line?: string } | null;
    parked?: { hopId?: string; reason?: string } | null;
  };
};

type PreviewState = {
  ok: boolean;
  port: number | null;
  running: boolean;
  remote: boolean;
  recommendedUrl: string | null;
  tunnelUrl: string | null;
  tunnelAvailable: boolean;
  note: string;
  error?: string;
};

type GlobalProject = {
  slug: string;
  name?: string;
  path?: string;
  stacks?: string[];
  brief?: { status?: string; completed?: number; total?: number; parked?: string | null; updatedAt?: string } | null;
};
type GlobalMessage = {
  status?: string;
  role: 'user' | 'apollo';
  text: string;
  ts?: string;
  targets?: string[];
  queued?: string[];
};

const TOKEN_KEY = 'olympus:mobile-token';
const THEME_KEY = 'olympus:mobile-theme';

export default function MobileCompanion() {
  const router = useRouter();
  const language = useLanguage();
  const [token, setToken] = useState<string | null>(null);
  const [tokenDraft, setTokenDraft] = useState('');
  // v0.2.4 — Apollo Global first, per-project one tap away.
  const [mode, setMode] = useState<'global' | 'project'>('global');
  const [globalProjects, setGlobalProjects] = useState<GlobalProject[]>([]);
  const [globalMessages, setGlobalMessages] = useState<GlobalMessage[]>([]);
  const [globalActiveSlug, setGlobalActiveSlug] = useState<string | null>(null);
  const [globalSelected, setGlobalSelected] = useState<string[]>([]);
  const [globalBusy, setGlobalBusy] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [globalLoading, setGlobalLoading] = useState(false);
  const [composerText, setComposerText] = useState('');
  const [scanOpen, setScanOpen] = useState(false);
  const [sessionMeta, setSessionMeta] = useState<MobileSessionMeta | null>(null);
  const [apkMeta, setApkMeta] = useState<{ version?: string; asset?: string; url?: string; size?: number; sha256?: string; signing?: string; minSdk?: number } | null>(null);
  const [copiedSha, setCopiedSha] = useState(false);
  const globalListRef = useRef<HTMLDivElement | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [active, setActive] = useState('');
  const [run, setRun] = useState<RunState | null>(null);
  const [git, setGit] = useState<{ remote?: string | null; branch?: string | null; commits?: Array<{ hash: string; subject: string; relative: string }> } | null>(null);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  // v0.0.84 — the personal preview sheet (animated app + mark -> Athena).
  const [previewOpen, setPreviewOpen] = useState(false);
  const [markMode, setMarkMode] = useState(false);
  const [markPoint, setMarkPoint] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [markInstruction, setMarkInstruction] = useState('');
  const [markBusy, setMarkBusy] = useState(false);
  const [markNote, setMarkNote] = useState('');
  // v0.0.99 — the phone preview owns its own reload/loader state; the frame
  // is never silently re-keyed under the user's finger.
  const [previewKey, setPreviewKey] = useState(0);
  const [previewLoaded, setPreviewLoaded] = useState(false);
  const [theme, setTheme] = useState<ThemeState | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  // v0.1.33 — the phone's terminal: report + projects + prompts.
  const [terminalOpen, setTerminalOpen] = useState(false);
  // v0.0.89 — the phone's Parthenon: Atlas/Apollo command deck + one decision.
  const [parthenonOpen, setParthenonOpen] = useState(false);
  const [perfMode, setPerfMode] = useState(false);
  // v0.0.84 edit — the hibernation HUD loads /m?hud=1 and opens the live
  // status sheet (progress, GO bar, hops) instead of the full app. Read it
  // after mount: the SSR pass has no window, and a render-time const could
  // stay false through hydration (the HUD showed only the ring).
  const [hudMode, setHudMode] = useState(false);
  // v0.0.84 — the cost/details sheet is the phone's campaign window. Its hops
  // open the same TaskSheet as the PC creative's left column.
  const [sheetHop, setSheetHop] = useState<string | null>(null);
  // v0.1.74 — on the web the phone talks ONLY with Apollo; the APK (full
  // experience) can switch gods. Detected from the Android WebView UA.
  const [log, setLog] = useState<string[]>([]);
  // The terminal keeps a usable scrollback, not only the last exchange.
  const pushLog = useCallback((line: string) => setLog((l) => [...l.slice(-49), line]), []);
  const [busy, setBusy] = useState(false);
  // v0.0.99 — the live answer while a turn streams; the old screen showed
  // nothing until the (possibly minutes-long) turn finished.
  const [streamText, setStreamText] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [ringSize, setRingSize] = useState(280);
  const [secure, setSecure] = useState(true);
  const [tunnelUrl, setTunnelUrl] = useState<string | null>(null);
  const [tunnelBusy, setTunnelBusy] = useState(false);
  const [typeDraft, setTypeDraft] = useState('');
  const [queueNote, setQueueNote] = useState<string | null>(null);
  const levelGate = useRef(0);
  const themeStampRef = useRef('');
  // v0.0.99 — the stop button aborts the in-flight turn, not just the UI.
  const abortRef = useRef<AbortController | null>(null);
  // v0.0.85 — the companion is installable, with the same themed icon as the
  // widget. One worker owns both surfaces; the switcher stays in scope.
  const pwa = useMobilePwa();
  const [briefing, setBriefing] = useState<ProjectBriefing | null>(null);
  const [briefingBusy, setBriefingBusy] = useState(false);
  const [briefingOpen, setBriefingOpen] = useState(false);
  const [notifyOpen, setNotifyOpen] = useState(false);
  const notifications = useCompanionNotifications({ token, language });

  // Boot: redeem a one-use `#pair=` code into a scoped device credential
  // (v0.1.57), or fall back to the legacy `#t=` capability fragment/localStorage.
  useEffect(() => {
    let pairingCode = '';
    try {
      const hash = window.location.hash || '';
      const hashParams = new URLSearchParams(hash.replace(/^#/, ''));
      pairingCode = hashParams.get('pair') || '';
      const fromHash = hashParams.get('t');
      if (pairingCode || fromHash) {
        history.replaceState(null, '', window.location.pathname + window.location.search);
      }
      const scoped = readMobileCredential(window.sessionStorage, window.localStorage);
      const storedMeta = readMobileSessionMeta(window.localStorage);
      if (mobileSessionExpired(storedMeta)) {
        // v0.2.14 — finite session expired while the app was closed: clear the
        // stored credential/meta and explain why the pairing screen is back.
        clearMobileCredential(window.sessionStorage, window.localStorage);
        setSessionMeta(null);
        setToken(null);
        setError(t('m.sessionExpired', language));
      } else {
        setSessionMeta(storedMeta);
        if (scoped) {
          setToken(scoped);
        } else if (fromHash) {
          // Legacy capability fragment (the desktop QR still emits #t=).
          try { localStorage.setItem(TOKEN_KEY, fromHash); } catch { /* private */ }
          setToken(fromHash);
        } else {
          const stored = localStorage.getItem(TOKEN_KEY) || '';
          if (stored) setToken(stored);
        }
      }
    } catch { /* no storage */ }
    if (pairingCode) {
      if (window.location.protocol !== 'https:' && window.location.protocol !== 'http:') {
        setError('Open the OLYMPUS link to pair this device.');
      } else {
        void redeemMobilePairingSession({
          code: pairingCode,
          origin: window.location.origin,
          deviceName: 'Mobile browser',
          fetcher: (url, init) => fetch(url, init),
        }).then(({ credential, device }) => {
          writeMobileCredential(window.sessionStorage, credential);
          // v0.1.74 — persist across reopen (PWA / installed web app).
          try { writeMobileCredential(window.localStorage, credential); } catch { /* private */ }
          const meta: MobileSessionMeta = { expiresAt: device?.expiresAt ?? null, pairedAt: new Date().toISOString() };
          try { writeMobileSessionMeta(window.localStorage, meta); } catch { /* private */ }
          setSessionMeta(meta);
          setToken(credential);
          setError(null);
        }).catch((cause: unknown) => {
          setError(cause instanceof Error ? cause.message : 'Secure pairing failed. Scan a current QR code.');
        });
      }
    }
    try {
      const cached = localStorage.getItem(THEME_KEY);
      if (cached) {
        const next = normalizeThemeState(JSON.parse(cached));
        applyTheme(next, document.documentElement);
        setTheme(next);
      }
    } catch { /* private */ }
    const fit = () => {
      const w = typeof window !== 'undefined' ? window.innerWidth : 390;
      const h = typeof window !== 'undefined' ? window.innerHeight : 844;
      setRingSize(Math.max(220, Math.min(340, Math.floor(Math.min(w * 0.78, h * 0.42)))));
    };
    fit();
    setSecure(typeof window !== 'undefined' ? window.isSecureContext : true);
    setPerfMode(getPerformanceMode());
    // v0.0.99 — a low-end phone gets the cheap look automatically (one
    // switch the user can still flip back in Details). An explicit choice
    // always wins.
    try {
      const lowEnd = (navigator.hardwareConcurrency || 8) <= 4
        || Number((navigator as unknown as { deviceMemory?: number }).deviceMemory || 8) <= 4
        || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
      if (lowEnd && !localStorage.getItem('olympus:performance')) {
        setPerformanceMode(true);
        setPerfMode(true);
      }
    } catch { /* private mode */ }
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  // v0.2.5 — fetch the signed APK metadata for the connect screen download card.
  useEffect(() => {
    let cancelled = false;
    void fetch('/api/olympus/mobile/android', { cache: 'no-store' })
      .then((r) => r.ok ? r.json() : null)
      .then((d) => { if (!cancelled && d?.ok) setApkMeta(d); })
      .catch(() => { /* offline: the download button still points to the route */ });
    return () => { cancelled = true; };
  }, []);

  const headers = useMemo<Record<string, string>>(() => {
    // v0.0.99 — the phone sends the SAME language header the terminal sends.
    // Without it the action route defaulted to 'en' and a Portuguese user got
    // English answers (and an English text read by a Portuguese voice).
    const h: Record<string, string> = { 'Content-Type': 'application/json', 'x-olympus-language': language };
    if (token) h['x-olympus-token'] = token;
    return h;
  }, [token, language]);
  // v0.0.78 — the phone is a companion, not a second boss: a prompt can be
  // QUEUED for the terminal (source 'phone') and a parked/interrupted walk can
  // be resumed by the detached supervisor — without opening the desktop.
  const queuePrompt = useCallback(async (text: string) => {
    const q = text.trim();
    if (!q || !active) return;
    try {
      const r = await fetch('/api/olympus/prompt-queue', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ project: active, text: q, source: 'phone' }),
      });
      const d = await r.json();
      setQueueNote(d?.ok ? 'queued for the terminal' : (d?.error || 'queue failed'));
    } catch (e: any) { setQueueNote(e?.message || 'queue failed'); }
  }, [active, headers]);

  const resumeWalk = useCallback(async () => {
    if (!active) return;
    try {
      const r = await fetch('/api/olympus/walk/supervisor', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'start', slug: active }),
      });
      const d = await r.json();
      setQueueNote(d?.ok ? 'walk resumed (detached)' : (d?.error || 'resume failed'));
    } catch (e: any) { setQueueNote(e?.message || 'resume failed'); }
  }, [active, headers]);


  useEffect(() => {
    try { setHudMode(new URLSearchParams(window.location.search).has('hud')); } catch { /* non-DOM */ }
  }, []);
  useEffect(() => {
    if (hudMode && active) setDetailsOpen(true);
  }, [hudMode, active]);

  const palette = useMemo(() => resolvePalette(normalizeThemeState(theme)), [theme]);
  // v0.2.4 — mobile conversation/voice is Apollo-only on web and APK (like OLYMPUS itself).
  const tint = godTintHex(palette, 'apollo');

  // v0.2.4 — the mobile tab/PWA favicon follows the active theme (violet, ...).
  useEffect(() => {
    if (!theme) return;
    try {
      let link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.head.appendChild(link);
      }
      link.type = 'image/svg+xml';
      link.href = 'data:image/svg+xml,' + encodeURIComponent(themedFaviconSvg(normalizeThemeState(theme)));
    } catch { /* no head */ }
  }, [theme]);

  const pullTheme = useCallback(async () => {
    try {
      const r = await mobileFetch('/api/olympus/theme', { cache: 'no-store', headers });
      const d = await r.json();
      if (!d?.ok || !d.state) return;
      const stamp = String(d.updatedAt || '');
      if (stamp && stamp === themeStampRef.current) return;
      themeStampRef.current = stamp;
      const next = normalizeThemeState(d.state);
      applyTheme(next, document.documentElement);
      setTheme(next);
      try { localStorage.setItem(THEME_KEY, JSON.stringify(next)); } catch { /* private */ }
    } catch { /* offline */ }
  }, [headers]);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [pRes, rRes] = await Promise.all([
        mobileFetch('/api/olympus/projects', { cache: 'no-store', headers }, 20_000),
        mobileFetch('/api/olympus/run-state', { cache: 'no-store', headers }, 20_000),
      ]);
      if (pRes.ok) {
        const d = await pRes.json();
        const nextProjects = Array.isArray(d.projects) ? d.projects : [];
        const nextActive = String(d.active?.slug || '');
        // v0.0.99 — the 10s poll must not re-render the whole phone when the
        // answer is identical (the plasma ring + god row are not free).
        setProjects((prev) => (JSON.stringify(prev) === JSON.stringify(nextProjects) ? prev : nextProjects));
        setActive((prev) => (prev === nextActive ? prev : nextActive));
      }
      if (rRes.ok) {
        const nextRun = await rRes.json();
        setRun((prev) => (JSON.stringify(prev) === JSON.stringify(nextRun) ? prev : nextRun));
      }
      setError(null);
    } catch (e: any) {
      setError(e?.message || t('m.connectionFailed', language));
    }
  }, [token, headers, language]);

  const loadGlobal = useCallback(async () => {
    if (!token) return;
    setGlobalLoading(true);
    try {
      const r = await mobileFetch('/api/olympus/global/state', { cache: 'no-store', headers }, 20_000);
      const d = await r.json().catch(() => null);
      if (r.ok && d?.ok) {
        const nextProjects: GlobalProject[] = Array.isArray(d.projects) ? d.projects : [];
        setGlobalProjects((prev) => (JSON.stringify(prev) === JSON.stringify(nextProjects) ? prev : nextProjects));
        setGlobalActiveSlug(typeof d.activeSlug === 'string' ? d.activeSlug : null);
        const nextMessages: GlobalMessage[] = Array.isArray(d.messages) ? d.messages : [];
        setGlobalMessages((prev) => (JSON.stringify(prev) === JSON.stringify(nextMessages) ? prev : nextMessages));
      }
    } catch { /* offline: the next poll retries */ }
    finally { setGlobalLoading(false); }
  }, [token, headers]);

  useEffect(() => {
    void pullTheme();
    const onVis = () => { if (document.visibilityState === 'visible') void pullTheme(); };
    document.addEventListener('visibilitychange', onVis);
    const themeTimer = setInterval(() => {
      if (document.visibilityState !== 'hidden') void pullTheme();
    }, 15_000);
    return () => { document.removeEventListener('visibilitychange', onVis); clearInterval(themeTimer); };
  }, [pullTheme]);

  useEffect(() => {
    if (!token) return;
    mobileFetch('/api/olympus/mobile/tunnel', { cache: 'no-store', headers })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.running && d.url) setTunnelUrl(String(d.url)); })
      .catch(() => { /* the secure card explains */ });
    void load();
    void loadGlobal();
    void pullTheme();
    const timer = setInterval(() => {
      if (document.visibilityState !== 'hidden') { void load(); void loadGlobal(); }
    }, 10_000);
    return () => clearInterval(timer);
  }, [token, load, loadGlobal, pullTheme]);

  // v0.0.99 — THE PRESENCE BEACON. The desktop pairing card can now show
  // "phone connected · last seen 12s ago" instead of leaving the user to
  // guess whether the companion is still on the same session.
  useEffect(() => {
    if (!token) return;
    const ping = () => {
      if (document.visibilityState === 'hidden') return;
      fetch('/api/olympus/mobile/presence', {
        method: 'POST',
        headers,
        body: JSON.stringify({ page: 'm' }),
      }).catch(() => { /* offline: the next tick retries */ });
    };
    ping();
    const timer = setInterval(ping, 30_000);
    return () => clearInterval(timer);
  }, [token, headers]);

  const switchProject = useCallback(async (slug: string) => {
    setActive(slug);
    setPreview(null);
    try {
      await fetch('/api/olympus/projects/active', {
        method: 'PUT', headers, body: JSON.stringify({ slug }),
      });
      void load();
    } catch { /* the poll corrects it */ }
  }, [headers, load]);

  const previewAction = useCallback(async (action: 'start' | 'stop' | 'start-tunnel' | 'stop-tunnel') => {
    if (!active || previewBusy) return;
    setPreviewBusy(true);
    try {
      const r = await mobileFetch('/api/olympus/projects/preview', {
        method: 'POST', headers, body: JSON.stringify({ slug: active, action }),
      });
      const d = await r.json().catch(() => null);
      if (d) setPreview(d);
      if (!r.ok) setError(d?.error || t('m.error', language));
    } catch (e: any) {
      setError(e?.message || t('m.connectionFailed', language));
    } finally { setPreviewBusy(false); }
  }, [active, previewBusy, headers, language]);

  const markPreviewUrl = preview?.recommendedUrl || null;

  const sendMark = useCallback(async () => {
    if (!active || !markPoint || !markInstruction.trim() || markBusy) return;
    setMarkBusy(true);
    setMarkNote('');
    try {
      const mark = {
        id: `mark-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        x: Math.round(markPoint.x),
        y: Math.round(markPoint.y),
        page: (() => { try { return new URL(markPreviewUrl || 'http://localhost/').pathname || '/'; } catch { return '/'; } })(),
        instruction: markInstruction.trim(),
        viewport: { width: Math.round(markPoint.w), height: Math.round(markPoint.h) },
        url: markPreviewUrl || undefined,
        createdAt: new Date().toISOString(),
      };
      const r = await fetch('/api/olympus/marks/send', {
        method: 'POST',
        headers,
        body: JSON.stringify({ slug: active, marks: [mark], previewUrl: markPreviewUrl }),
      });
      const d = await r.json().catch(() => null);
      if (r.ok && d?.ok) {
        setMarkNote(t('m.markSent', language));
        setMarkInstruction('');
        setMarkMode(false);
      } else setMarkNote(d?.error || 'mark failed');
    } catch (e: any) { setMarkNote(e?.message || 'mark failed'); }
    finally { setMarkBusy(false); }
  }, [active, markPoint, markInstruction, markBusy, headers, language, markPreviewUrl]);

  useEffect(() => {
    if (!token || !active) { setPreview(null); return; }
    const pull = async () => {
      try {
        // The route probes the port (with one retry) before it calls a live
        // server down; 20s covers that plus a CPU-throttled host.
        const r = await mobileFetch(`/api/olympus/projects/preview?slug=${encodeURIComponent(active)}`, { cache: 'no-store', headers }, 20_000);
        const d = await r.json().catch(() => null);
        if (r.ok && d?.ok) setPreview((prev) => (JSON.stringify(prev) === JSON.stringify(d) ? prev : d));
      } catch { /* next poll */ }
    };
    void pull();
    const timer = setInterval(() => { if (document.visibilityState !== 'hidden') void pull(); }, 20_000);
    return () => clearInterval(timer);
  }, [token, active, headers]);

  // A new preview origin (tunnel start/stop) is a new document: show the
  // loader until the surface reports it is ready.
  useEffect(() => { setPreviewLoaded(false); }, [preview?.recommendedUrl]);

  useEffect(() => {
    if (!token || !active) { setGit(null); return; }
    let live = true;
    mobileFetch(`/api/olympus/projects/github?slug=${encodeURIComponent(active)}`, { cache: 'no-store', headers })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (live) setGit(d); })
      .catch(() => { if (live) setGit(null); });
    return () => { live = false; };
  }, [token, active, headers]);

  const onLevel = useCallback((v: number) => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - levelGate.current < 90) return;
    levelGate.current = now;
    setLevel(v);
  }, []);

  const speak = useCallback((text: string) => {
    void speakAs(text, 'apollo', language, setSpeaking, onLevel);
  }, [language, onLevel]);

  // v0.0.66 — voice needs a secure context. The LAN HTTP page can still drive
  // the app, but the mic is blocked by the browser; this opens the same
  // session over the HTTPS tunnel (the token rides the fragment).
  const openSecure = useCallback(async () => {
    if (tunnelBusy) return;
    setTunnelBusy(true);
    setError(null);
    try {
      let url = tunnelUrl;
      if (!url) {
        const r = await mobileFetch('/api/olympus/mobile/tunnel', {
          method: 'POST', headers, body: JSON.stringify({ action: 'start' }),
        });
        const d = await r.json().catch(() => null);
        if (r.ok && d?.url) { url = String(d.url); setTunnelUrl(url); }
        else setError(d?.error || t('m.secureNeedsTunnel', language));
      }
      if (url && token) {
        // The target is the EXTERNAL tunnel origin, not an internal route.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign(`${url}/m#t=${encodeURIComponent(token)}`);
      }
    } catch (e: any) {
      setError(e?.message || t('m.connectionFailed', language));
    } finally { setTunnelBusy(false); }
  }, [tunnelBusy, tunnelUrl, headers, token, language]);

  const askApollo = useCallback(async (text: string) => {
    const prompt = text.trim();
    if (!prompt || busy || !token) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setError(null);
    setStreamText('');
    pushLog(`${t('m.you', language)}: ${prompt}`);
    try {
      // v0.0.84 edit — after a hibernate/wake the Next server can be
      // restarting exactly when the phone sends. One bounded retry turns a
      // transient 502/abort into delivery instead of a lost prompt.
      let res: Response | null = null;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        if (controller.signal.aborted) throw new Error('aborted');
        try {
          res = await mobileFetch('/api/olympus/action', {
            method: 'POST',
            headers,
            body: JSON.stringify({ action: 'prompt', text: prompt, conversationId: active ? `mobile-${active}` : 'mobile', project: active || undefined }),
            signal: controller.signal,
          }, 30 * 60_000);
          if (res.ok && res.body) break;
          if (attempt === 0 && (res.status >= 500 || res.status === 0)) {
            await new Promise((r) => setTimeout(r, 1500));
            continue;
          }
          break;
        } catch (e) {
          if (controller.signal.aborted) throw e;
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 1500));
            continue;
          }
          throw e;
        }
      }
      if (!res || !res.ok || !res.body) throw new Error(`HTTP ${res?.status ?? 'network'}`);
      // v0.0.99 — the accumulator merges `text` parts and never lets a
      // progress log or a late error replace the answer. The partial text
      // renders while the god is still speaking.
      const acc = createAnswerAccumulator((partial) => setStreamText(partial));
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        acc.feed(decoder.decode(value, { stream: true }));
      }
      const reply = acc.text.trim() || acc.summary?.trim() || t('m.received', language);
      pushLog(reply);
      if (acc.error && !acc.text) setError(acc.error);
      speak(reply);
      void load();
    } catch (e: any) {
      if (controller.signal.aborted) {
        pushLog(t('m.stopped', language));
      } else {
        setError(e?.message || t('m.connectionFailed', language));
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setBusy(false);
      setStreamText('');
    }
  }, [active, busy, token, headers, language, speak, load, pushLog]);

  const stopAsk = useCallback(() => {
    try { abortRef.current?.abort(); } catch { /* already gone */ }
    abortRef.current = null;
    setBusy(false);
    setStreamText('');
  }, []);

  useEffect(() => () => {
    try { abortRef.current?.abort(); } catch { /* unmounted */ }
  }, []);

  // v0.0.85 — the companion's zero-token answer. "Resumo", "briefing",
  // "me atualiza" and "o que está sendo desenvolvido" read the project
  // document on disk and Apollo speaks it; a real task still goes to the
  // terminal. The same document is the widget's briefing.
  const loadBriefing = useCallback(async (): Promise<ProjectBriefing | null> => {
    if (!token) return null;
    setBriefingBusy(true);
    try {
      const response = await mobileFetch('/api/olympus/briefing', { cache: 'no-store', headers }, 20_000);
      if (!response.ok) return null;
      const data = await response.json().catch(() => null);
      if (data?.ok) setBriefing(data);
      return data;
    } catch { return null; }
    finally { setBriefingBusy(false); }
  }, [token, headers]);

  const speakBriefing = useCallback(async () => {
    const data = briefing?.ok ? briefing : await loadBriefing();
    if (!data?.ok) {
      setError(data?.error || t('m.connectionFailed', language));
      return;
    }
    const speech = briefingSpeech(data, language);
    setLog((lines) => [...lines.slice(-3), `Apollo: ${speech}`]);
    void speakAs(speech, 'apollo', language, setSpeaking, onLevel);
  }, [briefing, loadBriefing, language, onLevel]);

  useEffect(() => {
    if (briefingOpen && !briefing) void loadBriefing();
  }, [briefingOpen, briefing, loadBriefing]);

  const sendGlobal = useCallback(async (text: string) => {
    const prompt = text.trim();
    if (!prompt || globalBusy || !token) return;
    if (globalSelected.length > 1 && !window.confirm(`${language === 'pt-BR' ? 'Enviar o texto completo a' : 'Send the full text to'} ${globalSelected.join(', ')}?`)) {
      setComposerText(prompt);
      return;
    }
    setGlobalBusy(true);
    setGlobalError(null);
    try {
      const r = await fetch('/api/olympus/global/chat', {
        method: 'POST', headers: { ...headers, 'x-olympus-language': language },
        body: JSON.stringify({ action: 'prompt', text: prompt, projects: globalSelected }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      if (Array.isArray(d.messages)) setGlobalMessages(d.messages);
      if (d.opened) {
        const opened = String(d.opened);
        setActive(opened);
        setGlobalActiveSlug(opened);
        try { await fetch('/api/olympus/projects/active', { method: 'PUT', headers, body: JSON.stringify({ slug: opened }) }); } catch { /* poll corrects */ }
      }
      const reply = String(d.reply || '');
      if (reply) {
        pushLog(`Apollo Global: ${reply}`);
        void speakAs(reply, 'apollo', language, setSpeaking, onLevel);
      }
      if (Array.isArray(d.queued) && d.queued.length > 0) pushLog(`${t('m.global', language)} → ${d.queued.join(', ')}`);
      void loadGlobal();
      void load();
    } catch (e: any) {
      setComposerText(prev => prev || prompt);
      setGlobalError(e?.message || 'Apollo Global could not route the prompt');
    } finally { setGlobalBusy(false); }
  }, [globalBusy, token, headers, globalSelected, language, onLevel, pushLog, loadGlobal, load]);

  const clearGlobal = useCallback(async () => {
    try {
      const r = await fetch('/api/olympus/global/chat', { method: 'POST', headers, body: JSON.stringify({ action: 'clear' }) });
      if (!r.ok) { setGlobalError((await r.json()).error); return; }
      setGlobalMessages([]);
    } catch { /* keep the local list */ }
  }, [headers]);

  const openProjectFromGlobal = useCallback(async (slug: string) => {
    setMode('project');
    setGlobalSelected([]);
    await switchProject(slug);
  }, [switchProject]);

  const submitComposer = useCallback(() => {
    const q = composerText.trim();
    if (!q) return;
    setComposerText('');
    if (mode === 'global') void sendGlobal(q);
    else void askApollo(q);
  }, [composerText, mode, sendGlobal, askApollo]);

  const connectFromValue = useCallback(async (raw: string) => {
    const v = raw.trim();
    if (!v) return;
    setError(null);
    try {
      if (/^https?:\/\//i.test(v)) {
        const u = new URL(v);
        const hash = new URLSearchParams(u.hash.replace(/^#/, ''));
        const code = hash.get('pair') || '';
        const fromHash = hash.get('t') || '';
        if (code) {
          if (u.origin !== window.location.origin) {
            setError(t('m.scanPairingLink', language));
            return;
          }
          const { credential, device } = await redeemMobilePairingSession({
            code, origin: window.location.origin, deviceName: 'Mobile browser',
            fetcher: (url, init) => fetch(url, init),
          });
          writeMobileCredential(window.sessionStorage, credential);
          try { writeMobileCredential(window.localStorage, credential); } catch { /* private */ }
          const meta: MobileSessionMeta = { expiresAt: device?.expiresAt ?? null, pairedAt: new Date().toISOString() };
          try { writeMobileSessionMeta(window.localStorage, meta); } catch { /* private */ }
          setSessionMeta(meta);
          setToken(credential);
          return;
        }
        if (fromHash) {
          try { localStorage.setItem(TOKEN_KEY, fromHash); } catch { /* ignore */ }
          setToken(fromHash);
          return;
        }
        setError(t('m.scanPairingLink', language));
        return;
      }
      try { localStorage.setItem(TOKEN_KEY, v); } catch { /* ignore */ }
      setToken(v);
    } catch (e: any) {
      setError(e?.message || t('m.scanPairingLink', language));
    }
  }, [language]);

  useEffect(() => {
    if (globalListRef.current) globalListRef.current.scrollTop = globalListRef.current.scrollHeight;
  }, [globalMessages.length, globalBusy, mode]);

  const hold = useHoldToTalk({
    language,
    onText: (text) => {
      if (mode === 'global') void sendGlobal(text);
      else if (isBriefingIntent(text)) void speakBriefing();
      else void askApollo(text);
    },
    onError: (message) => setError(message),
  });

  // The verdict is the honest word: a parked/interrupted walk often has no
  // live campaign state, but the user must see 'parado', not 'ocioso'.
  const campaign = (() => {
    const verdict = String(run?.verdict || '').toUpperCase();
    if (verdict === 'RUNNING') return 'running';
    if (verdict === 'PARKED') return 'parked';
    if (verdict === 'INTERRUPTED') return 'interrupted';
    if (verdict === 'IDLE') return 'idle';
    return run?.campaign?.state || 'none';
  })();
  const completed = Number(run?.hops?.completed ?? 0);
  const total = Number(run?.hops?.total ?? 0);
  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
  const campaignLabel =
    campaign === 'running' ? t('m.stateRunning', language)
      : campaign === 'parked' ? t('m.stateParked', language)
      : campaign === 'interrupted' ? t('m.interrupted', language)
        : campaign === 'unverified' ? t('m.interrupted', language)
          : campaign === 'done' ? t('m.stateDone', language)
            : campaign === 'none' ? t('m.stateIdle', language)
              : campaign;
  // v0.0.81 — resuming a walk is an IDLE action. A live campaign or an
  // in-flight hop means the walker is already holding the lane; showing a
  // resume button there invites a second walk and a lock fight.
  const inFlightCount = Number(run?.hops?.inFlight ?? 0);
  const canResumeWalk = !!active
    && campaign !== 'running'
    && inFlightCount === 0
    && (!!run?.hops?.parked?.hopId || campaign === 'parked' || campaign === 'unverified' || /parked|interrupted/i.test(campaign));
  const activeProject = projects.find((p) => p.slug === active);
  const allProjects: GlobalProject[] = (() => {
    const map = new Map<string, GlobalProject>();
    for (const p of projects) map.set(p.slug, { slug: p.slug, name: p.name, path: p.path, brief: p.brief ? { ...p.brief } : null });
    for (const p of globalProjects) map.set(p.slug, { ...(map.get(p.slug) ?? { slug: p.slug }), ...p, name: p.name || map.get(p.slug)?.name || p.slug });
    return [...map.values()];
  })();

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isIos = /iPhone|iPad|iPod/i.test(ua);

  if (!token) {
    return (
      <main onPointerDownCapture={unlockVoice} className="relative flex min-h-dvh flex-col overflow-hidden bg-olympus-bg text-olympus-text">
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          <div className="absolute -top-24 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full opacity-50 blur-3xl" style={{ background: `radial-gradient(circle, ${palette.gold}2e, transparent 70%)` }} />
          <div className="absolute bottom-0 right-0 h-56 w-56 rounded-full opacity-25 blur-3xl" style={{ background: `radial-gradient(circle, ${palette.cyan}22, transparent 70%)` }} />
        </div>
        <header className="relative z-10 flex items-center justify-end px-4 pt-[calc(env(safe-area-inset-top)+12px)]">
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as Language)}
            aria-label={t('settings.language', language)}
            className="rounded-full border border-olympus-gold/15 bg-olympus-panel/60 px-2.5 py-1.5 text-[10px] font-mono text-olympus-text-dim outline-none"
          >
            {LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.native}</option>)}
          </select>
        </header>
        <div className="relative z-10 mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-6 pb-10">
          <div className="mb-8 text-center">
            <div className="relative mx-auto mb-5 flex h-24 w-24 items-center justify-center" data-mobile-logo>
              <span className="absolute inset-0 rounded-full border border-dashed border-olympus-gold/25" style={{ animation: 'spin 26s linear infinite' }} />
              <span className="absolute inset-2.5 rounded-full border border-olympus-cyan/15" />
              <AnimatedMark size={72} />
            </div>
            <h1 className="text-[17px] font-semibold tracking-[0.22em] text-olympus-text">OLYMPUS</h1>
            <p className="mt-1 text-[11px] font-mono text-olympus-gold">{t('m.connectTitle', language)}</p>
            <p className="mx-auto mt-2 max-w-[290px] text-[11px] leading-relaxed text-olympus-text-dim">{t('m.connectSub', language)}</p>
          </div>
          <div className="rounded-3xl border border-olympus-gold/15 bg-olympus-panel/60 p-4">
            <label className="mb-1.5 block text-[8.5px] font-mono uppercase tracking-[0.18em] text-olympus-text-dim" htmlFor="mobile-connect-input">{t('m.pasteLink', language)}</label>
            <input
              id="mobile-connect-input"
              value={tokenDraft}
              onChange={(e) => setTokenDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void connectFromValue(tokenDraft); }}
              placeholder={t('m.pasteLink', language)}
              aria-label={t('m.pasteLink', language)}
              autoCapitalize="none" autoCorrect="off" spellCheck={false}
              className="w-full rounded-2xl border border-olympus-gold/15 bg-olympus-bg/70 px-4 py-3.5 text-[14px] outline-none placeholder:text-olympus-text-dim focus:border-olympus-gold/50"
            />
            <button
              type="button"
              onClick={() => void connectFromValue(tokenDraft)}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-olympus-gold py-3.5 text-[13px] font-semibold text-olympus-bg active:scale-[0.99]"
            ><Check size={15} /> {t('m.connect', language)}</button>
            <button
              type="button"
              onClick={() => setScanOpen(true)}
              data-mobile-scan-qr
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl border border-olympus-gold/20 bg-olympus-bg/40 py-3 text-[11px] font-mono text-olympus-text-dim transition-colors hover:border-olympus-gold/40 hover:text-olympus-gold"
            ><ScanLine size={14} /> {t('m.scanQr', language)}</button>
            {error && <p className="mt-3 rounded-xl border border-olympus-red/25 bg-olympus-red/5 px-3 py-2 text-[10px] leading-relaxed text-olympus-red">{error}</p>}
          </div>

          {/* v0.2.5 — APK download card: signed Android companion + install permission/analysis note. */}
          <div className="mt-3 rounded-3xl border border-olympus-gold/15 bg-olympus-panel/60 p-4" data-mobile-apk-card>
            <div className="flex items-center gap-2">
              <Smartphone size={14} className="text-olympus-gold" />
              <span className="text-[11px] font-semibold tracking-[0.06em] text-olympus-text">{t('m.apkTitle', language)}</span>
              {apkMeta?.version && <span className="ml-auto text-[9px] font-mono text-olympus-text-dim">v{apkMeta.version}{apkMeta.size ? ` · ${Math.max(1, Math.round(apkMeta.size / 1024))} KB` : ''}</span>}
            </div>
            {isIos ? (
              <p className="mt-2 text-[9.5px] leading-relaxed text-olympus-text-dim">{t('m.iosApkHint', language)}</p>
            ) : (
              <>
                <a
                  href="/api/olympus/mobile/android?download=1"
                  data-mobile-apk-download
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-olympus-gold py-3 text-[12px] font-semibold text-olympus-bg active:scale-[0.99]"
                ><Download size={14} /> {t('m.apkDownload', language)}</a>
                <p className="mt-2 text-[9px] leading-relaxed text-olympus-text-dim">{t('m.apkNote', language)}</p>
                {apkMeta?.sha256 && (
                  <details className="mt-2 rounded-xl border border-olympus-gold/10 bg-olympus-bg/40 px-2.5 py-2">
                    <summary className="cursor-pointer text-[8.5px] font-mono uppercase tracking-[0.14em] text-olympus-gold">{t('m.apkSha', language)} · {apkMeta.signing || 'v2/v3'}</summary>
                    <div className="mt-2 flex items-center gap-1.5">
                      <code className="min-w-0 flex-1 break-all text-[8px] font-mono text-olympus-text-dim">{apkMeta.sha256}</code>
                      <button
                        type="button"
                        onClick={() => {
                          const sha = apkMeta.sha256 || '';
                          if (!sha) return;
                          void navigator.clipboard?.writeText(sha).then(() => { setCopiedSha(true); setTimeout(() => setCopiedSha(false), 1600); }).catch(() => {});
                        }}
                        className="shrink-0 rounded-lg border border-olympus-gold/25 px-2 py-1 text-[8.5px] font-mono text-olympus-gold"
                      >{copiedSha ? t('m.apkCopied', language) : t('m.apkCopySha', language)}</button>
                    </div>
                  </details>
                )}
              </>
            )}
          </div>

          {/* v0.2.5 — PWA / home-screen install (themed favicon) + session lifecycle explanation. */}
          <div className="mt-3 rounded-3xl border border-olympus-gold/15 bg-olympus-panel/60 p-4" data-mobile-install-card>
            <div className="flex items-center gap-2">
              <Download size={14} className="text-olympus-cyan" />
              <span className="text-[11px] font-semibold tracking-[0.06em] text-olympus-text">{t('m.installTitle', language)}</span>
            </div>
            {pwa.installed ? (
              <p className="mt-2 text-[10px] font-mono text-olympus-green">{t('m.installed', language)}</p>
            ) : pwa.installEvent ? (
              <button
                type="button"
                onClick={() => void pwa.install()}
                data-mobile-install-pwa
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-olympus-gold/30 bg-olympus-gold/10 py-3 text-[11px] font-mono text-olympus-gold active:scale-[0.99]"
              ><Download size={13} /> {t('m.installApp', language)}</button>
            ) : null}
            <p className="mt-2 text-[9px] leading-relaxed text-olympus-text-dim">{t('m.installHintLong', language)}</p>
          </div>

          <div className="mt-3 rounded-3xl border border-olympus-gold/15 bg-olympus-panel/60 p-4" data-mobile-session-card>
            <div className="text-[9px] font-mono uppercase tracking-[0.16em] text-olympus-text-dim">{t('m.sessionTitle', language)}</div>
            <p className="mt-1.5 text-[9.5px] leading-relaxed text-olympus-text">
              {sessionMeta
                ? (sessionMeta.expiresAt ? t('m.sessionExpires', language, { when: new Date(sessionMeta.expiresAt).toLocaleString() }) : t('m.sessionInfinite', language))
                : t('m.sessionDesktopHint', language)}
            </p>
            <p className="mt-1 text-[9px] leading-relaxed text-olympus-text-dim">{t('m.sessionReconnect', language)}</p>
          </div>

          <p className="mt-4 text-center text-[9.5px] leading-relaxed text-olympus-text-dim">{t('m.connectNote', language)}</p>
        </div>
        <MobileQrScan
          open={scanOpen}
          onClose={() => setScanOpen(false)}
          onResult={(value) => { setScanOpen(false); void connectFromValue(value); }}
          language={language}
        />
      </main>
    );
  }

  const activeName = activeProject?.name || active || t('m.noProject', language);
  const parkedCount = allProjects.filter((p) => p.brief?.status === 'parked').length;
  const runningCount = allProjects.filter((p) => p.brief?.status === 'running').length;
  const globalStatusLine = mode === 'global'
    ? `${t('m.global', language)} · ${allProjects.length} ${t('m.projects', language)}${runningCount ? ` · ${runningCount} running` : ''}${parkedCount ? ` · ${parkedCount} parked` : ''}${globalSelected.length ? ` · ${globalSelected.join(', ')}` : ''}`
    : `${total > 0 ? `${pct}% · ${completed}/${total} ${t('m.hops', language)}` : campaignLabel}${run?.hops?.parked?.hopId ? ` · ${t('m.parkedAt', language)} ${run.hops.parked.hopId}` : ''}`;

  return (
    <main onPointerDownCapture={unlockVoice} className="relative flex h-dvh w-full flex-col overflow-hidden bg-olympus-bg text-olympus-text">
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -top-36 left-1/2 h-80 w-80 -translate-x-1/2 rounded-full opacity-45 blur-3xl" style={{ background: `radial-gradient(circle, ${(mode === 'global' ? palette.gold : tint)}30, transparent 70%)` }} />
        <div className="absolute bottom-0 right-0 h-56 w-56 rounded-full opacity-20 blur-3xl" style={{ background: `radial-gradient(circle, ${palette.cyan}22, transparent 70%)` }} />
      </div>

      <header className="relative z-10 flex shrink-0 items-center gap-2.5 px-4 pt-[calc(env(safe-area-inset-top)+12px)] pb-2">
        <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-olympus-gold/20 bg-olympus-panel/70">
          <AnimatedMark size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.24em] text-olympus-text">
            <span>OLYMPUS</span>
            <span className="inline-flex items-center gap-1 rounded-full border border-olympus-green/25 bg-olympus-green/10 px-1.5 py-0.5 text-[7.5px] font-mono font-medium tracking-normal text-olympus-green">
              <span className="h-1.5 w-1.5 rounded-full bg-olympus-green" /> live
            </span>
          </div>
          <div className="truncate text-[9.5px] font-mono text-olympus-text-dim">
            {mode === 'global' ? t('m.globalSub', language) : `${activeName} · ${campaignLabel}`}
          </div>
        </div>
        <button
          type="button"
          onClick={() => { setNotifyOpen(true); notifications.markRead(); }}
          aria-label={t('w.notifications', language)}
          className="relative flex h-10 w-10 items-center justify-center rounded-full border border-olympus-gold/15 bg-olympus-panel/50 text-olympus-text-dim transition-colors hover:border-olympus-gold/35 hover:text-olympus-gold"
        >
          <Bell size={15} />
          {notifications.unread > 0 && (
            <span className="absolute right-1 top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-olympus-gold px-0.5 text-[7px] font-bold text-olympus-bg">
              {notifications.unread > 9 ? '9+' : notifications.unread}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setDetailsOpen(true)}
          aria-label={t('m.details', language)}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-olympus-gold/15 bg-olympus-panel/50 text-olympus-text-dim transition-colors hover:border-olympus-gold/35 hover:text-olympus-gold"
        >
          <Settings2 size={15} />
        </button>
      </header>

      <section className="relative z-10 shrink-0 px-4 pb-2">
        <div className="flex rounded-2xl border border-olympus-gold/12 bg-olympus-panel/50 p-1" role="tablist" aria-label="Mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'global'}
            data-mobile-mode="global"
            onClick={() => setMode('global')}
            className={cn(
              'flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-[11px] font-mono transition-all',
              mode === 'global' ? 'bg-olympus-gold/15 text-olympus-gold ring-1 ring-olympus-gold/30' : 'text-olympus-text-dim hover:text-olympus-text',
            )}
          >
            <Workflow size={13} /> {t('m.global', language)}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'project'}
            data-mobile-mode="project"
            onClick={() => setMode('project')}
            className={cn(
              'flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-[11px] font-mono transition-all',
              mode === 'project' ? 'bg-olympus-gold/15 text-olympus-gold ring-1 ring-olympus-gold/30' : 'text-olympus-text-dim hover:text-olympus-text',
            )}
          >
            <FolderKanban size={13} /> {t('m.project', language)}
          </button>
        </div>

        {mode === 'global' ? (
          <div className="mt-2.5">
            <div className="mb-1.5 flex items-center gap-2 text-[8px] font-mono uppercase tracking-[0.18em] text-olympus-text-dim">
              <span>{t('m.targets', language)}</span>
              <span className="normal-case tracking-normal opacity-70">{globalSelected.length ? `${globalSelected.length} ${t('m.selected', language)}` : t('m.autoTargets', language)}</span>
              {globalSelected.length > 0 && (
                <button type="button" onClick={() => setGlobalSelected([])} className="ml-auto normal-case tracking-normal text-olympus-gold">{t('m.clear', language)}</button>
              )}
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
              {allProjects.length === 0 && <span className="text-[10px] font-mono text-olympus-text-dim">{t('m.noProjects', language)}</span>}
              {allProjects.map((p) => {
                const on = globalSelected.includes(p.slug);
                const status = p.brief?.status;
                const dot = status === 'running' ? 'bg-olympus-green' : status === 'parked' ? 'bg-olympus-amber-soft' : status === 'done' ? 'bg-olympus-gold' : 'bg-olympus-text-dim/40';
                return (
                  <div
                    key={p.slug}
                    className={cn(
                      'flex shrink-0 items-center rounded-full border transition-colors',
                      on ? 'border-olympus-gold/60 bg-olympus-gold/12 text-olympus-gold' : 'border-olympus-gold/12 bg-olympus-panel/40 text-olympus-text-dim',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setGlobalSelected((prev) => (prev.includes(p.slug) ? prev.filter((s) => s !== p.slug) : [...prev, p.slug]))}
                      aria-pressed={on}
                      data-global-target={p.slug}
                      className="flex items-center gap-1.5 py-1.5 pl-2.5 pr-1.5 text-[10px] font-mono"
                    >
                      <span className={cn('h-1.5 w-1.5 rounded-full', dot)} />
                      <span className="max-w-[108px] truncate">{p.name || p.slug}</span>
                      {typeof p.brief?.total === 'number' && p.brief.total > 0 && (
                        <span className="tabular-nums opacity-60">{p.brief.completed ?? 0}/{p.brief.total}</span>
                      )}
                      {on && <Check size={10} />}
                    </button>
                    <button
                      type="button"
                      onClick={() => void openProjectFromGlobal(p.slug)}
                      aria-label={`${t('m.openProject', language)} ${p.name || p.slug}`}
                      data-global-open={p.slug}
                      className="py-1.5 pl-0.5 pr-2 opacity-60 hover:opacity-100"
                    ><ArrowUpRight size={11} /></button>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="mt-2.5 flex gap-1.5 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
            {allProjects.length === 0 && <span className="text-[10px] font-mono text-olympus-text-dim">{t('m.noProjects', language)}</span>}
            {allProjects.map((p) => {
              const on = p.slug === active;
              const status = p.brief?.status;
              const dot = status === 'running' ? 'bg-olympus-green' : status === 'parked' ? 'bg-olympus-amber-soft' : status === 'done' ? 'bg-olympus-gold' : 'bg-olympus-text-dim/40';
              return (
                <button
                  key={p.slug}
                  type="button"
                  onClick={() => void switchProject(p.slug)}
                  aria-pressed={on}
                  data-project-tab={p.slug}
                  className={cn(
                    'flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[10px] font-mono transition-colors',
                    on ? 'border-olympus-gold/60 bg-olympus-gold/12 text-olympus-gold' : 'border-olympus-gold/12 bg-olympus-panel/40 text-olympus-text-dim',
                  )}
                >
                  <span className={cn('h-1.5 w-1.5 rounded-full', dot)} />
                  <span className="max-w-[108px] truncate">{p.name || p.slug}</span>
                  {typeof p.brief?.total === 'number' && p.brief.total > 0 && (
                    <span className="tabular-nums opacity-60">{p.brief.completed ?? 0}/{p.brief.total}</span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </section>

      <section className="relative z-10 flex min-h-0 flex-1 flex-col">
        {mode === 'global' ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex shrink-0 items-center gap-2 px-4 pb-1.5 pt-0.5">
              <span className="text-[8px] font-mono uppercase tracking-[0.2em] text-olympus-text-dim">{t('m.globalLane', language)}</span>
              <span className="ml-auto flex items-center gap-2 text-[8px] font-mono text-olympus-text-dim">
                {globalMessages.length > 0 && (
                  <button type="button" onClick={() => void clearGlobal()} data-mobile-global-clear className="hover:text-olympus-gold">{t('m.clear', language)}</button>
                )}
                <span>{globalLoading ? '…' : 'live'}</span>
              </span>
            </div>
            <div ref={globalListRef} className="min-h-0 flex-1 overflow-y-auto px-4 pb-3" data-mobile-global-thread>
              {globalMessages.length === 0 && !globalBusy && (
                <div className="flex h-full flex-col items-center justify-center px-2 text-center">
                  <div className="relative mb-4 flex h-20 w-20 items-center justify-center">
                    <span className="absolute inset-0 rounded-full border border-dashed border-olympus-gold/25" style={{ animation: 'spin 28s linear infinite' }} />
                    <span className="absolute inset-2.5 rounded-full border border-olympus-cyan/15" />
                    <AnimatedMark size={52} />
                  </div>
                  <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-olympus-text">{t('m.globalEmptyTitle', language)}</h2>
                  <p className="mt-1.5 max-w-[270px] text-[11px] leading-relaxed text-olympus-text-dim">{t('m.globalEmpty', language)}</p>
                  <div className="mt-4 flex flex-col items-center gap-1.5">
                    {[t('m.sug1', language), t('m.sug2', language), t('m.sug3', language)].map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        onClick={() => void sendGlobal(suggestion)}
                        className="rounded-full border border-olympus-gold/15 bg-olympus-panel/40 px-3 py-1.5 text-[10px] font-mono text-olympus-text-dim transition-colors hover:border-olympus-gold/35 hover:text-olympus-gold"
                      >{suggestion}</button>
                    ))}
                  </div>
                </div>
              )}
              <div className="space-y-3">
                {globalMessages.map((m, i) => (
                  <div key={`${i}-${m.ts || ''}`} className={cn('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
                    <div className={cn('max-w-[86%]', m.role === 'user' ? 'items-end' : 'items-start')}>
                      {m.role === 'apollo' && (
                        <div className="mb-1 flex items-center gap-1.5 text-[8px] font-mono uppercase tracking-[0.18em] text-olympus-gold">
                          <AnimatedMark size={11} /> Apollo Global
                          {m.ts && <span className="text-olympus-text-dim/60">{new Date(m.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>}
                        </div>
                      )}
                      <div className={cn(
                        'rounded-2xl px-3.5 py-2.5 text-[12px] leading-relaxed whitespace-pre-wrap break-words',
                        m.role === 'user'
                          ? 'rounded-br-md border border-olympus-gold/25 bg-olympus-gold/10 text-olympus-text'
                          : 'rounded-bl-md border border-olympus-gold/10 bg-olympus-panel/60 text-olympus-text',
                      )}>
                        {m.status && <div className="text-[10px] text-olympus-gold">{m.status}</div>}
                        {m.role === 'user' && m.text.length > 1800 ? <details><summary>{m.text.slice(0, 150)}…</summary>{m.text}</details> : m.text}
                        {Array.isArray(m.queued) && m.queued.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {m.queued.map((slug) => <span key={slug} className="rounded-full border border-olympus-cyan/25 bg-olympus-cyan/5 px-1.5 py-0.5 text-[8px] font-mono text-olympus-cyan">{slug}</span>)}
                          </div>
                        )}
                        {Array.isArray(m.targets) && m.targets.length > 0 && m.role === 'user' && (
                          <div className="mt-1.5 flex flex-wrap justify-end gap-1">
                            {m.targets.map((slug) => <span key={slug} className="rounded-full bg-olympus-gold/10 px-1.5 py-0.5 text-[8px] font-mono text-olympus-gold">{slug}</span>)}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
                {globalBusy && (
                  <div className="flex justify-start">
                    <div className="flex items-center gap-2 rounded-2xl rounded-bl-md border border-olympus-gold/10 bg-olympus-panel/60 px-3.5 py-2.5 text-[11px] font-mono text-olympus-text-dim">
                      <Loader2 size={12} className="animate-spin text-olympus-gold" /> Apollo Global is routing…
                    </div>
                  </div>
                )}
              </div>
            </div>
            {globalError && (
              <div className="mx-4 mb-2 flex items-center gap-2 rounded-xl border border-olympus-red/25 bg-olympus-red/5 px-3 py-2 text-[10px] text-olympus-red">
                <button type="button" onClick={() => setGlobalError(null)} className="flex-1 text-left">{globalError}</button>
              </div>
            )}
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-2">
              <div className="mb-2 overflow-hidden rounded-xl border border-olympus-gold/10">
                <ModelPulse project={active} token={token} />
              </div>
              <div className="rounded-2xl border border-olympus-gold/12 bg-olympus-panel/50 p-3.5">
                <div className="flex items-center gap-2">
                  <span className={cn('h-2 w-2 rounded-full', campaign === 'running' ? 'bg-olympus-green animate-pulse' : campaign === 'parked' ? 'bg-olympus-amber-soft' : 'bg-olympus-text-dim/40')} />
                  <span className="text-[9px] font-mono uppercase tracking-[0.18em] text-olympus-text-dim">{t('m.campaign', language)}</span>
                  <span className="ml-auto text-[9px] font-mono text-olympus-text-dim">{campaignLabel}</span>
                </div>
                <div className="mt-2 flex items-end justify-between gap-2">
                  <div className="text-[22px] font-semibold leading-none tracking-[-0.02em]">
                    {completed}<span className="text-[12px] font-mono text-olympus-text-dim">/{total || '—'}</span>
                  </div>
                  <div className="text-[12px] font-mono" style={{ color: palette.cyan }}>{total ? `${pct}%` : '—'}</div>
                </div>
                <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-olympus-bg">
                  <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${pct}%`, background: palette.gold }} />
                </div>
                <p className="mt-2 line-clamp-2 text-[10.5px] leading-relaxed text-olympus-text-dim">{run?.line || t('m.waitingWalker', language)}</p>
                {run?.hops?.campaignHealth?.line && (
                  <p className={cn(
                    'mt-1 text-[9px] font-mono leading-relaxed break-words',
                    run.hops.campaignHealth.verdict === 'HEALTHY' || run.hops.campaignHealth.verdict === 'DONE'
                      ? 'text-olympus-green'
                      : run.hops.campaignHealth.verdict === 'NEEDS-YOU' || run.hops.campaignHealth.verdict === 'BLOCKED'
                        ? 'text-olympus-red'
                        : 'text-olympus-gold',
                  )}>{run.hops.campaignHealth.line}</p>
                )}
                {(run?.hops?.inFlightList?.length ?? 0) > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {run!.hops!.inFlightList!.map((h) => (
                      <button
                        key={h.hopId}
                        type="button"
                        onClick={() => setSheetHop(h.hopId)}
                        aria-label={`Open ${h.hopId}`}
                        data-tip="Open the hop task sheet"
                        className="rounded-full border border-olympus-cyan/30 px-2 py-0.5 text-[9px] font-mono text-olympus-cyan"
                      >
                        {h.hopId}{h.god ? ` · ${h.god}` : ''}
                        {h.startedAt ? ` · ${Math.max(0, Math.round((Date.now() - new Date(h.startedAt).getTime()) / 1000))}s` : ''}
                        <span className="ml-1 opacity-60">· … tok/s</span>
                      </button>
                    ))}
                  </div>
                )}
                {run?.hops?.parked?.hopId && (
                  <button
                    type="button"
                    onClick={() => setSheetHop(run.hops!.parked!.hopId!)}
                    aria-label={`Open parked hop ${run.hops.parked.hopId}`}
                    className="mt-1.5 cursor-pointer text-[9px] font-mono text-olympus-gold underline decoration-dotted"
                  >
                    {t('m.parkedAt', language)} {run.hops.parked.hopId}
                  </button>
                )}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => { setBriefingOpen(true); void speakBriefing(); }}
                    disabled={briefingBusy}
                    className="inline-flex items-center gap-1.5 rounded-full border border-olympus-gold/25 bg-olympus-gold/5 px-2.5 py-1.5 text-[9.5px] font-mono text-olympus-gold disabled:opacity-50"
                  >
                    {briefingBusy ? <Loader2 size={11} className="animate-spin" /> : <Volume2 size={11} />} {t('w.briefing', language)}
                  </button>
                  {preview?.running && preview.recommendedUrl ? (
                    <button
                      type="button"
                      onClick={() => { setPreviewOpen(true); setMarkMode(false); setMarkNote(''); setPreviewLoaded(false); setPreviewKey((k) => k + 1); }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-olympus-gold/25 bg-olympus-gold/5 px-2.5 py-1.5 text-[9.5px] font-mono text-olympus-gold"
                    ><Eye size={11} /> {t('m.preview', language)}</button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void previewAction('start')}
                      disabled={previewBusy || !active}
                      className="inline-flex items-center gap-1.5 rounded-full border border-olympus-gold/20 px-2.5 py-1.5 text-[9.5px] font-mono text-olympus-text-dim disabled:opacity-40"
                    >{previewBusy ? <Loader2 size={11} className="animate-spin" /> : <Play size={11} />} {t('m.startPreview', language)}</button>
                  )}
                  <button
                    type="button"
                    onClick={() => setTerminalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-olympus-gold/20 px-2.5 py-1.5 text-[9.5px] font-mono text-olympus-text-dim"
                  ><SquareTerminal size={11} /> {t('m.terminal', language)}</button>
                  <button
                    type="button"
                    onClick={() => setParthenonOpen(true)}
                    aria-label="Parthenon — Atlas and Apollo"
                    className="inline-flex items-center gap-1.5 rounded-full border border-olympus-cyan/25 px-2.5 py-1.5 text-[9.5px] font-mono text-olympus-cyan"
                  ><Orbit size={11} /> Parthenon</button>
                </div>
                {active && canResumeWalk && (
                  <button
                    type="button"
                    onClick={() => void resumeWalk()}
                    className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-olympus-cyan/40 bg-olympus-cyan/10 py-2 text-[10px] font-mono text-olympus-cyan"
                    data-tip="Resume only while the lane is idle"
                  ><RefreshCw size={12} /> resume the campaign (detached)</button>
                )}
                {active && !canResumeWalk && (campaign === 'running' || inFlightCount > 0) && (
                  <p className="mt-1.5 text-[9px] font-mono text-olympus-text-dim">
                    {campaign === 'running' ? t('m.stateRunning', language) : campaignLabel} · resume available when idle
                  </p>
                )}
                {queueNote && <p className="mt-1.5 text-[9px] font-mono text-olympus-cyan">{queueNote}</p>}
              </div>

              <div className="mt-3 space-y-2.5" data-mobile-project-thread>
                {log.length === 0 && !streamText && !busy && (
                  <div className="flex flex-col items-center gap-2 py-8 text-center">
                    <AnimatedMark size={38} />
                    <p className="max-w-[250px] text-[10.5px] leading-relaxed text-olympus-text-dim">{t('m.projectEmpty', language)}</p>
                  </div>
                )}
                {log.slice(-14).map((line, i) => {
                  const mine = line.startsWith(`${t('m.you', language)}:`);
                  return (
                    <div key={`${i}-${line.slice(0, 16)}`} className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
                      <div className={cn(
                        'max-w-[88%] rounded-2xl px-3.5 py-2.5 text-[12px] leading-relaxed whitespace-pre-wrap break-words',
                        mine
                          ? 'rounded-br-md border border-olympus-gold/25 bg-olympus-gold/10 text-olympus-text'
                          : 'rounded-bl-md border border-olympus-gold/10 bg-olympus-panel/60 text-olympus-text-dim',
                      )}>{line}</div>
                    </div>
                  );
                })}
                {streamText && (
                  <div className="flex justify-start">
                    <div className="max-w-[88%] rounded-2xl rounded-bl-md border border-olympus-cyan/20 bg-olympus-cyan/5 px-3.5 py-2.5 text-[12px] leading-relaxed whitespace-pre-wrap break-words text-olympus-text">{streamText}</div>
                  </div>
                )}
                {busy && !streamText && (
                  <div className="flex justify-start">
                    <div className="flex items-center gap-2 rounded-2xl rounded-bl-md border border-olympus-gold/10 bg-olympus-panel/60 px-3.5 py-2.5 text-[11px] font-mono text-olympus-text-dim">
                      <Loader2 size={12} className="animate-spin text-olympus-gold" /> {t('m.studioThinking', language)}
                    </div>
                  </div>
                )}
              </div>
              {error && (
                <button type="button" onClick={() => setError(null)} className="mt-2 w-full truncate rounded-xl border border-olympus-red/30 bg-olympus-red/10 px-3 py-2 text-left text-[10px] text-olympus-red">{error}</button>
              )}
            </div>
          </div>
        )}
      </section>

      <div className="relative z-10 shrink-0 border-t border-olympus-gold/10 bg-olympus-bg/95 px-4 pb-[calc(env(safe-area-inset-bottom)+10px)] pt-2.5">
        <div className="mb-1.5 flex items-center gap-2 text-[8px] font-mono text-olympus-text-dim">
          <span data-mobile-campaign-state className="min-w-0 flex-1 truncate">{globalStatusLine}</span>
          {/* Web companion · you talk only with Apollo */}
          {/* Mobile companion · you talk only with Apollo (web and APK) */}
          <span data-mobile-apollo-only data-tip="Mobile companion · you talk only with Apollo" className="shrink-0 text-olympus-text-dim/80">{t('m.apolloOnly', language)}</span>
        </div>
        {!secure && (
          <div className="mb-2 flex items-center gap-2 rounded-xl border border-olympus-gold/25 bg-olympus-gold/5 px-2.5 py-1.5">
            <Lock size={11} className="shrink-0 text-olympus-gold" />
            <p className="min-w-0 flex-1 text-[9px] leading-snug text-olympus-gold">{t('m.secureVoice', language)}</p>
            <button type="button" onClick={() => void openSecure()} disabled={tunnelBusy} className="shrink-0 rounded-lg bg-olympus-gold px-2 py-1 text-[9px] font-semibold text-olympus-bg disabled:opacity-40">
              {tunnelBusy ? <Loader2 size={10} className="animate-spin" /> : t('m.secureOpen', language)}
            </button>
          </div>
        )}
        {pwa.installEvent && (
          <div className="mb-2 flex items-center gap-2 rounded-xl border border-olympus-gold/20 bg-olympus-gold/5 px-2.5 py-1.5">
            <Download size={11} className="shrink-0 text-olympus-gold" />
            <p className="min-w-0 flex-1 truncate text-[9px] leading-snug text-olympus-text-dim">{t('m.installHint', language)}</p>
            <button type="button" onClick={() => void pwa.install()} className="shrink-0 rounded-lg bg-olympus-gold px-2 py-1 text-[9px] font-semibold text-olympus-bg active:scale-[0.98]">
              {t('m.installApp', language)}
            </button>
          </div>
        )}
        <div className="flex items-end gap-2">
          <div className="relative flex h-[64px] w-[64px] shrink-0 items-center justify-center">
            <PlasmaRing
              tint={mode === 'global' ? palette.gold : tint}
              level={hold.recording ? hold.level : level}
              speaking={speaking}
              recording={hold.recording}
              size={64}
            >
              <button
                type="button"
                onPointerDown={(e) => { e.preventDefault(); if (!secure) { void openSecure(); return; } e.currentTarget.setPointerCapture(e.pointerId); void hold.start(); }}
                onPointerUp={(e) => { e.preventDefault(); hold.stop(false); }}
                onPointerCancel={() => hold.stop(true)}
                onContextMenu={(e) => e.preventDefault()}
                data-mobile-ring
                aria-label={mode === 'global' ? t('m.holdToTalkGlobal', language) : t('m.holdToTalk', language)}
                aria-pressed={hold.recording}
                className="flex h-12 w-12 shrink-0 select-none items-center justify-center rounded-full border"
                style={{
                  touchAction: 'none',
                  borderColor: hold.recording ? palette.red : `${mode === 'global' ? palette.gold : tint}55`,
                  background: `radial-gradient(circle at 50% 45%, ${mode === 'global' ? palette.gold : tint}22, transparent 72%)`,
                }}
              >
                {hold.transcribing
                  ? <Loader2 size={18} className="animate-spin" style={{ color: mode === 'global' ? palette.gold : tint }} />
                  : hold.recording
                    ? <Mic size={20} style={{ color: palette.red }} />
                    : <Mic size={18} style={{ color: mode === 'global' ? palette.gold : tint }} />}
              </button>
            </PlasmaRing>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-end gap-1.5 rounded-2xl border border-olympus-gold/15 bg-olympus-panel/60 p-1.5 pl-3 transition-colors focus-within:border-olympus-gold/40">
              <textarea
                value={composerText}
                onChange={(e) => setComposerText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submitComposer(); } }}
                rows={1}
                placeholder={mode === 'global' ? t('m.globalPlaceholder', language) : t('m.projectPlaceholder', language)}
                aria-label={mode === 'global' ? t('m.globalPlaceholder', language) : t('m.projectPlaceholder', language)}
                data-mobile-composer
                className="max-h-24 min-h-[38px] flex-1 resize-none bg-transparent py-2 text-[13px] leading-relaxed text-olympus-text outline-none placeholder:text-olympus-text-dim"
              />
              {mode === 'project' && busy ? (
                <button type="button" onClick={stopAsk} aria-label={t('m.stop', language)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-olympus-red/30 bg-olympus-red/10 text-olympus-red">
                  <Square size={14} />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={submitComposer}
                  disabled={!composerText.trim() || (mode === 'global' ? globalBusy : busy)}
                  aria-label={t('m.send', language)}
                  data-mobile-send
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-olympus-gold/15 text-olympus-gold ring-1 ring-olympus-gold/30 transition-opacity disabled:opacity-35"
                >
                  {(mode === 'global' ? globalBusy : busy) ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
                </button>
              )}
            </div>
            <div className="mt-1 flex items-center gap-2 px-1 text-[8px] font-mono text-olympus-text-dim">
              <span className="truncate">
                {hold.recording ? t('m.recordingRelease', language)
                  : hold.transcribing ? t('m.transcribing', language)
                    : mode === 'global' && globalBusy ? 'Apollo Global…'
                      : mode === 'project' && busy ? t('m.studioThinking', language)
                        : mode === 'global' ? t('m.holdToTalkGlobal', language) : t('m.holdToTalk', language)}
              </span>
              {mode === 'project' && (
                <>
                  <button type="button" onClick={() => setBriefingOpen(true)} className="ml-auto shrink-0 hover:text-olympus-gold">{t('w.briefing', language)}</button>
                  <button type="button" onClick={() => setDetailsOpen(true)} className="shrink-0 hover:text-olympus-gold">{t('m.details', language)}</button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {detailsOpen && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/60" onClick={() => setDetailsOpen(false)} role="dialog" aria-modal="true" aria-label={t('m.details', language)}>
          <div
            className="max-h-[88dvh] w-full overflow-y-auto rounded-t-3xl border-t border-olympus-gold/20 bg-olympus-panel p-4 pb-[calc(env(safe-area-inset-bottom)+18px)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-olympus-gold/25" />
            <div className="mb-3 flex items-center gap-2">
              <Settings2 size={14} className="text-olympus-gold" />
              <span className="text-[12px] font-semibold tracking-[0.08em]">{t('m.details', language)}</span>
              <button type="button" onClick={() => setDetailsOpen(false)} aria-label={t('m.close', language)} className="ml-auto flex h-9 w-9 items-center justify-center rounded-full border border-olympus-gold/15 text-olympus-text-dim"><X size={15} /></button>
            </div>
            {token && (
              <a
                href={`/?s=apollo&mobile=1#t=${encodeURIComponent(token)}`}
                className="mb-2 flex items-center gap-2 rounded-2xl border border-olympus-cyan/25 bg-olympus-cyan/5 px-3 py-2.5 text-[12px] text-olympus-cyan transition-colors hover:bg-olympus-cyan/10"
              >
                <MonitorUp size={14} />
                <span className="flex-1">
                  <span className="block">{t('m.identical', language)}</span>
                  <span className="block text-[9px] text-olympus-text-dim">{t('m.identicalHint', language)}</span>
                </span>
                <ExternalLink size={12} />
              </a>
            )}
            <div className="mb-2 rounded-2xl border border-olympus-gold/10 bg-olympus-card px-3 py-2 text-[9px] leading-relaxed text-olympus-text-dim" data-mobile-session-info>
              <span className="text-olympus-text">{sessionMeta ? (sessionMeta.expiresAt ? t('m.sessionExpires', language, { when: new Date(sessionMeta.expiresAt).toLocaleString() }) : t('m.sessionInfinite', language)) : t('m.sessionDesktopHint', language)}</span>
              <span className="block mt-0.5">{t('m.sessionReconnect', language)}</span>
            </div>
            <div className="mb-2"><SubscriptionLimits token={token} /></div>

            <div className="rounded-2xl border border-olympus-gold/10 bg-olympus-card p-3">
              <div className="flex items-center justify-between text-[9px] font-mono uppercase tracking-[0.16em] text-olympus-text-dim">
                <span>{t('m.campaign', language)}</span>
                <span>{campaignLabel}</span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed break-words">{run?.line || t('m.waitingWalker', language)}</p>
              {run?.hops?.campaignHealth?.line && (
                <p className="mt-1 text-[9px] font-mono text-olympus-text-dim break-words">{run.hops.campaignHealth.line}</p>
              )}
              <div className="mt-2 h-1 overflow-hidden rounded-full bg-olympus-bg">
                <div className="h-full rounded-full bg-olympus-gold" style={{ width: `${pct}%` }} />
              </div>
              {(run?.hops?.inFlightList?.length ?? 0) > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {run!.hops!.inFlightList!.map((h) => (
                    <button
                      key={h.hopId}
                      type="button"
                      onClick={() => setSheetHop(h.hopId)}
                      aria-label={`Open ${h.hopId}`}
                      data-tip="Open the hop task sheet"
                      className="cursor-pointer rounded-full border border-olympus-cyan/30 px-2 py-0.5 text-[10px] text-olympus-cyan"
                    >
                      {h.hopId}{h.god ? ` · ${h.god}` : ''}
                      {h.startedAt ? ` · ${Math.max(0, Math.round((Date.now() - new Date(h.startedAt).getTime()) / 1000))}s` : ''}
                      <span className="ml-1 opacity-60" data-tip="Output tok/s appears when the hop settles — no fake rate while running">· … tok/s</span>
                    </button>
                  ))}
                </div>
              )}
              {run?.hops?.parked?.hopId && (
                <button
                  type="button"
                  onClick={() => setSheetHop(run.hops!.parked!.hopId!)}
                  aria-label={`Open parked hop ${run.hops.parked.hopId}`}
                  className="mt-1 cursor-pointer text-[9px] font-mono text-olympus-gold underline decoration-dotted"
                >
                  {t('m.parkedAt', language)} {run.hops.parked.hopId}
                </button>
              )}
              {active && (
                <button
                  type="button"
                  onClick={() => { void askApollo(t('m.newTaskResume', language, { name: active })); setDetailsOpen(false); }}
                  disabled={busy}
                  className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-olympus-green/40 bg-olympus-green/10 py-2 text-[11px] text-olympus-green disabled:opacity-40"
                >
                  <Play size={12} /> {t('m.resume', language)}
                </button>
              )}
              {active && canResumeWalk && (
                <button
                  type="button"
                  onClick={() => void resumeWalk()}
                  className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-olympus-cyan/40 bg-olympus-cyan/10 py-2 text-[11px] text-olympus-cyan"
                  data-tip="Resume only while the lane is idle"
                >
                  <RefreshCw size={12} /> resume the campaign (detached)
                </button>
              )}
              {queueNote && <p className="mt-1 text-[9px] font-mono text-olympus-cyan">{queueNote}</p>}
              <div className="mt-2 flex items-center gap-1.5">
                <input
                  value={typeDraft}
                  onChange={(e) => setTypeDraft(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && typeDraft.trim()) { const q = typeDraft; setTypeDraft(''); setDetailsOpen(false); void askApollo(q); } }}
                  placeholder={t('m.typeRequest', language)}
                  aria-label={t('m.typeRequest', language)}
                  className="min-w-0 flex-1 rounded-xl border border-olympus-gold/20 bg-olympus-bg px-2.5 py-2 text-[12px] outline-none placeholder:text-olympus-text-dim"
                />
                <button
                  type="button"
                  onClick={() => { if (!typeDraft.trim()) return; const q = typeDraft; setTypeDraft(''); setDetailsOpen(false); void askApollo(q); }}
                  disabled={!typeDraft.trim() || busy}
                  aria-label={t('m.send', language)}
                  className="rounded-xl bg-olympus-gold/15 px-3 py-2 text-[10px] font-mono text-olympus-gold ring-1 ring-olympus-gold/30 disabled:opacity-40"
                >{t('m.send', language)}</button>
                <button
                  type="button"
                  onClick={() => { const q = typeDraft; setTypeDraft(''); void queuePrompt(q); }}
                  disabled={!typeDraft.trim()}
                  aria-label="Queue for the terminal"
                  data-tip="Queue this prompt for the terminal (the walk keeps running)"
                  className="rounded-xl bg-olympus-cyan/10 px-2.5 py-2 text-[10px] font-mono text-olympus-cyan ring-1 ring-olympus-cyan/30 disabled:opacity-40"
                >queue</button>
              </div>
            </div>

            {projects.length > 1 && (
              <div className="mt-2 flex gap-1 overflow-x-auto custom-scroll" role="tablist" aria-label={t('tabs.open', language)}>
                {projects.map((p) => {
                  const selected = p.slug === active;
                  const running = p.brief?.status === 'running' || (selected && campaign === 'running');
                  return (
                    <button
                      key={p.slug}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => void switchProject(p.slug)}
                      className={`flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[10px] font-mono ${selected ? 'border-olympus-gold/50 bg-olympus-gold/10 text-olympus-gold' : 'border-olympus-gold/15 text-olympus-text-dim'}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${running ? 'bg-olympus-green animate-pulse' : 'bg-olympus-text-dim/40'}`} />
                      <span className="max-w-[110px] truncate">{p.slug}</span>
                      {typeof p.brief?.total === 'number' && p.brief.total > 0 && (
                        <span className="tabular-nums opacity-70">{p.brief.completed ?? 0}/{p.brief.total}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="mt-2 flex items-center gap-2">
              <select value={active} onChange={(e) => void switchProject(e.target.value)} aria-label={t('m.activeProject', language)} className="min-w-0 flex-1 rounded-2xl border border-olympus-gold/15 bg-olympus-bg px-3 py-2.5 text-sm outline-none">
                {projects.length === 0 && <option value="">{t('m.noProjects', language)}</option>}
                {projects.map((p) => <option key={p.slug} value={p.slug}>{p.name || p.slug}</option>)}
              </select>
            </div>

            {active && (
              <div className="mt-2 rounded-2xl border border-olympus-gold/10 bg-olympus-card p-3">
                <div className="flex items-center gap-2 text-[9px] font-mono uppercase tracking-[0.16em] text-olympus-text-dim">
                  <span className={`h-2 w-2 rounded-full ${preview?.running ? 'bg-olympus-green' : 'bg-olympus-text-dim/40'}`} />
                  <span>{t('m.preview', language)}</span>
                  {preview?.port && <span className="ml-auto font-mono">:{preview.port}</span>}
                  {previewBusy && <Loader2 size={11} className="animate-spin text-olympus-gold" />}
                </div>
                <p className="mt-1 text-[10px] leading-relaxed text-olympus-text-dim break-words">{preview?.note || '—'}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {preview?.running && preview.recommendedUrl && (
                    <>
                      <button type="button" onClick={() => { setPreviewOpen(true); setMarkMode(false); setMarkNote(''); setPreviewLoaded(false); setPreviewKey((k) => k + 1); }} className="flex items-center gap-1 rounded-xl bg-olympus-gold px-3 py-2 text-[11px] font-semibold text-olympus-bg"><Eye size={12} /> {t('m.preview', language)}</button>
                      <a href={preview.recommendedUrl} target="_blank" rel="noreferrer" aria-label="Open preview externally" className="rounded-xl border border-olympus-gold/20 px-2 py-2 text-[10px] text-olympus-text-dim"><ExternalLink size={11} /></a>
                    </>
                  )}
                  {!preview?.running && (
                    <button type="button" onClick={() => void previewAction('start')} disabled={previewBusy} className="flex items-center gap-1 rounded-xl bg-olympus-gold px-3 py-2 text-[11px] font-semibold text-olympus-bg disabled:opacity-40"><Play size={12} /> {t('m.startPreview', language)}</button>
                  )}
                  {preview?.running && preview.remote && !preview.tunnelUrl && (
                    <button type="button" onClick={() => void previewAction('start-tunnel')} disabled={previewBusy || !preview.tunnelAvailable} className="rounded-xl border border-olympus-gold/30 px-3 py-2 text-[11px] text-olympus-gold disabled:opacity-40">{t('m.openTunnel', language)}</button>
                  )}
                  {preview?.tunnelUrl && (
                    <button type="button" onClick={() => void previewAction('stop-tunnel')} disabled={previewBusy} className="rounded-xl border border-olympus-gold/20 px-3 py-2 text-[10px] text-olympus-text-dim">{t('m.closeTunnel', language)}</button>
                  )}
                  {preview?.running && (
                    <button type="button" onClick={() => void previewAction('stop')} disabled={previewBusy} className="flex items-center gap-1 rounded-xl border border-olympus-red/30 px-3 py-2 text-[10px] text-olympus-red disabled:opacity-40"><Square size={11} /> {t('m.stopPreview', language)}</button>
                  )}
                </div>
              </div>
            )}

            {git && (
              <div className="mt-2 rounded-2xl border border-olympus-gold/10 bg-olympus-card p-3">
                <div className="flex items-center justify-between text-[9px] font-mono uppercase tracking-[0.16em] text-olympus-text-dim"><span>{t('m.git', language)}</span><span>{git.branch || '—'}</span></div>
                {git.remote ? (
                  <a href={git.remote.replace(/\.git$/, '')} target="_blank" rel="noreferrer" className="mt-1 block truncate text-[10px] text-olympus-gold">{git.remote}</a>
                ) : (
                  <p className="mt-1 text-[10px] text-olympus-text-dim">{t('m.noRemote', language)}</p>
                )}
                {(git.commits || []).slice(0, 3).map((c) => (
                  <div key={c.hash} className="mt-1 flex items-start gap-2 text-[10px]">
                    <span className="shrink-0 font-mono text-olympus-text-dim">{String(c.hash).slice(0, 7)}</span>
                    <span className="min-w-0 flex-1 truncate">{c.subject}</span>
                    <span className="shrink-0 text-olympus-text-dim">{c.relative}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-3 flex items-center gap-2">
              <span className="text-[9px] font-mono uppercase tracking-[0.16em] text-olympus-text-dim">{t('settings.language', language)}</span>
              <select value={language} onChange={(e) => setLanguage(e.target.value as Language)} aria-label={t('settings.language', language)} className="ml-auto rounded-full border border-olympus-gold/20 bg-olympus-bg px-2.5 py-1.5 text-[11px] outline-none">
                {LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.native}</option>)}
              </select>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <span className="text-[9px] font-mono uppercase tracking-[0.16em] text-olympus-text-dim">{t('m.themeTitle', language)}</span>
              <button type="button" onClick={() => void pullTheme()} className="ml-auto flex items-center gap-1 rounded-full border border-olympus-gold/15 px-2.5 py-1.5 text-[10px] text-olympus-text-dim"><RefreshCw size={10} /> {t('m.reloadTheme', language)}</button>
              <button type="button" onClick={() => setDetailsOpen(false)} className="flex items-center gap-1 rounded-full border border-olympus-gold/15 px-2.5 py-1.5 text-[10px] text-olympus-gold"><Palette size={10} /> {t('m.theme', language)}</button>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {THEME_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={async () => {
                    const next = normalizeThemeState({ ...(theme ?? {}), presetId: preset.id, accent: null, custom: undefined });
                    applyTheme(next, document.documentElement);
                    setTheme(next);
                    try { localStorage.setItem(THEME_KEY, JSON.stringify(next)); } catch { /* private */ }
                    try {
                      const r = await fetch('/api/olympus/theme', { method: 'POST', headers, body: JSON.stringify(next) });
                      const d = await r.json().catch(() => null);
                      if (d?.updatedAt) themeStampRef.current = String(d.updatedAt);
                    } catch { /* the local theme stands */ }
                  }}
                  className="flex items-center gap-1.5 rounded-xl border border-olympus-gold/10 bg-olympus-bg/40 p-2 text-left"
                >
                  <span className="h-3 w-3 rounded-full border border-black/20" style={{ background: preset.colors.bg }} />
                  <span className="h-3 w-3 rounded-full border border-black/20" style={{ background: preset.colors.gold }} />
                  <span className="truncate text-[9px]">{preset.name}</span>
                  {theme?.presetId === preset.id && <Check size={10} className="ml-auto text-olympus-green" />}
                </button>
              ))}
            </div>
            <div className="mt-2 flex items-center gap-2 rounded-xl border border-olympus-gold/15 bg-olympus-bg/40 px-2.5 py-2">
              <span className="flex-1 text-[9px] font-mono uppercase tracking-[0.14em] text-olympus-text-dim" data-tip="Low-end phone: fewer particles, stable motion; keeps spinners/status">performance mode</span>
              <button
                type="button"
                onClick={() => { const next = !perfMode; setPerfMode(next); setPerformanceMode(next); }}
                aria-pressed={perfMode}
                className={`rounded-full px-2.5 py-1 text-[9px] font-mono ring-1 ${perfMode ? 'bg-olympus-green/15 text-olympus-green ring-olympus-green/30' : 'bg-olympus-gold/10 text-olympus-gold ring-olympus-gold/25'}`}
              >
                {perfMode ? 'on' : 'off'}
              </button>
            </div>
            <Link href="/m/widget" onClick={() => setDetailsOpen(false)} className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-olympus-cyan/30 bg-olympus-cyan/5 py-2 text-[10px] text-olympus-cyan">
              <Smartphone size={11} /> {t('m.openWidget', language)}
            </Link>
            <Link href="/m/studio" onClick={() => setDetailsOpen(false)} className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-olympus-gold/20 py-2 text-[10px] text-olympus-gold">
              <Radio size={11} /> {t('m.studio', language)}
            </Link>
            {pwa.installEvent && (
              <button type="button" onClick={() => void pwa.install()} className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-olympus-gold/30 bg-olympus-gold/10 py-2 text-[10px] text-olympus-gold">
                <Download size={11} /> {t('m.installApp', language)}
              </button>
            )}
            {pwa.installed && <p className="mt-2 text-center text-[9px] font-mono text-olympus-green">{t('m.installed', language)}</p>}
            <button
              type="button"
              onClick={() => { try { localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ } setToken(null); }}
              className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-olympus-red/25 py-2 text-[10px] text-olympus-red"
            >
              <Lock size={11} /> {t('m.lock', language)}
            </button>
          </div>
        </div>
      )}

      {briefingOpen && (
        <div className="fixed inset-0 z-[340] flex items-end bg-black/60" onClick={() => setBriefingOpen(false)} role="dialog" aria-modal="true" aria-label={t('w.briefing', language)}>
          <div
            className="olympus-rise max-h-[88dvh] w-full overflow-y-auto rounded-t-3xl border-t border-olympus-gold/20 bg-olympus-panel p-3 pb-[calc(env(safe-area-inset-bottom)+16px)]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-olympus-gold/25" />
            <div className="mb-2 flex items-center gap-2 px-1">
              <Sparkles size={13} className="text-olympus-gold" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-olympus-gold">{t('w.briefing', language)}</span>
              <button type="button" onClick={() => setBriefingOpen(false)} aria-label={t('m.close', language)} className="ml-auto flex h-9 w-9 items-center justify-center rounded-full border border-olympus-gold/15 text-olympus-text-dim"><X size={15} /></button>
            </div>
            <CompanionBriefing
              briefing={briefing}
              language={language}
              palette={palette}
              busy={briefingBusy}
              onSpeak={(text) => void speakAs(text, 'apollo', language, setSpeaking, onLevel)}
              onInvestigate={(text) => { setBriefingOpen(false); void askApollo(text); }}
              onRefresh={() => void loadBriefing()}
            />
          </div>
        </div>
      )}

      <CompanionNotificationsSheet
        open={notifyOpen}
        onClose={() => setNotifyOpen(false)}
        state={notifications}
        language={language}
        palette={palette}
      />
      <CompanionToast state={notifications} language={language} palette={palette} onOpen={() => { setNotifyOpen(true); notifications.markRead(); }} />

      {sheetHop && <TaskSheetModal hopId={sheetHop} onClose={() => setSheetHop(null)} />}
      <MobileTerminalSheet
        open={terminalOpen}
        onClose={() => setTerminalOpen(false)}
        projects={allProjects as Project[]}
        active={active}
        onSwitch={(slug) => { void switchProject(slug); }}
        log={log}
        streamText={streamText}
        busy={busy}
        report={run?.line || (run?.hops ? `${run.hops.completed ?? 0}/${run.hops.total ?? 0} hops` : null)}
        onSend={(text) => { void askApollo(text); }}
        onStop={stopAsk}
      />

      {previewOpen && preview?.recommendedUrl && (
        <div className="olympus-preview-in fixed inset-0 z-[320] flex flex-col bg-olympus-bg text-olympus-text">
          <header className="flex items-center gap-2 border-b border-olympus-gold/15 px-3 pt-[calc(env(safe-area-inset-top)+8px)] pb-2">
            <button type="button" onClick={() => { setPreviewOpen(false); setMarkMode(false); setPreviewLoaded(false); }} aria-label="Close preview" className="flex h-10 w-10 items-center justify-center rounded-full border border-olympus-gold/20 text-olympus-text-dim"><X size={16} /></button>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-olympus-gold">preview</div>
              <div className="truncate text-[9px] font-mono text-olympus-text-dim">{active || 'project'} · :{preview.port || '—'} · live app</div>
            </div>
            <button type="button" onClick={() => setMarkMode((v) => !v)} aria-pressed={markMode} className={`flex h-10 items-center gap-1 rounded-full border px-3 text-[10px] font-mono ${markMode ? 'border-olympus-red/50 text-olympus-red' : 'border-olympus-gold/20 text-olympus-text-dim'}`}>
              <MousePointerClick size={12} /> mark
            </button>
            <button type="button" onClick={() => { setPreviewLoaded(false); setPreviewKey((k) => k + 1); setMarkPoint(null); setMarkNote(''); }} aria-label={t('m.reload', language)} className="flex h-10 w-10 items-center justify-center rounded-full border border-olympus-gold/20 text-olympus-text-dim"><RefreshCw size={14} /></button>
            <a href={preview.recommendedUrl} target="_blank" rel="noreferrer" aria-label="Open externally" className="flex h-10 w-10 items-center justify-center rounded-full border border-olympus-gold/20 text-olympus-gold"><ExternalLink size={14} /></a>
          </header>
          <div className="relative min-h-0 flex-1 bg-black">
            <PreviewSurface
              src={preview.recommendedUrl}
              frameTitle={`${active || 'project'} preview`}
              reloadKey={previewKey}
              onLoad={() => setPreviewLoaded(true)}
            />
            {!previewLoaded && (
              <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-black/70">
                <Loader2 size={26} className="animate-spin text-olympus-gold" />
              </div>
            )}
            {markMode && (
              <button
                type="button"
                aria-label="Place a mark on the preview"
                className="absolute inset-0 cursor-crosshair bg-olympus-red/5"
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  setMarkPoint({ x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height });
                }}
              />
            )}
            {markPoint && (
              <span className="olympus-mark-in pointer-events-none absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-olympus-red bg-olympus-red/20" style={{ left: markPoint.x, top: markPoint.y }} />
            )}
          </div>
          <div className="border-t border-olympus-gold/15 bg-olympus-panel px-3 pb-[calc(env(safe-area-inset-bottom)+10px)] pt-2">
            <div className="flex items-center gap-1.5">
              <input
                value={markInstruction}
                onChange={(e) => setMarkInstruction(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && markPoint && markInstruction.trim() && !markBusy) void sendMark(); }}
                enterKeyHint="send"
                placeholder={markMode ? t('m.markHint', language) : t('m.markTap', language)}
                aria-label={t('m.markHint', language)}
                className="min-w-0 flex-1 rounded-xl border border-olympus-gold/20 bg-olympus-bg px-2.5 py-2.5 text-[13px] outline-none placeholder:text-olympus-text-dim"
              />
              <button type="button" onClick={() => void sendMark()} disabled={!markPoint || !markInstruction.trim() || markBusy} className="rounded-xl bg-olympus-gold/15 px-3 py-2.5 text-[10px] font-mono text-olympus-gold ring-1 ring-olympus-gold/30 disabled:opacity-40">
                {markBusy ? <Loader2 size={12} className="animate-spin" /> : t('m.send', language)}
              </button>
            </div>
            <div className="mt-1 flex items-center gap-2 text-[8px] font-mono text-olympus-text-dim">
              <span>{markMode ? (markPoint ? `mark em ${Math.round(markPoint.x)},${Math.round(markPoint.y)}` : t('m.markTap', language)) : t('m.previewInteractive', language)}</span>
              {markNote && <span className="ml-auto text-olympus-cyan">{markNote}</span>}
            </div>
          </div>
        </div>
      )}

      <MobileParthenon
        open={parthenonOpen}
        health={run?.hops?.campaignHealth}
        active={active || null}
        headers={headers}
        onClose={() => setParthenonOpen(false)}
        onAsk={(text) => { setParthenonOpen(false); void askApollo(text); }}
        onNewProject={() => { router.push('/?newProject=1'); }}
        onChanged={() => { void load(); }}
      />
    </main>
  );
}
