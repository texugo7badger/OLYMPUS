'use client';

/**
 * campaign-report-card.tsx — v0.1.21: the GLM-style walk report.
 *
 * The overnight digest says which hops finished; this card says WHICH FILES
 * changed and opens the user's editor on the exact path (Zed on this
 * machine). Added/Modified/Deleted/Renamed are read from the lane's git
 * state, with a deterministic hygiene section. Deleted files cannot be
 * opened — they get a copy-path action instead of a dead click.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { Component, useState, type ReactNode } from 'react';
import { CheckCircle2, AlertTriangle, Copy, ExternalLink, FilePenLine, FilePlus2, FileX2, FolderOpen, GitBranch } from 'lucide-react';
import { cn } from '@/lib/utils';

/** A malformed report must never take the terminal down. The v0.1.22 AIME
 *  report carried `cost.actual.usd: null`; `.toFixed(2)` on it crashed the
 *  whole right pane. These formatters and the boundary make the card inert
 *  on bad data, never fatal. */
function money(value: unknown): string {
  const n = Number(value);
  return Number.isFinite(n) ? `$${n.toFixed(2)}` : '—';
}
function count(value: unknown): string {
  const n = Number(value);
  return Number.isFinite(n) ? n.toLocaleString('en-US') : '—';
}

class ReportBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) {
      return (
        <div className="rounded-lg border border-olympus-amber-soft/25 bg-olympus-amber-soft/5 p-2 text-[9px] font-mono text-olympus-amber-soft">
          Campaign report unavailable — the digest and the file ledger stay on disk. The terminal is unaffected.
        </div>
      );
    }
    return this.props.children;
  }
}

interface CampaignFile {
  path: string;
  status: 'A' | 'M' | 'D' | 'R' | 'present' | 'missing';
  added?: number;
  removed?: number;
}

interface Meta {
  kind: 'campaign-report';
  slug?: string;
  completed?: number;
  total?: number;
  parked?: string | null;
  report?: string;
  laneRoot?: string;
  files?: CampaignFile[];
  fileSummary?: { added: number; modified: number; deleted: number; renamed: number; total: number };
  hygiene?: Array<{ id: string; ok: boolean; detail: string }>;
  cost?: {
    predicted?: { tokens: number; usd: number; assumptions?: string };
    actual?: { tokensIn: number; tokensOut: number; usd: number; unpricedRows?: number };
  };
  preview?: string;
}

const STATUS: Record<CampaignFile['status'], { label: string; cls: string; Icon: typeof FilePenLine }> = {
  A: { label: 'added', cls: 'text-olympus-green ring-olympus-green/25 bg-olympus-green/5', Icon: FilePlus2 },
  M: { label: 'modified', cls: 'text-olympus-gold ring-olympus-gold/25 bg-olympus-gold/5', Icon: FilePenLine },
  D: { label: 'deleted', cls: 'text-olympus-red ring-olympus-red/25 bg-olympus-red/5', Icon: FileX2 },
  R: { label: 'renamed', cls: 'text-olympus-cyan ring-olympus-cyan/25 bg-olympus-cyan/5', Icon: GitBranch },
  present: { label: 'present', cls: 'text-olympus-green ring-olympus-green/25 bg-olympus-green/5', Icon: CheckCircle2 },
  missing: { label: 'missing', cls: 'text-olympus-red ring-olympus-red/25 bg-olympus-red/5', Icon: AlertTriangle },
};

export default function CampaignReportCard({ meta, text }: { meta: Meta; text: string }) {
  const [showAll, setShowAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const files = Array.isArray(meta.files) ? meta.files : [];
  const shown = showAll ? files : files.slice(0, 100);
  const summary = meta.fileSummary;
  const hygiene = Array.isArray(meta.hygiene) ? meta.hygiene : [];

  const openFile = async (file: string, line = 1) => {
    if (!meta.laneRoot) { setError('No lane root in the report.'); return; }
    setOpening(file);
    setError(null);
    try {
      const r = await fetch('/api/olympus/editor/open', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectPath: meta.laneRoot, file, line }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
    } catch (e: any) {
      setError(e?.message || 'Could not open the editor');
    } finally {
      setOpening(null);
    }
  };

  const copyPath = async (file: string) => {
    try { await navigator.clipboard.writeText(file); } catch { /* clipboard denied */ }
  };

  return (
    <div className="my-1 rounded-lg border border-olympus-gold/20 bg-olympus-card/50 p-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <FolderOpen size={12} className="text-olympus-gold" />
        <span className="text-[10px] font-mono uppercase tracking-wide text-olympus-gold">campaign report</span>
        {meta.slug && <span className="text-[9px] font-mono text-olympus-text-dim">{meta.slug}</span>}
        <span className="text-[9px] font-mono text-olympus-text-dim">
          {meta.completed ?? 0}/{meta.total ?? 0} hops · {summary?.total ?? files.length} files
        </span>
        {meta.parked && <span className="rounded px-1 py-0.5 text-[8px] font-mono text-olympus-red ring-1 ring-olympus-red/30">parked: {meta.parked}</span>}
        <span className="ml-auto flex items-center gap-1.5">
          {meta.report && (
            <button
              onClick={() => void openFile(meta.report!, 1)}
              className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[8px] font-mono text-olympus-gold ring-1 ring-olympus-gold/25 hover:bg-olympus-gold/10"
              data-tip="Open the full digest in your editor"
            >
              <ExternalLink size={9} /> report
            </button>
          )}
          {meta.preview && (
            <a
              href={meta.preview}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[8px] font-mono text-olympus-cyan ring-1 ring-olympus-cyan/25 hover:bg-olympus-cyan/10"
            >
              <ExternalLink size={9} /> preview
            </a>
          )}
        </span>
      </div>

      <p className="mt-1 text-[9px] font-mono leading-relaxed text-olympus-text-dim">{text}</p>

      {meta.cost && (
        <div className="mt-1 flex flex-wrap items-center gap-2 text-[8px] font-mono">
          {meta.cost.predicted && (
            <span className="text-olympus-cyan" data-tip={meta.cost.predicted.assumptions}>
              forecast ~{count(meta.cost.predicted.tokens)} tok · {money(meta.cost.predicted.usd)}
            </span>
          )}
          {meta.cost.actual && (
            <span className="text-olympus-gold">
              actual {count((Number(meta.cost.actual.tokensIn) || 0) + (Number(meta.cost.actual.tokensOut) || 0))} tok · {money(meta.cost.actual.usd)}
              {meta.cost.actual.unpricedRows ? ` · ${meta.cost.actual.unpricedRows} unpriced` : ''}
            </span>
          )}
          <span className="text-olympus-text-dim/70">list value · invoice unknown</span>
        </div>
      )}

      {files.length > 0 && (
        <div className="mt-2 max-h-64 overflow-y-auto custom-scroll">
          <div className="grid grid-cols-[52px_1fr_90px] gap-1 border-b border-olympus-gold/10 pb-1 text-[7.5px] font-mono uppercase text-olympus-text-dim">
            <span>status</span><span>file</span><span className="text-right">delta / open</span>
          </div>
          {shown.map((f) => {
            const s = STATUS[f.status] ?? STATUS.M;
            const Icon = s.Icon;
            const deletable = f.status === 'D' || f.status === 'missing';
            return (
              <div key={`${f.status}:${f.path}`} className="grid grid-cols-[52px_1fr_90px] items-center gap-1 border-b border-white/[0.03] py-0.5">
                <span className={cn('inline-flex items-center gap-1 rounded px-1 py-0.5 text-[7.5px] font-mono ring-1', s.cls)}>
                  <Icon size={8} /> {s.label}
                </span>
                <code className="min-w-0 truncate text-[9px] font-mono text-olympus-text" data-tip={f.path}>{f.path}</code>
                <span className="flex items-center justify-end gap-1">
                  <span className="text-[7.5px] font-mono text-olympus-text-dim">
                    {f.status === 'D' ? '—' : f.added != null || f.removed != null ? `+${f.added ?? 0}/−${f.removed ?? 0}` : ''}
                  </span>
                  {deletable ? (
                    <button
                      onClick={() => void copyPath(f.path)}
                      className="rounded p-0.5 text-olympus-text-dim hover:text-olympus-gold"
                      aria-label={`Copy path ${f.path}`}
                      data-tip="Deleted file — copy the path"
                    >
                      <Copy size={9} />
                    </button>
                  ) : (
                    <button
                      onClick={() => void openFile(f.path, 1)}
                      disabled={opening === f.path}
                      className="rounded p-0.5 text-olympus-text-dim hover:text-olympus-gold disabled:opacity-40"
                      aria-label={`Open ${f.path} in the editor`}
                      data-tip="Open at line 1 in your editor (Zed)"
                    >
                      <ExternalLink size={9} />
                    </button>
                  )}
                </span>
              </div>
            );
          })}
          {files.length > 100 && (
            <button onClick={() => setShowAll((v) => !v)} className="mt-1 text-[8px] font-mono text-olympus-gold hover:underline">
              {showAll ? 'show fewer' : `show all ${files.length}`}
            </button>
          )}
        </div>
      )}

      {hygiene.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5 border-t border-olympus-gold/10 pt-1.5">
          <span className="text-[7.5px] font-mono uppercase text-olympus-text-dim">hygiene</span>
          {hygiene.map((h) => (
            <span
              key={h.id}
              className={cn('inline-flex items-center gap-1 rounded px-1 py-0.5 text-[7.5px] font-mono ring-1',
                h.ok ? 'text-olympus-green ring-olympus-green/20' : 'text-olympus-amber-soft ring-olympus-amber-soft/25')}
              data-tip={h.detail}
            >
              {h.ok ? <CheckCircle2 size={8} /> : <AlertTriangle size={8} />} {h.id}
            </span>
          ))}
        </div>
      )}

      {error && <div className="mt-1 text-[8px] font-mono text-olympus-red">{error}</div>}
    </div>
  );
}

/** The terminal renders this wrapper: a bad report degrades to a note, never
 *  to the ChunkErrorBoundary's full-panel failure card. */
export function SafeCampaignReportCard(props: { meta: Meta; text: string }) {
  return <ReportBoundary><CampaignReportCard {...props} /></ReportBoundary>;
}
