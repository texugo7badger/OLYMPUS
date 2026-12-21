/**
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 *
 * SurfaceStage — v0.1.45 Shell 2.0.
 *
 * One stage, one surface. The terminal is the default full-width screen; the
 * brain is a quiet box you can open, not a backdrop behind every pane. Every
 * stage shares the same frame: a hairline box, one title, one meta line and at
 * most one primary action. No filters rail, no metric wall, no Parthenon column.
 */

'use client';

import { useMemo, useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import {
  Brain, Filter, Users, X, ChevronRight,
  BarChart3, History, ScrollText, Boxes, Lightbulb, SlidersHorizontal, Plug, Settings, Store, BookOpen, Gem, Globe2, Compass, Pin, Puzzle, Check, Library,
} from 'lucide-react';
import { useOlympus, GOD_ICONS, GOD_IDS, type SurfaceId } from '@/lib/olympus-store';
import { useLanguage, t, godName, godDomain } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { SECONDARY } from './activity-bar';
import OlympusLoader from './olympus-loader';
import TerminalBox from './terminal-box';
import BrowserBox from './browser-box';

const BrainAtlas3D = dynamic(() => import('./brain-atlas-3d'), { ssr: false, loading: () => <StageLoading label="Brain" /> });
const FilterSidebar = dynamic(() => import('./filter-sidebar'), { ssr: false, loading: () => null });
const TimeSlider = dynamic(() => import('./time-slider'), { ssr: false, loading: () => null });
const LivePreview = dynamic(() => import('./live-preview'), { ssr: false, loading: () => <StageLoading label="Preview" /> });
const GodIntelligenceDashboard = dynamic(() => import('./god-intelligence-dashboard'), { ssr: false, loading: () => <StageLoading label="Gods" /> });
const GodDetail = dynamic(() => import('./god-detail'), { ssr: false, loading: () => <StageLoading label="God" /> });
const CostDashboard = dynamic(() => import('./cost-dashboard'), { ssr: false, loading: () => <StageLoading label="Cost" /> });
const DesignBuildsPanel = dynamic(() => import('./design-builds-panel'), { ssr: false, loading: () => <StageLoading label="Builds" /> });

function StageLoading({ label }: { label: string }) {
  return (
    <div className="flex h-full w-full items-center justify-center bg-olympus-bg" role="status" aria-label={`Loading ${label}`}>
      <OlympusLoader size={40} label={label} />
    </div>
  );
}

function StageBox({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('h-full w-full p-2 md:p-4', className)}>
      <div className="flex h-full min-h-0 w-full flex-col overflow-hidden rounded-xl border border-olympus-gold/10 bg-olympus-panel/20">
        {children}
      </div>
    </div>
  );
}

function StageHeader({
  icon: Icon, heading, meta, action,
}: {
  icon: any; heading: string; meta?: string; action?: React.ReactNode;
}) {
  return (
    <header className="flex h-12 shrink-0 items-center gap-2.5 border-b border-olympus-gold/10 px-4">
      <Icon size={16} strokeWidth={1.75} className="shrink-0 text-olympus-gold" />
      <h1 className="truncate text-[12px] font-medium text-olympus-text">{heading}</h1>
      {meta && <span className="hidden truncate text-[10px] font-mono text-olympus-text-dim sm:inline">{meta}</span>}
      <div className="ml-auto flex items-center gap-1.5">{action}</div>
    </header>
  );
}

function QuietButton({
  children, onClick, active, label,
}: {
  children: React.ReactNode; onClick: () => void; active?: boolean; label: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      data-tip={label}
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'flex h-8 items-center gap-1.5 rounded-md px-2 text-[10px] font-mono transition-colors',
        active
          ? 'bg-olympus-gold/10 text-olympus-gold ring-1 ring-olympus-gold/30'
          : 'text-olympus-text-dim hover:bg-olympus-gold/5 hover:text-olympus-gold',
      )}
    >
      {children}
    </button>
  );
}

function BrainStage() {
  const language = useLanguage();
  const graphData = useOlympus(s => s.graphData);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const meta = useMemo(() => {
    const nodes = graphData?.nodes?.length ?? 0;
    const edges = graphData?.links?.length ?? 0;
    return `${nodes} nodes · ${edges} edges`;
  }, [graphData]);
  return (
    <StageBox>
      <StageHeader
        icon={Brain}
        heading={t('nav.brain', language)}
        meta={meta}
        action={(
          <QuietButton label={t('surface.filters', language)} active={filtersOpen} onClick={() => setFiltersOpen(o => !o)}>
            {filtersOpen ? <X size={12} /> : <Filter size={12} />}
            <span className="hidden sm:inline">{t('surface.filters', language)}</span>
          </QuietButton>
        )}
      />
      <div className="relative min-h-0 flex-1">
        <BrainAtlas3D clean />
        <TimeSlider />
        {filtersOpen && (
          <div className="absolute inset-y-0 start-0 z-30 flex shadow-2xl">
            <div className="min-h-0 overflow-y-auto bg-olympus-panel/95">
              <FilterSidebar />
            </div>
            <button
              type="button"
              aria-label={t('surface.closeFilters', language)}
              onClick={() => setFiltersOpen(false)}
              className="flex w-8 items-start justify-center border-e border-olympus-gold/10 bg-olympus-panel pt-3 text-olympus-text-dim hover:text-olympus-gold"
            >
              <X size={13} />
            </button>
          </div>
        )}
      </div>
    </StageBox>
  );
}

function PreviewStage() {
  return (
    <StageBox>
      <div className="min-h-0 flex-1 overflow-hidden">
        <LivePreview />
      </div>
    </StageBox>
  );
}

function CostStage({ active }: { active: boolean }) {
  const project = useOlympus(s => s.activeProject?.slug ?? null);
  return (
    <StageBox>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <CostDashboard active={active} project={project} />
      </div>
    </StageBox>
  );
}

function GodsStage({ health }: { health: any }) {
  const language = useLanguage();
  const graphData = useOlympus(s => s.graphData);
  const selectedGod = useOlympus(s => s.selectedGod);
  const activeGod = useOlympus(s => s.activeGod);
  const setSelectedGod = useOlympus(s => s.setSelectedGod);
  const setSelectedNode = useOlympus(s => s.setSelectedNode);

  const pick = (id: string) => {
    if (selectedGod === id) { setSelectedGod(null); return; }
    setSelectedGod(id);
    const node = graphData?.nodes.find(n => n.id === `god:${id}`) ?? { id: `god:${id}`, type: 'god', god: id };
    setSelectedNode(node);
  };

  return (
    <StageBox>
      <StageHeader
        icon={Users}
        heading={t('nav.gods', language)}
        meta={`${GOD_IDS.length} gods`}
        action={selectedGod ? (
          <QuietButton label={t('surface.allGods', language)} onClick={() => { setSelectedGod(null); }}>
            {t('surface.allGods', language)} <ChevronRight size={12} />
          </QuietButton>
        ) : undefined}
      />
      <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-olympus-gold/10 px-2 py-1.5">
        {GOD_IDS.map(id => {
          const Icon = GOD_ICONS[id];
          const isSelected = selectedGod === id;
          const isActive = activeGod === id;
          return (
            <button
              key={id}
              type="button"
              aria-label={godName(id, language)}
              data-tip={`${godName(id, language)} — ${godDomain(id, language) || 'god'}`}
              aria-pressed={isSelected}
              onClick={() => pick(id)}
              className={cn(
                'relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors',
                isSelected ? 'bg-olympus-gold/15 text-olympus-gold ring-1 ring-olympus-gold/40' : 'text-olympus-text-dim hover:bg-olympus-gold/5 hover:text-olympus-gold',
              )}
            >
              <Icon size={17} strokeWidth={1.75} />
              {isActive && <span className="absolute end-1 top-1 h-1.5 w-1.5 rounded-full bg-olympus-green" />}
            </button>
          );
        })}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {selectedGod ? <GodDetail /> : <GodIntelligenceDashboard health={health} />}
      </div>
    </StageBox>
  );
}

const SECONDARY_ICONS: Record<string, any> = {
  strategy: Compass,
  skills: BookOpen,
  benchmarks: BarChart3,
  vault: Library,
  timeline: History,
  logs: ScrollText,
  'craft-apps': Boxes,
  references: Lightbulb,
  'provider-settings': SlidersHorizontal,
  'mcp-config': Plug,
};

function ExtensionsCard() {
  const extensions = [
    { name: 'VS Code / VSCodium / Cursor', status: 'bridge packaged (olympus-bridge .vsix)' },
    { name: 'Zed', status: 'editor bridge via Editor Bridge tab · native extension on roadmap' },
    { name: 'JetBrains', status: 'on roadmap' },
  ];
  return (
    <section className="mt-3 rounded-xl border border-olympus-gold/15 bg-olympus-card/30 p-3" data-extensions-card>
      <div className="flex items-center gap-2">
        <Puzzle size={14} className="text-olympus-gold" />
        <h2 className="text-[12px] font-semibold text-olympus-text">Editor extensions</h2>
        <span className="ml-auto text-[9px] font-mono text-olympus-text-dim">Editor Bridge · roadmap</span>
      </div>
      <p className="mt-1 text-[9.5px] font-mono leading-relaxed text-olympus-text-dim">OLYMPUS does not ship a built-in editor: gods edit code in your preferred editor through the Editor Bridge. The VS Code bridge is packaged; Zed and JetBrains extensions are on the roadmap.</p>
      <div className="mt-2 grid gap-1.5 sm:grid-cols-3">
        {extensions.map((e) => (
          <div key={e.name} className="rounded-lg border border-olympus-gold/10 bg-olympus-bg/30 p-2">
            <div className="text-[10px] font-mono text-olympus-text">{e.name}</div>
            <div className="mt-0.5 text-[8.5px] font-mono text-olympus-text-dim">{e.status}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

function MoreStage() {
  const language = useLanguage();
  const setLeftPane = useOlympus(s => s.setLeftPane);
  const pinnedPanes = useOlympus(s => s.pinnedPanes || []);
  const togglePinPane = useOlympus(s => s.togglePinPane);
  return (
    <StageBox>
      <StageHeader icon={Boxes} heading={t('surface.moreTitle', language)} meta="dashboard · pin any pane to the dock" />
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {SECONDARY.map(item => {
            const Icon = SECONDARY_ICONS[item.id] || Boxes;
            const pinned = pinnedPanes.includes(item.id);
            return (
              <div key={item.id} className="relative">
                <button
                  type="button"
                  data-more-pane={item.id}
                  onClick={() => setLeftPane(item.id as any)}
                  className="group flex min-h-20 w-full flex-col items-start justify-between rounded-lg border border-olympus-gold/10 bg-olympus-card/30 p-3 text-left transition-colors hover:border-olympus-gold/25 hover:bg-olympus-gold/5"
                >
                  <Icon size={17} strokeWidth={1.75} className="text-olympus-text-dim group-hover:text-olympus-gold" />
                  <span className="mt-3 text-[11px] font-mono text-olympus-text">{t(item.key, language)}</span>
                </button>
                <button
                  type="button"
                  aria-label={(pinned ? 'Unpin ' : 'Pin ') + t(item.key, language)}
                  aria-pressed={pinned}
                  data-pin-pane={item.id}
                  onClick={(e) => { e.stopPropagation(); togglePinPane(item.id); }}
                  className={cn('absolute end-1.5 top-1.5 rounded p-1 transition-colors', pinned ? 'text-olympus-gold' : 'text-olympus-text-dim opacity-60 hover:text-olympus-gold hover:opacity-100')}
                ><Pin size={11} /></button>
              </div>
            );
          })}
        </div>
        <ExtensionsCard />
      </div>
    </StageBox>
  );
}

const MARKET_GODS = ['apollo', 'atlas', 'artemis', 'athena', 'dionysus', 'hephaestus', 'hermes', 'persephone', 'prometheus', 'callimachus'] as const;

function MarketAgents() {
  const language = useLanguage();
  const [rows, setRows] = useState<Array<{ god: string; task: string; agent: string }>>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    (async () => {
      const results = await Promise.all(MARKET_GODS.map(async (god) => {
        try {
          const r = await fetch(`/api/olympus/god/dispatch-graph?god=${god}`, { cache: 'no-store' });
          const d = await r.json();
          return (Array.isArray(d?.demigods) ? d.demigods : []).map((x: any) => ({ god, task: String(x.task || ''), agent: String(x.agent || '') }));
        } catch { return []; }
      }));
      if (live) { setRows(results.flat()); setLoading(false); }
    })();
    return () => { live = false; };
  }, []);
  const setLeftPane = useOlympus(s => s.setLeftPane);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3" data-market-agents>
      <p className="mb-2 text-[9.5px] font-mono leading-relaxed text-olympus-text-dim">
        <span className="text-olympus-gold">Agents (demigods)</span> are the specialists each god dispatches to. They are plain prompt files on disk; gods can author new ones with the demigod-author tool and they appear here after a sync. Click one to open its god and read its full prompt.
      </p>
      {loading && <p className="text-[10px] font-mono text-olympus-text-dim">loading agents…</p>}
      {!loading && rows.length === 0 && <p className="text-[10px] font-mono text-olympus-text-dim">No agents found on disk yet.</p>}
      <div className="grid gap-1.5 sm:grid-cols-2">
        {rows.map((row) => (
          <button key={`${row.god}:${row.agent}`} type="button" onClick={() => setLeftPane('god-intelligence' as any)} data-market-agent={`${row.god}/${row.agent}`}
            className="rounded-lg border border-olympus-gold/10 bg-olympus-card/30 p-2 text-left hover:border-olympus-gold/30">
            <div className="flex items-center gap-1.5 text-[10px] font-mono">
              <span className="text-olympus-gold">{row.god}</span>
              <span className="text-olympus-text-dim">/</span>
              <span className="truncate text-olympus-text">{row.agent}</span>
            </div>
            <div className="mt-0.5 line-clamp-2 text-[8.5px] font-mono text-olympus-text-dim">{row.task || 'specialist agent'}</div>
          </button>
        ))}
      </div>
    </div>
  );
}

function MarketStage() {
  const language = useLanguage();
  const setSurface = useOlympus(s => s.setSurface);
  const setLeftPane = useOlympus(s => s.setLeftPane);
  const [tab, setTab] = useState<'catalog' | 'browse' | 'agents'>('catalog');
  const cards = [
    { id: 'mcp-config', icon: Plug, label: t('market.mcp', language), hint: 'external tool servers (stdio/HTTP) with health + allowlist', action: () => setLeftPane('mcp-config') },
    { id: 'skills', icon: BookOpen, label: t('market.skills', language), hint: 'verify all skills + demigods, create new ones with web evidence', action: () => setLeftPane('skills') },
    { id: 'references', icon: Lightbulb, label: t('nav.references', language), hint: 'design inspiration catalog + web search + saved links', action: () => setLeftPane('references') },
    { id: 'craft-apps', icon: Boxes, label: t('nav.craft', language), hint: 'vendored local web apps (no login) + live fallback', action: () => setLeftPane('craft-apps') },
  ];
  return (
    <StageBox>
      <StageHeader icon={Store} heading={t('market.title', language)} meta="catalog · embedded browser · agents" action={(
        <div className="flex items-center gap-0.5 rounded border border-olympus-gold/15 p-0.5" role="tablist" aria-label="Market sections">
          {(['catalog', 'browse', 'agents'] as const).map((id) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} data-market-tab={id}
              className={cn('rounded px-2 py-0.5 text-[9px] font-mono uppercase', tab === id ? 'bg-olympus-gold/15 text-olympus-gold' : 'text-olympus-text-dim hover:text-olympus-text')}>{id}</button>
          ))}
        </div>
      )} />
      {tab === 'catalog' && (
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          <section className="mb-3 rounded-lg border border-olympus-gold/15 bg-olympus-card/40 p-2.5 text-[9px] font-mono leading-relaxed text-olympus-text-dim" data-market-clarity>
            <span className="text-olympus-gold">MCP</span> = external tool servers. <span className="text-olympus-gold">Skills</span> = reusable playbooks loaded on demand. <span className="text-olympus-gold">Agents</span> = demigod specialists each god dispatches to. <span className="text-olympus-gold">Craft</span> = local vendored apps. Nothing installs itself: every lane is explicit.
          </section>
          <div className="grid grid-cols-2 gap-2">
            {cards.map(card => {
              const Icon = card.icon;
              return (
                <button key={card.id} type="button" onClick={card.action}
                  className="group flex min-h-24 flex-col items-start justify-between rounded-lg border border-olympus-gold/10 bg-olympus-card/30 p-3 text-left transition-colors hover:border-olympus-gold/30 hover:bg-olympus-card/50">
                  <Icon size={18} strokeWidth={1.75} className="text-olympus-text-dim group-hover:text-olympus-gold" />
                  <span className="mt-2 block">
                    <span className="block text-[11px] font-mono text-olympus-text">{card.label}</span>
                    <span className="mt-0.5 block text-[8.5px] font-mono text-olympus-text-dim">{card.hint}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      {tab === 'browse' && (
        <div className="min-h-0 flex-1" data-market-browser>
          <BrowserBox compact initialUrl="https://duckduckgo.com/" />
        </div>
      )}
      {tab === 'agents' && <MarketAgents />}
    </StageBox>
  );
}

type SkillRow = { name: string; description: string; dir: string; nested?: string };

function SkillsStage() {
  const language = useLanguage();
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<SkillRow[]>([]);
  const [total, setTotal] = useState(0);
  const [selected, setSelected] = useState<SkillRow | null>(null);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    const timer = setTimeout(async () => {
      try {
        const r = await fetch(`/api/olympus/market/skills?q=${encodeURIComponent(q)}`, { cache: 'no-store' });
        const d = await r.json();
        if (!live) return;
        setRows(Array.isArray(d?.skills) ? d.skills : []);
        setTotal(Number(d?.total) || 0);
      } catch { /* keep the last list */ }
    }, 180);
    return () => { live = false; clearTimeout(timer); };
  }, [q]);

  const open = async (row: SkillRow) => {
    setSelected(row);
    setBusy(true);
    setBody('');
    try {
      const nested = row.dir.includes('/');
      const [name, sub] = row.dir.split('/');
      const r = await fetch(`/api/olympus/skill?name=${encodeURIComponent(name)}${nested && sub ? `&sub=${encodeURIComponent(sub)}` : ''}`, { cache: 'no-store' });
      const d = await r.json();
      setBody(String(d?.content || d?.error || ''));
    } catch (e: any) {
      setBody(e?.message || 'failed to load the skill');
    } finally { setBusy(false); }
  };

  return (
    <StageBox>
      <StageHeader
        icon={BookOpen}
        heading={t('skills.title', language)}
        meta={`${total} ${t('skills.title', language).toLowerCase()}`}
        action={(
          <input
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder={t('skills.search', language)}
            aria-label={t('skills.search', language)}
            className="h-8 w-36 rounded-md border border-olympus-gold/15 bg-olympus-bg px-2 text-[10px] font-mono text-olympus-text outline-none placeholder:text-olympus-text-dim focus:border-olympus-gold/40 sm:w-56"
          />
        )}
      />
      <div className="flex min-h-0 flex-1">
        <div className="min-h-0 w-full overflow-y-auto border-e border-olympus-gold/10 sm:w-1/2">
          {rows.length === 0 && <p className="p-3 text-[10px] font-mono text-olympus-text-dim">{t('skills.empty', language)}</p>}
          {rows.map(row => (
            <button
              key={row.dir}
              type="button"
              onClick={() => void open(row)}
              className={cn(
                'block w-full border-b border-olympus-gold/5 px-3 py-2 text-left transition-colors hover:bg-olympus-gold/5',
                selected?.dir === row.dir && 'bg-olympus-gold/10',
              )}
            >
              <span className="block truncate text-[11px] font-mono text-olympus-text">{row.name}</span>
              {row.description && <span className="mt-0.5 line-clamp-2 block text-[9px] text-olympus-text-dim">{row.description}</span>}
            </button>
          ))}
        </div>
        <div className="hidden min-h-0 w-1/2 overflow-auto p-3 sm:block">
          {busy && <p className="text-[10px] font-mono text-olympus-text-dim">…</p>}
          {!busy && !selected && <p className="text-[10px] font-mono text-olympus-text-dim">{t('skills.preview', language)}</p>}
          {!busy && selected && (
            <pre className="whitespace-pre-wrap break-words font-mono text-[10px] leading-relaxed text-olympus-text-dim">{body}</pre>
          )}
        </div>
      </div>
    </StageBox>
  );
}

function BuildsStage() {
  const language = useLanguage();
  return (
    <StageBox>
      <StageHeader icon={Gem} heading={t('market.builds', language)} meta={t('builds.hint', language)} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <DesignBuildsPanel />
      </div>
    </StageBox>
  );
}

export default function SurfaceStage({
  surface, health, brainHealth, active = true,
}: {
  surface: SurfaceId;
  health: any;
  brainHealth: any;
  active?: boolean;
}) {
  if (surface === 'brain') return <BrainStage />;
  if (surface === 'terminal') return <TerminalBox />;
  if (surface === 'preview') return <PreviewStage />;
  if (surface === 'gods') return <GodsStage health={brainHealth ?? health} />;
  if (surface === 'cost') return <CostStage active={active} />;
  if (surface === 'more') return <MoreStage />;
  if (surface === 'market') return <MarketStage />;
  if (surface === 'skills') return <SkillsStage />;
  if (surface === 'builds') return <BuildsStage />;
  return null;
}
