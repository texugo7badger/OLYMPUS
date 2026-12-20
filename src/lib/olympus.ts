/**
 * Olympus data layer — reads the OpenCode config and agent files, then
 * builds the 3D graph data model with per-project brain atlas support.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'fs';
import { allSessionRecords } from './session-map';
import path from 'path';
import os from 'os';
import { isSkillVisible, isKnowledgeVisible, KNOWLEDGE_STACK_MAP } from './skill-stacks';
import { LLM_STRATEGIES } from './model-strategies';
import { getVaultRoot } from './vault-root';
import { priceTokens } from './model-pricing';

// OLYMPUS_ROOT is the project root (where package.json + opencode.json live).
const _cwd = process.cwd();
const OLYMPUS_ROOT = process.env.OLYMPUS_ROOT || _cwd;
const VAULT = getVaultRoot();

// v0.1.38 — the brain graph is read on boot, on pane switches and on focus;
// every request used to re-read 2,091 instinct files (and brainHealth called
// buildGraph a SECOND time). One bounded cache keyed by the active project
// keeps the UI event loop free without serving stale data for long.
const GRAPH_CACHE_TTL_MS = 30_000;
let graphCache: { at: number; key: string; graph: GraphData } | null = null;
let healthCache: { at: number; health: any } | null = null;
const METRICS_DIR = path.join(process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus'), 'metrics');

export type NodeType =
  | 'god' | 'skill' | 'mcp' | 'instinct' | 'project' | 'knowledge' | 'evolved' | 'subagent';

export interface GraphNode {
  id: string;
  name: string;
  type: NodeType;
  god?: string;
  icon?: string;
  domain?: string;
  model?: string;
  confidence?: number;
  importance?: number;
  val: number;
  color: string;
  description?: string;
  caveman?: string;
  army_size?: number;
  cold_start?: boolean;
  historical_success_rate?: number;
  historical_sample_size?: number;
  scope?: 'global' | 'stack' | 'project';
  stacks?: string[];
  projects?: string[];
  crossStack?: boolean;
  activeProject?: string;
  /** v2: is this the active-project hub node? */
  projectHub?: boolean;
  /** v2: why was this node included/filtered? (for tooltips + debugging) */
  visibilityReason?: string;
}

export interface GraphLink {
  source: string;
  target: string;
  type: 'carries' | 'evolved_from' | 'contradicts' | 'assigned_to' | 'delegates' | 'wiki' | 'owns' | 'works_on';
  color: string;
  particles?: boolean;
  width?: number;
  curvature?: number;
}

export interface GraphData {
  nodes: GraphNode[];
  links: GraphLink[];
  scopeStats?: any;
  activeProjectSlug?: string | null;
  /** v2: per-project atlas stats — how many nodes were filtered. */
  atlasStats?: {
    gods: number;
    skillsVisible: number;
    skillsHidden: number;
    knowledgeVisible: number;
    knowledgeHidden: number;
    instinctsVisible: number;
    instinctsHidden: number;
    projectHub: boolean;
    mode: 'project' | 'browsing';
  };
}

/* Pastel palette (Issue 11). */
export const COLORS = {
  god:           '#D4A574',
  subagent:      '#C4956A',
  skill:         '#6B8FB5',
  /** #205: MCP satellites — a teal distinct from knowledge cyan. */
  mcp:           '#5FB0B8',
  instinctHigh:  '#7BAE8E',
  instinctLow:   '#C4A265',
  instinctBad:   '#C4756A',
  project:       '#9B7BAE',
  knowledge:     '#6BAEB5',
  evolved:       '#6BAEB5',
  bg:            '#0A0E16',
  instinctCrossStack: '#C4A265',
  instinctProjectBound: '#9B7BAE',
  instinctStackScoped: '#6BAEB5',
  /** v2: project hub node — brighter purple with glow. */
  projectHub:    '#B89BD1',
  /** v2: knowledge node tint. */
  knowledgeStackScoped: '#6BAEB5',
};

function readJSON(file: string): any {
  try { return JSON.parse(fs.readFileSync(file, 'utf-8')); } catch { return null; }
}

function parseFrontmatter(file: string): Record<string, any> {
  try {
    const raw = fs.readFileSync(file, 'utf-8');
    const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (!m) return {};
    const fm: Record<string, any> = {};
    for (const line of m[1].split(/\r?\n/)) {
      const kv = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
      if (!kv) continue;
      const key = kv[1];
      let val: string = kv[2].trim();
      if (val.startsWith('[') && val.endsWith(']')) {
        const inner = val.slice(1, -1);
        fm[key] = inner.split(',').map(s => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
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
    return fm;
  } catch { return {}; }
}

// God metadata. Models match the go-balanced strategy in model-strategies.ts —
// MIRROR of src/lib/model-strategies.ts.
// Do NOT edit by hand — update the canonical file and run `npm run check-strategy-sync`.
// Enforced by scripts/check-strategy-sync.js in CI.
const GOD_META: Record<string, { icon: string; domain: string; model: string; caveman: string; army: number }> = {
  apollo: { icon: 'apollo', domain: 'Planner — Architecture, Spec', model: 'opencode-go/deepseek-v4.1-flash', caveman: 'never', army: 8 },
  atlas: { icon: 'git-fork', domain: 'Orchestrator — Dispatch, Execution', model: 'opencode-go/hy4-flash', caveman: 'never', army: 6 },
  hephaestus: { icon: 'hephaestus', domain: 'Backend / Infrastructure', model: 'opencode-go/deepseek-v4.1-flash', caveman: 'full', army: 20 },
  athena: { icon: 'athena', domain: 'Frontend / UX-UI / Design', model: 'opencode-go/glm-5.3-flash', caveman: 'never', army: 14 },
  hermes: { icon: 'hermes', domain: 'Integrations / APIs / MCPs', model: 'opencode-go/mimo-v2.6-flash', caveman: 'full', army: 16 },
  artemis: { icon: 'artemis', domain: 'Security / Auditing', model: 'opencode-go/deepseek-v4.1-flash', caveman: 'lite', army: 12 },
  dionysus: { icon: 'dionysus', domain: 'QA / Testing / Edge Cases', model: 'opencode-go/hy4-flash', caveman: 'full', army: 13 },
  persephone: { icon: 'persephone', domain: 'Database / Persistence', model: 'opencode-go/deepseek-v4.1-flash', caveman: 'full', army: 11 },
  prometheus: { icon: 'prometheus', domain: 'DevOps / CI-CD / Deploy', model: 'opencode-go/mimo-v2.6-flash', caveman: 'full', army: 13 },
  callimachus: { icon: 'callimachus', domain: 'Vault curator — Instincts, Compaction', model: 'opencode-go/glm-5.3-flash', caveman: 'full', army: 9 },
};

const GOD_SKILLS: Record<string, string[]> = {
  apollo: ['planner', 'architect', 'parallel-execution-optimizer', 'autonomous-loops'],
  hephaestus: ['backend-patterns', 'python-patterns', 'rust-patterns', 'api-design'],
  athena: ['frontend-patterns', 'react-performance', 'liquid-glass-design', 'impeccable'],
  hermes: ['mcp-server-patterns', 'websearch', 'webfetch', 'fal-ai-media'],
  artemis: ['security-review', 'security-scan'],
  dionysus: ['tdd-guide', 'e2e-testing', 'eval-harness'],
  persephone: ['database-migrations', 'postgres-patterns', 'clickhouse-io'],
  prometheus: ['deployment-patterns', 'docker-patterns', 'bun-runtime'],
};

/**
 * Load MASTERED skills for a god from the vault-brain profile.
 * Reads .opencode/vault-brain/mastered-skills/<god>.md and extracts skill
 * names from the "## Available Skills" section. Only skills listed here
 * are shown in the brain + vault summary.
 *
 * Falls back to GOD_SKILLS if the profile doesn't exist.
 */
function loadMasteredSkills(god: string): string[] {
  try {
    const profilePath = path.join(OLYMPUS_ROOT, '.opencode', 'vault-brain', 'mastered-skills', `${god}.md`);
    if (!fs.existsSync(profilePath)) {
      return GOD_SKILLS[god] ?? [];
    }
    const content = fs.readFileSync(profilePath, 'utf-8');
    // Extract skill names from the "Available Skills" section.
    // Each line looks like:
    //   - `superpowers` (dispatching-parallel-agents sub-skill) — superpowers repo
    //   - `continuous-learning-v2` — Olympus native
    //
    // Count UNIQUE top-level skill names (the first backtick-quoted
    // token). So "superpowers" with 4 sub-skills counts as 1 skill, not 4.
    // This makes the mastered count consistent with the per-god breakdown.
    const skills: string[] = [];
    let capturing = false;
    for (const line of content.split('\n')) {
      if (line.startsWith('## Available Skills')) {
        capturing = true;
        continue;
      }
      if (line.startsWith('## ')) {
        capturing = false;
        continue;
      }
      if (!capturing) continue;
      // Match: - `skill-name` — the first backtick-quoted token is the
      // top-level skill name (e.g., "superpowers", "continuous-learning-v2").
      // Sub-skills in parentheses are NOT counted separately.
      const m = line.match(/^-\s+`([^`]+)`/);
      if (m) {
        skills.push(m[1]);
      }
    }
    // Dedupe — so "superpowers" appearing 4 times (with different sub-skills)
    // counts as 1 mastered skill, not 4.
    return [...new Set(skills)];
  } catch {
    return GOD_SKILLS[god] ?? [];
  }
}

export interface ActiveProjectContext {
  slug: string;
  name: string;
  path: string;
  stacks: string[];
}

/**
 * Walk all instinct .md files under 05_Auto_Learning/instincts/<god>/,
 * including tiered subdirectories (`seed/`, `empirical/`, `_archive/`).
 *
 * The node id is `instinct:<god>:<tier>/<basename>` (e.g.
 * `instinct:apollo:seed/use-openspec-for-planning`). The `<tier>/` prefix
 * disambiguates duplicate filenames across tiers.
 */
function loadAllInstincts(): any[] {
  const out: any[] = [];
  const instinctsDir = path.join(VAULT, '05_Auto_Learning', 'instincts');
  if (!fs.existsSync(instinctsDir)) return out;

  let godDirs: fs.Dirent[] = [];
  try { godDirs = fs.readdirSync(instinctsDir, { withFileTypes: true }); } catch { return out; }

  // Instinct files live in tiered subdirectories.
  const TIER_DIRS = ['seed', 'empirical', '_archive'];

  for (const godEntry of godDirs) {
    if (!godEntry.isDirectory()) continue;
    const godName = godEntry.name;
    const godDir = path.join(instinctsDir, godName);

    // Collect .md files from all three tier subdirectories.
    const collected: { tier: string; file: string; full: string }[] = [];
    for (const tier of TIER_DIRS) {
      const tierPath = path.join(godDir, tier);
      if (!fs.existsSync(tierPath)) continue;
      let tierFiles: string[] = [];
      try { tierFiles = fs.readdirSync(tierPath).filter(f => f.endsWith('.md')); } catch { continue; }
      for (const file of tierFiles) {
        collected.push({ tier, file, full: path.join(tierPath, file) });
      }
    }

    // Backward compat: if no tier subdirs were found, fall back to scanning
    // .md files directly under the god directory (the old v1 layout).
    if (collected.length === 0) {
      let directFiles: string[] = [];
      try { directFiles = fs.readdirSync(godDir).filter(f => f.endsWith('.md')); } catch { continue; }
      for (const file of directFiles) {
        collected.push({ tier: '', file, full: path.join(godDir, file) });
      }
    }

    for (const { tier, file, full } of collected) {
      if (tier === '_archive') continue; // archived instincts are memory, not UI nodes
      const fm = parseFrontmatter(full);
      if (typeof fm.confidence !== 'number') continue;

      const baseName = file.replace(/\.md$/, '');
      // Include the tier in the id (as a path-style prefix on the basename)
      // so seed/foo.md and empirical/foo.md don't collide. When tier is ''
      // (old layout), the id collapses to the original `instinct:<god>:<name>`.
      const id = tier
        ? `instinct:${godName}:${tier}/${baseName}`
        : `instinct:${godName}:${baseName}`;
      const scope = (typeof fm.scope === 'string' && ['global', 'stack', 'project'].includes(fm.scope))
        ? fm.scope as 'global' | 'stack' | 'project'
        : 'global';
      const stacks = Array.isArray(fm.stacks) ? fm.stacks : [];
      const projects = Array.isArray(fm.projects)
        ? fm.projects
        : (typeof fm.project === 'string' ? [fm.project] : []);

      out.push({
        id,
        god: godName,
        confidence: fm.confidence,
        scope,
        stacks,
        projects,
        last_used: typeof fm.last_used === 'string' ? fm.last_used : undefined,
        samples: typeof fm.samples === 'number' ? fm.samples : undefined,
        path: full,
        name: baseName.replace(/-/g, ' '),
        tier,
        kind: typeof fm.kind === 'string' ? fm.kind : (scope === 'project' ? 'project' : 'technical'),
        quick_circuit: fm.quick_circuit === true,
      });
    }
  }
  return out;
}

/**
 * Apply the scope filter (v1 rules, unchanged).
 */
function applyScopeFilter(instincts: any[], activeProject: ActiveProjectContext | null) {
  const CROSS_STACK_THRESHOLD = 0.85;
  const DECAY_90D = 0.1;
  const DECAY_180D = 0.2;
  const now = Date.now();

  const filtered: any[] = [];
  const stats = {
    total: instincts.length,
    visible: 0,
    hidden: 0,
    crossStack: 0,
    byScope: { global: { total: 0, visible: 0 }, stack: { total: 0, visible: 0 }, project: { total: 0, visible: 0 } },
    byRule: {} as Record<number, { total: number; visible: number }>,
  };

  for (const inst of instincts) {
    const scope = inst.scope ?? 'global';
    stats.byScope[scope].total++;

    let effectiveConfidence = inst.confidence;
    if (inst.last_used) {
      const last = new Date(inst.last_used).getTime();
      if (!isNaN(last)) {
        const daysSince = (now - last) / (1000 * 60 * 60 * 24);
        if (daysSince > 180) effectiveConfidence = Math.max(0, effectiveConfidence - DECAY_180D);
        else if (daysSince > 90) effectiveConfidence = Math.max(0, effectiveConfidence - DECAY_90D);
      }
    }

    let visible = false;
    let crossStack = false;
    let rule = 0;

    if (!activeProject) {
      if (scope === 'project') { visible = false; rule = 6; }
      else if (scope === 'global' && inst.stacks.length === 0) { visible = true; rule = 1; }
      else { visible = true; crossStack = true; rule = 6; }
    } else {
      const stackIntersect = inst.stacks.some((s: string) => activeProject.stacks.includes(s));
      if (scope === 'project') {
        visible = inst.projects.includes(activeProject.slug); rule = 4;
      } else if (scope === 'stack') {
        visible = stackIntersect; rule = 3;
      } else {
        if (inst.stacks.length === 0) { visible = true; rule = 1; }
        else if (stackIntersect) { visible = true; rule = 2; }
        else if (effectiveConfidence >= CROSS_STACK_THRESHOLD) { visible = true; crossStack = true; rule = 2; }
        else { visible = false; rule = 2; }
      }
    }

    if (!stats.byRule[rule]) stats.byRule[rule] = { total: 0, visible: 0 };
    stats.byRule[rule].total++;
    if (visible) {
      filtered.push({ ...inst, effectiveConfidence, crossStack });
      stats.visible++;
      stats.byScope[scope].visible++;
      stats.byRule[rule].visible++;
      if (crossStack) stats.crossStack++;
    } else { stats.hidden++; }
  }

  // v0.1.1 — performance + signal: the brain shows the best 120 visible
  // instincts (confidence first, then recency). Archived are never nodes.
  filtered.sort((a, b) => {
    const dc = (b.effectiveConfidence ?? 0) - (a.effectiveConfidence ?? 0);
    if (dc) return dc;
    return String(b.last_used ?? '').localeCompare(String(a.last_used ?? ''));
  });
  const MAX_VISIBLE = 120;
  if (filtered.length > MAX_VISIBLE) {
    stats.hidden += filtered.length - MAX_VISIBLE;
    filtered.length = MAX_VISIBLE;
    stats.visible = filtered.length;
  }
  return { filtered, stats };
}

/**
 * v2 NEW — Load knowledge nodes from 04_Knowledge/references/.
 *
 * Walks the references directory, reads each .md file's frontmatter for
 * a title, and creates a knowledge node. Visibility is determined by
 * isKnowledgeVisible() (stack filter).
 *
 * Returns the raw list (no filtering yet — filtering happens in buildGraph).
 */
function loadAllKnowledge(): { id: string; name: string; path: string; category: string; stack?: string }[] {
  const out: { id: string; name: string; path: string; category: string; stack?: string }[] = [];
  const refsDir = path.join(VAULT, '04_Knowledge', 'references');
  if (!fs.existsSync(refsDir)) return out;

  let categories: fs.Dirent[] = [];
  try { categories = fs.readdirSync(refsDir, { withFileTypes: true }); } catch { return out; }

  for (const cat of categories) {
    if (!cat.isDirectory()) continue;
    const catDir = path.join(refsDir, cat.name);
    let files: string[] = [];
    try { files = fs.readdirSync(catDir).filter(f => f.endsWith('.md')); } catch { continue; }

    for (const file of files) {
      const relPath = `${cat.name}/${file}`;
      const full = path.join(catDir, file);
      const fm = parseFrontmatter(full);
      const name = (fm.title || file.replace(/\.md$/, '').replace(/-/g, ' ')) as string;
      const stacks = KNOWLEDGE_STACK_MAP[relPath];
      out.push({
        id: `knowledge:${cat.name}/${file.replace(/\.md$/, '')}`,
        name,
        path: relPath,
        category: cat.name,
        stack: stacks && stacks.length > 0 ? stacks[0] : undefined,
      });
    }
  }
  return out;
}

/**
 * v2 — Build the 3D graph with PER-PROJECT BRAIN ATLAS.
 *
 * When activeProject is provided:
 *   - Adds a project HUB node (purple, frontal lobe, val=32)
 *   - Hides skills whose stacks don't match (via isSkillVisible)
 *   - Loads + filters knowledge nodes by stack (via isKnowledgeVisible)
 *   - Filters instincts by scope (v1 rules)
 *   - The project hub has delegation edges to all 8 gods
 *
 * When activeProject is null (browsing mode):
 *   - No project hub
 *   - All skills visible
 *   - All knowledge visible
 *   - Instincts filtered by browsing rules (project-bound hidden)
 */
function buildGraphUncached(activeProject?: ActiveProjectContext | null): GraphData {
  const nodes: GraphNode[] = [];
  const links: GraphLink[] = [];
  const activeStacks = activeProject?.stacks ?? [];
  const atlasStats = {
    gods: 0,
    skillsVisible: 0,
    skillsHidden: 0,
    knowledgeVisible: 0,
    knowledgeHidden: 0,
    instinctsVisible: 0,
    instinctsHidden: 0,
    projectHub: false,
    mode: (activeProject ? 'project' : 'browsing') as 'project' | 'browsing',
  };

  // ── v2: Project hub node (only when a project is active) ───────────
  if (activeProject) {
    nodes.push({
      id: `project:${activeProject.slug}`,
      name: activeProject.name,
      type: 'project',
      val: 32,
      color: COLORS.projectHub,
      description:
        `Project hub — ${activeProject.name} (${activeProject.slug}). ` +
        `Path: ${activeProject.path}. ` +
        `Stacks: [${activeProject.stacks.join(', ')}]. ` +
        `This node is the center of the project's brain atlas. ` +
        `All visible gods, skills, knowledge, and instincts are scoped to this project.`,
      projectHub: true,
      activeProject: activeProject.slug,
      stacks: activeProject.stacks,
      visibilityReason: 'active project hub',
    });
    atlasStats.projectHub = true;
  }

  // ── 10 god nodes ───────────────────────────────────────────────────
  for (const [id, meta] of Object.entries(GOD_META)) {
    const display = id.charAt(0).toUpperCase() + id.slice(1);
    nodes.push({
      id: `god:${id}`,
      name: display,
      type: 'god',
      god: id,
      icon: meta.icon,
      domain: meta.domain,
      model: meta.model,
      caveman: meta.caveman,
      army_size: meta.army,
      val: 28,
      color: COLORS.god,
      cold_start: true,
      historical_success_rate: 0,
      historical_sample_size: 0,
      description: `${display} — ${meta.domain}. Model class: ${meta.model}. Caveman: ${meta.caveman}. Army: ${meta.army} sub-agents.`,
      activeProject: activeProject?.slug,
      visibilityReason: 'orchestrator (always visible)',
    });
    atlasStats.gods++;

    // v2: project hub delegates to each god (purple particle edges)
    if (activeProject) {
      links.push({
        source: `project:${activeProject.slug}`,
        target: `god:${id}`,
        type: 'delegates',
        color: 'rgba(184, 155, 209, 0.5)', // purple @ 50%
        particles: true,
        width: 2,
        curvature: 0.2,
      });
    }
  }

  // Apollo delegates to the specialist gods + Callimachus (gold particle edges).
  // Apollo does NOT delegate routine work to Callimachus (he runs in the
  // background on session.idle), but the edge is rendered to show the
  // orchestrator's awareness of the vault curator.
  for (const id of Object.keys(GOD_META)) {
    if (id === 'apollo') continue;
    links.push({
      source: 'god:apollo',
      target: `god:${id}`,
      type: 'delegates',
      color: 'rgba(212, 165, 116, 0.4)',
      particles: true,
      width: 2,
      curvature: 0.15,
    });
  }

  // ── MASTERED skills only (not every skill in the install) ──
  // Each god's mastered skills are loaded from their vault-brain profile
  // (.opencode/vault-brain/mastered-skills/<god>.md).
  for (const god of Object.keys(GOD_META)) {
    const skills = loadMasteredSkills(god);
    for (const skill of skills) {
      const sid = `skill:${skill}`;

      // v2: stack filter
      const visibility = isSkillVisible(skill, activeStacks);
      if (!visibility.visible) {
        atlasStats.skillsHidden++;
        continue;
      }
      atlasStats.skillsVisible++;

      if (!nodes.find(n => n.id === sid)) {
        nodes.push({
          id: sid,
          name: skill,
          type: 'skill',
          god,
          importance: 8,
          val: 10,
          color: COLORS.skill,
          description:
            `Skill ${skill} — carried by ${god}. Source: ECC / Caveman / Impeccable (reused, not authored). ` +
            `Visibility: ${visibility.reason}.`,
          activeProject: activeProject?.slug,
          stacks: visibility.stacks,
          visibilityReason: visibility.reason,
        });
      }
      links.push({
        source: `god:${god}`,
        target: sid,
        type: 'carries',
        color: 'rgba(255,255,255,0.15)',
        width: 1,
        curvature: 0.2,
      });
    }
  }

  // ── #205: MCP satellites — the atlas can glow an equipped MCP ──────
  // The dispatch DNA names `mcp_enabled`; without a node the glow had
  // nothing to land on. Hermes is the MCP god; the link carries the
  // ownership. Names come from .mcp.json (the install's MCP registry).
  try {
    const mcpCfg = readJSON(path.join(OLYMPUS_ROOT, '.mcp.json'));
    const servers = mcpCfg?.mcpServers && typeof mcpCfg.mcpServers === 'object' ? Object.keys(mcpCfg.mcpServers) : [];
    for (const name of servers.slice(0, 40)) {
      const mid = `mcp:${name}`;
      if (nodes.some(n => n.id === mid)) continue;
      nodes.push({
        id: mid,
        name,
        type: 'mcp',
        god: 'hermes',
        val: 7,
        color: COLORS.mcp,
        description: `MCP server ${name} — carried by Hermes. Source: .mcp.json.`,
        activeProject: activeProject?.slug,
        visibilityReason: 'MCP registry',
      });
      links.push({
        source: 'god:hermes',
        target: mid,
        type: 'carries',
        color: 'rgba(95, 176, 184, 0.28)',
        width: 1,
        curvature: 0.25,
      });
    }
  } catch { /* the MCP registry is optional — never break the graph */ }

  // ── v2: Knowledge nodes (stack-filtered when project active) ───────
  const allKnowledge = loadAllKnowledge();
  for (const k of allKnowledge) {
    const visibility = isKnowledgeVisible(k.path, activeStacks);
    if (!visibility.visible) {
      atlasStats.knowledgeHidden++;
      continue;
    }
    atlasStats.knowledgeVisible++;

    nodes.push({
      id: k.id,
      name: k.name,
      type: 'knowledge',
      val: 8,
      color: k.stack ? COLORS.knowledgeStackScoped : COLORS.knowledge,
      description:
        `Knowledge — ${k.name} (${k.category}). ` +
        `Path: 04_Knowledge/references/${k.path}. ` +
        `Visibility: ${visibility.reason}.`,
      activeProject: activeProject?.slug,
      stacks: visibility.stacks,
      visibilityReason: visibility.reason,
    });

    // Link knowledge → most relevant god (by category)
    const categoryToGod: Record<string, string> = {
      backend: 'hephaestus',
      frontend: 'athena',
      devops: 'prometheus',
      security: 'artemis',
      testing: 'dionysus',
      integrations: 'hermes',
      planning: 'apollo',
      orchestration: 'atlas',
      design: 'athena',
      qa: 'dionysus',
      data: 'persephone',
      vault: 'callimachus',
      release: 'prometheus',
    };
    const targetGod = categoryToGod[k.category];
    if (targetGod) {
      links.push({
        source: `god:${targetGod}`,
        target: k.id,
        type: 'wiki',
        color: 'rgba(107, 174, 181, 0.3)',
        width: 1,
        curvature: 0.3,
      });
    }
  }

  // ── Instincts (v1 scope filter, unchanged) ─────────────────────────
  const allInstincts = loadAllInstincts();
  const { filtered, stats } = applyScopeFilter(allInstincts, activeProject ?? null);
  atlasStats.instinctsVisible = stats.visible;
  atlasStats.instinctsHidden = stats.hidden;

  for (const inst of filtered) {
    let color = COLORS.instinctHigh;
    if (inst.crossStack) color = COLORS.instinctCrossStack;
    else if (inst.scope === 'project') color = COLORS.instinctProjectBound;
    else if (inst.scope === 'stack') color = COLORS.instinctStackScoped;
    else if (inst.effectiveConfidence < 0.7) color = COLORS.instinctLow;
    else if (inst.effectiveConfidence < 0.4) color = COLORS.instinctBad;

    const val = Math.max(4, Math.min(14, 4 + inst.effectiveConfidence * 10));

    nodes.push({
      id: inst.id,
      name: inst.name,
      type: 'instinct',
      god: inst.god,
      confidence: inst.effectiveConfidence,
      scope: inst.scope,
      stacks: inst.stacks,
      projects: inst.projects,
      crossStack: inst.crossStack,
      val,
      color,
      description:
        `Instinct "${inst.name}" — owned by ${inst.god}. ` +
        `Scope: ${inst.scope}. ` +
        `Stacks: [${inst.stacks.join(', ')}]. ` +
        `Confidence: ${inst.effectiveConfidence.toFixed(2)}${inst.crossStack ? ' (cross-stack promoted)' : ''}. ` +
        (activeProject ? `Active project: ${activeProject.slug}.` : 'Browsing mode.'),
      activeProject: activeProject?.slug,
    });

    links.push({
      source: `god:${inst.god}`,
      target: inst.id,
      type: 'carries',
      color: inst.crossStack ? 'rgba(196, 162, 101, 0.3)' : 'rgba(123, 174, 142, 0.3)',
      width: 1,
      curvature: 0.25,
    });
  }

  return {
    nodes,
    links,
    scopeStats: stats,
    activeProjectSlug: activeProject?.slug ?? null,
    atlasStats,
  };
}

/**
 * Brain health KPIs. Includes scope + atlas breakdown.
 */
export function buildGraph(activeProject?: ActiveProjectContext | null): GraphData {
  const key = activeProject?.slug ?? '__browse__';
  const now = Date.now();
  if (graphCache && graphCache.key === key && now - graphCache.at < GRAPH_CACHE_TTL_MS) {
    return graphCache.graph;
  }
  const graph = buildGraphUncached(activeProject);
  graphCache = { at: now, key, graph };
  return graph;
}

/** Test/selection seam: drop the graph + health caches. */
export function invalidateGraphCache(): void {
  graphCache = null;
  healthCache = null;
}

export function brainHealth(graphData?: GraphData) {
  const now = Date.now();
  if (healthCache && now - healthCache.at < GRAPH_CACHE_TTL_MS) return healthCache.health;
  const graph = graphData ?? buildGraph();
  const instinctsDir = path.join(VAULT, '05_Auto_Learning', 'instincts');
  let instinctCount = 0;
  let archivedCount = 0;
  let quickCircuitCount = 0;
  let projectMemoryCount = 0;
  let avgConfidence = 0;
  let scopeBreakdown = { global: 0, stack: 0, project: 0 };
  // Per-god seed-instinct counts. Used to compute `mastered_skills`
  // as the SUM of per-god "Mastered" tier counts so the Vault Summary's
  // total matches the CompactInstinctTable per-god breakdown.
  const perGodSeedCount: Record<string, number> = {};
  try {
    if (fs.existsSync(instinctsDir)) {
      const godDirs = fs.readdirSync(instinctsDir, { withFileTypes: true }).filter(d => d.isDirectory());
      const confs: number[] = [];
      // Instinct files live in tiered subdirectories
      // (`seed/`, `empirical/`, `_archive/`), not at the god-root.
      const TIER_DIRS = ['seed', 'empirical', '_archive'];
      for (const godDir of godDirs) {
        const godName = godDir.name;
        let seedForThisGod = 0;
        for (const tier of TIER_DIRS) {
          const tierPath = path.join(instinctsDir, godName, tier);
          if (!fs.existsSync(tierPath)) continue;
          let tierFiles: string[] = [];
          try {
            tierFiles = fs.readdirSync(tierPath).filter(f => f.endsWith('.md'));
          } catch { continue; }
          for (const f of tierFiles) {
            // v0.1.6 — the status bar and the Vault Summary show ACTIVE
            // instincts (seed + empirical). The archive is memory, not a
            // live instinct: counting it here made a 242-instinct brain read
            // as 1,283 and hid the real quick-circuit count.
            if (tier === '_archive') {
              archivedCount++;
              continue;
            }
            instinctCount++;
            if (tier === 'seed') seedForThisGod++;
            const fm = parseFrontmatter(path.join(tierPath, f));
            if (fm.confidence) confs.push(parseFloat(fm.confidence) || 0);
            if (fm.quick_circuit === true || fm.quick_circuit === 'true') quickCircuitCount++;
            const scope = (typeof fm.scope === 'string' && ['global', 'stack', 'project'].includes(fm.scope))
              ? fm.scope as 'global' | 'stack' | 'project'
              : 'global';
            scopeBreakdown[scope]++;
          }
        }
        perGodSeedCount[godName] = seedForThisGod;
      }
      if (confs.length) avgConfidence = confs.reduce((s, c) => s + c, 0) / confs.length;
    }
  } catch {}

  // Skill counts: every SKILL.md under .opencode/skills/ counts as one
  // installed skill. The installer ships 64 ECC/ported skills; superpowers,
  // caveman, impeccable, and olympus-core are installed separately by the
  // installer into the same directory.
  //
  // Uses an explicit META_SKILL_NAMES filter instead of a brittle `-1`
  // hack. `using-superpowers` is the only meta-skill currently shipped,
  // but the filter is open-ended so future meta-skills can be added
  // without touching this code.
  const skillsRoot = path.join(OLYMPUS_ROOT, '.opencode', 'skills');
  // Count top-level skill directories (the canonical skill count).
  // Each directory under .opencode/skills/ is one skill. We count
  // directories (not recursive SKILL.md files) so sub-skills don't
  // inflate the count.
  const totalSkills = countSkillsRecursive(skillsRoot);

  // Agent counts: opencode.json is the single source of truth. 10 Olympus
  // gods (Apollo + 8 specialists + Callimachus + Atlas) + demigods (ECC + OLYMPUS-Extensions).
  const agents = countAgentsFromConfig();
  const evolved = countDir(path.join(VAULT, '05_Auto_Learning', 'evolved'));

  const projectsDir = path.join(VAULT, '02_Projects');
  let projectCount = 0;
  let activeProjectSlug: string | null = null;
  try {
    if (fs.existsSync(projectsDir)) {
      const entries = fs.readdirSync(projectsDir, { withFileTypes: true });
      for (const e of entries) {
        if (e.isDirectory() && fs.existsSync(path.join(projectsDir, e.name, 'project.md'))) {
          projectCount++;
        }
      }
    }
    const activeFile = path.join(os.homedir(), '.olympus', 'active-project.json');
    if (fs.existsSync(activeFile)) {
      const data = JSON.parse(fs.readFileSync(activeFile, 'utf-8'));
      activeProjectSlug = data.slug ?? null;
    }
  } catch {}

  const knowledgeCount = countKnowledgeFiles();

  // Canonical Olympus totals. Read from config files (not hardcoded)
  // so they stay accurate as the install evolves.
  const totalGods = countGods();
  const totalMcps = countMcps();
  const totalPlugins = countPlugins();
  const totalCommands = countCommands();
  const totalSubagents = Math.max(0, agents - totalGods);

  // `mastered_skills` uses the same source as the brain3d graph's skill
  // node count — the UNION of mastered skill names across all 10 gods.
  // `per_god_mastered_skills` keeps the per-god count (not deduplicated)
  // so the CompactInstinctTable shows how many skills each god declares.
  const perGodMasteredSkillCount: Record<string, number> = {};
  const uniqueMasteredSkills = new Set<string>();
  for (const god of Object.keys(GOD_META)) {
    const skills = loadMasteredSkills(god);
    perGodMasteredSkillCount[god] = skills.length;
    for (const s of skills) uniqueMasteredSkills.add(s);
  }
  const masteredSkillsTotal = uniqueMasteredSkills.size;

  // v0.1.7 — project memory is a separate lane. It never inflates the global
  // brain count, but the Vault panel can say how much scoped memory exists.
  try {
    const projectRoot = path.join(VAULT, '05_Auto_Learning', 'project-instincts');
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.isFile() && e.name.endsWith('.md')) projectMemoryCount++;
      }
    };
    if (fs.existsSync(projectRoot)) walk(projectRoot);
  } catch { /* best-effort */ }

  const health = {
    total_instincts: instinctCount,
    total_archived: archivedCount,
    total_quick_circuits: quickCircuitCount,
    total_project_memory: projectMemoryCount,
    avg_confidence: Math.round(avgConfidence * 100) / 100,
    orphans: 0,
    contradictions: 0,
    pending_evolutions: evolved,
    last_compaction: null as string | null,
    next_prune: 'weekly',
    total_skills: totalSkills,
    // `mastered_skills` + `per_god_mastered_skills` come from
    // `loadMasteredSkills(god)`, matching the brain3d graph.
    mastered_skills: masteredSkillsTotal,
    per_god_mastered_skills: perGodMasteredSkillCount,
    ecc_skills: totalSkills, // alias for backward-compat with the dashboard UI
    caveman_skills: 0, // caveman is installed separately; not counted here
    total_agents: agents,
    gods: totalGods,
    subagents: totalSubagents,
    scope_breakdown: scopeBreakdown,
    total_projects: projectCount,
    active_project: activeProjectSlug,
    total_knowledge: knowledgeCount,
    // Live canonical totals for the Vault Summary header.
    total_mcps: totalMcps,
    total_plugins: totalPlugins,
    total_commands: totalCommands,
  };
  healthCache = { at: Date.now(), health };
  return health;
}

/**
 * Count Olympus gods from opencode.json's agent block.
 *
 * A "god" is one of the 9 canonical Olympus gods (apollo, artemis, athena,
 * dionysus, hephaestus, hermes, persephone, prometheus, callimachus).
 * All other agents are demigods (unprefixed, e.g., 'build-resolver',
 * 'verifier-code', 'sast-scanner').
 */
function countGods(): number {
  const GOD_NAMES = ['apollo', 'atlas', 'artemis', 'athena', 'dionysus', 'hephaestus',
                      'hermes', 'persephone', 'prometheus', 'callimachus'];
  try {
    const cfgPath = path.join(OLYMPUS_ROOT, 'opencode.json');
    if (!fs.existsSync(cfgPath)) return 9;
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
    const agents = cfg?.agent;
    if (!agents || typeof agents !== 'object') return 9;
    return Object.keys(agents).filter(name => GOD_NAMES.includes(name)).length;
  } catch {
    return 9;
  }
}

/**
 * Count MCP servers from .mcp.json.
 */
function countMcps(): number {
  try {
    const mcpPath = path.join(OLYMPUS_ROOT, '.mcp.json');
    if (!fs.existsSync(mcpPath)) return 0;
    const cfg = JSON.parse(fs.readFileSync(mcpPath, 'utf-8'));
    const servers = cfg?.mcpServers;
    if (!servers || typeof servers !== 'object') return 0;
    return Object.keys(servers).length;
  } catch {
    return 0;
  }
}

/**
 * Count plugins from opencode.json's `plugin` array.
 * Each entry is a string (plugin path or npm package name).
 */
function countPlugins(): number {
  try {
    const cfgPath = path.join(OLYMPUS_ROOT, 'opencode.json');
    if (!fs.existsSync(cfgPath)) return 0;
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
    const plugins = cfg?.plugin;
    if (!Array.isArray(plugins)) return 0;
    return plugins.length;
  } catch {
    return 0;
  }
}

/**
 * Count slash-commands under .opencode/commands/.
 * Walks all subdirectories and counts .md files (each is a command).
 */
function countCommands(): number {
  const commandsRoot = path.join(OLYMPUS_ROOT, '.opencode', 'commands');
  let count = 0;
  function walk(dir: string) {
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const e of entries) {
        if (e.isDirectory()) {
          walk(path.join(dir, e.name));
        } else if (e.name.endsWith('.md')) {
          count++;
        }
      }
    } catch {}
  }
  walk(commandsRoot);
  return count;
}

/**
 * Count agents available to OLYMPUS. Returns the TOTAL count of agents
 * (gods + demigods), including demigod .txt files on disk that may not yet
 * be registered in opencode.json. This ensures the status bar reflects
 * what the user actually has available, not just what's registered.
 *
 * Gods are identified by the GOD_NAMES set. Demigods are unprefixed .txt
 * files under .opencode/prompts/agents/demigods/<god>/. We count all gods
 * in opencode.json plus all demigod .txt files on disk.
 */
function countAgentsFromConfig(): number {
  try {
    const cfgPath = path.join(OLYMPUS_ROOT, 'opencode.json');
    if (!fs.existsSync(cfgPath)) return 0;
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
    const agents = cfg?.agent;
    if (!agents || typeof agents !== 'object') return 0;

    const GOD_NAMES_SET = new Set([
      'apollo', 'atlas', 'artemis', 'athena', 'dionysus', 'hephaestus',
      'hermes', 'persephone', 'prometheus', 'callimachus',
    ]);

    // Count gods from opencode.json (identified by GOD_NAMES set)
    const godCount = Object.keys(agents).filter(name => GOD_NAMES_SET.has(name)).length;

    // Count demigod .txt files on disk (the canonical fleet)
    let demigodCount = 0;
    const demigodsDir = path.join(OLYMPUS_ROOT, '.opencode', 'prompts', 'agents', 'demigods');
    try {
      if (fs.existsSync(demigodsDir)) {
        for (const god of fs.readdirSync(demigodsDir)) {
          const godDir = path.join(demigodsDir, god);
          if (fs.statSync(godDir).isDirectory()) {
            demigodCount += fs.readdirSync(godDir).filter(f => f.endsWith('.txt')).length;
          }
        }
      }
    } catch {}

    // If demigod files found on disk, use godCount + demigodCount.
    // Otherwise fall back to registered count (for fresh installs without prompts).
    if (demigodCount > 0) {
      return godCount + demigodCount;
    }
    // Fallback: count all registered agents with descriptions
    return Object.entries(agents).filter(([, def]: [string, any]) =>
      def && typeof def === 'object' && typeof def.description === 'string' && def.description.length > 0
    ).length;
  } catch {
    return 0;
  }
}

/** v2 NEW — Count knowledge .md files under 04_Knowledge/references/. */
function countKnowledgeFiles(): number {
  const refsDir = path.join(VAULT, '04_Knowledge', 'references');
  if (!fs.existsSync(refsDir)) return 0;
  let count = 0;
  function walk(dir: string) {
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const e of entries) {
        if (e.isDirectory()) walk(path.join(dir, e.name));
        else if (e.name.endsWith('.md')) count++;
      }
    } catch {}
  }
  walk(refsDir);
  return count;
}

function countDir(dir: string): number {
  try { return fs.readdirSync(dir).filter(e => fs.statSync(path.join(dir, e)).isDirectory()).length; } catch { return 0; }
}

/** Count skill directories recursively — skills can be nested (e.g. <category>/<skill>/). */
function countSkillsRecursive(dir: string): number {
  try {
    if (!fs.existsSync(dir)) return 0;
    let count = 0;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const e of entries) {
      if (e.isDirectory()) {
        // A skill directory is one that contains a .md file (the skill definition).
        // Check if this dir has any .md files directly inside it.
        const subEntries = fs.readdirSync(path.join(dir, e.name), { withFileTypes: true });
        const hasMd = subEntries.some(se => se.isFile() && se.name.endsWith('.md'));
        if (hasMd) {
          count++; // This is a skill directory.
        } else {
          // No .md files directly — recurse into it (it's a category folder).
          count += countSkillsRecursive(path.join(dir, e.name));
        }
      }
    }
    return count;
  } catch { return 0; }
}

/**
 * Count top-level skill directories under .opencode/skills/.
 * Each immediate subdirectory is one skill. This is the canonical
 * skill count surfaced in the status bar and Vault Summary.
 */
function countTopLevelSkillDirs(dir: string): number {
  try {
    if (!fs.existsSync(dir)) return 0;
    return fs.readdirSync(dir, { withFileTypes: true })
      .filter(e => e.isDirectory())
      .length;
  } catch { return 0; }
}

/**
 * Meta-skills are skills that teach HOW to use the system itself, not how
 * to do real work. They're installed as SKILL.md files in .opencode/skills/
 * but shouldn't be counted as part of the "real" skill arsenal.
 *
 * Replaces a brittle `-1` hack in brainHealth(). Open-ended list so future
 * meta-skills can be added without touching countSkillsRecursive.
 */
const META_SKILL_NAMES = ['using-superpowers'];
function countMetaSkills(skillsRoot: string): number {
  try {
    if (!fs.existsSync(skillsRoot)) return 0;
    let count = 0;
    for (const name of META_SKILL_NAMES) {
      const skillDir = path.join(skillsRoot, name);
      if (fs.existsSync(skillDir) && fs.existsSync(path.join(skillDir, 'SKILL.md'))) {
        count++;
      } else {
        // Also check the superpowers/ subdirectory (using-superpowers ships
        // under skills/superpowers/using-superpowers/SKILL.md).
        const nested = path.join(skillsRoot, 'superpowers', name);
        if (fs.existsSync(nested) && fs.existsSync(path.join(nested, 'SKILL.md'))) {
          count++;
        }
      }
    }
    return count;
  } catch { return 0; }
}
function countFiles(dir: string, ext: string): number {
  try { return fs.readdirSync(dir).filter(f => f.endsWith(ext)).length; } catch { return 0; }
}

/**
 * Per-god LLM cost tracking. (Unchanged from v1.)
 */
export interface GodCost {
  god: string;
  icon: string;
  model: string;
  /** #179: REAL provider steps only (tool '_step-finish_' / source
   *  'sdk-event') — per-tool heuristic estimates never inflate the
   *  request count (or the GO cap math). */
  requests: number;
  /** #179: REAL-row token usage only (provider-reported). */
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  /** #179 additive: real + estimated — the sum of the two split figures
   *  below; dashboards must label the parts, never sum them silently. */
  spend: number;
  spendRealUsd: number;
  spendEstimatedUsd: number;
  /** #179 additive: reasoning + cache-write tokens (real rows). */
  reasoningTokens: number;
  cachedWriteTokens: number;
  cap5h: number | null;
  pctOfCap: number | null;
  avgLatencyMs: number;
  successRate: number;
  sparkline: number[];
}

// Canonical 10-god list. Mirrors src/lib/olympus-store.ts.
const GOD_ICON_KEYS = GOD_IDS_LIST();
function GOD_IDS_LIST(): string[] {
  return ['apollo','atlas','hephaestus','athena','hermes','artemis','dionysus','persephone','prometheus','callimachus'];
}

// Per-god model IDs — DYNAMIC: reads the current strategy from
// ~/.olympus/llm-providers.json and uses LLM_STRATEGIES to resolve
// the correct model per god. Falls back to go-balanced if no config.
function getGodModelClasses(): Record<string, string> {
  // Default to go-balanced
  let strategy: string = 'go-balanced';

  // Read the strategy from llm-providers.json
  try {
    const file = path.join(os.homedir(), '.olympus', 'llm-providers.json');
    if (fs.existsSync(file)) {
      const cfg = JSON.parse(fs.readFileSync(file, 'utf-8'));
      if (cfg.strategy) strategy = cfg.strategy;
    }
  } catch {}

  // Read per-god overrides from llm-providers.json
  let overrides: Record<string, { class?: string; provider_model?: string }> = {};
  try {
    const file = path.join(os.homedir(), '.olympus', 'llm-providers.json');
    if (fs.existsSync(file)) {
      const cfg = JSON.parse(fs.readFileSync(file, 'utf-8'));
      overrides = cfg.per_god_overrides || {};
    }
  } catch {}

  // Get the strategy's god models (the module is imported at the top; the
  // old inline require() broke the ESM runtime test and was redundant).
  const strategyConfig = (LLM_STRATEGIES as any)[strategy];
  const baseModels: Record<string, string> = strategyConfig?.gods || {
    apollo:      'opencode-go/glm-5.3-flash',
    atlas:       'opencode-go/hy3',
    hephaestus:  'opencode-go/deepseek-v4.1-flash',
    athena:      'opencode-go/deepseek-v4.1-flash',
    hermes:      'opencode-go/mimo-v2.6-flash',
    artemis:     'opencode-go/glm-5.3-flash',
    dionysus:    'opencode-go/glm-5.3-flash',
    persephone:  'opencode-go/deepseek-v4.1-flash',
    prometheus:  'opencode-go/mimo-v2.6-flash',
    callimachus: 'opencode-go/glm-5.3-flash',
  };

  // Apply per-god overrides (from the Settings dialog)
  for (const [god, override] of Object.entries(overrides)) {
    if (override?.class) {
      baseModels[god] = override.class;
    }
  }

  // Everything stays within the GO plan. Callimachus uses DeepSeek V4 Flash
  // (from BUILTIN_STRATEGIES) — no override.

  return baseModels;
}

function emptyGodCosts(): GodCost[] {
  // Use dynamic model classes instead of hardcoded.
  const godModels = getGodModelClasses();
  return GOD_ICON_KEYS.map(god => ({
    god, icon: god, model: godModels[god] || 'opencode-go/glm-5.2',
    requests: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0,
    spend: 0, spendRealUsd: 0, spendEstimatedUsd: 0,
    reasoningTokens: 0, cachedWriteTokens: 0,
    cap5h: null, pctOfCap: null, avgLatencyMs: 0, successRate: 0, sparkline: [],
  }));
}

/** The 5h rolling window every cost figure below aggregates over. */
const COST_WINDOW_MS = 5 * 60 * 60 * 1000;

/**
 * #179: a cost.jsonl row is REAL when it came from the provider via a
 * step-finish event (tool sentinel '_step-finish_' or source 'sdk-event'
 * — the olympus-hooks.ts writers). Everything else is a heuristic
 * per-tool ESTIMATE (source 'estimate') and must never be summed with
 * real spend without a label.
 */
function isRealCostRow(ev: any): boolean {
  return ev?.tool === '_step-finish_' || ev?.source === 'sdk-event';
}

/**
 * v0.1.0 — THE COST LEDGER IS 25 MB AND GROWS FOREVER.
 *
 * The dashboard reads cost.jsonl every 10s. Re-reading + parsing 75k rows on
 * every poll was the reason the Cost panel timed out (5s abort) and fell back
 * to "0 requests / Reconnecting" while the terminal already showed $0.91.
 * This cache reads the file ONCE, then only the appended bytes; a 5h/24h/30d
 * query filters the cached rows. Rotations/truncations reset it.
 */
const COST_CACHE_MAX_AGE_MS = 31 * 24 * 3600_000;
interface CostFileCache { file: string; size: number; rest: string; rows: any[] }
let costFileCache: CostFileCache | null = null;

function readCostFileRows(file: string): any[] {
  let st: fs.Stats;
  try { st = fs.statSync(file); } catch { return []; }
  if (!costFileCache || costFileCache.file !== file || st.size < costFileCache.size) {
    costFileCache = { file, size: 0, rest: '', rows: [] };
  }
  if (st.size > costFileCache.size) {
    let text = '';
    try {
      const fd = fs.openSync(file, 'r');
      const len = st.size - costFileCache.size;
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, costFileCache.size);
      fs.closeSync(fd);
      text = buf.toString('utf8');
    } catch {
      return costFileCache.rows;
    }
    const lines = (costFileCache.rest + text).split('\n');
    costFileCache.rest = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const ev = JSON.parse(line);
        const ts = new Date(ev.ts).getTime();
        if (!Number.isFinite(ts)) continue;
        costFileCache.rows.push(ev);
      } catch { /* one malformed line never hides the rest */ }
    }
    costFileCache.size = st.size;
    // Bound memory: keep the current 31-day window only.
    if (costFileCache.rows.length > 120_000) {
      const cutoff = Date.now() - COST_CACHE_MAX_AGE_MS;
      costFileCache.rows = costFileCache.rows.filter((r) => {
        const t = new Date(r?.ts).getTime();
        return Number.isFinite(t) && t >= cutoff;
      });
    }
  }
  return costFileCache.rows;
}

/**
 * Parse the cost.jsonl rows inside the rolling window. Shared by the
 * aggregate (readRealCosts) and the per-god rows (readGodCosts) so one
 * disk read feeds both.
 */
function readCostRows(windowMs: number = COST_WINDOW_MS): any[] {
  const costFile = path.join(METRICS_DIR, 'cost.jsonl');
  const cutoff = Date.now() - windowMs;
  const all = readCostFileRows(costFile);
  const rows: any[] = [];
  for (const ev of all) {
    const ts = new Date(ev?.ts).getTime();
    if (!Number.isFinite(ts) || ts < cutoff) continue;
    rows.push(ev);
  }
  // v0.0.29 — THE HOPS WERE INVISIBLE. The walk's children are spawn
  // `opencode run` processes: their step-finish events never reached this
  // file (the 2026-10-31 specimen: a 29-minute Athena hop with 5,766 output
  // tokens produced ZERO cost rows, so the dashboard read Athena = 0 while
  // the walk burned tokens). The append-only hop telemetry already carries
  // (god, lane, tokensIn, tokensOut) — synthesize the same row shape here,
  // tagged `hop-telemetry`, and skip any session that already reported
  // (no double count when the child hook does fire).
  try {
    const seenSessions = new Set(rows.map((r) => r?.session_id).filter(Boolean));
    // v0.1.27 — read EVERY project's telemetry, not just the globally active
    // one. In multi-project mode the overnight AIME + 7badger spend was
    // invisible whenever 7badger happened to be the active tab.
    const projectsRoot = path.join(getVaultRoot(), '02_Projects');
    let slugs: string[] = [];
    try {
      slugs = fs.readdirSync(projectsRoot, { withFileTypes: true })
        .filter((d) => d.isDirectory() && !d.name.startsWith('_') && !d.name.startsWith('.'))
        .map((d) => d.name);
    } catch { /* no vault = no hop telemetry */ }
    const cutoff = Date.now() - windowMs;
    for (const slug of slugs) {
      const telemetry = path.join(projectsRoot, slug, '.olympus-hop-telemetry.jsonl');
      if (!fs.existsSync(telemetry)) continue;
      for (const line of fs.readFileSync(telemetry, 'utf-8').split('\n')) {
        if (!line.trim()) continue;
        try {
          const h = JSON.parse(line);
          const ts = new Date(h.ts).getTime();
          if (!Number.isFinite(ts) || ts < cutoff) continue;
          if (h.sessionId && seenSessions.has(h.sessionId)) continue;
          const model = String(h.lane || 'unknown');
          const input = Number(h.tokensIn) || 0;
          const output = Number(h.tokensOut) || 0;
          rows.push({
            ts: h.ts,
            god: String(h.god || 'global'),
            model,
            tool: '_step-finish_',
            input_tokens: input,
            output_tokens: output,
            reasoning_tokens: 0,
            cached_tokens: 0,
            cache_write_tokens: 0,
            spend_usd: 0,
            spend_estimated_usd: priceTokens(model, { input, output }).spendUsd,
            latency_ms: typeof h.durationMs === 'number' ? h.durationMs : null,
            success: h.status === 'completed',
            source: 'hop-telemetry',
            session_id: h.sessionId || null,
            message_id: null,
            project: slug,
          });
        } catch { /* one malformed line never hides the rest */ }
      }
    }
  } catch { /* telemetry is additive — never breaks the aggregate */ }
  return rows;
}

/** #179: the aggregate over the window — real and estimated NEVER mixed. */
export interface RealCostAggregate {
  /** Provider-reported spend (step-finish rows) — $0.00 on free lanes,
   *  honestly. */
  spendRealUsd: number;
  /** Heuristic per-tool estimates — labeled, never summed silently. */
  spendEstimatedUsd: number;
  /** REAL-row token usage, reasoning + cache fields included (#179). */
  tokens: { input: number; output: number; reasoning: number; cachedRead: number; cachedWrite: number };
  /** REAL provider steps only (#179) — never the per-tool estimates. */
  requests: number;
  /** The aggregation window (ms) every figure above covers. */
  windowMs: number;
}

/**
 * readRealCosts — #179: the aggregate cost truth over the 5h window,
 * SPLIT by row class. REAL rows (tool '_step-finish_' / source
 * 'sdk-event') carry the provider-reported spend; every other row is a
 * heuristic estimate. The two figures are returned separately —
 * consumers label both, they never sum them silently.
 */
function readRealCosts(rows: any[] = readCostRows()): RealCostAggregate {
  const agg: RealCostAggregate = {
    spendRealUsd: 0,
    spendEstimatedUsd: 0,
    tokens: { input: 0, output: 0, reasoning: 0, cachedRead: 0, cachedWrite: 0 },
    requests: 0,
    windowMs: COST_WINDOW_MS,
  };
  for (const ev of rows) {
    const spend = typeof ev.spend_usd === 'number' ? ev.spend_usd : 0;
    const listValue = typeof ev.spend_estimated_usd === 'number' ? ev.spend_estimated_usd : 0;
    if (isRealCostRow(ev)) {
      agg.requests++;
      agg.spendRealUsd += spend;
      // v0.0.29: a subscription plan reports $0 provider cost but carries a
      // real token count — its list-price value is an ESTIMATE, never mixed
      // silently into the provider figure.
      agg.spendEstimatedUsd += listValue;
      agg.tokens.input += ev.input_tokens || 0;
      agg.tokens.output += ev.output_tokens || 0;
      agg.tokens.reasoning += ev.reasoning_tokens || 0;
      agg.tokens.cachedRead += ev.cached_tokens || 0;
      agg.tokens.cachedWrite += ev.cache_write_tokens || 0;
    } else {
      agg.spendEstimatedUsd += spend;
    }
  }
  // v0.0.29: cents-rounding hid sub-cent usage ($0.0016 → $0.00). Keep four
  // decimals so the counter tells the truth on cheap lanes.
  agg.spendRealUsd = Math.round(agg.spendRealUsd * 10000) / 10000;
  agg.spendEstimatedUsd = Math.round(agg.spendEstimatedUsd * 10000) / 10000;
  return agg;
}

/**
 * The per-god cost rows for the dashboard (the old readRealCosts body,
 * split per #179): requests + token columns count REAL provider steps
 * only; spend splits into spendRealUsd / spendEstimatedUsd with `spend`
 * kept as their sum (the total matches the sum of its parts). The
 * sparkline stays the all-rows activity pulse it always was.
 */
function readGodCosts(rows: any[] = readCostRows()): GodCost[] {
  const costs = emptyGodCosts();
  // v0.1.22 — the Cost table must show the model opencode.json ACTUALLY
  // applies, not the static GOD_META default. The v0.1.21 report showed the
  // GO base map in Cost while Settings showed the GO Plus map: both screens
  // were "right" about different sources. The applied config is the source
  // of truth; GOD_META remains the fallback when the file is unreadable.
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(OLYMPUS_ROOT, 'opencode.json'), 'utf-8'));
    for (const c of costs) {
      const applied = cfg?.agent?.[c.god]?.model;
      if (typeof applied === 'string' && applied.trim()) {
        c.model = applied.trim().replace(/^["']|["']$/g, '');
      }
    }
  } catch { /* no config — the static fallback stands */ }
  const byGod: Record<string, {
    requests: number; allRows: number; input: number; output: number;
    cached: number; cacheWrite: number; reasoning: number;
    spendReal: number; spendEstimated: number;
    latencies: number[]; successes: number;
  }> = {};
  const tickBuckets: Record<string, number[]> = {};

  for (const ev of rows) {
    // Issue #25: "ecc" was a phantom god written whenever a call had no
    // identifiable agent. Newer lines say "global"; fold the history into
    // the same bucket so the two do not read as two different things.
    const rawGod = typeof ev.god === 'string' ? ev.god : '';
    const god = rawGod === 'ecc' ? 'global' : rawGod;
    if (!god) continue;
    if (!byGod[god]) byGod[god] = {
      requests: 0, allRows: 0, input: 0, output: 0, cached: 0, cacheWrite: 0,
      reasoning: 0, spendReal: 0, spendEstimated: 0, latencies: [], successes: 0,
    };
    const r = byGod[god];
    const spend = typeof ev.spend_usd === 'number' ? ev.spend_usd : 0;
    const listValue = typeof ev.spend_estimated_usd === 'number' ? ev.spend_estimated_usd : 0;
    if (isRealCostRow(ev)) {
      r.requests++;
      r.input += ev.input_tokens || 0;
      r.output += ev.output_tokens || 0;
      r.cached += ev.cached_tokens || 0;
      r.cacheWrite += ev.cache_write_tokens || 0;
      r.reasoning += ev.reasoning_tokens || 0;
      r.spendReal += spend;
      r.spendEstimated += listValue;
    } else {
      r.spendEstimated += spend;
    }
    r.allRows++;
    if (ev.latency_ms) r.latencies.push(ev.latency_ms);
    if (ev.success) r.successes++;
    if (!tickBuckets[god]) tickBuckets[god] = new Array(12).fill(0);
    const ts = new Date(ev.ts).getTime();
    const windowStart = Date.now() - COST_WINDOW_MS;
    const bucketIdx = Math.min(11, Math.max(0, Math.floor((ts - windowStart) / (COST_WINDOW_MS / 12))));
    tickBuckets[god][bucketIdx] += spend;
  }

  for (const c of costs) {
    const r = byGod[c.god];
    if (!r) continue;
    c.requests = r.requests;
    c.inputTokens = r.input;
    c.outputTokens = r.output;
    c.cachedTokens = r.cached;
    c.cachedWriteTokens = r.cacheWrite;
    c.reasoningTokens = r.reasoning;
    // v0.0.29: four decimals — sub-cent lanes must not read as $0.00.
    c.spendRealUsd = Math.round(r.spendReal * 10000) / 10000;
    c.spendEstimatedUsd = Math.round(r.spendEstimated * 10000) / 10000;
    c.spend = Math.round((r.spendReal + r.spendEstimated) * 10000) / 10000;
    c.avgLatencyMs = r.latencies.length ? Math.round(r.latencies.reduce((s, l) => s + l, 0) / r.latencies.length) : 0;
    // Success rate rides every row (the step-finish rows never fail — the
    // per-tool rows carry the tool success/failure signal), over its own
    // all-rows denominator.
    c.successRate = r.allRows ? Math.round((r.successes / r.allRows) * 100) / 100 : 0;
    c.sparkline = tickBuckets[c.god] || [];
  }

  // Issue #25: "global" is not one of the ten gods, so the loop above (which
  // walks the god list) cannot emit it — unattributed spend would stay
  // invisible in the totals. Append it as its own line when it exists.
  const globalRow = byGod['global'];
  if (globalRow) {
    costs.push({
      god: 'global', icon: 'global',
      model: 'unattributed',
      requests: globalRow.requests,
      inputTokens: globalRow.input,
      outputTokens: globalRow.output,
      cachedTokens: globalRow.cached,
      cachedWriteTokens: globalRow.cacheWrite,
      reasoningTokens: globalRow.reasoning,
      spendRealUsd: Math.round(globalRow.spendReal * 10000) / 10000,
      spendEstimatedUsd: Math.round(globalRow.spendEstimated * 10000) / 10000,
      spend: Math.round((globalRow.spendReal + globalRow.spendEstimated) * 10000) / 10000,
      cap5h: null, pctOfCap: 0,
      avgLatencyMs: globalRow.latencies.length
        ? Math.round(globalRow.latencies.reduce((s, l) => s + l, 0) / globalRow.latencies.length)
        : 0,
      successRate: globalRow.allRows
        ? Math.round((globalRow.successes / globalRow.allRows) * 100) / 100
        : 0,
      sparkline: tickBuckets['global'] || [],
    });
  }
  return costs;
}

export interface ProviderInfo {
  name: string;
  type: string;
  limits: string | Record<string, string>;
  cost_per_1m_tokens: { input: number; output: number };
  isFree: boolean;
  displayName: string;
  capsDisplay: string;
}

export function getProviderInfo(): ProviderInfo {
  const file = path.join(os.homedir(), '.olympus', 'llm-providers.json');
  let cfg: any = null;
  try {
    if (fs.existsSync(file)) cfg = JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch {}
  if (!cfg) {
    try {
      const providersFile = path.join(OLYMPUS_ROOT, '.opencode', 'llm-providers.json');
      if (fs.existsSync(providersFile)) cfg = JSON.parse(fs.readFileSync(providersFile, 'utf-8'));
    } catch {}
  }

  // The ACTIVE STRATEGY drives what the Cost screen shows. OLYMPUS no longer
  // routes everything through the GO plan:
  //   - free-*/custom-* strategies → FREE (no spend, no caps — tokens only)
  //   - zen-* strategies → OpenCode ZEN (pay-as-you-go, no request caps)
  //   - go-* strategies → the GO plan (flat $12/5h · $30/week · $60/month caps)
  const strategy = (cfg?.strategy as string) || 'go-balanced';
  const stratCfg = LLM_STRATEGIES[strategy as keyof typeof LLM_STRATEGIES];
  const isFree = strategy.startsWith('free-') || strategy.startsWith('custom-');

  if (isFree) {
    const label = stratCfg?.label || strategy;
    return {
      name: strategy, type: 'free',
      limits: 'free',
      cost_per_1m_tokens: { input: 0, output: 0 },
      isFree: true,
      displayName: `Provider: ${label} — free tier`,
      capsDisplay: 'free · no caps · live-refreshed models',
    };
  }

  if (stratCfg?.plan === 'ZEN') {
    return {
      name: strategy, type: 'opencode',
      limits: 'pay-as-you-go',
      cost_per_1m_tokens: { input: 0, output: 0 },
      isFree: false,
      displayName: 'Provider: OpenCode ZEN (pay-as-you-go)',
      capsDisplay: 'pay-as-you-go · no request caps',
    };
  }

  // GO plan — the only capped tier ($12/5h · $30/week · $60/month).
  const name = cfg?.default || 'opencode-go';
  const prov = cfg?.providers?.[name] || {};
  const limits = prov.limits || 'unknown';
  return {
    name, type: prov.type || 'opencode', limits,
    cost_per_1m_tokens: prov.cost_per_1m_tokens || { input: 0.14, output: 0.28 },
    isFree: false,
    displayName: 'Provider: opencode-go (GO plan)',
    capsDisplay: 'per-model caps (5h = 20% of the model monthly cap) · invoice not exposed',
  };
}

export function godCosts(project?: string | null): GodCost[] {
  const rows = readCostRows();
  if (!project) return readGodCosts(rows);
  const bySession = conversationProjectMap();
  return readGodCosts(rows.filter((r) => {
    if (typeof r?.project === 'string' && r.project) return r.project === project;
    const sid = typeof r?.session_id === 'string' ? r.session_id : null;
    return sid ? bySession.get(sid) === project : false;
  }));
}

/**
 * v0.1.27 — session_id -> project from the persisted conversation map. The
 * warm OpenCode process has one fixed cwd, so the cost ledger's `project`
 * column is empty for chat rows; the conversation map is the truthful join.
 */
function conversationProjectMap(): Map<string, string> {
  // v0.1.40.1 — all per-project maps + the legacy file. The old global-only
  // read attributed every new session to no project (cost/benchmark wrong).
  const map = new Map<string, string>();
  try {
    for (const row of allSessionRecords()) {
      if (row.record.sessionId && row.project) map.set(row.record.sessionId, row.project);
    }
  } catch { /* no map = no project attribution, never a crash */ }
  return map;
}

export function costSummary(opts: { sinceMs?: number; project?: string | null } = {}) {
  // One disk read feeds both views (#179): the split aggregate and the
  // per-god rows. A benchmark session boundary filters here, so a "new
  // session" really starts from zero without deleting history.
  const sinceMs = Number.isFinite(opts.sinceMs) && (opts.sinceMs as number) > 0 ? (opts.sinceMs as number) : 0;
  // v0.0.87 — the 7d/30d tabs were filtering a 5h read. Read the full month
  // once (the TTL cache absorbs it) and let the window filter below decide.
  const allRows = readCostRows(31 * 24 * 3600_000);
  let rows = sinceMs
    ? allRows.filter((r) => {
        const t = new Date(r?.ts).getTime();
        return Number.isFinite(t) && t >= sinceMs;
      })
    : allRows;
  // v0.1.27 — a project tab's Cost panel reads only its project. A row with
  // an explicit `project` (hop telemetry/spawn) wins; a chat row joins on
  // its session_id through the persisted conversation map.
  const projectFilter = typeof opts.project === 'string' && opts.project.trim()
    ? opts.project.trim().toLowerCase()
    : null;
  if (projectFilter) {
    const bySession = conversationProjectMap();
    rows = rows.filter((r) => {
      if (typeof r?.project === 'string' && r.project) return r.project === projectFilter;
      const sid = typeof r?.session_id === 'string' ? r.session_id : null;
      return sid ? bySession.get(sid) === projectFilter : false;
    });
  }
  const real = readRealCosts(rows);
  const costs = readGodCosts(rows);
  const prov = getProviderInfo();
  const totalSpend = costs.reduce((s, c) => s + c.spend, 0);
  const totalReqs = costs.reduce((s, c) => s + c.requests, 0);
  const totalInput = costs.reduce((s, c) => s + c.inputTokens, 0);
  const totalOutput = costs.reduce((s, c) => s + c.outputTokens, 0);
  const activeCosts = costs.filter(c => c.requests > 0);
  const avgLatency = activeCosts.length ? Math.round(activeCosts.reduce((s, c) => s + c.avgLatencyMs, 0) / activeCosts.length) : 0;
  const avgSuccess = activeCosts.length ? Math.round((activeCosts.reduce((s, c) => s + c.successRate, 0) / activeCosts.length) * 100) / 100 : 0;
  // v0.0.30 — THE $12/5h AGGREGATE WAS FICTION. The GO plan's documented
  // limits are PER MODEL (5h = 20% of that model's monthly dollar cap; the
  // monthly caps differ: $80 for DeepSeek V4.1 Flash, $60 for Kimi/Qwen, …).
  // A single $12 bar across a mixed roster was neither an invoice nor a cap.
  // Hide the aggregate until the per-model table lands (issue A2); the
  // per-god rows still show step cost + list value with their own labels.
  const cap5hTotal = null;
  // v0.0.87 — the cost screen's time series + recent requests. Both come from
  // the same rows the table already uses (no new source, no invented number).
  const now = Date.now();
  const stepRows = rows.filter((r) => r?.tool === '_step-finish_' && isRealCostRow(r));
  // Hourly for a day, 6-hour for a week, daily for a month — the chart must
  // not pretend a 30-day window is 24 hours.
  const spanMs = sinceMs > 0 ? Math.max(3600_000, now - sinceMs) : 24 * 3600_000;
  const bucketMs = spanMs <= 24 * 3600_000 ? 3600_000
    : spanMs <= 7 * 24 * 3600_000 ? 6 * 3600_000
    : 24 * 3600_000;
  const bucketCount = Math.max(1, Math.min(31, Math.ceil(spanMs / bucketMs)));
  const lastBucket = Math.floor(now / bucketMs) * bucketMs;
  const buckets = new Map<number, { input: number; output: number; requests: number; spend: number }>();
  for (const r of stepRows) {
    const t = new Date(r?.ts).getTime();
    if (!Number.isFinite(t)) continue;
    const key = Math.floor(t / bucketMs) * bucketMs;
    if (key < lastBucket - (bucketCount - 1) * bucketMs || key > lastBucket) continue;
    const b = buckets.get(key) ?? { input: 0, output: 0, requests: 0, spend: 0 };
    b.input += Number(r.input_tokens ?? 0);
    b.output += Number(r.output_tokens ?? 0);
    b.requests += 1;
    b.spend += Number(r.spend_usd ?? 0) + Number(r.spend_estimated_usd ?? 0);
    buckets.set(key, b);
  }
  const hourly = Array.from({ length: bucketCount }, (_, i) => {
    const key = lastBucket - (bucketCount - 1 - i) * bucketMs;
    const b = buckets.get(key) ?? { input: 0, output: 0, requests: 0, spend: 0 };
    return { ts: new Date(key).toISOString(), ...b };
  });
  const providerOfModel = (model: unknown): string => {
    const m = String(model ?? '');
    if (m.startsWith('@cf/') || m.startsWith('cloudflare/')) return 'cloudflare';
    const slash = m.indexOf('/');
    if (slash > 0) return m.slice(0, slash);
    return m || 'unknown';
  };
  const providerBuckets = new Map<string, { id: string; requests: number; input: number; output: number; cached: number; stepUsd: number; listUsd: number }>();
  for (const r of stepRows) {
    const id = providerOfModel(r.model);
    const b = providerBuckets.get(id) ?? { id, requests: 0, input: 0, output: 0, cached: 0, stepUsd: 0, listUsd: 0 };
    b.requests += 1;
    b.input += Number(r.input_tokens ?? 0);
    b.output += Number(r.output_tokens ?? 0);
    b.cached += Number(r.cached_tokens ?? 0);
    b.stepUsd += Number(r.spend_usd ?? 0);
    b.listUsd += Number(r.spend_estimated_usd ?? 0);
    providerBuckets.set(id, b);
  }
  const providers = [...providerBuckets.values()].sort((a, b) => b.requests - a.requests);
  const recent = stepRows.slice(-12).reverse().map((r) => ({
    ts: String(r.ts ?? ''),
    god: String(r.god ?? 'global'),
    provider: providerOfModel(r.model),
    model: String(r.model ?? '').replace(/^opencode-go\//, ''),
    input: Number(r.input_tokens ?? 0),
    output: Number(r.output_tokens ?? 0),
    cached: Number(r.cached_tokens ?? 0),
    stepUsd: Number(r.spend_usd ?? 0),
    listUsd: Number(r.spend_estimated_usd ?? 0),
  }));
  // #179 + #181: the cap tracks REAL provider-reported spend (the metered
  // figure the step-finish rows carry) — heuristic estimates never count
  // against the cap.
  const pctOfCap = cap5hTotal != null ? Math.round((real.spendRealUsd / cap5hTotal) * 100) : null;
  return {
    /** Mixed total (real + estimated) — kept for compatibility; the split
     *  figures below are the honest display pair. */
    totalSpend: Math.round(totalSpend * 10000) / 10000,
    /** #179: the split figures — Real is provider-reported spend (honestly
     *  $0.00 on free lanes), Estimated is the heuristic per-tool figure.
     *  Consumers show "Real $X · Est $Y", never a silent sum. */
    totalSpendRealUsd: real.spendRealUsd,
    totalSpendEstimatedUsd: real.spendEstimatedUsd,
    /** #179: the real-row token aggregate incl. reasoning + cache. */
    realTokens: real.tokens,
    realRequests: real.requests,
    windowMs: real.windowMs,
    totalReqs, totalInput, totalOutput, avgLatency, avgSuccess,
    cap5h: cap5hTotal, pctOfCap, activeGods: activeCosts.length, costs, provider: prov,
    hourly, recent, providers,
    project: projectFilter,
  };
}

/**
 * List Olympus gods and demigods declared in opencode.json.
 *
 * The config uses `agent: Record<name, { model, description, mode, ... }>`.
 * The 9 canonical gods (apollo, artemis, athena, dionysus, hephaestus,
 * hermes, persephone, prometheus, callimachus) are gods. All other agents
 * are demigods (unprefixed). The `mode` field distinguishes Apollo (the
 * only `mode: "primary"`) from the rest.
 */
export function listAgents() {
  const GOD_NAMES = ['apollo', 'atlas', 'artemis', 'athena', 'dionysus', 'hephaestus',
                      'hermes', 'persephone', 'prometheus', 'callimachus'];
  const gods: any[] = [];
  const subagents: any[] = [];
  try {
    const cfgPath = path.join(OLYMPUS_ROOT, 'opencode.json');
    if (!fs.existsSync(cfgPath)) return { gods, subagents };
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
    const agents = cfg?.agent;
    if (!agents || typeof agents !== 'object') return { gods, subagents };

    for (const [name, def] of Object.entries(agents) as [string, any][]) {
      const isGod = GOD_NAMES.includes(name);
      const entry = {
        name,
        model: (def?.model || '').replace(/^["']|["']$/g, ''),
        tools: Array.isArray(def?.tools) ? def.tools.join(',') : (def?.tools || ''),
        role: def?.mode === 'primary' ? 'god' : 'demigod',
        god: isGod ? name : null,
        caveman: null,
        description: (def?.description || '').slice(0, 120),
      };
      if (isGod) gods.push(entry);
      else subagents.push(entry);
    }
  } catch {}
  return { gods, subagents };
}

export function listVaultFiles(): { path: string; name: string; type: 'file' | 'dir' }[] {
  const out: { path: string; name: string; type: 'file' | 'dir' }[] = [];
  if (!fs.existsSync(VAULT)) return out;
  function walk(dir: string, prefix: string) {
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.name.startsWith('.')) continue;
      const rel = prefix ? `${prefix}/${e.name}` : e.name;
      if (e.isDirectory()) {
        out.push({ path: rel, name: e.name, type: 'dir' });
        // Recurse into all directories so the VaultTree can show the full hierarchy.
        walk(path.join(dir, e.name), rel);
      } else if (e.name.endsWith('.md')) {
        out.push({ path: rel, name: e.name, type: 'file' });
      }
    }
  }
  walk(VAULT, '');
  return out;
}

export function readVaultFile(rel: string): string {
  const full = path.resolve(VAULT, rel);
  if (!full.startsWith(path.resolve(VAULT))) throw new Error('path traversal');
  return fs.readFileSync(full, 'utf-8');
}

export function writeVaultFile(rel: string, content: string): void {
  const full = path.resolve(VAULT, rel);
  if (!full.startsWith(path.resolve(VAULT))) throw new Error('path traversal');
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf-8');
}

export const OLYMPUS_INFO = {
  root: OLYMPUS_ROOT,
  vault: VAULT,
  metricsDir: METRICS_DIR,
  version: '0.0.1',
  ports: { ui: 3737, ttyd: 7681, code_server: 8080 },
};

export { GOD_META };
