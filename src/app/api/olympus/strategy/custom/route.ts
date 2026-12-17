/**
 * POST /api/olympus/strategy/custom — save + apply a user-defined strategy.
 *
 * v0.0.23 (Strategy Builder). The interactive screen sends a name and a
 * per-god model map chosen from the models REGISTERED IN OPENCODE. This route
 * validates the map, writes `~/.olympus/custom-strategies.json`, applies the
 * `custom-<slug>` strategy and returns the apply output.
 *
 * Validation is honest by construction:
 *   - all ten gods must have a model;
 *   - every model id must exist in OpenCode's catalogue (the same cache the
 *     picker searches) — an unknown id is refused BEFORE the apply, so the
 *     config never carries a lane that cannot resolve.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { GOD_IDS } from '@/lib/model-strategies';
import { isProviderRegistered, registeredProviders } from '@/lib/opencode-providers';
import { readStrategyState, writeStrategyState } from '@/lib/strategy-state';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const OLYMPUS_HOME = path.join(os.homedir(), '.olympus');
const CUSTOM_FILE = path.join(OLYMPUS_HOME, 'custom-strategies.json');
const CACHE_FILE = path.join(os.homedir(), '.cache', 'opencode', 'models.json');

function catalogueIds(): Set<string> {
  const ids = new Set<string>();
  try {
    const raw = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf-8'));
    for (const [provider, entry] of Object.entries<any>(raw)) {
      const models = entry?.models;
      if (!models || typeof models !== 'object') continue;
      for (const mid of Object.keys(models)) ids.add(`${provider}/${mid}`);
    }
  } catch { /* no cache — the apply's own L4 preflight still validates */ }
  return ids;
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'custom';
}

/** v0.1.20 — optional explicit ceilings on a custom strategy. */
function sanitizeCaps(raw: any): Record<string, number> | undefined {
  const keys = ['fiveHourUsd', 'weeklyUsd', 'monthlyUsd', 'fiveHourTokens', 'weeklyTokens', 'monthlyTokens'];
  const out: Record<string, number> = {};
  for (const k of keys) {
    const n = Number(raw?.[k]);
    if (Number.isFinite(n) && n > 0) out[k] = n;
  }
  return Object.keys(out).length ? out : undefined;
}

function readCustomFile(): Record<string, any> {
  try {
    if (fs.existsSync(CUSTOM_FILE)) return JSON.parse(fs.readFileSync(CUSTOM_FILE, 'utf-8')) || {};
  } catch { /* broken file = empty */ }
  return {};
}

function applyStrategy(slug: string, root: string): string {
  const applyScript = path.join(/*turbopackIgnore: true*/ root, 'scripts', 'apply-strategy.js');
  return execSync(`node "${applyScript}" --strategy ${slug}`, {
    cwd: root,
    encoding: 'utf-8',
    timeout: 60_000,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

export async function POST(req: NextRequest) {
  const authError = requireAuth(req);
  if (authError) return authError;
  try {
    const body = await req.json().catch(() => ({}));
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    const gods = body.gods && typeof body.gods === 'object' ? body.gods as Record<string, string> : null;

    if (!name) return NextResponse.json({ ok: false, error: 'Give the strategy a name.' }, { status: 400 });
    if (!gods) return NextResponse.json({ ok: false, error: 'Missing "gods" map.' }, { status: 400 });

    const missing = GOD_IDS.filter((g) => typeof gods[g] !== 'string' || !gods[g]);
    if (missing.length) {
      return NextResponse.json(
        { ok: false, error: `Every god needs a model. Missing: ${missing.join(', ')}` },
        { status: 400 },
      );
    }

    const catalogue = catalogueIds();
    const unknown = Object.entries(gods)
      .map(([g, m]) => [g, m] as const)
      .filter(([, m]) => catalogue.size > 0 && !catalogue.has(m));
    if (unknown.length) {
      return NextResponse.json(
        {
          ok: false,
          error: `Model(s) not registered in OpenCode: ${unknown.map(([g, m]) => `${g}=${m}`).join(', ')}. Register the provider first (Settings → Providers) or pick a listed model.`,
        },
        { status: 400 },
      );
    }

    // v0.0.24: a model can exist in OpenCode's catalogue while its provider
    // is NOT authorized on this machine. That lane would die on the first
    // dispatch — refuse it BEFORE the apply, naming the provider.
    const registered = await registeredProviders();
    const unregistered = Object.entries(gods)
      .filter(([, m]) => !isProviderRegistered(m, registered))
      .map(([g, m]) => `${g}=${m}`);
    if (unregistered.length) {
      return NextResponse.json(
        {
          ok: false,
          error: `Provider(s) not registered on this machine: ${unregistered.join(', ')}. Add the provider inside OpenCode (Settings → Providers) and reopen the Builder. Free endpoints are allowed once their provider is registered — they are slow and rate-limited, so prefer GO/ZEN or Local for real work.`,
        },
        { status: 400 },
      );
    }

    const slug = `custom-${slugify(name)}`;
    const caps = sanitizeCaps(body?.caps);
    const cfg = readCustomFile();
    cfg[slug] = {
      label: name,
      description: description || `User-defined strategy — ${Object.keys(new Set(Object.values(gods))).length} model lane(s)`,
      plan: 'CUSTOM',
      tier: 'custom',
      gods,
      ...(caps ? { caps } : {}),
      vaultLlm: gods.callimachus ?? gods.apollo,
      estCostPerDay: 'unknown',
      created_at: new Date().toISOString(),
    };
    fs.mkdirSync(OLYMPUS_HOME, { recursive: true });
    fs.writeFileSync(CUSTOM_FILE, JSON.stringify(cfg, null, 2), 'utf-8');

    const root = process.cwd();
    const applyScript = path.join(/*turbopackIgnore: true*/ root, 'scripts', 'apply-strategy.js');
    let stdout = '';
    try {
      stdout = execSync(`node "${applyScript}" --strategy ${slug}`, {
        cwd: root,
        encoding: 'utf-8',
        timeout: 60_000,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    } catch (err: any) {
      return NextResponse.json(
        { ok: false, error: `Saved "${name}" but the apply failed: ${err.stderr || err.stdout || err.message}`, strategy: slug },
        { status: 500 },
      );
    }

    // Drop the warm server so the next turn boots on the new config.
    try {
      const { killWarmServerForStrategy } = await import('@/lib/opencode-session');
      killWarmServerForStrategy();
    } catch { /* non-fatal */ }

    return NextResponse.json({ ok: true, strategy: slug, name, stdout });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e.message }, { status: 500 });
  }
}

/**
 * PUT /api/olympus/strategy/custom — edit an existing custom strategy.
 * Body: { slug, name?, description?, gods?, caps? }
 * Applying is automatic only when the edited strategy is the active one;
 * editing a parked strategy must not switch the user's live config.
 */
export async function PUT(req: NextRequest) {
  const authError = requireAuth(req);
  if (authError) return authError;
  try {
    const body = await req.json().catch(() => ({}));
    const slug = typeof body.slug === 'string' ? body.slug.trim() : '';
    if (!/^custom-[a-zA-Z0-9_-]+$/.test(slug)) {
      return NextResponse.json({ ok: false, error: 'A custom strategy slug is required.' }, { status: 400 });
    }
    const cfg = readCustomFile();
    const existing = cfg[slug];
    if (!existing) return NextResponse.json({ ok: false, error: `Custom strategy ${slug} not found.` }, { status: 404 });

    const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim() : String(existing.label ?? slug);
    const description = typeof body.description === 'string' ? body.description.trim() : String(existing.description ?? '');
    const gods = (body.gods && typeof body.gods === 'object' ? body.gods : existing.gods) as Record<string, string>;
    const missing = GOD_IDS.filter((g) => typeof gods?.[g] !== 'string' || !gods[g]);
    if (missing.length) {
      return NextResponse.json({ ok: false, error: `Every god needs a model. Missing: ${missing.join(', ')}` }, { status: 400 });
    }
    const catalogue = catalogueIds();
    const unknown = Object.entries(gods)
      .filter(([, m]) => catalogue.size > 0 && !catalogue.has(String(m)))
      .map(([g, m]) => `${g}=${m}`);
    if (unknown.length) {
      return NextResponse.json({ ok: false, error: `Model(s) not registered in OpenCode: ${unknown.join(', ')}` }, { status: 400 });
    }
    const registered = await registeredProviders();
    const unregistered = Object.entries(gods)
      .filter(([, m]) => !isProviderRegistered(String(m), registered))
      .map(([g, m]) => `${g}=${m}`);
    if (unregistered.length) {
      return NextResponse.json({ ok: false, error: `Provider(s) not registered on this machine: ${unregistered.join(', ')}` }, { status: 400 });
    }

    const caps = sanitizeCaps(body.caps ?? existing.caps);
    cfg[slug] = {
      ...existing,
      label: name,
      description,
      gods,
      ...(caps ? { caps } : { caps: undefined }),
      vaultLlm: gods.callimachus ?? gods.apollo,
      updated_at: new Date().toISOString(),
    };
    fs.mkdirSync(OLYMPUS_HOME, { recursive: true });
    fs.writeFileSync(CUSTOM_FILE, JSON.stringify(cfg, null, 2), 'utf-8');

    const active = readStrategyState().strategy === slug;
    let stdout = '';
    if (active) {
      const root = process.cwd();
      try {
        stdout = applyStrategy(slug, root);
      } catch (err: any) {
        return NextResponse.json({ ok: false, error: `Saved "${name}" but the apply failed: ${err.stderr || err.stdout || err.message}`, strategy: slug }, { status: 500 });
      }
      try {
        const { killWarmServerForStrategy } = await import('@/lib/opencode-session');
        killWarmServerForStrategy();
      } catch { /* non-fatal */ }
    }
    return NextResponse.json({ ok: true, strategy: slug, name, applied: active, stdout });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e.message }, { status: 500 });
  }
}

/**
 * DELETE /api/olympus/strategy/custom — remove a custom strategy.
 * Body: { slug }. If it was active, the config falls back to go-balanced.
 */
export async function DELETE(req: NextRequest) {
  const authError = requireAuth(req);
  if (authError) return authError;
  try {
    const body = await req.json().catch(() => ({}));
    const slug = typeof body?.slug === 'string' ? body.slug.trim() : '';
    if (!/^custom-[a-zA-Z0-9_-]+$/.test(slug)) {
      return NextResponse.json({ ok: false, error: 'A custom strategy slug is required.' }, { status: 400 });
    }
    const cfg = readCustomFile();
    if (!cfg[slug]) return NextResponse.json({ ok: false, error: `Custom strategy ${slug} not found.` }, { status: 404 });
    delete cfg[slug];
    fs.writeFileSync(CUSTOM_FILE, JSON.stringify(cfg, null, 2), 'utf-8');

    const active = readStrategyState().strategy === slug;
    let stdout = '';
    if (active) {
      const root = process.cwd();
      try {
        stdout = applyStrategy('go-balanced', root);
        const opencode = JSON.parse(fs.readFileSync(path.join(root, 'opencode.json'), 'utf-8'));
        writeStrategyState({
          strategy: 'go-balanced',
          agentCount: Object.keys(opencode?.agent ?? {}).length,
          plugins: Array.isArray(opencode?.plugin) ? opencode.plugin : null,
          noOp: false,
        });
      } catch (err: any) {
        return NextResponse.json({ ok: false, error: `Deleted "${slug}" but the fallback apply failed: ${err.stderr || err.stdout || err.message}`, strategy: 'go-balanced' }, { status: 500 });
      }
      try {
        const { killWarmServerForStrategy } = await import('@/lib/opencode-session');
        killWarmServerForStrategy();
      } catch { /* non-fatal */ }
    }
    return NextResponse.json({ ok: true, deleted: slug, fallback: active ? 'go-balanced' : null, stdout });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e.message }, { status: 500 });
  }
}
