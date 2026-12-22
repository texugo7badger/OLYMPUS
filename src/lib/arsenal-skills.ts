/**
 * Scan every skill root visible to this OLYMPUS profile (project, OLYMPUS
 * root, global user config) and deduplicate by skill name. Symlinked skill
 * directories are followed so the user's ~/.config/opencode/skills links to
 * the repository base are visible without copying 12 MB of markdown.
 *
 * License: AGPL-3.0-or-later.
 */
import fs from 'node:fs';
import path from 'node:path';
import { arsenalSkillRoots, skillWriteRoot } from './arsenal-roots';

export type ArsenalSkill = {
  name: string;
  description: string;
  dir: string;
  nested?: string;
  provenance?: string;
  evidence?: string[];
  source: 'project' | 'olympus' | 'user' | 'cwd';
};

export function parseSkillFrontmatter(body: string): { name?: string; description?: string; provenance?: string; evidence?: string[] } {
  const head = body.slice(0, 6000);
  const name = /^name:\s*(.+)$/m.exec(head)?.[1]?.trim().replace(/^["']|["']$/g, '');
  let description = /^description:\s*(.+)$/m.exec(head)?.[1]?.trim().replace(/^["']|["']$/g, '');
  if (description && /^[>|][+-]?$/.test(description)) {
    const lines = head.split('\n');
    const at = lines.findIndex((line) => /^description:\s*[>|]/.test(line));
    if (at >= 0) {
      const parts: string[] = [];
      for (let i = at + 1; i < lines.length; i++) {
        if (!/^\s+\S/.test(lines[i])) break;
        parts.push(lines[i].trim());
      }
      if (parts.length) description = parts.join(' ');
    }
  }
  const provenance = /^provenance:\s*(.+)$/m.exec(head)?.[1]?.trim().replace(/^["']|["']$/g, '');
  const evidence: string[] = [];
  const block = /^evidence:\s*\n((?:\s+-\s+.+\n?)+)/m.exec(head)?.[1] || '';
  for (const line of block.split('\n')) {
    const m = /^\s+-\s+(.+)$/.exec(line);
    if (m) evidence.push(m[1].trim());
  }
  return { name, description, provenance, evidence };
}

function isDir(p: string): boolean {
  try { return fs.statSync(p).isDirectory(); } catch { return false; }
}

function readSkill(dir: string, label: string, source: ArsenalSkill['source'], nested?: string): ArsenalSkill | null {
  try {
    const body = fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf-8');
    const meta = parseSkillFrontmatter(body);
    return {
      name: meta.name || path.basename(dir),
      description: meta.description || '',
      dir: label,
      source,
      ...(nested ? { nested } : {}),
      ...(meta.provenance ? { provenance: meta.provenance } : {}),
      ...(meta.evidence && meta.evidence.length ? { evidence: meta.evidence } : {}),
    };
  } catch { return null; }
}

export function scanArsenalSkills(): ArsenalSkill[] {
  const skills: ArsenalSkill[] = [];
  const seen = new Set<string>();
  for (const { root, source } of arsenalSkillRoots()) {
    let entries: fs.Dirent[] = [];
    try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const dir = path.join(root, entry.name);
      if (!isDir(dir)) continue;
      const top = readSkill(dir, entry.name, source);
      if (top) {
        const key = top.name.toLowerCase();
        if (!seen.has(key)) { seen.add(key); skills.push(top); }
        continue;
      }
      let subs: fs.Dirent[] = [];
      try { subs = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
      for (const sub of subs) {
        if (sub.name.startsWith('.')) continue;
        const subDir = path.join(dir, sub.name);
        if (!isDir(subDir)) continue;
        const nested = readSkill(subDir, `${entry.name}/${sub.name}`, source, sub.name);
        if (!nested) continue;
        const key = nested.name.toLowerCase();
        if (!seen.has(key)) { seen.add(key); skills.push(nested); }
      }
    }
  }
  return skills.sort((a, b) => a.name.localeCompare(b.name));
}

/** Locate a top-level or nested skill directory (SKILL.md required). */
export function findArsenalSkill(name: string): { dir: string; source: ArsenalSkill['source']; root: string } | null {
  for (const { root, source } of arsenalSkillRoots()) {
    const dir = path.join(root, name);
    if (isDir(dir) && fs.existsSync(path.join(dir, 'SKILL.md'))) return { dir, source, root };
  }
  // Nested skill lookup: the panel passes a flat name but the UI path may be
  // an umbrella/sub pair; search one nested level when the top-level misses.
  for (const { root, source } of arsenalSkillRoots()) {
    let entries: fs.Dirent[] = [];
    try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const dir = path.join(root, entry.name, name);
      if (isDir(dir) && fs.existsSync(path.join(dir, 'SKILL.md'))) return { dir, source, root };
    }
  }
  return null;
}

/** Locate any top-level skill/umbrella directory (umbrellas may have no SKILL.md). */
export function findArsenalSkillDir(name: string): { dir: string; source: ArsenalSkill['source']; root: string } | null {
  for (const { root, source } of arsenalSkillRoots()) {
    const dir = path.join(root, name);
    if (isDir(dir)) return { dir, source, root };
  }
  return null;
}

export { skillWriteRoot };
