/**
 * global-orchestrator.ts — v0.2.2: Apollo Global multi-project routing (pure).
 *
 * Global is a single, truly global lane: there is no per-project "global"
 * override. Apollo Global receives the user's intent, decides which projects
 * to open, and orchestrates work across them (queuing one prompt per target
 * project). This module holds the deterministic target-selection logic so
 * the API and tests share one truth.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

export const GLOBAL_ORCHESTRATOR_SCHEMA = 'olympus.global-orchestrator/1';

export interface GlobalProject {
  slug: string;
  name: string;
  path?: string;
}

export interface GlobalRouteInput {
  text: string;
  projects: GlobalProject[];
  /** Explicit target slugs chosen in the Global console (optional). */
  selected?: string[];
  activeSlug?: string | null;
}

export interface GlobalRoute {
  targets: string[];
  openProject: string | null;
  reason: string;
  mentioned: string[];
}

function norm(value: string): string {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Does the prompt mention this project by slug or by name (word-ish match)? */
export function mentionsProject(text: string, project: GlobalProject): boolean {
  const t = norm(text);
  if (!t) return false;
  const slug = norm(project.slug);
  const name = norm(project.name);
  const hit = (needle: string) => needle.length >= 3 && new RegExp(`(^|\\s)${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`).test(t);
  return hit(slug) || hit(name);
}

/**
 * Route a global prompt to one or more projects:
 *   1. explicit selected slugs win;
 *   2. otherwise projects mentioned by name/slug in the text;
 *   3. "all/every projects" targets every project;
 *   4. otherwise the active project if one is open;
 *   5. otherwise every project (Apollo Global orchestrates the workspace).
 */
export function routeGlobalPrompt(input: GlobalRouteInput): GlobalRoute {
  const projects = (input.projects || []).filter((p) => p && typeof p.slug === 'string' && p.slug.trim());
  const valid = new Set(projects.map((p) => p.slug));
  const selected = [...new Set((input.selected || []).map((s) => String(s || '').trim()).filter((s) => valid.has(s)))];
  const text = String(input.text || '');
  const mentioned = projects.filter((p) => mentionsProject(text, p)).map((p) => p.slug);
  if (projects.length === 0) return { targets: [], openProject: null, reason: 'no projects registered yet', mentioned: [] };
  if (selected.length > 0) {
    return { targets: selected, openProject: selected[0], reason: 'explicit selection in the Global console', mentioned };
  }
  if (mentioned.length > 0) {
    return { targets: [...new Set(mentioned)], openProject: mentioned[0], reason: 'project mentioned in the prompt', mentioned };
  }
  if (/\b(all|every|across|todos|todas|tudo)\b/i.test(text) && /\b(projects?|projetos?|repos?)\b/i.test(text)) {
    const all = projects.map((p) => p.slug);
    return { targets: all, openProject: input.activeSlug && valid.has(input.activeSlug) ? input.activeSlug : all[0], reason: 'prompt asks for all projects', mentioned: [] };
  }
  if (input.activeSlug && valid.has(input.activeSlug)) {
    return { targets: [input.activeSlug], openProject: input.activeSlug, reason: 'no project named — routed to the active project', mentioned: [] };
  }
  const all = projects.map((p) => p.slug);
  return { targets: all, openProject: all[0], reason: 'no active project — Apollo Global opens the workspace', mentioned: [] };
}

export function buildGlobalReply(route: GlobalRoute, text: string, queued: string[]): string {
  if (route.targets.length === 0) {
    return 'Apollo Global: no projects are registered yet. Create or import a project first, then send the intent again.';
  }
  const list = route.targets.join(', ');
  const opened = route.openProject ? `Opened ${route.openProject}. ` : '';
  const q = queued.length > 0 ? `Queued for ${queued.length} project(s): ${list}.` : `Nothing new to queue for ${list} (already queued).`;
  const intent = String(text || '').trim().slice(0, 140);
  return `Apollo Global → ${opened}${q} Orchestrating: "${intent}". I will coordinate the projects and report back as hops land.`;
}

export function globalOrchestratorConfig() {
  return {
    schema: GLOBAL_ORCHESTRATOR_SCHEMA,
    mode: 'single global lane (no per-project global override)',
    rules: {
      target: 'explicit selection > mentioned project > all projects > active project > workspace',
      open: 'Apollo Global opens the first target project before orchestrating',
      queue: 'serial, project-scoped Apollo turns; explicit selection for multiple targets or long messages',
      pinned: 'Global lives pinned in the status bar; project terminals have no global toggle',
    },
  };
}
