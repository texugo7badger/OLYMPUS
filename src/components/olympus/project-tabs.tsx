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

import { useEffect } from 'react';
import { FolderOpen, Plus, X, Play } from 'lucide-react';
import { useOlympus } from '@/lib/olympus-store';
import { useLanguage, t } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export default function ProjectTabs() {
  const language = useLanguage();
  const tabs = useOlympus((s) => s.projectTabs);
  const activeId = useOlympus((s) => s.activeProjectTabId);
  const hydrate = useOlympus((s) => s.hydrateProjectTabs);
  const setActiveTab = useOlympus((s) => s.setActiveProjectTab);
  const closeTab = useOlympus((s) => s.closeProjectTab);
  const setNewProjectOpen = useOlympus((s) => s.setNewProjectDialogOpen);
  const tabBusy = useOlympus((s) => s.projectTabBusy);

  // Hydration is an effect, never render: the server HTML is tab-free and the
  // client merges the persisted tabs without a hydration mismatch.
  useEffect(() => { hydrate(); }, [hydrate]);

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
          const running = Boolean(tabBusy[tab.id]) || tab.project.brief?.status === 'running';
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
                aria-label={`${t('tabs.switch', language)}: ${tab.project.slug}`}
                data-tip={`${t('tabs.switch', language)} · Alt+${index + 1}`}
                className={cn(
                  'relative flex min-w-0 items-center gap-1.5 px-2 text-[10px] font-mono transition-colors',
                  active ? 'text-olympus-gold' : 'text-olympus-text-dim hover:text-olympus-text',
                )}
              >
                {running && (
                  <span className="relative flex h-1.5 w-1.5 shrink-0" data-tip={tabBusy[tab.id] ? t('tabs.busy', language) : t('tabs.running', language)}>
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-olympus-green opacity-60" />
                    <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-olympus-green" />
                  </span>
                )}
                {!running && <Play size={8} className={active ? 'text-olympus-gold/70' : 'text-olympus-text-dim/50'} />}
                <span className="max-w-[180px] truncate">{tab.project.slug}</span>
                {active && <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-olympus-gold" />}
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

      <button
        type="button"
        onClick={() => setNewProjectOpen(true)}
        aria-label={t('tabs.new', language)}
        data-tip={t('tabs.new', language)}
        className="shrink-0 px-2.5 flex items-center justify-center border-l border-olympus-gold/10 text-olympus-text-dim hover:text-olympus-gold hover:bg-olympus-gold/5 transition-colors"
      >
        <Plus size={12} />
      </button>
    </div>
  );
}
