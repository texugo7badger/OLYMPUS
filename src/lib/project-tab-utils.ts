/**
 * project-tab-utils.ts — v0.1.25: pure helpers for the multi-project tabs.
 *
 * The tab list is persisted as `{ tabs, active }`. These helpers keep the
 * reducer deterministic and testable: upsert by slug, choose the neighbour
 * when a tab closes, and refuse a malformed persisted shape instead of
 * hydrating a half-tab.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

export interface ProjectTabLike {
  id: string;
  project: { slug: string };
}

export interface ProjectTabsState<T extends ProjectTabLike = ProjectTabLike> {
  tabs: T[];
  active: string | null;
}

/** Insert or refresh one tab by id (the project slug), preserving order. */
export function upsertProjectTab<T extends ProjectTabLike>(tabs: T[], tab: T): T[] {
  const index = tabs.findIndex((t) => t.id === tab.id);
  if (index < 0) return [...tabs, tab];
  const next = tabs.slice();
  next[index] = tab;
  return next;
}

/** The neighbour to activate after closing `closingId` (left first). */
export function nextActiveTabId<T extends ProjectTabLike>(tabs: T[], closingId: string): string | null {
  const index = tabs.findIndex((t) => t.id === closingId);
  if (index < 0) return null;
  const rest = tabs.filter((t) => t.id !== closingId);
  return rest[Math.max(0, index - 1)]?.id ?? rest[0]?.id ?? null;
}

/** Parse the persisted `{ tabs, active }`; malformed data is an empty state. */
export function parseProjectTabsState<T extends ProjectTabLike = ProjectTabLike>(raw: string | null): ProjectTabsState<T> {
  try {
    const data = JSON.parse(raw || '{}');
    const tabs = Array.isArray(data?.tabs)
      ? data.tabs.filter((t: any) => t && typeof t.id === 'string' && t.id && t.project && typeof t.project.slug === 'string')
      : [];
    const active = typeof data?.active === 'string' && tabs.some((t: any) => t.id === data.active)
      ? data.active
      : null;
    return { tabs: tabs as T[], active };
  } catch {
    return { tabs: [], active: null };
  }
}

export function serializeProjectTabsState(tabs: ProjectTabLike[], active: string | null): string {
  return JSON.stringify({ tabs, active });
}
