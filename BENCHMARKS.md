# OLYMPUS Benchmarks + Eval Harness

> Release stamp: v0.1.42 · content v0.1.40 · guide 86d55aaa · 2026-12-14

![Benchmarks](public/diagrams/benchmarks.svg)


## Landing v2 & mission alignment — v0.1.42, 2026-12-14

**Measured on this host, this release.** The front door is generated, not
hand-maintained: `build-site.mjs` injects VERSION, the stable battery, the
hygiene score and the current patch notes, then copies the mission and the
privacy page.

| Signal | Measured |
|---|---|
| Landing | 8 locales (en, pt-BR, es, fr, de, ja, zh, ar) with RTL Arabic; install tabs for Linux, WSL2 and a macOS Linux VM; latest release + patch notes; `/privacy/` 200 |
| Mission flow | 11 nodes; default **100%**, Fit **45%**, 1:1 **100%**; pan/wheel in graph units; disclosure 2 → `.l2` visible, 3 → `.l3` visible |
| Guide | `docs/guide.html` **299,014 bytes**; data sha256 `86d55aaa4822…`; manifest v0.1.42 |
| Docs | `docs-check` **PASS**: D-1..D-19, 1 warning (D-16: 8 `verified` rows tagged `DESIGN-MATH`); `docs:regen` PASS; `guide:check` PASS |
| Security | CSP `script-src 'self' 'unsafe-inline'`; `manifest-src 'self'`; `connect-src 'self' https://benchlm.ai`; no analytics, no tracking cookies; only `oly_lang` + `oly_consent` in localStorage |
| Repo | **24 root docs** (the gate set); **17 superseded docs** removed (ISSUES, KNOWN-ISSUES, HYGIENE + 14 deep dives); the mission is the manual |
| Runtime | **83/83 suites green** (battery); **hygiene 13/13** |

## F0 canonical hygiene — v0.1.41, 2026-12-14

**Measured on this host, this release.** The guide is the canonical corpus; the
numbers below are the release gates, not a model benchmark.

| Signal | Measured |
|---|---|
| Guide | `docs/guide.html` **297,708 bytes** (historical); data sha256 `02baacfede36…`; 22-line Pages workflow; static Vercel project (`olympus`) |
| Docs divergence | `docs-check` **PASS**: 19 checks (D-1..D-19), **0 FAIL**, 1 warning (D-16: 8 `verified` rows tagged `DESIGN-MATH`) |
| Menu | **11** guide views + **12** app panes + **1** modal = **24**; **0 undeclared**; 2 views have no number-key shortcut (Tab still works) |
| Lanes | **386** ids in the OpenCode **v2.5.1** catalogue; **7** assigned; **0 assigned 404**; 2 strategy-only lanes absent (`hy3`, `hy4-preview`) |
| Privacy | `repo:privacy` clean; exactly **4** public files under `docs/`; guide content scan **0 blocking** |
| Runtime | **83/83 suites green** (battery, 2026-12-14); **hygiene 13/13** |
| Host | **7.6 GB free** (97% used); **21.1 GB** of old build trees measured for reclaim, not deleted without an explicit command |

## Multi-project isolation — v0.1.40, 2026-12-09

**Measured before the fix (this host, `opencode.db` + the live map):**

| Signal | Observed |
|---|---|
| Chat conversations scanned | 40 |
| Conversations used by 2–3 projects | **6** (`8a06aa1f` aime+subalchemy; `686845c5` aime+subalchemy+7badger; `37241db4` 7badger+subalchemy; `95e738df` aime+7badger) |
| Entries in the global session map | **3 of 40** (the app serve and lane serves overwrote the same file) |
| 7badger recent turns | 9 new session ids from one conversation in ~2h — no continuous context |
| Parthenon capacity | `walks: 0` while spend guard `enabled: false`; monthly 93% ≥ 85% zeroed the cost slots; weekly 97% → `maxConcurrentWalks: 0`, `maxOpenProjects: 1` |
| Orphan app serve | 585 MB + 3 MCP fleets (~1.5 GB), reparented to systemd after the app closed |
| Unmanaged previews | aime 1.9 GB, mirante 612 MB, 7badger 74 MB; manager registry empty |

**Probes added.** `context-isolation.test.mjs` (7/7): one map file per project,
same conversationId stays isolated, merge-on-save preserves a concurrent
writer, unowned legacy records are not adopted, mismatch is refused.
`capacity-unlock.test.mjs` (8/8): manual mode is the default; guard OFF +
monthly 93% still yields slots; weekly 97% does not block; 4 walks / 8 tabs are
allowed; quota is named as a warning.

**Honest limits.** The capacity probe uses a deterministic hardware fixture
for the limit function and the real host for the advisor; a 4-project soak is
not claimed here. The preview fix is a code-path/event fix; the final visual
table ships in the v0.1.40 release body if the soak is run.

## Host containment — v0.1.39, 2026-12-08

**Measured live cleanup (this host, this release).** The OOM happened with
OLYMPUS closed; the terminal scope was the owner:

| Signal | Before | After |
|---|---|---|
| Host memory used | ~10.9 GB (3 MCP fleets + 2 Playwright runs + `next dev`) | 4.1 GB used / 11 GB available |
| Swap | 7.5 GB total, **172 kB free** at the OOM | 0 B used |
| Processes stopped | 38 (fleets `release-truth`/`aime`, 2 Playwright runs, Chromium, `next dev` 1.67 GB) | 0 survivors |
| Disk free | 11 GB | 19 GB |
| Terminal scope | `MemoryMax=infinity`, peak 10.8 GB RSS + 5.5 GB swap | 2.8–3.3 GB current; `olympus-cli.slice` capped at 4G for new sessions |

The kernel OOM killed `WPEWebProcess` (3.4 GB) instead of the test workload;
the fix is cgroup ownership, not a bigger swap file.

**Probes added.** `scripts/lane-lock.test.mjs` (13/13): a different command is
refused from the same pid, the same command retry is re-entrant, release is
owner+command checked, a dead holder is reclaimed, a concurrent `run` exits 3,
cleanup dry-run sees a Playwright process and kills nothing, and an idle MCP
fleet outside `OLYMPUS_ROOT` is targeted while the app fleet is kept.
`scripts/host-guard.test.mjs` (8/8): memory/swap/load/cgroup/top fields are
plausible, the JSONL line is written, and `OLYMPUS_HOST_GUARD=off` disables it.

**Scopes shipped.** App 4G high / 6G max / 1G swap; CLI 3G/4G/1G; tests
3G/4G/1G; all with `ManagedOOMMemoryPressure=auto` at 60%. **Not claimed:** a
multi-hour soak under all three lanes at once; the final soak table ships in
the v0.1.39 GitHub Release body if it is run.

## Performance hardening — v0.1.38, 2026-12-08

**Measured baseline (before the fix).** The live app and host logs showed:

| Signal | Observed |
|---|---|
| MCP fleets | 3 complete fleets under one `opencode serve`; 20+ MCP processes; ~3.1 GB RSS |
| Cleanup | `kill(-servePid)` reached the serve and left every MCP child (own pgid) alive |
| `/api/olympus/resources` | 2.29 s for 546 bytes (synchronous `/proc` census) |
| Brain graph | 103 ms × 5 boot calls; `brainHealth()` called `buildGraph()` a second time (2,091 instinct files) |
| Host | OOM at 13:47 and 14:17; swap 100% full at the first OOM |

**Probes added by the release.** `perf-process-tree` spawns a fake serve with
detached children and proves the PPID tree dies (4/4). The cleanup dry-run
counts owned previews/MCPs and names a foreign CLI fleet as protected. The
`/resources` route now serves a warm snapshot (<50 ms) and refreshes async.

**Measured after (v0.1.38 standalone, 2026-12-08):**
`/api/olympus/resources` cold 2.53 s (async, non-blocking), warm
5.7–32.8 ms; `/api/olympus/graph` cold 287 ms, warm 5.6–11.4 ms. The old boot
fired five graph requests and `brainHealth()` built the graph a second time;
the new route serves one cached graph per 30 s.

**Acceptance targets (not claims):** idle app RSS 1.2–1.7 GB; idle CPU 2–4%;
boot to interactive 1.8–2.8 s; hibernate reclaim ≥80% of app-owned RSS; zero
orphan MCPs after hibernate/quit; no global OOM with Firefox open; shell
55–60 FPS. The final measured table ships in the v0.1.38 GitHub Release body.

## Per-project reports — v0.1.27

The benchmark ledger has carried a `project` field since v0.0.24; v0.1.27
exposes it. `GET /api/olympus/benchmarks?project=<slug>` slices every
aggregate (dispatches, short-circuits, tokens, duration, per-god and
per-demigod rows) to one project. The Benchmarks panel passes the active
tab's slug by default, so opening AIME cannot show 7badger's success rate.
The warm-session flush attributes a turn through the explicit tab project
(`runWarmMessage.project`), not the warm process's fixed env; spawned hops
keep their lane env. Cost uses the same join (`session_id` →
`opencode-sessions.json` → project), and hop telemetry is read for every
project rather than only the globally active one.

## Local retrieval — v0.1.3, 2026-11-27 [MEASURED]

Corpus: 644 documents from the OLYMPUS repo + `~/OLYMPUS-VAULT` (AIME notes included); 1,032 chunks. Embedding: `nomic-embed-text:v1.5`, 768d, local Ollama. DB: `~/.olympus/retrieval.db`.

| Metric | Result |
|---|---:|
| Index size | 14.3 MB |
| Embedded chunks | 1,032 / 1,032 |
| Initial build | 955 s |
| Incremental build (no changes) | 1 s |
| FTS-only p50 / p95 | 1 ms / 2 ms |
| Hybrid p50 / p95 | 205 ms / 286 ms (range 184–205 / 235–286) |
| Warm embedding | 142–157 ms |
| Cold embedding (load) | ~1.8 s |

Eval: 15 human-labeled queries (in-repo regression set, not a universal benchmark).

| Metric | FTS5 | Hybrid |
|---|---:|---:|
| P@5 | 73% | **100%** |
| MRR@5 | 0.733 | **0.933** |

Instrument: `npm run retrieval:eval` and `npm run retrieval:bench`. The dense lane recovers lexical misses (e.g. OWASP/session-cookie → OWASP Top 10 + Authentication Patterns). Honest limits: initial build is heavy on this host; query latency is model-bound; the eval set is small and must grow from real project tasks.

## Symphony Resonance Index — v0.1.4, 2026-11-27 [MEASURED]

The vault's `arsenal-resonance.jsonl` holds 8,235 outcome rows. The index
pre-aggregates them into **609 task signatures** in **0.2 s** (`npm run
resonance:index`, `~/.olympus/resonance.db`).

| Metric | Result |
|---|---:|
| Outcome rows | 8,235 |
| Aggregated signatures | 609 |
| Real quick circuits | **0** |
| Fake quick circuits rejected | 31 (hop ids) + 3 (fixtures) |
| Rebuild time | 0.2 s |
| Query | Jaccard ≥ 0.4 over indexed tokens |

The first pass reported 31 "quick circuits" built from hop ids (`root`, `h0`,
`h7`). They are not task classes; the vocabulary rejects them, and the
certification fixtures are indexed as hints but never gate a dispatch. A
synthetic 12-success/1-failure task class correctly fires at 0.867 Laplace
coherence (`scripts/resonance-index.test.mjs`). **0 is the honest current
count** — the new writer logs the hop prompt, so a repeated real task class
will earn the first one.

## Embedding cache — v0.1.4, 2026-11-27 [MEASURED]

The cache is keyed by `sha256(model + text)`, so a `--force` rebuild or a
chunker change never re-embeds unchanged text. The cache round-trips 768d
vectors byte-for-byte (`scripts/embedding-cache.test.mjs`); its size grows with
the corpus (one row per unique chunk). The index build is now a background job
with a `core` phase (skills + knowledge) followed by `all`; hibernate pauses
between batches.

## Real Electron FPS — v0.1.2, 2026-11-26 [MEASURED]

Instrument: `scripts/fps-probe-electron.mjs` (CDP against the real Electron
window, 5s per surface, first sample discarded). Environment: Linux/X11,
Electron 44.10.1, **software rendering** — the GPU process segfaults on this
host (exit 139) and the app persists `~/.olympus/gpu-fallback`, so no GPU
acceleration is claimed. The brain uses the Canvas2D renderer in this lane.

| Surface | p50 | p95 | Long tasks |
|---|---:|---:|---|
| Pantheon (brain + terminal) | 60 | 60 | none |
| Pantheon (atlas drag) | 60 | 60 | none |
| God Intelligence | 60 | 60 | none |
| Cost | 60 | 60 | none |
| Craft | 60 | 60 | none |
| References | 60 | 60 | none |
| Live preview | 60 | 60 | none |
| Logs (separate run) | 60 | 60 | none |

**What changed.** The atlas now pauses its frame loop after 2.2s idle and wakes
in one event (`pauseWhenIdle`); during a drag it drops the per-node Canvas2D
halo gradients and the expensive passes and caps DPR at 0.8. The earlier
"25 FPS" figure was a headless Chromium/SwiftShader lower bound, not this
window; the reference cards also stopped mounting ~20 preview canvases at once
(200px root margin). Report file:
`screenshots/perf/electron-fps-v012-final.json`.

**Honest limit.** GPU acceleration is the preferred lane and is retried with
`--reset-gpu`, but it crashed twice on this host (exit 139), so the software
lane is the stable one. A host with a healthy GPU driver should be at least as
fluid; this table does not claim to have measured that host.

## Measured baseline — 2026-10-31 (v0.0.29 working tree) [MEASURED]

These are the numbers v0.0.30 is fixing, published before the fixes so the
next release can be compared honestly — not a success claim.

| Surface | Measured |
|---|---|
| AIME hop attempts | 84: 63 completed, 17 dispatch-failed, 4 verify-failed; 998.8 min total; median 9.9 min; p90 25.0 min; 18/84 at the 25-min ceiling |
| Current campaign (at audit) | 42-hop plan, 9 completed, 2 in flight, 31 pending |
| Benchmark rows | 138: **8 work rows, 130 no-start rows** (all 130 have 0 tokens and 0 tool calls) |
| Benchmark work success | 8/8 work rows succeeded; the old "4.4%" headline counted empty session starts as failures |
| Short-circuit gate | 2,999 valid evaluations, **0 short-circuits**, confidence 0 (not cold start — the similarity × confidence math cannot reach 0.85) |
| Cost (5h) | 893 step-finish rows; input 2.92M, output 1.04M, cache read 89.7M, reasoning 329k; OpenCode step cost **$1.7272**; heuristic list value **$1.7480**; provider invoice **not exposed** |
| Cache ratio | **86:1** cache read / output |
| MCP | 28 configured at the 2026-11-01 audit: **10 alive, 107 tools, 5 enabled-but-dead, 1 auth, 12 disabled**; 7 servers failed on every AIME run (tamp, serena, opendesign, git, postgres, docker, originkit). `opendesign` was removed in v0.1.30 (it needs an external daemon) |
| Context indicator | 0% was a schema bug (`session`/`message` vs `session_v2`/`session_message`), not an empty session; v0.0.30 reads the v2 tables and shows "—" when unknown |
| Sync Map | 731 entries, **669 marked "prompt died mid-flight"** at process exit (false failures) |
| Visual truth | 4/6 landing sections rendered at `opacity: 0`; the login form made zero requests to `/api/auth`; the work card was "GREEN" but not mounted |

### What this means

The product delivered real artifacts, but the dashboard's error rate, context
percentage, and per-god dispatch counts were not measuring what they claimed.
The v0.0.30 work is **truth first**: split cost currencies, exclude no-start
rows, read the v2 session DB, attribute the real god, and gate destructive
data hops. The performance is still poor: 9/42 hops at the audit, 25% park
rate, 25-min p90. v0.0.31 targets the design loop and the full per-god chats.


> **Provenance convention (v0.0.26).** Every number carries one tag: `[MEASURED]` (live run on this machine), `[COUNTERFACTUAL]` (computed from live data for a payload that did not go out), `[DESIGN-MATH]` (unverified projection). The CAL-1 calibration (`research/CAL-1.md`) converts the target tables below to MEASURED — or refutes them. An untagged number is a bug.

> How to measure OLYMPUS's performance — both in CI (golden tasks) and in real-world use (always-on opt-in recording).

**Version:** v0.0.9
**License:** AGPL-3.0-or-later

## Two complementary systems

OLYMPUS has two distinct benchmarking surfaces:

| System | Purpose | Where it runs | How to trigger |
|---|---|---|---|
| **Eval Harness** | CI gate — runs golden tasks, fails on regression | GitHub Actions + local CLI | `npm run eval` or `node scripts/eval/harness/runner.js` |
| **Benchmark Recording** | Real-world metrics — logs every dispatch | In-app (when enabled in Settings) | Settings → Benchmark Recording toggle |

The eval harness proves OLYMPUS works (does Apollo dispatch to the right god? does the task complete within the token budget?). Benchmark recording shows how OLYMPUS performs in your actual workflow (which gods get used most? what's the short-circuit rate over a real refactoring session?).

---

## Eval Harness

### What it does

Runs a set of golden tasks (defined as JSON files in `scripts/eval/tasks/`) against OLYMPUS via `opencode run --format json --auto`. For each task it captures:

- **Token cost** (input + output, summed across all JSONL events)
- **Latency** (wall-clock from spawn to exit)
- **Dispatch correctness** (did Apollo dispatch to the expected gods? — compared against `expectedDispatches` in the task definition)
- **Short-circuit rate** (what fraction of dispatches hit the instinct gate)
- **Quality score** — weighted blend: 50% dispatch match + 30% success + 20% short-circuit rate

### Running it locally

```bash
# Run all tasks (default — outputs JSON report + console summary):
npm run eval

# Run a specific task:
node scripts/eval/harness/runner.js --task security-audit-01

# Generate an HTML report too:
npm run eval:html

# Custom per-task timeout (default 120s):
node scripts/eval/harness/runner.js --timeout 180000
```

Reports are saved to `scripts/eval/results/<timestamp>.{json,html}`.

### The 5 golden tasks (v0.0.1)

| Task ID | Tests | Expected dispatches |
|---|---|---|
| `security-audit-01` | Artemis → security-reviewer / secrets-scanner | artemis, secrets-scanner, security-reviewer |
| `react-perf-02` | Athena → frontend-reviewer | athena, frontend-reviewer |
| `build-resolver-03` | Hephaestus → build-resolver | hephaestus, build-resolver |
| `test-author-04` | Dionysus → test-author | dionysus, test-author |
| `migration-plan-05` | Apollo → planner / Persephone | apollo, planner, persephone |

Each task has a `qualityThreshold` (default 0.7). Tasks scoring below the threshold count as failures.

### CI integration

The `.github/workflows/eval.yml` GitHub Action runs the harness on every PR + push to `main` that touches `.opencode/`, `src/`, or `scripts/eval/`. It:

1. Installs dependencies + builds TypeScript (ECC plugin + OLYMPUS overlay + Electron).
2. Authorizes OpenCode with the keys registered in OpenCode (CI uses `OLYMPUS_OPENROUTER_KEY` only for the fallback lane). The free tier is retired.
3. Applies `go-eco` (the default strategy).
4. Runs the harness with a 180s per-task timeout.
5. Uploads the JSON + HTML reports as build artifacts (30-day retention).
6. **Fails the build** if any task fails.

This keeps CI free (no GO plan needed) but lower-quality than local runs. Local runs on the GO plan will produce higher quality scores — the CI threshold is calibrated for the free-tier models.

### Adding a new golden task

Create `scripts/eval/tasks/<id>.json`:

```json
{
  "id": "my-new-task",
  "prompt": "Describe the task for Apollo to plan + dispatch.",
  "expectedDispatches": ["apollo", "planner"],
  "maxTokens": 15000,
  "minShortCircuitRate": 0.1,
  "qualityThreshold": 0.7,
  "tags": ["planning"]
}
```

The harness picks it up automatically — no registration needed.

---

## Benchmark Recording (always-on opt-in)

### What it does

When enabled, each finished run is logged to `~/OLYMPUS-VAULT/07_Reviews/benchmarks/dispatches.jsonl` — **one row per (session, agent)**. Rows are written when the run goes idle, when recording is toggled off, and best-effort on app shutdown. The writer lives in the app (`src/lib/benchmarks.ts`), not the `olympus-hooks` plugin: that plugin is gated behind `OLYMPUS_MANAGED=1` (#25) and is silent in Zed and other non-OLYMPUS spawns.

Each row carries:

- Timestamp + session label (optional)
- God, demigod (`null` when no single demigod owns the window), instinct ID, short-circuit flag
- Skill + MCP equipped
- Task signature **hash** (12-hex sha256 prefix of the normalized task signature + stack + project — god-agnostic, so the same task hashes identically across gods). The raw task signature is never written.
- Stack, project
- Model (runtime `modelID`) + active strategy
- Outcome (success / failure)
- Duration, input/output tokens, reasoning + cache tokens tracked separately, spend in USD, error flag, tool call count

> **Attribution limit (v1).** The app has no dispatch lifecycle to correlate against — `dispatch-tracker` is plugin-side — and `message.updated` carries no agent name (only `modelID`/`providerID`). God and demigod rows are therefore attributed as `multi` / `null`. The `per_god` and Top-10 demigod breakdowns stay empty until the app can learn the agent name from the stream.

The Benchmarks panel (Activity Bar → BarChart3 icon) shows aggregate totals updated every 30 seconds.

### Enabling recording

Two ways:

1. **Settings → Benchmark Recording** — toggle the switch + optional session label.
2. **Benchmarks panel** — toggle the switch inline at the top of the panel.

Both write to `~/.olympus/benchmark-config.json`:

```json
{
  "recordingEnabled": true,
  "sessionLabel": "refactor-2026-07"
}
```

Recording is **OFF by default**. Enable it when you want to record a real-world session (e.g. refactoring a project) and disable it when you're done.

### What the Benchmarks panel shows

- **Aggregate KPIs:** total dispatches, total tokens, success rate, short-circuit rate.
- **14-day sparkline** of dispatch volume.
- **Per-god breakdown:** dispatches, success rate, tokens, avg duration, short-circuit rate.
- **Top 10 demigods** by dispatch count.
- **Per-session breakdown** (grouped by session label).

### Use case: refactoring a project

The intended workflow (per the maintainer's request):

1. Open OLYMPUS + your target project.
2. Settings → Benchmark Recording → toggle ON → set session label (e.g. `refactor-myapp-2026-07`).
3. Refactor your project as you normally would — dispatch tasks to OLYMPUS, let Apollo plan, let the gods dispatch.
4. Come back to the Benchmarks panel periodically to see how the brain is performing on YOUR real workload.
5. When done, toggle recording OFF.

The recorded data lets you answer questions like:
- "How many tokens did OLYMPUS burn refactoring this project?"
- "Which gods got used most? (Apollo + Hephaestus dominate → backend-heavy refactor)"
- "What's the short-circuit rate? (Low rate → brain is cold-starting; high rate → instincts are forming)"
- "Which demigods are getting reused? (High reuse → good instinct candidates)"

### Privacy

Benchmark data is **local-only**. It never leaves your machine. The log file is at `~/OLYMPUS-VAULT/07_Reviews/benchmarks/dispatches.jsonl`. Vault TTL pruning (see [vault-policy](#vault-policy-integration)) rolls the log over when it exceeds 50MB (`maxBenchmarkLogMB`).

### Vault policy integration

The benchmark log is subject to the same pruning policy as the activity feed + short-circuit log. See `~/.olympus/vault-policy.json`:

```json
{
  "maxShortCircuitLogMB": 100,
  "autoPruneOnIdle": true,
  "dryRun": true
}
```

When `dryRun` is true (the default), pruning just logs what it would do. Set `dryRun: false` to actually roll over logs. Run `olympus vault prune --live` to force a live prune.

---

## API routes

| Route | Method | Purpose |
|---|---|---|
| `/api/olympus/benchmarks` | GET | Returns aggregate benchmark stats + current recording config |
| `/api/olympus/benchmarks` | POST | Updates the recording config (`{ recordingEnabled, sessionLabel }`) |
| `/api/olympus/shortcircuit-stats` | GET | Returns short-circuit telemetry stats (separate from benchmarks) |
| `/api/olympus/vault/prune` | GET | Returns the current vault policy + a dry-run prune preview |
| `/api/olympus/vault/prune` | POST | Runs a prune (`{ action: 'run', dryRun: true }`) or updates the policy (`{ action: 'set-policy', policy: {...} }`) |
| `/api/olympus/vault/size` | GET | Returns per-directory vault size breakdown |

---

## CLI subcommands

| Command | Purpose |
|---|---|
| `olympus terminal` | Connect to the running OLYMPUS Terminal Bridge (port 3740) |
| `olympus vault prune --dry-run` | Preview what the vault policy would prune |
| `olympus vault prune --live` | Actually prune (no undo!) |
| `olympus apply-strategy <id>` | Switch LLM strategy |
| `npm run eval` | Run the eval harness locally |
| `npm run eval:html` | Run + emit HTML report |
| `npm run detect-editors` | Detect installed external editors |
| `npm run vault-prune` | Direct script entry point for vault prune |

---

## Success metrics (v0.0.1 targets)

| Metric | Target | Measurement |
|---|---|---|
| Eval pass rate (CI, free-tier) | 100% on 5 golden tasks | GitHub Action gate |
| Eval pass rate (local, GO plan) | 100% with quality ≥ 0.75 | Manual `npm run eval` |
| Short-circuit rate (after 100 dispatches) | > 30% | `~/OLYMPUS-VAULT/05_Auto_Learning/shortcircuit-log.jsonl` |
| Vault growth | < 100MB/month/project | `olympus vault prune --dry-run` |
| Benchmark log size | < 50MB before rollover | `~/OLYMPUS-VAULT/07_Reviews/benchmarks/dispatches.jsonl` |

---

## License

AGPL-3.0-or-later. See [LICENSE](LICENSE) in the OLYMPUS root.
