/**
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 *
 * ShellDock — v0.1.45 Shell 2.0.
 *
 * The old rail exposed four primary icons plus Gods/More flyouts, and the
 * Parthenon/filters/metric wall competed with the work. The dock is now the
 * quietest possible navigation: fullscreen surfaces (terminal, global, brain,
 * preview, gods, cost, more) and Settings. On a phone it becomes a bottom bar
 * with the same items; the stage above it is identical.
 *
 * v0.2.4 — Create screens gives the user full freedom: combine 2–4 panes
 * (terminal, preview, dashboard, browser) side by side or stacked, name the
 * screen and save it as a reusable split preset.
 */

'use client';

import { useEffect, useRef, useState } from 'react';
import {
  useOlympus, type SurfaceId, type CustomScreenKind, type ScreenPaneKind, type ScreenLayout,
  SCREEN_PANE_KINDS,
} from '@/lib/olympus-store';
import { useLanguage, t } from '@/lib/i18n';
import {
  BarChart3, Brain, DollarSign, Eye, History, ScrollText, Boxes,
  Lightbulb, Plug, Settings, Users, LayoutGrid, Terminal, MessageSquare,
  Plus, Columns2, LayoutDashboard, X, Globe2, Compass, Pin, Library, BookOpen, Workflow,
  Check, Rows2,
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
  { surface: 'global', icon: Workflow, key: 'nav.global' },
  { surface: 'brain', icon: Brain, key: 'nav.brain', pane: 'brain' },
  { surface: 'preview', icon: Eye, key: 'nav.preview', pane: 'live-preview' },
  { surface: 'gods', icon: Users, key: 'nav.gods', pane: 'god-detail' },
  { surface: 'cost', icon: DollarSign, key: 'nav.cost', pane: 'cost' },
  { surface: 'more', icon: LayoutGrid, key: 'nav.more' },
];

const SCREEN_ICONS: Record<CustomScreenKind, any> = {
  terminal: Terminal, preview: Eye, dashboard: LayoutDashboard, browser: Globe2,
  'split-terminal-preview': Columns2, 'split-terminal-dashboard': Columns2, 'split-custom': Columns2,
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
  const screenPresets = useOlympus(s => s.screenPresets || []);
  const saveScreenPreset = useOlympus(s => s.saveScreenPreset);
  const removeScreenPreset = useOlympus(s => s.removeScreenPreset);
  const applyScreenPreset = useOlympus(s => s.applyScreenPreset);
  const setLeftPane = useOlympus(s => s.setLeftPane);
  const pinnedPanes = useOlympus(s => s.pinnedPanes || []);
  const [createOpen, setCreateOpen] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const [splitPanes, setSplitPanes] = useState<ScreenPaneKind[]>(['terminal', 'preview']);
  const [splitLayout, setSplitLayout] = useState<ScreenLayout>('row');
  const [splitName, setSplitName] = useState('');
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
        const valid = new Set<string>([...SCREEN_CREATE.map((x) => x.kind), 'split-custom']);
        const stored = raw.filter((s: any) => s && typeof s.id === 'string' && typeof s.title === 'string' && valid.has(s.kind)).slice(-20);
        if (stored.length) useOlympus.setState({ customScreens: stored });
      }
    } catch { /* private mode */ }
  }, []);

  const toggleSplitPane = (pane: ScreenPaneKind) => {
    setSplitPanes((prev) => prev.includes(pane)
      ? prev.filter((p) => p !== pane)
      : prev.length >= 4 ? prev : [...prev, pane]);
  };
  const splitReady = splitPanes.length >= 2;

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
            aria-label={item.surface === 'global' ? 'Global' : t(item.key, language)}
            data-tip={item.surface === 'global' ? 'Global — Apollo orchestrates across projects' : t(item.key, language)}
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
            <div className="absolute bottom-12 left-0 z-50 max-h-[min(76vh,620px)] w-[min(21rem,calc(100vw-1rem))] overflow-y-auto rounded-xl border border-olympus-gold/20 bg-olympus-panel p-2 shadow-xl custom-scroll md:bottom-2 md:left-14">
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

              {/* v0.2.4 — custom split builder: pick panes, layout, name, save preset */}
              <div className="mt-1.5 border-t border-olympus-gold/10 pt-1.5">
                <button
                  type="button"
                  onClick={() => setSplitOpen((o) => !o)}
                  aria-expanded={splitOpen}
                  data-action="custom-split"
                  className={cn(
                    'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[10px] font-mono transition-colors',
                    splitOpen ? 'bg-olympus-cyan/10 text-olympus-cyan' : 'text-olympus-text hover:bg-olympus-gold/10 hover:text-olympus-gold',
                  )}
                >
                  <Columns2 size={12} className="shrink-0 text-olympus-cyan" /> {t('ab.customSplit', language)}
                  <span className="ml-auto text-[9px] opacity-60">{splitOpen ? '−' : '+'}</span>
                </button>
                {splitOpen && (
                  <div className="mt-1 space-y-2 rounded-lg border border-olympus-gold/15 bg-olympus-bg/50 p-2" data-split-builder>
                    <div>
                      <div className="mb-1 text-[8px] font-mono uppercase tracking-wide text-olympus-text-dim">{t('ab.pickPanes', language)}</div>
                      <div className="flex flex-wrap gap-1">
                        {SCREEN_PANE_KINDS.map((pane) => {
                          const on = splitPanes.includes(pane);
                          const Icon = SCREEN_ICONS[pane];
                          return (
                            <button
                              key={pane}
                              type="button"
                              onClick={() => toggleSplitPane(pane)}
                              aria-pressed={on}
                              data-split-pane={pane}
                              className={cn(
                                'flex items-center gap-1 rounded-md border px-1.5 py-1 text-[9px] font-mono transition-colors',
                                on ? 'border-olympus-gold/50 bg-olympus-gold/10 text-olympus-gold' : 'border-olympus-gold/10 text-olympus-text-dim hover:border-olympus-gold/30 hover:text-olympus-text',
                              )}
                            >
                              {on && <Check size={9} />} <Icon size={10} /> {t(`ab.${pane}`, language)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-[8px] font-mono uppercase tracking-wide text-olympus-text-dim">{t('ab.layout', language)}</span>
                      <button
                        type="button"
                        onClick={() => setSplitLayout('row')}
                        aria-pressed={splitLayout === 'row'}
                        data-split-layout="row"
                        className={cn('flex items-center gap-1 rounded-md border px-1.5 py-1 text-[9px] font-mono', splitLayout === 'row' ? 'border-olympus-cyan/50 bg-olympus-cyan/10 text-olympus-cyan' : 'border-olympus-gold/10 text-olympus-text-dim hover:text-olympus-text')}
                      >
                        <Columns2 size={10} /> {t('ab.sideBySide', language)}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSplitLayout('column')}
                        aria-pressed={splitLayout === 'column'}
                        data-split-layout="column"
                        className={cn('flex items-center gap-1 rounded-md border px-1.5 py-1 text-[9px] font-mono', splitLayout === 'column' ? 'border-olympus-cyan/50 bg-olympus-cyan/10 text-olympus-cyan' : 'border-olympus-gold/10 text-olympus-text-dim hover:text-olympus-text')}
                      >
                        <Rows2 size={10} /> {t('ab.stacked', language)}
                      </button>
                    </div>
                    <input
                      value={splitName}
                      onChange={(e) => setSplitName(e.target.value)}
                      placeholder={t('ab.screenName', language)}
                      aria-label={t('ab.screenName', language)}
                      data-split-name
                      maxLength={48}
                      className="w-full rounded-md border border-olympus-gold/15 bg-olympus-bg px-2 py-1.5 text-[9.5px] font-mono text-olympus-text outline-none placeholder:text-olympus-text-dim focus:border-olympus-gold/45"
                    />
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={!splitReady}
                        data-split-create
                        onClick={() => {
                          if (!splitReady) return;
                          addCustomScreen('split-custom', { title: splitName.trim() || undefined, panes: splitPanes, layout: splitLayout });
                          setSplitName('');
                          setCreateOpen(false);
                        }}
                        className="flex items-center gap-1 rounded-md border border-olympus-gold/35 bg-olympus-gold/10 px-2 py-1 text-[9px] font-mono text-olympus-gold hover:bg-olympus-gold/20 disabled:opacity-40"
                      >
                        <Plus size={10} /> {t('ab.createScreen', language)}
                      </button>
                      <button
                        type="button"
                        disabled={!splitReady}
                        data-split-save-preset
                        onClick={() => {
                          if (!splitReady) return;
                          saveScreenPreset({ name: splitName.trim() || undefined, panes: splitPanes, layout: splitLayout });
                          setSplitName('');
                        }}
                        className="flex items-center gap-1 rounded-md border border-olympus-cyan/30 bg-olympus-cyan/10 px-2 py-1 text-[9px] font-mono text-olympus-cyan hover:bg-olympus-cyan/20 disabled:opacity-40"
                      >
                        <BookOpen size={10} /> {t('ab.savePreset', language)}
                      </button>
                    </div>
                    {!splitReady && <p className="text-[8px] font-mono text-olympus-amber-soft">{t('ab.pickPanes', language)}</p>}
                  </div>
                )}
              </div>

              {screenPresets.length > 0 && (
                <div className="mt-2 border-t border-olympus-gold/10 pt-1.5" data-screen-presets>
                  <div className="px-1 pb-1 text-[8.5px] font-mono uppercase text-olympus-text-dim">{t('ab.presets', language)} ({screenPresets.length})</div>
                  {screenPresets.map((preset) => (
                    <div key={preset.id} className="group flex items-center gap-1 rounded hover:bg-olympus-gold/5">
                      <button
                        type="button"
                        onClick={() => { applyScreenPreset(preset.id); setCreateOpen(false); }}
                        data-screen-preset={preset.id}
                        className="min-w-0 flex-1 rounded px-2 py-1 text-left text-[10px] font-mono text-olympus-text hover:bg-olympus-gold/10 focus:outline-none focus-visible:ring-1 focus-visible:ring-olympus-gold/50"
                      >
                        <span className="flex items-center gap-1.5">
                          <Columns2 size={10} className="shrink-0 text-olympus-cyan" />
                          <span className="truncate">{preset.name}</span>
                          <span className="ml-auto shrink-0 text-[7.5px] text-olympus-text-dim">{preset.panes.length}p · {preset.layout === 'column' ? 'stack' : 'row'}</span>
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={t('ab.closeScreen', language, { title: preset.name })}
                        onClick={() => removeScreenPreset(preset.id)}
                        data-screen-preset-remove={preset.id}
                        className="rounded p-1 text-olympus-text-dim opacity-0 transition-opacity hover:text-olympus-red focus:opacity-100 group-hover:opacity-100"
                      ><X size={10} /></button>
                    </div>
                  ))}
                </div>
              )}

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
