/**
 * Project context — manages the active project + project notes in the vault.
 *
 * A "project" in Olympus is a folder on the user's machine that they want
 * Olympus to be aware of. Each project gets a note in
 * `~/OLYMPUS-VAULT/02_Projects/<slug>/project.md` with:
 *   - Frontmatter: slug, name, path, stacks, created, last_active
 *   - Body: notes, links to active instincts, detected markers
 *
 * The active project is persisted in `~/.olympus/active-project.json`
 * so the UI restores it on restart.
 *
 * This convention EXTENDS the existing Olympus pattern from `opencode.json`:
 *   god_delegations.storage = "02_Projects/<project>/_delegations/{...}/"
 *   plan_writer.path        = "02_Projects/<project>/plan.md"
 *
 * So we're not inventing a new convention — we're activating the one
 * that was unused.
 *
 * References:
 *  - OpenCode instincts and vault conventions (https://opencode.ai/docs)
 *  - VSCode Multi-root Workspaces (https://code.visualstudio.com/docs/editing/workspaces/multi-root-workspaces)
 *  - Obsidian tag taxonomy (https://forum.obsidian.md/t/how-to-structure-notes-categories-tags-and-folders/103125)
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import fs from 'fs';
import path from 'path';
import os from 'os';
import { detectStacksWithFs, type StackDetection, type FsAdapter } from './stack-detector';
import { getVaultRoot } from './vault-root';
import { workspaceLaneDir, findOlympusRoot } from './opencode-spawn';

export interface ProjectNote {
  slug: string;
  name: string;
  path: string;
  stacks: string[];
  created: string;
  last_active: string;
  description?: string;
  vscodium_workspace?: string;
  /** P3 fix — dev-server port for the Live Preview pane. */
  livePreviewPort?: number;
  /** v0.1.40 fix — the project's own preview command (npm/bun/cargo/shell).
   *  When present it wins over the generic dev/static resolver. */
  previewCommand?: string;
  /** true when the preview command BUILDS before serving; the hop trigger
   *  restarts it after a frontend artifact so the pane is never stale. */
  previewRebuild?: boolean;
  /** Optional path the panel should open (e.g. /configure). */
  previewPath?: string;
}

export interface ActiveProjectFile {
  slug: string | null;
  ts: string;
}

export const VAULT = getVaultRoot();
export const PROJECTS_DIR = path.join(VAULT, '02_Projects');
const OLYMPUS_HOME = process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
export const ACTIVE_FILE = path.join(OLYMPUS_HOME, 'active-project.json');
/** v0.1.6 — the last project is a SUGGESTION for the clean boot screen,
 *  never an auto-open. It survives opening OLYMPUS with no active project. */
export const LAST_FILE = path.join(OLYMPUS_HOME, 'last-project.json');
export const WORKSPACES_DIR = path.join(OLYMPUS_HOME, 'workspaces');

/** Slugify a project name for use as a folder name. */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

/**
 * #242 (v0.0.23) — THE CANONICAL SLUG.
 *
 * The AIME specimen: the terminal appended its upload manifest to the prompt
 * ("AIME Uploaded Files AIME") and `slugify` produced
 * `aime-uploaded-files-aime` — a SECOND project next to `aime`. The canonical
 * form strips the manifest bracket, drops the harness noise tokens when real
 * tokens remain, and collapses duplicates, so the same project always lands
 * on the same slug.
 */
const MANIFEST_NOISE = new Set(['uploaded', 'upload', 'files', 'file', 'saved', 'extracted', 'archive']);

export function canonicalSlug(name: string): string {
  const stripped = String(name || '').replace(/\[Uploaded files:[^\]]*\]/gi, ' ');
  const tokens = slugify(stripped).split('-').filter(Boolean);
  const meaningful = tokens.filter((t) => !MANIFEST_NOISE.has(t));
  const kept = meaningful.length > 0 ? meaningful : tokens;
  const deduped: string[] = [];
  for (const t of kept) if (deduped[deduped.length - 1] !== t) deduped.push(t);
  return deduped.join('-').slice(0, 64) || 'project';
}

/** Ensure required directories exist. Idempotent. */
function ensureDirs() {
  for (const dir of [PROJECTS_DIR, WORKSPACES_DIR, path.dirname(ACTIVE_FILE)]) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }
}

/** Permissive YAML-ish frontmatter parser (matches olympus.ts style).
 *
 * R1 (SMOKE-1, the auditor's rider): a bracket-eaten flow sequence (one of
 * `[`/`]` missing — the #101 tokenizer-salad class, a hand-edit slip, or a
 * partial write) previously landed as a plain STRING, so array consumers
 * (`Array.isArray(fm.stacks) ? … : []`) degraded it to [] SILENTLY. The
 * parser now records that class under `__anomalies` (only present when at
 * least one anomaly fired) so every read path can surface it loudly. The
 * tolerant value itself is unchanged. */
export function parseFrontmatter(file: string): Record<string, any> {
  try {
    const raw = fs.readFileSync(file, 'utf-8');
    const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (!m) return {};
    const fm: Record<string, any> = {};
    const anomalies: Array<{ key: string; raw: string; reason: string }> = [];
    for (const line of m[1].split(/\r?\n/)) {
      const kv = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
      if (!kv) continue;
      const key = kv[1];
      let val: string = kv[2].trim();
      if (val.startsWith('[') && val.endsWith(']')) {
        const inner = val.slice(1, -1);
        fm[key] = inner.split(',').map(s => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
      } else if (val.includes('[') || val.includes(']')) {
        // R1: a MALFORMED flow sequence (exactly one bracket present, or
        // brackets misplaced) — surface it, never silently empty it.
        anomalies.push({ key, raw: val, reason: 'malformed flow sequence (bracket mismatch)' });
        fm[key] = val;
      } else if (val === 'true' || val === 'false') {
        fm[key] = val === 'true';
      } else if (/^-?\d+(\.\d+)?$/.test(val)) {
        fm[key] = parseFloat(val);
      } else if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        fm[key] = val.slice(1, -1);
      } else {
        fm[key] = val;
      }
    }
    if (anomalies.length > 0) fm.__anomalies = anomalies;
    return fm;
  } catch { return {}; }
}

/** List all known projects, sorted by last_active desc. */
export function listProjects(): ProjectNote[] {
  ensureDirs();
  const out: ProjectNote[] = [];
  try {
    for (const entry of fs.readdirSync(PROJECTS_DIR, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const notePath = path.join(PROJECTS_DIR, entry.name, 'project.md');
      if (!fs.existsSync(notePath)) continue;
      const fm = parseFrontmatter(notePath);
      out.push({
        // v0.1.25 — the FOLDER is the identity: name === slug, always.
        slug: entry.name,
        name: entry.name,
        path: fm.path || '',
        stacks: Array.isArray(fm.stacks) ? fm.stacks : [],
        created: fm.created || new Date().toISOString(),
        last_active: fm.last_active || new Date().toISOString(),
        description: fm.description,
        vscodium_workspace: fm.vscodium_workspace,
        livePreviewPort: typeof fm.livePreviewPort === 'number' ? fm.livePreviewPort : (typeof fm.live_preview_port === 'number' ? fm.live_preview_port : undefined),
        previewCommand: typeof fm.previewCommand === 'string' ? fm.previewCommand : (typeof fm.preview_command === 'string' ? fm.preview_command : undefined),
        previewRebuild: fm.previewRebuild === true || fm.preview_rebuild === true,
        previewPath: typeof fm.previewPath === 'string' ? fm.previewPath : (typeof fm.preview_path === 'string' ? fm.preview_path : undefined),
      });
    }
  } catch {}
  return out.sort((a, b) => b.last_active.localeCompare(a.last_active));
}

/** Get one project by slug. Returns null if not found. */
export function getProject(slug: string): ProjectNote | null {
  const notePath = path.join(PROJECTS_DIR, slug, 'project.md');
  if (!fs.existsSync(notePath)) return null;
  const fm = parseFrontmatter(notePath);
  return {
    slug,
    // v0.1.25 — never a display alias: the project name is the folder name.
    name: slug,
    path: fm.path || '',
    stacks: Array.isArray(fm.stacks) ? fm.stacks : [],
    created: fm.created || new Date().toISOString(),
    last_active: fm.last_active || new Date().toISOString(),
    description: fm.description,
    vscodium_workspace: fm.vscodium_workspace,
    livePreviewPort: typeof fm.livePreviewPort === 'number' ? fm.livePreviewPort : (typeof fm.live_preview_port === 'number' ? fm.live_preview_port : undefined),
    previewCommand: typeof fm.previewCommand === 'string' ? fm.previewCommand : (typeof fm.preview_command === 'string' ? fm.preview_command : undefined),
    previewRebuild: fm.previewRebuild === true || fm.preview_rebuild === true,
    previewPath: typeof fm.previewPath === 'string' ? fm.previewPath : (typeof fm.preview_path === 'string' ? fm.preview_path : undefined),
  };
}

// --- #103: the note/lane reconciliation (MADRUGA-PREVIEW-1 Batch B) ------------

/**
 * The reconciled project path — what consumers should display/use.
 *
 *   source 'note'       — the note's own path is healthy (alive, not inside
 *                         the OLYMPUS root, or no lane copy exists to
 *                         prefer); displayed verbatim.
 *   source 'note-stale' — the note's path is ALIVE but points elsewhere than
 *                         the lane copy (the pre-#99 bench fossil shape):
 *                         the LANE path is returned + the staleness is
 *                         surfaced; the note is NOT written (never clobbered).
 *   source 'lane'       — the lane copy is the truth: either the note path
 *                         is dead on disk (self-heal — the note is repointed,
 *                         noteUpdated true) or the note path points inside
 *                         the OLYMPUS root (the #99 incident shape — same
 *                         self-heal when a lane copy exists; otherwise the
 *                         lane dir itself is returned, never the repo).
 */
export interface ReconciledProjectPath {
  path: string;
  source: 'note' | 'note-stale' | 'lane' | 'note-home';
  noteUpdated: boolean;
  /** #113 (PLANO-MASTER-1 B2): when the intake home in 02_Projects wins over a
   * divergent lane copy, the orphan's path — surfaced as CONTENT to absorb
   * (announced to callers, never silenced, never clobbered). */
  lanePath?: string;
}

/**
 * #103: reconcile a project note's path against the workspace lane.
 *
 * The vault note is the registry surface; the lane is where #99 moved the
 * interactive-session projects. They diverged on the move and nothing
 * reconciled — the Live Preview tip told the user to cd into a dead pre-#99
 * bench path. Rules (the registry is trusted, but never blindly):
 *   - never resolve INTO the OLYMPUS root (the #99 never-the-repo guard);
 *   - self-heal ONLY when the note path is dead on disk (or inside the root)
 *     and a lane copy exists — a write, so read-only consumers must call
 *     this knowing it can repoint the note;
 *   - staleness is SURFACED (source 'note-stale'), never clobbered;
 *   - null-safe: no slug / no note → null.
 */
export function reconcileProjectPath(slug: string | null | undefined): ReconciledProjectPath | null {
  if (!slug) return null;
  const project = getProject(slug);
  if (!project) return null;

  const root = findOlympusRoot();
  const insideRoot = (p: string): boolean => !!p && (p === root || p.startsWith(root + '/'));
  const laneDir = workspaceLaneDir();
  const laneProjectDir = path.join(laneDir, slug);
  const laneCopyExists = fs.existsSync(laneProjectDir);

  const notePath = project.path || '';

  // the #99 incident shape: a note pointing into the OLYMPUS root is never
  // resolved into — the lane is the only acceptable answer.
  if (insideRoot(notePath)) {
    if (laneCopyExists) {
      try { updateProject(slug, { path: laneProjectDir }); return { path: laneProjectDir, source: 'lane', noteUpdated: true }; }
      catch { return { path: laneProjectDir, source: 'lane', noteUpdated: false }; }
    }
    return { path: laneDir, source: 'lane', noteUpdated: false };
  }

  const notePathAlive = notePath ? fs.existsSync(notePath) : false;

  if (laneCopyExists) {
    if (!notePathAlive) {
      // self-heal: the note path is dead on disk; the lane copy is the truth.
      try { updateProject(slug, { path: laneProjectDir }); return { path: laneProjectDir, source: 'lane', noteUpdated: true }; }
      catch { return { path: laneProjectDir, source: 'lane', noteUpdated: false }; }
    }
    if (notePath && notePath !== laneProjectDir) {
      // #113 (PLANO-MASTER-1 B2): the intake home inside 02_Projects is the
      // USER's territory — a live home NEVER loses to a divergent lane (the
      // orphan-lane collision that shadowed the user's UAT: the lane stole
      // the dev server at :3011 while the vault never saw a byte). The
      // orphan is CONTENT to absorb: its path surfaces via lanePath for
      // callers to announce; the note itself is never rewritten here.
      if (notePath === PROJECTS_DIR || notePath.startsWith(PROJECTS_DIR + '/')) {
        return { path: notePath, source: 'note-home', noteUpdated: false, lanePath: laneProjectDir };
      }
      // the fossil is alive elsewhere (the pre-#99 bench): surfaced, never clobbered.
      return { path: laneProjectDir, source: 'note-stale', noteUpdated: false };
    }
    return { path: laneProjectDir, source: 'note', noteUpdated: false };
  }

  // no lane copy: the note is the only truth there is (alive or not, it is
  // the registry's own claim — displayed verbatim).
  return { path: notePath, source: 'note', noteUpdated: false };
}

export interface CreateProjectInput {
  name: string;
  path: string;
  stacks?: string[];
  frameworks?: string[];
  description?: string;
}

export interface CreateProjectResult {
  project: ProjectNote;
  detection: StackDetection;
  vscodiumWorkspace: string;
}

/** Copy an imported project tree into the vault home (heavy build dirs skipped). */
function importProjectTree(source: string, home: string): void {
  const skip = new Set(['node_modules', '.next', 'dist', 'dist-electron', 'dist-electron-tsc', '.turbo', '.cache', 'coverage']);
  const copy = (from: string, to: string) => {
    const st = fs.statSync(from);
    if (st.isDirectory()) {
      const name = path.basename(from);
      if (skip.has(name)) return;
      fs.mkdirSync(to, { recursive: true });
      for (const entry of fs.readdirSync(from)) copy(path.join(from, entry), path.join(to, entry));
    } else if (st.isFile()) {
      fs.copyFileSync(from, to);
    }
  };
  for (const entry of fs.readdirSync(source)) {
    copy(path.join(source, entry), path.join(home, entry));
  }
}

/**
 * Create a new project note + workspace file + delegation folders.
 * Throws if the project already exists or the path is invalid.
 */
export function createProject(input: CreateProjectInput): CreateProjectResult {
  ensureDirs();
  const slug = canonicalSlug(input.name);
  if (!slug) throw new Error('Project name must produce a non-empty slug');

  const projectDir = path.join(PROJECTS_DIR, slug);
  // #110 rider (FLUENCY-1): "already exists" means a real PROJECT (its
  // project.md), not a bare directory. The autonomous intake's lane lives
  // at 02_Projects/<slug> and is mkdir'd before this call (note + code
  // co-located per the user's pinned directive) — the old guard rejected
  // its own lane. A duplicate create of a REAL project still throws.
  if (fs.existsSync(projectDir) && fs.existsSync(path.join(projectDir, 'project.md'))) {
    throw new Error(`Project "${slug}" already exists. Use updateProject() or pick a different name.`);
  }
  if (!fs.existsSync(input.path) || !fs.statSync(input.path).isDirectory()) {
    throw new Error(`Project path does not exist or is not a directory: ${input.path}`);
  }

  // v0.0.24 — THE VAULT HOME. A project's code lives in
  // 02_Projects/<slug>, never in the OLYMPUS repo and never in the old
  // ~/.local/share lane. A path outside the vault is treated as an IMPORT
  // source: its files are copied into the home (heavy build dirs skipped).
  const root = findOlympusRoot();
  const insideRoot = (p: string) => p === root || p.startsWith(root + path.sep);
  if (insideRoot(input.path)) {
    throw new Error('Projects never live inside the OLYMPUS working tree — choose a name and let OLYMPUS create 02_Projects/<slug>.');
  }

  fs.mkdirSync(projectDir, { recursive: true });
  const source = path.resolve(input.path);
  const home = path.resolve(projectDir);
  if (source !== home) {
    const entries = fs.readdirSync(home);
    if (entries.length > 0) {
      throw new Error(`Project home ${home} already has files; choose a new project name or import into an empty home.`);
    }
    importProjectTree(source, home);
  }

  // Run stack detection synchronously (we're already on the server)
  const fsAdapter: FsAdapter = {
    existsSync: (p) => fs.existsSync(p),
    readFileSync: (p) => fs.readFileSync(p, 'utf-8'),
    statSync: (p) => fs.statSync(p),
  };
  const detection = detectStacksWithFs(projectDir, fsAdapter);

  const stacks = input.stacks && input.stacks.length > 0 ? input.stacks : detection.stacks;
  const now = new Date().toISOString();

  // Generate VSCodium workspace file (multi-root compatible)
  const workspacePath = path.join(WORKSPACES_DIR, `${slug}.code-workspace`);
  const workspaceContent = {
    folders: [{ path: projectDir }],
    settings: {
      'olympus.projectSlug': slug,
      'olympus.projectName': slug,
      'olympus.projectStacks': stacks,
      'olympus.vaultPath': VAULT,
    },
  };
  fs.writeFileSync(workspacePath, JSON.stringify(workspaceContent, null, 2), 'utf-8');

  // P3 FIX: allocate a free dev-server port for the Live Preview pane.
  // Deterministic per-slug so the port is stable across restarts. Persisted
  // in the project note frontmatter as `livePreviewPort`.
  const livePreviewPort = allocateFreePort(3001, slug);

  const project: ProjectNote = {
    slug,
    name: slug,
    path: projectDir,
    stacks,
    created: now,
    last_active: now,
    description: input.description,
    vscodium_workspace: workspacePath,
    livePreviewPort,
  };

  // Write project note (frontmatter + body)
  const foundMarkers = detection.markers.filter(m => m.found);
  const noteContent = `---
type: project
slug: ${slug}
name: ${slug}
path: ${projectDir}
stacks: [${stacks.join(', ')}]
created: ${now}
last_active: ${now}
vscodium_workspace: ${workspacePath}
livePreviewPort: ${livePreviewPort}
description: ${(input.description || '').replace(/\n/g, ' ')}
---

# ${slug}

> Olympus project note. Auto-generated by the Project Switcher.
> Edit freely — frontmatter is parsed, body is yours.

## Stack
${stacks.length > 0 ? stacks.map(s => `- \`${s}\``).join('\n') : '- (none detected — set manually in frontmatter)'}

## Detected Markers
${foundMarkers.length > 0 ? foundMarkers.map(m => `- \`${m.file}\` → \`${m.stack}\``).join('\n') : '- (none)'}

## Active Instincts
> Instincts with \`scope: project\` and \`projects: [${slug}]\` will be filtered
> into the brain atlas when this project is active.
>
> Tag an existing instinct in Obsidian with \`projects: [${slug}]\` in its
> frontmatter to scope it to this project. Callimachus will surface it on
> the next heartbeat.

## Delegations
> Apollo dispatches delegations to \`_delegations/inbox/\` here.
> See \`opencode.json#god_delegations.storage\`.

## Notes
- Created: ${now}
- Path: \`${projectDir}\`
- VSCodium workspace: \`${workspacePath}\`
`;
  fs.writeFileSync(path.join(projectDir, 'project.md'), noteContent, 'utf-8');

  // Touch _delegations inbox folders (the god_delegations.storage convention)
  for (const sub of ['inbox', 'processing', 'done', 'escalated']) {
    fs.mkdirSync(path.join(projectDir, '_delegations', sub), { recursive: true });
  }

  // P3 FIX: write per-project brain-scoping context file. Apollo reads this
  // when generating prompts to know which instincts/knowledge to surface for
  // this specific project. The brain is global + evolutive; this file just
  // polishes which slice of the brain is most relevant.
  const contextFile = path.join(projectDir, '.olympus-context.json');
  const brainScopeRules = {
    instinctsMinConfidence: 0.6,
    knowledgeCategories: deriveKnowledgeCategories(stacks),
    activeGods: deriveActiveGods(stacks),
  };
  const contextJson = {
    slug,
    name: input.name,
    path: projectDir,
    stacks,
    livePreviewPort,
    vscodiumWorkspace: workspacePath,
    createdAt: now,
    brainScopeRules,
  };
  try {
    fs.writeFileSync(contextFile, JSON.stringify(contextJson, null, 2), 'utf-8');
  } catch {
    // Non-fatal — the project is still created; Apollo falls back to defaults.
  }

  return { project, detection, vscodiumWorkspace: workspacePath };
}

/**
 * P3 helper — allocate a dev-server port for the Live Preview pane.
 *
 * We pick a deterministic port based on a slug hash in range [3001, 3099].
 * This avoids the need for async port probing (createProject is synchronous)
 * and gives stable ports across restarts (the Live Preview iframe can cache
 * the URL). The user can override via frontmatter if a port conflicts.
 */
function allocateFreePort(start: number, slug?: string): number {
  if (!slug) return start;
  // Simple deterministic hash (djb2) → [0, 99].
  let h = 5381;
  for (let i = 0; i < slug.length; i++) {
    h = ((h << 5) + h + slug.charCodeAt(i)) | 0;
  }
  const offset = Math.abs(h) % 100;
  return start + offset;
}

/** P3 helper — derive knowledge categories from project stacks. */
function deriveKnowledgeCategories(stacks: string[]): string[] {
  const cats = new Set<string>();
  for (const s of stacks) {
    const lower = s.toLowerCase();
    if (['react', 'next', 'vue', 'svelte', 'tailwind', 'css', 'html'].includes(lower)) cats.add('frontend');
    if (['node', 'bun', 'python', 'rust', 'go', 'java'].includes(lower)) cats.add('backend');
    if (['postgres', 'mongodb', 'redis', 'sql'].includes(lower)) cats.add('database');
    if (['docker', 'kubernetes', 'aws', 'gcp', 'azure', 'vercel'].includes(lower)) cats.add('devops');
    if (['graphql', 'rest'].includes(lower)) cats.add('integrations');
  }
  return cats.size > 0 ? Array.from(cats) : ['frontend', 'backend'];
}

/** P3 helper — derive which gods are most active for the project's stacks. */
function deriveActiveGods(stacks: string[]): string[] {
  // Always include Apollo (master planner) + Hephaestus (code).
  const gods = new Set<string>(['apollo', 'hephaestus']);
  for (const s of stacks) {
    const lower = s.toLowerCase();
    if (['react', 'next', 'vue', 'svelte', 'tailwind', 'css', 'html'].includes(lower)) gods.add('athena');
    if (['graphql', 'rest', 'webhook'].includes(lower)) gods.add('hermes');
    if (['postgres', 'mongodb', 'redis', 'sql'].includes(lower)) gods.add('persephone');
    if (['docker', 'kubernetes', 'aws', 'gcp', 'azure', 'vercel'].includes(lower)) gods.add('prometheus');
    if (['jest', 'vitest', 'cypress', 'playwright'].includes(lower)) gods.add('dionysus');
  }
  return Array.from(gods);
}

/** Update a project note's frontmatter. Preserves the body. */
export function updateProject(slug: string, patch: Partial<ProjectNote>): ProjectNote {
  const projectDir = path.join(PROJECTS_DIR, slug);
  const notePath = path.join(projectDir, 'project.md');
  if (!fs.existsSync(notePath)) throw new Error(`Project "${slug}" not found`);

  const fm = parseFrontmatter(notePath);
  const updated: ProjectNote = {
    slug,
    // v0.1.25 — the folder is the identity; a rename never diverges.
    name: slug,
    path: patch.path ?? fm.path ?? '',
    stacks: patch.stacks ?? (Array.isArray(fm.stacks) ? fm.stacks : []),
    created: fm.created || new Date().toISOString(),
    last_active: new Date().toISOString(),
    description: patch.description ?? fm.description,
    vscodium_workspace: patch.vscodium_workspace ?? fm.vscodium_workspace,
    livePreviewPort: patch.livePreviewPort ?? (typeof fm.livePreviewPort === 'number' ? fm.livePreviewPort : (typeof fm.live_preview_port === 'number' ? fm.live_preview_port : undefined)),
    previewCommand: patch.previewCommand ?? (typeof fm.previewCommand === 'string' ? fm.previewCommand : (typeof fm.preview_command === 'string' ? fm.preview_command : undefined)),
    previewRebuild: patch.previewRebuild ?? (fm.previewRebuild === true || fm.preview_rebuild === true),
    previewPath: patch.previewPath ?? (typeof fm.previewPath === 'string' ? fm.previewPath : (typeof fm.preview_path === 'string' ? fm.preview_path : undefined)),
  };

  // Preserve body
  let body = '';
  try {
    const raw = fs.readFileSync(notePath, 'utf-8');
    const m = raw.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n([\s\S]*)$/);
    if (m) body = m[1];
  } catch {}

  const newFrontmatter = `---
type: project
slug: ${updated.slug}
name: ${updated.name}
path: ${updated.path}
stacks: [${updated.stacks.join(', ')}]
created: ${updated.created}
last_active: ${updated.last_active}
vscodium_workspace: ${updated.vscodium_workspace || ''}
${updated.livePreviewPort ? `livePreviewPort: ${updated.livePreviewPort}\n` : ''}${updated.previewCommand ? `previewCommand: ${updated.previewCommand}\n` : ''}${updated.previewRebuild !== undefined ? `previewRebuild: ${updated.previewRebuild}\n` : ''}${updated.previewPath ? `previewPath: ${updated.previewPath}\n` : ''}description: ${(updated.description || '').replace(/\n/g, ' ')}
---

`;
  fs.writeFileSync(notePath, newFrontmatter + body, 'utf-8');
  return updated;
}

/**
 * Delete a project by moving it to 09_Archive/projects/<slug>-<ts>/.
 * Never permanently deletes — always recoverable from the archive.
 */
export function deleteProject(slug: string): void {
  const projectDir = path.join(PROJECTS_DIR, slug);
  if (!fs.existsSync(projectDir)) return;

  const archiveDir = path.join(VAULT, '09_Archive', 'projects', `${slug}-${Date.now()}`);
  fs.mkdirSync(path.dirname(archiveDir), { recursive: true });
  fs.renameSync(projectDir, archiveDir);

  // If this was the active project, clear it
  const active = getActiveProjectSlug();
  if (active === slug) setActiveProject(null);
}

/** Read the active project slug from the persisted state file. */
export function getLastProjectSlug(): string | null {
  try {
    if (!fs.existsSync(LAST_FILE)) return null;
    const data = JSON.parse(fs.readFileSync(LAST_FILE, 'utf-8'));
    return typeof data.slug === 'string' && data.slug.trim() ? data.slug.trim() : null;
  } catch { return null; }
}

export function getLastProject(): ProjectNote | null {
  const slug = getLastProjectSlug();
  return slug ? getProject(slug) : null;
}

export function getActiveProjectSlug(): string | null {
  try {
    if (!fs.existsSync(ACTIVE_FILE)) return null;
    const data: ActiveProjectFile = JSON.parse(fs.readFileSync(ACTIVE_FILE, 'utf-8'));
    return data.slug;
  } catch { return null; }
}

/** Get the full active project note (or null if none / not found). */
export function getActiveProject(): ProjectNote | null {
  const slug = getActiveProjectSlug();
  if (!slug) return null;
  return getProject(slug);
}

/** Set the active project (or clear it with null). */
export function setActiveProject(slug: string | null): void {
  ensureDirs();
  if (!slug) {
    // Clean boot: preserve the pointer we are clearing as the last-project
    // suggestion, so "Continue <project>" survives the next restart.
    const previous = getActiveProjectSlug();
    if (previous) {
      try {
        fs.writeFileSync(LAST_FILE, JSON.stringify({ slug: previous, ts: new Date().toISOString() }, null, 2), 'utf-8');
      } catch { /* best-effort */ }
    }
  }
  const data: ActiveProjectFile = { slug, ts: new Date().toISOString() };
  fs.writeFileSync(ACTIVE_FILE, JSON.stringify(data, null, 2), 'utf-8');
  if (slug) {
    // v0.1.6 — remember the last project as a suggestion, separate from the
    // active pointer. Clearing the active project (clean boot) must not erase
    // the "Continue <project>" affordance.
    try {
      fs.writeFileSync(LAST_FILE, JSON.stringify({ slug, ts: data.ts }, null, 2), 'utf-8');
    } catch { /* best-effort */ }
    // Bump last_active on the project note
    try { updateProject(slug, {}); } catch {}
  }
}

/**
 * Convenience: get the active project + its stacks as an ActiveProject
 * (the shape consumed by instinct-scope.filterInstinct).
 */
export function getActiveProjectContext(): import('./instinct-scope').ActiveProject | null {
  const p = getActiveProject();
  if (!p) return null;
  return {
    slug: p.slug,
    name: p.name,
    path: p.path,
    stacks: p.stacks,
  };
}
