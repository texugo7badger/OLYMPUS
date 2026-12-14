/**
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 *
 * Activity Bar (far-left, 48px) — v0.1.43 minimal shell.
 *
 * One primary row (Brain · Intelligence · Cost · Benchmarks), one Gods
 * launcher and one More launcher. The old 10 icons + 10 god icons are now
 * two compact flyouts; the rail reads as navigation, not a control panel.
 */

'use client';

import { useState } from 'react';
import { useOlympus, GOD_ICONS, GOD_IDS } from '@/lib/olympus-store';
import { useLanguage, t, godDomain } from '@/lib/i18n';
import {
  BarChart3, Brain, BrainCog, DollarSign, Eye, History, ScrollText, Boxes,
  Lightbulb, SlidersHorizontal, Plug, Settings, Users, Ellipsis,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const PRIMARY = [
  { id: 'brain', icon: Brain, key: 'nav.brain' },
  { id: 'god-intelligence', icon: BrainCog, key: 'nav.intelligence' },
  { id: 'cost', icon: DollarSign, key: 'nav.cost' },
  { id: 'benchmarks', icon: BarChart3, key: 'nav.benchmarks' },
] as const;

const MORE = [
  { id: 'live-preview', icon: Eye, key: 'nav.preview' },
  { id: 'timeline', icon: History, key: 'nav.activity' },
  { id: 'logs', icon: ScrollText, key: 'nav.logs' },
  { id: 'craft-apps', icon: Boxes, key: 'nav.craft' },
  { id: 'references', icon: Lightbulb, key: 'nav.references' },
  { id: 'provider-settings', icon: SlidersHorizontal, key: 'nav.strategy' },
  { id: 'mcp-config', icon: Plug, key: 'nav.mcp' },
] as const;

export default function ActivityBar() {
  const language = useLanguage();
  const leftPane = useOlympus(s => s.leftPane);
  const setLeftPane = useOlympus(s => s.setLeftPane);
  const setSettingsOpen = useOlympus(s => s.setSettingsOpen);
  const activeGod = useOlympus(s => s.activeGod);
  const selectedGod = useOlympus(s => s.selectedGod);
  const setSelectedGod = useOlympus(s => s.setSelectedGod);
  const graphData = useOlympus(s => s.graphData);
  const setSelectedNode = useOlympus(s => s.setSelectedNode);
  const [menu, setMenu] = useState<'more' | 'gods' | null>(null);

  const moreActive = MORE.some(item => item.id === leftPane);
  const godsActive = leftPane === 'god-detail' || Boolean(selectedGod);

  const openGod = (id: string) => {
    const isSelected = selectedGod === id;
    setSelectedGod(isSelected ? null : id);
    const node = graphData?.nodes.find(n => n.id === `god:${id}`)
      ?? { id: `god:${id}`, type: 'god', god: id };
    setSelectedNode(node);
    setLeftPane('god-detail');
    setMenu(null);
  };

  return (
    <div className="w-12 shrink-0 bg-olympus-panel border-r border-olympus-gold/10 flex flex-col items-center py-2 gap-1 relative">
      {PRIMARY.map(item => (
        <ActBtn
          key={item.id}
          icon={item.icon}
          label={t(item.key, language)}
          active={leftPane === item.id}
          pane={item.id}
          onClick={() => setLeftPane(item.id)}
        />
      ))}

      <div className="my-1 w-6 h-px bg-olympus-gold/15" />

      <div className="relative" data-pane="god-detail">
        <ActBtn
          icon={Users}
          label={t('nav.gods', language)}
          active={godsActive}
          pane="god-detail"
          onClick={() => setMenu(menu === 'gods' ? null : 'gods')}
        />
        {menu === 'gods' && (
          <>
            <div className="fixed inset-0 z-40" aria-hidden onClick={() => setMenu(null)} />
            <div
              role="menu"
              aria-label={t('nav.gods', language)}
              className="absolute left-12 top-0 z-50 w-60 rounded-xl border border-olympus-gold/15 bg-olympus-panel p-2 shadow-2xl"
            >
              <div className="px-1.5 pb-1.5 text-[9px] font-mono text-olympus-text-dim uppercase tracking-wider">
                {t('nav.gods', language)}
              </div>
              <div className="grid grid-cols-5 gap-1">
                {GOD_IDS.map(id => {
                  const Icon = GOD_ICONS[id];
                  const isSelected = selectedGod === id;
                  const isActive = activeGod === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-label={id}
                      aria-pressed={isSelected}
                      title={`${id.charAt(0).toUpperCase() + id.slice(1)} — ${godDomain(id, language) || 'god'}`}
                      onClick={() => openGod(id)}
                      className={cn(
                        'relative w-9 h-9 rounded-lg flex items-center justify-center transition-colors',
                        isSelected ? 'bg-olympus-gold/15 ring-1 ring-olympus-gold/50' : 'hover:bg-olympus-gold/10',
                      )}
                    >
                      <Icon size={17} className={isSelected ? 'text-olympus-gold' : 'text-olympus-text-dim'} />
                      {isActive && <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-olympus-gold animate-pulse" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>

      <div className="relative">
        <ActBtn
          icon={Ellipsis}
          label="More tools"
          active={moreActive}
          onClick={() => setMenu(menu === 'more' ? null : 'more')}
        />
        {menu === 'more' && (
          <>
            <div className="fixed inset-0 z-40" aria-hidden onClick={() => setMenu(null)} />
            <div
              role="menu"
              aria-label="More tools"
              className="absolute left-12 top-0 z-50 w-56 rounded-xl border border-olympus-gold/15 bg-olympus-panel p-1.5 shadow-2xl"
            >
              {MORE.map(item => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    data-pane={item.id}
                    onClick={() => { setLeftPane(item.id); setMenu(null); }}
                    className={cn(
                      'w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[11px] font-mono text-left transition-colors',
                      leftPane === item.id
                        ? 'text-olympus-gold bg-olympus-gold/10'
                        : 'text-olympus-text-dim hover:text-olympus-text hover:bg-olympus-gold/5',
                    )}
                  >
                    <Icon size={14} />
                    {t(item.key, language)}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>

      <div className="flex-1" />

      <ActBtn icon={Settings} label={t('nav.settings', language)} onClick={() => setSettingsOpen(true)} />
    </div>
  );
}

function ActBtn({
  icon: Icon, label, active, pane, onClick,
}: {
  icon: any; label: string; active?: boolean; pane?: string; onClick?: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      data-pane={pane}
      onClick={onClick}
      className={cn(
        'w-9 h-9 rounded-lg flex items-center justify-center transition-colors',
        active ? 'bg-olympus-gold/10 ring-1 ring-olympus-gold/40 text-olympus-gold' : 'text-olympus-text-dim hover:text-olympus-gold hover:bg-olympus-gold/10',
      )}
    >
      <Icon size={18} />
    </button>
  );
}
