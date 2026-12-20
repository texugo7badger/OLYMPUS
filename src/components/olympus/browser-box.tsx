/**
 * BrowserBox — v0.1.59: minimal embedded OLYMPUS browser with tabs.
 * Electron renders a sandboxed <webview> through the main process (external
 * sites allowed) with AdBlock/tracker blocking; browser/dev falls back to a
 * sandboxed iframe. Pinned sites default to Mission, OpenCode, GitHub and
 * DuckDuckGo AI — the user can unpin them or pin the current site.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { createElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ExternalLink, Globe2, Lock, Pin, PinOff, Plus, RefreshCw, Search, ShieldCheck, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { t, useLanguage } from '@/lib/i18n';

export const BROWSER_BOOKMARK_DEFAULTS: Array<{ id: string; url: string }> = [
  { id: 'mission', url: 'https://olympus.7badger.com/mission/' },
  { id: 'opencode', url: 'https://opencode.ai/' },
  { id: 'github', url: 'https://github.com/' },
  { id: 'duck-ai', url: 'https://duck.ai/' },
];

export const TRACKER_POLICY = [
  'doubleclick.net', 'googletagmanager.com', 'google-analytics.com', 'googlesyndication.com',
  'connect.facebook.net', 'facebook.net/*/fbevents', 'hotjar.com', 'segment.io', 'mixpanel.com',
  'amplitude.com', 'scorecardresearch.com', 'taboola.com', 'outbrain.com', 'criteo.com',
  'adsystem.com', 'fingerprintjs',
];

const BOOKMARKS_KEY = 'olympus:browser-bookmarks-v1';
const BLANK = 'about:blank';

type BrowserTab = { id: string; url: string; input: string; history: string[]; index: number; reloadKey: number };

let tabSeq = 0;
function makeTab(url = BLANK): BrowserTab {
  tabSeq += 1;
  return { id: `tab-${Date.now().toString(36)}-${tabSeq}`, url, input: url === BLANK ? '' : url, history: url === BLANK ? [] : [url], index: url === BLANK ? -1 : 0, reloadKey: 0 };
}

function normalizeUrl(raw: string): string {
  const value = raw.trim();
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) {
    try { return new URL(value).toString(); } catch { return ''; }
  }
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(value)) return `https://${value}`;
  return `https://duckduckgo.com/?q=${encodeURIComponent(value)}`;
}
function hostOf(url: string): string {
  if (!url || url === BLANK) return '';
  try { return new URL(url).host.replace(/^www\./, ''); } catch { return url; }
}
function readBookmarks(): Array<{ id: string; url: string }> {
  try {
    const raw = localStorage.getItem(BOOKMARKS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .filter((b) => b && typeof b.url === 'string' && /^https?:\/\//.test(b.url))
          .slice(0, 24)
          .map((b, i) => ({ id: typeof b.id === 'string' ? b.id : `pin-${i}`, url: b.url }));
      }
    }
  } catch { /* private mode */ }
  return [...BROWSER_BOOKMARK_DEFAULTS];
}

export default function BrowserBox({ compact = false, initialUrl = 'https://duck.ai/' }: { compact?: boolean; initialUrl?: string }) {
  const language = useLanguage();
  const [tabs, setTabs] = useState<BrowserTab[]>(() => [makeTab(initialUrl)]);
  const [activeId, setActiveId] = useState<string>(() => tabs[0]?.id ?? '');
  const [electron, setElectron] = useState(false);
  const [showPolicy, setShowPolicy] = useState(false);
  const [bookmarks, setBookmarks] = useState<Array<{ id: string; url: string }>>(() => (typeof window === 'undefined' ? [...BROWSER_BOOKMARK_DEFAULTS] : readBookmarks()));
  const savedBookmarks = useRef(false);

  useEffect(() => {
    setElectron(Boolean((window as any).olympus?.isElectron?.()));
  }, []);

  useEffect(() => {
    if (!savedBookmarks.current) { savedBookmarks.current = true; return; }
    try { localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(bookmarks)); } catch { /* private mode */ }
  }, [bookmarks]);

  const active = useMemo(() => tabs.find((tab) => tab.id === activeId) ?? tabs[0], [tabs, activeId]);
  const url = active?.url ?? BLANK;
  const input = active?.input ?? '';
  const host = hostOf(url);
  const isHttps = url.startsWith('https://');
  const blockedHint = host ? TRACKER_POLICY.some((p) => host.includes(p.replace('/*/fbevents', ''))) : false;
  const isPinned = bookmarks.some((b) => b.url === url);

  const patchTab = useCallback((id: string, patch: (tab: BrowserTab) => BrowserTab) => {
    setTabs((list) => list.map((tab) => (tab.id === id ? patch(tab) : tab)));
  }, []);

  const navigate = useCallback((raw: string, push = true) => {
    const next = normalizeUrl(raw);
    if (!next || !active) return;
    patchTab(active.id, (tab) => {
      if (!push) return { ...tab, url: next, input: next };
      const history = tab.history.slice(0, tab.index + 1);
      history.push(next);
      const trimmed = history.slice(-80);
      return { ...tab, url: next, input: next, history: trimmed, index: trimmed.length - 1 };
    });
  }, [active, patchTab]);

  const back = useCallback(() => {
    if (!active || active.index <= 0) return;
    patchTab(active.id, (tab) => {
      const index = tab.index - 1;
      return { ...tab, index, url: tab.history[index], input: tab.history[index] };
    });
  }, [active, patchTab]);

  const forward = useCallback(() => {
    if (!active || active.index >= active.history.length - 1) return;
    patchTab(active.id, (tab) => {
      const index = tab.index + 1;
      return { ...tab, index, url: tab.history[index], input: tab.history[index] };
    });
  }, [active, patchTab]);

  const refresh = useCallback(() => {
    if (!active) return;
    if (electron) {
      try {
        const view = document.getElementById('olympus-browser-webview') as any;
        if (typeof view?.reload === 'function') { view.reload(); return; }
      } catch { /* remount fallback */ }
    }
    patchTab(active.id, (tab) => ({ ...tab, reloadKey: tab.reloadKey + 1 }));
  }, [active, electron, patchTab]);

  const addTab = useCallback(() => {
    const tab = makeTab(BLANK);
    setTabs((list) => [...list.slice(-11), tab]);
    setActiveId(tab.id);
  }, []);

  const closeTab = useCallback((id: string) => {
    setTabs((list) => {
      const index = list.findIndex((tab) => tab.id === id);
      const next = list.filter((tab) => tab.id !== id);
      if (!next.length) {
        const fresh = makeTab(BLANK);
        setActiveId(fresh.id);
        return [fresh];
      }
      if (id === activeId) setActiveId(next[Math.max(0, Math.min(index, next.length - 1))].id);
      return next;
    });
  }, [activeId]);

  const togglePin = useCallback(() => {
    if (!url || url === BLANK) return;
    setBookmarks((list) => {
      if (list.some((b) => b.url === url)) return list.filter((b) => b.url !== url);
      if (list.length >= 24) return list;
      return [...list, { id: `pin-${host || 'site'}`, url }];
    });
  }, [host, url]);

  return (
    <div className={cn('flex min-h-0 w-full flex-col overflow-hidden rounded-xl border border-olympus-gold/15 bg-olympus-panel/40', compact ? 'h-[420px]' : 'h-full')} data-browser-box>
      {/* Tabs */}
      <div role="tablist" aria-label={t('browser.tabsLabel', language)} className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-olympus-gold/10 bg-olympus-bg/60 px-1.5 py-1">
        {tabs.map((tab) => {
          const label = hostOf(tab.url) || t('browser.untitled', language);
          const on = tab.id === active?.id;
          return (
            <div key={tab.id} className={cn('flex max-w-[180px] shrink-0 items-center rounded-md border text-[8.5px] font-mono', on ? 'border-olympus-gold/35 bg-olympus-panel text-olympus-gold' : 'border-transparent text-olympus-text-dim hover:bg-olympus-gold/5')}>
              <button type="button" role="tab" aria-selected={on} title={tab.url === BLANK ? t('browser.untitled', language) : tab.url} onClick={() => setActiveId(tab.id)} className="min-w-0 flex-1 truncate px-2 py-1 text-left">
                {label}
              </button>
              <button type="button" onClick={() => closeTab(tab.id)} aria-label={`${t('browser.closeTab', language)}: ${label}`} className="mr-0.5 rounded p-0.5 text-olympus-text-dim hover:bg-olympus-red/15 hover:text-olympus-red">
                <X size={9} />
              </button>
            </div>
          );
        })}
        <button type="button" onClick={addTab} aria-label={t('browser.newTab', language)} title={t('browser.newTab', language)} className="shrink-0 rounded p-1 text-olympus-text-dim hover:bg-olympus-gold/10 hover:text-olympus-gold">
          <Plus size={11} />
        </button>
      </div>

      {/* Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-olympus-gold/10 bg-olympus-panel px-2 py-1.5">
        <div className="flex items-center gap-0.5">
          <button type="button" onClick={back} disabled={!active || active.index <= 0} aria-label={t('browser.back', language)} className="rounded p-1 text-olympus-text-dim hover:bg-olympus-gold/10 hover:text-olympus-gold disabled:opacity-35"><ArrowLeft size={12} /></button>
          <button type="button" onClick={forward} disabled={!active || active.index >= active.history.length - 1} aria-label={t('browser.forward', language)} className="rounded p-1 text-olympus-text-dim hover:bg-olympus-gold/10 hover:text-olympus-gold disabled:opacity-35"><ArrowRight size={12} /></button>
          <button type="button" onClick={refresh} aria-label={t('browser.reload', language)} className="rounded p-1 text-olympus-text-dim hover:bg-olympus-gold/10 hover:text-olympus-gold"><RefreshCw size={12} /></button>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); navigate(input); }} className="flex min-w-[220px] flex-1 items-center gap-1.5 rounded-md border border-olympus-gold/20 bg-olympus-bg px-2 py-1">
          <Lock size={10} className={cn('shrink-0', isHttps ? 'text-olympus-green' : 'text-olympus-amber-soft')} aria-label={isHttps ? t('browser.httpsOn', language) : t('browser.httpsOff', language)} />
          <input
            value={input}
            onChange={(e) => active && patchTab(active.id, (tab) => ({ ...tab, input: e.target.value }))}
            aria-label={t('browser.addressLabel', language)}
            placeholder={t('browser.addressPlaceholder', language)}
            className="min-w-0 flex-1 bg-transparent text-[10px] font-mono text-olympus-text outline-none placeholder:text-olympus-text-dim"
            spellCheck={false}
          />
          <button type="submit" aria-label={t('browser.go', language)} className="rounded p-0.5 text-olympus-text-dim hover:text-olympus-gold"><Search size={11} /></button>
        </form>
        <button
          type="button"
          onClick={togglePin}
          disabled={!url || url === BLANK}
          aria-label={isPinned ? t('browser.unpin', language, { host: host || url }) : t('browser.pin', language)}
          title={isPinned ? t('browser.unpin', language, { host: host || url }) : t('browser.pin', language)}
          className={cn('rounded-md border p-1', isPinned ? 'border-olympus-gold/40 bg-olympus-gold/10 text-olympus-gold' : 'border-olympus-gold/15 text-olympus-text-dim hover:bg-olympus-gold/10 hover:text-olympus-gold', 'disabled:opacity-35')}
        >
          {isPinned ? <PinOff size={11} /> : <Pin size={11} />}
        </button>
        <button
          type="button"
          onClick={() => setShowPolicy((v) => !v)}
          className="flex items-center gap-1 rounded-md border border-olympus-green/25 bg-olympus-green/10 px-1.5 py-1 text-[8.5px] font-mono text-olympus-green hover:bg-olympus-green/20"
          title={electron ? t('browser.controlsBody', language, { count: TRACKER_POLICY.length }) : t('browser.embedBody', language)}
        >
          <ShieldCheck size={10} /> {electron ? t('browser.adblock', language) : t('browser.embed', language)}
        </button>
        <a href={url === BLANK ? 'about:blank' : url} target="_blank" rel="noopener noreferrer" className="rounded p-1 text-olympus-text-dim hover:text-olympus-gold" aria-label={t('browser.openExternal', language)} title={t('browser.openExternal', language)}>
          <ExternalLink size={11} />
        </a>
      </div>

      {/* Pinned sites */}
      <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-olympus-gold/10 px-2 py-1" aria-label={t('browser.pinnedLabel', language)}>
        {bookmarks.map((b) => {
          const bHost = hostOf(b.url);
          const on = url === b.url;
          return (
            <span key={`${b.id}:${b.url}`} className={cn('inline-flex items-center rounded font-mono text-[8.5px]', on ? 'bg-olympus-gold/15 text-olympus-gold' : 'text-olympus-text-dim hover:bg-olympus-gold/5')}>
              <button type="button" onClick={() => navigate(b.url)} title={b.url} className="max-w-[140px] truncate px-1.5 py-0.5">
                {bHost || b.url}
              </button>
              <button type="button" onClick={() => setBookmarks((list) => list.filter((x) => x.url !== b.url))} aria-label={t('browser.unpin', language, { host: bHost || b.url })} title={t('browser.unpin', language, { host: bHost || b.url })} className="mr-0.5 rounded p-0.5 text-olympus-text-dim hover:text-olympus-red">
                <X size={8} />
              </button>
            </span>
          );
        })}
        <span className="ml-auto flex items-center gap-1 text-[8px] font-mono text-olympus-text-dim">
          <Globe2 size={9} /> {host || t('browser.untitled', language)}
          {blockedHint && <span className="text-olympus-amber-soft">· {t('browser.sensitive', language)}</span>}
        </span>
      </div>

      {showPolicy && (
        <div className="shrink-0 border-b border-olympus-gold/10 bg-olympus-bg/60 px-2 py-1.5 text-[8px] font-mono leading-relaxed text-olympus-text-dim">
          {electron ? (
            <>
              <b className="text-olympus-green">{t('browser.controlsTitle', language)}</b> {t('browser.controlsBody', language, { count: TRACKER_POLICY.length })}<br />
              <b className="text-olympus-text">{t('browser.limitsTitle', language)}</b> {t('browser.limitsBody', language)}
            </>
          ) : (
            <>
              <b className="text-olympus-amber-soft">{t('browser.embedTitle', language)}</b> {t('browser.embedBody', language)}<br />
              <b className="text-olympus-text">{t('browser.privacyTitle', language)}</b> {t('browser.privacyBody', language)}
            </>
          )}
        </div>
      )}

      <div className="relative min-h-0 flex-1 bg-olympus-bg">
        {electron ? (
          createElement('webview', {
            id: 'olympus-browser-webview',
            key: `${active?.id ?? 'tab'}:${active?.reloadKey ?? 0}`,
            src: url,
            title: 'OLYMPUS browser',
            className: 'h-full w-full',
            style: { border: 'none' },
            partition: 'persist:olympus-browserbox-v1',
            webpreferences: 'contextIsolation=yes,sandbox=yes,nodeIntegration=no',
          })
        ) : (
          <iframe
            key={`${active?.id ?? 'tab'}:${url}:${active?.reloadKey ?? 0}`}
            src={url}
            title="OLYMPUS browser"
            className="h-full w-full border-0 bg-white"
            sandbox="allow-scripts allow-forms"
            referrerPolicy="no-referrer"
          />
        )}
      </div>
    </div>
  );
}
