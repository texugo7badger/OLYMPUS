/**
 * model-pulse.ts — v0.2.10: one honest answer to "which model is each god on,
 * and will Astra handle planning/architecture/review right now?"
 *
 * Sources: effective strategy map, project pins, live lane lock/hop override,
 * subscription snapshot (official usage API) and the browser-measured ChatGPT
 * anchor (5h + monthly) when the API is unavailable.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ASTRA, SOL, EXECUTOR, taskPhase } from './phase-routing';
import { astraPermissionStatus, hasAstraPermission } from './astra-permission';
import { buildCloudflareBudget, evaluateCloudflareBudgetState, readCloudflareDailyUsage } from './cloudflare-usage';
import { CLOUDFLARE_DISPATCH_BLOCK } from './cloudflare-quota';
import { getEffectiveModels } from './effective-models';
import { resolveFreeRouting } from './free-routing-store';
import { presetModeForStrategy } from './weekly-presets';
import { effectiveProjectStrategy, projectGodMap } from './project-strategies';
import { GOD_IDS } from './model-strategies';
import { getSubscriptionSnapshot, type SubscriptionLimit } from './subscriptions';
import { assessChatGptBrowserUsage, readChatGptBrowserUsage } from './chatgpt-browser-usage';
import { readWalkLock } from './hop-runtime/walk-lock';
import { loadHopState } from './hop-runtime/hop-state';
import { readHopOverrides } from './hop-runtime/hop-overrides';
import { PROJECTS_DIR } from './project-context';
import { resolveRuntimeRoot } from './runtime-root';
import { cloudflarePaygApproved } from './owner-consents';
import { buildGuardrailsSummary } from './guardrails-summary';

export interface PhaseModelOptions {
  configured: string | null;
  astraAvailable: boolean;
  /** Active, estimated user grant for Astra (required before any Astra use). */
  astraPermitted?: boolean;
  /** Sol 6.2 on the same ChatGPT subscription quota (fallback when Astra is not permitted/available). */
  solAvailable?: boolean;
  executorAvailable: boolean;
  phaseRoutingEnabled?: boolean;
}

/** The model the phase policy will try first for a hop/prompt. */
export function phaseModelFor(text: string, opts: PhaseModelOptions): string | null {
  const phase = taskPhase(text);
  const routing = opts.phaseRoutingEnabled !== false;
  if (routing && phase !== 'write') {
    if (opts.astraAvailable && opts.astraPermitted === true) return ASTRA;
    if (opts.solAvailable ?? opts.astraAvailable) return SOL;
    if (opts.executorAvailable) return EXECUTOR;
  }
  return opts.configured;
}

function home(): string {
  return process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}

function activeProjectSlug(): string | null {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(home(), 'active-project.json'), 'utf-8'));
    return typeof raw?.slug === 'string' && raw.slug ? raw.slug : null;
  } catch { return null; }
}

interface ActiveHop {
  project: string;
  hopId: string;
  god: string;
  phase: string;
  model: string | null;
  dispatched: string | null;
  source: 'hop-override' | 'project-config' | 'effective-config';
  preset: string;
  talent: string | null;
  build: string | null;
  demigods: string[];
  skills: string[];
  mcps: string[];
  artifacts: string[];
  permissions: { tools: number; paths: number; deniedTools: number };
}

interface LastDispatched {
  project: string;
  hopId: string;
  god: string;
  model: string;
  at: string;
  status: string;
}

function readAppliedConfigModels(): Record<string, string | null> {
  try {
    const root = resolveRuntimeRoot('opencode.json');
    const cfg = JSON.parse(fs.readFileSync(path.join(root, 'opencode.json'), 'utf-8'));
    const out: Record<string, string | null> = {};
    for (const id of GOD_IDS) {
      const model = cfg?.agent?.[id]?.model;
      out[id] = typeof model === 'string' && model.includes('/') ? model : null;
    }
    return out;
  } catch { return {}; }
}

function findLastDispatched(): LastDispatched | null {
  let projects: string[] = [];
  try { projects = fs.readdirSync(PROJECTS_DIR, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); }
  catch { return null; }
  let best: LastDispatched | null = null;
  let bestMs = -1;
  for (const slug of projects) {
    const file = path.join(PROJECTS_DIR, slug, '.olympus-hop-telemetry.jsonl');
    let lines: string[] = [];
    try { lines = fs.readFileSync(file, 'utf-8').trim().split('\n').slice(-40); } catch { continue; }
    for (const line of lines) {
      try {
        const row = JSON.parse(line);
        const model = typeof row?.lane === 'string' && row.lane.includes('/') ? row.lane : null;
        if (!model) continue;
        const at = typeof row?.ts === 'string' ? row.ts : '';
        const ms = Date.parse(at);
        if (!Number.isFinite(ms) || ms < bestMs) continue;
        bestMs = ms;
        best = {
          project: slug,
          hopId: String(row?.hop ?? row?.hopId ?? ''),
          god: String(row?.god ?? ''),
          model,
          at,
          status: String(row?.status ?? ''),
        };
      } catch { /* skip malformed row */ }
    }
  }
  return best;
}

function readPermissionsSummary(): { tools: number; paths: number; deniedTools: number } {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(home(), 'permissions.json'), 'utf-8'));
    const tools = raw?.tools && typeof raw.tools === 'object' ? Object.values(raw.tools) : [];
    return {
      tools: tools.length,
      paths: Array.isArray(raw?.paths?.always) ? raw.paths.always.length : 0,
      deniedTools: tools.filter((t: any) => Array.isArray(t?.denied) && t.denied.length > 0).length,
    };
  } catch { return { tools: 0, paths: 0, deniedTools: 0 }; }
}

function findActiveHop(effective: Record<string, string | null>): ActiveHop | null {
  let projects: string[] = [];
  try { projects = fs.readdirSync(PROJECTS_DIR, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); }
  catch { return null; }
  for (const slug of projects) {
    const lane = path.join(PROJECTS_DIR, slug);
    let live = false;
    try { live = readWalkLock(lane).alive; } catch { /* no lane */ }
    if (!live) continue;
    try {
      const state = loadHopState(lane);
      const flight = state?.inFlight?.[0];
      if (!flight?.hopId) continue;
      const override = readHopOverrides(lane)[flight.hopId];
      const god = flight.god || 'apollo';
      const model = override?.lane || effective[god] || null;
      let hopDef: any = null;
      try {
        const plan = JSON.parse(fs.readFileSync(path.join(lane, 'dispatch-plan.json'), 'utf-8'));
        hopDef = (plan?.hops ?? []).find((h: any) => h?.id === flight.hopId) ?? null;
      } catch { /* plan optional */ }
      let telemetry: any = null;
      try {
        const flightStart = Date.parse(flight.startedAt);
        const rows = fs.readFileSync(path.join(lane, '.olympus-hop-telemetry.jsonl'), 'utf-8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
        telemetry = [...rows].reverse().find((r) => r?.hop === flight.hopId
          && Number.isFinite(flightStart) && Date.parse(r?.ts) >= flightStart) ?? null;
      } catch { /* telemetry optional */ }
      const abilities = telemetry?.abilities ?? {};
      const demigods = [...new Set([...(Array.isArray(hopDef?.demigods) ? hopDef.demigods : []), ...(Array.isArray(abilities?.demigods) ? abilities.demigods : [])].filter(Boolean))] as string[];
      const skills = [...new Set([...(hopDef?.skill ? [hopDef.skill] : []), ...(Array.isArray(hopDef?.skills) ? hopDef.skills : []), ...(Array.isArray(abilities?.skills) ? abilities.skills : [])].filter(Boolean))] as string[];
      const mcps = [...new Set([...(hopDef?.mcp ? [hopDef.mcp] : []), ...(Array.isArray(hopDef?.mcps) ? hopDef.mcps : []), ...(Array.isArray(abilities?.mcps) ? abilities.mcps : [])].filter(Boolean))] as string[];
      const strategy = effectiveProjectStrategy(slug);
      return {
        project: slug,
        hopId: flight.hopId,
        god,
        phase: taskPhase(flight.hopId),
        model,
        dispatched: typeof telemetry?.lane === 'string' ? telemetry.lane : null,
        source: override?.lane ? 'hop-override' : effective[god] ? 'effective-config' : 'project-config',
        preset: strategy.strategy,
        talent: skills[0] ?? null,
        build: typeof telemetry?.build === 'string' ? telemetry.build : (typeof hopDef?.build === 'string' ? hopDef.build : null),
        demigods,
        skills,
        mcps,
        artifacts: Array.isArray(hopDef?.artifacts) ? hopDef.artifacts.map(String) : [],
        permissions: readPermissionsSummary(),
      };
    } catch { continue; }
  }
  return null;
}

function windowRemaining(provider: SubscriptionLimit | undefined): { h5: number | null; monthly: number | null } {
  const windows = provider?.windows ?? [];
  const pick = (ids: string[]) => {
    const w = windows.find((x) => ids.includes(x.id) || ids.some((id) => x.label.toLowerCase().includes(id)));
    return w?.remainingPct ?? null;
  };
  return { h5: pick(['h5', 'primary', '5h', '5-hour']), monthly: pick(['monthly', 'month', 'mensal']) };
}

export async function buildModelPulse(opts: { project?: string | null; now?: number } = {}) {
  const now = opts.now ?? Date.now();
  const global = getEffectiveModels();
  const project = opts.project || activeProjectSlug();
  const projectMap = project ? projectGodMap(project) : {};
  const appliedConfig = readAppliedConfigModels();
  const configured: Record<string, string | null> = {};
  const effective: Record<string, string | null> = {};
  for (const id of GOD_IDS) {
    configured[id] = appliedConfig[id] ?? null;
    effective[id] = projectMap[id] ?? global.models[id] ?? appliedConfig[id] ?? null;
  }
  const active = findActiveHop(effective);
  const lastDispatched = findLastDispatched();

  const snapshot = await getSubscriptionSnapshot().catch(() => null);
  const chatProvider = snapshot?.providers.find((p) => p.id === 'chatgpt');
  const cfProvider = snapshot?.providers.find((p) => p.id === 'cloudflare');
  const browserUsage = readChatGptBrowserUsage();
  const browserAssess = assessChatGptBrowserUsage(browserUsage, now);
  const liveWindows = windowRemaining(chatProvider);
  const browserWindows = {
    h5: browserUsage?.h5RemainingPct ?? null,
    monthly: browserUsage?.monthlyRemainingPct ?? null,
  };
  let astraState: 'available' | 'exhausted' | 'unverified' | 'unavailable' | 'unknown' = 'unknown';
  let astraReason = 'quota evidence unavailable';
  let astraSource: 'live-api' | 'browser' | 'oauth' | 'none' = 'none';
  let astraWindows = liveWindows;
  if (chatProvider?.status === 'rate-limited' || liveWindows.h5 === 0 || liveWindows.monthly === 0) {
    astraState = 'exhausted'; astraReason = 'ChatGPT window exhausted'; astraSource = 'live-api';
  } else if (chatProvider?.status === 'live' && (liveWindows.h5 != null || liveWindows.monthly != null)) {
    astraState = 'available'; astraReason = 'live ChatGPT usage'; astraSource = 'live-api';
  } else if (browserAssess.state === 'exhausted') {
    astraState = 'exhausted'; astraReason = browserAssess.reason; astraSource = 'browser'; astraWindows = browserWindows;
  } else if (browserAssess.state === 'available') {
    astraState = 'available'; astraReason = browserAssess.reason; astraSource = 'browser'; astraWindows = browserWindows;
  } else if (chatProvider?.status === 'connected') {
    astraState = 'unverified'; astraReason = chatProvider.message || 'ChatGPT connected; live quota not exposed';
    astraSource = 'oauth'; astraWindows = { h5: null, monthly: null };
  } else if (chatProvider?.status === 'auth-expired') {
    astraState = 'unavailable'; astraReason = 'ChatGPT session expired'; astraSource = 'none';
  } else if (chatProvider?.status === 'not-connected') {
    astraState = 'unavailable'; astraReason = 'ChatGPT not connected'; astraSource = 'none';
  }

  const cfAvailable = cfProvider?.status === 'live' || cfProvider?.status === 'connected';
  const cfUsage = readCloudflareDailyUsage(now);
  const cfBudget = buildCloudflareBudget(cfUsage);
  const cfBudgetVerdict = evaluateCloudflareBudgetState(cfBudget);
  const cfBudgetOk = cfBudgetVerdict.state === 'available';
  const astraAvailable = astraState === 'available';
  const astraPermitted = hasAstraPermission(now);
  const astraPermission = astraPermissionStatus(now);
  const solAvailable = astraState === 'available';
  const paygApproved = cloudflarePaygApproved(now);
  const executorAvailable = paygApproved && cfAvailable;
  const phaseRoutingEnabled = process.env.OLYMPUS_PHASE_ROUTING !== '0';

  // Smart connection: GPT (subscription quota) for planning/review and as the
  // write fallback; Free only for eligible write work. Never invent eligibility
  // or route around consent/canary/quota — show the real blocking reason.
  const effectiveStrategy = project ? effectiveProjectStrategy(project).strategy : global.strategy;
  const routeMode = presetModeForStrategy(effectiveStrategy);
  let freeSummary: {
    active: boolean; freeMode: boolean; consentGranted: boolean; killSwitch: boolean;
    reason: string; mode: 'eco' | 'moderate' | 'burn';
    policy: { write: string; plan: string; review: string; judge: string; note: string };
    eligible: number; total: number; chosen: { model: string; provider: string } | null;
    topReason: string | null; blocked: Record<string, number>;
  };
  try {
    const state = resolveFreeRouting({
      now, phase: 'write', mode: routeMode, dataClass: 'internal',
      minimal: routeMode !== 'eco',
    });
    const policy = state.selection.policy.policy;
    const blocked: Record<string, number> = {};
    for (const reason of Object.values(state.selection.blockedReasons)) {
      blocked[reason] = (blocked[reason] ?? 0) + 1;
    }
    const chosen = state.selection.chosen;
    freeSummary = {
      active: state.status.active,
      freeMode: state.status.freeMode,
      consentGranted: state.status.consentGranted,
      killSwitch: state.status.killSwitch,
      reason: state.status.reason,
      mode: routeMode,
      policy: { write: policy.write, plan: policy.plan, review: policy.review, judge: policy.judge, note: policy.note },
      eligible: state.selection.usable.length,
      total: state.candidates.length,
      chosen: chosen ? { model: chosen.candidate.model, provider: chosen.candidate.provider } : null,
      topReason: state.selection.usable.length > 0 ? null : (Object.keys(blocked).sort((a, b) => blocked[b] - blocked[a])[0] ?? null),
      blocked,
    };
  } catch {
    freeSummary = {
      active: false, freeMode: false, consentGranted: false, killSwitch: false,
      reason: 'free-status-unavailable', mode: routeMode,
      policy: { write: 'subscription', plan: 'subscription', review: 'subscription', judge: 'subscription', note: 'Free status unavailable; subscription lanes only.' },
      eligible: 0, total: 0, chosen: null, topReason: 'free-status-unavailable', blocked: {},
    };
  }
  const freeReady = freeSummary.active && freeSummary.eligible > 0;
  const smart = {
    mode: routeMode,
    writeRule: freeSummary.policy.write,
    writeModel: freeReady && freeSummary.chosen ? freeSummary.chosen.model : SOL,
    planModel: ASTRA,
    planFallback: SOL,
    gptReady: solAvailable,
    freeReady,
    summary: freeReady
      ? `write: Free ${freeSummary.chosen?.model ?? ''} → GPT ${SOL} fallback · plan/review: GPT ${SOL} (Astra with explicit permission)`
      : `write: GPT ${SOL} · plan/review: GPT ${SOL} (Astra with explicit permission) · Free: ${freeSummary.topReason ?? freeSummary.reason}`,
  };
  const phaseBase = { astraAvailable, astraPermitted, solAvailable, executorAvailable, phaseRoutingEnabled };
  const gods = GOD_IDS.map((id) => {
    const predicted = {
      plan: phaseModelFor('plan', { ...phaseBase, configured: effective[id] }),
      review: phaseModelFor('design-review', { ...phaseBase, configured: effective[id] }),
      judge: phaseModelFor('judge', { ...phaseBase, configured: effective[id] }),
      write: phaseModelFor('write', { ...phaseBase, configured: effective[id] }),
    };
    const dispatched = active?.god === id
      ? (active.dispatched ?? null)
      : (lastDispatched?.god === id ? lastDispatched.model : null);
    return {
      id,
      configured: configured[id],
      effective: effective[id],
      activeModel: active?.god === id ? active.model : null,
      dispatched,
      source: projectMap[id] ? 'project' : global.source,
      phaseModels: predicted,
      predicted,
    };
  });

  const astraProvenance = {
    source: astraSource,
    capturedAt: astraSource === 'browser' ? browserUsage?.capturedAt ?? null : astraSource === 'live-api' ? chatProvider?.fetchedAt ?? null : null,
    browserFile: astraSource === 'browser' ? '~/.olympus/chatgpt-browser-usage.json' : null,
    browser: browserUsage
      ? { capturedAt: browserUsage.capturedAt, h5UsedPct: browserUsage.h5UsedPct, monthlyUsedPct: browserUsage.monthlyUsedPct, plan: browserUsage.plan ?? null }
      : null,
    ageMs: astraSource === 'browser' && browserUsage?.capturedAt ? Math.max(0, now - Date.parse(browserUsage.capturedAt)) : null,
    note: astraSource === 'browser'
      ? 'Official ChatGPT usage API unavailable; values come from the browser-measured anchor.'
      : astraSource === 'live-api' ? 'Official ChatGPT usage API.'
        : astraSource === 'oauth' ? 'ChatGPT OAuth connected; live quota not exposed (unverified).'
          : 'No ChatGPT quota source.',
  };

  return {
    ok: true,
    at: new Date(now).toISOString(),
    project: project || null,
    strategy: global.strategy,
    effectiveStrategy,
    phaseRoutingEnabled,
    free: freeSummary,
    smart,
    astra: {
      model: ASTRA,
      state: astraState,
      available: astraAvailable,
      permitted: astraPermitted,
      permission: astraPermission,
      reason: astraReason,
      source: astraSource,
      provenance: astraProvenance,
      windows: astraWindows,
      capturedAt: astraProvenance.capturedAt,
    },
    sol: {
      model: SOL,
      available: solAvailable,
      reason: solAvailable ? 'ChatGPT subscription quota available' : astraReason,
    },
    executor: {
      model: EXECUTOR,
      available: executorAvailable,
      paygApproved,
      reason: executorAvailable
        ? `explicit-payg-approved-cloudflare; local estimate ${cfBudget.usedNeurons ?? 0}/${cfBudget.limitNeurons} neurons today`
        : cfAvailable
          ? `${CLOUDFLARE_DISPATCH_BLOCK}; local estimate ${cfBudget.usedNeurons ?? 0}/${cfBudget.limitNeurons} neurons today`
          : (cfProvider?.message || cfBudgetVerdict.reason || 'Cloudflare Workers AI unavailable'),
      budget: {
        state: cfBudgetVerdict.state,
        reason: cfBudgetVerdict.reason,
        usedNeurons: cfBudget.usedNeurons,
        limitNeurons: cfBudget.limitNeurons,
        usableRemainingNeurons: cfBudget.usableRemainingNeurons,
        resetAt: cfBudget.resetAt,
      },
    },
    active,
    dispatched: lastDispatched,
    guards: buildGuardrailsSummary({ now, home: home() }),
    gods,
  };
}
