/**
 * ScreenStage — v0.1.53: user-created fullscreen screens.
 * One primary action per screen; split screens can maximize any pane and
 * join/split with the Tab control or a double click. v0.2.4 — custom splits
 * compose 2–4 panes (terminal, preview, dashboard, browser) in a row or
 * stacked layout, from the Create screen builder or a saved preset.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { Columns2, Eye, Globe2, LayoutDashboard, Maximize2, Terminal as TerminalIcon, X } from 'lucide-react';
import { useOlympus, type ScreenPaneKind, type ScreenLayout } from '@/lib/olympus-store';
import { t, useLanguage } from '@/lib/i18n';
import OlympusLoader from './olympus-loader';

const InteractiveTerminal = dynamic(() => import('./interactive-terminal'), { ssr: false, loading: () => <Loading label="Terminal" /> });
const LivePreview = dynamic(() => import('./live-preview'), { ssr: false, loading: () => <Loading label="Preview" /> });
const CostDashboard = dynamic(() => import('./cost-dashboard'), { ssr: false, loading: () => <Loading label="Cost" /> });
const BenchmarksPanel = dynamic(() => import('./benchmarks-panel'), { ssr: false, loading: () => <Loading label="Benchmarks" /> });
const BrowserBox = dynamic(() => import('./browser-box'), { ssr: false, loading: () => <Loading label="Browser" /> });

function Loading({ label }: { label: string }) {
  return <div className="flex h-full w-full items-center justify-center bg-olympus-bg"><OlympusLoader size={36} label={label} /></div>;
}

function TerminalPane() {
  const activeProject = useOlympus((s) => s.activeProject);
  return <InteractiveTerminal project={activeProject ?? undefined} active compact={false} />;
}
function PreviewPane() { return <LivePreview />; }
function DashboardPane() {
  const project = useOlympus((s) => s.activeProject?.slug ?? null);
  return (
    <div className="grid h-full min-h-0 grid-cols-1 gap-2 overflow-y-auto p-2 lg:grid-cols-2">
      <div className="min-h-[280px] min-w-0 rounded-xl border border-olympus-gold/10 bg-olympus-panel/20"><CostDashboard active project={project} /></div>
      <div className="min-h-[280px] min-w-0 rounded-xl border border-olympus-gold/10 bg-olympus-panel/20"><BenchmarksPanel project={project} /></div>
    </div>
  );
}
function BrowserPane() { return <div className="h-full w-full"><BrowserBox /></div>; }

const PANE_META: Record<ScreenPaneKind, { key: string; icon: any }> = {
  terminal: { key: 'ab.terminal', icon: TerminalIcon },
  preview: { key: 'ab.preview', icon: Eye },
  dashboard: { key: 'ab.dashboard', icon: LayoutDashboard },
  browser: { key: 'ab.browser', icon: Globe2 },
};

function renderPane(kind: ScreenPaneKind) {
  if (kind === 'terminal') return <TerminalPane />;
  if (kind === 'preview') return <PreviewPane />;
  if (kind === 'dashboard') return <DashboardPane />;
  return <BrowserPane />;
}

function Pane({ heading, icon: Icon, focused, onSelect, children }: {
  heading: string; icon: any; focused: boolean; onSelect: () => void; children: React.ReactNode;
}) {
  const language = useLanguage();
  return (
    <section data-screen-pane className={`flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border bg-olympus-panel/20 ${focused ? 'border-olympus-gold/35' : 'border-olympus-gold/10'}`}>
      <button
        type="button"
        onClick={onSelect}
        onDoubleClick={(e) => { e.preventDefault(); }}
        className="flex h-9 shrink-0 items-center gap-2 border-b border-olympus-gold/10 px-3 text-left text-[10px] font-mono text-olympus-text-dim transition-colors hover:text-olympus-gold"
        data-tip={t('stage.expandScreen', language)}
      >
        <Icon size={12} className="shrink-0 text-olympus-gold" />
        <span className="truncate">{heading}</span>
        <Maximize2 size={11} className="ml-auto opacity-60" />
      </button>
      <div className="min-h-0 flex-1 overflow-hidden">{children}</div>
    </section>
  );
}

function SplitScreen({ panes, layout }: { panes: ScreenPaneKind[]; layout: ScreenLayout }) {
  const language = useLanguage();
  const [focus, setFocus] = useState<'both' | number>('both');
  const items = panes.map((kind) => ({
    kind,
    heading: t(PANE_META[kind].key, language),
    icon: PANE_META[kind].icon,
    node: renderPane(kind),
  }));
  const focused = typeof focus === 'number' ? focus : -1;
  const cycle = () => setFocus((f) => {
    if (typeof f !== 'number') return 0;
    return f + 1 < items.length ? f + 1 : 'both';
  });
  const label = focus === 'both'
    ? t('stage.split', language)
    : items.length === 2
      ? (focus === 0 ? t('stage.leftExpanded', language) : t('stage.rightExpanded', language))
      : t('stage.paneExpanded', language);
  const gridClass = focus !== 'both'
    ? 'grid-cols-1'
    : layout === 'column'
      ? (items.length === 2 ? 'grid-cols-1 grid-rows-2' : items.length === 3 ? 'grid-cols-1 grid-rows-3' : 'grid-cols-1 grid-rows-4')
      : items.length === 2
        ? 'grid-cols-1 lg:grid-cols-2'
        : items.length === 3
          ? 'grid-cols-1 lg:grid-cols-3'
          : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-4';
  return (
    <div className="flex h-full w-full min-h-0 flex-col p-2 md:p-3" data-screen-split={focus === 'both' ? 'both' : String(focus)} data-screen-panes={panes.join(',')} data-screen-layout={layout}>
      <div className="mb-2 flex h-8 shrink-0 items-center gap-2 px-1 text-[10px] font-mono text-olympus-text-dim">
        <Columns2 size={12} className="text-olympus-gold" />
        <span>{label}</span>
        <button
          type="button"
          onClick={cycle}
          onDoubleClick={() => setFocus('both')}
          aria-label={t('stage.tabSplit', language)}
          data-tip={t('stage.tabSplitTitle', language)}
          className="ml-auto rounded-md border border-olympus-gold/20 bg-olympus-gold/5 px-2 py-1 text-[9px] text-olympus-gold hover:bg-olympus-gold/15"
        >
          Tab · {focus === 'both' ? t('stage.join', language) : t('stage.divide', language)}
        </button>
        {focus !== 'both' && (
          <button type="button" onClick={() => setFocus('both')} className="rounded-md border border-olympus-gold/15 px-2 py-1 text-[9px] hover:text-olympus-gold">
            <X size={10} />
          </button>
        )}
      </div>
      <div className={`grid min-h-0 flex-1 gap-2 ${gridClass}`}>
        {items.map((item, i) => {
          if (focus !== 'both' && focus !== i) return null;
          return (
            <Pane
              key={`${item.kind}:${i}`}
              heading={item.heading}
              icon={item.icon}
              focused={focus === i}
              onSelect={() => setFocus((f) => (f === i ? 'both' : i))}
            >
              {item.node}
            </Pane>
          );
        })}
      </div>
    </div>
  );
}

export default function ScreenStage() {
  const language = useLanguage();
  const activeScreenId = useOlympus((s) => s.activeScreenId);
  const screens = useOlympus((s) => s.customScreens);
  const screen = screens.find((s) => s.id === activeScreenId) || screens[screens.length - 1] || null;
  if (!screen) {
    return (
      <div className="flex h-full w-full items-center justify-center p-4 text-center text-[11px] font-mono text-olympus-text-dim">
        {t('stage.empty', language)}
      </div>
    );
  }
  if (screen.kind === 'terminal') return <div className="h-full w-full p-1 md:p-2"><div className="h-full overflow-hidden rounded-xl border border-olympus-gold/10"><TerminalPane /></div></div>;
  if (screen.kind === 'preview') return <div className="h-full w-full p-1 md:p-2"><div className="h-full overflow-hidden rounded-xl border border-olympus-gold/10"><PreviewPane /></div></div>;
  if (screen.kind === 'dashboard') return <div className="h-full w-full"><DashboardPane /></div>;
  if (screen.kind === 'browser') return <div className="h-full w-full p-1 md:p-2"><BrowserBox /></div>;
  const customPanes = Array.isArray(screen.panes) && screen.panes.length >= 2 ? screen.panes : null;
  const layout: ScreenLayout = screen.layout === 'column' ? 'column' : 'row';
  if (screen.kind === 'split-terminal-preview') {
    return <SplitScreen panes={customPanes ?? ['terminal', 'preview']} layout={layout} />;
  }
  if (screen.kind === 'split-terminal-dashboard') {
    return <SplitScreen panes={customPanes ?? ['terminal', 'dashboard']} layout={layout} />;
  }
  return <SplitScreen panes={customPanes ?? ['terminal', 'preview']} layout={layout} />;
}
