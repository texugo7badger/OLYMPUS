/**
 * model-display.ts — v0.2.1: live model display with version suffix.
 *
 * The terminal badge must name the exact model the user is running, including
 * its version suffix (e.g. deepseek-v4.1-flash-1214). Provider aliases such as
 * opencode-go/deepseek-v4.1-flash sometimes omit the version; we resolve the
 * newest catalog variant with the same base name from `opencode models`
 * (cached) and fall back to a small known-version table when the CLI is not
 * available.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { execSync } from 'node:child_process';

let cache: { at: number; ids: string[] } | null = null;
const CACHE_MS = 60_000;

// Known latest versions when the local catalog is unavailable (2026-12).
const FALLBACK_VERSIONS: Record<string, string> = {
  'deepseek-v4.1-flash': '1214',
  'deepseek-v4.1-flash-free': '1214',
  'deepseek-v4.1-pro': '1214',
};

function readCatalog(): string[] {
  const now = Date.now();
  if (cache && now - cache.at < CACHE_MS) return cache.ids;
  let ids: string[] = [];
  try {
    const out = execSync('opencode models', { encoding: 'utf-8', timeout: 6000, stdio: ['ignore', 'pipe', 'ignore'] });
    ids = out.split('\n').map((line) => line.trim()).filter((line) => /^[A-Za-z0-9._-]+\/.+/.test(line));
  } catch { /* CLI unavailable */ }
  cache = { at: now, ids };
  return ids;
}

function escapeRe(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Return the model id with its newest known version suffix (kept if present). */
export function versionedModelId(modelId: string | null | undefined): string {
  const raw = String(modelId || '').trim();
  if (!raw) return '';
  const slash = raw.indexOf('/');
  const provider = slash >= 0 ? raw.slice(0, slash) : '';
  const name = slash >= 0 ? raw.slice(slash + 1) : raw;
  // Already carries a version/date suffix (e.g. -1214, -1017, -2026-01-01).
  if (/-\d{3,4}$/.test(name) || /-\d{4}-\d{2}-\d{2}$/.test(name)) return raw;
  const ids = readCatalog();
  const re = new RegExp(`^${escapeRe(name)}-(\\d{3,4})$`);
  let best: { version: number; provider: string } | null = null;
  for (const id of ids) {
    const parts = id.split('/');
    const idProvider = parts[0];
    const idName = parts.slice(1).join('/');
    const leaf = idName.split('/').pop() || idName;
    const m = re.exec(leaf) || re.exec(idName);
    if (!m) continue;
    const v = Number(m[1]);
    if (!best || v > best.version || (v === best.version && idProvider === provider)) {
      best = { version: v, provider: idProvider };
    }
  }
  if (best) return provider ? `${provider}/${name}-${best.version}` : `${name}-${best.version}`;
  const fallback = FALLBACK_VERSIONS[name];
  if (fallback) return provider ? `${provider}/${name}-${fallback}` : `${name}-${fallback}`;
  return raw;
}

/** Display form: provider prefix stripped, version suffix kept. */
export function displayModel(modelId: string | null | undefined): string {
  const v = versionedModelId(modelId);
  if (!v) return '—';
  const slash = v.indexOf('/');
  return slash >= 0 ? v.slice(slash + 1) : v;
}

export function displayModelMap(models: Record<string, string> | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [god, model] of Object.entries(models || {})) out[god] = displayModel(model);
  return out;
}
