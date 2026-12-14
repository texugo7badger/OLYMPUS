/**
 * ProjectTabs — v0.1.25: the multi-project workspace bar.
 *
 * Each open project is a tab with its own isolated InteractiveTerminal (its
 * own OpenCode conversation, messages and queue). Switching a tab changes the
 * active project for every pane; the terminals that are not showing stay
 * mounted so a background run keeps its stream and transcript.
 *
 * Alt+1…9 switches tabs. The bar is compact (one row) and scrolls
 * horizontally when many projects are open.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Clock3, FolderOpen, FolderPlus, Pause, Play, Plus, X } from 'lucide-react';
import { useOlympus } from '@/lib/olympus-store';
import { useLanguage, t } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type TabState = 'planning' | 'execution' | 'paused' | 'finished';

/**
 * v0.1.32 — the four states the user can act on. The brief already knows
 * running/parked/done/idle; planning is the missing one: a busy turn or a
 * plan with pending hops that no walker is executing.
 */
function tabState(project: { brief?: { status?: string; completed?: number; total?: number } | null }, busy: boolean): TabState {
  const brief = project.brief;
  if (brief?.status === 'running') return 'execution';
  if (busy) return 'planning';
  if (brief?.status === 'done') return 'finished';
  if (brief?.status === 'parked') return 'paused';
  if ((brief?.total ?? 0) > 0 && (brief?.completed ?? 0) < (brief?.total ?? 0)) return 'planning';
  return 'paused';
}

export default function ProjectTabs() {
  const language = useLanguage();
  const tabs = useOlympus((s) => s.projectTabs);
  const activeId = useOlympus((s) => s.activeProjectTabId);
  const hydrate = useOlympus((s) => s.hydrateProjectTabs);
  const setActiveTab = useOlympus((s) => s.setActiveProjectTab);
  const closeTab = useOlympus((s) => s.closeProjectTab);
  const setNewProjectOpen = useOlympus((s) => s.setNewProjectDialogOpen);
  const tabBusy = useOlympus((s) => s.projectTabBusy);
  const availableProjects = useOlympus((s) => s.availableProjects);
  const openProjectTab = useOlympus((s) => s.openProjectTab);
  const refreshProjects = useOlympus((s) => s.refreshProjects);
  const [addOpen, setAddOpen] = useState(false);
  const addRef = useRef<HTMLDivElement>(null);

  // Hydration is an effect, never render: the server HTML is tab-free and the
  // client merges the persisted tabs without a hydration mismatch.
  useEffect(() => { hydrate(); }, [hydrate]);

  // The brief is what makes the tab honest. Refresh the project list (and the
  // open tabs' metadata) every 20s while the document is visible; the route
  // caches the brief for 20s, so this is one bounded read, not a tree walk.
  useEffect(() => {
    const tick = () => { if (document.visibilityState === 'visible') void refreshProjects(); };
    void refreshProjects();
    const iv = setInterval(tick, 20_000);
    return () => clearInterval(iv);
  }, [refreshProjects]);

  useEffect(() => {
    if (!addOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!addRef.current?.contains(e.target as Node)) setAddOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [addOpen]);

  // Alt+1…9 is the fast switch; never steal Ctrl/Cmd/plain typing.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.metaKey) return;
      const index = Number(event.key) - 1;
      if (!Number.isInteger(index) || index < 0 || index >= tabs.length) return;
      event.preventDefault();
      setActiveTab(tabs[index].id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tabs, setActiveTab]);

  // v0.1.45 — one project does not need a permanent tab row. The status-bar
  // project switcher already shows it; the bar appears when a second tab is
  // opened. The component still mounts (and hydrates) so multi-tab works.
  if (tabs.length <= 1) return null;

  return (
    <div
      role="tablist"
      aria-label={t('tabs.open', language)}
      data-tip={t('tabs.hint', language)}
      className="h-8 shrink-0 flex items-stretch border-b border-olympus-gold/10 bg-olympus-panel min-w-0"
    >
      <div className="flex items-center gap-1 px-2 shrink-0 text-[8px] font-mono uppercase tracking-[0.16em] text-olympus-text-dim">
        <FolderOpen size={10} className="text-olympus-gold" />
        <span className="hidden sm:inline">{t('tabs.open', language)}</span>
      </div>

      <div className="flex-1 flex items-stretch min-w-0 overflow-x-auto custom-scroll">
        {tabs.length === 0 && (
          <span className="flex items-center px-2 text-[9px] font-mono text-olympus-text-dim/80">
            {t('tabs.empty', language)}
          </span>
        )}
        {tabs.map((tab, index) => {
          const active = tab.id === activeId;
          const state = tabState(tab.project, Boolean(tabBusy[tab.id]));
          const stateMeta = {
            planning: { label: t('tabs.state.planning', language), dot: 'bg-olympus-cyan', text: 'text-olympus-cyan', Icon: Clock3 },
            execution: { label: t('tabs.state.execution', language), dot: 'bg-olympus-green', text: 'text-olympus-green', Icon: Play },
            paused: { label: t('tabs.state.paused', language), dot: 'bg-olympus-amber-soft', text: 'text-olympus-amber-soft', Icon: Pause },
            finished: { label: t('tabs.state.finished', language), dot: 'bg-olympus-gold', text: 'text-olympus-gold', Icon: Check },
          }[state];
          const StateIcon = stateMeta.Icon;
          const brief = tab.project.brief;
          const progress = brief && brief.total ? `${brief.completed}/${brief.total}` : '';
          const tip = `${stateMeta.label}${progress ? ` · ${t('tabs.hops', language, { done: brief?.completed ?? 0, total: brief?.total ?? 0 })}` : ''} · Alt+${index + 1}`;
          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={active}
              className={cn(
                'group flex items-stretch border-r border-olympus-gold/10 transition-colors',
                active ? 'bg-olympus-gold/10' : 'hover:bg-olympus-gold/5',
              )}
            >
              <button
                type="button"
                onClick={() => setActiveTab(tab.id)}
                data-tip={tip}
                aria-label={`${t('tabs.switch', language)}: ${tab.project.slug} · ${stateMeta.label}`}
                className={cn(
                  'relative flex min-w-0 items-center gap-1.5 px-2 text-[10px] font-mono transition-colors',
                  active ? 'text-olympus-gold' : 'text-olympus-text-dim hover:text-olympus-text',
                )}
              >
                <span className="relative flex h-1.5 w-1.5 shrink-0" aria-hidden="true">
                  {state === 'execution' && (
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-olympus-green opacity-60 motion-reduce:animate-none" />
                  )}
                  <span className={cn('relative inline-flex h-1.5 w-1.5 rounded-full', stateMeta.dot)} />
                </span>
                <StateIcon size={9} className={cn('shrink-0', stateMeta.text)} aria-hidden="true" />
                <span className="max-w-[180px] truncate">{tab.project.slug}</span>
                {active && (
                  <span className={cn('hidden text-[7px] font-mono sm:inline', stateMeta.text)}>{stateMeta.label}</span>
                )}
                {active && <span className={cn('absolute bottom-0 left-0 right-0 h-0.5', stateMeta.text.replace('text-', 'bg-'))} />}
              </button>
              {tabs.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    if (tabBusy[tab.id] && !window.confirm(t('tabs.closeRunning', language))) return;
                    closeTab(tab.id);
                  }}
                  aria-label={`${t('tabs.close', language)}: ${tab.project.slug}`}
                  className="px-1.5 opacity-0 group-hover:opacity-100 focus:opacity-100 text-olympus-text-dim hover:text-olympus-red transition-all"
                >
                  <X size={10} />
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="relative shrink-0" ref={addRef}>
        <button
          type="button"
          onClick={() => { setAddOpen((v) => !v); void refreshProjects(); }}
          aria-label={t('tabs.new', language)}
          aria-expanded={addOpen}
          data-tip={t('tabs.new', language)}
          className="flex h-full items-center justify-center gap-1 border-l border-olympus-gold/25 bg-olympus-gold/10 px-3 text-[9px] font-semibold text-olympus-gold transition-colors hover:bg-olympus-gold/20"
        >
          <Plus size={12} />
          <span className="hidden sm:inline">{t('tabs.add', language)}</span>
        </button>
        {addOpen && (
          <div className="absolute right-0 top-full z-50 mt-1 w-60 overflow-hidden rounded-md border border-olympus-gold/20 bg-olympus-panel shadow-xl">
            <button
              type="button"
              onClick={() => { setAddOpen(false); setNewProjectOpen(true); }}
              className="flex w-full items-center gap-2 px-2.5 py-2 text-left text-[10px] font-mono text-olympus-text hover:bg-olympus-gold/10"
            >
              <FolderPlus size={11} className="text-olympus-gold" />
              {t('tabs.newProject', language)}
            </button>
            <div className="border-t border-olympus-gold/10 px-2.5 py-1 text-[8px] font-mono text-olympus-text-dim">
              {t('tabs.openProject', language)}
            </div>
            <div className="max-h-56 overflow-y-auto custom-scroll">
              {availableProjects.filter((p) => !tabs.some((tab) => tab.project.slug === p.slug)).map((p) => {
                const st = tabState(p, false);
                const dot = st === 'execution' ? 'bg-olympus-green' : st === 'planning' ? 'bg-olympus-cyan' : st === 'finished' ? 'bg-olympus-gold' : 'bg-olympus-amber-soft';
                return (
                  <button
                    key={p.slug}
                    type="button"
                    onClick={() => { openProjectTab(p); setAddOpen(false); }}
                    className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-[10px] font-mono text-olympus-text-dim hover:bg-olympus-gold/5 hover:text-olympus-text"
                  >
                    <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', dot)} />
                    <span className="truncate">{p.slug}</span>
                    <span className="ml-auto text-[8px] opacity-70">{t(`tabs.state.${st === 'execution' ? 'execution' : st}`, language)}</span>
                  </button>
                );
              })}
              {availableProjects.filter((p) => !tabs.some((tab) => tab.project.slug === p.slug)).length === 0 && (
                <div className="px-2.5 py-2 text-[8px] font-mono text-olympus-text-dim">
                  {t('tabs.noOtherProjects', language)}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
