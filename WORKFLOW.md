# OLYMPUS Workflow

![The workflow](public/diagrams/workflow.svg)


> OLYMPUS v0.1.5 — how a task flows through the 10 gods, 61 demigods, Symphony, the Resonance Index, local retrieval and the VaultBrain. See [AGENTS.md](AGENTS.md) for the full agent roster and [TOKEN-ECONOMY.md](TOKEN-ECONOMY.md) for the cost flow. The v0.1.0 status brief, lane fallback and generation-boundary path is in the section below.

## First run (v0.1.5)

```bash
npm run retrieval:index     # build/refresh the local hybrid index (once)
npm run resonance:index     # rebuild the Symphony Resonance Index (0.2 s)
npm run instincts:audit     # read-only instinct census; quarantine is explicit
```

The retrieval build runs as a background job (`core` skills+knowledge, then
`all`); hibernate pauses between batches. A derived build is compiled only when
no curated build matches, and it never enters the catalog without evidence.
`OLYMPUS_RLM=1` enables the depth-2 recursive envelope (off by default).

## Lean Mode & spend guard (v0.1.28)

1. **Eco is the default.** DeepSeek V4.1 Flash stays on Apollo/backend/
   security/data; Hy4 Flash takes Atlas/Callimachus; GLM-5.3-Flash frontend;
   MiMo V2.6 Flash QA/DevOps. No Kimi/Hy3/Hy4 Preview.
2. **One brake, two truths.** The guard reads the GO console 5h/weekly/monthly
   percentages and a forward USD allowance. `cost-caps.json` `since` means only
   spend after the arm instant counts; the historical month is not charged
   twice. Either line blocks.
3. **Chat, hop and campaign stop at the boundary.** The action route sends no
   provider request when blocked; the walker parks the next hop with
   `budget-guard`; `startDetachedWalk` refuses a GO campaign at the line.
   Local/free lanes bypass the GO windows.
4. **Trials are gradual.** Quality/Ultra/Zen are 15/30/60-minute, project-scoped
   trials. They never raise the caps, auto-revert to Eco, and the project model
   falls back to the global/burn map after expiry.
5. **Preview carries the tab.** Desktop start/stop/restart send the explicit
   project slug; the Bun dialect gets `PORT` (not `-p`); the start card has a
   real button. Creative mode has a safe fallback and an error boundary.
6. **Honest math.** With no local LLM, 8h/day on GO cannot fit the remaining
   allowance. Install a local Ollama/LM Studio model for the bulk of the day,
   or keep GO for final checks only.

## Multi-project isolation (v0.1.27)

One OLYMPUS window can keep several projects open. The contract is:

1. **The tab owns the turn.** The terminal, phone and studio send
   `project: <slug>`; the action route validates it and skips intake. The
   global `active-project.json` is only a legacy fallback when no project was
   sent. Retrieval, status, model lane and the conversation map follow the tab.
2. **Reports are per project.** Cost joins the conversation's `session_id`;
   hop telemetry is read for every project; Benchmarks, Logs and Activity
   accept `?project=` / `?lane=`. Each tab remembers its left pane and right
   tab, so switching back restores the view.
3. **Budget is a gate, not a suggestion.** Budget-only is the default; the
   smart ceiling is MIN(hardware, GO quota). A new campaign above the ceiling
   is refused with the reason; a running campaign is never killed by the
   limit. See `GET /api/olympus/project-limit`.
4. **Idle runtime sleeps.** A per-lane `opencode serve` sleeps after 2 minutes
   of background idleness (10 minutes for the active project, at most 2 warm
   lanes) and respawns on the next hop. A running turn or live walk is never
   cut. Closing a tab hibernates its lane and preview only when no walk owns
   it (`POST /api/olympus/lanes {action:'hibernate', slug}`).
5. **Creative and phone follow the same tabs.** The immersive studio has a
   project strip; the phone lists every open project with status and hops.
6. **Honest boundary.** Data/UI isolation is v0.1.27. A separate OS process
   and cwd per interactive project is v0.1.28; the hop lanes are already
   per-project.

## Task lifecycle

Every user request follows this path:

```
User input
    │
    ▼
Task classifier (heuristic, < 1ms)
    │  detects: domain, complexity, stack, needsPlanning
    │  outputs: TaskClassification JSON
    │
    ▼
/api/olympus/action (spawns `opencode run --agent apollo`)
    │  sets OLYMPUS_TASK_CLASSIFICATION env var
    │
    ▼
olympus-dynamic-context plugin
    │  rewrites system prompt:
    │    - Hot tier (mastered skills, always loaded)
    │    - Warm tier (stack-relevant, capped at 20)
    │    - Cold tier (not loaded — lazy via skill index)
    │    - God's MCP allowlist
    │    - Stack-relevant reference docs
    │    - Token budget by complexity
    │
    ▼
olympus-router chat.params hook
    │  1. Instinct gate — scope-aware; a quick circuit is a HINT, a
    │     SHORT-CIRCUIT needs proof + confidence ≥ 0.85 + the right scope.
    │     One in ten would-be short-circuits is forced to deliberate again.
    │  2. Skill index search — top-3 cold-skill hints (TF-IDF).
    │  3. Resonance Index — Jaccard ≥ 0.4 over 609 task signatures;
    │     a quick circuit needs 3+ samples and 0.85+ Laplace coherence.
    │  4. Retrieval Bus — top-4 cited local context (FTS5 + 768d + RRF).
    │
    ▼
Apollo deliberates (or short-circuits)
    │  decomposes task into DAG of sub-problems
    │  defines acceptance criteria per node
    │  hands execution DAG to Atlas
    │
    ▼
Apollo hands DAG to Atlas via Symphony
    │  olympus-dispatch({ godId: 'atlas', task: 'exec DAG', dag, acceptanceCriteria })
    │  → composes VibrationalSignature
    │  → logs to live.jsonl + arsenal-resonance.jsonl
    │  → registers open dispatch with dispatch-tracker
    │
    ▼
Atlas orchestrates execution waves
    │  dispatches independent sub-tasks concurrently
    │  serializes only where dependencies force it
    │  tracks progress, detects failures
    │  reports back to Apollo after each wave
    │
    ▼
Specialist gods dispatch to demigods (parallel waves)
    │  each demigod's MCP calls gated by:
    │    - permission.ask hook (god MCP allowlist + tier check via mcp-tiers.ts)
    │    - mcp-gate.ts (mcp-state.json toggle + API key check)
    │  each demigod uses the same hot/warm/cold tier system
    │  human-in-the-loop review tools:
    │    - olympus-design-review (Athena: design-system candidates)
    │    - olympus-integration-review (Hermes: integration approach candidates)
    │    - olympus-deploy-review (Prometheus: deployment strategy candidates)
    │
    ▼
tool.execute.after hook captures everything
    │  attributes tool calls to open dispatch
    │  logs tokens, duration, outcome to live.jsonl + cost.jsonl
    │
    ▼
Dispatch finalization (when active agent changes)
    │  finalizeDispatch() logs outcome
    │  logs to arsenal-resonance.jsonl (feedback loop)
    │  if short-circuited: reward/penalize instinct confidence
    │
    ▼
Callimachus heartbeat (on session.idle)
    │  7-stage brain maintenance:
    │    observe → distill → inject → prune → compact → evolve → stocktake
    │  promotes high-confidence empirical instincts to seed
    │  detects cross-god patterns → creates quick-circuits
```

---

## Complexity routing

The task classifier routes based on complexity:

| Complexity | Token budget | Path |
|------------|-------------|------|
| **trivial** | 5K | Fast-path: Apollo answers in ≤ 30 tokens. No dispatch. |
| **simple** | 30K | Apollo handles directly or dispatches one demigod. |
| **moderate** | 80K | Apollo dispatches to one specialist god. |
| **complex** | 150K | Apollo dispatches to multiple gods in parallel waves. |
| **architectural** | 150K | Apollo runs spec interview first, then dispatches. |

---

## Short-circuit flow

When an instinct matches with confidence ≥ 0.85:

1. The god calls `olympus-dispatch` with `shortCircuit: true, instinctId: <id>`.
2. The dispatch tool composes the VibrationalSignature and dispatches directly.
3. The `olympus-shortcircuit` tool logs the short-circuit to the activity feed.
4. The instinct's `samples` count is incremented.
5. When the dispatch finalizes:
   - **Success** → `successes++`, confidence rewarded
   - **Failure** → `failures++`, confidence penalized by 0.3

1-in-10 short-circuits are **verification samples** — forced to re-deliberate. If re-deliberation picks a different approach AND it succeeds, the instinct's confidence is penalized (keeps patterns fresh).

---

## Symphony dispatch flow

```
God calls olympus-dispatch
    │
    ▼
Compose VibrationalSignature
    │  protocol: "symphony/1.0"
    │  composer: godId
    │  intentVector: { intentType, semanticTokens, dimensions }
    │  constraintMatrix: { hard, soft, scope }
    │  successCriteria: [{ predicate, type }]
    │  targetOrchestra: [demigod]
    │  broadcastMode: "single" | "parallel"
    │
    ▼
Broadcast to demigod(s)
    │  Conductor calls dispatchFn for each target
    │  dispatchFn wraps signature → invokes demigod
    │
    ▼
Demigod executes, returns HarmonicPattern
    │  outcomes: [{ predicateKind, target, status, evidence }]
    │  artifacts: [{ kind, location, summary }]
    │  tokensConsumed, durationMs, confidence
    │
    ▼
Conductor fuses harmonics (if parallel broadcast)
    │  consensus: { fusedOutcomes, fusedAt, coherence }
    │
    ▼
Choir decodes for the user
    │  produces polished user-facing response
    │  fallback: if coherence < baseline, use textual reconstruction
    │
    ▼
Vault Brain captures everything
    │  registry.jsonl — signature + harmonic + consensus
    │  templates.json — learned shorthand (promoted by tuner)
    │  metrics.json — aggregate counters
```

---

## Background maintenance

Callimachus runs on `session.idle` (when the user hasn't typed for a configurable interval). The 7-stage loop:

1. **Observe** — scan activity feed for new dispatch outcomes
2. **Distill** — extract patterns from successful dispatch chains
3. **Inject** — promote high-confidence empirical instincts to seed
4. **Prune** — archive stale instincts (low confidence, old `last_used`)
5. **Compact** — merge duplicate instincts
6. **Evolve** — update mastered-skills profiles if new skills emerged
7. **Stocktake** — write brain health metrics

The heartbeat is lockfile-protected (only one instance runs at a time). Use the **Compact Brain** button in the status bar for on-demand deep cleanup.

## The workspace lane (#99)

Interactive terminal sessions run their `opencode serve` **inside the workspace lane** — never inside the OLYMPUS repo. Resolution order:

1. `OLYMPUS_WORKSPACE` env — the explicit operator override, used verbatim;
2. default: `~/.local/share/olympus/workspace`.

The lane is bootstrapped with the UAT-kit's proven shape (`reports/uat-r1/SPAWN-INVOCATION.sh`): `.opencode` symlinked to the repo's overlay, `opencode.json` + `opencode.demigods.json` copied from the repo (created-if-missing; refresh semantics belong to the #78 drift-detector class). A workspace path pointing inside the OLYMPUS root falls back to the default — projects never silently land in the working tree. On the first cold start that creates the lane, the terminal shows a one-time notice (the ask seam); override it any time via `OLYMPUS_WORKSPACE`. The serve's spawn env also carries `OLYMPUS_ROOT_SESSION=1` (#95) — the app-spawned serve IS the root session, so the Part-3 heartbeat trio registers without any manual export.

---

## Multi-project tabs (v0.1.25)

The workspace bar (`project-tabs.tsx`) keeps **one mounted terminal per open
project**. Each tab owns its OpenCode conversation id
(`olympus-active-conversation:<slug>`), transcript and prompt queue, so two
projects never share a context. A background terminal keeps its event stream
and local Parthenon alive; only the visible tab writes the global activity
feed and the god highlight. Tabs persist in localStorage, survive a restart,
switch with Alt+1…9, and a working tab asks before closing. Each tab's
**Parthenon** is scoped to that project: the tasks poll sends its `lane`, the
Atlas warden poll sends its `slug`, and both pause while the tab is hidden and
refetch immediately on activation (stale data for a frame, never a blank deck).

Project identity is the **folder name**: `name === slug`, always. The vault
note, the tab, the switcher, the editor bridge and the preview show `aime`,
never an `AIME` alias. The list/read/create/update paths enforce it
(`project-context.ts`).

**Honest limit:** OLYMPUS runs one warm `opencode serve` process. The sessions
are isolated per conversation, but the process and its default cwd are shared;
the `[OLYMPUS-PROJECT <slug>]` pin and absolute project paths keep artifacts in
the project lane. A per-project server (process-level cwd isolation) is a
future step, not claimed here.

## v0.0.91 — design-first, quick edit, night shift

The release adds three lanes that share one rule: **the user's decision is an
artifact, and the machine reads it**.

### 1. The design contract (before the plan)

A refactor/rescue lane starts with a page inventory and a decision ledger, not
a plan:

```
intake → page map (src/app/**/page.tsx)
       → Apollo/Athena interview (purpose, keep, change, tokens, signature)
       → PROJECT-CONTRACT.md + design-contract.json
       → P0 decisions resolved ──► plan allowed
       └─ P0 unknown / pending ──► walk REFUSED (design-contract-incomplete)
```

`design-contract.json` carries `pages[]`, `tokens`, `unknowns[]`, `stops[]`
and `signature[]`. A design stop has `requiresUserApproval: true`; before that
hop spends a token the walker validates `design-approval.json` against the
current `contractHash` + `reviewHash`. The approval is only valid at review
**overall ≥ 7**; a 4.9 cannot be clicked away.

The Studio lives in Athena's chat (`design` button): **style**, **builds**,
**contract** and **review**. ArtCraft keeps apps + references only.

### 2. Quick Edit (the 60-second lane)

A mark or a one-line request that changes ≤3 files / ≤200 lines does not
become a hop:

```
mark → one bounded Athena turn → sha256 snapshot diff
     → typecheck + lint → preview reload
     → success: "quick edit · N files · N lines" + undo
     → too large / verify failed: restore snapshot, name the reason
```

The backup lives in `/tmp/opencode/quick-edit/<lane>-<ts>/`; `undo` restores
the exact snapshot. The mark bar has a `quick` toggle (default off = plan
first). The endpoint is `POST /api/olympus/quick-edit`.

Quick Edit is the small-change lane. A **batch of marks** from the large
preview window takes the durable path: `POST /api/olympus/marks/send` writes
the batch to the god's inbox and returns an `inboxId` immediately; the turn
runs in the background with a **20-minute** budget. `GET /api/olympus/marks/plan`
returns `pending|running|done|failed` plus the plan, `GET /api/olympus/marks/latest`
restores the last batch for the project, and `POST /api/olympus/marks/retry`
re-queues a failed or interrupted batch. A batch still `running` under a
previous app process boot is reported failed (and is retryable) as soon as
the new process reads it; a live turn that overruns its budget becomes
retryable one minute later. Closing the window never loses the marks or the
plan. If the preview is slow or unreachable, the god is told to plan from the
marks and the project source instead of waiting on the page.

### 3. The night shift (headless, outside the app cgroup)

```
npm run campaign:night-shift -- --slug <slug> --hours 8 --max-hops 100 --headless
```

`scripts/night-shift.ts` relaunches through `systemd-run --user
--unit=olympus-night-<slug>`, so closing the Electron app does not kill the
walk. It enforces the wall-clock deadline and the hop cap, restarts only
retryable parks (`tool-budget`, `verify-failed`, `timeout`, `transport`,
`script`), stops on provider/auth/model/unknown, and writes a morning letter
at `~/.olympus/night-shift/<slug>/morning-report.md` with the six release
gates and `SHIPPABLE` / `NOT SHIPPABLE — N gates open`.

It refuses a lane with a live walk (the lane lock is the truth). The Parthenon
has the same control in one tap (`night shift · 8h / stop`).

### 4. The ETA is a band, not a promise

`src/lib/eta.ts` keeps the critical-path shape and adds the two facts the old
projection ignored: the **park rate** and the **design-gate loop**. The
Parthenon shows `p50 1h26 · p90 3h04 · 28% park · high`; the tooltip carries
the basis. A parked walk shows `PAUSED`, never an ETA.

---

## v0.0.97 — the GO console anchor

Frames → OpenCode (the logged-in GO console) is the account truth. Every 30s
`FrameView` executes `document.body.innerText` in that webview, parses the
three windows (monthly, rolling / 5-hour, weekly) plus reset times, and posts
the anchor. The burn panel follows the `olympus:go-console-synced` event.

The walk resolves the lane per hop (lane override → burn roster → configured
god model), then the guard. Since v0.1.25 the burn roster is policy-aware: a
fresh 5h window opens on daily/top lanes and only execution steps down; Apollo
and Atlas keep their planning lanes. The hop variant (Settings → Optimization;
`standard`/`low`) is read at the same hop boundary, and `OLYMPUS_HOP_VARIANT`
still overrides it. A **fresh** anchor at 100% rolling parks the hop
before dispatch (`provider quota hit — GO resumes <time>`); a stale anchor
(>5 min) is not a quota claim and never blocks a hop, but it freezes burn
upgrades. Burn/Pace are disabled in the panel at a quota hit; Off/Reserve
remain available.

The chat pins the session model to the current god on every message, so a turn
for Athena cannot leave Apollo on the Athena lane. The exact unverified lane
`opencode-go/qwen3.7-plus` maps to `opencode-go/deepseek-v4.1-flash`.

## v0.0.98 — the walk that waits, recovers and reports

The walk's failure vocabulary now separates a temporary quota (`provider-quota`
→ wait for the console reset) from a terminal auth/route problem (stop and ask).
A blocked gate is not a park: the state's `parks` map keeps every hop's last
failure, and the post-run/warden recover the quarantined dependencies, then
resume with `retryHopIds`. The report is deterministic, always written, and
posted to Apollo's inbox; the terminal polls the campaign entries.

Hibernation writes the night plan, opts the active lane in and starts the
detached supervisor. The warden respects `waitingUntil` for a quota reset and
treats an active plan as opt-in.

The new Logs workspace (left nav) shows hops, walks, models and economy with
full detail. The terminal header's usage meter shows the 5h window by default;
the button cycles weekly/monthly. Both read the console anchor, not the ledger.

## v0.0.99 — hygiene total

`npm run hygiene` runs tsc, lint, docs:check, repo:privacy, the suite manifest
and audit-high; `npm run hygiene -- --battery` adds the 55 hermetic suites.
HYGIENE.md is the contract: every gate has a measured bar, and every remaining
limit is named. The 0.0.98 preview releases are retired (tags kept).

### Live preview + phone (v0.0.99)

The preview loads the REAL origin (127.0.0.1 or the LAN host) in an Electron
`<webview>` / browser iframe, so the project's cookies and localStorage are
shared — the `127.0.0.2` alias is retired. The hop SSE replay is ignored until
`stream_ready`; a landed part is offered ("part ready · refresh") and
auto-follow waits 15s of idle. Device presets, fullscreen and a wrapping
toolbar cover phone/tablet/PC; an HTTPS shell states the mixed-content limit.
The phone sends `x-olympus-language`, merges the god's `text` parts instead of
letting a log replace them, streams the reply, stops on demand, primes audio
on the first gesture, runs performance mode on low-end hardware, shows the
preview with reload/mark, and its pairing card reads a live heartbeat while a
server-lifetime supervisor keeps the desired tunnel up.

## v0.0.98-17 — the generation boundary is automatic

A staged `dispatch-plan.next.json` is applied at the walk boundary before the
plan is read, once no live lock exists (and after a live planning turn
settles). Gen 46 → gen 47 now starts by itself; the UI Apply button remains
for an explicit early apply. The new plan is frozen, the old state is
validated by hop hash, and the walk continues on the new generation.

## v0.0.98-16 — Portfolio

Logs → Portfolio reads every project lane once: profile, status, progress,
first-green (proxy), done time, park rate, tokens and last signal, plus the
portfolio totals. The two-project Spike/Demo drill proves the profile
boundary and the metrics without a model token.

## v0.0.98-15 — delivery profiles

Spike/Demo/Base/Complete are selectable in the project profile card. Each
carries a max hop/verification count, budget, design score and DoD. The walker
reads the lane profile at the boundary and refuses an over-profile plan before
any token; the profile sets the campaign budget, while a hibernation plan
remains the explicit ceiling.

## v0.0.98-14 — Recovery Log + real errors

Logs → Recovery renders every recovery row (lane, hop, class, kind, action,
budget, next lane, message). Logs → Errors filters Chromium preload/CSP/
GitHub-stats noise and shows the real error with its stack. The underlying
recovery/error files stay the evidence; the UI is the read model.

## v0.0.98-13 — plan health

The Logs Plan tab names plan size, pending hops, verification count, tight
tool budgets and oversized prompts before the walk. Apply plan is disabled
while a walk holds the lane (`liveWalk`), and the refusal is inline. The guards
are advisory; the delivery profiles in 0.0.98-15 will enforce the chosen one.

## v0.0.98-12 — slow is not dead, OpenCode 2.4.1

A ceiling-kill with recent output marks the lane **slow**, not dead; the
provider panel separates slow from dead and the timeout still tries one
alternate lane. The vendored CLI/plugin is **OpenCode 2.4.1**, approved by the
isolated conformance gate.

## v0.0.98-11 — boot truth

A busy TCP port is attached, never duplicated: the watchdog probes the socket
first and single-flights its work. The detached `opencode serve` is killed by
process group, so its MCP children die with it; a boot reaper clears old
ppid-1 orphans. Electron writes `~/.olympus/boot-health.json`, the API reads
it with live probes, and the Logs **Boot Health** tab shows the process truth.

## v0.0.98-10 — verification hops are one class

`qa-*`, `gate-*` and `design-gate` share `isVerificationHop`: QA 16 calls/12
min, gate 20/18 min, design gate 24/20 min. A failed gate gets an upstream
fix (from the evidence) or a deterministic harness + JSON judge; two cycles,
then BLOCKED with evidence. A blocked hop notifies once per generation; the
walker keeps the state current. A tool-budget park is a narrowed 28-call retry
focused on the missing artifact, never a blind budget increase.

The release line was reset: the 98-9 preview releases are retired (tags kept),
`v0.0.98` is the base, and the next releases are `v0.0.98-10` … `v0.0.98-17`
(displayed as 98.2 … 98.9). Repository hygiene is part of the release: PRs
triaged, branches down to `main`/`dev`, `suites:manifest` current.

## v0.0.98-9.1 — the loop breaker

A deterministic failure is counted per lane + plan generation + hop. The
second one blocks the hop (`.olympus-loop-guard.json`); the warden and the
post-run refuse to auto-resume it, and the digest names it. A new plan
generation is the reset. `opts.unattended` is the night-shift permission; an
expired hibernation window or a stale supervisor flag is not.

A QA gate is never blind-retried: `verify-failed` schedules one upstream fix
hop built from the evidence (then the QA re-runs as a judge), and
`tool-budget` schedules a deterministic harness + JSON judge. The cap is two
cycles; the third failure blocks. QA hops are clamped to 16 tool calls and a
12-minute ceiling, and lint is baseline-aware.

## v0.0.98-9 — the plan archive and the tool ledger

When a plan generation is replaced, `freezePlan`/`applyNextPlan` archive it
under `.olympus-plan-archive/`; the Logs detail resolves the old hop's
prompt/artifacts/checks from the archive. Each settled telemetry row also
carries the hop definition and a tool-call summary, so future rows survive a
rewrite. Old hops without a session id get a `~` window cost from the ledger.

Callimachus's card reads `/api/olympus/callimachus/status` (last run, next
window, reference docs) and `curar agora` posts the 7-stage heartbeat. The
learning rows animate on a fresh poll; the detail box is the shared
`LearningDetailModal`.

## Multi-project isolation (v0.1.40)

- **One context per project.** `src/lib/session-map.ts` keeps
  `~/.olympus/sessions/<slug>.json`, merges on save under a cross-process lock
  and writes atomically. `getOrCreateSession(conversationId, project)` refuses
  a record owned by another project; a 404 after a serve respawn recreates the
  session instead of posting into a corpse.
- **One-time duplicate audit.** The terminal scans every
  `olympus-active-conversation:<slug>` key, keeps the id for the active tab,
  rotates the duplicates and marks `olympus-conversation-repair-v2`.
- **Project-scoped reset.** The Context Indicator's "new session" forgets only
  this project's conversation and keeps the shared warm serve alive. The old
  whole-serve reset remains as `hard: true` for an explicit admin action.
- **Capacity mode.** `multi-project.json` defaults to manual: 4 walks,
  4 previews, 8 tabs, `quotaBlocks: false`. `auto` restores the 2/1 policy.
  The supervisor enforces the ceiling only in auto mode; quota is a warning in
  manual. The Parthenon card shows the slots and the manual toggle.
- **Preview readiness.** The surface mounts only when the probe answers; a
  `did-fail-load` sets a failed flag and `did-stop-loading` cannot clear it.
  The manager cap is 4 previews (1.5 GB heap each); the app scope max is 8G.
- **Hop context.** Every hop prompt includes the project brief and points at
  `project.md`, `.olympus-context.json` and `plan.md`; cross-project chat is
  never imported.

## Host containment (v0.1.39)

- **Cleanup command.** `olympus cleanup` keeps the v0.1.38 owned-tree rules;
  `--tests` stops Playwright/Chromium/test-spawned `next dev`, `--mcp` stops
  MCP fleets outside this session/app root, `--files` prunes old logs/temp and
  dead pid files, and `--deep` is all three. `--include-cli` stops OTHER
  OpenCode trees; the caller's ancestors and the app serve are always
  protected. Always start with `--dry-run`.
- **One test lane.** `olympus run --lane test -- <command>` acquires the
  cross-process lock, runs inside `olympus-tests.slice` (3G/4G/1G) and
  releases on exit. The `permission.ask` hook refuses a second concurrent test
  command from any session; the same command retry is re-entrant.
- **CLI scope.** `olympus opencode` runs in `olympus-cli.slice` (3G/4G/1G)
  instead of inheriting the terminal's unlimited `MemoryMax`.
- **App scope.** The launcher defaults to 4G high / 6G max / 1G swap and all
  scopes request `ManagedOOMMemoryPressure=auto` at 60%. `OLYMPUS_MEMORY_SCOPE=off`
  restores a direct launch.
- **Flight recorder.** `~/.olympus/perf/host.jsonl` gets one line every 15s
  (memory, swap, load, cgroup usage, top RSS); it rotates at 8 MB.
  `OLYMPUS_HOST_GUARD=off` disables it.
- **Scoped relaunch.** `OLYMPUS_SCOPED=1` (set by the launcher) sends GPU /
  renderer crash relaunches back through `systemd-run` with the same slice and
  limits, so a crash loop cannot escape the cgroup.

## Performance hardening (v0.1.38)

- **Boot.** The default left pane is the God Intelligence dashboard. The 3D
  brain mounts only when selected (and is bounded in software mode); the
  terminal/panels keep their lazy chunks. The brain graph and resource census
  are cached/async, so the shell paints before the data.
- **One serve.** The app chat serve owns `3777`; a probe timeout is treated as
  "busy", not "dead". A foreign listener on 3777 is named in the error instead
  of being bypassed on 3778. `OLYMPUS_OPENCODE_PORT` remains the explicit
  override.
- **Hibernate.** The route waits for active turns, stops every idle managed
  preview, stops the app chat/MCP **tree** (serve + every descendant), reaps
  orphan MCPs, and returns the measured `freedMb`. A preview is kept only when
  a hop is actively in flight. Wake restores only the active project; the
  others stay stopped until opened. The HUD/notification shows the reclaim.
- **Preview budget.** At most 2 managed previews (`OLYMPUS_MAX_PREVIEWS`), the
  oldest inactive evicted, the active project protected; each preview runs
  with `--max-old-space-size=2048` (`OLYMPUS_PREVIEW_HEAP_MB`).
- **Host guard.** `bin/olympus.js` launches the app inside a systemd user scope
  (`MemoryHigh=6G`, `MemoryMax=8G`, `MemorySwapMax=2G`; override with
  `OLYMPUS_MEMORY_HIGH/MAX/SWAP_MAX`). `OLYMPUS_MEMORY_SCOPE=off` disables it;
  a host without cgroup delegation falls back to a direct launch.
- **GPU.** Hardware acceleration is the default. The software fallback marker
  expires after 24h, 5 launches or a version change; `--reset-gpu` retries
  immediately.
- **Cleanup on quit.** `quit-cleanup` stops walkers, lane servers, previews,
  the chat/MCP tree, and reaps owned leftovers. `scripts/olympus-cleanup.mjs
  --boot` runs before the next attach and now includes MCP processes, with the
  foreign-CLI ancestor guard.

## Branches and channels — main is the line

`main` is the only long-lived branch. Every release is a tag on `main`; the
GitHub Release body is the notes. There is **no `dev` branch**: the optional
preview is a **tag** selected in Settings → Version (stable vs development),
and the stable manifest (`public/stable.json`) is written only by a green
battery. The old `dev` branch was 0 commits ahead of main and was retired in
v0.1.37 — its checkout was 177 commits behind.

## Release ritual — the tag IS the release notes

Every version follows the same order; no step is optional.

1. **Docs first.** Update the living docs in the same change that ships the
   behavior: `TOKEN-ECONOMY.md` and `WORKFLOW.md` always; `README.md`,
   `ARCHITECTURE.md`, `MCP.md`, `MODEL-STRATEGIES.md`, `AGENTS.md` and any
   other `.md` the change touched.
2. **Gate.** `npm run battery` green, `npx tsc --noEmit` clean, `npm run lint`
   clean, `npm run repo:privacy` clean, `npm run security:audit` with no high.
3. **Build.** Stop the dev app first (it owns `.next`); `npm run build`
   (Next standalone + Electron compile) and, for a release, `npm run build:linux`
   (AppImage/deb). `npm run verify:standalone` must pass.
4. **Tag.** `git tag -a vX.Y.Z -m "OLYMPUS vX.Y.Z"` on the release commit and
   push the tag.
5. **Release body.** Publish the notes as the GitHub Release body for that tag:
   `gh release create vX.Y.Z --title "OLYMPUS vX.Y.Z" --notes-file /tmp/notes.md`
   (or `gh release edit vX.Y.Z --notes-file /tmp/notes.md`).
   **Never commit `release-notes-vX.md` to the repository** — `repo:privacy`
   fails if one appears.
6. **Verify the surface.** `gh release view vX.Y.Z` shows the body; the tag
   points at the release commit; `npm run doctor` is green.
7. **Live docs.** If the release changed token economics, update
   `TOKEN-ECONOMY.md` **before** the tag; a number without a measurement is
   not published.
