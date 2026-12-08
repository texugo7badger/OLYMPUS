/**
 * Olympus Overlay Plugin Hooks — v3.0 VaultBrain
 *
 * This plugin is the Olympus overlay. It sits ON TOP of ECC's plugin and
 * superpowers, registering hooks that fire AFTER theirs. It provides:
 *
 *   - permission.ask: blocks Callimachus from writing outside ~/OLYMPUS-VAULT/
 *   - shell.env: injects OLYMPUS_* env vars into bash sessions
 *   - experimental.session.compacting: preserves overlay state across compaction
 *   - tool.execute.before: tracks the active agent (for god-scoped behavior)
 *   - tool.execute.after: CAPTURES every god → ECC dispatch in real time,
 *     attributes subsequent tool calls to the open dispatch, finalizes the
 *     dispatch with outcome + duration + tokens when the agent changes,
 *     and applies the immediate failure penalty to short-circuited instincts.
 *   - session.idle: fires Callimachus heartbeat (with lockfile) AND
 *     finalizes any lingering open dispatches.
 *
 * Custom tools registered:
 *   - olympus-instinct-query: god queries its instincts (+ patterns in v3.0)
 *   - olympus-shortcircuit: god reports a short-circuit hit
 *   - olympus-dispatch: god dispatches to a demigod with skill + MCP (Symphony-native)
 *
 *   - tool.execute.after captures RICH dispatch events with outcome,
 *     duration_ms, tokens_used, task_signature, instinct_id, etc.
 *   - The hook applies the failure penalty (confidence -= 0.3) in real time
 *     when a short-circuited dispatch produces an error.
 *   - The hook applies the success reward (successes++, samples++) in real
 *     time when a short-circuited dispatch succeeds.
 *   - Open dispatches are tracked in memory + persisted to
 *     ~/.olympus/dispatch-state.json for crash recovery.
 *
 * Design notes:
 *   - This plugin mirrors ECC's contract: async function returning a hook map.
 *   - It's registered as the THIRD plugin in opencode.json's plugin array
 *     (after ./plugins and superpowers), so its hooks run last.
 *   - For permission.ask: returns {approved: undefined} to defer to ECC + user
 *     EXCEPT when Callimachus tries to write outside the vault → {approved: false}.
 *   - For tool.execute.before: returns nothing (observational only — we cannot
 *     block here per the OpenCode plugin contract; use permission.ask for blocking).
 *   - The capture path is <2ms per call: one fs.appendFileSync of a single
 *     JSON line. All heavy processing happens in Callimachus's async heartbeat.
 * License: AGPL-3.0-or-later (original OLYMPUS code).
  *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
*/

import type { PluginInput } from "@opencode-ai/plugin";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { execFileSync } from "node:child_process";
// #181: the shared pricing module — live catalog first, the pinned 2026-09-28
// snapshot as FALLBACK only. estimateSpendUsd() below delegates here; the
// old in-file MODEL_PRICING_USD_PER_1M table moved into this module verbatim.
import { priceTokens } from "../../src/lib/model-pricing.js";
import {
  initTracker,
  updateActiveAgent,
  getActiveAgent,
  clearActiveAgent,
  isInsideVault,
  type ActiveAgentState,
} from "./lib/active-agent-tracker.js";
import {
  initDispatchTracker,
  registerOpenDispatch,
  recordDispatchFinding,
  attributeToolCall,
  finalizeDispatchesForGod,
  hasLocalDispatchRegistrations,
  clearAllDispatches,
  getOpenDispatches,
} from "./lib/dispatch-tracker.js";
// ATLAS (MADRUGA-3 p2): the sync-map funnel — every prompt lands in the
// map via Atlas before anything else happens for it.
import {
  atlasIngestProjectPrompt,
  atlasMarkProjectTurnsDone,
  atlasMarkDispatchesFinalized,
  finalizeAtlasOnProcessExit,
  isOlympusAppSession,
  recordOperatorSession,
} from "./lib/atlas-sync.js";
import { isAppPromptMarker, isHopPrompt, isInternalAppPrompt } from "../../src/lib/sync-map-scope.js";
// SYMPHONY BUS (MADRUGA-3 p3): the cable — heartbeats ride it; Atlas records.
import { busPublish } from "./lib/symphony-bus.js";
import { atlasRecordHeartbeat } from "./lib/atlas-sync.js";
import {
  penalizeInstinct,
  rewardInstinct,
} from "./lib/instinct-mutations.js";
// MCP API key gate.
import { isMcpApiKeyConfigured, mcpGateErrorMessage } from "./lib/mcp-gate.js";
// #198 — OriginKit free-tier budget (10 fetches/day, honest refusal at 0).
import { consumeOriginkitFetch, isOriginkitFetchTool } from "./lib/originkit-budget.js";
import { rememberClassificationId, getClassificationId } from "./lib/classification-context.js";
import instinctQueryTool from "./tools/instinct-query.js";
import subAgentInstinctQueryTool from "./tools/sub-agent-instinct-query.js";
import shortcircuitTool from "./tools/shortcircuit.js";
import dispatchTool from "./tools/dispatch.js";
import patternsTool from "./tools/patterns.js";
import skillSearchTool from "./tools/skill-search.js";
import retrievalSearchTool from "./tools/retrieval-search.js";
import resonanceTool from "./tools/resonance-search.js";
// human-in-the-loop review tools.
// Imported and registered here — design-review (Athena), deploy-review
// (Prometheus), integration-review (Hermes). The interactive-terminal.tsx +
// /api/olympus/design-review route render the DesignReviewCard from the
// `design-review-requested` event these tools write to live.jsonl.
import designReviewTool from "./tools/design-review.js";
import deployReviewTool from "./tools/deploy-review.js";
import integrationReviewTool from "./tools/integration-review.js";
// v0.0.32 — the background image lane (the Atelier API as a tool).
import imageGenerateTool from "./tools/image-generate.js";
// Import the Symphony overlay tools so they are registered with OpenCode.
// SYMPHONY_TOOLS is exported from symphony-hooks.ts and imported here, so the
// three Symphony tools (symphony-resonate, symphony-harmonize, symphony-decode)
// are available to the gods. The opencode.json permissions for these tools
// resolve to the canonical tool names (the SYMPHONY_TOOLS array is ordered
// [resonate, harmonize, decode] — see symphony-hooks.ts:46-50 — and mapped by
// index in the registry block below). This wiring makes the Symphony's
// Composer/Orchestra/Choir endpoints reachable by the gods.
import { SYMPHONY_TOOLS } from "./symphony/symphony-hooks.js";
import { getVaultRoot } from "../../src/lib/vault-root.js";
import { recordContext7Result } from "../../src/lib/retrieval/context7-cache.js";

// ─── Paths ────────────────────────────────────────────────────────────────
const VAULT_ROOT = getVaultRoot(); // D21: the single canonical resolver
const ACTIVITY_FEED = path.join(VAULT_ROOT, "06_Activity_Feed", "live.jsonl");
const CALLIMACHUS_LOCK = path.join(os.homedir(), ".olympus", "callimachus.lock");
// Per-god cost telemetry. Read by the cost dashboard
// (src/lib/olympus.ts readRealCosts) to render live spend per god.
// Without this feed, the dashboard shows $0.00 because no code path writes
// cost events. We approximate token counts from tool I/O (OpenCode's plugin
// contract doesn't expose per-call usage) and compute spend_usd from the
// active god's model pricing.
const METRICS_DIR = path.join(os.homedir(), ".olympus", "metrics");
const COST_FEED = path.join(METRICS_DIR, "cost.jsonl");

// Canonical 10-god set (Symphony-native: gods are identified by NAME, not
// by prefix). Used for cost attribution — a step-finish produced by a god
// message carries the god's name in the message agent field.
const GOD_NAMES = new Set([
  "apollo", "atlas", "artemis", "athena", "dionysus", "hephaestus",
  "hermes", "persephone", "prometheus", "callimachus",
]);

/**
 * Build a static demigod → parent-god map. Step-finish events carry the
 * demigod's hyphenated agent id (e.g. "build-resolver"); the dashboard
 * aggregates by god, so a demigod turn must roll up to its parent god.
 *
 * Authoritative source: opencode.demigods.json (hyphenated ids → parent_god).
 * Fallback: scan the prompt tree (underscore file names, normalized).
 */
function buildDemigodGodMap(worktree: string): Map<string, string> {
  const map = new Map<string, string>();
  try {
    const regFile = path.join(worktree, "opencode.demigods.json");
    if (fs.existsSync(regFile)) {
      const reg = JSON.parse(fs.readFileSync(regFile, "utf-8"));
      const demigods = reg?.demigods;
      if (demigods && typeof demigods === "object") {
        for (const [id, entry] of Object.entries(demigods) as [string, any][]) {
          if (typeof entry?.parent_god === "string") map.set(id, entry.parent_god);
        }
        if (map.size > 0) return map;
      }
    }
  } catch {
    // Non-fatal — falls back to the prompt-tree scan
  }
  try {
    const base = path.join(worktree, ".opencode", "prompts", "agents", "demigods");
    if (!fs.existsSync(base)) return map;
    for (const godDir of fs.readdirSync(base, { withFileTypes: true })) {
      if (!godDir.isDirectory()) continue;
      const godDirPath = path.join(base, godDir.name);
      for (const f of fs.readdirSync(godDirPath)) {
        if (f.endsWith(".txt")) map.set(f.slice(0, -4).replace(/_/g, "-"), godDir.name);
      }
    }
  } catch {
    // Non-fatal — falls back to dispatch lookup / tracker state
  }
  return map;
}

/**
 * Resolve the god that produced a step-finish event.
 *
 * Priority:
 *   1. The message's own agent field — authoritative (a god's chat response
 *      with no tool calls never reaches tool.execute.before, so the tracker
 *      alone would misattribute it to "system").
 *   2. For demigod agents, the static demigod → parent-god map.
 *   3. The tracker's last-known god (e.g. the god that dispatched).
 *   4. "system" — truly system-level work (title generation, compaction).
 */
function resolveGodForStepFinish(
  msgAgent: string | undefined,
  state: ActiveAgentState,
  demigodMap: Map<string, string>,
): string {
  if (typeof msgAgent === "string" && msgAgent.trim()) {
    if (GOD_NAMES.has(msgAgent)) return msgAgent;
    const parent = demigodMap.get(msgAgent);
    if (parent) return parent;
    const dispatchGod = getOpenDispatches().find(d => d.demigod === msgAgent)?.god;
    if (dispatchGod) return dispatchGod;
  }
  return state.godId || "system";
}

/**
 * Issue #25: pick the agent a cost line belongs to, from the event itself.
 * Ladder: this event's agent → tracker's last-seen god → the OLYMPUS_LANE_GOD
 * spawn stamp (#81) → "global" (no model, so no priced spend). Never "ecc":
 * that phantom god resolved a model, so unattributed spend was costed as
 * though a real god had made it.
 */
type CostAttribution = { god: string; subagent: string | null; priced: boolean };

function resolveCostGod(
  eventAgent: string | undefined,
  state: ActiveAgentState,
  demigodMap: Map<string, string>,
): CostAttribution {
  if (typeof eventAgent === "string" && eventAgent.trim()) {
    const agent = eventAgent.trim();
    if (GOD_NAMES.has(agent)) return { god: agent, subagent: null, priced: true };
    const parent = demigodMap.get(agent);
    if (parent) return { god: parent, subagent: agent, priced: true };
    const dispatchGod = getOpenDispatches().find(d => d.demigod === agent)?.god;
    if (dispatchGod) return { god: dispatchGod, subagent: agent, priced: true };
  }
  if (state.godId) {
    const demigod = state.agentId && state.agentId !== state.godId ? state.agentId : null;
    return { god: state.godId, subagent: demigod, priced: true };
  }
  // #81 (D17/D20): the DETERMINISTIC-SPAWN STAMP — the hop runtime stamps the
  // spawning god onto the child's environment (OLYMPUS_LANE_GOD, set by the
  // walker at spawn). The agent-less one-shot sessions resolve their god from
  // the stamp — no in-band agent, no event-ordering dependency, never the
  // catch-all 'global' for a session that resolved a real god's model.
  const laneGod = process.env.OLYMPUS_LANE_GOD;
  if (typeof laneGod === "string" && laneGod.trim() && GOD_NAMES.has(laneGod.trim())) {
    return { god: laneGod.trim(), subagent: null, priced: true };
  }
  return { god: "global", subagent: null, priced: false };
}

// p3: a monotonic session epoch for idle dedup keys.
let idleEpoch = 0;
function input_sessionEpoch(): number { return ++idleEpoch; }

// ─── Types ────────────────────────────────────────────────────────────────
interface ToolArgs {
  filePath?: string;
  file_path?: string;
  path?: string;
  command?: string;
  content?: string;
  [key: string]: unknown;
}

interface ToolInput {
  tool: string;
  callID?: string;
  args?: ToolArgs;
  agent?: string;
  /** Issue #25: the SDK types sessionID as required on both tool.execute
   *  hooks (verified in the shipped binary). `agent` is NOT on that payload. */
  sessionID?: string;
}

interface ToolOutput {
  ok?: boolean;
  error?: string | { message?: string };
  stdout?: string;
  stderr?: string;
  exitCode?: number;
  [key: string]: unknown;
}

interface PermissionEvent {
  tool: string;
  args: unknown;
}

// v0.1.39 — one heavy test lane at a time. Two Playwright runs + their
// `next dev` webServers started concurrently and exhausted swap (the
// 2026-12-08 host OOM). The lock is cross-process (scripts/lane-lock.mjs), so
// it also stops a run started from a second terminal. The current session is
// the holder; tool.execute.after releases it.
const TEST_LANE_RE = /\b(?:playwright\s+(?:test|run|install|codegen)|npx\s+playwright|npm\s+(?:run\s+)?(?:test|e2e)|pnpm\s+(?:run\s+)?(?:test|e2e)|yarn\s+(?:run\s+)?(?:test|e2e)|vitest|jest|next\s+dev|battery|soak)\b/i;
function bashCommand(args: unknown): string {
  if (!args || typeof args !== "object") return "";
  const command = (args as ToolArgs).command;
  return typeof command === "string" ? command : "";
}
function laneLockScript(): string | null {
  const starts = [process.env.OLYMPUS_ROOT, process.cwd()].filter(Boolean) as string[];
  for (const start of starts) {
    let dir = start;
    for (let i = 0; i < 4; i++) {
      const candidate = path.join(dir, "scripts", "lane-lock.mjs");
      if (fs.existsSync(candidate)) return candidate;
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  return null;
}
function acquireTestLane(command: string): { ok: boolean; reason?: string } {
  if (!TEST_LANE_RE.test(command)) return { ok: true };
  const script = laneLockScript();
  if (!script) return { ok: true };
  try {
    const raw = execFileSync(process.execPath, [
      script, "acquire", "--lane", "test", "--ttl", "7200",
      "--pid", String(process.pid), "--cmd", command.slice(0, 240), "--json",
    ], { encoding: "utf-8", timeout: 4_000 });
    const parsed = JSON.parse(raw) as { ok?: boolean; reason?: string };
    return parsed.ok ? { ok: true } : { ok: false, reason: parsed.reason };
  } catch (err: any) {
    // Exit 3 is the busy lane; anything else is lock infrastructure, which
    // must never block legitimate work.
    if (err?.status === 3) {
      try {
        const parsed = JSON.parse(String(err.stdout || "{}"));
        return { ok: false, reason: parsed.reason || "test lane busy" };
      } catch { return { ok: false, reason: "test lane busy" }; }
    }
    return { ok: true };
  }
}
function releaseTestLane(command: string): void {
  if (!TEST_LANE_RE.test(command)) return;
  const script = laneLockScript();
  if (!script) return;
  try {
    execFileSync(process.execPath, [
      script, "release", "--lane", "test", "--pid", String(process.pid), "--cmd", command.slice(0, 240), "--json",
    ], { encoding: "utf-8", timeout: 3_000 });
  } catch { /* not the holder / infrastructure */ }
}

// ─── Helpers ──────────────────────────────────────────────────────────────

function getFilePath(args: ToolArgs | undefined): string | null {
  if (!args) return null;
  const p = (args.filePath ?? args.file_path ?? args.path) as string | undefined;
  return typeof p === "string" && p.trim() ? p : null;
}

/**
 * Append a single JSON line to live.jsonl. <2ms per call.
 * Best-effort: never throws (the hook must not break the tool call it is observing).
 */
function appendActivityFeed(event: Record<string, unknown>): void {
  try {
    const dir = path.dirname(ACTIVITY_FEED);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const line = JSON.stringify(event) + "\n";
    fs.appendFileSync(ACTIVITY_FEED, line, "utf-8");
  } catch {
    // Non-fatal — the activity feed is best-effort
  }
}

/**
 * Per-god cost feed writer.
 *
 * Appends a single line of {ts, god, model, input_tokens, output_tokens,
 * cached_tokens, spend_usd, latency_ms, success, tool} to
 * ~/.olympus/metrics/cost.jsonl. Read by:
 *   - src/lib/olympus.ts readRealCosts()  → cost dashboard rows
 *   - src/app/api/olympus/god/dispatch-graph/route.ts getLiveGodCost()
 *     → live "Sub-agent routes" column in the cost dashboard
 *
 * Pricing: the per-tool rows written here are ESTIMATES — estimateSpendUsd()
 * delegates to src/lib/model-pricing.ts (#181), which reads the live model
 * catalog (~/.cache/opencode/models.json) with the pinned 2026-09-28 table
 * as FALLBACK. The rows land with source: 'estimate' so readRealCosts()
 * (src/lib/olympus.ts, #179) never mixes them with the authoritative
 * step-finish spend (source: 'sdk-event').
 */

/**
 * Read the active LLM strategy id from ~/.olympus/llm-providers.json
 * (the file apply-strategy.js writes). Falls back to go-balanced.
 */
function readActiveStrategy(): string {
  try {
    const providersFile = path.join(os.homedir(), ".olympus", "llm-providers.json");
    if (fs.existsSync(providersFile)) {
      const cfg = JSON.parse(fs.readFileSync(providersFile, "utf-8"));
      return typeof cfg.strategy === "string" ? cfg.strategy : "go-balanced";
    }
  } catch {
    // Non-fatal — fall through to the default.
  }
  return "go-balanced";
}

/**
 * Resolve the model for a given god from the active LLM strategy.
 * Reads ~/.olympus/llm-providers.json (same file the apply-strategy.js
 * script uses). Falls back to go-balanced defaults.
 */
function getGodModel(godId: string): string {
  try {
    const providersFile = path.join(os.homedir(), ".olympus", "llm-providers.json");
    if (fs.existsSync(providersFile)) {
      const cfg = JSON.parse(fs.readFileSync(providersFile, "utf-8"));
      const strategy: string = cfg.strategy || "go-balanced";
      // MIRROR of src/lib/model-strategies.ts.
      // Do NOT edit by hand — update the canonical file and run `npm run check-strategy-sync`.
      // Enforced by scripts/check-strategy-sync.js in CI.
      // Inline the strategy map (mirror of scripts/apply-strategy.js
      // BUILTIN_STRATEGIES — kept short to avoid bloating the plugin).
      const STRATEGY_GODS: Record<string, Record<string, string>> = {
                "go-ultra": {
          apollo:      "opencode-go/deepseek-v4.1-flash",
          atlas:       "opencode-go/hy3",
          artemis:     "opencode-go/kimi-k3.1-pro",
          athena:      "opencode-go/kimi-k3.1-pro",
          dionysus:    "opencode-go/hy4-preview",
          hephaestus:  "opencode-go/kimi-k3.1-pro",
          hermes:      "opencode-go/mimo-v2.6-pro",
          persephone:  "opencode-go/gpt-5.6-luna",
          prometheus:  "opencode-go/gpt-5.6-luna",
          callimachus: "opencode-go/deepseek-v4.1-flash",
        },
        "go-quality": {
          apollo:       "opencode-go/deepseek-v4.1-flash",
          atlas:        "opencode-go/hy4",
          artemis:      "opencode-go/deepseek-v4.1-flash",
          athena:       "opencode-go/glm-5.3-flash",
          dionysus:     "opencode-go/hy4-preview",
          hephaestus:   "opencode-go/deepseek-v4.1-flash",
          hermes:       "opencode-go/mimo-v2.6-pro",
          persephone:   "opencode-go/gpt-6-luna",
          prometheus:   "opencode-go/gpt-6-luna",
          callimachus:  "opencode-go/glm-5.3-flash",
        },
        "go-max-quality": {
          apollo:      "opencode-go/deepseek-v4.1-flash",
          atlas:       "opencode-go/hy3",
          artemis:     "opencode-go/kimi-k3.1-pro",
          athena:      "opencode-go/deepseek-v4.1-flash",
          dionysus:    "opencode-go/deepseek-v4.1-flash",
          hephaestus:  "opencode-go/kimi-k3.1-pro",
          hermes:      "opencode-go/mimo-v2.6-flash",
          persephone:  "opencode-go/deepseek-v4.1-flash",
          prometheus:  "opencode-go/mimo-v2.6-flash",
          callimachus: "opencode-go/deepseek-v4.1-flash",
        },
        "go-balanced": {
          apollo:       "opencode-go/deepseek-v4.1-flash",
          atlas:        "opencode-go/hy4-flash",
          artemis:      "opencode-go/deepseek-v4.1-flash",
          athena:       "opencode-go/glm-5.3-flash",
          dionysus:     "opencode-go/hy4-flash",
          hephaestus:   "opencode-go/deepseek-v4.1-flash",
          hermes:       "opencode-go/mimo-v2.6-flash",
          persephone:   "opencode-go/deepseek-v4.1-flash",
          prometheus:   "opencode-go/mimo-v2.6-flash",
          callimachus:  "opencode-go/glm-5.3-flash",
        },
        "go-budget": {
          apollo:       "opencode-go/deepseek-v4.1-flash",
          atlas:        "opencode-go/hy4-flash",
          artemis:      "opencode-go/deepseek-v4.1-flash",
          athena:       "opencode-go/glm-5.3-flash",
          dionysus:     "opencode-go/mimo-v2.6-flash",
          hephaestus:   "opencode-go/deepseek-v4.1-flash",
          hermes:       "opencode-go/mimo-v2.6-flash",
          persephone:   "opencode-go/deepseek-v4.1-flash",
          prometheus:   "opencode-go/mimo-v2.6-flash",
          callimachus:  "opencode-go/glm-5.3-flash",
        },
        "go-eco": {
          apollo:       "opencode-go/deepseek-v4.1-flash",
          atlas:        "opencode-go/hy4-flash",
          artemis:      "opencode-go/deepseek-v4.1-flash",
          athena:       "opencode-go/glm-5.3-flash",
          dionysus:     "opencode-go/mimo-v2.6-flash",
          hephaestus:   "opencode-go/deepseek-v4.1-flash",
          hermes:       "opencode-go/mimo-v2.6-flash",
          persephone:   "opencode-go/deepseek-v4.1-flash",
          prometheus:   "opencode-go/mimo-v2.6-flash",
          callimachus:  "opencode-go/hy4-flash",
        },
        "zen-max-quality": {
          apollo:      "opencode/gpt-6.1-sol",
          atlas:       "opencode/gpt-6.1-sol",
          artemis:     "opencode/claude-opus-5-5",
          athena:      "opencode/gpt-6-sol",
          dionysus:    "opencode/gpt-6.1-sol",
          hephaestus:  "opencode/claude-sonnet-5-5",
          hermes:      "opencode/claude-sonnet-5-5",
          persephone:  "opencode/gemini-3.1-pro",
          prometheus:  "opencode/grok-4.7",
          callimachus: "opencode/claude-haiku-5-5",
        },
        "zen-balanced": {
          apollo:      "opencode/gpt-6.1-sol",
          atlas:       "opencode/gpt-6-luna",
          artemis:     "opencode/claude-sonnet-5-5",
          athena:      "opencode/gpt-6-luna",
          dionysus:    "opencode/claude-haiku-5-5",
          hephaestus:  "opencode/claude-sonnet-5-5",
          hermes:      "opencode/gpt-6-luna",
          persephone:  "opencode/deepseek-v4.1-flash",
          prometheus:  "opencode/grok-build-0.1",
          callimachus: "opencode/claude-haiku-5-5",
        },
        "zen-budget": {
          apollo:      "opencode/gpt-6-luna",
          atlas:       "opencode/gpt-6-luna",
          artemis:     "opencode/deepseek-v4.1-flash",
          athena:      "opencode/glm-5.3-flash",
          dionysus:    "opencode/deepseek-v4.1-flash",
          hephaestus:  "opencode/deepseek-v4.1-flash",
          hermes:      "opencode/deepseek-v4.1-flash",
          persephone:  "opencode/deepseek-v4.1-flash",
          prometheus:  "opencode/glm-5.3-flash",
          callimachus: "opencode/claude-haiku-5-5",
        },
        "local": {
          apollo:      "opencode-go/glm-5.3-flash",
          atlas:       "opencode-go/hy3",
          artemis:     "opencode-go/glm-5.3-flash",
          athena:      "opencode-go/deepseek-v4.1-flash",
          dionysus:    "opencode-go/deepseek-v4.1-flash",
          hephaestus:  "opencode-go/deepseek-v4.1-flash",
          hermes:      "opencode-go/mimo-v2.6-flash",
          persephone:  "opencode-go/deepseek-v4.1-flash",
          prometheus:  "opencode-go/mimo-v2.6-flash",
          callimachus: "opencode-go/glm-5.3-flash",
        },
      };
      const models = STRATEGY_GODS[strategy] || STRATEGY_GODS["go-balanced"];
      // Per-god overrides (from the Settings dialog) take precedence.
      const override = cfg.per_god_overrides?.[godId]?.class;
      return override || models[godId] || "opencode-go/deepseek-v4-flash";
    }
  } catch {
    // fall through
  }
  return "opencode-go/deepseek-v4-flash";
}

/**
 * Estimate spend_usd for a single tool call given the god's model and
 * the input/output token estimate. Used by the cost.jsonl writer below.
 *
 * #181: delegates to src/lib/model-pricing.ts — the LIVE model catalog
 * (~/.cache/opencode/models.json) is the source of truth; the pinned
 * 2026-09-28 table lives there as FALLBACK only. New lanes
 * (deepseek-v4.1-flash, beam-free, kimi-k3...) price correctly without an
 * overlay edit; unknown models are $0 honestly.
 */
function estimateSpendUsd(model: string, inputTokens: number, outputTokens: number): number {
  return priceTokens(model, { input: inputTokens, output: outputTokens }).spendUsd;
}

/**
 * Append a cost event to ~/.olympus/metrics/cost.jsonl. Called from
 * tool.execute.after for every tool call. Best-effort — never throws.
 *
 * Schema (matches what src/lib/olympus.ts readRealCosts reads):
 *   {
 *     "ts": ISO timestamp,
 *     "god": godId,
 *     "model": "opencode-go/<model-id>",
 *     "tool": "write" | "edit" | "bash" | "read" | ...,
 *     "input_tokens": int,
 *     "output_tokens": int,
 *     "cached_tokens": 0,  // we can't detect cache hits from the plugin layer
 *     "spend_usd": float,
 *     "latency_ms": null,  // not measured at this layer; tool.execute.after
 *                          // fires after completion, so we don't have a start ts
 *     "success": true | false,
 *     "subagent": string | null  // the active sub-agent (if any)
 *   }
 *
 * The `subagent` field carries the active demigod ID so the cost-dashboard's
 * per-demigod cost breakdown can attribute spend to specific demigods. The
 * schema also logs `god` for the god-level breakdown; `subagent` is null for
 * god-level calls and set for demigod calls.
 */
function appendCostFeed(input: {
  god: string;
  model: string;
  tool: string;
  tokens: { input: number; output: number };
  success: boolean;
  subagent?: string | null;
  sessionId?: string | null;
}): void {
  try {
    if (!fs.existsSync(METRICS_DIR)) {
      fs.mkdirSync(METRICS_DIR, { recursive: true });
    }
    const spend = estimateSpendUsd(input.model, input.tokens.input, input.tokens.output);
    const event = {
      ts: new Date().toISOString(),
      god: input.god,
      model: input.model,
      tool: input.tool,
      input_tokens: input.tokens.input,
      output_tokens: input.tokens.output,
      cached_tokens: 0, // plugin layer can't detect cache hits
      spend_usd: spend,
      latency_ms: null, // not measured here; tool.execute.after is post-completion
      success: input.success,
      // Demigod attribution. Null when the tool was called directly by the
      // god (not via a dispatch). When non-null, this is the demigod that
      // was active when the tool fired.
      subagent: input.subagent ?? null,
      // Issue #25: makes a cost line sliceable to its run. Appended LAST so
      // pre-existing lines keep their shape; old lines have no such field.
      session_id: input.sessionId ?? null,
      // #179: the honesty label — this row is a heuristic ESTIMATE, never
      // provider-reported spend. readRealCosts() splits on this: real rows
      // carry source 'sdk-event' (the step-finish writer below).
      source: "estimate",
      // v0.1.27 — a hop lane knows its project (warm-server injects both
      // vars). The chat warm server leaves it null; the app joins the row to
      // the persisted conversation map instead of guessing.
      project: process.env.OLYMPUS_HOP_LANE === "1" ? (process.env.OLYMPUS_ACTIVE_PROJECT || null) : null,
    };
    fs.appendFileSync(COST_FEED, JSON.stringify(event) + "\n", "utf-8");
  } catch {
    // Non-fatal — cost feed is best-effort
  }
}

/**
 * Detect whether a tool output represents an error. Heuristics:
 *   - { ok: false, error: ... }
 *   - bash: exitCode != 0
 *   - write/edit: error field present
 *   - String output containing "Error:" or "error:" at the start
 */
function isToolOutputError(tool: string, output: unknown): boolean {
  if (!output) return false;
  if (typeof output === "string") {
    return /^\s*(Error|error|ERROR):/.test(output) || /command not found/.test(output);
  }
  const o = output as ToolOutput;
  if (o.ok === false) return true;
  if (o.error) return true;
  if (tool === "bash") {
    if (typeof o.exitCode === "number" && o.exitCode !== 0) return true;
    if (typeof o.stderr === "string" && /error|failed|not found/i.test(o.stderr)) return true;
  }
  return false;
}

/**
 * Estimate tokens used by a tool call. This is a rough heuristic since
 * OpenCode does not expose per-call token usage in the hook context.
 * Returns {input, output} estimates.
 *
 * Heuristics:
 *   - write/edit: input = content length / 4, output = 0
 *   - bash: input = command length / 4, output = stdout length / 4
 *   - read: input = 0, output = file size / 4 (capped at 32K)
 *   - default: { input: 0, output = 0 } — #179: the old flat 100/100
 *     placeholder invented tokens (and therefore spend, once #181 priced
 *     estimates against the live catalog) for every unclassifiable tool;
 *     an honest estimate row carries NO guessed tokens.
 *
 * The 4-chars-per-token ratio is the standard approximation for English text.
 */
function estimateTokens(tool: string, input: ToolInput, output: unknown): { input: number; output: number } {
  try {
    if (tool === "write" || tool === "edit") {
      const content = String(input.args?.content ?? "");
      return { input: Math.ceil(content.length / 4), output: 0 };
    }
    if (tool === "bash") {
      const cmd = String(input.args?.command ?? "");
      const stdout = typeof output === "object" && output !== null
        ? String((output as ToolOutput).stdout ?? "")
        : String(output ?? "");
      return {
        input: Math.ceil(cmd.length / 4),
        output: Math.ceil(Math.min(stdout.length, 32000) / 4),
      };
    }
    if (tool === "read") {
      const fp = getFilePath(input.args);
      if (fp && fs.existsSync(fp)) {
        const size = fs.statSync(fp).size;
        return { input: 0, output: Math.ceil(Math.min(size, 32000) / 4) };
      }
      return { input: 0, output: 0 };
    }
  } catch {
    // fall through to default
  }
  return { input: 0, output: 0 }; // #179: honest zero — never a 100/100 guess
}

/**
 * Try to acquire Callimachus lock. Returns true if acquired, false if already held.
 */
function acquireCallimachusLock(): boolean {
  try {
    if (!fs.existsSync(path.dirname(CALLIMACHUS_LOCK))) {
      fs.mkdirSync(path.dirname(CALLIMACHUS_LOCK), { recursive: true });
    }
    // Check if lock exists and is stale (> 10 minutes old)
    if (fs.existsSync(CALLIMACHUS_LOCK)) {
      const stat = fs.statSync(CALLIMACHUS_LOCK);
      const ageMs = Date.now() - stat.mtimeMs;
      if (ageMs < 10 * 60 * 1000) {
        return false; // Lock held by another process
      }
      // Stale lock — remove it
      fs.unlinkSync(CALLIMACHUS_LOCK);
    }
    // Create the lock
    fs.writeFileSync(CALLIMACHUS_LOCK, JSON.stringify({
      pid: process.pid,
      ts: new Date().toISOString(),
    }), "utf-8");
    return true;
  } catch {
    return false;
  }
}

/**
 * Release Callimachus lock.
 */
function releaseCallimachusLock(): void {
  try {
    if (fs.existsSync(CALLIMACHUS_LOCK)) {
      fs.unlinkSync(CALLIMACHUS_LOCK);
    }
  } catch {
    // Non-fatal
  }
}

// ─── Plugin ───────────────────────────────────────────────────────────────

type OlympusHooksPluginFn = (input: PluginInput) => Promise<Record<string, unknown>>;

/**
 * Custom tools registered by the Olympus overlay.
 *
 * Hoisted to module scope (session 3g) so the managed-process gate below can
 * hand out the tools without re-declaring them — one source of truth, no
 * duplicated tool map.
 *
 * Adds olympus-patterns for cross-god dispatch chain queries.
 *
 * Register the Symphony overlay tools (symphony-resonate,
 * symphony-harmonize, symphony-decode) so they are available to the gods.
 * SYMPHONY_TOOLS is exported from symphony-hooks.ts and imported here; the
 * array is ordered [resonate, harmonize, decode] (see
 * symphony-hooks.ts:46-50) and we map by index to the canonical tool names.
 * The opencode.json permissions for these tools resolve to the canonical
 * names.
 */
const OLYMPUS_TOOLS = {
  "olympus-instinct-query": instinctQueryTool,
  "olympus-shortcircuit": shortcircuitTool,
  "olympus-dispatch": dispatchTool,
  "olympus-patterns": patternsTool,
  "olympus-skill-search": skillSearchTool,
  "olympus-retrieval-search": retrievalSearchTool,
  "olympus-resonance": resonanceTool,
  "sub-agent-instinct-query": subAgentInstinctQueryTool,
  // human-in-the-loop review tools.
  // olympus-design-review (Athena), olympus-deploy-review (Prometheus),
  // olympus-integration-review (Hermes). The interactive-terminal.tsx +
  // /api/olympus/design-review route render the DesignReviewCard from the
  // `design-review-requested` event these tools write to live.jsonl.
  "olympus-design-review": designReviewTool,
  "olympus-deploy-review": deployReviewTool,
  "olympus-integration-review": integrationReviewTool,
  // The Atelier left the menu; it is an API the gods can call when the
  // design calls for a generated image.
  "olympus-image": imageGenerateTool,
  // Symphony overlay tools.
  "symphony-resonate": SYMPHONY_TOOLS[0],
  "symphony-harmonize": SYMPHONY_TOOLS[1],
  "symphony-decode": SYMPHONY_TOOLS[2],
};

// ─── Issue #77 (GAP-1-S2R): the root-session heartbeat lane ────────────────
// The #25 managed-process gate returns tools-only for EVERY unmanaged
// process — correctly silencing foreign runs (Zed's ACP agent, bare CLI
// runs), but also the user's interactive ROOT session, whose Part-3
// heartbeat wiring therefore never fired: a session with heavy tool
// activity and ZERO heartbeats on the bus (the #77 live evidence).
//
// Why OPT-IN: extending the managed gate to every unmanaged process would
// re-open the foreign-run misattribution #25 cured — without an explicit
// marker, the root session is mechanically indistinguishable from a
// foreign process. The root session therefore DECLARES itself with
// OLYMPUS_ROOT_SESSION=1 (the launching shell — `export
// OLYMPUS_ROOT_SESSION=1` or `OLYMPUS_ROOT_SESSION=1 opencode` — or the
// app terminal's spawn env; the app-terminal injection point is the
// ROOT-LANE-ADOPT filing candidate).
//
// The lane registers EXACTLY the Part-3 wiring — acting heartbeats at
// tool.execute.before, idle at session.idle, on the bus + Atlas — driven
// by an IN-MEMORY session-local tracker fed by the #25-verified identity
// sources (message.part.updated info.agent; `agent` on the tool payload
// for future opencode versions). Heartbeats are per-GOD events: a
// recorded agent that is not a canonical god name publishes nothing (the
// root lane never invents gods). The #25 contract is preserved VERBATIM:
// no cost.jsonl writes, no active-agent.json reads or writes, no
// VaultBrain/Callimachus/dispatch registration; foreign processes (the
// flag unset) keep the bare tools-only return.
function buildRootSessionHooks(): Record<string, unknown> {
  // In-memory and session-local: nothing persisted, nothing read from disk.
  // #142 (v0.0.4 W2-B): rootAgent used to start NULL and only resolved from
  // wire-agent fields that opencode 1.18 often omits (the one-shot class) —
  // the heartbeat lane then died in silence (the specimen: ZERO heartbeats
  // in the bus despite ROOT_SESSION=1, Callimachus "dead"). The ROOT
  // session IS the user's interactive chat — APOLLO's by doctrine ("speak
  // directly to Apollo"); default to him, honor the wire when it speaks,
  // OLYMPUS_ROOT_AGENT overrides for exotic setups.
  const ROOT_AGENT_DEFAULT = (() => {
    const env = (process.env.OLYMPUS_ROOT_AGENT || "").trim();
    return env && GOD_NAMES.has(env) ? env : "apollo";
  })();
  let rootAgent: string | null = ROOT_AGENT_DEFAULT;
  return {
    "event": async (input: { event: any }) => {
      try {
        const evt = input?.event;
        if (!evt || typeof evt !== "object") return;
        const evtType = evt.type || (evt as any).properties?.type;
        if (evtType !== "message.part.updated") return;
        const part = evt.part || (evt as any).properties?.part;
        const info = (evt as any).properties?.info ?? evt.info ?? null;
        if (part?.type === "tool" && typeof info?.agent === "string" && info.agent) {
          rootAgent = info.agent;
        }
      } catch { /* the lane is observability — never blocks */ }
    },
    "tool.execute.before": async (input: ToolInput) => {
      // Future opencode versions may carry the agent on the tool payload —
      // the same #25 source, honored when present.
      if (typeof input.agent === "string" && input.agent) rootAgent = input.agent;
      if (!rootAgent || !GOD_NAMES.has(rootAgent)) return;
      try {
        busPublish({
          type: "heartbeat",
          god: rootAgent,
          state: "acting",
          dedupKey: `hb:${rootAgent}:acting:${input.callID || input.sessionID || Date.now()}`,
          payload: { tool: input.tool },
          evidence: { callID: input.callID ?? null, sessionID: input.sessionID ?? null },
        });
        atlasRecordHeartbeat(rootAgent, "acting");
      } catch { /* never blocks the tool */ }
    },
    "session.idle": async () => {
      if (!rootAgent || !GOD_NAMES.has(rootAgent)) return;
      try {
        busPublish({
          type: "heartbeat",
          god: rootAgent,
          state: "idle",
          dedupKey: `hb:${rootAgent}:idle:${input_sessionEpoch()}`,
          evidence: {},
        });
        atlasRecordHeartbeat(rootAgent, "idle");
      } catch { /* never blocks the idle path */ }
      // #233 (v0.0.23) — VAULT TTL PRUNE ON IDLE, bounded to once per 6h.
      // The vault grows with every session; the prune script enforces the
      // TTL policy. A marker file keeps it from spawning on every idle.
      try {
        const { spawn } = await import("node:child_process");
        const { existsSync, statSync, writeFileSync, realpathSync } = await import("node:fs");
        const os = await import("node:os");
        const path = await import("node:path");
        const marker = path.join(os.homedir(), ".olympus", "last-vault-prune");
        const SIX_HOURS = 6 * 60 * 60 * 1000;
        const fresh = existsSync(marker) && Date.now() - statSync(marker).mtimeMs < SIX_HOURS;
        if (!fresh) {
          // The lane carries `.opencode` as a symlink to the OLYMPUS repo —
          // resolve it to find scripts/vault-prune.js from any project.
          const repo = realpathSync(path.join(process.cwd(), ".opencode"));
          const script = path.join(repo, "scripts", "vault-prune.js");
          if (existsSync(script)) {
            writeFileSync(marker, new Date().toISOString());
            spawn(process.execPath, [script], { detached: true, stdio: "ignore" }).unref();
          }
        }
      } catch { /* pruning is maintenance — never blocks the idle path */ }
    },
  };
}

export const OlympusHooksPlugin: OlympusHooksPluginFn = async ({
  client,
  $,
  directory,
  worktree,
}: PluginInput) => {
  const worktreePath = worktree || directory;

  // ─── Managed-process gate (session 3g, issue #25) ────────────────────────
  // This plugin is registered at PROJECT level (.opencode/olympus/), so
  // opencode loads it in EVERY process started inside this repo — including
  // Zed's external agent (pid 38014, its own ACP process on its own port) and
  // manual CLI runs. Metrics capture is MACHINE-GLOBAL
  // (~/.olympus/metrics/cost.jsonl), and the god for each cost entry comes
  // from the global active-agent tracker, so a foreign run's spend was
  // attributed to whatever god OLYMPUS happened to be running. That is issue
  // #25.
  //
  // OLYMPUS marks only the processes it spawns, via OLYMPUS_MANAGED=1 in
  // buildOpencodeEnv (src/lib/opencode-spawn.ts) — the single injection point
  // for every OLYMPUS-spawned opencode. Anything else leaves the flag unset.
  //
  // The gate returns BEFORE any tracker is initialized and before any hook is
  // registered, which silences every side effect at once:
  //   • cost.jsonl appends            (appendCostFeed, :541 / :909)
  //   • active-agent.json reads       (getActiveAgent, god attribution)
  //   • ctx% / session-state writes   (session.created / session.deleted)
  //   • VaultBrain instinct mutations (penalize/reward, session.idle)
  //   • the session.idle heartbeat    (Callimachus)
  //   • dispatch-tracker registration (registerOpenDispatch)
  // None of these can run without the returned hooks, and initTracker() only
  // loads persisted state into memory — it never writes — so returning here
  // leaves ~/.olympus completely untouched.
  //
  // The tool map is still returned: those tools are MCP-backed and useful in
  // any client, and withholding them would silently strip Zed's capabilities
  // — a change well beyond cost attribution.
  // ─── ATLAS (MADRUGA-3 p2, E1/D18): the exit-path finalize ──────────────
  // Registered in BOTH gate paths. MANAGED processes run the full finalize
  // (their dispatches + their project prompts' sync-map entries). An
  // UNMANAGED process finalizes ONLY dispatches it opened itself via the
  // tool (the Part 1 tool-side spine doctrine); one that never dispatched
  // writes nothing at exit — the #25 contract preserved. The handler never
  // throws at real exit — failures are LOUD on stderr (fixtures assert the
  // loudness by calling the API directly).
  const isManagedProcess = process.env.OLYMPUS_MANAGED === '1';
  const atlasExitFinalize = () => {
    try {
      if (!isManagedProcess && !hasLocalDispatchRegistrations()) return;
      finalizeAtlasOnProcessExit();
    } catch (e: any) {
      console.error(`[olympus] ATLAS exit finalize FAILED: ${e?.message || e}`);
    }
  };
  process.once("exit", atlasExitFinalize);

  if (process.env.OLYMPUS_MANAGED !== '1') {
    // Issue #77 (GAP-1-S2R): the OPT-IN root lane — OLYMPUS_ROOT_SESSION=1
    // registers the Part-3 heartbeat trio (buildRootSessionHooks); every
    // other unmanaged process keeps the bare tools-only return (#25).
    if (process.env.OLYMPUS_ROOT_SESSION !== '1') {
      return { tool: OLYMPUS_TOOLS };
    }
    return { tool: OLYMPUS_TOOLS, ...buildRootSessionHooks() };
  }

  // Initialize the active-agent tracker + dispatch tracker
  initTracker();
  initDispatchTracker();

  // Static demigod → parent-god map for cost attribution (step-finish
  // events carry the demigod name; the dashboard aggregates by god).
  const demigodGodMap = buildDemigodGodMap(worktreePath);

  // Issue #25: the tool payload has no `agent`, but the bus does — every
  // message.part.updated carries the owning Message (info.agent) plus the same
  // callID the tool hook reports. Bounded, or a long session would grow it.
  const callAgentByCallId = new Map<string, string>();
  const rememberCallAgent = (callID: unknown, agent: unknown): void => {
    if (typeof callID !== "string" || !callID) return;
    if (typeof agent !== "string" || !agent) return;
    callAgentByCallId.delete(callID);
    callAgentByCallId.set(callID, agent);
    if (callAgentByCallId.size > 512) {
      const oldest = callAgentByCallId.keys().next();
      if (!oldest.done) callAgentByCallId.delete(oldest.value);
    }
  };

  // Track the last-seen agent so we can detect agent transitions
  let lastAgentId: string | null = null;

  // Issue #51: sessions running in unattended mode (detected via the
  // [OLYMPUS UNATTENDED MODE] in-band marker — see the chat.message hook
  // below for why in-band and not env). Dedupes the telemetry event per
  // session and lets future code-side gates key off it.
  const unattendedSessions = new Set<string>();

  const log = (level: "debug" | "info" | "warn" | "error", message: string) =>
    client.app.log({ body: { service: "olympus", level, message } });

  log("info", "[Olympus] Overlay plugin loaded — VaultBrain v3.0 capture pipeline active");

  return {
    /**
     * Permission Hook — scope Callimachus to ~/OLYMPUS-VAULT/** + MCP API key gate.
     */
    "permission.ask": async (event: PermissionEvent) => {
      const state = getActiveAgent();
      // MCP API key gate.
      // If the tool is an MCP tool (prefix "mcp_"), check whether the MCP
      // server's required API key(s) are configured. If not, BLOCK the call
      // with a user-facing message pointing to Settings → API Keys.
      //
      // This runs BEFORE the Callimachus scope check below — MCP gating
      // applies to all gods (including Callimachus, though Callimachus has
      // an empty MCP allowlist so this is a no-op for it).
      if (typeof event.tool === "string" && event.tool.startsWith("mcp_")) {
        // Extract the MCP server name from the tool name. MCP tool names
        // follow the convention `mcp_<server>_<tool>` (e.g. mcp_github_create_issue).
        // The server name is everything between "mcp_" and the last "_".
        const withoutPrefix = event.tool.slice(4);
        const lastUnderscore = withoutPrefix.lastIndexOf("_");
        const serverName = lastUnderscore > 0
          ? withoutPrefix.slice(0, lastUnderscore)
          : withoutPrefix;
        const gate = isMcpApiKeyConfigured(serverName);
        if (!gate.configured) {
          const msg = mcpGateErrorMessage(serverName, gate.missing);
          log("warn", `[Olympus] BLOCKED MCP call — ${msg}`);
          return { approved: false, reason: msg };
        }
        // #198 — the OriginKit free key allows 10 fetches/day. Count every
        // fetch-shaped call; the 11th refuses HERE, synchronously, with the
        // reset time. Browsing/listing stays free.
        if (serverName === "originkit" && isOriginkitFetchTool(event.tool)) {
          const consumed = consumeOriginkitFetch();
          if (!consumed.ok) {
            log("warn", `[Olympus] BLOCKED Originkit fetch — ${consumed.error}`);
            return { approved: false, reason: consumed.error };
          }
          log("info", `[Olympus] Originkit fetch ${consumed.budget.used}/${consumed.budget.limit} today (${consumed.budget.remaining} left)`);
        }
      }

      // v0.1.39 — one heavy test lane at a time. The lock is cross-process,
      // so a second terminal cannot start a concurrent Playwright run either.
      if (event.tool === "bash") {
        const command = bashCommand(event.args);
        const lane = acquireTestLane(command);
        if (!lane.ok) {
          const msg = `Test lane busy — ${lane.reason || "another Playwright/test run is active"}. `
            + "Wait for it to finish, or inspect with: node scripts/lane-lock.mjs status --lane test";
          log("warn", `[Olympus] BLOCKED test lane — ${msg}`);
          return { approved: false, reason: msg };
        }
      }

      if (!state.isCallimachus) {
        return { approved: undefined };
      }
      if (event.tool === "write" || event.tool === "edit") {
        const filePath = getFilePath(event.args as ToolArgs | undefined);
        if (filePath && !isInsideVault(filePath)) {
          log("warn", `[Olympus] BLOCKED Callimachus write outside vault: ${filePath}`);
          return {
            approved: false,
            reason: `Callimachus is scoped to ~/OLYMPUS-VAULT/**. Refused write to: ${filePath}`,
          };
        }
      }
      return { approved: undefined };
    },

    /**
     * Shell Environment Hook — inject OLYMPUS_* env vars
     */
    "shell.env": async () => {
      const state = getActiveAgent();
      const env: Record<string, string> = {
        OLYMPUS_PLUGIN: "true",
        OLYMPUS_VAULT_ROOT: VAULT_ROOT,
        OLYMPUS_WORKTREE: worktreePath,
        OLYMPUS_ACTIVE_AGENT: state.agentId || "",
        OLYMPUS_ACTIVE_GOD: state.godId || "",
        OLYMPUS_IS_CALLIMACHUS: state.isCallimachus ? "true" : "false",
        OLYMPUS_VAULTBRAIN_VERSION: "3.0",
      };
      try {
        env.OLYMPUS_STRATEGY = readActiveStrategy();
      } catch {
        // Non-fatal
      }
      return env;
    },

    /**
     * Session Compacting Hook — preserve overlay state across compaction.
     * Includes open dispatch state so the post-compaction context knows what
     * the god was doing.
     */
    "experimental.session.compacting": async () => {
      const state = getActiveAgent();
      const openDispatches = getOpenDispatches();
      const activeStrategy = readActiveStrategy();
      const modelDiscipline =
        activeStrategy.startsWith("go-")
          ? "GO plan models only — no ZEN, no free-tier, no BYO-key."
          : activeStrategy.startsWith("zen-")
            ? "OpenCode Zen pay-as-you-go models."
            : activeStrategy === "local"
              ? "Local models on YOUR hardware (the probe names the endpoint and model; no data leaves the machine)."
              : activeStrategy.startsWith("byok-")
                ? "BYOK — the user's own paid key."
                : `Active strategy: ${activeStrategy}.`;
      const contextBlock = [
        "# Olympus Overlay Context (preserve across compaction)",
        "",
        "## Active Agent",
        `- Agent ID: ${state.agentId || "(none)"}`,
        `- God: ${state.godId || "(none)"}`,
        `- Is Callimachus: ${state.isCallimachus}`,
        "",
        "## Olympus Operating Principles",
        `- Active strategy: ${activeStrategy} — ${modelDiscipline}`,
        "- Apollo is primary. All other agents are subagents.",
        "- GLM-5.3 is reserved for Apollo and Artemis (GO strategies).",
        "- Caveman is per-god: never (Apollo, Athena), lite (Artemis), full (others + Callimachus).",
        "- Demigods preserve their own strategic-compact skill.",
        "",
        "## VaultBrain v3.0",
        "- Capture: tool.execute.after hook writes rich dispatch events to live.jsonl.",
        "- Confidence: Bayesian-ish from success_rate * sqrt(samples)/(1+sqrt(samples)).",
        "- Failure penalty: confidence -= 0.3 immediately on short-circuit failure.",
        "- Short-circuit threshold: confidence >= 0.85.",
        "- Verification sampling: 1-in-10 short-circuits forced to re-deliberate.",
        "- Cross-god patterns: LINK stage writes to 05_Auto_Learning/patterns/.",
        "",
        "## Open Dispatches (in-flight)",
        ...openDispatches.map(d =>
          `- ${d.god} → ${d.demigod} (instinct: ${d.instinctId || "none"}, short_circuit: ${d.shortCircuited}, started: ${d.startTs})`,
        ),
        "",
        "## Vault Location",
        `- Root: ${VAULT_ROOT}`,
        `- Activity feed: ${ACTIVITY_FEED}`,
        "",
      ];

      return {
        context: contextBlock.join("\n"),
        compaction_prompt: "Preserve: 1) Active agent + god identity, 2) Current task + progress, 3) Instinct short-circuits fired this session, 4) Open dispatches + their outcomes so far, 5) Files touched. Discard: verbose tool outputs, intermediate exploration.",
      };
    },

    /**
     * Pre-Tool Hook — track the active agent + detect agent transitions.
     *
     * On transition (agent changed since last call), finalize any open
     * dispatches for the previous god. This is how we know a dispatch is
     * "done" — the god stopped calling tools and Apollo (or another god)
     * took over.
     */
    "tool.execute.before": async (input: ToolInput) => {
      // SYMPHONY BUS (p3, Phase 2): the acting heartbeat — every god-scoped
      // tool call publishes state 'acting' on the cable (deduped per call;
      // Atlas records it). Facts, not narratives.
      try {
        const st = getActiveAgent();
        if (st.agentId && st.godId && st.agentId === st.godId) {
          busPublish({
            type: "heartbeat",
            god: st.godId,
            state: "acting",
            dedupKey: `hb:${st.godId}:acting:${input.callID || input.sessionID || Date.now()}`,
            payload: { tool: input.tool },
            evidence: { callID: input.callID ?? null, sessionID: input.sessionID ?? null },
          });
          atlasRecordHeartbeat(st.godId, "acting");
        }
      } catch { /* the bus is observability — never blocks the tool */ }
      updateActiveAgent({
        agentId: input.agent,
        tool: input.tool,
        args: input.args,
      });

      // Detect agent transition → finalize previous god's open dispatches
      const state = getActiveAgent();
      const currentAgent = state.agentId;
      if (lastAgentId && lastAgentId !== currentAgent) {
        // Agent changed. If the previous agent was a demigod (not a god),
        // finalize the dispatches for the god that owns it.
        // Symphony-native: gods are identified by the GOD_NAMES set, not by
        // prefix. Demigods are unprefixed (e.g., 'build-resolver').
        const wasDemigod = lastAgentId && !GOD_NAMES.has(lastAgentId);
        if (wasDemigod) {
          // Resolve the parent god of the departing demigod before finalizing.
          // Calling finalizeDispatchesForGod(null, ...) finalizes ALL gods'
          // open dispatches (the null godId means "no filter") — a silent
          // double-close bug that misattributes still-running dispatches as
          // "unknown" (e.g. a demigod under Hephaestus finishing while Athena
          // and Artemis still have open dispatches). We search the open
          // dispatches for a match on the demigod name, then pass THAT god ID
          // (not null) so only the relevant god's dispatches are finalized.
          const openDispatches = getOpenDispatches();
          const parentGod = openDispatches.find(d => d.demigod === lastAgentId)?.god || null;
          finalizeDispatchesForGod(parentGod, (d, outcome) => {
            // Apply real-time rewards/penalties for short-circuited dispatches
            if (!d.shortCircuited || !d.instinctId) return;
            if (outcome === "failure") {
              penalizeInstinct(d.instinctId, d.god);
              log("info", `[Olympus] VaultBrain: penalized instinct ${d.instinctId} (god=${d.god}) by 0.3 for short-circuit failure`);
            } else if (outcome === "success") {
              rewardInstinct(d.instinctId, d.god);
              log("debug", `[Olympus] VaultBrain: rewarded instinct ${d.instinctId} (god=${d.god}) for short-circuit success`);
            }
          });
        }
      }
      lastAgentId = currentAgent;
    },

    /**
     * Post-Tool Hook — the VaultBrain v3.0 capture pipeline.
     *
     * For EVERY tool call, this hook:
     *   1. Attributes the call to any open dispatch for the active god
     *      (updates token counts, error flag).
     *   2. For `olympus-dispatch` tool calls: registers a new open
     *      dispatch with the full rich context (god, demigod, instinct_id,
     *      short_circuited, skill, mcp, task_signature, stack, project).
     *   3. For `olympus-shortcircuit` tool calls: the shortcircuit tool
     *      itself updates the instinct's stats; this hook just logs it.
     *   4. For `write`/`edit`/`bash`/`read` calls: logs to live.jsonl with
     *      the active dispatch context (so the brain knows which dispatch
     *      produced which tool calls).
     *   5. For error outputs on `bash`/`write`/`edit`: marks the active
     *      dispatch as having an error (which will flip the outcome to
     *      "failure" when the dispatch is finalized).
     */
    "tool.execute.after": async (input: ToolInput, output: unknown) => {
      // v0.1.39 — the test lane is released when the bash call ends (success
      // or failure), so a crashed run never blocks the next one past its TTL.
      if (input.tool === "bash") releaseTestLane(bashCommand(input.args));
      const state = getActiveAgent();
      const isError = isToolOutputError(input.tool, output);
      // v0.1.3 — Context7 docs become durable local knowledge instead of
      // disappearing with the turn. The indexer picks the cache up on its
      // next incremental pass.
      if (String(input.tool || "").toLowerCase().includes("context7")) {
        recordContext7Result(input.tool, input.args, output);
      }
      const tokens = estimateTokens(input.tool, input, output);

      // Issue #25: attribute to the agent that made THIS call. input.agent is
      // honoured when present; else the bus-recorded agent for this callID.
      const eventAgent = input.agent
        || (input.callID ? callAgentByCallId.get(input.callID) : undefined);
      const { god: godId, subagent: subagentId, priced } = resolveCostGod(
        eventAgent, state, demigodGodMap,
      );

      // Write a per-god cost event to cost.jsonl so the Cost Dashboard can
      // render live spend. This is best-effort: if the file isn't writable
      // (read-only fs, permission denied), we silently skip — the activity
      // feed above is the source of truth for dispatch attribution;
      // cost.jsonl is purely a UI aggregation.
      //
      // Skip pure-meta tools (olympus-dispatch / olympus-shortcircuit /
      // olympus-instinct-query) — they carry no real token usage and would
      // double-count if we also wrote them here.
      if (input.tool !== "olympus-dispatch"
          && input.tool !== "olympus-shortcircuit"
          && input.tool !== "olympus-instinct-query"
          && input.tool !== "sub-agent-instinct-query"
          && input.tool !== "olympus-patterns") {
        // No model to price against: estimating one would invent spend.
        const model = priced ? getGodModel(godId) : "unknown";
        appendCostFeed({
          god: godId,
          model,
          tool: input.tool,
          tokens,
          success: !isError,
          subagent: subagentId,
          sessionId: input.sessionID ?? null,
        });
      }

      // Issue #69 (GAP-1-S2R): one-shot `opencode run` spawns never fire
      // session.created (opencode 1.18.10), so state.agentId never populates
      // and the hard gate this block used to carry froze EVERY live.jsonl
      // activity write for driver-spawned runs — while the cost line above
      // kept flowing (the D8 blindness: a busy one-shot session with a rich
      // cost.jsonl and a dead activity feed). Attribution now falls back to
      // the SAME trusted sources the cost path already uses (#25): the
      // call's own agent (input.agent), else the bus-recorded agent for this
      // callID (message.part.updated → rememberCallAgent). The tracker is
      // NEVER mutated by the fallback — activityAgent feeds attribution
      // only; agent-less rows record under god "global" via godId (the
      // D17/D20 convention the cost line already applies to this call).
      const activityAgent = state.agentId || eventAgent || null;

      // ─── Handle olympus-dispatch: register an open dispatch ─────────
      if (input.tool === "olympus-dispatch" && input.args) {
        const args = input.args as any;
        const taskSignature = String(args.task ?? "").slice(0, 500);
        // Symphony-native: the arg is `demigod` (unprefixed), not `eccAgent`.
        const demigod = String(args.demigod ?? args.eccAgent ?? "");
        const skill = args.skill ? String(args.skill) : null;
        const mcp = args.mcp ? String(args.mcp) : null;
        const shortCircuited = args.shortCircuit === true;
        const instinctId = args.instinctId ? String(args.instinctId) : null;
        const dispatchGod = args.godId ? String(args.godId) : godId;
        // RLM P1 (budgeted recursion): optional handoff budget + output
        // contract, threaded to the open-dispatch record so the
        // dispatch_outcome event can report adherence.
        const budgetTokens =
          typeof args.budgetTokens === "number" && Number.isFinite(args.budgetTokens) ? args.budgetTokens : null;
        const outputShape = typeof args.outputShape === "string" && args.outputShape ? args.outputShape : null;

        // Extract stack/project from env (set by shell.env) or args
        const stack = (process.env.OLYMPUS_ACTIVE_STACK || null);
        const project = (process.env.OLYMPUS_ACTIVE_PROJECT || null);

        // Issue #54: stamp the run's classificationId (parsed from the
        // in-band [OLYMPUS-CLASSIFICATION id=...] marker by the chat.message
        // hook) onto the dispatch event + open-dispatch record.
        const classificationId = getClassificationId(input.sessionID);

        // L2 (MADRUGA-3 p1): the tool now registers the dispatch itself
        // (single writer — richer context: signature id end-to-end,
        // directive hash, status; works even in one-shot spawns where this
        // hook historically never finalized). Skip the duplicate
        // registration when the tool's output carries the registration
        // marker; keep the feed event below regardless.
        let toolRegistered = false;
        try {
          const raw = (output as any)?.output;
          const parsed = typeof raw === "string"
            ? JSON.parse(raw)
            : (raw && typeof raw === "object" ? raw : null);
          toolRegistered = !!(parsed && parsed.ok === true && typeof parsed.dispatchId === "string" && parsed.dispatchId);
        } catch {}
        if (!toolRegistered) {
          try {
            registerOpenDispatch({
              dispatchId: input.callID || `${dispatchGod}-${demigod}-${Date.now()}`,
              god: dispatchGod,
              demigod,
              instinctId,
              shortCircuited,
              skill,
              mcp,
              taskSignature,
              stack,
              project,
              classificationId,
              budgetTokens,
              outputShape,
            });
          } catch (e: any) {
            // Loud, never silent — but the hook must not break the tool
            // call it observes. The dispatch itself already refused (the
            // tool's own registration gate) or this is a legacy path.
            appendActivityFeed({
              ts: new Date().toISOString(),
              god: dispatchGod,
              action: "dispatch_registration_error",
              task_signature: taskSignature,
              demigod,
              msg: `Dispatch registry registration failed: ${e.message}`,
              meta: { tool: input.tool, dispatch_id: input.callID },
            });
          }
        }

        appendActivityFeed({
          ts: new Date().toISOString(),
          god: dispatchGod,
          action: "dispatch",
          task_signature: taskSignature,
          demigod: demigod,
          skill_equipped: skill,
          mcp_enabled: mcp,
          instinct_id: instinctId,
          short_circuited: shortCircuited,
          classification_id: classificationId,
          budget_tokens: budgetTokens,
          output_shape: outputShape,
          stack,
          project,
          msg: `Dispatched to ${demigod} for "${taskSignature.slice(0, 100)}"`,
          meta: {
            tool: input.tool,
            dispatch_id: input.callID,
          },
        });
        return;
      }

      // ─── Attribute this tool call to any open dispatch ──────────────
      const openDispatch = attributeToolCall({
        god: godId,
        agentId: activityAgent,
        tool: input.tool,
        hadError: isError,
        tokens,
      });

      // ─── Log write/edit/bash/read to the activity feed ──────────────
      if (input.tool === "write" || input.tool === "edit") {
        const filePath = getFilePath(input.args);
        appendActivityFeed({
          ts: new Date().toISOString(),
          god: godId,
          action: "tool_call",
          msg: `${input.tool} ${filePath ? path.basename(filePath) : "(no path)"}`,
          project: openDispatch?.project ?? null,
          meta: {
            tool: input.tool,
            file: filePath,
            agent: activityAgent,
            dispatch_id: openDispatch?.dispatchId ?? null,
            demigod: openDispatch?.demigod ?? null,
            error: isError,
            tokens,
          },
        });
        return;
      }

      if (input.tool === "bash") {
        const cmd = String(input.args?.command ?? input.args ?? "");
        // Only log meaningful commands
        if (cmd && !/^(grep|echo|cat|ls|wc|true|false)\b/.test(cmd)) {
          appendActivityFeed({
            ts: new Date().toISOString(),
            god: godId,
            action: "tool_call",
            msg: `bash: ${cmd.slice(0, 120)}${cmd.length > 120 ? "..." : ""}`,
            project: openDispatch?.project ?? null,
            meta: {
              tool: "bash",
              command: cmd.slice(0, 500),
              agent: activityAgent,
              dispatch_id: openDispatch?.dispatchId ?? null,
              demigod: openDispatch?.demigod ?? null,
              error: isError,
              exit_code: typeof output === "object" && output !== null
                ? (output as ToolOutput).exitCode ?? null
                : null,
              tokens,
            },
          });
        }
        return;
      }

      // ─── For olympus-shortcircuit: log it (the tool already updates stats) ───
      if (input.tool === "olympus-shortcircuit") {
        appendActivityFeed({
          ts: new Date().toISOString(),
          god: godId,
          action: "shortcircuit",
          msg: `Short-circuit recorded`,
          meta: {
            tool: input.tool,
            args: input.args,
          },
        });
        return;
      }
    },

    /**
     * Chat Message Hook — parse OLYMPUS in-band markers from incoming user
     * messages (issues #51 / #54).
     *
     * WHY IN-BAND: the warm opencode server (`opencode serve`) is a single
     * shared, already-running process. Per-request env vars passed by the
     * action API (OLYMPUS_UNATTENDED, OLYMPUS_TASK_CLASSIFICATION) only
     * reach ONE-SHOT spawns (`opencode run`, where extraEnv is applied at
     * spawn time) — env cannot be delivered per-message to the warm
     * server. The action API therefore prepends explicit markers to the
     * message text; this hook parses them and records per-session state +
     * telemetry, which works identically on warm and one-shot paths.
     */
    "chat.message": async (
      input: { sessionID: string },
      output: { parts?: Array<{ type?: string; text?: string }> | null },
    ) => {
      // ─── ATLAS (MADRUGA-3 p2, Phase 1): the project-side funnel FIRST ──
      // Every user message is recorded by Atlas before anything else
      // happens for it (before marker parsing, before the model runs).
      // Recording failure is LOUD but never blocks message delivery.
      try {
        const promptText = (output?.parts ?? [])
          .filter((p) => p?.type === "text" && typeof p.text === "string")
          .map((p) => p.text as string)
          .join("\n");
        // v0.0.85 — SCOPE: the plugin runs in every OpenCode session in this
        // checkout (operator chat, walker hops, TUI). Only the app's own
        // sessions (opencode-sessions.json) or an explicit app marker belong
        // in the Sync Map; hop/internal prompts never do.
        const appSession = isOlympusAppSession(input.sessionID);
        const appMarker = isAppPromptMarker(promptText);
        const hopPrompt = isHopPrompt(promptText);
        const internalPrompt = isInternalAppPrompt(promptText);
        if (promptText && (appSession || appMarker) && !hopPrompt && !internalPrompt) {
          atlasIngestProjectPrompt({ sessionID: input.sessionID, text: promptText, app: true });
        } else if (promptText && !hopPrompt && !internalPrompt) {
          // Operator/assistant/TUI session: remember it for the read filter,
          // but never write it to the ledger.
          recordOperatorSession(input.sessionID);
        }
      } catch (e: any) {
        console.error(`[olympus] ATLAS project-prompt ingest failed: ${e?.message || e}`);
        try {
          appendActivityFeed({
            ts: new Date().toISOString(),
            god: "atlas",
            action: "atlas_ingest_error",
            msg: `Atlas failed to record a project prompt (session ${input.sessionID}): ${e?.message || e}`,
            meta: { session_id: input.sessionID },
          });
        } catch { /* feed down too — nothing more to do loudly */ }
      }

      try {
        const text = (output?.parts ?? [])
          .filter((p) => p?.type === "text" && typeof p.text === "string")
          .map((p) => p.text as string)
          .join("\n");
        if (!text) return;

        // Issue #51: unattended-mode marker → telemetry event, deduped
        // per session. Residual risk (disclosed): a god quoting the marker
        // into a dispatched subtask would mark the sub-session too —
        // cosmetic only (an extra telemetry line, no behavior gate reads
        // this yet).
        if (text.includes("[OLYMPUS UNATTENDED MODE]")) {
          if (!unattendedSessions.has(input.sessionID)) {
            unattendedSessions.add(input.sessionID);
            appendActivityFeed({
              ts: new Date().toISOString(),
              god: "apollo",
              action: "unattended_mode",
              msg: `Unattended mode active for session ${input.sessionID}: no human will answer questions; Q&A/approval gates must be self-satisfied`,
              meta: { session_id: input.sessionID, source: "in-band marker" },
            });
          }
        }

        // Issue #54: classification marker → per-session join key. The
        // action API prepends [OLYMPUS-CLASSIFICATION id=cls_... routeTo=...]
        // to every prompt; the dispatch writers stamp the id onto dispatch
        // + dispatch_outcome events so agreement-metric can join exactly
        // instead of by ts-proximity.
        const clsMatch = text.match(/\[OLYMPUS-CLASSIFICATION id=([A-Za-z0-9_-]+)[^\]]*\]/);
        if (clsMatch) {
          rememberClassificationId(input.sessionID, clsMatch[1]);
        }
      } catch {
        // Never let marker parsing break message delivery.
      }
    },

    /**
     * Session Idle Hook — fire Callimachus heartbeat + finalize open dispatches.
     *
     * Finalizes any open dispatches before the heartbeat runs, so
     * Callimachus's RECALIBRATE stage has the latest outcomes to aggregate.
     */
    "session.idle": async (input?: { sessionID?: string }) => {
      // Finalize any open dispatches (with reward/penalty)
      const idleFinalized: Array<{ dispatchId: string; outcome: string }> = [];
      finalizeDispatchesForGod(null, (d, outcome) => {
        idleFinalized.push({ dispatchId: d.dispatchId, outcome });
        // Reward/penalize only short-circuited dispatches (with an instinctId).
        // Deliberate (non-short-circuited) dispatches have no instinct to
        // reward, so we DON'T call rewardInstinct/penalizeInstinct for them —
        // but we DO log their outcome to the activity feed so Callimachus's
        // RECALIBRATE stage can detect recurring (demigod, skill, MCP, task)
        // combinations and bootstrap new empirical instincts from them.
        //
        // Without this logging, the brain's learning loop has a chicken-and-egg
        // problem: a god that deliberates and picks the same combination 50
        // times successfully generates zero instinct reinforcement.
        if (d.shortCircuited && d.instinctId) {
          if (outcome === "failure") {
            penalizeInstinct(d.instinctId, d.god);
            log("info", `[Olympus] VaultBrain: penalized instinct ${d.instinctId} (god=${d.god}) by 0.3 for short-circuit failure (session.idle)`);
          } else if (outcome === "success") {
            rewardInstinct(d.instinctId, d.god);
            log("debug", `[Olympus] VaultBrain: rewarded instinct ${d.instinctId} (god=${d.god}) for short-circuit success (session.idle)`);
          }
        } else if (outcome === "success" || outcome === "failure") {
          // Log deliberate dispatch outcomes so Callimachus's RECALIBRATE
          // stage can detect recurring patterns and bootstrap new empirical
          // instincts from them.
           appendActivityFeed({
            ts: new Date().toISOString(),
            god: d.god,
            action: "deliberate-dispatch-outcome",
            demigod: d.demigod,
            outcome,
            skill: d.skill || null,
            mcp: d.mcp || null,
            taskSignature: d.taskSignature,
            msg: `Deliberate dispatch to ${d.demigod} ${outcome} (god=${d.god}) — candidate for instinct bootstrapping`,
          });
        }
      });
      if (idleFinalized.length > 0) {
        try {
          atlasMarkDispatchesFinalized(idleFinalized);
        } catch (e: any) {
          console.error(`[olympus] ATLAS dispatch-finalize transition failed: ${e?.message || e}`);
        }
      }
      // SYMPHONY BUS (p3): the idle heartbeat — the turn ended; the last
      // active god publishes 'idle' (Atlas records; a fresh god publishes
      // 'thinking' on its first acting transition).
      try {
        const st = getActiveAgent();
        if (st.godId) {
          busPublish({
            type: "heartbeat",
            god: st.godId,
            state: "idle",
            dedupKey: `hb:${st.godId}:idle:${input_sessionEpoch()}`,
            evidence: { sessionID: st.sessionId ?? null },
          });
          atlasRecordHeartbeat(st.godId, "idle");
        }
      } catch { /* never blocks the heartbeat path */ }
      // ATLAS (MADRUGA-3 p2): project prompts whose turn completed land
      // 'done' — runs at every idle, dispatches or not.
      try {
        atlasMarkProjectTurnsDone(input?.sessionID);
      } catch (e: any) {
        console.error(`[olympus] ATLAS project-turn transition failed: ${e?.message || e}`);
      }

      // Don't fire if a god is still active (defensive)
      const state = getActiveAgent();
      if (state.agentId && !state.isCallimachus) {
        log("debug", `[Olympus] session.idle: agent "${state.agentId}" still active, skipping Callimachus`);
        return;
      }

      if (fs.existsSync(CALLIMACHUS_LOCK)) {
        const stat = fs.statSync(CALLIMACHUS_LOCK);
        const ageMs = Date.now() - stat.mtimeMs;
        if (ageMs < 5 * 60 * 1000) {
          log("debug", "[Olympus] session.idle: Callimachus already running (lock held < 5min), skipping");
          return;
        }
      }

      log("info", "[Olympus] session.idle: firing Callimachus heartbeat via API endpoint");

      const apiBase = process.env.OLYMPUS_API_BASE || "http://127.0.0.1:3000";
      fetch(`${apiBase}/api/olympus/callimachus/heartbeat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deep: false }),
      }).catch((err) => {
        log("warn", `[Olympus] session.idle: heartbeat API call failed: ${err.message}`);
      });
    },

    /**
     * Session Created Hook — initialize trackers + emit session_start event.
     *
     * Apollo may emit a strategy recommendation here based on the current
     * brain stats (handled by the brain-stats API).
     */
    "session.created": async () => {
      initTracker();
      initDispatchTracker();
      lastAgentId = null;
      log("info", "[Olympus] Session created — active agent tracker + dispatch tracker initialized");
      appendActivityFeed({
        ts: new Date().toISOString(),
        god: "apollo",
        action: "session_start",
        msg: "Olympus session started (VaultBrain v3.0)",
      });

      // Issue #51: unattended mode declared via env — DEFENSIVE ONLY.
      // Observed against opencode 1.18.10: session.created does NOT fire
      // for one-shot `opencode run` spawns (the only session_start event in
      // the entire live feed predates this feature), and the WARM server is
      // a shared, already-running process that per-request env cannot
      // reach. The RELIABLE detection path on both warm and one-shot runs
      // is the in-band [OLYMPUS UNATTENDED MODE] marker parsed by the
      // chat.message hook below — that is where every unattended_mode
      // telemetry event observed in live.jsonl actually came from. This
      // branch stays for future opencode versions that fire session.created
      // on one-shot runs.
      if (process.env.OLYMPUS_UNATTENDED === '1') {
        appendActivityFeed({
          ts: new Date().toISOString(),
          god: "apollo",
          action: "unattended_mode",
          msg: "Unattended mode active (env OLYMPUS_UNATTENDED=1): no human will answer questions; Q&A/approval gates must be self-satisfied",
          meta: { source: "env" },
        });
      }

    },

    /**
     * Session Deleted Hook — clean up
     */
    "session.deleted": async () => {
      clearActiveAgent();
      clearAllDispatches();
      log("info", "[Olympus] Session deleted — active agent + dispatches cleared");
    },

    /**
     * Custom tools registered by the Olympus overlay.
     * Adds olympus-patterns for cross-god dispatch chain queries.
     *
     * Register the Symphony overlay tools (symphony-resonate,
     * symphony-harmonize, symphony-decode) so they are available to the gods.
     * SYMPHONY_TOOLS is exported from symphony-hooks.ts and imported here; the
     * array is ordered [resonate, harmonize, decode] (see
     * symphony-hooks.ts:46-50) and we map by index to the canonical tool names.
     * The opencode.json permissions for these tools resolve to the canonical
     * names.
     */
    tool: OLYMPUS_TOOLS,

    /**
     * REAL cost capture via the OpenCode SDK event stream.
     *
     * The `event` hook receives every Event from the OpenCode server.
     * BOTH runtime vocabularies land here (#180 — the v2 step-finish
     * capture that used to be missing entirely):
     *
     *   v1: `message.part.updated` carrying a `step-finish` part
     *       { type, cost, tokens } — the 1.18.10 lane.
     *   v2: `session.step.ended` { finish, cost, tokens } — the v2
     *       runtime's native step-end event (proof of shape:
     *       src/lib/opencode-session.ts translateV2Event, the
     *       'session.step.ended' case). The v2-bridge forwards it here
     *       SYNTHESIZED as a step-finish part; this handler also accepts
     *       the RAW v2 event so the capture survives any caller shape.
     *
     * Token schema (both vocabularies):
     *   tokens: {
     *     input: number, output: number, reasoning: number,
     *     cache: { read: number, write: number },
     *   }
     * Flat cache_read/cache_write variants are honored defensively — the
     * wire shapes have proven mutable across CLI builds.
     *
     * We match each step-finish event to the active god (via the
     * active-agent tracker) and append it to ~/.olympus/metrics/cost.jsonl.
     * This is the AUTHORITATIVE cost record — the per-tool estimates
     * from tool.execute.after (also written to cost.jsonl, source
     * 'estimate') are a labeled fallback, never summed with these (#179).
     *
     * Why this is better than the per-tool estimate:
     *   1. Real provider-reported cost (not our heuristic $/1M-token table).
     *   2. Includes cache hit/miss breakdown (the heuristic can't see this).
     *   3. Includes reasoning tokens (o1/claude-thinking-style chains).
     *   4. Covers ALL costs, not just tool calls (greetings, questions,
     *      plan.md writes — all get a step-end event).
     */
    "event": async (input: { event: any }) => {
      try {
        const evt = input.event;
        if (!evt || typeof evt !== "object") return;

        const evtType = evt.type || (evt as any).properties?.type;
        let part: any = null;

        if (evtType === "message.part.updated") {
          // ── v1 vocabulary: the part rides the event ────────────────────
          part = evt.part || (evt as any).properties?.part;
          // Issue #25: record the calling agent before the step-finish filter.
          const evtInfo0 = (evt as any).properties?.info ?? evt.info ?? null;
          if (part?.type === "tool") rememberCallAgent(part.callID, evtInfo0?.agent);
          // RLM P2 (BATCH 13): fold-back capture — the latest assistant text
          // for a demigod's in-flight work becomes the dispatch's
          // findings_summary at finalize (sliced ≤2000 chars on the outcome
          // event). evtInfo.agent is the producing agent; last write wins.
          if (part?.type === "text" && typeof part.text === "string" && part.text) {
            recordDispatchFinding(String(evtInfo0?.agent ?? ""), part.text);
          }
          if (!part || part.type !== "step-finish") return;
        } else {
          // ── v2 vocabulary: session.step.ended (#180) ────────────────────
          if (evtType !== "session.step.ended" && evtType !== "session.step_ended" && evtType !== "step.ended") {
            return;
          }
          const d = (evt as any).data ?? (evt as any).properties?.data ?? evt;
          if (!d || typeof d !== "object") return;
          part = {
            type: "step-finish",
            cost: d.cost,
            tokens: d.tokens,
            sessionID: d.sessionID ?? null,
            messageID: d.assistantMessageID ?? d.messageID ?? null,
            agent: typeof d.agent === "string" ? d.agent : null,
          };
        }

        const tokens = part.tokens;
        const cost = typeof part.cost === "number" ? part.cost : 0;
        if (!tokens || typeof cost !== "number") return;

        // Authoritative attribution: the step-finish belongs to the message
        // whose agent produced it. The event payload carries the Message in
        // `properties.info` (the tracker alone is NOT enough — a god's chat
        // response with no tool calls never fires tool.execute.before, so
        // `state.godId` stays null and the event would be misattributed to
        // "system", leaving the Cost dashboard at zeros).
        const state = getActiveAgent();
        const evtInfo = evt.properties?.info ?? evt.info ?? null;
        const agentHint = evtInfo?.agent ?? part.agent ?? null;
        let godId = resolveGodForStepFinish(agentHint, state, demigodGodMap);

        // Fallback: the event didn't carry message info — ask the server for
        // the message that owns this step-finish part (same data as
        // `properties.info`, via the SDK client). Only queried when the
        // cheap paths already failed.
        if (godId === "system" && part.sessionID && part.messageID) {
          try {
            const res = await client.session.messages({ path: { id: part.sessionID } });
            // Cast — the SDK types Message as a union; only AssistantMessage
            // carries `.agent`, which is exactly what we need here.
            const messages: any[] = (res?.data as any) ?? [];
            const msg = messages.find((m: any) => m?.info?.id === part.messageID);
            if (msg?.info?.agent) {
              godId = resolveGodForStepFinish(msg.info.agent, state, demigodGodMap);
            }
          } catch {
            // Non-fatal — keep "system" so the cost still gets recorded
          }
        }
        const model = getGodModel(godId);
        // v0.0.29 — THE MONEY COUNTER. The GO plan is a subscription: the
        // provider reports cost 0 for every step, so `spend_usd` alone kept
        // the dashboard at $0.00 forever even with 194k real tokens. Keep the
        // provider figure in `spend_usd` and add the LIST-PRICE value in its
        // own field — the consumer labels both ("$0 charged · $X list value").
        const listPriceUsd = estimateSpendUsd(model, tokens.input || 0, tokens.output || 0);

        // Write to cost.jsonl. Schema matches tool-execute.after writes
        // + the new fields (reasoning, cache_read, cache_write, provider_cost).
        if (!fs.existsSync(METRICS_DIR)) {
          fs.mkdirSync(METRICS_DIR, { recursive: true });
        }
        const event = {
          ts: new Date().toISOString(),
          god: godId,
          model,
          tool: "_step-finish_",  // sentinel — distinguishes from per-tool writes
          input_tokens: tokens.input || 0,
          output_tokens: tokens.output || 0,
          reasoning_tokens: tokens.reasoning || 0,
          cached_tokens: tokens.cache?.read ?? tokens.cache_read ?? 0,  // cache hits = "cached_tokens" for compat with readRealCosts
          cache_write_tokens: tokens.cache?.write ?? tokens.cache_write ?? 0,
          spend_usd: cost,                        // ← REAL provider cost, never re-estimated
          spend_estimated_usd: listPriceUsd,      // ← list-price value (GO/ZEN subscription: provider cost is 0)
          latency_ms: null,
          success: true,
          source: "sdk-event",                    // ← tag so cost-dashboard can show "live"
          session_id: part.sessionID || null,
          message_id: part.messageID || null,
          project: process.env.OLYMPUS_HOP_LANE === "1" ? (process.env.OLYMPUS_ACTIVE_PROJECT || null) : null,
        };
        fs.appendFileSync(COST_FEED, JSON.stringify(event) + "\n", "utf-8");
      } catch {
        // Non-fatal — the event hook must not throw or it breaks OpenCode.
      }
    },
  };
};

export default OlympusHooksPlugin;
