/**
 * walk-report.ts — v0.1.21: the GLM-style campaign file ledger.
 *
 * The overnight digest says which hops finished; it never said WHICH FILES
 * changed. This module reads the lane's git state at the end of a walk and
 * classifies every path as Added / Modified / Deleted / Renamed, with the
 * line delta when git can attribute one. No git = the plan's artifacts are
 * the fallback, labelled present/missing instead of pretending a diff.
 *
 * Read-only: it never edits the lane, never commits, never deletes.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

export type CampaignFileStatus = 'A' | 'M' | 'D' | 'R' | 'present' | 'missing';

export interface CampaignFile {
  path: string;
  status: CampaignFileStatus;
  added?: number;
  removed?: number;
}

function git(laneRoot: string, args: string[], timeout = 15_000): string {
  return execFileSync('git', ['-C', laneRoot, ...args], {
    encoding: 'utf-8',
    timeout,
    maxBuffer: 8 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
}

/** Read `git status --porcelain=v1 -z` and classify every changed path. */
export function collectCampaignFiles(laneRoot: string): CampaignFile[] {
  const out: CampaignFile[] = [];
  try {
    const raw = git(laneRoot, ['status', '--porcelain=v1', '-z', '--untracked-files=all']);
    const parts = raw.split('\0');
    for (let i = 0; i < parts.length; i++) {
      const entry = parts[i];
      if (!entry || entry.length < 4) continue;
      const code = entry.slice(0, 2);
      const file = entry.slice(3);
      if (!file) continue;
      if (code.startsWith('R') || code.startsWith('C')) {
        // Rename/copy entries carry the old path as the next NUL-separated part.
        i += 1;
        out.push({ path: file, status: 'R' });
      } else if (code === '??') {
        out.push({ path: file, status: 'A' });
      } else if (code.includes('D')) {
        out.push({ path: file, status: 'D' });
      } else if (code.includes('A')) {
        out.push({ path: file, status: 'A' });
      } else {
        out.push({ path: file, status: 'M' });
      }
    }
  } catch {
    /* not a git lane — the plan artifacts are the honest fallback */
  }

  // Line deltas for tracked files. Untracked files have no diff base.
  for (const row of out) {
    if (row.status === 'D') continue;
    try {
      const num = git(laneRoot, ['diff', '--numstat', '--', row.path], 5_000).trim();
      if (num) {
        const [a, r] = num.split('\t');
        row.added = Number(a) || 0;
        row.removed = Number(r) || 0;
      } else if (row.status === 'A') {
        try {
          const text = readFileSync(path.join(laneRoot, row.path), 'utf-8');
          row.added = text.split('\n').length;
          row.removed = 0;
        } catch { /* binary or unreadable */ }
      }
    } catch { /* one file never breaks the ledger */ }
  }

  // No git at all: the plan's declared artifacts are the only truth we have.
  if (out.length === 0) {
    try {
      const plan = JSON.parse(readFileSync(path.join(laneRoot, 'dispatch-plan.json'), 'utf-8'));
      for (const hop of Array.isArray(plan?.hops) ? plan.hops : []) {
        for (const artifact of Array.isArray(hop?.artifacts) ? hop.artifacts : []) {
          const rel = String(artifact);
          out.push({ path: rel, status: existsSync(path.join(laneRoot, rel)) ? 'present' : 'missing' });
        }
      }
    } catch { /* no plan either — an empty ledger is honest */ }
  }

  const seen = new Set<string>();
  return out
    .filter((f) => (seen.has(f.path) ? false : (seen.add(f.path), true)))
    .sort((a, b) => a.path.localeCompare(b.path));
}

export interface CampaignFileSummary {
  added: number;
  modified: number;
  deleted: number;
  renamed: number;
  total: number;
}

export function summarizeCampaignFiles(files: CampaignFile[]): CampaignFileSummary {
  return {
    added: files.filter((f) => f.status === 'A').length,
    modified: files.filter((f) => f.status === 'M').length,
    deleted: files.filter((f) => f.status === 'D').length,
    renamed: files.filter((f) => f.status === 'R').length,
    total: files.length,
  };
}

function delta(f: CampaignFile): string {
  if (f.status === 'present' || f.status === 'missing') return f.status;
  if (f.status === 'D') return 'deleted';
  if (f.added == null && f.removed == null) return '';
  return `+${f.added ?? 0} / −${f.removed ?? 0}`;
}

/** Markdown table appended to the overnight digest. */
export function renderFilesMarkdown(files: CampaignFile[], max = 200): string {
  if (files.length === 0) return '## Files changed\n\n_No file changes detected in the lane (no git and no plan artifacts)._';
  const rows = files.slice(0, max).map((f) => `| ${f.status} | \`${f.path}\` | ${delta(f)} |`);
  return [
    '## Files changed',
    '',
    `| Status | File | Delta |`,
    '|--------|------|-------|',
    ...rows,
    ...(files.length > max ? ['', `_… ${files.length - max} more file(s) — see the campaign report in the terminal._`] : []),
  ].join('\n');
}

/** A small deterministic hygiene section for the report card. */
export function collectRepoHygiene(laneRoot: string): { id: string; ok: boolean; detail: string }[] {
  const checks: { id: string; ok: boolean; detail: string }[] = [];
  const read = (rel: string): string => {
    try { return readFileSync(path.join(laneRoot, rel), 'utf-8'); } catch { return ''; }
  };
  const has = (rel: string) => existsSync(path.join(laneRoot, rel));
  checks.push({ id: 'readme', ok: has('README.md'), detail: has('README.md') ? 'present' : 'missing' });
  checks.push({ id: 'gitignore', ok: has('.gitignore'), detail: has('.gitignore') ? 'present' : 'missing' });
  const gitignore = read('.gitignore');
  const required = ['node_modules/', '.next/', '.olympus-*', 'worklog/'];
  const missing = required.filter((e) => !gitignore.includes(e));
  checks.push({ id: 'gitignore-runtime', ok: missing.length === 0, detail: missing.length ? `missing: ${missing.join(', ')}` : 'runtime files ignored' });
  try {
    // `.env.example` is documentation, not a secret carrier — never flag it.
    const tracked = git(laneRoot, ['ls-files', '--', '.env', '.env.local', '.env.production', '.env.development'], 5_000)
      .split('\n')
      .filter(Boolean)
      .filter((f) => !/\.example$/i.test(f));
    checks.push({ id: 'secrets-tracked', ok: tracked.length === 0, detail: tracked.length ? `tracked: ${tracked.join(', ')}` : 'no .env tracked' });
  } catch {
    checks.push({ id: 'secrets-tracked', ok: true, detail: 'not a git lane' });
  }
  try {
    const big = git(laneRoot, ['ls-files'], 10_000)
      .split('\n')
      .filter(Boolean)
      .filter((rel) => {
        if (/^(node_modules|\.next|\.git)\//.test(rel)) return false;
        try { return statSync(path.join(laneRoot, rel)).size > 5 * 1024 * 1024; } catch { return false; }
      });
    checks.push({ id: 'large-files', ok: big.length === 0, detail: big.length ? `${big.length} file(s) >5 MB` : 'none >5 MB' });
  } catch {
    checks.push({ id: 'large-files', ok: true, detail: 'not a git lane' });
  }
  return checks;
}
