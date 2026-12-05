/**
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 *
 * v0.0.34 — the Projects folder follows the theme and every row opens a
 * PROFILE. The old version hardcoded #D4A574/#B8B8B8/#8B8B8B, so the folder
 * stayed gold while the user's palette changed; it also hid the stacks in a
 * hover tooltip. Now the list carries description + stack chips + last
 * activity inline, and clicking a project opens ProjectProfileCard.
 */

'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FolderPlus, Folder, ChevronDown, Layers, Upload, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useOlympus, type ProjectNote } from '@/lib/olympus-store';
import ProjectProfileCard from './project-profile-card';
import { useLanguage, t } from '@/lib/i18n';
import { toast } from 'sonner';
import { StackShelf } from './stack-icon';

const STACK_LABELS: Record<string, string> = { react: 'React', next: 'Next.js', vue: 'Vue', svelte: 'Svelte', node: 'Node.js', bun: 'Bun', python: 'Python', rust: 'Rust', go: 'Go', typescript: 'TS', javascript: 'JS', tailwind: 'Tailwind', postgres: 'Postgres', mongodb: 'MongoDB', redis: 'Redis', docker: 'Docker', kubernetes: 'K8s', vercel: 'Vercel', aws: 'AWS', gcp: 'GCP', azure: 'Azure' };

function timeAgo(iso: string): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return '';
  const mins = Math.max(0, Math.round((Date.now() - then) / 60000));
  if (mins < 1) return 'now';
  if (mins < 60) return `${mins}m`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

export default function ProjectSwitcher() {
  const language = useLanguage();
  const projects = useOlympus((s) => s.availableProjects);
  const activeProject = useOlympus((s) => s.activeProject);
  const lastProject = useOlympus((s) => s.lastProject);
  const setActiveProject = useOlympus((s) => s.setActiveProject);
  const refreshProjects = useOlympus((s) => s.refreshProjects);
  const setNewProjectDialogOpen = useOlympus((s) => s.setNewProjectDialogOpen);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [profileSlug, setProfileSlug] = useState<string | null>(null);
  // v0.0.48 — import a project passport as a new lane.
  const importRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const importPassport = async (file: File) => {
    setImporting(true);
    try {
      const passport = JSON.parse(await file.text());
      const r = await fetch('/api/olympus/projects/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(passport),
      });
      const d = await r.json();
      if (d?.ok) {
        toast.success(`imported ${d.slug} — its identity and design memory are ready`);
        await refreshProjects();
        setDropdownOpen(false);
        setProfileSlug(d.slug);
      } else {
        toast.error(d?.error || 'import failed');
      }
    } catch (e: any) {
      toast.error(e?.message || 'invalid passport file');
    } finally { setImporting(false); }
  };
  const dropdownRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => { refreshProjects(); }, [refreshProjects]);
  useEffect(() => {
    function h(e: MouseEvent) {
      const target = e.target as Node;
      if (dropdownRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setDropdownOpen(false);
    }
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  // v0.0.38 — the FOLDER is the name. A project called “AIME” in the note is
  // `aime` here, exactly like its directory; no mixed-case aliases.
  const displayName = (p: ProjectNote | null | undefined): string => {
    if (!p) return t('project.noProject', language);
    return String(p.slug || p.name || '').trim().toLowerCase();
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        ref={buttonRef}
        onClick={() => {
          const next = !dropdownOpen;
          setDropdownOpen(next);
          if (next) {
            const r = buttonRef.current?.getBoundingClientRect();
            if (r) setMenuPos({ top: r.bottom + 4, left: Math.max(8, Math.min(r.left, window.innerWidth - 400)) });
          }
        }}
        aria-label={t('project.switch', language)}
        aria-expanded={dropdownOpen}
        className="flex items-center gap-1.5 px-2 py-0.5 rounded hover:bg-olympus-gold/10 transition-colors group"
      >
        <Folder size={11} className="text-olympus-gold" />
        <span className="text-olympus-gold font-semibold max-w-[120px] truncate">{displayName(activeProject)}</span>
        <ChevronDown size={10} className={cn('text-olympus-text-dim transition-transform', dropdownOpen && 'rotate-180')} />
      </button>

      {dropdownOpen && menuPos && typeof document !== 'undefined' && createPortal(
        <div ref={menuRef} className="fixed w-96 max-w-[calc(100vw-1rem)] bg-olympus-panel border border-olympus-gold/20 rounded-lg shadow-2xl z-[220] overflow-hidden" style={{ top: menuPos.top, left: menuPos.left }}>
          <div className="px-3 py-2 border-b border-olympus-gold/10 flex items-center justify-between">
            <span className="text-[10px] font-mono text-olympus-text-dim uppercase tracking-wide">
              {t('projects.title', language)} <span className="text-olympus-gold/70">· {projects.length}</span>
            </span>
            <button
              onClick={() => { setNewProjectDialogOpen(true); setDropdownOpen(false); }}
              className="flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded bg-olympus-gold/15 text-olympus-gold ring-1 ring-olympus-gold/30 hover:bg-olympus-gold/25 transition-colors"
            >
              <FolderPlus size={10} /> {t('projects.new', language)}
            </button>
          </div>

          <div className="max-h-[22rem] overflow-y-auto custom-scroll">
            {!activeProject && lastProject && (
              <button
                onClick={() => { setActiveProject(lastProject); setDropdownOpen(false); }}
                className="w-full text-left px-3 py-2 transition-colors border-b border-olympus-gold/10 bg-olympus-gold/5 hover:bg-olympus-gold/10"
              >
                <div className="text-[10px] font-mono text-olympus-text-dim uppercase tracking-wide">{t('project.continue', language)}</div>
                <div className="flex items-center gap-1.5 mt-0.5 text-[11px] font-mono text-olympus-gold">
                  <Folder size={11} />
                  <span className="truncate">{displayName(lastProject)}</span>
                  <span className="ml-auto text-[9px] text-olympus-text-dim">{t('project.lastProject', language)}</span>
                </div>
              </button>
            )}
            {projects.length === 0 ? (
              <div className="px-3 py-6 text-center text-[11px] font-mono text-olympus-text-dim">
                {t('projects.noProjects', language)}<br />{t('projects.noProjectsHint', language)}
              </div>
            ) : projects.map((p) => {
              const active = activeProject?.slug === p.slug;
              return (
                <button
                  key={p.slug}
                  onClick={() => { setProfileSlug(p.slug); setDropdownOpen(false); }}
                  className={cn(
                    'w-full text-left px-3 py-2 transition-colors border-b border-olympus-gold/5 last:border-0',
                    active ? 'bg-olympus-gold/10 hover:bg-olympus-gold/15' : 'hover:bg-olympus-gold/5',
                  )}
                >
                  <div className="flex items-center gap-2">
                    <Folder size={12} className={active ? 'text-olympus-gold' : 'text-olympus-text-dim'} />
                    <span className={cn('text-[11px] font-mono font-semibold flex-1 truncate', active ? 'text-olympus-gold' : 'text-olympus-text')}>
                      {displayName(p)}
                    </span>
                    {p.brief && p.brief.total > 0 && (
                      <span
                        className={cn(
                          'text-[8px] font-mono uppercase tracking-wide px-1 py-0.5 rounded ring-1',
                          p.brief.status === 'running' ? 'text-olympus-gold ring-olympus-gold/30 bg-olympus-gold/10'
                            : p.brief.status === 'parked' ? 'text-olympus-red ring-olympus-red/30 bg-olympus-red/10'
                              : p.brief.status === 'done' ? 'text-olympus-green ring-olympus-green/30 bg-olympus-green/10'
                                : 'text-olympus-text-dim ring-olympus-gold/15',
                        )}
                        data-tip={`${p.brief.completed}/${p.brief.total} hops · ${p.brief.status}`}
                      >
                        {p.brief.completed}/{p.brief.total}
                      </span>
                    )}
                    {active && <span className="text-[8px] font-mono uppercase tracking-wide text-olympus-green">{t('common.active', language)}</span>}
                    <span className="text-[8px] font-mono text-olympus-text-dim/70" data-tip={new Date(p.last_active).toLocaleString()}>{timeAgo(p.last_active)}</span>
                  </div>
                  <div className="text-[10px] font-mono text-olympus-text-dim truncate mt-0.5 ml-5">
                    {p.description || t('common.noDescription', language)}
                  </div>
                  {p.stacks.length > 0 && (
                    <div className="flex items-center gap-1.5 mt-1.5 ml-5 flex-wrap">
                      <Layers size={8} className="text-olympus-gold/70 shrink-0" />
                      <StackShelf stacks={p.stacks} size={14} max={32} />
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          <div className="px-3 py-1.5 border-t border-olympus-gold/10 flex items-center gap-2">
            <span className="text-[9px] font-mono text-olympus-text-dim flex-1 truncate">{t('projects.hint', language)}</span>
            <input
              ref={importRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void importPassport(f); e.target.value = ''; }}
            />
            <button
              onClick={() => importRef.current?.click()}
              disabled={importing}
              data-tip="Import a project passport (.json) as a new lane"
              className="flex items-center gap-1 text-[9px] font-mono px-1.5 py-0.5 rounded border border-olympus-gold/20 text-olympus-text-dim hover:text-olympus-gold disabled:opacity-50 shrink-0"
            >
              {importing ? <Loader2 size={9} className="animate-spin" /> : <Upload size={9} />} import
            </button>
          </div>
        </div>,
        document.body
      )}

      {profileSlug && <ProjectProfileCard slug={profileSlug} initial={projects.find((p) => p.slug === profileSlug) ?? null} onClose={() => setProfileSlug(null)} />}
    </div>
  );
}
