/**
 * community-radar.tsx — v0.2.4: the weekly community radar in More tools.
 *
 * Replaces the retired "Editor extensions" placeholder. Presents curated
 * weekly picks of MCPs, skills, agents (demigods) and OpenCode tools with
 * GitHub links, live metadata, install hints and one-click MCP add. Users can
 * filter by kind, search, bookmark picks and jump to the Skills & Demigods or
 * MCP panes to implement them in their arsenal.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen, Bookmark, BookmarkCheck, Bot, Check, Code2, Copy, ExternalLink,
  Loader2, Plug, RefreshCw, Search, Sparkles, Star, Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useOlympus } from '@/lib/olympus-store';

type RadarKind = 'mcp' | 'skill' | 'agent' | 'tool';
interface RadarSnapshot { stars: number | null; pushedAt: string | null; license: string | null; archived: boolean; checkedAt?: string }
interface RadarEntry {
  id: string;
  name: string;
  kind: RadarKind;
  category: string;
  maintainer: string;
  repo: string;
  url: string;
  description: string;
  fit: string;
  tags?: string[];
  mcp?: { name: string; type: 'local' | 'remote'; command?: string[]; url?: string; headers?: Record<string, string>; environment?: Record<string, string> };
  hint?: string;
  risk?: string;
  snapshot?: RadarSnapshot;
  live?: boolean;
  liveAt?: string | null;
  installedNow?: boolean;
}
interface RadarPayload {
  ok: boolean;
  week: string;
  updatedAt: string;
  note: string;
  entries: RadarEntry[];
  live: { fetchedAt: string | null; source: string };
  error?: string;
}

const PICKS_KEY = 'olympus:radar-picks-v1';
const KIND_META: Record<RadarKind, { label: string; icon: any; tone: string }> = {
  mcp: { label: 'MCP', icon: Plug, tone: 'text-olympus-cyan border-olympus-cyan/30 bg-olympus-cyan/10' },
  skill: { label: 'Skill', icon: BookOpen, tone: 'text-olympus-gold border-olympus-gold/30 bg-olympus-gold/10' },
  agent: { label: 'Agent', icon: Bot, tone: 'text-olympus-purple border-olympus-purple/30 bg-olympus-purple/10' },
  tool: { label: 'Tool', icon: Wrench, tone: 'text-olympus-green border-olympus-green/30 bg-olympus-green/10' },
};
const KIND_FILTERS: Array<{ id: 'all' | RadarKind; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'mcp', label: 'MCPs' },
  { id: 'skill', label: 'Skills' },
  { id: 'agent', label: 'Agents' },
  { id: 'tool', label: 'Tools' },
];

function compactStars(n: number | null | undefined): string {
  if (typeof n !== 'number') return '—';
  try { return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n); }
  catch { return String(n); }
}
function shortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  try { return new Date(iso).toISOString().slice(0, 10); } catch { return '—'; }
}

export default function CommunityRadar() {
  const setLeftPane = useOlympus((s) => s.setLeftPane);
  const [data, setData] = useState<RadarPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState<'all' | RadarKind>('all');
  const [query, setQuery] = useState('');
  const [picks, setPicks] = useState<string[]>([]);
  const [picksOnly, setPicksOnly] = useState(false);
  const [busyAdd, setBusyAdd] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [added, setAdded] = useState<Record<string, 'ok' | string>>({});

  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(PICKS_KEY) || '[]');
      if (Array.isArray(raw)) setPicks(raw.filter((x) => typeof x === 'string'));
    } catch { /* private mode */ }
  }, []);

  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true); else setLoading(true);
    setError(null);
    try {
      const r = await fetch(`/api/olympus/community/radar${refresh ? '?refresh=1' : ''}`, { cache: 'no-store' });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      setData(d as RadarPayload);
    } catch (e: any) {
      setError(e?.message || 'radar unavailable');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { void load(false); }, [load]);

  const togglePick = (id: string) => {
    setPicks((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try { localStorage.setItem(PICKS_KEY, JSON.stringify(next)); } catch { /* private */ }
      return next;
    });
  };

  const copyHint = async (entry: RadarEntry) => {
    if (!entry.hint) return;
    try {
      await navigator.clipboard.writeText(entry.hint);
      setCopied(entry.id);
      toast.success(`Copied setup for ${entry.name}`);
      setTimeout(() => setCopied((cur) => (cur === entry.id ? null : cur)), 1600);
    } catch {
      toast.error('Clipboard unavailable');
    }
  };

  const addMcp = async (entry: RadarEntry) => {
    if (!entry.mcp) return;
    setBusyAdd(entry.id);
    try {
      const body: Record<string, unknown> = { name: entry.mcp.name, type: entry.mcp.type };
      if (entry.mcp.command) body.command = entry.mcp.command;
      if (entry.mcp.url) body.url = entry.mcp.url;
      if (entry.mcp.headers) body.headers = entry.mcp.headers;
      if (entry.mcp.environment) body.environment = entry.mcp.environment;
      const r = await fetch('/api/olympus/mcp/add', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      setAdded((prev) => ({ ...prev, [entry.id]: 'ok' }));
      setData((prev) => prev ? { ...prev, entries: prev.entries.map((e) => e.id === entry.id ? { ...e, installedNow: true } : e) } : prev);
      toast.success(`${entry.name} added — restart the session to load it`);
    } catch (e: any) {
      const msg = String(e?.message || 'could not add');
      setAdded((prev) => ({ ...prev, [entry.id]: msg }));
      toast.error(msg);
    } finally { setBusyAdd(null); }
  };

  const entries = data?.entries ?? [];
  const counts = useMemo(() => {
    const out: Record<string, number> = { all: entries.length, mcp: 0, skill: 0, agent: 0, tool: 0 };
    for (const e of entries) out[e.kind] = (out[e.kind] || 0) + 1;
    return out;
  }, [entries]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((e) => {
      if (kind !== 'all' && e.kind !== kind) return false;
      if (picksOnly && !picks.includes(e.id)) return false;
      if (!q) return true;
      return `${e.name} ${e.description} ${e.fit} ${e.category} ${e.maintainer} ${e.repo} ${(e.tags || []).join(' ')}`.toLowerCase().includes(q);
    });
  }, [entries, kind, query, picksOnly, picks]);

  const liveAt = data?.live?.fetchedAt ? new Date(data.live.fetchedAt).toLocaleString() : null;

  return (
    <section className="mt-3 rounded-xl border border-olympus-gold/15 bg-olympus-card/30 p-3" data-community-radar>
      <div className="flex flex-wrap items-center gap-2">
        <Sparkles size={14} className="text-olympus-gold" />
        <h2 className="text-[12px] font-semibold text-olympus-text">Weekly radar</h2>
        <span className="rounded bg-olympus-gold/10 px-1.5 py-0.5 text-[8px] font-mono uppercase tracking-wide text-olympus-gold ring-1 ring-olympus-gold/20">community · MCPs · skills · agents · tools</span>
        <span className="ml-auto flex items-center gap-1.5 text-[8.5px] font-mono text-olympus-text-dim" data-radar-live>
          <span className={cn('h-1.5 w-1.5 rounded-full', data?.live?.fetchedAt ? 'bg-olympus-green' : 'bg-olympus-amber-soft')} />
          {data ? `${data.week} · ${data.live?.fetchedAt ? `live GitHub · ${liveAt}` : `snapshot ${data.updatedAt}`}` : 'loading…'}
        </span>
        <button
          type="button"
          onClick={() => void load(true)}
          disabled={refreshing || loading}
          data-radar-refresh
          aria-label="Refresh live GitHub metadata"
          data-tip="Refresh stars, last push and license from GitHub (cached for 6h)"
          className="flex items-center gap-1 rounded-md border border-olympus-gold/20 bg-olympus-bg/40 px-2 py-1 text-[8.5px] font-mono text-olympus-text-dim hover:border-olympus-gold/40 hover:text-olympus-gold disabled:opacity-40"
        >
          <RefreshCw size={10} className={refreshing ? 'animate-spin' : ''} /> refresh
        </button>
      </div>
      <p className="mt-1.5 text-[9.5px] font-mono leading-relaxed text-olympus-text-dim">
        {data?.note || 'Curated weekly picks from the community: MCPs, skills, agents (demigods) and OpenCode tools — every card links to GitHub, and supported MCPs add straight to your arsenal.'}
      </p>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Radar kinds">
          {KIND_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={kind === f.id}
              data-radar-filter={f.id}
              onClick={() => setKind(f.id)}
              className={cn(
                'rounded-md border px-2 py-1 text-[9px] font-mono transition-colors',
                kind === f.id
                  ? 'border-olympus-gold/50 bg-olympus-gold/10 text-olympus-gold'
                  : 'border-olympus-gold/10 text-olympus-text-dim hover:border-olympus-gold/30 hover:text-olympus-text',
              )}
            >
              {f.label} <span className="opacity-60">{counts[f.id] ?? 0}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setPicksOnly((v) => !v)}
          aria-pressed={picksOnly}
          data-radar-picks
          className={cn(
            'flex items-center gap-1 rounded-md border px-2 py-1 text-[9px] font-mono transition-colors',
            picksOnly ? 'border-olympus-cyan/50 bg-olympus-cyan/10 text-olympus-cyan' : 'border-olympus-gold/10 text-olympus-text-dim hover:text-olympus-cyan',
          )}
        >
          <BookmarkCheck size={10} /> my picks <span className="opacity-60">{picks.length}</span>
        </button>
        <div className="relative ml-auto">
          <Search size={11} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-olympus-text-dim" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="search the radar — browser, security, memory…"
            aria-label="Search the community radar"
            data-radar-search
            className="h-7 w-64 max-w-full rounded-md border border-olympus-gold/15 bg-olympus-bg pl-6 pr-2 text-[9.5px] font-mono text-olympus-text outline-none placeholder:text-olympus-text-dim focus:border-olympus-gold/45"
          />
        </div>
      </div>

      {loading && (
        <div className="mt-3 flex items-center gap-2 text-[10px] font-mono text-olympus-text-dim" data-radar-loading>
          <Loader2 size={12} className="animate-spin text-olympus-gold" /> reading the weekly radar…
        </div>
      )}
      {error && (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-olympus-red/25 bg-olympus-red/5 px-2.5 py-2 text-[9.5px] font-mono text-olympus-red">
          {error}
          <button type="button" onClick={() => void load(false)} className="ml-auto underline">retry</button>
        </div>
      )}
      {!loading && !error && filtered.length === 0 && (
        <p className="mt-3 text-[10px] font-mono text-olympus-text-dim">
          {picksOnly && picks.length === 0 ? 'No picks yet — bookmark a card to keep it here.' : 'Nothing matches this filter.'}
        </p>
      )}

      {!loading && !error && filtered.length > 0 && (
        <div className="mt-2.5 grid gap-2 sm:grid-cols-2 xl:grid-cols-3" data-radar-list>
          {filtered.map((entry) => {
            const meta = KIND_META[entry.kind];
            const Icon = meta.icon;
            const picked = picks.includes(entry.id);
            const busy = busyAdd === entry.id;
            const addNote = added[entry.id];
            const canAdd = Boolean(entry.mcp && !entry.installedNow && !addNote);
            return (
              <article
                key={entry.id}
                data-radar-entry={entry.id}
                data-radar-kind={entry.kind}
                className="flex min-w-0 flex-col rounded-lg border border-olympus-gold/10 bg-olympus-bg/40 p-2.5 transition-colors hover:border-olympus-gold/25"
              >
                <div className="flex items-start gap-1.5">
                  <span className={cn('mt-0.5 flex shrink-0 items-center gap-1 rounded border px-1 py-0.5 text-[7.5px] font-mono uppercase', meta.tone)}>
                    <Icon size={9} /> {meta.label}
                  </span>
                  <h3 className="min-w-0 flex-1 truncate text-[10.5px] font-semibold text-olympus-text">{entry.name}</h3>
                  {entry.installedNow && (
                    <span className="flex shrink-0 items-center gap-0.5 rounded bg-olympus-green/10 px-1 py-0.5 text-[7.5px] font-mono uppercase text-olympus-green ring-1 ring-olympus-green/25" data-radar-installed>
                      <Check size={8} /> in arsenal
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => togglePick(entry.id)}
                    aria-label={picked ? `Remove ${entry.name} from my picks` : `Save ${entry.name} to my picks`}
                    aria-pressed={picked}
                    data-radar-pick={entry.id}
                    className={cn('shrink-0 rounded p-0.5 transition-colors', picked ? 'text-olympus-cyan' : 'text-olympus-text-dim/70 hover:text-olympus-cyan')}
                  >
                    {picked ? <BookmarkCheck size={12} /> : <Bookmark size={12} />}
                  </button>
                </div>
                <p className="mt-1.5 text-[9px] leading-relaxed text-olympus-text-dim">{entry.description}</p>
                <p className="mt-1 text-[8.5px] leading-relaxed text-olympus-cyan/90"><span className="font-mono uppercase text-olympus-text-dim">fit</span> · {entry.fit}</p>
                {entry.risk && (
                  <p className="mt-1 text-[8px] leading-relaxed text-olympus-amber-soft/90"><span className="font-mono uppercase">note</span> · {entry.risk}</p>
                )}
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[8px] font-mono text-olympus-text-dim">
                  <a
                    href={entry.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-radar-repo={entry.id}
                    className="inline-flex min-w-0 items-center gap-1 text-olympus-gold hover:underline"
                  >
                    <Code2 size={9} /> <span className="truncate">{entry.repo}</span> <ExternalLink size={8} className="shrink-0" />
                  </a>
                  <span className="inline-flex items-center gap-0.5"><Star size={8} /> {compactStars(entry.snapshot?.stars)}</span>
                  {entry.snapshot?.license && <span>{entry.snapshot.license}</span>}
                  <span data-tip={entry.snapshot?.pushedAt ? `Last push: ${entry.snapshot.pushedAt}` : undefined}>pushed {shortDate(entry.snapshot?.pushedAt)}</span>
                  {entry.live && <span className="text-olympus-green">live</span>}
                  {entry.snapshot?.archived && <span className="text-olympus-red">archived</span>}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1 border-t border-olympus-gold/10 pt-1.5">
                  {canAdd && (
                    <button
                      type="button"
                      onClick={() => void addMcp(entry)}
                      disabled={busy}
                      data-radar-add={entry.id}
                      className="flex items-center gap-1 rounded border border-olympus-gold/35 bg-olympus-gold/10 px-1.5 py-1 text-[8px] font-mono text-olympus-gold hover:bg-olympus-gold/20 disabled:opacity-40"
                    >
                      {busy ? <Loader2 size={9} className="animate-spin" /> : <Plug size={9} />} {busy ? 'adding…' : 'Add MCP'}
                    </button>
                  )}
                  {addNote && addNote !== 'ok' && (
                    <span className="text-[8px] font-mono text-olympus-red" data-radar-add-note={entry.id}>{addNote}</span>
                  )}
                  {entry.hint && (
                    <button
                      type="button"
                      onClick={() => void copyHint(entry)}
                      data-radar-copy={entry.id}
                      data-tip={entry.hint}
                      className="flex items-center gap-1 rounded border border-olympus-gold/15 px-1.5 py-1 text-[8px] font-mono text-olympus-text-dim hover:border-olympus-gold/35 hover:text-olympus-text"
                    >
                      {copied === entry.id ? <Check size={9} className="text-olympus-green" /> : <Copy size={9} />} copy setup
                    </button>
                  )}
                  {entry.kind === 'mcp' && (
                    <button type="button" onClick={() => setLeftPane('mcp-config' as any)} className="ml-auto rounded px-1 py-1 text-[8px] font-mono text-olympus-text-dim hover:text-olympus-gold">
                      MCP config →
                    </button>
                  )}
                  {(entry.kind === 'skill' || entry.kind === 'agent') && (
                    <button type="button" onClick={() => setLeftPane('skills' as any)} className="ml-auto rounded px-1 py-1 text-[8px] font-mono text-olympus-text-dim hover:text-olympus-gold">
                      {entry.kind === 'skill' ? 'Skills & Demigods →' : 'Demigods →'}
                    </button>
                  )}
                  {entry.tags && entry.tags.length > 0 && entry.kind === 'tool' && (
                    <span className="ml-auto truncate text-[7.5px] font-mono text-olympus-text-dim/70">{entry.tags.slice(0, 3).join(' · ')}</span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
