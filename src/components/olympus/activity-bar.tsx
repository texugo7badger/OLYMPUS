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

import { useOlympus, type SurfaceId } from '@/lib/olympus-store';
import { useLanguage, t } from '@/lib/i18n';
import {
  BarChart3, Brain, DollarSign, Eye, History, ScrollText, Boxes,
  Lightbulb, SlidersHorizontal, Plug, Settings, Users, LayoutGrid, Terminal, MessageSquare,
} from 'lucide-react';
import { cn } from '@/lib/utils';

/** The secondary panes live in the More screen, never in the dock. */
export const SECONDARY = [
  { id: 'god-intelligence', icon: Brain, key: 'nav.intelligence' },
  { id: 'benchmarks', icon: BarChart3, key: 'nav.benchmarks' },
  { id: 'timeline', icon: History, key: 'nav.activity' },
  { id: 'logs', icon: ScrollText, key: 'nav.logs' },
  { id: 'craft-apps', icon: Boxes, key: 'nav.craft' },
  { id: 'references', icon: Lightbulb, key: 'nav.references' },
  { id: 'provider-settings', icon: SlidersHorizontal, key: 'nav.strategy' },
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

export default function ActivityBar() {
  const language = useLanguage();
  const surface = useOlympus(s => s.surface);
  const setSurface = useOlympus(s => s.setSurface);
  const setSettingsOpen = useOlympus(s => s.setSettingsOpen);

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
            title={t(item.key, language)}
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

      <div className="hidden h-px w-6 bg-olympus-gold/15 md:my-1 md:block" />

      <button
        type="button"
        aria-label={t('nav.settings', language)}
        title={t('nav.settings', language)}
        data-pane="settings"
        onClick={() => setSettingsOpen(true)}
        className="hidden h-10 w-10 items-center justify-center rounded-lg text-olympus-text-dim transition-colors hover:bg-olympus-gold/5 hover:text-olympus-gold md:mt-auto md:flex md:w-11"
      >
        <Settings size={18} strokeWidth={1.75} />
      </button>
    </nav>
  );
}
