# OLYMPUS Token Economy

![Token economy](public/diagrams/token-economy.svg)

> **v0.0.72 — measured reality.** This page used to sell a 97% input
> reduction. The instinct gate measured **0 short-circuits in 4,754
> evaluations** (the living guide), so that reduction is **not happening** and the
> claim is retired. What follows separates what is **measured** from what is
> **design intent**, and gives the command that re-measures each number.
>
> The rule of this file: a number without a source is not a number.

## 0. v0.1.28 Lean Mode & spend guard

The default is now **Eco**, and the brake is one policy across chat, hops and
campaigns:

| Surface | Rule |
|---|---|
| Default map | DeepSeek V4.1 Flash (Apollo/backend/security/data), Hy4 Flash (Atlas/Callimachus), GLM-5.3-Flash (frontend), MiMo V2.6 Flash (QA/DevOps). No Kimi/Hy3/Hy4 Preview. |
| Strategy caps | `go-eco` declares **$2/5h · $10/week · $40/month** list value. |
| Forward allowance | `cost-caps.json` with `since`: only spend after the arm instant counts. A user already at 77% sets the remaining budget without the historical month tripping it. |
| Provider truth | The guard combines the GO console 5h/weekly/monthly percentages with the forward USD caps; **either** line blocks. A stale anchor warns; `spend-guard.json` carries the hard percentages (85/75/40 by default). |
| Chat | The action route checks the guard before a turn; a blocked turn gets an SSE error and sends no provider request. Local/free lanes bypass. |
| Hop/campaign | `startDetachedWalk` refuses a GO campaign at the line; the walker checks before every hop and parks with `budget-guard` at the boundary. Existing hops finish; nothing is cut mid-turn. |
| Trial | Quality/Ultra/Zen are time-boxed (15/30/60 min), project-scoped, never raise the caps, and auto-revert to Eco. |
| Daily view | Settings shows provider month/week/5h, the forward caps, the daily allowance (`remaining / days-left`) and the exact blocked reason. |

The current machine has **no local LLM endpoint**. Eight hours/day on GO cannot
fit the remaining allowance; the honest path is a local Ollama/LM Studio model
for the bulk of the day and GO only for the final review, or a much smaller
daily GO budget. The guard does not pretend otherwise.

## 0. v0.1.27 project isolation & budget guard

A multi-project OLYMPUS must not spend the whole account on one tab, and a
report must never mix two projects:

| Surface | Rule |
|---|---|
| Prompt routing | The tab's project is explicit (`body.project`); the server never falls back to the global pointer for a project turn. |
| Cost report | `cost.jsonl` rows carry `project` for hop lanes; chat rows join `session_id` → `opencode-sessions.json` → project. `?project=` filters the panel. |
| Hop telemetry | Every project's `.olympus-hop-telemetry.jsonl` is read; the old active-project-only read hid the background campaign's spend. |
| Budget guard | Budget mode by default: `local`, `go-eco` and `go-balanced` pass; Quality, Ultra and Zen require an explicit unlock (`~/.olympus/budget-guard.json`). This machine sets `allowBalanced: false` (Eco-only); re-enable Balanced in Settings when you want it. `apply-strategy` and project strategies enforce it. |
| Project ceiling | `MIN(hardware, GO quota)`: cores, total/free RAM and load on one side; 5h / weekly / monthly windows on the other. Only NEW campaigns are refused; running campaigns resume. |
| Lane lifecycle | A per-lane `opencode serve` sleeps after 2 min of background idleness (10 min active project, max 2 warm lanes) and wakes on demand. A running turn or live walk is never cut. |
| Idle preview | A background project's preview stops after 15 min without user activity; the active project is kept. |

The honest gap: v0.1.27 isolates **data and UI**, not the OS process. Each
project already has its own hop-lane `opencode serve`; the interactive chat
still shares one warm serve with per-conversation sessions. A process/cwd
boundary per project is the v0.1.28 slice.

## 0. v0.1.3 retrieval budget

The local hybrid index is **input-bounded and local**:

| Surface | Budget |
|---|---|
| Hop retrieval block | top 4 hits, ≤1,600 chars (~400 tokens) |
| Planner retrieval block | top 4 hits, ≤1,600 chars |
| Media RAG (existing) | ≤4 assets, ≤600 chars |
| Instinct prior context | ≤2 blocks |
| Context7 cache doc | ≤12,000 chars stored; retrieval snippet ≤420 chars |
| Hybrid query | 1 local embedding (~150 ms warm) + FTS5; no model call |
| Full index | 1,032 chunks / 14.3 MB; content-hash incremental |

The index itself costs **0 provider tokens**; it runs on local Ollama. The
only model cost is unchanged: the god's turn. If retrieval adds tokens
without a measured outcome gain, revert to FTS-only (`dense:false` or the
`OLYMPUS_RETRIEVAL` flag).


## 0.1 v0.1.4 recursive and resonance budgets

| Surface | Budget |
|---|---|
| RLM envelope | depth ≤ 2 · ≤ 4 children per parent · child budgets ≤ parent · `OLYMPUS_RLM=1` |
| RLM prompt block | goal + parent artifacts + slice, ≤ ~600 chars |
| Resonance query | 0 model tokens; 609 signatures in a local SQLite file |
| Resonance quick circuit | 3+ samples and 0.85+ Laplace coherence; fixtures never gate |
| Derived build | validated locally; no model call; promotion needs 5 samples at 80%+ |
| Embedding cache | 0 provider tokens; local SQLite; rebuild skips unchanged text |

The resonance layer is a **retrieval shortcut**, not a new model call: when it
fires, the god skips deliberation for a proven task class. When it does not,
the turn is unchanged.

## 1. What is measured (v0.0.72)

### The AIME campaign (read-only, the user's exam)

`npx tsx scripts/cost-audit.ts --lane ~/OLYMPUS-VAULT/02_Projects/aime`

| Metric | Value |
|---|---:|
| Hops in the current campaign | 23 green / 0 parked |
| Tokens in (sum) | 1,009,005 |
| Tokens out (sum) | 74,613 |
| Tokens in p50 / p95 | 52,687 / 69,233 |
| Duration p50 / p95 | 9.1 min / 12.5 min |
| Cache read (ledger) | 914,176 |
| Cache hit | 89.7% |
| Provider invoice | **$0.00** (the GO plan is a subscription) |
| List value (estimate) | **$0.1936** for the campaign, ≈ $0.0084/hop |

**How to read the money.** Three numbers, never one:

- **step cost** — what the provider charged for this step (`spend_usd`);
- **list value** — the catalog price for the same tokens
  (`spend_estimated_usd`, or `priceTokens()` when the ledger row is missing);
- **invoice** — the month's bill. A subscription reports `$0.00` per step and
  still has a quota; the invoice is **unknown** until the provider issues it.

The audit prints `invoice: unknown (subscription reports $0)` whenever the
provider reports zero. That is the honest answer, not a free lunch.

### The MCP surface

- **7 servers** enabled by default (filesystem, memory, git, context7,
  sequential-thinking, olympus-craft, github); `brave-search`, `playwright`,
  `nakkas` and `originkit` are opt-in per lane, never global.
- Measured by `npm run mcp:audit`; the 128-tool budget is enforced in the
  panel.
- Heavy servers (rea 207 tools, grafana 79, comfyui 41) are opt-in. They are
  not loaded, so they cost nothing until enabled.

### Role-aware autoequip (v0.1.38)

The MCP set follows the job, not a global always-on list:

| Lane | MCPs | Why |
|---|---|---|
| Planner (Apollo chat + Apollo hops) | curated seven + `brave-search` when the task needs research | issues/PRs and external evidence without losing the baseline |
| Execution (Atlas/Hephaestus/Persephone) | curated seven | the smallest useful tool surface |
| Design (Athena) | curated seven + `nakkas` + `playwright` | visual work only |
| QA/integration (Dionysus/Hermes) | curated seven + `playwright` | e2e/visual verification only |

The root `opencode.json` no longer enables Playwright or OriginKit by default;
the per-hop manifest enables them for the hop that needs them and is capped at
8 servers. Fewer tools means fewer schemas in the prompt, a faster first token
and less chance of choosing the wrong tool — the planner keeps GitHub/Brave,
the executor does not pay for a browser it will not use.

### Multi-project isolation (v0.1.40)

Token context is per project, not per app. The v0.1.39 global conversation map
held 3 of 40 conversations; a missing entry created a brand-new OpenCode
session on the next turn, so "the other project" ran without context (and six
ids were shared across projects).

- The map is one file per project, with merge-on-save, a cross-process lock and
  atomic writes; a record owned by another project is never reused.
- The terminal audits duplicate per-project ids once and rotates the
  non-owner tabs to clean conversations.
- A project-scoped reset forgets only that project's conversation; the shared
  warm serve stays up, so no other tab's run is aborted.
- Hops receive a bounded project brief, not the chat transcript: generation,
  hops, park, design and pointers to `project.md` / `.olympus-context.json` /
  `plan.md`. Cross-project context is never imported.

### Host containment (v0.1.39)

Token cost is not the only budget: an unbounded test lane can freeze the host
before any model is billed. The 2026-12-08 OOM was two Playwright runs (each
`workers:1`) plus `next dev` in the terminal scope, with `Free swap = 172 kB`.

- **One test lane.** `scripts/lane-lock.mjs` is a cross-process lock (owner +
  command checked, stale pid/TTL reclaimed). The Olympus `permission.ask` hook
  refuses a second concurrent test command; `tool.execute.after` releases it.
- **Cgroups, not hope.** `olympus opencode` runs in `olympus-cli.slice`
  (3G/4G/1G), `olympus run --lane test` in `olympus-tests.slice` (3G/4G/1G),
  the app in `olympus-app.slice` (4G/6G/1G). Every scope sets
  `ManagedOOMMemoryPressure=auto` at 60%, and 4 GB stays reserved for the
  desktop (GNOME/Firefox/WPE).
- **Evidence.** `~/.olympus/perf/host.jsonl` records memory/swap/load, the
  app's cgroup usage and the top RSS processes every 15s (8 MB, rotates).
  A freeze now leaves a local trace instead of only a kernel line.
- **Cleanup.** `olympus cleanup --tests --mcp --files` stops the runaway
  workloads and prunes old logs/temp; `--deep` is all three. The current
  session and the app serve are protected by ancestry, and `--include-cli`
  only touches OTHER sessions.

### The hop runtime

- One hop = one small turn on the god's lane; deterministic verification
  (file-exists / build / lint / mounted / visual) costs **0 LLM tokens**.
- The warm transport (`opencode serve`, one per lane) removes the per-hop cold
  start; the spawn transport is the fallback.
- Tokens are read from the `session_v2` row, not from the ACK. A null token
  row is a **measurement gap**, never a zero.
- A campaign is bounded twice: by **time** (campaign deadline) and, since
  v0.0.72, by **money** (`~/.olympus/cost-caps.json` → 5h / weekly / monthly
  caps, evaluated on the list value). A cap parks the hop by name
  (`cost-cap-5h|weekly|monthly`) instead of retrying.

### Hop runtime economics

An architectural task is not one giant prompt: Apollo writes a DAG of small
hops (≤16k output tokens each), the walker dispatches each hop on its god's
lane, and deterministic verification (file-exists / build / lint / mounted /
visual) costs **0 LLM tokens**. The request shape is deliberately small and
bursty, so it fits **BETWEEN provider peaks** instead of holding one long
expensive stream open.

When a lane is exhausted (quota / 429 / no-route), the hop **PARKS on exhaustion**
with its artifacts and resume point on disk — the campaign never dies with a
pool burst, and the next resume re-runs only the unfinished hop.

## 2. What is design intent (not measured)

These mechanisms exist and are wired, but their savings are **projections**,
not benchmarks. They are tagged `[DESIGN]` and must never be quoted as wins:

| Mechanism | Intent | Status |
|---|---|---|
| Hot/warm/cold skill tiers | load only mastered + stack-relevant skills | `[DESIGN]` — no A/B measurement |
| Instinct short-circuit | skip deliberation at confidence ≥ 0.85 | **measured 0/4,754 — retired** (the living guide) |
| Symphony latent transport | parallel dispatch without extra tokens | `[DESIGN]` — the 70–90% claim was refuted in CAL-1 |
| Caveman compression | terse output per god | `[DESIGN]` — no measured delta |
| MCP allowlist | only the god's MCPs load | `[DESIGN]` — the campaign manifest filters the lane config, the loading win is unmeasured |

The honest summary: **the only measured economy today is the hop shape**
(small turns, deterministic verification, 89.7% cache hit) **and the curated
MCP surface** (39 tools instead of 107). Everything else is a hypothesis with
a test attached.

## 3. The strategies

| Strategy | Money | Speed | When |
|---|---|---|---|
| `local` (Ollama / LM Studio / vLLM / llama.cpp) | **$0** — your hardware | slow, model-dependent | privacy, offline, zero budget |
| `go-ultra` | subscription, highest quota burn | slower, top specialists | hard campaigns, full potential |
| `go-quality` | subscription, higher quota burn | slower, Kimi on code/security | quality-sensitive work |
| `go-eco` (default) | subscription, lowest burn | GLM frontend + MiMo volume | the default; quota-tight days |
| `go-balanced` | subscription (invoice unknown) | p50 ≈ 9 min/hop (measured) | daily work when Eco is too thin |
| `zen-max-quality` / `zen-balanced` / `zen-budget` | PAYG, explicit USD + token caps | model-dependent | proprietary APIs with a hard brake |

The four visible GO tiers are **plan-aware**: `go-plan.json` decides whether the GO
map or the stronger **GO Plus** map is written (`go-quality`/`go-balanced`/
is the same top roster). ZEN ceilings are merged with `cost-caps.json` and the
env caps — the stricter value wins. Custom strategies are editable and may
declare their own monthly USD/token caps.

`npm run apply-strategy <name>` rewrites the 81-agent config. A strategy
switch is **refused while a walk is live** — the old behavior could break a
campaign mid-hop. The Cost table reads the model actually applied in
`opencode.json`; the Settings card shows the active plan and the map that will
run.

## 4. How to verify (the commands)

```bash
# the campaign's economics (tokens, cache, p50/p95, list value, invoice)
npx tsx scripts/cost-audit.ts --lane <project>

# the MCP surface actually enabled
npm run mcp:audit

# the instinct gate's real hit rate
cat ~/OLYMPUS-VAULT/05_Auto_Learning/shortcircuit-log.jsonl | wc -l   # evaluations
# the living guide records the verdict: retired at 0 short-circuits.

# the caps
cat ~/.olympus/cost-caps.json
```

## 5. What would make the design numbers real

1. An A/B run of the same hop with and without the hot/warm/cold tiers.
2. A gate that actually fires (the current tag-similarity × confidence math
   cannot reach 0.85 except on near-identical tags).
3. A Symphony measurement that survives CAL-1's refutation.
4. A month of invoices compared to the list-value estimate.

Until then, this page quotes the measured row and labels the rest.

## 6. v0.0.91 — the honest ETA, the design kit, the 60-second lane

The numbers below are a **snapshot of the AIME lane on 2026-11-08T20:45Z**,
read from `.olympus-hop-telemetry.jsonl` and the tasks sheet. The walk was
still live; re-run the commands for the current row.

| Metric | Measured |
|---|---:|
| Telemetry rows | 559 |
| Completed rows | 400 |
| Parked rows | 159 |
| Park rate | 28.4% |
| Duration mean / p50 / p90 / max | 839s / 731s / 1,579s / 5,115s |
| Tokens in (all rows) | 17,368,177 |
| Tokens out (all rows) | 1,984,646 |
| Campaign hops at the snapshot | 96 / 100 |
| Design review | 7.0 (gate 7) |
| List value (estimated) | $0.94 |
| Tokens per completed hop | 64,035 |
| ETA p50 / p90 | 1h05 / 2h23 |

### The ETA is a band

`src/lib/eta.ts` keeps the v0.0.30 critical-path shape (same-pool hops
serialize; the max across gods is the projection) and adds the two omissions
that made the old “~40m” lie:

```
p50_hop, p90_hop = recent medians by god + hop kind
parkFactor       = 1 + parkRate * 2   (p90 uses * 3)
designFactor     = 1 + max(designParkRate, 0.25) * 2  (design gates only)
eta = criticalPath(hop * parkFactor * designFactor, concurrency)
```

The answer is always the **band + confidence + basis**: `p50 1h26 · p90 3h04 ·
28% park · high`. A parked walk says `PAUSED`, never an ETA. A design gate is
not a normal hop: it carries a higher park factor, and its score is shown as
`design 7.0` next to the ETA.

### The design kit is per hop

The old manifest was the union of every hop's MCP plus the curated baseline —
a 16-server fleet for a review. v0.0.91 derives `buildHopMcpManifest()` per
hop:

- baseline: `filesystem`, `memory`, `context7`, `sequential-thinking`,
  `olympus-craft`;
- design hop (Athena, design/hero/logo/landing/onboarding/motion id, or a
  design skill): `nakkas` + `playwright`, plus `originkit` only when
  `ORIGINKIT_API_KEY` is present;
- the hop's own `mcp`/`mcps` always wins;
- `git` only when the lane is a git repository;
- known-broken servers are excluded.

The walker re-applies the manifest before every dispatch, so a data hop does
not carry the design fleet.

### The 60-second lane

`POST /api/olympus/quick-edit` takes a mark or a one-line instruction, runs
**one bounded Athena turn**, and accepts only a patch of ≤3 files / ≤200
changed lines. It verifies with typecheck + lint, keeps a sha256 snapshot for
deterministic undo, and reloads the preview. A larger patch or a failed verify
restores the snapshot and names the reason. It never creates a hop and never
touches the campaign budget.

### The night shift

`npm run campaign:night-shift -- --slug <slug> --hours 8 --max-hops 100
--headless` runs the supervisor through `systemd-run --user` (outside the
Electron cgroup), enforces the deadline/hop cap, restarts only retryable
parks, and writes a morning letter with the six release gates. It refuses a
lane with a live walk. The current AIME walk predates this mode and is still
inside the app cgroup; do not close the app until it finishes.

### Re-measure

```bash
npx tsx scripts/cost-audit.ts --lane ~/OLYMPUS-VAULT/02_Projects/<project>
curl -s http://127.0.0.1:3737/api/olympus/tasks | jq '.stats'
npx tsx scripts/eta-model.test.mjs
npx tsx scripts/night-shift.test.mjs
```

## 7. v0.0.97 — the console anchor and the quota guard

The GO account percentage is read from the logged-in OpenCode GO console frame
every 30s (`src/lib/go-console-read.ts` → `POST /api/olympus/go-usage/console`).
The console is the source of truth for the three windows; the local ledger only
attributes spend to models between syncs.

- **A stale anchor cannot upgrade.** Anchor age >5 min →
  `blocked:'stale-anchor'`, no roster, no upgrade. Keep Frames → OpenCode open
  (it auto-syncs) or use Sync GO console.
- **Rolling is the immediate ceiling.** ≥65% steps the roster down, ≥80%
  enforces Reserve, and 100% is `blocked:'quota-hit'`: Burn/Pace are disabled
  and the walker parks before dispatch with the console's resume time. No
  request is spent collecting a refusal.
- **Weekly/monthly pressure.** Weekly ≥75/90 and monthly ≥80 step down; a
  projection >100% steps down.
- **The session is pinned per god.** Every chat message pins the session model
  to the current god's model (a burn override wins); the unverified GO
  `qwen3.7-plus` lane maps to `opencode-go/deepseek-v4.1-flash`.

Measured on v0.0.97: the frame synced 46% monthly / 100% rolling / 52% weekly
and the quota guard parked the walk; after the rolling window reset the frame
reported 0% rolling (then 1%) and the guard released. The 30s sync reads a
resolved 120s snapshot or the previous anchor's attribution and **never starts
a cold ledger scan**. Since v0.1.12 the local attribution is a compact
`~/.olympus/go-usage-cache.json` written by an incremental ledger: the current
subscription window is found through the `time_created` index, read in small
rowid batches with a yield between slices, and `cost.jsonl` is read from its
last byte offset. `/go-usage` and `/burn` answer from the compact cache in
milliseconds; the first request only schedules the background pass.

## 7b. v0.1.25 — plan with quality, execute cheap

The monthly percentage is not a daily target. A 5h burst can read as a 900%
month while the account is at 6%; a linear projection from that number would
wrongly force the reserve from the first minute. The policy now:

- **guards the monthly projection only outside the opening window** — the
  first ~10 days of a fresh cycle are judged by the 5h and weekly windows;
- opens a fresh window on **daily/top** lanes and steps down only when the 5h
  window reaches 35% (step 0) or 65% (reserve) / the weekly window 75%;
- keeps **Apollo and Atlas on their planning lanes** in every mode (DeepSeek
  V4.1 Flash and Hy3), so a cheap execution never buys a bad plan;
- keeps the hard guards: stale anchor, rolling 100%, monthly 80%, weekly 90%.

The **hop variant** is the speed lever, not a quality claim: `standard` is the
default; `low` is the measured B5 probe (~83% fewer thinking tokens on the same
prompt) and is persisted in `~/.olympus/hop-variant.json` from Settings. The
walker applies it at the **next hop boundary**; `OLYMPUS_HOP_VARIANT` always
wins. Artifacts, deterministic verification and the tool budget are unchanged.

## 8. v0.0.98 — the wait, the recovery and the flight recorder

A quota window is a **pause**, not a stop. `provider.go-limit` and
`provider.quota` canonicalize to `provider-quota`; the walk reads the console
anchor's rolling reset, waits (capped at 6h), and resumes the same hop. No
request is spent collecting a refusal. A blocked design gate is a derived
state: the state's `parks` map names the real quarantined dependencies, and
the walk retries those — never the gate blindly.

The recovery budget is the night window: 4 recoveries per hop and a
window-derived campaign budget (up to 120 starts), not the old 2/6. Tool
budget recovery rises to 36 (verify 32) with a narrower directive.

The report is deterministic and always written. The digest merges the hop
state with telemetry (AIME 6/10, not 4/10), names the quarantined
dependencies, and is posted to Apollo's inbox; the terminal polls the durable
campaign entries.

The new **Logs** workspace (Visão geral, Hops, Walks, Models, Economy) reads
one cached server slice — never the ledger on the request path — and shows step
cost, list value and `invoice unknown` side by side. The terminal
header's **usage meter** reads only the anchor (5h by default; one button
cycles weekly/monthly), labels a stale anchor and a quota hit, and never
fabricates 0%.

## 19. v0.0.99 — hygiene total

The release gate is six deterministic checks (`npm run hygiene`): typescript,
lint, docs, privacy, suite manifest and audit-high. The hermetic battery is
55/55. HYGIENE.md declares the remaining limits (23 moderate transitive
advisories, the manifest-declared local suites; the 8-hour soak is not claimed) instead of hiding them.

v0.0.99 also removes wasted cycles that looked like lag: the hop-event stream
parses its JSONL once per file-change per process (not once per 800ms per
client), the preview probe only re-renders when a visible field changes, the
phone polls at 10s/20s instead of 6s/12s and bails out on identical state, and
a landed hop offers a refresh instead of force-reloading the preview (no
wasted paint and no lost interaction). The boot gate caps its data wait at
2.5s and preloads the first frames, so a cold browser shell is not held behind
the branded loader.

## 18. v0.0.98-17 — a frozen generation is wasted night

A staged next generation is applied at the walk boundary before the plan is
read, so the night continues on gen 47 instead of parking on gen 46. The
boundary consumes the staged file once; a live planning turn is allowed to
settle so the apply never races a write.

## 17. v0.0.98-16 — the portfolio is a measured comparison

Portfolio reports project-level first-green, done time, hops-to-done, park
rate and tokens from the lane's own telemetry. The two-project Spike/Demo
drill is deterministic (script hops), so the MVP confirmation costs no model
tokens while proving the profile boundary and the dashboard.

## 16. v0.0.98-15 — the profile is the budget

Spike/Demo/Base/Complete turn Plan Health's advisory numbers into a contract:
the profile caps hops, verification hops and campaign minutes, and the walker
refuses an over-profile plan before spending a token. Complete can extend the
attended 60-minute default to 4h; a hibernation window remains the ceiling.

## 15. v0.0.98-14 — recovery and errors are evidence, not console

The recovery ledger and the filtered error log are now readable in the Logs
workspace. A recovery row carries the lane, hop, class, action, tool budget
and next lane; an error row carries the source, version, message and stack.
The benign Chromium/GitHub noise is filtered before it reaches the UI.

## 14. v0.0.98-13 — the plan is priced before the walk

Plan Health flags hops whose declared tool budget is below the work estimate,
plus oversized plans and >6-check prompts. The numbers are advisory, but the
user sees the cost shape before a 51-hop campaign starts. Apply plan waits for
a hop boundary; a live walk cannot be rewritten under its own feet.

## 13. v0.0.98-12 — a slow lane is not a wasted retry

A ceiling-kill with recent output no longer marks the model dead, so the UI
does not demand a manual retry for a lane that was working. The timeout still
tries one alternate lane once; if that fails, the original result is returned
instead of "all lanes dead". OpenCode 2.4.1 is vendored and gate-approved.

## 12. v0.0.98-11 — a dead MCP child is wasted context

The boot path no longer spawns a duplicate Next on a busy port or leaves
`uvx mcp-server-git` children alive after a serve reset. The watchdog is
single-flight, the group kill reaps the tree, and the Boot Health tab shows
the process truth (port, PIDs, respawns, MCP children, error-log size). The
saving is not a token line: it is the removal of a second server and its
orphan fleet from the same machine.

## 11. v0.0.98-10 — the retry is narrower, the log is evidence

A verification hop (`qa-*`, `gate-*`, `design-gate`) has a hard tool/wall
clamp and a repair path; a failed gate no longer burns a night on the same
prompt. A tool-budget park retries with 28 calls and only the missing
artifacts, so the spend is a second focused attempt, not a blind 36-call
exploration. A blocked hop emits one event/decision per generation;
`errors.log` filters 1,784 preload/CSP noise rows and rotates at 10 MB, so the
error surface is evidence rather than a console mirror.

## 10. v0.0.98-9.1 — the loop breaker spends nothing twice

A hop that failed deterministically twice in the same plan generation is
blocked by the loop guard; the next walk dispatches it zero times. The
campaign id is stable across resumes, so the recovery ledger no longer resets
and the same QA cannot burn 16 attempts.

A QA gate is split on demand: a harness hop writes a deterministic script +
`evidence/qa/<name>.json` on a tool-budget failure, and a judge hop reads the
JSON with at most 10 tool calls. A verify-failed QA schedules one upstream fix
hop built from its evidence, then a 12-call judge. Two cycles maximum, then
the hop blocks with the evidence. QA hops are clamped to 16 tool calls and 12
minutes; the repo-wide lint baseline is not charged to the feature.

## 9. v0.0.98-9 — every hop keeps its ledger

The plan archive (`.olympus-plan-archive/gen-<n>.json`, last 20) keeps the
replaced generation. A settled telemetry row now records the artifacts,
checks, abilities, prompt excerpt, tool budget and a tool-call summary; the
Logs detail and the task sheet use the row when the live plan has moved on.
When a hop has no session id, the Logs estimates the one-minute ledger
window for its model and marks the value with `~`; step cost/invoice unknown
keep their labels.

Callimachus's brain-health card now shows the last curation, the next
regular/deep window and the reference-doc count; `curar agora` runs the
7-stage heartbeat. The learning rows animate as the bell polls, and the
detail box still shows the 0.85 gate, samples and last outcomes.

The 2-hour night drill and the 8h/100-hop certification remain unclaimed.

## 20. v0.1.12–v0.1.13 — cost truth and mark artifacts

The GO ledger is incremental, not a per-request scan. The request path reads
only the compact cache; the background pass yields between 40-row slices and
between plan aggregations. Measured p50 **6–8 ms**, p95 **14 ms** for
`/go-usage`, and `/health` **p95 100 ms** during a cold ledger rebuild (its
uncached path probes local ports with a 300 ms cap). `/api/olympus/ping` does no
I/O and answers in **3–6 ms** warm.

A mark is no longer a pixel: it carries the element selector/text/role/test id,
a PNG screenshot and an optional 6s WebM recording. The screenshot is an input
to the plan, not a separate manual step; the prompt names the file paths and
only permits a browser when the captured state is genuinely insufficient.
Paths outside `~/.olympus/marks` are rejected by the store before a prompt is
built.
