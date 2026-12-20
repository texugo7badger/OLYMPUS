/**
 * ScreenStage — v0.1.53: user-created fullscreen screens.
 * One primary action per screen; split screens can maximize either side and
 * join/split with the Tab control or a double click. Static CSS grid only.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { Columns2, Eye, LayoutDashboard, Maximize2, Terminal as TerminalIcon, X } from 'lucide-react';
import { useOlympus } from '@/lib/olympus-store';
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

function Pane({ heading, icon: Icon, focused, onSelect, children }: {
  heading: string; icon: any; focused: boolean; onSelect: () => void; children: React.ReactNode;
}) {
  const language = useLanguage();
  return (
    <section className={`flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border bg-olympus-panel/20 ${focused ? 'border-olympus-gold/35' : 'border-olympus-gold/10'}`}>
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

function SplitScreen({ left, right, leftTitle, rightTitle, leftIcon, rightIcon }: {
  left: React.ReactNode; right: React.ReactNode; leftTitle: string; rightTitle: string; leftIcon: any; rightIcon: any;
}) {
  const language = useLanguage();
  const [focus, setFocus] = useState<'both' | 'left' | 'right'>('both');
  const toggle = () => setFocus((f) => (f === 'both' ? 'left' : 'both'));
  return (
    <div className="flex h-full w-full min-h-0 flex-col p-2 md:p-3" data-screen-split={focus}>
      <div className="mb-2 flex h-8 shrink-0 items-center gap-2 px-1 text-[10px] font-mono text-olympus-text-dim">
        <Columns2 size={12} className="text-olympus-gold" />
        <span>{focus === 'both' ? t('stage.split', language) : focus === 'left' ? t('stage.leftExpanded', language) : t('stage.rightExpanded', language)}</span>
        <button
          type="button"
          onClick={toggle}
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
      <div className={`grid min-h-0 flex-1 gap-2 ${focus === 'both' ? (left && right ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1') : 'grid-cols-1'}`}>
        {focus !== 'right' && (
          <Pane heading={leftTitle} icon={leftIcon} focused={focus === 'left'} onSelect={() => setFocus((f) => (f === 'left' ? 'both' : 'left'))}>
            {left}
          </Pane>
        )}
        {focus !== 'left' && (
          <Pane heading={rightTitle} icon={rightIcon} focused={focus === 'right'} onSelect={() => setFocus((f) => (f === 'right' ? 'both' : 'right'))}>
            {right}
          </Pane>
        )}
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
  if (screen.kind === 'split-terminal-preview') {
    return <SplitScreen left={<TerminalPane />} right={<PreviewPane />} leftTitle="Terminal" rightTitle={t('ab.preview', language)} leftIcon={TerminalIcon} rightIcon={Eye} />;
  }
  return <SplitScreen left={<TerminalPane />} right={<DashboardPane />} leftTitle="Terminal" rightTitle="Dashboard" leftIcon={TerminalIcon} rightIcon={LayoutDashboard} />;
}
