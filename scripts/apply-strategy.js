#!/usr/bin/env node
// v0.0.6 CI-proof: the three.js peer pin (0.183.0 — model-viewer's
// contract) landed at d6064ce; this touch rides the eval's path filter
// so the pinned tree gets its full harness run.
/**
 * Olympus Strategy Applier v2 — Config-Aware Edition
 *
 * The runtime model-router AND config-shape manager. Reads the active
 * strategy from ~/.olympus/llm-providers.json (or --strategy flag),
 * looks up the per-god model map, and rewrites opencode.json to match
 * the strategy's requirements:
 *
 *   GO-plan strategies (go-ultra, go-balanced, go-budget, go-max-quality, custom-*):
 *     - All 128 agents present (10 gods + 118 demigods merged from
 *       opencode.demigods.json)
 *     - God prompts use {file:...} references (full prompt fidelity)
 *     - Plugin array includes all local plugins (no npm packages)
 *     - Empty instructions array
 *     - All gods + demigods get their strategy-appropriate model
 *
 *   Zen strategies (zen-max-quality, zen-balanced, zen-budget [Zen]):
 *     - Same full shape as GO (81 configured agents, file-ref prompts, 4 plugins) —
 *       Zen is pay-as-you-go with no request caps — but models use the
 *       opencode/<id> prefix (OpenCode Zen) instead of opencode-go/<id>.
 *
 *   Free-tier strategies (free-openrouter, free-big-pickle
 *   [Free Big Pickle], free-nvidia-build [Free Nvidia Build]):
 *     - Only 10 gods present (demigods removed)
 *     - God prompts inlined and truncated (OpenRouter/NVIDIA: 1000 chars,
 *       keeping each request inside the provider's free rate window)
 *     - Plugin array trimmed to the minimum (overlay + router + cache, no
 *       skill registry, no dynamic context — they require skill files)
 *     - Single short instruction string
 *     - All gods on free-tier models (openrouter/ or nvidia/) — when
 *       ~/.olympus/free-models.json is fresh (≤ 7 days), the CURRENT top
 *       free models from the live provider lists (OpenRouter +
 *       NVIDIA Build) are used instead of the curated defaults
 *
 * BACKUP / RESTORE:
 *   Before any modification, the current opencode.json is backed up to
 *   ~/.olympus/backups/opencode.json.<timestamp>.bak. The most recent 10
 *   backups are kept; older ones are pruned.
 *
 *   `--restore` restores the most recent backup.
 *   `--restore <path>` restores from a specific backup file.
 *
 * STATE FILE:
 *   After applying a strategy, writes ~/.olympus/active-strategy.json:
 *     {
 *       "strategy": "go-balanced",
 *       "applied_at": "2026-07-31T...",
 *       "agent_count": 128,
 *       "god_prompts": "file_refs",  // or "inlined"
 *       "demigods_loaded": true,
 *       "plugins_enabled": 8,
 *       "backup_path": "~/.olympus/backups/opencode.json.20260731T...bak"
 *     }
 *
 *   opencode-spawn.ts reads this file before spawning opencode to verify
 *   the config matches the expected strategy. If the config has drifted
 *   (e.g. user manually edited opencode.json), spawn logs a warning.
 *
 * USAGE:
 *   node scripts/apply-strategy.js [--strategy <id>] [--impeccable]
 *                                  [--restore [path]]
 *                                  [--status] [--list-backups]
 *                                  [--dry-run] [--keep-overrides]
 *
 * If --strategy is omitted, reads from ~/.olympus/llm-providers.json.
 * Defaults to go-balanced if no config found.
 *
 * The script is idempotent: running twice with the same strategy is a no-op
 * (changes=0, exit 0).
 *
 * Exit codes:
 *   0 — success (strategy applied, restored, or no-op)
 *   1 — error (config not found, invalid strategy, write failure)
 *   2 — restore requested but no backup found
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import fs from 'fs';
import path from 'path';
import os from 'os';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// --- Paths ----------------------------------------------------------------
const OLYMPUS_ROOT = process.env.OLYMPUS_ROOT || process.cwd();
const OPENCODE_JSON = path.join(OLYMPUS_ROOT, 'opencode.json');
const DEMIGODS_JSON = path.join(OLYMPUS_ROOT, 'opencode.demigods.json');
// MADRUGA-3 p1: OLYMPUS_HOME is env-overridable so bench lanes and fixtures
// isolate their state (backups, active-strategy, free-models, custom
// strategies) instead of sharing — and mutating — the operator's real
// ~/.olympus. Default unchanged.
const OLYMPUS_HOME = process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
const PROVIDERS_FILE = path.join(OLYMPUS_HOME, 'llm-providers.json');
const CUSTOM_STRATEGIES_FILE = path.join(OLYMPUS_HOME, 'custom-strategies.json');
const GO_PLAN_FILE = path.join(OLYMPUS_HOME, 'go-plan.json');
const BACKUP_DIR = path.join(OLYMPUS_HOME, 'backups');

/** v0.1.20 — the plan decides the map: GO vs GO Plus (default go-plus). */
function readGoPlan() {
  try {
    const raw = JSON.parse(fs.readFileSync(GO_PLAN_FILE, 'utf-8'));
    return raw?.plan === 'go' ? 'go' : raw?.plan === 'go-teams' ? 'go-teams' : 'go-plus';
  } catch {
    return 'go-plus';
  }
}
const STATE_FILE = path.join(OLYMPUS_HOME, 'active-strategy.json');
const MAX_BACKUPS = 10;
const BURN_GUARD_FILE = path.join(OLYMPUS_HOME, 'burn-guard.json');
const POLICY_FILE = path.join(OLYMPUS_ROOT, 'olympus.json');

/**
 * v0.1.48 — BURN (go-ultra) is only allowed while burn-guard.json carries an
 * explicit, unexpired, unkilled session confirmation AND olympus.json does
 * not set the kill switch. This is checked even with --force.
 */
function burnGuardAllowsBurn() {
  try {
    const policy = JSON.parse(fs.readFileSync(POLICY_FILE, 'utf-8'));
    if (policy?.burn?.killSwitch === true) return false;
    const state = JSON.parse(fs.readFileSync(BURN_GUARD_FILE, 'utf-8'));
    if (!state || state.active !== true || state.confirmed !== true || state.killSwitch === true) return false;
    const expires = Date.parse(state.expiresAt);
    if (!Number.isFinite(expires) || expires <= Date.now()) return false;
    return true;
  } catch {
    return false;
  }
}

// OpenCode 1.18+ auth file — stores provider keys (both GO and free).
// opencode's auth.json location — the same resolution opencode itself uses
// ($XDG_DATA_HOME/opencode, falling back to ~/.local/share/opencode) plus
// the legacy ~/.config/opencode path. Test fixtures redirect auth access
// via XDG_DATA_HOME (the same override opencode honors).
const OPENCODE_AUTH_DIRS = [
  path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'opencode'),
  path.join(os.homedir(), '.config', 'opencode'),
];

// --- Free model refresh (live provider lists) ----------------------------
// scripts/refresh-free-models.js fetches the CURRENT free model lists from
// OpenRouter + NVIDIA Build and writes ~/.olympus/free-models.json.
// When that file is fresh (≤ 24 hours), the Free OpenRouter /
// Free Big Pickle / Free Nvidia Build strategies route gods to the most
// powerful free models available RIGHT NOW instead of a hardcoded list that
// goes stale. The curated defaults below remain the offline fallback.
const FREE_MODELS_FILE = path.join(OLYMPUS_HOME, 'free-models.json');

// Issue #56 (BATCH 12d): set by --force in main() BEFORE any model-map build;
// consulted by getModelMap's free-openrouter gate and main's validation catch.
let FORCE_FREE_APPLY = false;
const FREE_MODELS_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

function loadFreeModelsRefresh() {
  try {
    if (!fs.existsSync(FREE_MODELS_FILE)) return null;
    const cached = JSON.parse(fs.readFileSync(FREE_MODELS_FILE, 'utf-8'));
    if (!cached || !cached.fetched_at) return null;
    const age = Date.now() - new Date(cached.fetched_at).getTime();
    if (age < 0 || age > FREE_MODELS_TTL_MS) return null;
    return cached;
  } catch {
    return null;
  }
}

// OpenCode resolves models by provider prefix (openrouter/…, nvidia/…). The
// refresh file stores prefixed ids, but guard anyway in case it was written
// by an older version of the refresh script.
function normalizeLiveId(id) {
  if (!id) return '';
  return id.startsWith('openrouter/') || id.startsWith('nvidia/') ? id : `openrouter/${id}`;
}

// Resolved once at module load (must stay before BUILTIN_STRATEGIES — TDZ).
const FREE_MODELS_REFRESH = loadFreeModelsRefresh();

// "Free Beam" (free-big-pickle) — every god on ONE model. #190 (2026-10-23):
// the lane is the NEW free flagship, opencode-go/beam-free (Beam 1.0 — 501B
// MoE A23B, 1M ctx, $0) on the GO plan's free promotional models. The old
// nvidia-glm big pickle probe-verified degraded at 16.5s first-byte (#129
// stall class, 4/4 user-observed hangs) and carries only 200k/32k now.
// OLYMPUS_BIG_PICKLE_MODEL remains the LEGACY override env for pointing the
// strategy elsewhere. NOTE: module-load value (used by BUILTIN_STRATEGIES +
// the sync checker); getBigPickleModel() re-resolves at apply time.
const FREE_BIG_PICKLE_MODEL =
  process.env.OLYMPUS_BIG_PICKLE_MODEL ||
  'opencode-go/beam-free';

function getBigPickleModel() {
  if (process.env.OLYMPUS_BIG_PICKLE_MODEL) return process.env.OLYMPUS_BIG_PICKLE_MODEL;
  // #190: no live-refresh consultation anymore — the OpenRouter refresh's
  // top pick is the wrong source for a GO-plan flagship lane (it would
  // strand the strategy on OpenRouter ids needing a different key). The
  // beam flagship is pinned; only the env override moves it.
  return 'opencode-go/beam-free';
}

// ── Free Hybrid — THE one free strategy (2026-10-23) ───────────────────────
// One free strategy over every free source the user has registered:
// OpenCode GO free, OpenCode Zen free, OpenRouter free, NVIDIA Build free.
// The roster below is the probe-verified best-of-market snapshot; the
// resolver picks the first AVAILABLE lane per god, spreads load (<=3 gods
// per lane) and honours ~/.olympus/free-hybrid-overrides.json so the user
// can pin any god to any model. More registered APIs = a stronger free.
const FREE_HYBRID_OVERRIDES_FILE = path.join(OLYMPUS_HOME, 'free-hybrid-overrides.json');
const FREE_HYBRID_LEGACY_IDS = ['free-openrouter', 'free-big-pickle', 'free-nvidia-build'];
const FREE_HYBRID_MAX_PER_LANE = 3;
const FREE_HYBRID_SOURCES = ['opencode-go', 'opencode', 'openrouter', 'nvidia'];
/** Set by getModelMap at apply time (the resolved small_model lane). */
let FREE_HYBRID_SMALL_MODEL = '';

export const FREE_HYBRID_ROSTER = {
  apollo: [
    { source: 'openrouter', id: 'openrouter/thinkingmachines/inkling:free', why: 'planner: inkling 1M/262k free — probe-verified SERVABLE free reasoner (planner-class)' },
    { source: 'nvidia', id: 'nvidia-openai/openai/gpt-oss-20b', why: 'planner: GPT-OSS-20B — NVIDIA Build free (fallback)' },
    { source: 'opencode', id: 'opencode/deepseek-v4.1-flash-free', why: 'planner: Zen free lane (quota-gated — last resort)' },
    { source: 'opencode-go', id: 'opencode-go/beam-free', why: 'planner: GO Beam (quota-gated — last resort)' },
  ],
  atlas: [
    { source: 'nvidia', id: 'nvidia-minimaxai/minimaxai/minimax-m3.1-flash', why: 'orchestrator: MiniMax M3.1 Flash — NVIDIA Build free, VERIFIED' },
    { source: 'openrouter', id: 'openrouter/thinkingmachines/inkling:free', why: 'orchestrator: inkling 1M/262k (fallback)' },
    { source: 'opencode', id: 'opencode/deepseek-v4.1-flash-free', why: 'orchestrator: Zen free lane (quota-gated — last resort)' },
    { source: 'opencode-go', id: 'opencode-go/beam-free', why: 'orchestrator: GO Beam (quota-gated — last resort)' },
  ],
  artemis: [
    { source: 'nvidia', id: 'nvidia-meta/meta/muse-glimmer-30b', why: 'security: Muse Glimmer 30B — NVIDIA Build free, VERIFIED' },
    { source: 'openrouter', id: 'openrouter/thinkingmachines/inkling:free', why: 'security: inkling 1M (fallback)' },
    { source: 'opencode', id: 'opencode/deepseek-v4.1-flash-free', why: 'security: Zen free lane (quota-gated — last resort)' },
    { source: 'opencode-go', id: 'opencode-go/beam-free', why: 'security: GO Beam (quota-gated — last resort)' },
  ],
  athena: [
    { source: 'nvidia', id: 'nvidia-meta/poolside/laguna-xs-2.1', why: 'frontend: Laguna XS 2.1 — NVIDIA Build free, VERIFIED' },
    { source: 'openrouter', id: 'openrouter/thinkingmachines/inkling:free', why: 'frontend: inkling 1M/262k (fallback)' },
    { source: 'opencode', id: 'opencode/deepseek-v4.1-flash-free', why: 'frontend: Zen free lane (quota-gated — last resort)' },
    { source: 'opencode-go', id: 'opencode-go/beam-free', why: 'frontend: GO Beam (quota-gated — last resort)' },
  ],
  dionysus: [
    { source: 'nvidia', id: 'nvidia-minimaxai/minimaxai/minimax-m3.1-flash', why: 'QA: MiniMax M3.1 Flash — NVIDIA Build free, VERIFIED' },
    { source: 'openrouter', id: 'openrouter/thinkingmachines/inkling:free', why: 'QA: inkling 1M/262k (fallback)' },
    { source: 'opencode', id: 'opencode/deepseek-v4.1-flash-free', why: 'QA: Zen free lane (quota-gated — last resort)' },
    { source: 'opencode-go', id: 'opencode-go/beam-free', why: 'QA: GO Beam (quota-gated — last resort)' },
  ],
  hephaestus: [
    { source: 'nvidia', id: 'nvidia-meta/poolside/laguna-xs-2.1', why: 'backend code: Laguna XS 2.1 — NVIDIA Build free, VERIFIED' },
    { source: 'openrouter', id: 'openrouter/cohere/north-mini-code:free', why: 'backend code: north-mini-code (fallback)' },
    { source: 'opencode', id: 'opencode/deepseek-v4.1-flash-free', why: 'backend code: Zen free lane (quota-gated — last resort)' },
    { source: 'opencode-go', id: 'opencode-go/beam-free', why: 'backend code: GO Beam (quota-gated — last resort)' },
  ],
  hermes: [
    { source: 'nvidia', id: 'nvidia-meta/meta/muse-glimmer-30b', why: 'integrations: Muse Glimmer 30B — NVIDIA Build free, VERIFIED' },
    { source: 'openrouter', id: 'openrouter/thinkingmachines/inkling:free', why: 'integrations: inkling 1M/262k (fallback)' },
    { source: 'opencode', id: 'opencode/deepseek-v4.1-flash-free', why: 'integrations: Zen free lane (quota-gated — last resort)' },
    { source: 'opencode-go', id: 'opencode-go/beam-free', why: 'integrations: GO Beam (quota-gated — last resort)' },
  ],
  persephone: [
    { source: 'nvidia', id: 'nvidia-openai/openai/gpt-oss-20b', why: 'database: GPT-OSS-20B — NVIDIA Build free, VERIFIED' },
    { source: 'openrouter', id: 'openrouter/cohere/north-mini-code:free', why: 'database: north-mini-code (fallback)' },
    { source: 'opencode', id: 'opencode/deepseek-v4.1-flash-free', why: 'database: Zen free lane (quota-gated — last resort)' },
    { source: 'opencode-go', id: 'opencode-go/beam-free', why: 'database: GO Beam (quota-gated — last resort)' },
  ],
  prometheus: [
    { source: 'nvidia', id: 'nvidia-meta/poolside/laguna-xs-2.1', why: 'devops: Laguna XS 2.1 — NVIDIA Build free, VERIFIED' },
    { source: 'openrouter', id: 'openrouter/recursive/flint-v1.0:free', why: 'devops: flint 262k (fallback)' },
    { source: 'opencode', id: 'opencode/deepseek-v4.1-flash-free', why: 'devops: Zen free lane (quota-gated — last resort)' },
    { source: 'opencode-go', id: 'opencode-go/beam-free', why: 'devops: GO Beam (quota-gated — last resort)' },
  ],
  callimachus: [
    { source: 'nvidia', id: 'nvidia-minimaxai/minimaxai/minimax-m3.1-flash', why: 'vault curation: MiniMax M3.1 Flash — NVIDIA Build free, VERIFIED' },
    { source: 'openrouter', id: 'openrouter/cohere/north-mini-code:free', why: 'vault curation: north-mini-code (fallback)' },
    { source: 'opencode', id: 'opencode/deepseek-v4.1-flash-free', why: 'vault curation: Zen free lane (quota-gated — last resort)' },
    { source: 'opencode-go', id: 'opencode-go/beam-free', why: 'vault curation: GO Beam (quota-gated — last resort)' },
  ],
};


export function isLegacyFreeId(id) {
  return FREE_HYBRID_LEGACY_IDS.includes(id);
}

export function normalizeStrategyId(id) {
  if (id === 'free-hybrid' || isLegacyFreeId(id)) {
    throw new Error(
      'The free tier is retired (v0.0.22). Choose go-*, zen-*, custom-*, or local ' +
      '(your own hardware — see the living guide). The free-* strategies no longer exist.'
    );
  }
  return id;
}

/** Which free sources does this machine actually have keys for? */
export function detectFreeHybridSources() {
  const found = new Set();
  for (const dir of OPENCODE_AUTH_DIRS) {
    const authFile = path.join(dir, 'auth.json');
    if (!fs.existsSync(authFile)) continue;
    try {
      const auth = JSON.parse(fs.readFileSync(authFile, 'utf-8'));
      for (const key of Object.keys(auth || {})) {
        if (key === 'opencode' || key === 'opencode-go' || key === 'openrouter') found.add(key);
        if (key === 'nvidia' || key.startsWith('nvidia-')) found.add('nvidia');
      }
    } catch { /* unreadable auth — other sources still count */ }
  }
  // Env / legacy providers file (the /connect flow is the normal path).
  if (process.env.OPENCODE_API_KEY) found.add('opencode');
  if (process.env.OPENCODE_GO_API_KEY) found.add('opencode-go');
  if (process.env.OPENROUTER_API_KEY || process.env.OLYMPUS_OPENROUTER_KEY) found.add('openrouter');
  if (process.env.NVIDIA_API_KEY || process.env.OLYMPUS_NVIDIA_KEY) found.add('nvidia');
  const cfg = loadProviders() || {};
  if (cfg.openrouter_key) found.add('openrouter');
  if (cfg.nvidia_key) found.add('nvidia');
  return found;
}

/** User pins: { "athena": "opencode/minimax-m3.1-flash-free", ... } */
export function loadFreeHybridOverrides() {
  try {
    if (!fs.existsSync(FREE_HYBRID_OVERRIDES_FILE)) return {};
    const raw = JSON.parse(fs.readFileSync(FREE_HYBRID_OVERRIDES_FILE, 'utf-8'));
    const out = {};
    for (const god of GOD_IDS) {
      const v = raw[god];
      if (typeof v === 'string' && v.includes('/')) out[god] = v;
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Resolve the Free Hybrid map for THIS machine.
 * Returns { map, small, sources }. Logs what it chose and what a missing
 * provider would unlock (the "register an API for a stronger free" nudge).
 */
export function resolveFreeHybridMap() {
  const sources = detectFreeHybridSources();
  const overrides = loadFreeHybridOverrides();
  // FREE STRATEGY CALIBRATION (2026-10-25): read the lane health registry so
  // dead lanes (quota/free-limit/no-route/auth) are skipped. A free strategy
  // that picks a dead lane is useless — the user sees 'all free strategies
  // gave errors'. The lane-health file is written by the app at runtime;
  // when absent, every lane is assumed alive (optimistic, same as the app).
  let deadLanes = new Set();
  try {
    const lh = JSON.parse(fs.readFileSync(path.join(OLYMPUS_HOME, 'lane-health.json'), 'utf-8'));
    const now = Date.now();
    for (const [lane, info] of Object.entries(lh.lanes || {})) {
      if (info && info.status !== 'alive' && (!info.retryUntil || info.retryUntil > now)) {
        deadLanes.add(lane);
      }
    }
  } catch { /* no lane-health file — assume all alive */ }
  if (deadLanes.size > 0) {
    log(`  Free Hybrid: ${deadLanes.size} dead lane(s) skipped: ${[...deadLanes].join(', ')}`);
  }
  const usage = new Map();
  const map = {};

  // Callimachus first: reserve the user's explicit DeepSeek V4.1 Flash pick.
  const order = ['callimachus', ...GOD_NAMES_LIST.filter((g) => g !== 'callimachus')];
  const pending = [];
  const take = (god, id) => {
    map[god] = id;
    usage.set(id, (usage.get(id) || 0) + 1);
  };
  // PASS 1 — the task-fit pass: a god's BEST AVAILABLE lane wins while under
  // the cap (a fallback god never displaces the god built for that lane).
  for (const god of order) {
    if (overrides[god]) { take(god, overrides[god]); continue; }
    const roster = FREE_HYBRID_ROSTER[god] || [];
    const available = roster.filter((lane) => sources.has(lane.source) && !deadLanes.has(lane.id));
    const first = available[0] || roster.filter((lane) => sources.has(lane.source))[0] || roster[0];
    if ((usage.get(first.id) || 0) < FREE_HYBRID_MAX_PER_LANE) take(god, first.id);
    else pending.push(god);
  }
  // PASS 2 — the displaced gods take the next available lane under the cap.
  for (const god of pending) {
    const roster = FREE_HYBRID_ROSTER[god] || [];
    const available = roster.filter((lane) => sources.has(lane.source) && !deadLanes.has(lane.id));
    const pick = available.find((lane) => (usage.get(lane.id) || 0) < FREE_HYBRID_MAX_PER_LANE)
      || available[0]
      || roster[0];
    take(god, pick.id);
  }

  // Volume work (titles, compaction) rides the most reliable lane present.
  // The GO flat plan's Beam is free and quota-safe; the Zen free lanes are
  // quota-gated ("Free usage limit reached"), so they are never the small lane.
  const small = sources.has('opencode-go')
    ? 'opencode-go/beam-free'
    : sources.has('openrouter')
      ? SMALL_MODEL_FREE
      : sources.has('nvidia')
        ? SMALL_MODEL_FREE_NVIDIA
        : sources.has('opencode')
          ? 'opencode/glm-5.3-flash-free'
          : SMALL_MODEL_FREE; // no source (--force): the historic offline default

  const sourceLabel = [...FREE_HYBRID_SOURCES].filter((s) => sources.has(s)).join(' + ');
  log(`  Free Hybrid: sources detected — ${sourceLabel || 'NONE'}${Object.keys(overrides).length ? ` | user pins: ${Object.keys(overrides).length}` : ''}`);
  for (const god of GOD_IDS) {
    const lane = Object.values(FREE_HYBRID_ROSTER).flat().find((l) => l.id === map[god]);
    log(`    ${god.padEnd(12)} ${map[god]}${lane ? ` — ${lane.why}` : ''}`);
  }
  const missing = FREE_HYBRID_SOURCES.filter((s) => !sources.has(s));
  if (missing.length > 0) {
    const unlock = {
      'opencode-go': 'Beam 1.0 (1M) + MiniMax M3.1 Flash (512k out) on the GO pool',
      opencode: 'DeepSeek V4.1 Flash, Kimi K2.5 (262k out), MiniMax M3.1 Flash (512k out) on Zen',
      openrouter: 'inkling (1M/262k) + dots-3-note (512k/460k)',
      nvidia: 'GLM-5.3 (1M), MiniMax M3.1 Flash, Muse Glimmer, GPT-OSS-20B',
    };
    for (const s of missing) log(`    (free) add ${s} → unlocks ${unlock[s] || 'more free lanes'}`);
  }

  // #106: when the resolution rides NVIDIA family lanes, verify them against
  // the refresh list (the anchor-pin law: verify availability, never a silent
  // swap; a false "not in the live list" warning is worse than none).
  const nvLanes = [...new Set(Object.values(map).filter((m) => String(m).startsWith('nvidia-')))];
  if (nvLanes.length > 0) {
    const refresh = loadFreeModelsRefresh();
    const nvAll = refresh?.nvidia?.all || refresh?.nvidia?.top || [];
    if (nvAll.length > 0) {
      const live = new Set(nvAll.map((m) => String((m && (m.rawId || m.id)) || '').replace(/^nvidia\//, '')).filter(Boolean));
      const dead = nvLanes.filter((l) => !live.has(l.replace(/^nvidia-[a-z]+\//, '')));
      if (dead.length > 0) {
        log(`  Free Hybrid: ANCHOR-PIN WARNING — ${dead.length} NVIDIA lane(s) not in the live refresh list: ${dead.join(', ')}`);
      } else {
        log(`  Free Hybrid: all anchor lanes verified live (${live.size} models in the refresh list)`);
      }
    } else {
      log(`  Free Hybrid: no fresh refresh list — the NVIDIA fallback lanes stand (probe-verified 2026-10-23)`);
    }
  }
  return { map, small, sources };
}


const BUILTIN_STRATEGIES = {
  // GO Ultra — the maximum verified quality map. Every lane was probe-verified
  // on 2026-12-04; Apollo keeps the 1M-context DeepSeek planner, the three
  // code/frontend/security gods ride Kimi K3.1 Pro, QA rides Hy4 Preview, and
  // integrations/data/DevOps ride MiMo V2.6 Pro / GPT-5.6 Luna. Highest burn.
  // Mirrors go-ultra in src/lib/model-strategies.ts (check-strategy-sync).
  'go-ultra': {
    apollo:       'opencode-go/deepseek-v4.1-flash',
    atlas:        'opencode-go/hy3',
    artemis:      'opencode-go/kimi-k3.1-pro',
    athena:       'opencode-go/kimi-k3.1-pro',
    dionysus:     'opencode-go/hy4-preview',
    hephaestus:   'opencode-go/kimi-k3.1-pro',
    hermes:       'opencode-go/mimo-v2.6-pro',
    persephone:   'opencode-go/gpt-5.6-luna',
    prometheus:   'opencode-go/gpt-5.6-luna',
    callimachus:  'opencode-go/deepseek-v4.1-flash',
  },
  'go-quality': {
    apollo:       'opencode-go/deepseek-v4.1-flash',
    atlas:        'opencode-go/hy4',
    artemis:      'opencode-go/deepseek-v4.1-flash',
    athena:       'opencode-go/glm-5.3-flash',
    dionysus:     'opencode-go/hy4-preview',
    hephaestus:   'opencode-go/deepseek-v4.1-flash',
    hermes:       'opencode-go/mimo-v2.6-pro',
    persephone:   'opencode-go/gpt-6-luna',
    prometheus:   'opencode-go/gpt-6-luna',
    callimachus:  'opencode-go/glm-5.3-flash',
  },
  // LEGACY alias — an old saved state still applies; the picker hides it.
  'go-max-quality': {
    apollo:       'opencode-go/deepseek-v4.1-flash',
    atlas:        'opencode-go/hy3',
    artemis:      'opencode-go/kimi-k3.1-pro',
    athena:       'opencode-go/deepseek-v4.1-flash',
    dionysus:     'opencode-go/deepseek-v4.1-flash',
    hephaestus:   'opencode-go/kimi-k3.1-pro',
    hermes:       'opencode-go/mimo-v2.6-flash',
    persephone:   'opencode-go/deepseek-v4.1-flash',
    prometheus:   'opencode-go/mimo-v2.6-flash',
    callimachus:  'opencode-go/deepseek-v4.1-flash',
  },
  'go-balanced': {
    apollo:       'opencode-go/deepseek-v4.1-flash',
    atlas:        'opencode-go/hy4-flash',
    artemis:      'opencode-go/deepseek-v4.1-flash',
    athena:       'opencode-go/glm-5.3-flash',
    dionysus:     'opencode-go/hy4-flash',
    hephaestus:   'opencode-go/deepseek-v4.1-flash',
    hermes:       'opencode-go/mimo-v2.6-flash',
    persephone:   'opencode-go/deepseek-v4.1-flash',
    prometheus:   'opencode-go/mimo-v2.6-flash',
    callimachus:  'opencode-go/glm-5.3-flash',
  },
  // GO Budget — #194 (2026-10-23): every volume god moves from GLM-5.3-Flash
  // to DeepSeek V4.1 Flash ($0.15/$0.60 per 1M, 1M ctx/384k out — cheaper
  // output than GLM-5.3-Flash with 3x the output window; ~173K req/mo on the
  // $80 cap). Apollo stays GLM-5.3-Flash (sacred — the GLM family is never
  // downgraded); Atlas stays Hy3 (sacred — orchestration).
  // Mirrors go-budget in src/lib/model-strategies.ts (check-strategy-sync).
  'go-budget': {
    apollo:       'opencode-go/deepseek-v4.1-flash',
    atlas:        'opencode-go/hy4-flash',
    artemis:      'opencode-go/deepseek-v4.1-flash',
    athena:       'opencode-go/glm-5.3-flash',
    dionysus:     'opencode-go/mimo-v2.6-flash',
    hephaestus:   'opencode-go/deepseek-v4.1-flash',
    hermes:       'opencode-go/mimo-v2.6-flash',
    persephone:   'opencode-go/deepseek-v4.1-flash',
    prometheus:   'opencode-go/mimo-v2.6-flash',
    callimachus:  'opencode-go/glm-5.3-flash',
  },
  // GO Eco — v0.1.28 maximum-economy default; mirrors go-eco in
  // src/lib/model-strategies.ts. Callimachus drops to Hy4 Flash; no Kimi/Hy3/
  // Hy4 Preview. The strategy declares hard caps (2/10/40 list value).
  'go-eco': {
    apollo:       'opencode-go/deepseek-v4.1-flash',
    atlas:        'opencode-go/hy4-flash',
    artemis:      'opencode-go/deepseek-v4.1-flash',
    athena:       'opencode-go/glm-5.3-flash',
    dionysus:     'opencode-go/mimo-v2.6-flash',
    hephaestus:   'opencode-go/deepseek-v4.1-flash',
    hermes:       'opencode-go/mimo-v2.6-flash',
    persephone:   'opencode-go/deepseek-v4.1-flash',
    prometheus:   'opencode-go/mimo-v2.6-flash',
    callimachus:  'opencode-go/hy4-flash',
  },
  // ZEN Max Quality — frontier proprietary APIs on OpenCode Zen (opencode/<id>).
  // Apollo stays on GLM-5.3 (sacred); Atlas uses GPT 6 Sol for orchestration
  // (Hy3 is GO-only); Hephaestus + Artemis + Hermes get Claude Sonnet 5
  // (best-in-class coding); Athena GPT 5.6 Terra; Dionysus GPT 5.6 Luna;
  // Persephone Gemini 3.1 Pro; Prometheus Grok Build 0.1; Callimachus
  // Claude Haiku 4.5; vault GLM-5.3. NOTE: OpenAI/Anthropic requests are
  // retained 30 days (zero-retention open models are on GO).
  // Mirrors zen-max-quality in src/lib/model-strategies.ts (check-strategy-sync).
  'zen-max-quality': {
    apollo:       'opencode/gpt-6.1-sol',
    atlas:        'opencode/gpt-6.1-sol',
    artemis:      'opencode/claude-opus-5-5',
    athena:       'opencode/gpt-6-sol',
    dionysus:     'opencode/gpt-6.1-sol',
    hephaestus:   'opencode/claude-sonnet-5-5',
    hermes:       'opencode/claude-sonnet-5-5',
    persephone:   'opencode/gemini-3.1-pro',
    prometheus:   'opencode/grok-4.7',
    callimachus:  'opencode/claude-haiku-5-5',
  },
  // ZEN — full 128-agent OLYMPUS on OpenCode Zen (pay-as-you-go, no request
  // caps) built around proprietary APIs — the whole point of Zen vs the GO
  // plan's open-weight line. Model ids use the opencode/<id> prefix (the Zen
  // provider), distinct from the GO plan's opencode-go/<id>. Apollo stays on
  // GLM-5.3 (sacred; $1.40/$4.40 per 1M). Atlas uses GPT 6 Sol (Hy3 is
  // GO-only). Hephaestus + Artemis get Claude Sonnet 5; Athena GPT 5.6 Terra;
  // Dionysus GPT 5.6 Luna; Hermes GPT 5.4 Mini; Persephone Gemini 3.1 Pro;
  // Prometheus Grok Build 0.1; Callimachus Claude Haiku 4.5; vault
  // GLM-5.3-Flash.
  // Mirrors zen-balanced in src/lib/model-strategies.ts (check-strategy-sync).
  'zen-balanced': {
    apollo:       'opencode/gpt-6.1-sol',
    atlas:        'opencode/gpt-6-luna',
    artemis:      'opencode/claude-sonnet-5-5',
    athena:       'opencode/gpt-6-luna',
    dionysus:     'opencode/claude-haiku-5-5',
    hephaestus:   'opencode/claude-sonnet-5-5',
    hermes:       'opencode/gpt-6-luna',
    persephone:   'opencode/deepseek-v4.1-flash',
    prometheus:   'opencode/grok-build-0.1',
    callimachus:  'opencode/claude-haiku-5-5',
  },
  // ZEN Budget — lowest cost on OpenCode Zen, still proprietary. Apollo stays
  // on GLM-5.3 (sacred); Atlas uses GPT 6 Luna for orchestration; everything
  // else drops to GLM-5.3-Flash ($0.15/$0.50 per 1M — the cheapest workhorse
  // class on Zen); Callimachus Claude Haiku 4.5.
  // Mirrors zen-budget in src/lib/model-strategies.ts (check-strategy-sync).
  'zen-budget': {
    apollo:       'opencode/gpt-6-luna',
    atlas:        'opencode/gpt-6-luna',
    artemis:      'opencode/deepseek-v4.1-flash',
    athena:       'opencode/glm-5.3-flash',
    dionysus:     'opencode/deepseek-v4.1-flash',
    hephaestus:   'opencode/deepseek-v4.1-flash',
    hermes:       'opencode/deepseek-v4.1-flash',
    persephone:   'opencode/deepseek-v4.1-flash',
    prometheus:   'opencode/glm-5.3-flash',
    callimachus:  'opencode/claude-haiku-5-5',
  },
  'local': {
    apollo:       'opencode-go/glm-5.3-flash',
    atlas:        'opencode-go/hy3',
    artemis:      'opencode-go/glm-5.3-flash',
    athena:       'opencode-go/deepseek-v4.1-flash',
    dionysus:     'opencode-go/deepseek-v4.1-flash',
    hephaestus:   'opencode-go/deepseek-v4.1-flash',
    hermes:       'opencode-go/mimo-v2.6-flash',
    persephone:   'opencode-go/deepseek-v4.1-flash',
    prometheus:   'opencode-go/mimo-v2.6-flash',
    callimachus:  'opencode-go/glm-5.3-flash',
  },
};

/**
 * v0.1.20 — the GO Plus layer. When ~/.olympus/go-plan.json says go-plus
 * (or go-teams), the same four tiers resolve to this stronger map. It is a
 * superset of the GO maps: quality rises where GO Plus's higher limits can
 * pay for it, never a lane the catalogue does not carry.
 */
const BUILTIN_STRATEGIES_GO_PLUS = {
  'go-ultra': {
    apollo:       'opencode-go/deepseek-v4.1-flash',
    atlas:        'opencode-go/hy3',
    artemis:      'opencode-go/kimi-k3.1-pro',
    athena:       'opencode-go/kimi-k3.1-pro',
    dionysus:     'opencode-go/hy4-preview',
    hephaestus:   'opencode-go/kimi-k3.1-pro',
    hermes:       'opencode-go/mimo-v2.6-pro',
    persephone:   'opencode-go/gpt-5.6-luna',
    prometheus:   'opencode-go/gpt-5.6-luna',
    callimachus:  'opencode-go/deepseek-v4.1-flash',
  },
  'go-quality': {
    apollo:       'opencode-go/deepseek-v4.1-flash',
    atlas:        'opencode-go/hy4',
    artemis:      'opencode-go/deepseek-v4.1-flash',
    athena:       'opencode-go/glm-5.3-flash',
    dionysus:     'opencode-go/hy4-preview',
    hephaestus:   'opencode-go/deepseek-v4.1-flash',
    hermes:       'opencode-go/mimo-v2.6-pro',
    persephone:   'opencode-go/gpt-6-luna',
    prometheus:   'opencode-go/gpt-6-luna',
    callimachus:  'opencode-go/glm-5.3-flash',
  },
  'go-max-quality': {
    apollo:       'opencode-go/deepseek-v4.1-flash',
    atlas:        'opencode-go/hy3',
    artemis:      'opencode-go/kimi-k3.1-pro',
    athena:       'opencode-go/kimi-k3.1-pro',
    dionysus:     'opencode-go/hy4-preview',
    hephaestus:   'opencode-go/kimi-k3.1-pro',
    hermes:       'opencode-go/mimo-v2.6-pro',
    persephone:   'opencode-go/gpt-5.6-luna',
    prometheus:   'opencode-go/gpt-5.6-luna',
    callimachus:  'opencode-go/deepseek-v4.1-flash',
  },
  'go-balanced': {
    apollo:       'opencode-go/deepseek-v4.1-flash',
    atlas:        'opencode-go/hy4-flash',
    artemis:      'opencode-go/deepseek-v4.1-flash',
    athena:       'opencode-go/glm-5.3-flash',
    dionysus:     'opencode-go/hy4-flash',
    hephaestus:   'opencode-go/deepseek-v4.1-flash',
    hermes:       'opencode-go/mimo-v2.6-flash',
    persephone:   'opencode-go/gpt-6-luna',
    prometheus:   'opencode-go/gpt-6-luna',
    callimachus:  'opencode-go/glm-5.3-flash',
  },
  'go-budget': {
    apollo:       'opencode-go/deepseek-v4.1-flash',
    atlas:        'opencode-go/hy4-flash',
    artemis:      'opencode-go/deepseek-v4.1-flash',
    athena:       'opencode-go/glm-5.3-flash',
    dionysus:     'opencode-go/mimo-v2.6-flash',
    hephaestus:   'opencode-go/deepseek-v4.1-flash',
    hermes:       'opencode-go/mimo-v2.6-flash',
    persephone:   'opencode-go/deepseek-v4.1-flash',
    prometheus:   'opencode-go/mimo-v2.6-flash',
    callimachus:  'opencode-go/glm-5.3-flash',
  },
  // GO Eco — v0.1.28 maximum-economy default; mirrors go-eco in
  // src/lib/model-strategies.ts. Callimachus drops to Hy4 Flash; no Kimi/Hy3/
  // Hy4 Preview. The strategy declares hard caps (2/10/40 list value).
  'go-eco': {
    apollo:       'opencode-go/deepseek-v4.1-flash',
    atlas:        'opencode-go/hy4-flash',
    artemis:      'opencode-go/deepseek-v4.1-flash',
    athena:       'opencode-go/glm-5.3-flash',
    dionysus:     'opencode-go/mimo-v2.6-flash',
    hephaestus:   'opencode-go/deepseek-v4.1-flash',
    hermes:       'opencode-go/mimo-v2.6-flash',
    persephone:   'opencode-go/deepseek-v4.1-flash',
    prometheus:   'opencode-go/mimo-v2.6-flash',
    callimachus:  'opencode-go/hy4-flash',
  },
};

const SMALL_MODEL_GO = 'opencode-go/deepseek-v4.1-flash'; // v0.0.23 — the 1017 workhorse for titles/compaction
// Zen (pay-as-you-go) uses the same Flash class for background tasks —
// opencode/deepseek-v4-flash costs $0.14/$0.28 per 1M tokens on Zen.
const SMALL_MODEL_ZEN = 'opencode/deepseek-v4.1-flash'; // v0.0.23
// small_model runs title generation + compaction. The OpenRouter free
// strategies ride the OpenRouter volume lane (cohere/north-mini-code:free —
// probe-verified 2026-10-16, 256K ctx); zero cross-provider key needs.
const SMALL_MODEL_FREE = 'openrouter/cohere/north-mini-code:free';
// #106 + #191 (2026-10-23): the NVIDIA free strategies' small_model rides
// their own FAST lane — MiniMax M3.1 Flash via the nvidia-minimaxai family
// entry (the new volume lane; gemma-4-31b-it is DEAD at the pool — 20s
// timeouts) — volume work (titles, compaction) on the volume lane, zero
// Nemotron (the user's ban covers the whole family), zero cross-provider
// key requirements.
export const SMALL_MODEL_FREE_NVIDIA = 'nvidia-minimaxai/minimaxai/minimax-m3.1-flash';
// #190 (2026-10-23): free-big-pickle rides the GO plan's free beam flagship
// — its small_model rides the GO volume lane (DeepSeek V4.1 Flash,
// $0.15/$0.60 per 1M, 1M ctx), keeping the strategy on a single provider
// (the GO plan) with zero NVIDIA/OpenRouter key requirements.
export const SMALL_MODEL_FREE_BIG_PICKLE = 'opencode-go/deepseek-v4.1-flash';

// Verified live free models with per-model output budgets. DOCTRINE
// (MADRUGA-FIX-3, superseding the old 2048 rate-window caps): the 2048
// mouth was the #76 root cause — a complete landing kit measures ~9,633
// output tokens (FIX-1 F4 evidence) and turns died mid-kit at ~2,039 with
// reason:'length' BY CONFIGURATION. The FIX-2 sizing doctrine now governs:
// floor 8192, target 16384 (2x kit + margin), enforced by
// scripts/budget-guard.test.mjs (the guard, never the apply's self-report).
// Free-tier protection now lives in REQUEST DISCIPLINE (the driver's
// single-turn contract + the exit gate) — NOT the output mouth.
// Models discovered by the live refresh are merged in at runtime by
// getFreeModelLimits(); curated entries win when both exist.
//
// PROBE-VERIFIED 2026-10-23 (#191/#192, live 1-token completions — honest
// windows, never inflated): the OpenRouter :free ids re-probed (north-mini
// 200 @ 839ms; inkling 403 'agentic harnesses only' = ALIVE-FOR-OPENCODE,
// the W-X class; gemma-4-31b-it:free 429; laguna flaky — the dead gemma /
// laguna ids REMOVED; the 5 live nemotron:free variants stay excluded
// forever — the user's ban, now enforced in the RANKING too, #192). The
// NVIDIA family lanes chat-probed one by one (glm-5.3 200 @ 821-4887ms x4;
// minimax-m3.1-flash 200 @ 513-2630ms — the NEW volume lane; muse-glimmer
// 200; gpt-oss-20b 200; gemma-4-31b-it / glm-5.3-flash / deepseek-v4.1-flash
// 20s TIMEOUTS — gemma REMOVED with its family). #190: beam-free (Beam 1.0
// 501B A23B, 1M ctx, $0 — the GO free flagship) + deepseek-v4.1-flash (GO
// volume lane, 1M ctx/384k out) join for the free-big-pickle strategy.
const FREE_MODEL_LIMITS = {
  // OpenRouter free catalog (every id re-verified live 2026-10-23).
  'openrouter/cohere/north-mini-code:free': { context: 256000, output: 16384 },
  'openrouter/thinkingmachines/inkling:free': { context: 1048576, output: 16384 },
  'openrouter/thinkingmachines/inkling-small:free': { context: 1048576, output: 16384 },
  // NVIDIA Build free endpoints — THE DISTRIBUTED PANTHEON's anchor lanes
  // (#106, the 2026-10-23 rotation): family-prefixed ids (one client pool
  // per family), each lane chat-probed live the same night.
  'nvidia-glm/z-ai/glm-5.3': { context: 1000000, output: 32768 },
  // The NEW volume lane — NVIDIA's endpoint does not publish the context
  // window, so the designed default 131072 stands (honest, never inflated).
  'nvidia-minimaxai/minimaxai/minimax-m3.1-flash': { context: 131072, output: 16384 },
  'nvidia-meta/meta/muse-glimmer-30b': { context: 131072, output: 16384 },
  'nvidia-openai/openai/gpt-oss-20b': { context: 131072, output: 16384 },
  // GO-plan free promotional lanes (#190) — Beam 1.0 is the reasoning
  // flagship (apollo plans on it — the #MOUTH-REVISION reasoning bar
  // 32768); DeepSeek V4.1 Flash is the GO volume workhorse (384k out on the
  // API; capped at the #76 volume bar here).
  'opencode-go/beam-free': { context: 1000000, output: 32768 },
  'opencode-go/deepseek-v4.1-flash': { context: 1000000, output: 16384 },
};

/**
 * #106 — the provider split: per-family provider entries for the NVIDIA
 * Build free tier. Same base URL, same key (the auth mirror below copies the
 * user's `nvidia` auth.json key to each family id — the standard /connect
 * flow's storage). Each family carries ONLY its family's models: per-god
 * client pools + independent retry/backoff state + a config that EXPRESSES
 * the doctrine. Empirically verified end-to-end 2026-10-08 (a scratch
 * config dispatched nvidia-glm/z-ai/glm-5.3 "OK" through exactly this
 * shape — npm @ai-sdk/openai-compatible + options.baseURL + auth.json key).
 *
 * The 2026-10-23 rotation (#191): the nvidia-google family RETIRED — its
 * anchor (google/gemma-4-31b-it) died at the pool (20s timeouts x2 on live
 * 1-token probes), and a dead lane in a provider block hard-fails the L4
 * lane-sight on EVERY apply. The NEW volume family nvidia-minimaxai joins
 * (minimaxai/minimax-m3.1-flash — 200 @ 513-2630ms tonight, the fastest
 * flash-class anchor). Four families remain, every one probe-verified live
 * the same night: glm-5.3, minimax-m3.1-flash, muse-glimmer-30b, gpt-oss-20b.
 */
export const NVIDIA_FAMILY_PROVIDERS = {
  'nvidia-glm': {
    name: 'NVIDIA Build — GLM family lane',
    npm: '@ai-sdk/openai-compatible',
    options: { baseURL: 'https://integrate.api.nvidia.com/v1' },
    models: {
      'z-ai/glm-5.3': {
        name: 'GLM 5.3 (753B reasoner — the entry lane)',
        limit: { context: 1000000, output: 32768 },
        reasoning: true,
        tool_call: true,
      },
    },
  },
  // #191 (2026-10-23): the NEW volume lane — MiniMax M3.1 Flash, the
  // fastest flash-class anchor tonight (replaces the dead gemma lane).
  // NVIDIA's /models endpoint does not publish its context window; the
  // designed default 131072 stands (honest, never inflated).
  'nvidia-minimaxai': {
    name: 'NVIDIA Build — MiniMax family lane (the volume lane)',
    npm: '@ai-sdk/openai-compatible',
    options: { baseURL: 'https://integrate.api.nvidia.com/v1' },
    models: {
      'minimaxai/minimax-m3.1-flash': {
        name: 'MiniMax M3.1 Flash (fast flash-class instruct — the volume lane)',
        limit: { context: 131072, output: 16384 },
        reasoning: true,
        tool_call: true,
      },
    },
  },
  // #129 (2026-10-19): the nvidia-step family RETIRED — its anchor
  // (stepfun-ai/step-5-preview) died from the NVIDIA catalogue, and a dead
  // lane in a provider block hard-fails the L4 lane-sight on EVERY apply
  // (the G1 specimen). The gods that rode it (athena + hephaestus) rotated
  // onto nvidia-openai/openai/gpt-oss-20b.
  'nvidia-meta': {
    name: 'NVIDIA Build — Meta family lane (the alternate fast)',
    npm: '@ai-sdk/openai-compatible',
    options: { baseURL: 'https://integrate.api.nvidia.com/v1' },
    models: {
      'meta/muse-glimmer-30b': {
        name: 'Muse Glimmer 30B (multimodal reasoning, tool-calling)',
        limit: { context: 131072, output: 16384 },
        reasoning: true,
        tool_call: true,
      },
    },
  },
  'nvidia-openai': {
    name: 'NVIDIA Build — OpenAI family lane',
    npm: '@ai-sdk/openai-compatible',
    options: { baseURL: 'https://integrate.api.nvidia.com/v1' },
    models: {
      'openai/gpt-oss-20b': {
        name: 'GPT-OSS 20B (open-weights MoE, 3.6B active)',
        limit: { context: 131072, output: 16384 },
        reasoning: true,
        tool_call: true,
      },
    },
  },
};

/**
 * The per-model output/context caps to enforce — curated FREE_MODEL_LIMITS
 * plus any models discovered by the live refresh. Refreshed models carry
 * their own context/output from the provider's list; curated entries win
 * when both exist (they are the verified values).
 *
 * #106: the nvidia refresh list merges ONLY under family prefixes for the
 * four pinned families (z-ai → nvidia-glm, moonshotai → nvidia-kimi,
 * meta → nvidia-meta, deepseek-ai → nvidia-deepseek) and never widens the
 * pinnable set beyond a pinned family's lanes — the anchor set is
 * USER-PINNED; the refresh serves the distribution, never overrides it.
 * The old plain `nvidia/<vendor>/<model>` merge is gone with the old pool.
 */
const NVIDIA_FAMILY_BY_VENDOR = {
  'z-ai': 'nvidia-glm',
  'moonshotai': 'nvidia-kimi',
  'meta': 'nvidia-meta',
  'deepseek-ai': 'nvidia-deepseek',
  // #191 (2026-10-23): the NEW volume family.
  'minimaxai': 'nvidia-minimaxai',
};
function getFreeModelLimits() {
  const limits = { ...FREE_MODEL_LIMITS };
  const refresh = loadFreeModelsRefresh();
  if (refresh) {
    for (const prov of ['openrouter', 'nvidia']) {
      const list = refresh[prov]?.all || refresh[prov]?.top || [];
      for (const m of list) {
        if (!m || !m.id) continue;
        let fullId = m.id;
        if (prov === 'nvidia') {
          const vendor = m.id.split('/')[0];
          const family = NVIDIA_FAMILY_BY_VENDOR[vendor];
          if (!family) continue; // not a pinned family — the anchor set is user-pinned
          fullId = `${family}/${m.id}`;
        }
        if (!limits[fullId]) {
          limits[fullId] = { context: m.context || 131072, output: m.output || 1024 };
        }
      }
    }
  }
  return limits;
}

// Models a user may legitimately pin per-god from the Settings dialog.
// Curated list + any live-refreshed free models (so a fresh model the user
// pinned is not dropped as "unknown").
const KNOWN_FREE_MODELS = new Set([
  ...Object.keys(FREE_MODEL_LIMITS),
  ...Object.entries(getFreeModelLimits())
    .filter(([id]) => id.startsWith('openrouter/')
      || /^(nvidia-glm|nvidia-deepseek|nvidia-kimi|nvidia-meta|nvidia)\//.test(id))
    .map(([id]) => id),
]);
const KNOWN_GO_MODELS = new Set([
  // The live GO catalogue, verified 2026-12-04 via `opencode models`.
  // Keep this set in sync with GO_MODEL_CLASSES in src/lib/model-strategies.ts.
  'opencode-go/deepseek-v4.1-flash',
  'opencode-go/deepseek-v4-flash',
  'opencode-go/deepseek-v4-pro',
  'opencode-go/mimo-v2.6-flash',
  'opencode-go/mimo-v2.6-pro',
  'opencode-go/hy3',
  'opencode-go/hy4',
  'opencode-go/hy4-flash',
  'opencode-go/hy4-preview',
  'opencode-go/glm-5.3',
  'opencode-go/glm-5.3-flash',
  'opencode-go/glm-5.4',
  'opencode-go/qwen3.7-plus',
  'opencode-go/qwen3.8-flash',
  'opencode-go/qwen3.8-max',
  'opencode-go/qwen4-max',
  'opencode-go/gpt-5.6-luna',
  'opencode-go/gpt-6-luna',
  'opencode-go/claude-haiku-5-5',
  'opencode-go/minimax-m3',
  'opencode-go/minimax-m3.1-flash',
  'opencode-go/minimax-m4',
  'opencode-go/longcat-2.5',
  'opencode-go/step-5',
  'opencode-go/kimi-k3',
  'opencode-go/kimi-k3.1-pro',
  'opencode-go/grok-4.7',
  'opencode-go/gemini-4-argon',
  'opencode-go/beam-free',
  'opencode-go/beam-contributor',
  'opencode-go/iceman-contributor-free',
  'opencode-go/muse-spark-1.2-contributor',
  'opencode-go/muse-spark-1.3-contributor',
]);
// Models a user may legitimately pin per-god while on the Zen strategy
// (opencode/<id> — OpenCode Zen). Mirrors ZEN_MODEL_CLASSES in
// src/lib/model-strategies.ts (the full live catalog, deprecated models
// excluded — verified 2026-09-28).
const KNOWN_ZEN_MODELS = new Set([
  // OpenAI (proprietary — 30-day retention).
  'opencode/gpt-6-astra', 'opencode/gpt-6-sol', 'opencode/gpt-6-luna',
  'opencode/gpt-5.6-sol', 'opencode/gpt-5.6-terra', 'opencode/gpt-5.6-luna',
  'opencode/gpt-5.5', 'opencode/gpt-5.5-pro', 'opencode/gpt-5.4',
  'opencode/gpt-5.4-pro', 'opencode/gpt-5.4-mini', 'opencode/gpt-5.4-nano',
  'opencode/gpt-5.3-codex', 'opencode/gpt-5.3-codex-spark',
  'opencode/gpt-5.2', 'opencode/gpt-5.1', 'opencode/gpt-5',
  'opencode/gpt-5-nano',
  // Anthropic (proprietary — 30-day retention).
  'opencode/claude-fable-5-1', 'opencode/claude-fable-5',
  'opencode/claude-opus-5-5', 'opencode/claude-opus-5',
  'opencode/claude-opus-4-8', 'opencode/claude-opus-4-7',
  'opencode/claude-opus-4-6', 'opencode/claude-opus-4-5',
  'opencode/claude-sonnet-5', 'opencode/claude-sonnet-4-6',
  'opencode/claude-sonnet-4-5', 'opencode/claude-haiku-4-5',
  // Google (proprietary).
  'opencode/gemini-3.8-flash', 'opencode/gemini-3.7-flash',
  'opencode/gemini-3.6-flash', 'opencode/gemini-3.5-flash',
  'opencode/gemini-3.5-flash-lite', 'opencode/gemini-3.1-pro',
  'opencode/gemini-3-flash',
  // xAI (proprietary).
  'opencode/grok-4.7', 'opencode/grok-4.6', 'opencode/grok-4.5',
  'opencode/grok-build-0.1',
  // Meta (proprietary).
  'opencode/muse-spark-1.3', 'opencode/muse-spark-1.2',
  // Alibaba (proprietary hosted — Qwen-Max/Plus line).
  'opencode/qwen3.8-max', 'opencode/qwen3.8-flash',
  'opencode/qwen3.7-max', 'opencode/qwen3.7-plus',
  'opencode/qwen3.6-plus', 'opencode/qwen3.5-plus',
  // Moonshot (proprietary).
  'opencode/kimi-k3', 'opencode/kimi-k2.7-code', 'opencode/kimi-k2.6',
  // MiniMax (proprietary).
  'opencode/minimax-m3', 'opencode/minimax-m2.7',
  // Open-weight models on Zen (also the GO-plan families).
  'opencode/glm-5.3-flash', 'opencode/glm-5.3', 'opencode/glm-5.2',
  'opencode/glm-5.1', 'opencode/deepseek-v4.1-flash',
  'opencode/deepseek-v4-pro', 'opencode/deepseek-v4-flash',
  'opencode/deepseek-v4-flash-vision-exp',
  // Free-on-Zen trial models.
  'opencode/big-pickle', 'opencode/space-bunny-free',
  'opencode/longcat-2.5-preview-free', 'opencode/mimo-v2.6-flash-free',
  'opencode/mimo-v2.5-free', 'opencode/ling-3.0-flash-fin-free',
  'opencode/nemotron-3-ultra-free', 'opencode/nemotron-3.5-lightning-free',
  'opencode/muse-spark-1.3-contributor-free',
]);

// --- The 10 canonical Olympus god IDs --------------------------------------
const GOD_IDS = new Set([
  'apollo', 'atlas', 'artemis', 'athena', 'dionysus', 'hephaestus',
  'hermes', 'persephone', 'prometheus', 'callimachus',
]);
const GOD_NAMES_LIST = [...GOD_IDS];

// --- Demigod model inheritance rules (GO-plan only) ------------------------
const SIMPLE_FLASH_DEMIGODS = new Set([
  'evidence-collector', 'researcher', 'finops-analyst', 'secrets-scanner',
  'instinct-curator', 'brain-backup', 'brain-restore', 'docs-verifier',
  'pattern-extractor', 'skill-indexer',
]);

const APOLLO_REASONING_DEMIGODS = new Set([
  'planner', 'architect', 'spec-author', 'demigod-author',
  'risk-assessor', 'scope-gatekeeper', 'rapid-prototyper', 'spec-miner',
]);

const ATHENA_IMPECCABLE_UPGRADE_DEMIGODS = new Set([
  'frontend-reviewer', 'ui-designer', 'visual-verifier',
]);

// --- Config shape presets --------------------------------------------------
//
// The "config shape" is the structural state of opencode.json — which
// fields are present, how many agents, whether prompts are inlined, etc.
// The shape is independent of the model map; both must be applied together
// for the strategy to work correctly.

const GO_CONFIG_SHAPE = {
  // Full OLYMPUS experience. All 128 agents, full prompts, all plugins.
  agent_count: 128,
  god_prompts: 'file_refs',     // {file:.opencode/prompts/agents/gods/<god>.txt}
  demigods_loaded: true,
  plugins: [
    './.opencode/olympus',
    // #PLANNER-1-GO (the battery catch, 2026-10-18): the reasoning_effort
    // fix must survive a GO apply — the session-context hook is the v2 wire
    // path (the v1 chat.params path lives inside the router adapter). The
    // GO preset stripped it, so the planner's 20.6-min at-cap specimen
    // could return on the paid lanes. NEVER strip the planner fix.
    './.opencode/plugin-dist/apollo-reasoning',
    './.opencode/plugin-dist/olympus-router',
    './.opencode/plugin-dist/olympus-dynamic-context',
  ],
  instructions: [],
  // small_model is GO Flash for background tasks (compaction, summarization).
  small_model: SMALL_MODEL_GO,
};

const FREE_CONFIG_SHAPE = {
  // Minimal config for the free-tier providers (OpenRouter / NVIDIA Build).
  // - 10 gods only (no demigods — gods dispatch via Symphony without
  //   needing demigod agents pre-loaded in opencode.json)
  // - God prompts inlined and truncated to 1000 chars (keeps the request
  //   inside each provider's free rate window)
  // - Plugins trimmed to cache + router (skill registry needs skill files
  //   which would push us over the free-tier token budget)
  // - Single short instruction string
  agent_count: 10,
  god_prompts: 'inlined_truncated',  // truncate to 1000 chars
  demigods_loaded: false,
  // L1 (MADRUGA-3): the OLYMPUS overlay tools granted to every god by the
  // generator — structurally, not by patch. MADRUGA-2 D9: the free configs
  // omitted olympus-dispatch entirely, so gods could not delegate under
  // free strategies (the D5 zero-dispatch root cause). Every god gets the
  // full overlay set; demigod auto-injection handles the rest at dispatch
  // time.
  olympus_tools: [
    'olympus-dispatch',
    'olympus-instinct-query',
    'olympus-shortcircuit',
    'olympus-patterns',
    'sub-agent-instinct-query',
    'symphony-resonate',
    'symphony-harmonize',
    'symphony-decode',
    'olympus-design-review',
    'olympus-deploy-review',
    'olympus-integration-review',
  ],
  // Keep olympus-router (MCP gate) + olympus-go-cache (avoid duplicate
  // fetches). The overlay (./.opencode/olympus) MUST stay — it's the only
  // writer of ~/.olympus/metrics/cost.jsonl (tool.execute.after + event
  // hooks), so without it the Cost screen and status bar show no token
  // usage during free sessions. Drop skill-registry + dynamic-context
  // (they read skill files at startup which would blow the token budget).
  plugins: [
    './.opencode/olympus',
    // #PILEUP: the planner patience fix — apollo's planning turn on the
    // reasoning lanes rides reasoning_effort=low (the 2026-10-16 specimen:
    // 20.6 min at the reasoning cap with output=0; with low effort the
    // same prompt plans in 171s). v2 wires it through the session context;
    // the router adapter carries the v1 chat.params path for 1.18.10.
    './.opencode/plugin-dist/apollo-reasoning',
    './.opencode/plugin-dist/olympus-router',
  ],
  instructions: [
    'You are running OLYMPUS in free-tier mode (OpenRouter/NVIDIA Build). ' +
    'Coordinate with other gods via Symphony. Keep responses concise ' +
    'to stay within the free-tier rate limits.',
  ],
  small_model: SMALL_MODEL_FREE,
};

// God prompt file paths (used to inline prompts for free-tier)
const GOD_PROMPT_FILES = {
  apollo:      '.opencode/prompts/agents/gods/apollo.txt',
  atlas:       '.opencode/prompts/agents/gods/atlas.txt',
  artemis:     '.opencode/prompts/agents/gods/artemis.txt',
  athena:      '.opencode/prompts/agents/gods/athena.txt',
  dionysus:    '.opencode/prompts/agents/gods/dionysus.txt',
  hephaestus:  '.opencode/prompts/agents/gods/hephaestus.txt',
  hermes:      '.opencode/prompts/agents/gods/hermes.txt',
  persephone:  '.opencode/prompts/agents/gods/persephone.txt',
  prometheus:  '.opencode/prompts/agents/gods/prometheus.txt',
  callimachus: '.opencode/prompts/agents/gods/callimachus.txt',
};

// Free-tier prompt truncation:
// - OpenRouter 128K context: can use up to 1000 chars per god
// The applyFreeConfigShape() function reads the model map to determine
// which limit applies per god (defaults to the conservative limit).
const OPENROUTER_PROMPT_CHAR_LIMIT = 1000;
const FREE_PROMPT_CUT_MARKER = '## Canonical Reference Patterns';

// --- Helpers ---------------------------------------------------------------

function log(msg) { console.error(`[apply-strategy] ${msg}`); }

function ts() {
  // YYYYMMDDTHHMMSS-sorted lexicographically = chronological order
  return new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
}

function ensureDir(p) {
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
}

function loadProviders() {
  try {
    if (!fs.existsSync(PROVIDERS_FILE)) return null;
    return JSON.parse(fs.readFileSync(PROVIDERS_FILE, 'utf-8'));
  } catch (e) {
    log(`Warning: could not parse ${PROVIDERS_FILE}: ${e.message}`);
    return null;
  }
}

function loadCustomStrategies() {
  try {
    if (!fs.existsSync(CUSTOM_STRATEGIES_FILE)) return {};
    return JSON.parse(fs.readFileSync(CUSTOM_STRATEGIES_FILE, 'utf-8'));
  } catch (e) {
    log(`Warning: could not parse ${CUSTOM_STRATEGIES_FILE}: ${e.message}`);
    return {};
  }
}

function resolveStrategy(cliFlag) {
  let strategy;
  if (cliFlag) {
    log(`Strategy from --strategy flag: ${cliFlag}`);
    strategy = cliFlag;
  } else {
    const cfg = loadProviders();
    if (cfg && cfg.strategy) {
      log(`Strategy from ${PROVIDERS_FILE}: ${cfg.strategy}`);
      strategy = cfg.strategy;
    } else {
      log('No strategy found, defaulting to go-balanced');
      strategy = 'go-balanced';
    }
  }
  // v0.0.22: free-* ids are RETIRED — normalizeStrategyId throws the
  // retirement error with the working alternatives (never a silent remap).
  return normalizeStrategyId(strategy);
}

/**
 * The OpenRouter-only split: primary roles on the
 * strongest OpenRouter free model live right now, specialists on the
 * second-strongest (when it can hold the OLYMPUS context), Callimachus on
 * the curated Nemotron nano (background vault work must not burn the
 * flagship's shared pool).
 */
async function buildOpenRouterMixed() {
  const refresh = loadFreeModelsRefresh(); // re-read so a mid-run refresh is picked up
  const orTop = refresh?.openrouter?.top || [];

  // APOLLO'S PLANNER LAW (the free-tier clause, 2026-10-21 — the 19:27
  // specimen): the planner stays sacred — but "sacred" means SERVABLE. The
  // nvidia-glm free endpoint stalls first-byte on large planning prompts
  // FOUR-FOR-FOUR (13:21, 16:04, 17:33, 19:27 — the #129 class), while the
  // OpenRouter north-mini reasoner planned the full 7/7 builder walk. The
  // law's intent (the planner is the quality bottleneck — never downgrade
  // to a small) is upheld: the free planner rides the strongest SERVABLE
  // free reasoner. When a GLM free ever lands on OpenRouter, the live pick
  // takes it first (the GLM preference below).
  // W-X PROBE-VERIFIED PICK (the 15:38 specimen — the 429 lane): the
  // assigned lane must ANSWER before the strategy ships. A 429/dead lane
  // falls to the next candidate — never a strategy on a dead pool. The
  // nemotron BAN rides every pick (the user's ban: NO Nemotron, forever).
  const probeLaneOnce = async (modelId) => {
    try {
      const auth = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.local', 'share', 'opencode', 'auth.json'), 'utf-8'));
      const key = auth['openrouter']?.key;
      if (!key) return 'alive';
      const t0 = Date.now();
      const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${key}`,
          'User-Agent': 'OLYMPUS',
          'HTTP-Referer': 'https://olympus.local',
          'X-Title': 'OLYMPUS lane probe',
        },
        body: JSON.stringify({ model: modelId, messages: [{ role: 'user', content: 'ping' }], max_tokens: 1, stream: false }),
        signal: AbortSignal.timeout(12_000),
      });
      const bodyText = await r.text().catch(() => '');
      if (r.status === 403 && bodyText.includes('agentic harness')) return 'alive'; // probe-blind, opencode serves it (the 15:38 specimen)
      if (r.ok) return 'alive';
      log(`  probe: ${modelId} → HTTP ${r.status} (${Date.now() - t0}ms) — falling to the next candidate`);
      return 'dead';
    } catch (e) {
      log(`  probe: ${modelId} unreachable (${e?.message ?? e}) — falling to the next candidate`);
      return 'dead';
    }
  };
  const notBanned = (id) => !/nemotron/i.test(String(id || ''));
  const pickFirstAlive = async (candidates, role) => {
    for (const cand of candidates) {
      if (!cand || !notBanned(cand)) continue;
      const verdict = await probeLaneOnce(String(cand).replace(/^openrouter\//, ''));
      if (verdict === 'alive') {
        log(`  Free OpenRouter: ${role} -> ${cand} (probe-verified alive)`);
        return cand;
      }
    }
    return null;
  };
  const pickApollo = async () => {
    const glm = orTop.find((m) => /glm/i.test(String(m.id)) && /:free$/.test(String(m.id)) && notBanned(m.id));
    if (glm) {
      const live = normalizeLiveId(glm.id);
      log(`  Free OpenRouter: apollo -> ${live} (a live GLM free on OpenRouter — the sacred law)`);
      return live;
    }
    const reasoner = orTop.find((m) => /north-mini|thinking|reason/i.test(String(m.id)) && /:free$/.test(String(m.id)) && notBanned(m.id));
    const candidates = [
      reasoner ? normalizeLiveId(reasoner.id) : null,
      'openrouter/thinkingmachines/inkling:free',
      'openrouter/thinkingmachines/inkling-small:free',
    ].filter(Boolean);
    const pick = await pickFirstAlive(candidates, 'apollo');
    log(`  Free OpenRouter: apollo -> ${pick ?? candidates[0]} (the free-tier clause: the strongest SERVABLE free reasoner — probe-verified)`);
    return pick ?? candidates[0];
  };

  // Primary duo (Atlas/Hephaestus) → the strongest free model live
  // right now (curated default: north-mini-code).
  const pickPrimary = async (avoidPool) => {
    const candidates = orTop.filter((m) => notBanned(m.id)).map((m) => normalizeLiveId(m.id)).filter(Boolean);
    candidates.push('openrouter/thinkingmachines/inkling:free', 'openrouter/thinkingmachines/inkling-small:free', 'openrouter/cohere/north-mini-code:free');
    const ordered = [];
    for (const c of candidates.slice(0, 4)) if (!ordered.includes(c)) ordered.push(c);
    // The #106 distribution law: the god's pool may differ from the avoid
    // pool (apollo's entry lane never shares a heavy code lane) — try the
    // distinct pools first, fall back to any alive pool when only one
    // exists (a 1-pool day is honest, the per-pool cap still protects it).
    const distinct = avoidPool ? ordered.filter((c) => c !== avoidPool) : ordered;
    const pick = (await pickFirstAlive(distinct, 'primary roles')) ?? (await pickFirstAlive(ordered, 'primary roles'));
    return pick ?? 'openrouter/thinkingmachines/inkling:free';
  };

  // Specialist gods → the second-strongest free model, but only if it can
  // actually hold the OLYMPUS context (≥ 131K) and cleared a sanity score.
  // Falls back to the verified inkling-small:free (1M ctx, probe-verified
  // 2026-10-16 AND re-checked against the live /api/v1/models at the
  // V003-CI cure — the old ling-3.0-flash:free fallback died in the free
  // list; the L4 catalogue preflight caught it red in the Eval Harness).
  const pickSpecialist = async (avoidPool) => {
    const candidates = orTop
      .filter((m) => notBanned(m.id) && m.context >= 131072 && m.score >= 30)
      .map((m) => normalizeLiveId(m.id)).filter(Boolean);
    candidates.push('openrouter/thinkingmachines/inkling-small:free');
    const ordered = [];
    for (const c of candidates.slice(0, 4)) if (!ordered.includes(c)) ordered.push(c);
    const distinct = avoidPool ? ordered.filter((c) => c !== avoidPool) : ordered;
    const pick = (await pickFirstAlive(distinct, 'specialist roles')) ?? (await pickFirstAlive(ordered, 'specialist roles'));
    return pick ?? 'openrouter/thinkingmachines/inkling-small:free';
  };

  const map = { ...BUILTIN_STRATEGIES['free-openrouter'] };
  map.apollo = await pickApollo();
  // The #106 distribution: apollo's lane shares with ATLAS (the
  // orchestrator — never a heavy code lane); hephaestus rides a DISTINCT
  // pool when one is alive (the 2-pool day: inkling + inkling-small).
  map.atlas = map.apollo;
  map.hephaestus = await pickPrimary(map.apollo);
  for (const g of ['artemis', 'athena', 'dionysus', 'hermes', 'persephone', 'prometheus']) {
    map[g] = await pickSpecialist(map.apollo);
  }
  // Callimachus — the background vault curation must not burn the shared
  // pools; ride the small inkling (W-X: the old curated nemotron nano is
  // BANNED — the user's law, forever).
  map.callimachus = 'openrouter/thinkingmachines/inkling-small:free';
  return map;
}

/**
 * The NVIDIA Build split (free-nvidia-build) — #106's ANCHOR-PIN doctrine.
 *
 * The distribution is USER-PINNED (the family-prefixed anchor map in
 * BUILTIN_STRATEGIES): every god on exactly one anchor lane, zero Nemotron
 * (the user's ban), the three heavy paths on three distinct pools,
 * callimachus + vault on the flash lane, <=3 gods per anchor. The live
 * refresh NEVER overrides the assignment — the old "strongest live #1 for
 * apollo+atlas" logic was the #106 root cause (the scorer optimized
 * per-model capability, never pool distribution, and parked the entry lane
 * on the most-contended pool).
 *
 * The refresh's only powers here: VERIFY each anchor's availability (a dead
 * anchor surfaces LOUDLY — never silently swapped) and carry renamed ids
 * (Batch B's refresh doctrine updates the pinned ids when NVIDIA renames).
 */
function getNvidiaBuildModelMap() {
  const refresh = loadFreeModelsRefresh(); // re-read so a mid-run refresh is picked up
  const nvAll = refresh?.nvidia?.all || refresh?.nvidia?.top || [];
  const map = { ...BUILTIN_STRATEGIES['free-nvidia-build'] };

  if (nvAll.length > 0) {
    // The REAL refresh-file shape (refresh-free-models.js) writes
    // `nvidia/`-prefixed ids + `rawId`; normalize to the bare id for the
    // comparison (a prefix drift here = a false "not in the live list"
    // warning on every apply — a broken verification).
    const liveIds = new Set(nvAll.map(m => {
      const id = (m && (m.rawId || m.id)) || '';
      return id.replace(/^nvidia\//, '');
    }).filter(Boolean));
    const deadAnchors = [];
    for (const [god, lane] of Object.entries(map)) {
      const bare = lane.replace(/^nvidia-[a-z]+\//, ''); // strip the family prefix
      if (!liveIds.has(bare)) deadAnchors.push(`${god}=${lane} (bare id ${bare} not in the live list)`);
    }
    if (deadAnchors.length > 0) {
      log(`  Free Nvidia Build: ANCHOR-PIN WARNING — ${deadAnchors.length} lane(s) not in the live refresh list:`);
      for (const d of deadAnchors) log(`    ${d}`);
      log(`    The anchor set is USER-PINNED — no silent replacement. If NVIDIA renamed a model,`);
      log(`    run scripts/refresh-free-models.js (the anchor-pin update path) and re-apply.`);
    } else {
      log(`  Free Nvidia Build: all anchor lanes verified live (${liveIds.size} models in the refresh list)`);
    }
  } else {
    log(`  Free Nvidia Build: no fresh refresh list — the pinned anchor map stands (probe-verified 2026-10-08, #105's law: availability claims carry probe evidence — reports/free-1/s0/E8-LIVE-MODEL-VERIFICATION.md)`);
  }
  return map;
}

async function getModelMap(strategy) {
  if (strategy === 'local') {
    // v0.0.22 (W1) — THE LOCAL LANE. Probe the user's own hardware and
    // refuse with the exact reason when nothing answers (never a config
    // that cannot serve a single request).
    const local = resolveLocalStrategy();
    if (!local) {
      throw new Error(
        'The local strategy needs a running LLM server.\n\n' +
        '  Probed: Ollama :11434 · LM Studio :1234 · vLLM :8000 · llama.cpp :8080\n' +
        '  Start one of them (or any OpenAI-compatible server) and re-run:\n' +
        '    node scripts/local-llm-probe.js   # probe only\n' +
        '    node scripts/apply-strategy.js --strategy local\n\n' +
        '  See the living guide for hardware requirements and model choices.'
      );
    }
    log(`  local endpoint: ${local.endpoint} (${local.runtime})`);
    log(`  local model: ${local.model}`);
    return Object.fromEntries(GOD_NAMES_LIST.map((g) => [g, `local/${local.model}`]));
  }
  if (BUILTIN_STRATEGIES[strategy]) {
    // v0.1.20 — plan-aware: GO Plus (and GO Teams) get the stronger map when
    // the tier declares one. The plan is read from the same file the GO
    // usage panel uses, so the UI and the applied config cannot disagree.
    const plan = readGoPlan();
    if (plan !== 'go' && BUILTIN_STRATEGIES_GO_PLUS[strategy]) {
      log(`  Plan: ${plan} — ${strategy} uses the GO Plus map`);
      return BUILTIN_STRATEGIES_GO_PLUS[strategy];
    }
    log(`  Plan: ${plan} — ${strategy} uses the GO map`);
    return BUILTIN_STRATEGIES[strategy];
  }
  if (strategy.startsWith('custom-')) {
    const customs = loadCustomStrategies();
    const cfg = customs[strategy];
    if (!cfg) {
      throw new Error(`Custom strategy "${strategy}" not found in ${CUSTOM_STRATEGIES_FILE}`);
    }
    if (!cfg.gods || typeof cfg.gods !== 'object') {
      throw new Error(`Custom strategy "${strategy}" missing \`gods\` map`);
    }
    for (const g of GOD_IDS) {
      if (!cfg.gods[g]) {
        throw new Error(`Custom strategy "${strategy}" missing model for god: ${g}`);
      }
      // v0.0.23: custom strategies may use any model registered in OpenCode.
    }
    // v0.1.20 — a custom strategy may also declare a GO Plus map.
    if (readGoPlan() !== 'go' && cfg.godsGoPlus && typeof cfg.godsGoPlus === 'object') {
      const missing = GOD_IDS.filter((g) => !cfg.godsGoPlus[g]);
      if (missing.length === 0) {
        log(`  Plan: GO Plus — ${strategy} uses its godsGoPlus map`);
        return cfg.godsGoPlus;
      }
    }
    return cfg.gods;
  }
  throw new Error(
    `Unknown strategy: ${strategy}. Valid: go-ultra, go-quality, go-balanced, go-budget (go-max-quality legacy), zen-max-quality, zen-balanced, zen-budget (Zen), local (your own hardware), custom-*`
  );
}

/**
 * v0.0.22 (W1) — the resolved local lane (endpoint + runtime + model),
 * cached for the duration of one apply.
 */
let LOCAL_LANE = null;

/**
 * v0.0.22 (W1) — resolve the local lane. Runs scripts/local-llm-probe.js
 * (5 endpoints, 3s each) and returns the best endpoint + first model, or
 * null when nothing answers. The caller refuses loudly with the probe
 * result — never a config that cannot serve a request.
 */
function resolveLocalStrategy() {
  if (LOCAL_LANE) return LOCAL_LANE;
  const probeScript = path.join(OLYMPUS_ROOT, 'scripts', 'local-llm-probe.js');
  if (!fs.existsSync(probeScript)) return null;
  try {
    const out = execSync(`node "${probeScript}"`, { encoding: 'utf-8', timeout: 30000 });
    const report = JSON.parse(out);
    if (!report?.bestEndpoint?.url) return null;
    const base = report.bestEndpoint.url.replace(/\/+$/, '');
    const runtime = report.bestEndpoint.name || 'local';
    // Ask the endpoint for its model list (OpenAI-compatible shape), falling
    // back to the Ollama /tags shape.
    let model = null;
    try {
      const listOut = execSync(
        `node -e "fetch('${base}/v1/models').then(r=>r.json()).then(j=>console.log(JSON.stringify(j))).catch(()=>console.log('{}'))"`,
        { encoding: 'utf-8', timeout: 10000 },
      );
      const parsed = JSON.parse(listOut || '{}');
      const first = Array.isArray(parsed?.data) ? parsed.data[0] : null;
      model = first?.id || null;
    } catch { /* model list optional */ }
    if (!model) {
      try {
        const tagsOut = execSync(
          `node -e "fetch('${base}/api/tags').then(r=>r.json()).then(j=>console.log(JSON.stringify(j))).catch(()=>console.log('{}'))"`,
          { encoding: 'utf-8', timeout: 10000 },
        );
        const parsed = JSON.parse(tagsOut || '{}');
        model = parsed?.models?.[0]?.name || null;
      } catch { /* tags optional */ }
    }
    if (!model) {
      log('  WARNING: the local endpoint answered but exposed no model — the apply cannot wire a model-less provider.');
      return null;
    }
    LOCAL_LANE = { endpoint: base, runtime, model };
    return LOCAL_LANE;
  } catch (e) {
    log(`  local probe failed: ${e.message}`);
    return null;
  }
}

/**
 * Write the `local` provider block into opencode.json — baseURL + the
 * discovered model, so `local/<model>` ids resolve. Idempotent.
 */
function applyLocalProvider(config, endpoint, model) {
  config.provider = config.provider || {};
  config.provider.local = {
    npm: '@ai-sdk/openai-compatible',
    name: 'OLYMPUS Local (your hardware)',
    options: { baseURL: `${endpoint}/v1` },
    models: {
      [model]: {
        name: model,
        // The provider's own limits are unknown; a conservative 32k context
        // keeps the UI honest (the living guide states the requirement).
        limit: { context: 32768, output: 8192 },
      },
    },
  };
  return 1;
}

function loadDotEnv(filePath) {
  const vars = {};
  try {
    if (!fs.existsSync(filePath)) return vars;
    const content = fs.readFileSync(filePath, 'utf-8');
    for (const line of content.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx < 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      const value = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
      if (key) vars[key] = value;
    }
  } catch {}
  return vars;
}

function validateFreeFallbackKeys(strategy = '') {
  // Priority 1: OpenCode's own auth.json (user configured via `olympus opencode` TUI)
  // Priority 2: ~/.olympus/llm-providers.json (legacy)
  // Priority 3: ~/.olympus/.env or .env (legacy, may be encrypted)
  // Priority 4: process.env

  let openrouterKey = '';
  let groqKey = '';
  let nvidiaKey = '';

  // Check OpenCode auth.json first (can have groq + openrouter + nvidia keys)
  for (const dir of OPENCODE_AUTH_DIRS) {
    const authFile = path.join(dir, 'auth.json');
    if (fs.existsSync(authFile)) {
      try {
        const auth = JSON.parse(fs.readFileSync(authFile, 'utf-8'));
        // OpenCode stores providers as objects with { type, key }
        const extractKey = (obj) => {
          if (!obj) return '';
          if (typeof obj === 'string') return obj;
          if (typeof obj.key === 'string') return obj.key;
          if (typeof obj.apiKey === 'string') return obj.apiKey;
          if (typeof obj.token === 'string') return obj.token;
          return '';
        };
        if (auth.groq) groqKey = extractKey(auth.groq);
        if (auth.openrouter) openrouterKey = extractKey(auth.openrouter);
        if (auth.nvidia) nvidiaKey = extractKey(auth.nvidia);
        if (groqKey || openrouterKey || nvidiaKey) break; // found keys
      } catch {}
    }
  }

  // Priority 2: llm-providers.json (legacy)
  if (!openrouterKey && !groqKey && !nvidiaKey) {
    const cfg = loadProviders() || {};
    openrouterKey = cfg.openrouter_key || '';
    groqKey = cfg.groq_key || '';
    nvidiaKey = cfg.nvidia_key || '';
  }

  // Priority 3: .env files (legacy)
  if (!openrouterKey || !groqKey || !nvidiaKey) {
    const dotEnvFiles = [
      path.join(os.homedir(), '.olympus', '.env'),
      path.join(OLYMPUS_ROOT, '.env'),
    ];
    for (const f of dotEnvFiles) {
      const dotEnv = loadDotEnv(f);
      if (!openrouterKey && dotEnv.OLYMPUS_OPENROUTER_KEY) openrouterKey = dotEnv.OLYMPUS_OPENROUTER_KEY;
      if (!groqKey && dotEnv.OLYMPUS_GROQ_KEY) groqKey = dotEnv.OLYMPUS_GROQ_KEY;
      if (!nvidiaKey && dotEnv.OLYMPUS_NVIDIA_KEY) nvidiaKey = dotEnv.OLYMPUS_NVIDIA_KEY;
    }
  }

  // Priority 4: process.env
  if (!openrouterKey) openrouterKey = process.env.OLYMPUS_OPENROUTER_KEY || process.env.OPENROUTER_API_KEY || '';
  if (!groqKey) groqKey = process.env.OLYMPUS_GROQ_KEY || process.env.GROQ_API_KEY || '';
  if (!nvidiaKey) nvidiaKey = process.env.OLYMPUS_NVIDIA_KEY || process.env.NVIDIA_API_KEY || '';

  // Provider-specific key requirements:
  //   - free-nvidia-build: the model list is public (apply still works), but
  //     requests need an nvapi-... key — soft-warn so the user knows dispatch
  //     will fail until the key is added.
  //   - every other free strategy routes through OpenRouter ids, which
  //     cannot be requested without the corresponding key — hard error.
  if (strategy === 'free-nvidia-build') {
    if (!nvidiaKey) {
      log('WARNING: free-nvidia-build has no NVIDIA API key configured — the config will apply, but model requests will fail until one is added.');
      log('  Get a free key at https://build.nvidia.com (Sign In → API), then add NVIDIA as a provider inside OpenCode (Settings → Providers).');
    }
  } else if (!openrouterKey && !nvidiaKey) {
    throw new Error(
      `Free-tier strategies require at least one free-tier API key.\n` +
      `\n` +
      `  Option 1 (recommended): Configure free providers inside OpenCode:\n` +
      `    olympus opencode  →  open Settings  →  add OpenRouter and/or NVIDIA API keys\n` +
      `\n` +
      `  Option 2: Set environment variables:\n` +
      `    export OPENROUTER_API_KEY=sk-or-... (get at https://openrouter.ai/keys)\n` +
      `    export NVIDIA_API_KEY=nvapi-...     (get at https://build.nvidia.com)`
    );
  }

  // Set env vars so spawned opencode processes find them
  if (groqKey && !process.env.GROQ_API_KEY) process.env.GROQ_API_KEY = groqKey;
  if (openrouterKey && !process.env.OPENROUTER_API_KEY) process.env.OPENROUTER_API_KEY = openrouterKey;
  if (nvidiaKey && !process.env.NVIDIA_API_KEY) process.env.NVIDIA_API_KEY = nvidiaKey;

  return {
    openrouter: !!openrouterKey,
    groq: !!groqKey,
    nvidia: !!nvidiaKey,
  };
}

function isFreeTierStrategy(strategy) {
  return strategy.startsWith('free-');
}

function isZenStrategy(strategy) {
  return strategy === 'zen-balanced' || strategy === 'zen-max-quality' || strategy === 'zen-budget';
}

/**
 * The config shape family: FREE uses the trimmed shape (10 gods, inlined
 * prompts, 4 plugins — overlay + router + cache + context-cache); GO and
 * ZEN use the full shape (128 agents, file-ref prompts, 8 plugins) — Zen
 * only differs in the model prefix + small_model.
 */
function strategyFamily(strategy) {
  if (isFreeTierStrategy(strategy)) return 'FREE';
  // LOCAL — the user's own hardware. The model prefix (`local/<model>`) is
  // resolved by the probe, so the shape must not rewrite demigods to GO ids
  // (same reasoning as the old BYOK family).
  if (strategy === 'local') return 'LOCAL';
  if (isZenStrategy(strategy)) return 'ZEN';
  return 'GO';
}

/**
 * Fix C1 — clear per-god overrides in ~/.olympus/llm-providers.json.
 * Settings-saved overrides are merged on top of the strategy map at apply
 * time; on a CLI strategy switch a stale pin (e.g. an old Apollo override)
 * would silently win over the new strategy's model. Returns the number of
 * overrides cleared (0 = nothing to do / no file).
 */
function clearProviderOverrides() {
  if (!fs.existsSync(PROVIDERS_FILE)) return 0;
  let cfg;
  try {
    cfg = JSON.parse(fs.readFileSync(PROVIDERS_FILE, 'utf-8'));
  } catch (e) {
    log(`Warning: could not parse ${PROVIDERS_FILE}: ${e.message}`);
    return 0;
  }
  const overrides = (cfg && cfg.per_god_overrides) || {};
  const n = Object.keys(overrides).length;
  if (n > 0) {
    cfg.per_god_overrides = {};
    try {
      fs.writeFileSync(PROVIDERS_FILE, JSON.stringify(cfg, null, 2) + '\n', 'utf-8');
    } catch (e) {
      log(`Warning: could not update ${PROVIDERS_FILE}: ${e.message}`);
      return 0;
    }
  }
  return n;
}

function isFreeTierModelMap(modelMap) {
  return Object.values(modelMap).some(m =>
    m.startsWith('openrouter/') || m.startsWith('nvidia/')
  );
}

/**
 * Merge per-god overrides from ~/.olympus/llm-providers.json into the model
 * map. Overrides are only accepted when they name a KNOWN model (a verified
 * free model from FREE_MODEL_LIMITS or a GO/Zen-plan model) — anything else
 * is dropped and replaced with the strategy default. This is what kills stale
 * overrides that point at dead endpoints (e.g. the removed
 * deepseek-chat-v3-0324:free) without breaking the user's intentional picks.
 *
 * MONEY SAFETY: on free-family strategies (`free-*` and `custom-*`) only
 * free models are accepted — a paid override in a free strategy would
 * silently burn credits. GO/Zen strategies accept their own plan's classes
 * (plus free models, so a Settings pin never gets dropped for no reason).
 */
function mergePerGodOverrides(modelMap, strategy) {
  const cfg = loadProviders();
  const overrides = (cfg && cfg.per_god_overrides) || {};
  const freeOnly = strategy.startsWith('free-') || strategy.startsWith('custom-');
  const known = freeOnly
    ? KNOWN_FREE_MODELS
    : new Set([...KNOWN_FREE_MODELS, ...KNOWN_GO_MODELS, ...KNOWN_ZEN_MODELS]);
  let merged = 0;
  let dropped = 0;
  for (const god of GOD_NAMES_LIST) {
    const cls = overrides[god] && overrides[god].class;
    if (!cls) continue;
    if (known.has(cls)) {
      if (modelMap[god] !== cls) {
        log(`  override ${god}: ${modelMap[god]} -> ${cls} (from llm-providers.json)`);
        modelMap[god] = cls;
        merged++;
      }
    } else {
      log(`  override ${god}: dropping unknown model "${cls}" (strategy default ${modelMap[god]} kept)`);
      dropped++;
    }
  }
  if (merged > 0) log(`  Merged ${merged} per-god override(s) into the model map`);
  if (dropped > 0) log(`  Dropped ${dropped} stale per-god override(s) — not in the verified model list`);
  return modelMap;
}

/**
 * Write provider.<id>.models.<model>.limit.{context,output} for every free
 * model in use. opencode 1.18 always sends max_tokens=32000; these per-model
 * output caps override that so free-tier providers stay inside their rate
 * windows. Also strips the local capture-proxy baseURL if a debug session
 * left it in the config (http://127.0.0.1:9999).
 */
function applyFreeProviderLimits(config, modelMap) {
  let changes = 0;
  const providers = config.provider || (config.provider = {});

  // Remove the debug capture-proxy baseURL if present.
  for (const [pid, pcfg] of Object.entries(providers)) {
    const base = pcfg && pcfg.options && pcfg.options.baseURL;
    if (typeof base === 'string' && base.includes('127.0.0.1:9999')) {
      delete pcfg.options.baseURL;
      if (Object.keys(pcfg.options).length === 0) delete pcfg.options;
      changes++;
      log(`  provider.${pid}: removed debug capture-proxy baseURL`);
    }
  }

  const modelsInUse = new Set();
  for (const god of GOD_NAMES_LIST) {
    if (modelMap[god]) modelsInUse.add(modelMap[god]);
  }
  modelsInUse.add(config.small_model || '');

  const limits = getFreeModelLimits();
  for (const model of modelsInUse) {
    const limit = limits[model];
    if (!limit) continue;
    const slash = model.indexOf('/');
    const providerId = model.slice(0, slash);
    const modelId = model.slice(slash + 1);
    const pcfg = providers[providerId] || (providers[providerId] = {});
    const mcfg = pcfg.models || (pcfg.models = {});
    const cur = mcfg[modelId] || (mcfg[modelId] = {});
    const curLimit = cur.limit || (cur.limit = {});
    if (curLimit.context !== limit.context) { curLimit.context = limit.context; changes++; }
    if (curLimit.output !== limit.output) { curLimit.output = limit.output; changes++; }
  }
  // F3 (MADRUGA-FIX-3): the modelsInUse SCOPE FIX — legacy lanes OUTSIDE the
  // strategy's god map (groq, stale nvidia lanes, anything a previous apply
  // left behind) must also reach the floor, or the live stays partially sick
  // after the curative apply. Every free-provider lane present in the config
  // with output < FLOOR gets the target. GO/Zen lanes (opencode-go/, opencode/)
  // are different providers — untouched.
  // F3b: dead-lane CLEANUP — a lane the strategy table no longer knows and
  // no pin uses is residue from an OLD apply (the glm-5.2 escape class);
  // leaving it re-trips the F4 preflight forever. Remove it, loudly.
  const knownLimits = getFreeModelLimits();
  for (const [pid, pcfg] of Object.entries(providers)) {
    if (pcfg && pcfg.models && typeof pcfg.models === 'object'
        && /^(openrouter|nvidia|groq)/.test(pid)) {
      for (const mid of Object.keys(pcfg.models)) {
        const fullId = `${pid}/${mid}`;
        if (!knownLimits[fullId] && !modelsInUse.has(fullId)) {
          delete pcfg.models[mid];
          changes++;
          log(`  F3b cleanup: removed dead/residual lane ${fullId} (not in the strategy's table, no pin uses it)`);
        }
      }
      if (pcfg.models && Object.keys(pcfg.models).length === 0) {
        delete providers[pid];
        changes++;
        log(`  F3b cleanup: removed empty provider block ${pid}`);
      }
    }
  }
  const FLOOR_OUTPUT = 8192, TARGET_OUTPUT = 16384;
  for (const [pid, pcfg] of Object.entries(providers)) {
    if (pcfg && pcfg.models && typeof pcfg.models === 'object'
        && /^(openrouter|nvidia|groq)/.test(pid)) {
      for (const [mid, mcfg] of Object.entries(pcfg.models)) {
        if (!mcfg || typeof mcfg !== 'object') continue;
        const lim = mcfg.limit || (mcfg.limit = {});
        if (typeof lim.output !== 'number' || lim.output < FLOOR_OUTPUT) {
          lim.output = TARGET_OUTPUT;
          changes++;
          log(`  F3 floor: ${pid}/${mid} output -> ${TARGET_OUTPUT} (legacy lane healed)`);
        }
      }
    }
  }
  if (changes > 0) log(`  Applied ${changes} provider limit(s) for free models`);
  return changes;
}

// --- #106: the provider split (free-nvidia-build) ----------------------------

/**
 * Write the per-family provider entries (nvidia-glm / nvidia-deepseek /
 * nvidia-kimi / nvidia-meta) into the config — one client pool per family,
 * each carrying ONLY its family's models with honest limits. Empirically
 * verified end-to-end 2026-10-08: a scratch config with exactly this shape
 * (npm @ai-sdk/openai-compatible + options.baseURL + an auth.json key per
 * family id) dispatched nvidia-glm/z-ai/glm-5.3 "OK" through the real
 * opencode binary. The F3b cleanup in applyFreeProviderLimits then removes
 * the old single-`nvidia` block's dead lanes (they left the generator
 * table with the old pool era).
 */
function applyNvidiaFamilyProviders(config) {
  let changes = 0;
  const providers = config.provider || (config.provider = {});
  for (const [family, fp] of Object.entries(NVIDIA_FAMILY_PROVIDERS)) {
    const pcfg = providers[family] || (providers[family] = {});
    if (pcfg.npm !== fp.npm) { pcfg.npm = fp.npm; changes++; }
    if (pcfg.name !== fp.name) { pcfg.name = fp.name; changes++; }
    pcfg.options = pcfg.options || {};
    if (pcfg.options.baseURL !== fp.options.baseURL) {
      pcfg.options.baseURL = fp.options.baseURL;
      changes++;
    }
    pcfg.models = pcfg.models || {};
    for (const [mid, mc] of Object.entries(fp.models)) {
      const cur = pcfg.models[mid] || (pcfg.models[mid] = {});
      if (cur.name !== mc.name) { cur.name = mc.name; changes++; }
      if (cur.reasoning !== mc.reasoning) { cur.reasoning = mc.reasoning; changes++; }
      if (cur.tool_call !== mc.tool_call) { cur.tool_call = mc.tool_call; changes++; }
      cur.limit = cur.limit || {};
      if (cur.limit.context !== mc.limit.context) { cur.limit.context = mc.limit.context; changes++; }
      if (cur.limit.output !== mc.limit.output) { cur.limit.output = mc.limit.output; changes++; }
    }
  }
  log(`  provider split: ${Object.keys(NVIDIA_FAMILY_PROVIDERS).length} NVIDIA family lanes written (per-family client pools)`);
  return changes;
}

/**
 * Mirror the user's `nvidia` auth.json key to the five family provider ids
 * (nvidia-glm / nvidia-google / nvidia-step / nvidia-meta / nvidia-openai —
 * the 2026-10-16 lane set; the dead families are removed) — the standard
 * /connect flow's storage, keyed by provider id. NO new secrets are
 * introduced (the same nvapi-... key, under aliases); auth.json is never
 * tracked by git. Absent family entries are written; existing ones are
 * never overwritten. A missing `nvidia` key is a soft warning (same
 * doctrine as validateFreeFallbackKeys for this strategy).
 */
function mirrorNvidiaFamilyAuthKeys() {
  const FAMILIES = Object.keys(NVIDIA_FAMILY_PROVIDERS);
  for (const dir of OPENCODE_AUTH_DIRS) {
    const authFile = path.join(dir, 'auth.json');
    if (!fs.existsSync(authFile)) continue;
    let auth;
    try {
      auth = JSON.parse(fs.readFileSync(authFile, 'utf-8'));
    } catch (e) {
      log(`  WARNING: could not parse ${authFile} — family key mirror skipped (${e.message})`);
      continue;
    }
    const nvidia = auth.nvidia;
    const key = !nvidia ? '' : typeof nvidia === 'string' ? nvidia
      : typeof nvidia.key === 'string' ? nvidia.key
      : typeof nvidia.apiKey === 'string' ? nvidia.apiKey : '';
    if (!key) {
      log(`  WARNING: no NVIDIA key in ${authFile} — the family lanes will dispatch APIError until one is added (Settings → Providers → NVIDIA).`);
      continue;
    }
    let written = 0;
    for (const f of FAMILIES) {
      if (!auth[f] || !(typeof auth[f] === 'object' ? (auth[f].key || auth[f].apiKey) : auth[f])) {
        auth[f] = { type: 'api', key };
        written++;
      }
    }
    if (written > 0) {
      fs.writeFileSync(authFile, JSON.stringify(auth, null, 2) + '\n', 'utf-8');
      log(`  provider split: mirrored the NVIDIA key to ${written} family auth entr${written === 1 ? 'y' : 'ies'} in ${authFile} (${FAMILIES.join(', ')})`);
    } else {
      log(`  provider split: family auth entries already present in ${authFile} (${FAMILIES.join(', ')})`);
    }
  }
}

// --- Backup / Restore ------------------------------------------------------

function listBackups() {
  if (!fs.existsSync(BACKUP_DIR)) return [];
  return fs.readdirSync(BACKUP_DIR)
    .filter(f => f.startsWith('opencode.json.') && f.endsWith('.bak'))
    .sort()  // lexicographic = chronological (because of ISO timestamp)
    .reverse();  // most recent first
}

function mostRecentBackup() {
  const backups = listBackups();
  return backups.length > 0 ? path.join(BACKUP_DIR, backups[0]) : null;
}

function createBackup() {
  ensureDir(BACKUP_DIR);
  if (!fs.existsSync(OPENCODE_JSON)) return null;
  const backupName = `opencode.json.${ts()}.bak`;
  const backupPath = path.join(BACKUP_DIR, backupName);
  fs.copyFileSync(OPENCODE_JSON, backupPath);
  log(`Backed up opencode.json -> ${backupPath}`);

  // Prune old backups (keep most recent MAX_BACKUPS)
  const backups = listBackups();  // most recent first
  if (backups.length > MAX_BACKUPS) {
    for (const old of backups.slice(MAX_BACKUPS)) {
      try {
        fs.unlinkSync(path.join(BACKUP_DIR, old));
        log(`Pruned old backup: ${old}`);
      } catch {}
    }
  }
  return backupPath;
}

function restoreBackup(backupPath) {
  if (!backupPath) {
    const recent = mostRecentBackup();
    if (!recent) {
      log('ERROR: no backup found to restore');
      process.exit(2);
    }
    backupPath = recent;
  }
  if (!fs.existsSync(backupPath)) {
    log(`ERROR: backup file not found: ${backupPath}`);
    process.exit(2);
  }
  // Copy backup -> opencode.json (don't delete the backup; user may want to
  // restore again).
  fs.copyFileSync(backupPath, OPENCODE_JSON);
  log(`Restored opencode.json from ${backupPath}`);

  // Update state file
  try {
    const state = {
      strategy: '(restored — unknown)',
      applied_at: new Date().toISOString(),
      restored_from: backupPath,
      agent_count: '(unknown — re-apply a strategy to refresh)',
    };
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf-8');
  } catch {}

  console.log(`OK: restored opencode.json from ${backupPath}`);
  console.log(`    Re-run with --strategy <id> to verify the restored config matches a known strategy.`);
  process.exit(0);
}

// --- Demigod loading -------------------------------------------------------

function loadDemigodsRegistry() {
  if (!fs.existsSync(DEMIGODS_JSON)) {
    throw new Error(
      `opencode.demigods.json not found at ${DEMIGODS_JSON}. ` +
      `This file is required for GO-plan strategies (it contains the 118 demigod definitions).`
    );
  }
  try {
    const raw = JSON.parse(fs.readFileSync(DEMIGODS_JSON, 'utf-8'));
    if (!raw.demigods || typeof raw.demigods !== 'object') {
      throw new Error('opencode.demigods.json missing `demigods` object');
    }
    return raw.demigods;
  } catch (e) {
    throw new Error(`Could not parse ${DEMIGODS_JSON}: ${e.message}`);
  }
}

function extractParentGod(promptPath) {
  if (!promptPath || typeof promptPath !== 'string') return null;
  const m = promptPath.match(/demigods\/([^/]+)\/[^/]+\.txt/i);
  return m ? m[1] : null;
}

function demigodModel(demigodName, parentGod, parentModel, athenaOnK3, isFreeTier, prefix) {
  if (isFreeTier) {
    return parentModel;
  }
  if (SIMPLE_FLASH_DEMIGODS.has(demigodName)) {
    return `${prefix}glm-5.3-flash`;
  }
  if (APOLLO_REASONING_DEMIGODS.has(demigodName)) {
    return `${prefix}glm-5.3-flash`;
  }
  if (athenaOnK3 && ATHENA_IMPECCABLE_UPGRADE_DEMIGODS.has(demigodName)) {
    return `${prefix}glm-5.3-flash`;
  }
  return parentModel;
}

// --- Config shape application ----------------------------------------------

/**
 * Apply the GO (or Zen) config shape to opencode.json:
 *   - Restore god prompts to {file:...} references
 *   - Merge in all 118 demigods from opencode.demigods.json
 *   - Set plugin array to GO preset
 *   - Clear instructions
 *   - Set small_model to the family's Flash model (GO or Zen)
 *
 * Returns the number of structural changes made.
 */
function applyGoConfigShape(config, modelMap, forceImpeccable, family = 'GO') {
  let changes = 0;
  const isZen = family === 'ZEN';

  // v0.0.22 — THE FREE RESIDUE CLEANUP. A config applied under the old free
  // tier carries `provider.nvidia*` (and free-only OpenRouter entries). Those
  // lanes are dead and the L4 preflight rightly refuses them. Every
  // non-free apply strips them, so a machine upgrading from free lands on a
  // clean, validated config (never a fossil lane).
  if (config.provider && typeof config.provider === 'object') {
    for (const pid of Object.keys(config.provider)) {
      if (pid === 'nvidia' || pid.startsWith('nvidia-')) {
        delete config.provider[pid];
        changes++;
      }
    }
    if (Object.keys(config.provider).length === 0) delete config.provider;
  }
  // Zen demigods inherit opencode/<id> models (the Zen provider); GO demigods
  // use opencode-go/<id>. BYOK demigods inherit their parent god's model
  // (one lane for everything — the user's deliberate choice), so the prefix
  // is never used for them.
  const prefix = isZen ? 'opencode/' : 'opencode-go/';
  // Kimi K3 upgrades are a GO-plan concept (the impeccable flag forces the GO
  // K3 class). Zen has no K3 cap, and BYOK has no GO/Zen models at all —
  // the flag is ignored for both.
  const athenaOnK3 = !isZen && (forceImpeccable || modelMap.athena === 'opencode-go/kimi-k3');
  // small_model runs title generation + compaction (volume work). On BYOK it
  // must NOT fall back to a GO lane (the whole point of this strategy is that
  // GO may be out of quota) — it rides the verified free north-mini lane.
  const smallModel = isZen
    ? SMALL_MODEL_ZEN
    : GO_CONFIG_SHAPE.small_model;

  // --- 1. Restore god prompts to {file:...} references ---
  // L1 (MADRUGA-3 p1): the {file:} contract is only real when the file
  // exists. A missing god or a missing prompt file is an explicit error —
  // never WARN + keep whatever was there (a silent placeholder contract).
  for (const [godId, filePath] of Object.entries(GOD_PROMPT_FILES)) {
    const agent = config.agent[godId];
    if (!agent) {
      throw new Error(
        `god ${godId} missing from opencode.json — the ${family} shape requires ` +
        `all 10 gods; refusing to generate a partial pantheon.`
      );
    }
    const expectedRef = '{file:' + filePath + '}';
    // The referenced file must exist for EVERY god — a config that already
    // carries the right ref STRING to a missing file is exactly the
    // dangling-reference concession (checked even when the ref is unchanged).
    const fullPath = path.resolve(OLYMPUS_ROOT, filePath);
    if (!fs.existsSync(fullPath)) {
      throw new Error(
        `god prompt file missing for ${godId}: ${fullPath} — the ${family} ` +
        `shape references canonical prompt files; refusing to emit a config ` +
        `with a dangling reference. Restore the prompt files (they live at ` +
        `.opencode/prompts/agents/gods/) or fix opencode.json.`
      );
    }
    if (agent.prompt !== expectedRef) {
      log(`  ${godId}: prompt -> ${expectedRef}`);
      agent.prompt = expectedRef;
      changes++;
    }
  }

  // --- 2. Merge in demigods from opencode.demigods.json ---
  const demigods = loadDemigodsRegistry();
  let added = 0;
  let updatedModels = 0;
  for (const [name, dCfg] of Object.entries(demigods)) {
    const parentGod = dCfg.parent_god;
    const parentModel = modelMap[parentGod];
    if (!parentModel) {
      // L1 (MADRUGA-3 p1): a demigod whose parent has no model in the map
      // would be silently ABSENT from a config that claims all 128 agents —
      // refuse instead.
      throw new Error(
        `demigod ${name} has parent ${parentGod} with no model in the strategy ` +
        `map — the ${family} shape merges all 118 demigods; refusing to emit a ` +
        `partial registry. Fix the strategy map.`
      );
    }
    // BYOK: every demigod inherits its parent god's single lane (isByok is
    // passed where the GO/Zen shapes pass `false`, so the flash/K3 upgrade
    // branches — which only make sense inside the GO/Zen catalogs — never
    // fire on a provider that does not serve those ids).
    const newModel = demigodModel(name, parentGod, parentModel, athenaOnK3, false, prefix);

    if (!config.agent[name]) {
      // Add the demigod
      config.agent[name] = {
        mode: dCfg.mode || 'subagent',
        model: newModel,
        prompt: dCfg.prompt,
      };
      added++;
    } else if (config.agent[name].model !== newModel) {
      // Update model only (preserve existing prompt + mode)
      config.agent[name].model = newModel;
      updatedModels++;
    }
  }
  if (added > 0) {
    log(`  Added ${added} demigods from opencode.demigods.json`);
    changes += added;
  }
  if (updatedModels > 0) {
    log(`  Updated models for ${updatedModels} demigods`);
    changes += updatedModels;
  }

  // --- 3. Plugin array ---
  const expectedPlugins = GO_CONFIG_SHAPE.plugins;
  if (JSON.stringify(config.plugin || []) !== JSON.stringify(expectedPlugins)) {
    log(`  plugin array: ${config.plugin?.length || 0} -> ${expectedPlugins.length} entries`);
    config.plugin = [...expectedPlugins];
    changes++;
  }

  // --- 4. Instructions ---
  if (JSON.stringify(config.instructions || []) !== JSON.stringify(GO_CONFIG_SHAPE.instructions)) {
    config.instructions = [...GO_CONFIG_SHAPE.instructions];
    changes++;
  }

  // --- 5. small_model ---
  if (config.small_model !== smallModel) {
    log(`  small_model: ${config.small_model || '(none)'} -> ${smallModel}`);
    config.small_model = smallModel;
    changes++;
  }

  // --- 6. Top-level model = Apollo's model ---
  const apolloModel = modelMap.apollo;
  if (apolloModel && config.model !== apolloModel) {
    log(`  (top-level) model: ${config.model || '(none)'} -> ${apolloModel}`);
    config.model = apolloModel;
    changes++;
  }

  // --- 7. God models ---
  for (const godId of GOD_NAMES_LIST) {
    const agent = config.agent[godId];
    if (!agent) continue;
    const newModel = modelMap[godId];
    if (newModel && agent.model !== newModel) {
      log(`  ${godId}: ${agent.model || '(none)'} -> ${newModel}`);
      agent.model = newModel;
      changes++;
    }
  }

  return changes;
}

/**
 * Apply the free-tier config shape to opencode.json:
 *   - Inline + truncate god prompts (1000 chars max)
 *   - Remove all demigods (keep only the 10 gods)
 *   - Trim plugin array to free-tier preset
 *   - Set single short instruction string
 *   - Set small_model to an OpenRouter nano free model
 *
 * Returns the number of structural changes made.
 */
function applyFreeConfigShape(config, modelMap, strategy) {
  let changes = 0;

  // L1 (MADRUGA-3 p1): the free shape is a contract for all 10 gods — a
  // config that is missing one is a partial pantheon, refused loudly
  // (never silently granted/prompted around).
  for (const godId of GOD_NAMES_LIST) {
    if (!config.agent[godId]) {
      throw new Error(
        `god ${godId} missing from opencode.json — the free-tier shape ` +
        `requires all 10 gods; refusing to generate a partial pantheon.`
      );
    }
  }

  // W-V THE PLANNER LANE (the 11:53 specimen — the Code Mode lottery): the
  // free planner misread the Code Mode contract — it searched the catalog
  // for a write tool (the FILE tools are classic, never cataloged) and
  // declared itself BLOCKED while write sat available as a direct tool.
  // Denying `execute` for APOLLO flips the planner's sessions to CLASSIC
  // mode: write/read/bash direct, no code-mode instruction, no broken
  // catalog tools in the prompt. Surgical — the other nine gods keep code
  // mode (the MCP lane). Idempotent assert: never lost to a re-apply.
  if (!config.agent.apollo.permission || config.agent.apollo.permission.execute !== 'deny') {
    config.agent.apollo.permission = { ...(config.agent.apollo.permission || {}), execute: 'deny' };
    log('  apollo.permission.execute = deny — the planner rides CLASSIC mode (write is a direct tool; the Code Mode lottery ends)');
    changes++;
  }

  // --- 1. Inline + truncate god prompts (the free-tier token budget) ---
  // L1 (MADRUGA-3 p1): the 1000-char inline is a DESIGNED, loudly-logged
  // reduction (it keeps the request inside the provider's free rate
  // window) — never a placeholder contract. The canonical prompt file
  // must resolve to REAL content, or the apply fails with an explicit
  // error: a generated config that silently keeps a dangling {file:}
  // reference (or stale text) is exactly the concession this kills.
  const charLimit = OPENROUTER_PROMPT_CHAR_LIMIT; // single free-tier budget
  for (const godId of GOD_NAMES_LIST) {
    const agent = config.agent[godId];
    if (!agent) continue;

    const currentPrompt = agent.prompt || '';
    const promptMatch = currentPrompt.match(/\{file:([^}]+)\}/);
    let newPrompt;

    if (promptMatch) {
      // {file:...} reference — resolve it. Unreadable/missing file = the
      // config would carry a dangling reference: refuse, loudly.
      const filePath = path.resolve(OLYMPUS_ROOT, promptMatch[1]);
      let fullContent;
      try {
        fullContent = fs.readFileSync(filePath, 'utf-8');
      } catch (e) {
        throw new Error(
          `god prompt file unreadable for ${godId}: ${filePath} (${e.message}) — ` +
          `the free-tier generator inlines prompts from the canonical files and ` +
          `refuses to emit a config with a dangling reference. Restore the file ` +
          `or fix the prompt reference in opencode.json.`
        );
      }
      const cutIdx = fullContent.indexOf(FREE_PROMPT_CUT_MARKER);
      const rawCore = cutIdx > 0 ? fullContent.substring(0, cutIdx).trim() : fullContent;
      newPrompt = rawCore.length > charLimit
        ? rawCore.substring(0, charLimit)
        : rawCore;
      log(`  ${godId}: inlined prompt (${newPrompt.length} chars, was file ref, limit=${charLimit})`);
    } else if (currentPrompt.length > charLimit) {
      // Already inlined but too long — truncate (logged, by design).
      newPrompt = currentPrompt.substring(0, charLimit);
      log(`  ${godId}: truncated prompt (${charLimit} chars, was ${currentPrompt.length})`);
    } else {
      // Inlined and under the limit. The canonical prompt files are the
      // source of truth for god identity — refresh from them when the file
      // exists. Unreadable = refuse (same doctrine as above); absent = the
      // config already carries real content, nothing to generate.
      const canonicalPath = GOD_PROMPT_FILES[godId]
        ? path.resolve(OLYMPUS_ROOT, GOD_PROMPT_FILES[godId])
        : null;
      if (!canonicalPath || !fs.existsSync(canonicalPath)) continue;
      let fullContent;
      try {
        fullContent = fs.readFileSync(canonicalPath, 'utf-8');
      } catch (e) {
        throw new Error(`god prompt file unreadable for ${godId}: ${canonicalPath} (${e.message})`);
      }
      const cutIdx = fullContent.indexOf(FREE_PROMPT_CUT_MARKER);
      const rawCore = cutIdx > 0 ? fullContent.substring(0, cutIdx).trim() : fullContent;
      newPrompt = rawCore.length > charLimit
        ? rawCore.substring(0, charLimit)
        : rawCore;
      if (newPrompt === currentPrompt) continue;
      log(`  ${godId}: refreshed inlined prompt (${newPrompt.length} chars, was ${currentPrompt.length})`);
    }

    if (agent.prompt !== newPrompt) {
      agent.prompt = newPrompt;
      changes++;
    }
  }

  // --- 2. Remove demigods (keep only the 10 gods) ---
  const godSet = new Set(GOD_NAMES_LIST);
  let removed = 0;
  for (const id of Object.keys(config.agent)) {
    if (!godSet.has(id)) {
      delete config.agent[id];
      removed++;
    }
  }
  if (removed > 0) {
    log(`  Removed ${removed} demigods (free-tier keeps only the 10 gods)`);
    changes += removed;
  }

  // --- 3. Plugin array ---
  const expectedPlugins = FREE_CONFIG_SHAPE.plugins;
  if (JSON.stringify(config.plugin || []) !== JSON.stringify(expectedPlugins)) {
    log(`  plugin array: ${config.plugin?.length || 0} -> ${expectedPlugins.length} entries (free-tier preset)`);
    config.plugin = [...expectedPlugins];
    changes++;
  }

  // --- 3b. NVIDIA Build: strip cache plugins (they inject unsupported params) ---
  if (strategy === 'free-nvidia-build') {
    // (#189) The cache plugins are gone — v2 caches natively at the
    // provider layer, so there is nothing to strip here anymore.
    // Remove agent.skills entirely — NVIDIA rejects the 'skills' param
    // even when empty array. OpenCode core injects agent.skills into every
    // request; deleting the property prevents it from being sent.
    for (const godId of GOD_NAMES_LIST) {
      const agent = config.agent[godId];
      if (agent && 'skills' in agent) {
        delete agent.skills;
        changes++;
      }
    }
    if (changes) log(`  agent.skills: removed for all gods (NVIDIA Build incompatibility)`);
  }

  // --- 4. Instructions ---
  const expectedInstr = FREE_CONFIG_SHAPE.instructions;
  if (JSON.stringify(config.instructions || []) !== JSON.stringify(expectedInstr)) {
    config.instructions = [...expectedInstr];
    changes++;
    log(`  instructions: replaced with free-tier summary`);
  }

  // --- 5. small_model ---
  // Free Hybrid picks its small_model from the sources present (DeepSeek
  // V4.1 Flash free on Zen, Step 5 on GO, north-mini on OpenRouter, MiniMax
  // on NVIDIA) — volume work on a fast free lane. Legacy free ids resolve
  // to the same hybrid resolution.
  const expectedSmallModel = (strategy === 'free-hybrid' || isLegacyFreeId(strategy))
    ? (FREE_HYBRID_SMALL_MODEL || FREE_CONFIG_SHAPE.small_model)
    : FREE_CONFIG_SHAPE.small_model;
  if (config.small_model !== expectedSmallModel) {
    log(`  small_model: ${config.small_model || '(none)'} -> ${expectedSmallModel}`);
    config.small_model = expectedSmallModel;
    changes++;
  }

  // --- 6. Top-level model = Apollo's model (free-tier) ---
  const apolloModel = modelMap.apollo;
  if (apolloModel && config.model !== apolloModel) {
    log(`  (top-level) model: ${config.model || '(none)'} -> ${apolloModel}`);
    config.model = apolloModel;
    changes++;
  }

  // --- 7. God models ---
  for (const godId of GOD_NAMES_LIST) {
    const agent = config.agent[godId];
    if (!agent) continue;
    const newModel = modelMap[godId];
    if (newModel && agent.model !== newModel) {
      log(`  ${godId}: ${agent.model || '(none)'} -> ${newModel}`);
      agent.model = newModel;
      changes++;
    }
  }

  // --- 8. L1 (MADRUGA-3): grant the OLYMPUS overlay tools to every god ---
  // Structural fix for D9: free configs must carry the same toolset the GO
  // shape grants implicitly (via the overlay), so dispatch works on a
  // freshly generated lane with zero patches.
  for (const godId of GOD_NAMES_LIST) {
    const agent = config.agent[godId];
    if (!agent) continue;
    if (!agent.tools || typeof agent.tools !== 'object') agent.tools = {};
    for (const t of FREE_CONFIG_SHAPE.olympus_tools) {
      if (agent.tools[t] !== true) {
        agent.tools[t] = true;
        changes++;
      }
    }
  }
  log(`  L1: olympus tools granted to ${GOD_NAMES_LIST.length} gods (${FREE_CONFIG_SHAPE.olympus_tools.length} tools each)`);

  return changes;
}

// --- L4 (MADRUGA-3): live catalogue preflight -------------------------------

/**
 * MADRUGA-3 L4 / D19: validate every model ID in the candidate config
 * against the LIVE opencode catalogue (`opencode models <provider>`),
 * failing fast with the catalogue's own suggestion when an ID is dead.
 * The D19 incident: the refreshed free-models.json still mapped 3 agents
 * to nvidia/z-ai/glm-5.2, and subagent spawns died at model resolution
 * with "Model not found ... Did you mean: z-ai/glm-5.3?" — that error
 * must fire at APPLY time, not at spawn time.
 *
 * MADRUGA-3 p1 hardening — no silent skips, ever:
 *   - The probe is the opencode BINARY itself (node_modules/.bin/opencode
 *     is a native executable — invoking it via `node <path>` always fails,
 *     which made the first preflight revision silently skip every
 *     provider). It is executed directly via the shell.
 *   - Missing probe binary  -> explicit error (the ids cannot be
 *     validated; the D19 class would go uncaught).
 *   - Unqueryable provider  -> explicit error naming the provider + the
 *     ids left UNVALIDATED.
 *   Both escape with --force (the operator takes responsibility, loudly —
 *   same doctrine as the #56 key validation).
 */
/** Levenshtein distance — used to suggest the closest live lane for a dead id. */
function editDistance(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  return dp[a.length][b.length];
}

/** The three live ids closest to a dead id (same provider), best first. */
function closestLiveIds(deadId, liveLines, limit = 3) {
  const model = (id) => id.slice(id.indexOf('/') + 1).toLowerCase();
  const target = model(deadId);
  return [...liveLines]
    .sort((a, b) => {
      const da = editDistance(target, model(a));
      const db = editDistance(target, model(b));
      if (da !== db) return da - db;
      return a.localeCompare(b);
    })
    .slice(0, limit);
}

function preflightModelCatalogue(config, opts = {}) {
  // Collect distinct model ids from the candidate config.
  const ids = new Set();
  if (config.model) ids.add(config.model);
  if (config.small_model) ids.add(config.small_model);
  for (const a of Object.values(config.agent || {})) {
    if (a && typeof a === 'object' && typeof a.model === 'string') ids.add(a.model);
  }
  // F4 (MADRUGA-FIX-3): LANE-SIGHT — the D19 class escaped through here: a
  // dead lane in a provider block was INVISIBLE to this preflight (it only
  // collected pinned models), so glm-5.2 sat in the config while every pin
  // validated. Every id present in provider.*.models joins the set: a dead
  // LANE fails the apply loudly with the catalogue's own suggestions.
  for (const [pid, pcfg] of Object.entries(config.provider || {})) {
    if (pcfg && pcfg.models && typeof pcfg.models === 'object') {
      for (const mid of Object.keys(pcfg.models)) {
        if (typeof mid === 'string' && mid.includes('/')) ids.add(`${pid}/${mid}`);
      }
    }
  }
  // Group by provider (first path segment). #106: family-prefixed lanes
  // (nvidia-glm/z-ai/glm-5.3 etc.) validate against the BUILT-IN `nvidia`
  // catalogue — the family entry is the same model on the same NVIDIA
  // Build endpoint, routed through a per-family client pool; before the
  // first apply writes the family providers, `opencode models nvidia-glm`
  // would report "Provider not found" (the probe reads the on-disk config).
  // The 2026-10-23 lane set: glm / minimaxai / meta / openai (the dead
  // families google/step stay matched for legacy configs; nvidia-minimaxai
  // joins with the new volume lane).
  const FAMILY_PROVIDER_RE = /^(nvidia-glm|nvidia-deepseek|nvidia-kimi|nvidia-meta|nvidia-google|nvidia-step|nvidia-openai|nvidia-minimaxai)$/;
  const byProvider = new Map();
  for (const id of ids) {
    const family = id.split('/')[0];
    const probeProvider = FAMILY_PROVIDER_RE.test(family) ? 'nvidia' : family;
    const probeId = probeProvider !== family ? id.replace(/^nvidia-[a-z]+\//, 'nvidia/') : id;
    if (!byProvider.has(probeProvider)) byProvider.set(probeProvider, []);
    byProvider.get(probeProvider).push(probeId);
  }
  // ENV ESCAPE (V003-CI): a provider whose catalogue cannot be QUERIED in
  // this environment (e.g. no NVIDIA key on a CI runner) is dropped from the
  // probe set LOUDLY via OLYMPUS_PREFLIGHT_SKIP_PROVIDERS (comma list) —
  // its ids are out of scope for this run, logged, never silently trusted.
  // Queryable providers keep FULL strictness: a dead id in a live catalogue
  // still hard-fails with suggestions (the D19 net stays up for the
  // providers this environment can actually see).
  const skipProviders = new Set(
    String(process.env.OLYMPUS_PREFLIGHT_SKIP_PROVIDERS || '')
      .split(',').map((x) => x.trim()).filter(Boolean),
  );
  for (const sp of skipProviders) {
    if (byProvider.has(sp)) {
      log(`  L4: provider '${sp}' skipped by OLYMPUS_PREFLIGHT_SKIP_PROVIDERS (${byProvider.get(sp).length} id(s) out of scope this run — validated on boxes that hold the key)`);
      byProvider.delete(sp);
    }
  }
  // The standalone / packaged tree may carry @opencode/cli's real binary
  // without npm's .bin symlink (electron-builder copies node_modules but not
  // the link farm). Resolve the package bin before declaring the probe
  // missing.
  const opencodeBin = [
    path.join(OLYMPUS_ROOT, 'node_modules', '.bin', 'opencode'),
    path.join(OLYMPUS_ROOT, 'node_modules', '@opencode', 'cli', 'bin', 'opencode.exe'),
  ].find((p) => fs.existsSync(p)) || path.join(OLYMPUS_ROOT, 'node_modules', '.bin', 'opencode');
  if (!fs.existsSync(opencodeBin)) {
    const msg =
      `L4 catalogue preflight: the opencode catalogue probe is missing (${opencodeBin}) — ` +
      `model ids cannot be validated and the D19 class (dead ids breaking subagent ` +
      `spawns at resolution time) would go uncaught. Restore node_modules, or re-run ` +
      `with --force to apply unvalidated (taking responsibility for spawn failures).`;
    if (opts.force) {
      log(`WARNING: ${msg}`);
      return { ok: true, failures: [] };
    }
    return { ok: false, failures: [], msg };
  }
  const failures = [];
  const unvalidated = [];
  // #147 (THE V2 ACTIVATION): v2's `models` CLI takes NO provider arg — it
  // lists ALL models once. Probe the CLI generation up front and cache the
  // full catalogue for v2; v1 keeps the per-provider form (unchanged).
  let v2Catalogue = null;
  try {
    const v = execSync(`"${opencodeBin}" --version`, { encoding: 'utf-8', timeout: 15_000 }).trim();
    if (/^opencode v?2\./.test(v)) {
      v2Catalogue = execSync(
        `"${opencodeBin}" models`,
        { encoding: 'utf-8', timeout: 60_000, stdio: ['ignore', 'pipe', 'pipe'] },
      );
      log(`L4: opencode v2 detected — the full catalogue cached once (${(v2Catalogue || '').split('\n').filter(Boolean).length} ids)`);
    }
  } catch { /* falls back to the v1 per-provider form */ }
  for (const [provider, providerIds] of byProvider) {
    let catalogue = '';
    try {
      if (v2Catalogue !== null) {
        // v2: filter the cached full list by the provider prefix.
        catalogue = (v2Catalogue || '')
          .split('\n')
          .map((l) => l.trim())
          .filter((l) => l.startsWith(`${provider}/`) || l.startsWith(`${provider}:`))
          .join('\n');
      } else {
        // The probe is the opencode binary itself (a native executable) —
        // invoke it directly via the shell, never through process.execPath.
        catalogue = execSync(
          `"${opencodeBin}" models ${provider}`,
          { encoding: 'utf-8', timeout: 60_000, stdio: ['ignore', 'pipe', 'pipe'] },
        );
      }
    } catch (e) {
      unvalidated.push({ provider, ids: providerIds, err: String(e.message || e).slice(0, 120) });
      continue;
    }
    const lines = new Set(catalogue.split('\n').map(l => l.trim()).filter(Boolean));
    for (const id of providerIds) {
      if (!lines.has(id)) {
        // Suggest the closest live ids (edit distance on the model part) —
        // the D19 failure should name its live successor, not the first three
        // lines of the provider catalogue.
        const suggestions = closestLiveIds(id, [...lines]);
        failures.push({ id, provider, suggestions });
      }
    }
  }
  const problems = [];
  if (failures.length > 0) {
    const lines = failures.map(f =>
      `    ${f.id}${f.suggestions.length ? `  (live suggestions: ${f.suggestions.join(', ')})` : ''}`);
    problems.push(
      `L4 catalogue preflight: ${failures.length} model id(s) not in the live catalogue — the D19 failure shape (stale ids break subagent spawns at resolution time):\n` +
      lines.join('\n'));
  }
  if (unvalidated.length > 0) {
    const lines = unvalidated.map(u =>
      `    provider '${u.provider}': catalogue query failed (${u.err}) — ${u.ids.length} id(s) left UNVALIDATED`);
    problems.push(
      `L4 catalogue preflight: could not validate ${unvalidated.reduce((n, u) => n + u.ids.length, 0)} model id(s):\n` +
      lines.join('\n'));
  }
  if (problems.length > 0) {
    const msg =
      problems.join('\n') +
      `\n  Fix the strategy map, or re-run with --force to apply anyway (spawns on unvalidated/dead ids WILL fail).`;
    if (opts.force) {
      log(`WARNING: ${msg}`);
      return { ok: true, failures };
    }
    return { ok: false, failures, msg };
  }
  return { ok: true, failures: [] };
}

// --- State file ------------------------------------------------------------

function writeStateFile(strategy, changes, backupPath, noOp = false) {
  try {
    const state = {
      strategy,
      applied_at: new Date().toISOString(),
      agent_count: 0,
      god_prompts: 'unknown',
      demigods_loaded: false,
      plugins_enabled: 0,
      changes,
      backup_path: backupPath,
      // N37 (SWEEP-1): a no-op apply is a NO-OP — never recorded as a bare
      // "applied". The state file carries the marker so the convergence
      // signal (the guard) stays the only source of truth.
      ...(noOp ? { noOp: true, note: 'no changes — config already matched; verify with the budget-guard, not this file' } : {}),
    };
    // Re-read the just-written opencode.json to populate state fields
    if (fs.existsSync(OPENCODE_JSON)) {
      const cfg = JSON.parse(fs.readFileSync(OPENCODE_JSON, 'utf-8'));
      state.agent_count = Object.keys(cfg.agent || {}).length;
      state.plugins_enabled = (cfg.plugin || []).length;
      state.demigods_loaded = state.agent_count > 10;
      const apollo = cfg.agent?.apollo;
      if (apollo?.prompt?.startsWith('{file:')) {
        state.god_prompts = 'file_refs';
      } else if (apollo?.prompt) {
        state.god_prompts = 'inlined';
      }
    }
    ensureDir(OLYMPUS_HOME);
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf-8');
    log(`State written to ${STATE_FILE}`);
    // v0.0.22 (W2) — THE ONE SOURCE OF TRUTH: strategy.json. The legacy
    // active-strategy.json above stays for older builds; the app reads
    // strategy.json (src/lib/strategy-state.ts) and mirrors the legacy files.
    try {
      const canonical = {
        version: 1,
        strategy,
        appliedAt: state.applied_at,
        agentCount: state.agent_count,
        godPrompts: state.god_prompts,
        demigodsLoaded: state.demigods_loaded,
        plugins: Array.isArray(state.plugins) ? state.plugins : null,
        changes,
        backupPath,
        noOp: noOp === true,
      };
      fs.writeFileSync(path.join(OLYMPUS_HOME, 'strategy.json'), JSON.stringify(canonical, null, 2), 'utf-8');
      log(`Strategy state written to ${path.join(OLYMPUS_HOME, 'strategy.json')}`);
    } catch (e) {
      log(`Warning: could not write strategy.json: ${e.message}`);
    }
    // #ONE-TRUTH (the AIME specimen, 2026-10-24): the strategy lived in four
    // places and they disagreed — the store default (go-balanced), this state
    // file (go-budget), llm-providers.json (free-hybrid) and the actual
    // opencode.json. The LLM Strategy panel reads llm-providers.json, so it
    // showed "free-hybrid" while every god ran on a dead GO lane. Applying a
    // strategy now WRITES THE SAME ID into llm-providers.json — the panel and
    // the config cannot disagree afterwards.
    try {
      const cfg = fs.existsSync(PROVIDERS_FILE)
        ? JSON.parse(fs.readFileSync(PROVIDERS_FILE, 'utf-8'))
        : {};
      if (cfg.strategy !== strategy) {
        cfg.strategy = strategy;
        cfg.per_god_overrides = cfg.per_god_overrides || {};
        fs.writeFileSync(PROVIDERS_FILE, JSON.stringify(cfg, null, 2), 'utf-8');
        log(`Strategy recorded in ${PROVIDERS_FILE}: ${strategy}`);
      }
    } catch (e) {
      log(`Warning: could not record the strategy in ${PROVIDERS_FILE}: ${e.message}`);
    }
  } catch (e) {
    log(`Warning: could not write state file: ${e.message}`);
  }
}

// --- Load / Save -----------------------------------------------------------

/**
 * Restart the warm `opencode serve` instance after a strategy switch.
 *
 * The warm server loads opencode.json ONCE at startup and keeps its in-memory
 * config — including per-god models — for the whole lifetime of the process.
 * Rewriting opencode.json alone (what this script previously did) never takes
 * effect on a running server, so switching e.g. free-groq → free-openrouter
 * kept serving the OLD models. The symptoms the user hit: every free strategy
 * test ran the same model (groq/gpt-oss-120b), overflowed the same 12K TPM
 * window, and fell into the same auto-compaction "anchored summary" loop.
 *
 * Killing the server here forces the next terminal message to cold-start and
 * load the freshly written opencode.json. The conversation→session map is also
 * cleared so stale sessions (created under the old models) are not resumed.
 */
function restartWarmServer() {
  const pidFile = path.join(OLYMPUS_HOME, 'opencode-server.pid');
  const sessionMapFile = path.join(OLYMPUS_HOME, 'opencode-sessions.json');
  let pid = null;
  try {
    const raw = JSON.parse(fs.readFileSync(pidFile, 'utf-8'));
    if (raw && typeof raw.pid === 'number') pid = raw.pid;
  } catch {}
  if (pid) {
    try {
      process.kill(pid, 'SIGTERM');
      log(`Warm OpenCode server stopped (pid ${pid}) — next message cold-starts with the new strategy config`);
    } catch (e) {
      log(`Note: warm OpenCode server (pid ${pid}) already gone (${e.code || e.message})`);
    }
  }
  try { fs.unlinkSync(pidFile); } catch {}
  try { fs.unlinkSync(sessionMapFile); } catch {}
  // v0.1.40.1 — clear the per-project maps too; otherwise a strategy switch
  // resumes sessions created under the OLD model config.
  try {
    const sessionsDir = path.join(OLYMPUS_HOME, 'sessions');
    for (const file of fs.readdirSync(sessionsDir)) {
      if (file.endsWith('.json')) { try { fs.unlinkSync(path.join(sessionsDir, file)); } catch {} }
    }
  } catch {}
}

function loadOpendcodeJson() {
  if (!fs.existsSync(OPENCODE_JSON)) {
    throw new Error(`opencode.json not found at ${OPENCODE_JSON}`);
  }
  try {
    return JSON.parse(fs.readFileSync(OPENCODE_JSON, 'utf-8'));
  } catch (e) {
    throw new Error(`Could not parse opencode.json: ${e.message}`);
  }
}

function saveOpendcodeJson(config) {
  const content = JSON.stringify(config, null, 2) + '\n';
  fs.writeFileSync(OPENCODE_JSON, content, 'utf-8');
}

// --- Status ----------------------------------------------------------------

function showStatus() {
  console.log('=== OLYMPUS Strategy Status ===\n');

  // State file
  if (fs.existsSync(STATE_FILE)) {
    try {
      const state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf-8'));
      console.log(`Last applied strategy: ${state.strategy}`);
      console.log(`Applied at:           ${state.applied_at}`);
      console.log(`Agent count:          ${state.agent_count}`);
      console.log(`God prompts:          ${state.god_prompts}`);
      console.log(`Demigods loaded:      ${state.demigods_loaded}`);
      console.log(`Plugins enabled:      ${state.plugins_enabled}`);
      if (state.backup_path) {
        console.log(`Last backup:          ${state.backup_path}`);
      }
      console.log('');
    } catch (e) {
      console.log(`(could not read state file: ${e.message})\n`);
    }
  } else {
    console.log('(no state file — strategy never applied via this script)\n');
  }

  // Current opencode.json
  if (fs.existsSync(OPENCODE_JSON)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(OPENCODE_JSON, 'utf-8'));
      const agents = Object.keys(cfg.agent || {});
      const gods = agents.filter(a => GOD_IDS.has(a));
      const demigods = agents.filter(a => !GOD_IDS.has(a));
      const apolloPrompt = cfg.agent?.apollo?.prompt || '';
      console.log(`Current opencode.json:`);
      console.log(`  Total agents:        ${agents.length} (${gods.length} gods + ${demigods.length} demigods)`);
      console.log(`  God prompts:         ${apolloPrompt.startsWith('{file:') ? 'file_refs' : 'inlined'}`);
      console.log(`  Apollo prompt len:   ${apolloPrompt.length}`);
      console.log(`  Top-level model:     ${cfg.model}`);
      console.log(`  Small model:         ${cfg.small_model}`);
      console.log(`  Plugins:             ${(cfg.plugin || []).length}`);
      console.log(`  Instructions:        ${(cfg.instructions || []).length}`);
      console.log(`  Has skills.paths:    ${!!(cfg.skills?.paths)}`);
      console.log('');
    } catch (e) {
      console.log(`(could not parse opencode.json: ${e.message})\n`);
    }
  } else {
    console.log(`opencode.json not found at ${OPENCODE_JSON}\n`);
  }

  // Backups
  const backups = listBackups();
  console.log(`Backups (${backups.length} total, max ${MAX_BACKUPS}):`);
  if (backups.length === 0) {
    console.log('  (none)');
  } else {
    for (const b of backups.slice(0, 5)) {
      console.log(`  ${b}`);
    }
    if (backups.length > 5) {
      console.log(`  ... and ${backups.length - 5} more`);
    }
  }
  process.exit(0);
}

// --- Main ------------------------------------------------------------------

function printHelp() {
  console.log(`Usage: node scripts/apply-strategy.js [options]

Options:
  --strategy <id>    Apply a strategy. Valid:
                       go-ultra, go-quality, go-balanced, go-budget,
                       zen-max-quality, zen-balanced, zen-budget ("Zen"),
                       local (your own hardware — Ollama / LM Studio /
                              vLLM / llama.cpp / any OpenAI-compatible),
                       custom-<id>
  --refresh-models   Deprecated (the free tier is retired in v0.0.22).
  --force            Bypass the L4 catalogue preflight (apply anyway,
                     taking responsibility for unvalidated model ids).
  --impeccable       Force Athena's K3 upgrade (GO strategies only —
                     also upgrades Athena's UI demigods). Ignored on
                     Zen / BYOK / local strategies.
  --restore [path]   Restore opencode.json from backup. If <path> is
                     omitted, restores the most recent backup.
  --status           Show current strategy state + backup list.
  --list-backups     List all backups (alias for --status's backup section).
  --dry-run          Don't write any files — just log what would change.
  --keep-overrides   Preserve per-god overrides from ~/.olympus/llm-providers.json
                     when applying a strategy (default: clear them).
  --help, -h         Show this help.

Strategy shapes:
  GO-plan strategies (go-ultra, go-quality, go-balanced, go-budget; go-max-quality legacy, custom-*):
    - All 81 configured agents present (10 gods + 61 demigods + 10 hop executors)
    - God prompts use {file:...} references (full prompt fidelity)
    - Plugin array includes all 4 local plugins
    - Empty instructions array
    - small_model = opencode-go/deepseek-v4-flash

  Zen strategies (zen-max-quality, zen-balanced, zen-budget [Zen]):
    - Same full shape as GO (81 configured agents, file-ref prompts, 4 plugins)
    - Models use the opencode/<id> prefix (OpenCode Zen, pay-as-you-go)
    - small_model = opencode/deepseek-v4-flash

  Local strategy (local):
    - Full 81-agent shape (10 gods + 61 demigods + 10 hop executors, {file:} prompts, 4 plugins)
    - A local provider block is written from the PROBE result
      (Ollama :11434 / LM Studio :1234 / vLLM :8000 / llama.cpp :8080)
    - Every god pinned to local/<model>; small_model rides the same lane
    - With no endpoint answering the apply REFUSES with the probe table
      (see the living guide)

State file:
  After each successful apply, writes ~/.olympus/active-strategy.json
  with the active strategy + config shape. opencode-spawn.ts reads this
  to verify the config matches before spawning opencode.

Backups:
  ~/.olympus/backups/opencode.json.<timestamp>.bak
  Most recent ${MAX_BACKUPS} backups are kept; older ones are pruned.

If --strategy is omitted, reads from ~/.olympus/llm-providers.json.
Defaults to go-balanced if no config found.

The script is idempotent — running twice with the same strategy is a no-op.
`);
}

async function main() {
  const args = process.argv.slice(2);
  let cliStrategy = null;
  let forceImpeccable = false;
  let dryRun = false;
  let restorePath = null;
  let doRestore = false;
  let doStatus = false;
  let refreshModels = false;
  let keepOverrides = false;
  let forceApply = false;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--strategy' && args[i + 1]) {
      cliStrategy = args[i + 1];
      i++;
    } else if (args[i] === '--impeccable') {
      forceImpeccable = true;
    } else if (args[i] === '--force') {
      forceApply = true;
      FORCE_FREE_APPLY = true;
    } else if (args[i] === '--dry-run') {
      dryRun = true;
    } else if (args[i] === '--refresh-models') {
      refreshModels = true;
    } else if (args[i] === '--keep-overrides') {
      keepOverrides = true;
    } else if (args[i] === '--restore') {
      doRestore = true;
      // Optional path argument
      if (args[i + 1] && !args[i + 1].startsWith('--')) {
        restorePath = args[i + 1];
        i++;
      }
    } else if (args[i] === '--status' || args[i] === '--list-backups') {
      doStatus = true;
    } else if (args[i] === '--help' || args[i] === '-h') {
      printHelp();
      process.exit(0);
    } else {
      log(`ERROR: unknown argument: ${args[i]}`);
      log(`Run with --help for usage.`);
      process.exit(1);
    }
  }

  if (doStatus) {
    showStatus();
  }

  // Optionally re-fetch the live free model lists before applying (so the
  // Free / Free Big Pickle strategies pick up any newly released flagships).
  if (refreshModels) {
    const refreshScript = path.join(OLYMPUS_ROOT, 'scripts', 'refresh-free-models.js');
    if (fs.existsSync(refreshScript)) {
      log('Refreshing live free model lists...');
      try {
        execSync(`node "${refreshScript}" --force`, { stdio: 'inherit' });
      } catch (e) {
        log(`WARNING: model refresh failed (${e.message}) — continuing with cached/curated models`);
      }
    } else {
      log('WARNING: scripts/refresh-free-models.js not found — continuing with curated models');
    }
  }

  if (doRestore) {
    restoreBackup(restorePath);
  }

  // Fix C1 (2026-09-28): a CLI strategy switch clears Settings-saved per-god
  // overrides so a stale pin can never silently win over the strategy map.
  // --keep-overrides preserves the pins; --restore and --dry-run never touch
  // them.
  if (cliStrategy && !doRestore && !keepOverrides && !dryRun) {
    const cleared = clearProviderOverrides();
    if (cleared > 0) {
      log(`Cleared ${cleared} per-god override(s) (use --keep-overrides to preserve).`);
    }
  }

  log(`Olympus root: ${OLYMPUS_ROOT}`);
  log(`opencode.json: ${OPENCODE_JSON}`);
  log(`demigods.json: ${DEMIGODS_JSON}`);
  log(`backups dir:   ${BACKUP_DIR}`);
  log(`state file:    ${STATE_FILE}`);
  if (dryRun) log('** DRY RUN — no files will be written **');

  const strategy = resolveStrategy(cliStrategy);
  // v0.1.48 — BURN hard guard: go-ultra requires an explicitly confirmed,
  // unexpired, unkilled BURN session (burn-guard.json). --force cannot bypass.
  if (strategy === 'go-ultra' && !burnGuardAllowsBurn()) {
    log(`ERROR: BURN (go-ultra) is blocked by the BURN guard — it is off until explicitly confirmed for a session.`);
    log('  Activate with POST /api/olympus/policy {"action":"burn-confirm","confirm":true}');
    log('  or use ECO/BALANCED. The kill switch and cost-caps always apply.');
    process.exit(1);
  }
  // v0.1.27 — BUDGET-ONLY BY DEFAULT. The GO account can be burned by a
  // single Quality/Ultra/Zen apply; those tiers now require an explicit
  // unlock (--force or ~/.olympus/budget-guard.json {"mode":"open"}).
  if (!forceApply) {
    let guard = { mode: 'budget', allowBalanced: true };
    try { guard = JSON.parse(fs.readFileSync(path.join(OLYMPUS_HOME, 'budget-guard.json'), 'utf-8')); } catch { /* defaults */ }
    if (guard?.mode !== 'open') {
      const allowed = strategy === 'local'
        || strategy === 'go-eco'
        || strategy === 'go-budget'
        || strategy === 'go-ultra' // already passed the BURN guard above
        || (guard?.allowBalanced !== false && strategy === 'go-balanced');
      if (!allowed) {
        log(`ERROR: Budget-only mode blocks strategy '${strategy}'.`);
        log('  Allowed: local, ECO (go-eco), BALANCED (go-balanced), and BURN only with an explicit BURN session.');
        log('  To unlock Zen/other internal lanes explicitly: re-run with --force, or set');
        log('  ~/.olympus/budget-guard.json to {"mode":"open"}.');
        process.exit(1);
      }
    }
  }
  log(`Applying strategy: ${strategy}${forceImpeccable ? ' (impeccable forced)' : ''}`);

  let modelMap;
  try {
    modelMap = await getModelMap(strategy);
  } catch (e) {
    log(`ERROR: ${e.message}`);
    process.exit(1);
  }
  // #106: the provider split's key plumbing — mirror the user's nvidia key
  // to the family ids BEFORE the config carries family lanes (the dispatch
  // path reads auth.json per provider id). Free Hybrid mirrors only when the
  // resolved map actually rides an nvidia-* lane. Skipped on --dry-run.
  const usesNvidiaLanes = Object.values(modelMap || {}).some((m) => String(m).startsWith('nvidia-'));
  if (usesNvidiaLanes && !dryRun) {
    mirrorNvidiaFamilyAuthKeys();
  }

  // Force Athena to K3 if --impeccable is set (GO strategies only — K3 is a
  // GO-plan class; Zen/free strategies have no K3 cap to force).
  if (forceImpeccable) {
    if (strategyFamily(strategy) !== 'GO') {
      log(`  IMPECCABLE: only meaningful for GO strategies (${strategy} is ${strategyFamily(strategy).toLowerCase()}) — skipping`);
    } else if (modelMap.athena !== 'opencode-go/kimi-k3') {
      log(`  IMPECCABLE: Athena ${modelMap.athena} -> opencode-go/kimi-k3 (forced)`);
      modelMap.athena = 'opencode-go/kimi-k3';
    }
  }

  // Merge per-god overrides from ~/.olympus/llm-providers.json (Settings
  // dialog). Unknown/stale overrides are dropped in favor of the strategy
  // default; on free-family strategies (free-* + custom-*) paid-model
  // overrides are dropped too (money safety).
  modelMap = mergePerGodOverrides(modelMap, strategy);

  let config;
  try {
    config = loadOpendcodeJson();
  } catch (e) {
    log(`ERROR: ${e.message}`);
    process.exit(1);
  }

  // Create backup BEFORE modifying (only if there are changes to make)
  let backupPath = null;
  if (!dryRun) {
    backupPath = createBackup();
  }

  log('Applying config shape + model map:');
  let changes;
  try {
    const family = strategyFamily(strategy);
    if (family === 'FREE') {
      changes = applyFreeConfigShape(config, modelMap, strategy);
      // #106: the per-family provider entries (one client pool per family)
      // for the distributed pantheon — BEFORE the limit harmonizer, so the
      // family lanes exist when it runs.
      if (strategy === 'free-nvidia-build' || usesNvidiaLanes) {
        changes += applyNvidiaFamilyProviders(config);
      }
      // Output caps for the free providers (max_tokens override) + strip
      // any leftover debug proxy baseURL.
      changes += applyFreeProviderLimits(config, modelMap);
    } else {
      // GO and Zen both use the full shape (128 agents, file-ref prompts,
      // 8 plugins); only the model prefix + small_model differ. LOCAL rides
      // the same full shape, plus its own provider block (the probe result).
      changes = applyGoConfigShape(config, modelMap, forceImpeccable, family);
      if (strategy === 'local' && LOCAL_LANE) {
        changes += applyLocalProvider(config, LOCAL_LANE.endpoint, LOCAL_LANE.model);
        config.small_model = `local/${LOCAL_LANE.model}`;
        log(`  local provider wired: ${LOCAL_LANE.endpoint} (${LOCAL_LANE.runtime}) · model ${LOCAL_LANE.model}`);
      }
    }
  } catch (e) {
    log(`ERROR: ${e.message}`);
    process.exit(1);
  }

  // L4 (MADRUGA-3): live catalogue preflight BEFORE writing the config —
  // the D19 class (dead model ids) must fail at apply time with the
  // catalogue's own suggestion, never at spawn time. --force escapes
  // loudly (same doctrine as the #56 key validation).
  log('L4: validating model ids against the live catalogue…');
  // v0.0.22 (W1): `local/*` ids are served by the user's own endpoint, not
  // by the cloud catalogue — the probe above IS their validation.
  const preflight = strategy === 'local'
    ? { ok: true, failures: [], msg: 'local lane — probe-validated, catalogue preflight skipped' }
    : preflightModelCatalogue(config, { force: forceApply });
  if (!preflight.ok) {
    log(`ERROR: ${preflight.msg}`);
    process.exit(1);
  }

  if (changes === 0) {
    log('No changes needed -- opencode.json already matches the strategy.');
    // Still update state file (in case the strategy was applied via a
    // different mechanism and the state file is stale).
    if (!dryRun) writeStateFile(strategy, 0, backupPath, true); // N37: the no-op marker
    process.exit(0);
  }

  if (dryRun) {
    log(`** DRY RUN — would have made ${changes} change(s). Not writing. **`);
    process.exit(0);
  }

  try {
    saveOpendcodeJson(config);
    log(`OK: Applied strategy "${strategy}" -- ${changes} change(s) in opencode.json`);
    writeStateFile(strategy, changes, backupPath);

    // The warm server keeps its startup config in memory — a strategy switch
    // must restart it so the new opencode.json actually takes effect (and stale
    // sessions from the previous models are not resumed).
    restartWarmServer();

    // Helpful follow-up message
    console.log('');
    const family = strategyFamily(strategy);
    if (family === 'FREE') {
      console.log('  Free-tier config applied:');
      console.log('    - 10 gods only (demigods removed)');
      console.log('    - God prompts inlined (OpenRouter/NVIDIA: 1000 chars)');
      console.log('    - Plugins trimmed to overlay + router + cache');
      if (strategy === 'free-nvidia-build') {
        console.log('    - The DISTRIBUTED PANTHEON (#106): per-god model lanes on the');
        console.log('      user-pinned NVIDIA anchors — no single pool, no Nemotron (the');
        console.log('      user\'s ban). The anchor set is pinned; the refresh verifies');
        console.log('      availability, never replaces.');
      } else {
        console.log('    - Gods routed to the strongest free models live right now');
        console.log('      (curated defaults when ~/.olympus/free-models.json is stale/absent)');
      }
      console.log('    - Per-god overrides from Settings merged in (stale ones dropped)');
      console.log('');
      console.log('  Free Hybrid reads every free source you have registered:');
      console.log('    OpenCode GO free · OpenCode Zen free · OpenRouter free · NVIDIA Build free');
      console.log('  The strongest available lane is assigned per god (planning, orchestration,');
      console.log('  code, QA, research, vault). More APIs = a stronger free pantheon.');
      console.log('  Pin any god: ~/.olympus/free-hybrid-overrides.json');
      console.log('    { "athena": "opencode/minimax-m3.1-flash-free" }');
      console.log('');
      console.log('  To register a free source: run `olympus opencode` → Settings → Providers');
      console.log('  (OpenCode Zen/GO, OpenRouter, NVIDIA Build) or `npm run refresh-free-models`.');
      console.log('');
      console.log('  To switch back to GO plan:');
      console.log('    node scripts/apply-strategy.js --strategy go-balanced');
    } else if (family === 'ZEN') {
      console.log('  Zen config applied (full OLYMPUS shape on OpenCode Zen):');
      console.log('    - All 81 configured agents present (10 gods + 61 demigods + 10 hop executors)');
      console.log('    - God prompts use {file:...} references');
      console.log('    - All 8 local plugins enabled');
      console.log('    - All gods on Zen models (opencode/<id>)');
      console.log('');
      console.log('  To authorize Zen: run `olympus opencode`, then `/connect`');
      console.log('  and select OpenCode Zen (paste your API key).');
      console.log('');
      console.log('  To switch to the GO plan:');
      console.log('    node scripts/apply-strategy.js --strategy go-balanced');
      console.log('');
      console.log('  To switch to the local lane (your own hardware):');
      console.log('    node scripts/apply-strategy.js --strategy local');
    } else {
      console.log('  GO-plan config applied:');
      console.log('    - All 81 configured agents present (10 gods + 61 demigods + 10 hop executors)');
      console.log('    - God prompts use {file:...} references');
      console.log('    - All 8 local plugins enabled');
      console.log('    - All gods on GO-plan models');
      console.log('');
      console.log('  To switch to Zen (pay-as-you-go, no request caps):');
      console.log('    node scripts/apply-strategy.js --strategy zen-balanced');
      console.log('');
      console.log('  To switch to the local lane (your own hardware):');
      console.log('    node scripts/apply-strategy.js --strategy local');
      console.log('');
      console.log('  To restore the previous config:');
      console.log('    node scripts/apply-strategy.js --restore');
    }
    process.exit(0);
  } catch (e) {
    log(`ERROR: failed to write opencode.json: ${e.message}`);
    process.exit(1);
  }
}

// MADRUGA-FIX-3 (F2): the main-guard — importing this module (the budget
// guard imports FREE_MODEL_LIMITS) must NEVER execute the apply. Only a
// direct CLI invocation runs main().
import { pathToFileURL } from 'node:url';
const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isDirectRun) {
  main().catch((e) => { log(`ERROR: ${e?.message ?? e}`); process.exit(1); });
}

// F2: the curated table as GUARDABLE DATA — the budget guard reads the
// generator's source of truth directly (N29: the guard now declares its
// surfaces: the generator table + the working-tree config).
export { FREE_MODEL_LIMITS };
