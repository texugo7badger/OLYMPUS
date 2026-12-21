/**
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 *
 * ShellDock — v0.1.45 Shell 2.0.
 *
 * The old rail exposed four primary icons plus Gods/More flyouts, and the
 * Parthenon/filters/metric wall competed with the work. The dock is now the
 * quietest possible navigation: six fullscreen surfaces (terminal, brain,
 * preview, gods, cost, more) and Settings. On a phone it becomes a bottom
 * bar with the same items; the stage above it is identical.
 */

'use client';

import { useEffect, useRef, useState } from 'react';
import { useOlympus, type SurfaceId, type CustomScreenKind } from '@/lib/olympus-store';
import { useLanguage, t } from '@/lib/i18n';
import {
  BarChart3, Brain, DollarSign, Eye, History, ScrollText, Boxes,
  Lightbulb, Plug, Settings, Users, LayoutGrid, Terminal, MessageSquare,
  Plus, Columns2, LayoutDashboard, X, Globe2, Compass, Pin, Library, BookOpen,
} from 'lucide-react';
import { cn } from '@/lib/utils';

/** The secondary panes live in the More screen, never in the dock. */
export const SECONDARY = [
  { id: 'strategy', icon: Compass, key: 'nav.strategy' },
  { id: 'skills', icon: BookOpen, key: 'market.skills' },
  { id: 'benchmarks', icon: BarChart3, key: 'nav.benchmarks' },
  { id: 'vault', icon: Library, key: 'terminal.tab.vault' },
  { id: 'timeline', icon: History, key: 'nav.activity' },
  { id: 'logs', icon: ScrollText, key: 'nav.logs' },
  { id: 'craft-apps', icon: Boxes, key: 'nav.craft' },
  { id: 'references', icon: Lightbulb, key: 'nav.references' },
  { id: 'mcp-config', icon: Plug, key: 'nav.mcp' },
] as const;

const PRIMARY: Array<{ surface: SurfaceId; icon: any; key: string; pane?: string }> = [
  { surface: 'apollo', icon: MessageSquare, key: 'nav.apollo' },
  { surface: 'terminal', icon: Terminal, key: 'nav.terminal' },
  { surface: 'brain', icon: Brain, key: 'nav.brain', pane: 'brain' },
  { surface: 'preview', icon: Eye, key: 'nav.preview', pane: 'live-preview' },
  { surface: 'gods', icon: Users, key: 'nav.gods', pane: 'god-detail' },
  { surface: 'cost', icon: DollarSign, key: 'nav.cost', pane: 'cost' },
  { surface: 'more', icon: LayoutGrid, key: 'nav.more' },
];

const SCREEN_ICONS: Record<CustomScreenKind, any> = {
  terminal: Terminal, preview: Eye, dashboard: LayoutDashboard, browser: Globe2,
  'split-terminal-preview': Columns2, 'split-terminal-dashboard': Columns2,
};
const SCREEN_CREATE: Array<{ kind: CustomScreenKind; key: string }> = [
  { kind: 'terminal', key: 'ab.terminal' },
  { kind: 'preview', key: 'ab.preview' },
  { kind: 'dashboard', key: 'ab.dashboard' },
  { kind: 'browser', key: 'ab.browser' },
  { kind: 'split-terminal-preview', key: 'ab.splitTP' },
  { kind: 'split-terminal-dashboard', key: 'ab.splitTD' },
];

export default function ActivityBar() {
  const language = useLanguage();
  const surface = useOlympus(s => s.surface);
  const setSurface = useOlympus(s => s.setSurface);
  const setSettingsOpen = useOlympus(s => s.setSettingsOpen);
  const customScreens = useOlympus(s => s.customScreens);
  const activeScreenId = useOlympus(s => s.activeScreenId);
  const addCustomScreen = useOlympus(s => s.addCustomScreen);
  const removeCustomScreen = useOlympus(s => s.removeCustomScreen);
  const setActiveScreen = useOlympus(s => s.setActiveScreen);
  const setLeftPane = useOlympus(s => s.setLeftPane);
  const pinnedPanes = useOlympus(s => s.pinnedPanes || []);
  const [createOpen, setCreateOpen] = useState(false);
  const createRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!createOpen) return;
    const onDown = (e: MouseEvent) => { if (createRef.current && !createRef.current.contains(e.target as Node)) setCreateOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setCreateOpen(false); };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey); };
  }, [createOpen]);

  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem('olympus-custom-screens-v1') || '[]');
      if (Array.isArray(raw) && useOlympus.getState().customScreens.length === 0) {
        const valid = new Set(SCREEN_CREATE.map((x) => x.kind));
        const stored = raw.filter((s: any) => s && typeof s.id === 'string' && typeof s.title === 'string' && valid.has(s.kind)).slice(-20);
        if (stored.length) useOlympus.setState({ customScreens: stored });
      }
    } catch { /* private mode */ }
  }, []);

  return (
    <nav
      data-dock
      aria-label={t('nav.more', language)}
      className={cn(
        'z-30 flex shrink-0 items-center gap-1 border-olympus-gold/10 bg-olympus-panel',
        'order-2 md:order-none',
        // Phone: one bottom bar, safe-area aware. Desktop: a 56px rail.
        'relative w-full min-h-14 flex-row justify-around border-t px-1 pb-[env(safe-area-inset-bottom)]',
        'md:relative md:h-full md:min-h-0 md:w-14 md:flex-col md:justify-start md:border-r md:border-t-0 md:px-0 md:py-2 md:pb-2',
      )}
    >
      {PRIMARY.map(item => {
        const Icon = item.icon;
        const active = surface === item.surface;
        return (
          <button
            key={item.surface}
            type="button"
            aria-label={t(item.key, language)}
            data-tip={t(item.key, language)}
            aria-current={active ? 'page' : undefined}
            data-surface={item.surface}
            data-pane={item.pane}
            onClick={() => setSurface(item.surface)}
            className={cn(
              'flex h-10 w-10 items-center justify-center rounded-lg transition-colors md:w-11',
              active
                ? 'bg-olympus-gold/10 text-olympus-gold ring-1 ring-olympus-gold/40'
                : 'text-olympus-text-dim hover:bg-olympus-gold/5 hover:text-olympus-gold',
            )}
          >
            <Icon size={19} strokeWidth={1.75} />
          </button>
        );
      })}

      {pinnedPanes.length > 0 && (
        <>
          <div className="hidden h-px w-6 bg-olympus-gold/15 md:my-1 md:block" />
          {pinnedPanes.map((id) => {
            const item = SECONDARY.find((x) => x.id === id);
            if (!item) return null;
            const Icon = item.icon;
            return (
              <button
                key={id}
                type="button"
                aria-label={t(item.key, language)}
                data-tip={t(item.key, language)}
                data-pinned-pane={id}
                onClick={() => setLeftPane(id as any)}
                className="relative flex h-9 w-9 items-center justify-center rounded-lg text-olympus-gold/80 transition-colors hover:bg-olympus-gold/5 hover:text-olympus-gold md:w-11"
              >
                <Icon size={17} strokeWidth={1.75} />
                <Pin size={7} className="absolute end-1 top-1 opacity-70" />
              </button>
            );
          })}
        </>
      )}

      <div className="hidden h-px w-6 bg-olympus-gold/15 md:my-1 md:block" />

      <div className="flex flex-row items-center gap-1 md:mt-auto md:flex-col">
        {customScreens.map((screen) => {
          const Icon = SCREEN_ICONS[screen.kind] || LayoutGrid;
          const active = surface === 'screen' && activeScreenId === screen.id;
          return (
            <button
              key={screen.id}
              type="button"
              aria-label={screen.title}
              data-tip={screen.title}
              aria-current={active ? 'page' : undefined}
              data-custom-screen={screen.id}
              onClick={() => setActiveScreen(screen.id)}
              className={cn(
                'flex h-9 w-9 items-center justify-center rounded-lg transition-colors md:w-11',
                active ? 'bg-olympus-gold/10 text-olympus-gold ring-1 ring-olympus-gold/40' : 'text-olympus-text-dim hover:bg-olympus-gold/5 hover:text-olympus-gold',
              )}
            >
              <Icon size={17} strokeWidth={1.75} />
            </button>
          );
        })}

        <div className="relative" ref={createRef}>
          <button
            type="button"
            aria-label={t('ab.createScreen', language)}
            data-tip={t('ab.createScreen', language)}
            aria-expanded={createOpen}
            data-action="create-screen"
            onClick={() => setCreateOpen((o) => !o)}
            className={cn(
              'flex h-9 w-9 items-center justify-center rounded-lg transition-colors md:w-11',
              createOpen ? 'bg-olympus-gold/15 text-olympus-gold' : 'text-olympus-text-dim hover:bg-olympus-gold/5 hover:text-olympus-gold',
            )}
          >
            <Plus size={18} strokeWidth={1.77} />
          </button>
          {createOpen && (
            <div className="absolute bottom-12 left-0 z-50 w-64 rounded-xl border border-olympus-gold/20 bg-olympus-panel p-2 shadow-xl md:bottom-2 md:left-14">
              <div className="mb-1 flex items-center justify-between px-1 text-[9px] font-mono uppercase tracking-wide text-olympus-text-dim">
                <span>{t('ab.createScreen', language)}</span>
                <button type="button" aria-label={t('ab.close', language)} onClick={() => setCreateOpen(false)} className="hover:text-olympus-gold"><X size={11} /></button>
              </div>
              {SCREEN_CREATE.map((item) => {
                const Icon = SCREEN_ICONS[item.kind];
                return (
                  <button
                    key={item.kind}
                    type="button"
                    onClick={() => { addCustomScreen(item.kind); setCreateOpen(false); }}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[10px] font-mono text-olympus-text transition-colors hover:bg-olympus-gold/10 hover:text-olympus-gold"
                  >
                    <Icon size={12} className="shrink-0 text-olympus-gold" /> {t(item.key, language)}
                  </button>
                );
              })}
              {customScreens.length > 0 && (
                <div className="mt-2 border-t border-olympus-gold/10 pt-1.5">
                  <div className="px-1 pb-1 text-[8.5px] font-mono uppercase text-olympus-text-dim">{t('ab.openScreens', language)}</div>
                  {customScreens.map((screen) => (
                    <div key={screen.id} className="group flex items-center gap-1 rounded hover:bg-olympus-gold/5">
                      <button
                        type="button"
                        onClick={() => { setActiveScreen(screen.id); setCreateOpen(false); }}
                        onKeyDown={(e) => { if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeCustomScreen(screen.id); } }}
                        className="min-w-0 flex-1 truncate rounded px-2 py-1 text-left text-[10px] font-mono text-olympus-text hover:bg-olympus-gold/10 focus:outline-none focus-visible:ring-1 focus-visible:ring-olympus-gold/50"
                      >{screen.title}</button>
                      <button
                        type="button"
                        aria-label={t('ab.closeScreen', language, { title: screen.title })}
                        onClick={() => removeCustomScreen(screen.id)}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); removeCustomScreen(screen.id); } }}
                        className="rounded p-1 text-olympus-text-dim opacity-0 transition-opacity hover:text-olympus-red focus:opacity-100 focus-visible:ring-1 focus-visible:ring-olympus-red/50 group-hover:opacity-100"
                      ><X size={10} /></button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          aria-label={t('nav.settings', language)}
          data-tip={t('nav.settings', language)}
          data-pane="settings"
          onClick={() => setSettingsOpen(true)}
          className="hidden h-10 w-10 items-center justify-center rounded-lg text-olympus-text-dim transition-colors hover:bg-olympus-gold/5 hover:text-olympus-gold md:flex md:w-11"
        >
          <Settings size={18} strokeWidth={1.75} />
        </button>
      </div>
    </nav>
  );
}
