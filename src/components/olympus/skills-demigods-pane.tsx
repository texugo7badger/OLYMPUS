/**
 * skills-demigods-pane.tsx — v0.2.1: Skills & Demigods workspace.
 *
 * Two tabs:
 *   - Skills: verify every skill on disk, read its SKILL.md, and author a new
 *     one (quality-gated: provenance + websearch evidence URLs mandatory).
 *   - Demigods: verify every demigod prompt per god, read the full prompt and
 *     author a new demigod (same evidence + quality gates). After creation the
 *     registry is synced so the dispatch graph sees it immediately.
 *
 * Apollo (and any god) can also author entries with the olympus-skill-author
 * and olympus-demigod-author tools; both require websearch sources.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, Bot, Check, Loader2, Plus, RefreshCw, Search, ShieldCheck, X } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

type SkillRow = { name: string; description: string; dir: string; nested?: string; provenance?: string; evidence?: string[] };
type DemigodRow = { god: string; agent: string; file: string; title: string; task: string; grounded: string | null; evidence: string[]; bytes: number; updatedAt: string };
const GODS = ['apollo', 'atlas', 'artemis', 'athena', 'dionysus', 'hephaestus', 'hermes', 'persephone', 'prometheus', 'callimachus'];

const inputCls = 'h-8 w-full rounded-md border border-olympus-gold/20 bg-olympus-bg px-2 text-[10px] font-mono text-olympus-text outline-none placeholder:text-olympus-text-dim focus:border-olympus-gold/50';

export default function SkillsDemigodsPane() {
  const [tab, setTab] = useState<'skills' | 'demigods'>('skills');
  const [skills, setSkills] = useState<SkillRow[]>([]);
  const [demigods, setDemigods] = useState<DemigodRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [selectedSkill, setSelectedSkill] = useState<SkillRow | null>(null);
  const [skillBody, setSkillBody] = useState('');
  const [selectedDemigod, setSelectedDemigod] = useState<DemigodRow | null>(null);
  const [demigodBody, setDemigodBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  // skill form
  const [sName, setSName] = useState('');
  const [sDesc, setSDesc] = useState('');
  const [sBody, setSBody] = useState('');
  const [sProv, setSProv] = useState('');
  const [sEv, setSEv] = useState('');
  // demigod form
  const [dGod, setDGod] = useState('apollo');
  const [dAgent, setDAgent] = useState('');
  const [dTitle, setDTitle] = useState('');
  const [dTask, setDTask] = useState('');
  const [dPrompt, setDPrompt] = useState('');
  const [dProv, setDProv] = useState('');
  const [dEv, setDEv] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [sr, dr] = await Promise.all([
        fetch('/api/olympus/skills', { cache: 'no-store' }),
        fetch('/api/olympus/demigods', { cache: 'no-store' }),
      ]);
      if (sr.ok) { const d = await sr.json(); if (d?.ok) setSkills(d.skills || []); }
      if (dr.ok) { const d = await dr.json(); if (d?.ok) setDemigods(d.demigods || []); }
    } catch { /* offline */ }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const filteredSkills = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return needle ? skills.filter((s) => `${s.name} ${s.description} ${s.dir}`.toLowerCase().includes(needle)) : skills;
  }, [skills, q]);
  const filteredDemigods = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return needle ? demigods.filter((d) => `${d.god} ${d.agent} ${d.title} ${d.task}`.toLowerCase().includes(needle)) : demigods;
  }, [demigods, q]);

  const openSkill = async (row: SkillRow) => {
    setSelectedSkill(row); setSkillBody('');
    try {
      const nested = row.dir.includes('/');
      const [name, sub] = row.dir.split('/');
      const r = await fetch(`/api/olympus/skill?name=${encodeURIComponent(name)}${nested && sub ? `&sub=${encodeURIComponent(sub)}` : ''}`, { cache: 'no-store' });
      const d = await r.json().catch(() => ({}));
      setSkillBody(String(d?.content || d?.error || ''));
    } catch { setSkillBody('Could not load the skill.'); }
  };

  const openDemigod = async (row: DemigodRow) => {
    setSelectedDemigod(row); setDemigodBody('');
    try {
      const r = await fetch(`/api/olympus/demigods?god=${encodeURIComponent(row.god)}&agent=${encodeURIComponent(row.agent)}`, { cache: 'no-store' });
      const d = await r.json().catch(() => ({}));
      setDemigodBody(String(d?.content || d?.error || ''));
    } catch { setDemigodBody('Could not load the demigod prompt.'); }
  };

  const submitSkill = async () => {
    setBusy(true);
    try {
      const r = await fetch('/api/olympus/skills', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: sName.trim().toLowerCase(), description: sDesc.trim(), body: sBody.trim(), provenance: sProv.trim(), evidence: sEv.split(/\s+/).filter(Boolean) }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      toast.success(`Skill ${d.created} created`);
      setSName(''); setSDesc(''); setSBody(''); setSProv(''); setSEv(''); setCreateOpen(false);
      await load();
    } catch (e: any) { toast.error(e?.message || 'Could not create skill'); }
    finally { setBusy(false); }
  };

  const submitDemigod = async () => {
    setBusy(true);
    try {
      const r = await fetch('/api/olympus/demigods', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ god: dGod, agent: dAgent.trim().toLowerCase(), title: dTitle.trim(), task: dTask.trim(), prompt: dPrompt.trim(), provenance: dProv.trim(), evidence: dEv.split(/\s+/).filter(Boolean) }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      await fetch('/api/olympus/demigods/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ applyToOpencodeJson: false }) }).catch(() => null);
      toast.success(`Demigod ${d.created?.god}/${d.created?.agent} created and synced`);
      setDAgent(''); setDTitle(''); setDTask(''); setDPrompt(''); setDProv(''); setDEv(''); setCreateOpen(false);
      await load();
    } catch (e: any) { toast.error(e?.message || 'Could not create demigod'); }
    finally { setBusy(false); }
  };

  const detail = tab === 'skills' ? selectedSkill : selectedDemigod;
  return (
    <div className="flex h-full min-h-0 w-full flex-col" data-skills-demigods-pane>
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-olympus-gold/10 px-3 py-2">
        {tab === 'skills' ? <BookOpen size={15} className="text-olympus-gold" /> : <Bot size={15} className="text-olympus-gold" />}
        <h1 className="text-[12px] font-semibold text-olympus-gold">{tab === 'skills' ? 'Skills' : 'Demigods'}</h1>
        <div className="flex items-center gap-0.5 rounded border border-olympus-gold/15 p-0.5" role="tablist" aria-label="Skills and demigods">
          {(['skills', 'demigods'] as const).map((id) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-skills-tab={id}
              onClick={() => { setTab(id); setQ(''); setCreateOpen(false); }}
              className={cn('rounded px-2 py-0.5 text-[9px] font-mono uppercase', tab === id ? 'bg-olympus-gold/15 text-olympus-gold' : 'text-olympus-text-dim hover:text-olympus-text')}>
              {id} <span className="opacity-60">{id === 'skills' ? skills.length : demigods.length}</span>
            </button>
          ))}
        </div>
        <div className="relative ml-auto">
          <Search size={11} className="pointer-events-none absolute start-2 top-1/2 -translate-y-1/2 text-olympus-text-dim" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${tab}…`} aria-label={`Search ${tab}`}
            className="h-7 w-40 rounded-md border border-olympus-gold/15 bg-olympus-bg ps-6 pe-2 text-[10px] font-mono text-olympus-text outline-none placeholder:text-olympus-text-dim focus:border-olympus-gold/40 sm:w-56" />
        </div>
        <button type="button" onClick={() => { setCreateOpen((v) => !v); }} data-author-new
          className="flex items-center gap-1 rounded-md border border-olympus-gold/30 bg-olympus-gold/10 px-2 py-1 text-[9px] font-mono text-olympus-gold hover:bg-olympus-gold/20">
          {createOpen ? <X size={10} /> : <Plus size={10} />} {createOpen ? 'close' : (tab === 'skills' ? 'new skill' : 'new demigod')}
        </button>
        <button type="button" onClick={() => void load()} aria-label="Refresh" className="rounded p-1 text-olympus-text-dim hover:text-olympus-gold"><RefreshCw size={11} className={loading ? 'animate-spin' : ''} /></button>
      </header>

      <div className="flex min-h-0 flex-1">
        <div className="min-h-0 w-full overflow-y-auto border-e border-olympus-gold/10 sm:w-[46%]">
          {createOpen && tab === 'skills' && (
            <div className="space-y-1.5 border-b border-olympus-gold/10 bg-olympus-card/40 p-3" data-skill-author-form>
              <div className="text-[10px] font-mono text-olympus-gold">New skill · evidence required</div>
              <input value={sName} onChange={(e) => setSName(e.target.value)} placeholder="name (kebab-case)" className={inputCls} />
              <input value={sDesc} onChange={(e) => setSDesc(e.target.value)} placeholder="one-line description (12-320 chars)" className={inputCls} />
              <textarea value={sBody} onChange={(e) => setSBody(e.target.value)} rows={5} placeholder="Markdown body (>=120 chars, >=2 headings: When to use / Procedure / Quality gates)" className="w-full rounded-md border border-olympus-gold/20 bg-olympus-bg p-2 text-[10px] font-mono text-olympus-text outline-none placeholder:text-olympus-text-dim" />
              <input value={sProv} onChange={(e) => setSProv(e.target.value)} placeholder="provenance https:// source URL" className={inputCls} />
              <input value={sEv} onChange={(e) => setSEv(e.target.value)} placeholder="websearch evidence https:// URLs (space separated)" className={inputCls} />
              <button type="button" disabled={busy} onClick={() => void submitSkill()} className="flex items-center gap-1 rounded-md bg-olympus-gold/15 px-2.5 py-1 text-[10px] font-mono text-olympus-gold ring-1 ring-olympus-gold/30 disabled:opacity-40">
                {busy ? <Loader2 size={10} className="animate-spin" /> : <ShieldCheck size={10} />} create skill
              </button>
            </div>
          )}
          {createOpen && tab === 'demigods' && (
            <div className="space-y-1.5 border-b border-olympus-gold/10 bg-olympus-card/40 p-3" data-demigod-author-form>
              <div className="text-[10px] font-mono text-olympus-gold">New demigod · evidence required</div>
              <div className="flex gap-1.5">
                <select value={dGod} onChange={(e) => setDGod(e.target.value)} aria-label="Parent god" className={cn(inputCls, 'w-32')}>
                  {GODS.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
                <input value={dAgent} onChange={(e) => setDAgent(e.target.value)} placeholder="agent (kebab-case)" className={inputCls} />
              </div>
              <input value={dTitle} onChange={(e) => setDTitle(e.target.value)} placeholder="title (e.g. Websearch Fact-Checker)" className={inputCls} />
              <input value={dTask} onChange={(e) => setDTask(e.target.value)} placeholder="task this demigod handles" className={inputCls} />
              <textarea value={dPrompt} onChange={(e) => setDPrompt(e.target.value)} rows={6} placeholder="Prompt (>=200 chars) with '## Identity', '## Specialty', '## Quality Gates' sections" className="w-full rounded-md border border-olympus-gold/20 bg-olympus-bg p-2 text-[10px] font-mono text-olympus-text outline-none placeholder:text-olympus-text-dim" />
              <input value={dProv} onChange={(e) => setDProv(e.target.value)} placeholder="provenance https:// source URL" className={inputCls} />
              <input value={dEv} onChange={(e) => setDEv(e.target.value)} placeholder="websearch evidence https:// URLs (space separated)" className={inputCls} />
              <button type="button" disabled={busy} onClick={() => void submitDemigod()} className="flex items-center gap-1 rounded-md bg-olympus-gold/15 px-2.5 py-1 text-[10px] font-mono text-olympus-gold ring-1 ring-olympus-gold/30 disabled:opacity-40">
                {busy ? <Loader2 size={10} className="animate-spin" /> : <ShieldCheck size={10} />} create demigod + sync
              </button>
            </div>
          )}
          {loading && skills.length === 0 && demigods.length === 0 && <p className="p-3 text-[10px] font-mono text-olympus-text-dim">loading…</p>}
          {tab === 'skills' && filteredSkills.map((row) => (
            <button key={row.dir} type="button" onClick={() => void openSkill(row)} data-skill-row={row.name}
              className={cn('block w-full border-b border-olympus-gold/5 px-3 py-2 text-left transition-colors hover:bg-olympus-gold/5', selectedSkill?.dir === row.dir && 'bg-olympus-gold/10 ring-1 ring-inset ring-olympus-gold/30')}>
              <span className="flex items-center gap-1.5">
                <span className="truncate text-[11px] font-mono text-olympus-text">{row.name}</span>
                {row.provenance && <span className="ml-auto shrink-0 rounded bg-olympus-green/10 px-1 text-[7px] font-mono uppercase text-olympus-green">grounded</span>}
              </span>
              {row.description && <span className="mt-0.5 line-clamp-2 block text-[9px] text-olympus-text-dim">{row.description}</span>}
            </button>
          ))}
          {tab === 'demigods' && filteredDemigods.map((row) => (
            <button key={`${row.god}/${row.agent}`} type="button" onClick={() => void openDemigod(row)} data-demigod-row={`${row.god}/${row.agent}`}
              className={cn('block w-full border-b border-olympus-gold/5 px-3 py-2 text-left transition-colors hover:bg-olympus-gold/5', selectedDemigod?.file === row.file && 'bg-olympus-gold/10 ring-1 ring-inset ring-olympus-gold/30')}>
              <span className="flex items-center gap-1.5">
                <span className="rounded bg-olympus-gold/10 px-1 text-[8px] font-mono uppercase text-olympus-gold">{row.god}</span>
                <span className="truncate text-[11px] font-mono text-olympus-text">{row.agent}</span>
                {row.grounded && <Check size={9} className="ml-auto shrink-0 text-olympus-green" />}
              </span>
              <span className="mt-0.5 line-clamp-1 block text-[9px] text-olympus-text-dim">{row.title}{row.task ? ` · ${row.task}` : ''}</span>
            </button>
          ))}
          {!loading && tab === 'skills' && filteredSkills.length === 0 && <p className="p-3 text-[10px] font-mono text-olympus-text-dim">No skills found.</p>}
          {!loading && tab === 'demigods' && filteredDemigods.length === 0 && <p className="p-3 text-[10px] font-mono text-olympus-text-dim">No demigods found.</p>}
        </div>
        <div className="hidden min-h-0 w-[54%] overflow-auto p-3 sm:block">
          {!detail && (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
              <BookOpen size={20} className="text-olympus-gold/50" />
              <p className="max-w-sm text-[10px] font-mono leading-relaxed text-olympus-text-dim">
                Verify every {tab === 'skills' ? 'skill' : 'demigod'} on disk. New entries need a provenance URL and at least one websearch evidence URL — Apollo can also author them with the same evidence gate.
              </p>
            </div>
          )}
          {tab === 'skills' && selectedSkill && (
            <div>
              <div className="mb-2 flex items-center gap-2">
                <BookOpen size={12} className="text-olympus-gold" />
                <span className="text-[11px] font-mono font-semibold text-olympus-gold">{selectedSkill.name}</span>
                {selectedSkill.provenance && <a href={selectedSkill.provenance} target="_blank" rel="noreferrer noopener" className="ml-auto text-[9px] font-mono text-olympus-cyan hover:underline">source ↗</a>}
              </div>
              <pre className="whitespace-pre-wrap break-words font-mono text-[10px] leading-relaxed text-olympus-text-dim">{skillBody}</pre>
            </div>
          )}
          {tab === 'demigods' && selectedDemigod && (
            <div>
              <div className="mb-2 flex items-center gap-2">
                <Bot size={12} className="text-olympus-gold" />
                <span className="text-[11px] font-mono font-semibold text-olympus-gold">{selectedDemigod.god} / {selectedDemigod.agent}</span>
                {selectedDemigod.grounded && <a href={selectedDemigod.grounded} target="_blank" rel="noreferrer noopener" className="ml-auto text-[9px] font-mono text-olympus-cyan hover:underline">source ↗</a>}
              </div>
              <pre className="whitespace-pre-wrap break-words font-mono text-[10px] leading-relaxed text-olympus-text-dim">{demigodBody}</pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
