# OLYMPUS Agents

![The pantheon](public/diagrams/pantheon.svg)


> AGPL-3.0-or-later · GO-primary · Apollo-primary · OpenCode-based · 10 gods · 61 demigods · Symphony protocol · Standalone Electron desktop app
>
> **v0.1.39 truth notes.** Host Containment: the terminal/CLI and the test lane are cgroup-owned (`olympus-cli.slice` 3G/4G/1G, `olympus-tests.slice` 3G/4G/1G, app `olympus-app.slice` 4G/6G/1G) with `ManagedOOMMemoryPressure=auto` at 60%, so 4 GB stays reserved for GNOME/Firefox/WPE. `scripts/lane-lock.mjs` is the cross-process test lock (owner+command checked, stale pid/TTL reclaimed) and the `permission.ask` hook refuses a second concurrent Playwright/test run; `olympus run --lane test -- <cmd>` is the supported wrapper. `olympus cleanup` now takes `--tests`, `--mcp`, `--files`, `--deep` and `--include-cli` (other sessions only — the caller's ancestors and the app serve are always protected; `--dry-run` kills nothing). `~/.olympus/perf/host.jsonl` records memory/swap/load/cgroup/top every 15s (8 MB rotate, `OLYMPUS_HOST_GUARD=off` disables), and GPU/renderer crash relaunches go back through `systemd-run` (`OLYMPUS_SCOPED=1`) instead of escaping the app cgroup. The live cleanup reclaimed 38 processes / ~6.8 GB and freed 8 GB of disk; lane-lock 13/13 and host-guard 8/8 probes are green. The MCP fleet remains owned as a PPID tree and the app still runs one `serve` on 3777 (v0.1.38). Runtime 74/74; hygiene 9/9.
>
> **v0.1.37 truth notes.** Release Truth & the Linux Door: the `tar@8` security override no longer blocks node-gyp — the root `preinstall` (npm 11) plus an explicit workflow step seed node-gyp's header cache with the system `tar` before `npm ci`, so `node-pty` and `better-sqlite3` build, `npm audit` is 0, and no audit exception or node-gyp fork exists. `release.yml` fails on an empty `dist-electron`, uses `--publish never` and uploads the **AppImage** to the tag (the `.deb` is built and verified locally at 1.3 GB and ships after the AppImage lane is proven; the v0.1.17 → v0.1.36 tags had no installer). README is the download + five-command source + evidence; Linux x86_64 is the only shipping lane, Windows/macOS deferred. OLYMPUS stays public under AGPL-3.0; the future open-core edition is a separate MIT repository, private while it is in development (no relicense of this tree). `main` is the only long-lived branch (the stale `dev` branch was 0 commits ahead and is retired); development versions are tags selected in Settings, never a git branch.
>
> **v0.1.36 truth notes.** Close/Reload & Simple Settings: X calls `app.quit()` (no 1.68 GB zombie main/Next), the boot reaps a previous standalone Next before attach and requires `/api/olympus/ping` (no static-shell attach = no infinite loading), and Settings moves the model matrix + diagnostics into collapsed Advanced drawers while Simple hides trial/ceiling/diagnostic cards. OpenCode 2.4.6; 7badger :3046 and subalchemy :3031 previews verified; runtime 77/77. **Release truth:** the root `preinstall` seeds node-gyp's header cache with the system `tar` (so the `tar@8` security override stays and node-pty still builds), `npm ci` + `npm audit` are green, and the release workflow refuses an empty `dist-electron` — the v0.1.17 → v0.1.35 tags had no installer because of the old node-gyp/tar conflict.
>
> **v0.1.35 truth notes.** Preview Fix, Add Project & OpenCode 2.4.6: the dev-server manager serves Eleventy/static lanes on the lane port (7badger :3046) instead of 11ty's internal :8080, and the preview error resets on project switch; the tab bar has a visible **+ Add** (new or existing project). OpenCode CLI/plugin updated to **2.4.6** (gate passed). The new `exploded-view` skill (2D → 3D teardown, measurement gate + staged explosion + offline HTML) is in the arsenal, credited in CREDITS/NOTICE; AIME is replanned for the card teardown. Next 16.5.1; runtime 77/77.
>
> **v0.1.34 truth notes.** Eco Unblock & Performance: the spend guard has an explicit `enabled` switch (Settings or the Parthenon blocked card) that keeps Eco and stops the weekly/monthly windows from blocking turns/hops; the provider can still rate-limit. The legacy `go-budget` strategy is hidden from the picker and docs (Eco is the only economy tier). Hardware acceleration is re-enabled (the `gpu-fallback` marker was cleared) and the cleanup reaper owns test previews under `/tmp/opencode` and `aime-proof|aime-nobreak`; four stray Next servers (one at 88% CPU) were the 13 GB leak. AIME resumed on Eco. Next 16.5.1; OpenCode 2.4.6; runtime 77/77.
>
> **v0.1.33 truth notes.** Security & Polish: a root `glob@14.0.6` override closes GHSA-c6wh-w8c3-cv3g / CVE-2026-144291 (dev-only) and the lockfile resolves one patched copy (`npm audit` 0). Safe Dependabot updates: better-sqlite3 13.2.0, marked 18.4.0, tailwind-merge 3.7.3, zustand 5.1.0; chokidar 6 (major) and the extension TypeScript 7 group are deferred with reasons; all 7 open PRs are closed. The screens SVG no longer puts text on a box. OpenCode 2.4.5; runtime 77/77.
>
> **v0.1.32 truth notes.** Capacity Advisor: the Parthenon shows how many projects fit now from measured RAM and cost — available memory vs ~1.1 GB/walk and ~1.5 GB/preview above the 1.2 GB floor, and the monthly provider % vs the 85% hard stop with ~$0.50/project-day on Eco. Policy: 1 active + 1 background walk, 1 preview; the advisor caps at 2 and says which limit binds. `GET /api/olympus/resources` returns `capacity`; the card is localized in eight languages. v0.1.32 also gives the tabs four states (planning/execution/paused/finished) and a + menu, makes a stopped preview stay stopped, reads the saved language server-side, removes the terminal MCP profiles (baseline + hop autoequip, Atlas included), explains Smart Burn, and adds a mobile terminal with report/project switch/prompt. OpenCode 2.4.5; runtime 77/77.
>
> **v0.1.31 truth notes.** Simple Mode & Eco Onboarding: Settings opens in Simple with one Simple/Advanced switch, the three presets (Eco/Balanced/Quality) and the cost guard; Advanced restores every tier, the custom builder and the per-god matrix. The onboarding status endpoint recommends `go-eco` (GO) or `zen-budget` (Zen), never Balanced; Balanced/Quality are still time-boxed, project-scoped trials that keep the caps and auto-revert. The switch and copy are localized in eight languages. Explanatory diagrams remain English-only. OpenCode 2.4.5; runtime 77/77.
>
> **v0.1.30 truth notes.** Unslop & Design Quality: the `unslop` skill is vendored under `.opencode/skills/unslop` with its CC BY 4.0 credit and an OLYMPUS overlay (`references/olympus.md`) — the direction is chosen through `olympus-design-review`, then project tokens, eight-language i18n, WCAG 2.2 AA, 60 FPS and screenshot evidence. Athena declares it hot, `.opencode/rules/common/operating-principles.md` makes anti-slop standing law, `/unslop` runs audit → direction → nine passes, and `impeccable` executes the chosen direction. The OpenDesign MCP was probed (it requires an external `OD_DAEMON_URL` daemon and fails before listing a tool) and removed from every live config; the static design references and `design-wisdom.ts` remain. Explanatory diagrams (`guide`, `screens`, `core-flow`) are English-only — localized SVG copies are removed because RTL/CJK metrics broke them, while README headings/alt text and language buttons stay localized. OpenCode 2.4.5; runtime 77/77.
>
> **v0.1.29 truth notes.** Clean Close & Clarity: X quits (closeToHibernate default false) and quit stops walkers, lane servers, previews, Playwright/Chromium, the warm OpenCode server and the Terminal Bridge; `scripts/olympus-cleanup.mjs --boot` reaps survivors on the next start. Global Eco is the single source (`strategy.json`/`active-strategy.json`/legacy llm-providers all agree), interview is opt-in, Simple mode hides the per-god grid, every terminal shows the project strategy + active god model and per-hop model, and Benchmarks has Global/This project scopes. OpenCode 2.4.5; runtime 76/76.
>
> **v0.1.28 truth notes.** Lean Mode is the default: Eco (DeepSeek V4.1 Flash on Apollo/backend/security/data, Hy4 Flash on Atlas/Callimachus, GLM-5.3-Flash frontend, MiMo V2.6 Flash QA/DevOps; no Kimi/Hy3/Hy4 Preview) declares $2/5h, $10/week, $40/month list-value caps. One spend guard combines the provider's 5h/weekly/monthly windows with a forward USD allowance (`since` — historical spend is not charged twice); chat turns, hops and new campaigns stop before the hard line, local/free lanes bypass it, and the walker parks with `budget-guard` at the hop boundary. Quality/Ultra/Zen are time-boxed, project-scoped trials that never raise the caps and auto-revert to Eco. Preview start/stop carry the explicit tab slug; Bun gets `PORT` not `-p`; campaign reports/hop updates are filtered by the tab's project (`meta.slug`/`laneRoot`); creative mode has a fallback and an error boundary. OpenCode remains 2.4.5; runtime 76/76. The current machine has no local LLM, so 8h/day on GO is bounded by the remaining allowance — install local for the bulk of the day.
>
> **v0.1.27 truth notes.** Project isolation and Budget Guard: every tab sends its project explicitly (desktop/phone/studio), the action route never falls back to the global pointer, and cost/benchmarks/logs/activity are filtered per project. Pane state is restored per tab; creative mode has project tabs and the phone lists every open project. Budget-only is the default (Quality/Ultra/Zen need an explicit unlock); the project ceiling is MIN(hardware, GO quota) and refuses only NEW campaigns. Idle per-lane `opencode serve` sleeps after 2 min background (10 min active, max 2 warm) and wakes on demand; a running turn or live walk is never cut. OpenCode remains 2.4.5; runtime 75/75. The honest gap: process/cwd isolation per interactive project is the v0.1.28 slice.
>
> **v0.1.26 truth notes.** Project strategies, real pause & request-aware GO: every project owns its strategy in `project-strategies.json` (AIME/7badger independent); pause kills the walker process group + lane lock and the Atlas warden refuses restart; Budget/Balanced use high-request lanes, Kimi is out of Quality, Qwen3.8 Flash is blocked by the OpenCode 2.4.5 Go Anthropic 401 and GLM-5.3-Flash is the working frontend lane; DeepSeek V4.1 Flash stays the planner/backend default; the interview reprices per hop/walk; default Budget; runtime 72/72. v0.1.25 was Optimization, Brain v2 & the i18n long tail: the Parthenon and phone read Atlas's **effective** model from the active strategy + Smart Burn through `src/lib/effective-models.ts` (no hardcoded HY3); Settings/Provider Settings show the policy, the model source and the Atlas lane. A fresh 5h cycle plans with quality (daily/top lanes) and only execution steps down under 5h/weekly pressure; Apollo and Atlas keep their planning lanes in reserve. A persisted hop-variant switch (`standard`/`low`, `~/.olympus/hop-variant.json`; the measured B5 probe cuts thinking tokens ~83%) applies at the next hop boundary, and `OLYMPUS_HOP_VARIANT` still wins. `npm run brain:v2` writes the deterministic `reports/brain-v2.json` (218 active, 187 project, 0 quick, 51 knowledge, ~95k context tokens, confidence 0.669 avg, retrieval P@5 73% / MRR 0.733) and Settings renders it. Multi-project tabs keep one mounted terminal per open project, each with its own OpenCode conversation, transcript and queue (persisted, Alt+1…9, background runs keep streaming); project identity is the folder name (`aime`, never an alias) and the Parthenon Atlas header follows the light theme. Every dashboard menu and the Patch notes chrome are localized in eight languages (release-entry bodies remain the English source). Media & Growth: `GET /api/olympus/media` probes the real GPU/VRAM/RAM/ComfyUI and labels every modality; `POST /api/olympus/media/pack` generates 1–4 assets through the free/BYOK ladder into the Media Vault. PhotoCraft/PdfCraft are early alpha; CAD, a full video editor and a full game pipeline are **not** claimed. Strategies: four plan-aware GO tiers (Ultra/Quality/Balanced/Budget) with GO and GO Plus maps, ZEN USD/token caps, editable custom strategies, OpenCode 2.4.5 pinned. ONE strategy record: Settings, Cost, the statusbar cost chip and the Apollo interview read `strategy.json`; GO Ultra is the **extreme** cost tier and every tier label is localized. The statusbar shows step cost / list value (invoice unknown), responsive from full labels to icon, and the interview follows the selected language in all eight locales. The media ladder now carries a real local ComfyUI workflow and an opt-in Muapi BYOK lane (locked without `MUAPI_KEY`), and every rung shows quality · cost · time. The Arabic language card is anchored correctly in `languages.svg`; eight localized core-flow infographics explain one real call end to end; the i18n long tail is localized. Hygiene is **9/9** (i18n added) and the runtime suite is **72/72**; the last full stable battery remains 72/72 suites. Security/CI history: a clean `npm ci` builds with `node-gyp` 13.1.0 + `tar` 8.0.2; the VS Code extension rides `ws` 8.23.1 + `minimatch` 11.0.10 with its own audit job, and the root lock uses `glob` 14.0.6. The status bar drops the redundant `$` and keeps the agents count visible. 10 gods + **61 live demigods = 71 agents** (the
> v0.0.88 census cut archived 61 never-dispatched demigods with a one-command
> restore; the historical 122/132 roster is below, labelled). The committed MCP
> default is the curated seven, the six + GitHub (**39 tools measured 2026-11-01**); a campaign's
> `hop.mcp` plus the baseline filter the lane config
> (`src/lib/mcp-run-manifest.ts`), so a walk does not spawn the 16-server
> fleet. Retrieval is local: FTS5 + 768d `nomic-embed-text:v1.5` + RRF.
> The Vault now carries **79 base seed instincts**, **187 AIME project-memory
> instincts** (visible only in that project) and **51 knowledge notes**; the
> stale archive was audited and removed, and the honest quick-circuit count is
> **0** until cross-project proof. Symphony's
> Resonance Index aggregates **8,235 outcomes → 609 signatures** (hop ids and
> fixtures are rejected). The
> deterministic gates are **9/9 hygiene, 72/72 runtime assertions; the last full stable battery is 72/72 suites**. The context indicator
> reads the OpenCode v2 SQLite tables and shows "—" when it cannot verify —
> never a fake 0%. Cost is **step cost / list value / invoice unknown**, never
> a silent sum. v0.1.12 moved the GO ledger off the request path (compact
> cache + incremental `time_created`/rowid scan) and isolated the authenticated
> console in its own window. v0.1.13 made every mark an artifact: DOM element,
> PNG screenshot and optional WebM recording, with paths confined to
> `~/.olympus/marks`. v0.1.11 added campaign recovery on restart and tray-only
> hibernate. v0.1.17 makes the public share a real cloudflared tunnel (auto-start, health-checked, HTTP/2) and moves OpenCode to 2.4.4. v0.1.16 overlays the live console anchor on the cost chart, translates the cost/burn/menu surfaces and forwards the isolated console sync to the renderer. v0.1.15 moves OpenCode to 2.4.3 (gate-approved) and closes the cross-spawn advisory. v0.1.14 makes the watchdog never replace a live Next, restores
> the project after any restart, pauses under memory pressure, and makes the
> walk DAG/finalize truth explicit.

## The 10 Gods

Gods are `mode: "primary"` or `mode: "subagent"` agents in `opencode.json`. Apollo is the only god who talks to the user; the other 9 are invoked by Apollo via Symphony dispatch.

| God | Domain | Model (go-eco, default) | Role |
|-----|--------|---------------------|------|
| **Apollo** | Planning & architecture | `opencode-go/deepseek-v4.1-flash` | The only god who talks to the user. Plans the task DAG, defines acceptance criteria, hands execution to Atlas. |
| **Atlas** | Orchestration & execution | `opencode-go/hy4-flash` | The god who executes the plan. Apollo plans, Atlas dispatches. Eco/Balanced use Hy4 Flash, Quality uses Hy4, Ultra uses Hy3 — Hy3 is the top lane, not the default. |
| **Artemis** | Security & auditing | `opencode-go/deepseek-v4.1-flash` | SAST, pentesting, compliance, threat modeling, secrets scanning. |
| **Athena** | Frontend & design | `opencode-go/glm-5.3-flash` | React/Next.js, accessibility, design systems, UI verification. |
| **Dionysus** | QA & testing | `opencode-go/mimo-v2.6-flash` | TDD, E2E, evidence collection, performance testing, mutation testing. |
| **Hephaestus** | Backend code | `opencode-go/deepseek-v4.1-flash` | Multi-language code review, build resolution, API design, refactoring. |
| **Hermes** | Integrations & MCPs | `opencode-go/mimo-v2.6-flash` | MCP building, API wiring, LLM architecture, research. |
| **Persephone** | Database & persistence | `opencode-go/deepseek-v4.1-flash` | Schema design, migrations, data engineering, DBRE. |
| **Prometheus** | DevOps & CI/CD | `opencode-go/mimo-v2.6-flash` | Docker, Terraform, SRE, incident response, release engineering. |
| **Callimachus** | Vault curation | `opencode-go/hy4-flash` | Instinct lifecycle, brain backup/restore, docs verification. Runs the 7-stage brain maintenance loop on `session.idle`. |

**Total: 10 gods + 61 demigods = 71 agents.** The v0.0.88 archive moved 61 never-dispatched/never-referenced demigods to `_archive` (manifest + restore); this table below is the historical roster.

**Apollo rides DeepSeek V4.1 Flash** (1M ctx, 173k req/mo on GO) in every GO strategy — the 1017 line is the planner floor; the old GLM-5.3 "sacred" rule was retired with DeepSeek V4 Pro in v0.0.23. The four visible GO tiers (`go-eco` default, `go-balanced`/`go-quality`/`go-ultra`) each declare a GO map and a stronger GO Plus map; Eco is the default; `go-quality` upgrades the specialists (Kimi K3.1 Pro, Hy4 Preview, MiMo V2.6 Pro, GPT-5.6 Luna on Plus), never the planner. `go-max-quality` is a hidden legacy alias. **Lane truth (v0.1.18):** L4 validates every id against the live `opencode models` catalogue at apply time and refuses dead ids without `--force`; a real 1-token probe on 2026-12-04 verified deepseek-v4.1-flash, mimo-v2.6-flash/pro, hy3, kimi-k3/k3.1-pro, glm-5.3-flash, gpt-5.6/6-luna and hy4-preview. qwen3.7-plus, qwen3.8-flash/max and minimax-m3 answer "OpenCode Go requires an API key"; gemini-4-argon is in the catalogue but its provider route returns HTTP 404 — all four are marked dead in `~/.olympus/lane-health.json` and never assigned a role. **The free-tier clause is RETIRED (v0.0.22)**: the zero-cost path is the `local` strategy (Ollama / LM Studio / vLLM / llama.cpp / any OpenAI-compatible endpoint), where the probe names the model. Atlas runs Hy3 only on Ultra; Eco/Balanced/Budget use Hy4 Flash and Quality uses Hy4 (Zen substitutes GPT 6.1 Sol / GPT 6 Luna because Hy3 is GO-only).

---

## Demigods

Demigods are `mode: "subagent"` — invoked only by a god, never by the user directly. The **live fleet is 61 demigods** under `.opencode/prompts/agents/demigods/<god>/`; the other 61 are archived with a one-command restore (`.opencode/demigods-archive-manifest.json`).

| God | Live demigods | Count |
|-----|---------------|-------|
| **Apollo** | architect, planner, scope-gatekeeper, spec-author | 4 |
| **Atlas** | multi-agent-architect | 1 |
| **Artemis** | appsec-engineer, pentester, secrets-scanner, security-reviewer, supply-chain-auditor, threat-analyst | 6 |
| **Athena** | 2d-asset-designer, a11y-auditor, brand-guardian, frontend-reviewer, mobile-app-builder, performance-optimizer, responsive-tester, state-architect, ui-designer, ux-researcher, visual-verifier | 11 |
| **Dionysus** | e2e-runner, evidence-collector, test-automation-engineer, unit-test-author | 4 |
| **Hephaestus** | 3d-asset-engineer, api-designer, build-resolver, code-verifier, image-generator, script-reviewer, vision-describer | 7 |
| **Hermes** | api-integrator, event-stream-architect, mcp-builder, payments-billing-engineer, rag-pipeline-engineer, voice-ai-engineer, webhook-engineer | 7 |
| **Persephone** | cache-architect, dbre, etl-pipeline-architect, migration-engineer, orm-specialist, query-optimizer | 6 |
| **Prometheus** | finops-analyst, homelab-architect, incident-responder, iot-fleet-engineer, k8s-engineer, network-architect, release-engineer, sre, terraform-engineer | 9 |
| **Callimachus** | brain-backup, brain-restore, docs-verifier, instinct-curator, skill-indexer, technical-writer | 6 |

The table below is the **historical roster (v0.0.87)** — 61 of these ids were archived in v0.0.88 and can be restored byte-faithfully.

| God | Historical demigods | Count |
|-----|---------------------|-------|
| **Apollo** | planner, architect, spec-author, demigod-author, risk-assessor, scope-gatekeeper, rapid-prototyper, spec-miner | 8 |
| **Atlas** | dag-optimizer, integration-compiler, chief-of-staff, git-workflow-master, multi-agent-architect, silent-failure-hunter | 6 |
| **Artemis**  | security-reviewer, pentester, compliance-auditor, threat-analyst, secrets-scanner, cloud-security-auditor, ai-code-auditor, supply-chain-auditor, appsec-engineer, blockchain-security-auditor, privacy-engineer, security-architect | 12 |
| **Athena**  | frontend-reviewer, ui-designer, a11y-auditor, visual-verifier, 2d-asset-designer, brand-guardian, information-architect, mobile-app-builder, performance-optimizer, responsive-tester, section-508-specialist, state-architect, ux-researcher | 14 |
| **Dionysus** | tdd-guide, e2e-runner, evidence-collector, performance-tester, api-tester, flaky-test-resolver, gan-planner, harness-optimizer, mutation-tester, reality-checker, test-automation-engineer, test-results-analyzer, unit-test-author | 13 |
| **Hephaestus** | build-resolver, code-verifier, managed-reviewer, refactor-engineer, api-designer, code-explorer, code-simplifier, comment-analyzer, embedded-firmware-engineer, go-reviewer, script-reviewer, search-relevance-engineer, smart-contract-engineer, systems-reviewer, ts-reviewer, type-design-analyzer, webassembly-engineer, image-generator, vision-describer, 3d-asset-engineer | 20 |
| **Hermes** | mcp-builder, api-integrator, llm-architect, protocol-designer, webhook-engineer, ai-engineer, auth-specialist, email-intelligence-engineer, event-stream-architect, payments-billing-engineer, prompt-engineer, rag-pipeline-engineer, realtime-collaboration-engineer, researcher, video-streaming-engineer, voice-ai-engineer | 16 |
| **Persephone** | schema-reviewer, migration-engineer, data-engineer, dbre, cache-architect, clickhouse-specialist, data-migration-specialist, etl-pipeline-architect, gaussdb-expert, orm-specialist, query-optimizer | 11 |
| **Prometheus** | docker-expert, terraform-engineer, sre, incident-responder, release-engineer, finops-analyst, homelab-architect, iot-fleet-engineer, k8s-engineer, network-architect, network-config-reviewer, network-engineer, network-troubleshooter | 13 |
| **Callimachus** | instinct-curator, brain-backup, brain-restore, docs-verifier, conversation-analyzer, opensource-packager, pattern-extractor, skill-indexer, technical-writer | 9 |

Demigods are **unprefixed** — a demigod is `build-resolver`, not `hephaestus-build-resolver`. The parent god is determined by the dispatch context, not by a name prefix.

> **Editor Bridge:** OLYMPUS does not ship a built-in code editor. Gods edit code by launching the user's preferred external editor (Zed, VSCode, VSCodium, Cursor) on the active project via the Editor Bridge tab. The live terminal is shared between the Electron app and the user's IDE via the Terminal Bridge (port 3740) — see [EDITORS.md](EDITORS.md). Agent dispatch + Symphony + instinct system are unchanged.

> **Strategy engine + teams (v0.0.23):** DeepSeek V4.1 Flash (1017) is the preferred lane across the GO strategies — it replaced DeepSeek V4 Pro and GLM-5.3-Flash on the quality roles; BYOK is deleted (every provider, OpenRouter and NVIDIA included, is registered in OpenCode and chosen in the Strategy Builder). A hop's god leads a TEAM: the arsenal directive requires 2–5 independent demigods in one parallel wave, artifact verification, and a synthesis that reports the chain — trivial hops work alone. The MCP arsenal is measured (`scripts/mcp-audit.ts`) and curated to 39 tools by default, measured 2026-11-01 (filesystem, memory, git, context7, sequential-thinking, olympus-craft, github); heavy servers (rea 207 tools, grafana 79, comfyui 41) are opt-in. A campaign's plan declares `hop.mcp`; the run manifest adds the curated baseline, drops known-broken servers, and filters the lane's `opencode.json` before the warm server starts. The old "44 tools" line was the v0.0.30 census; the measured default is 39.

> **Local lane + telemetry (v0.0.22):** the free tier is **retired**. The zero-cost path is **`local`** — the user's own hardware (Ollama `:11434`, LM Studio `:1234`, vLLM `:8000`, llama.cpp `:8080`, or any OpenAI-compatible endpoint). `scripts/local-llm-probe.js` probes all five; `apply-strategy local` wires the `local/<model>` ids into the full 71-agent config and REFUSES with the probe table when nothing answers (see [LOCAL-LLM.md](LOCAL-LLM.md)). Paid paths: the four plan-aware GO tiers (`go-ultra`, `go-quality`, `go-balanced`; the legacy budget entry is hidden and `go-max-quality` is legacy) and the Zen strategies (`zen-max-quality`, `zen-balanced`, `zen-budget` with explicit USD/token caps). Custom strategies are editable (`custom-*`). **Models are lanes; the cable carries context** — the gods share context through Symphony regardless of which pool each god rides. **Sessions are lanes; the disk carries the campaign** (#109's hop runtime) — an architectural task is a DETERMINISTIC SPINE (a script, zero LLM tokens) walking PLANNER-SIZED LLM HOPS (`src/lib/hop-runtime/`): Apollo emits `dispatch-plan.json` (a DAG of coherent hops, default 16k output, planner ceiling 64k, one god each, artifacts on disk), the walker dispatches per hop on the god's lane, verifies deterministic-first (0 tokens), and PARKS on exhaustion with resume — a burst kills one hop, never a 5-minute run. Every instinct gate evaluation is logged to `~/OLYMPUS-VAULT/05_Auto_Learning/shortcircuit-log.jsonl` for live telemetry (see the Short-Circuit Health panel in the God Intelligence Dashboard). Vault TTL pruning prevents unbounded growth (see [BENCHMARKS.md](BENCHMARKS.md)).

---

> **Honest surface + live flow (v0.0.24):** the MCP surface is now ONE canonical registry — 28 unique servers (never the old 50-row double count), the OpenCode v2 shape (`type` + one `command` array + `environment` + numeric `timeout`), a real JSON-RPC handshake, and a curated default measured by `npm run mcp:audit`. A server without `type`, with `args`, with `env`, or with an object `timeout` is invisible to OpenCode — never write that shape. Project homes live in `~/OLYMPUS-VAULT/02_Projects/<slug>` (the legacy `~/.local/share/olympus/workspace` lane is migrated; `npm run projects:migrate -- --apply`). God-domain knowledge is seeded from `scripts/knowledge/` into `04_Knowledge/references/` (`npm run seed:knowledge`) and injected into task prompts by `src/lib/knowledge-hints.ts`. Athena's design decisions are INLINE in the chat (`olympus-design-review` → `DesignChoiceCard`), not a modal. Hops use a pluggable transport (`OLYMPUS_HOP_TRANSPORT=auto|spawn|warm`, default auto = warm first, spawn fallback; the warm lane probes `GET /api/session` and uses the v2 API (`/api/session/:id/{agent,model,prompt}` — 2.2.5 removed `POST /session`, #266 cured in v0.0.29; older builds fall back to v1)) and publish one hop stream at `/api/olympus/hops/stream` for the live panel and campaign-grouped activity.

> **Stable surface (v0.0.25):** the standalone build is GATED — `ws` is externalized + force-traced, `scripts/sync-standalone-assets.mjs` completes `.next/static`+`public`, and `scripts/verify-standalone.mjs` fails the build if `ws` cannot be required from `.next/standalone`, `BUILD_ID` is stale, chunks are missing, or `server.js` does not boot (the `Cannot find module './websocket'` class is now impossible to ship). MCP health is CLASSIFIED before it is probed: `needs-auth | needs-service | needs-binary | needs-app` are amber and never spawn; `optional-unavailable` is amber; `dead` (red) is reserved for a declared dependency that is present and still fails. The panel meters the 128-tool budget and offers reset-curated / disable-unavailable / enable-available / diagnostics. Pane endpoints are cached with `src/lib/ttl-cache.ts` (stale-while-revalidate); Craft probes are cached and updates are check-only by default; `npm run perf:routes` gates warm p95 ≤ 300ms.

## Dispatch protocol

Every god-to-demigod dispatch flows through **Symphony** — there is no textual dispatch path.

1. The god calls `olympus-dispatch({ godId, demigod, task, skill, mcp })`.
2. The tool composes a `VibrationalSignature` (intent vector + constraints + success criteria).
3. The signature is broadcast to the target demigod.
4. The `dispatch-tracker` registers an open dispatch.
5. The `tool.execute.after` hook attributes subsequent tool calls to this dispatch.
6. When the active agent changes, the dispatch is finalized with outcome + duration + tokens.
7. The outcome is logged to the Arsenal Resonance log (skill confidence feedback loop).

If the god's instinct gate finds a high-confidence match (≥ 0.85), the dispatch **short-circuits** — the god skips deliberation and dispatches directly per the instinct's action.

---

## Instinct system

Instincts are learned patterns stored in the vault:

- **Seed instincts** — immutable baselines authored at install time (`~/OLYMPUS-VAULT/05_Auto_Learning/instincts/<god>/seed/`)
- **Empirical instincts** — learned from dispatch outcomes (`.../<god>/empirical/`)
- **Archived instincts** — stale instincts kept for pattern matching (`.../<god>/_archive/`)

Each instinct has a `confidence` score (0.0–1.0). When confidence ≥ 0.85, the god short-circuits. Callimachus's 7-stage loop curates the pool: archive stale, dedup similar, promote high-confidence empirical instincts to seed.

---

## Skill arsenal

Each god declares mastered skills in `.opencode/vault-brain/mastered-skills/<god>.md`. The **hot/warm/cold tier system** keeps the input budget lean:

- **Hot** — mastered skills (always loaded, ~5–10 per god)
- **Warm** — stack-relevant skills (loaded for non-trivial tasks, capped at 20)
- **Cold** — all other skills (not loaded; lazy via skill index search)

The skill index (`~/OLYMPUS-VAULT/03_Index/skill-vec.db`) provides sub-millisecond TF-IDF cosine search across all 378 indexed skill documents (332 top-level skills). When the instinct gate doesn't short-circuit, the router searches the index for the top-3 relevant skills and injects them as compact hints.

---

## Symphony Arsenal Resolver

The Arsenal Resolver is Symphony's quick-circuit layer for arsenal selection. It queries the Arsenal Resonance log (`~/OLYMPUS-VAULT/03_Index/arsenal-resonance.jsonl`) for past dispatch outcomes that match the current task signature (Jaccard similarity ≥ 0.4). If coherence ≥ 0.85, a quick-circuit fires — returning the proven arsenal (skills, MCPs, demigods) as hints. Gods are not dependent on quick-circuits; they evaluate the task + instincts at dispatch time and may override.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

---



## Golden rule — simple, fluid, 60 FPS (2026-11-02)

Every surface follows the same bar: **simple to read, fluid at 60 FPS,
practical, and beautiful in motion**. Concretely:

- Animate transform/opacity only; never layout properties. Static twins for
  grids (the animated twin is for the active/hovered element). No `backdrop-blur`
  on large surfaces. Long lists virtualize or cap.
- One primary action per surface; the user should not have to read a manual.
- A loading state always uses the branded loader (never a bare spinner).
- Stable mode must remain usable with decorative motion off.

A feature that works but stutters is not done.

## Golden rule — docs and release notes move with the tag (2026-11-01)

Every version ships its documentation in the SAME release: `TOKEN-ECONOMY.md`
and `WORKFLOW.md` are updated in real time as behavior changes, and any other
`.md` the change touched follows. Release notes are published as the **GitHub
Release body for the tag** — never committed as `release-notes-vX.md` in the
repository root (`repo:privacy` enforces it). A tag without its release body,
or a release whose docs contradict the code, is an incomplete release.

## Release naming (standing rule — effective v0.0.37)

The GitHub Release **title** is exactly `OLYMPUS vX.Y.Z` — no tagline, no
em dash, no extra words. All highlights, measurements and honest limits go in
the **release body** (the notes file). The tag is `vX.Y.Z`. A release whose
title carries a subtitle is a batch defect: fix the title in the same action.

## Issue Taxonomy (standing rule — effective 2026-10-03, retroactive)

Every issue is complete at creation time:

- **Title:** `type(scope): title` — type ∈ feat | fix | docs | refactor | test | chore;
  scope ∈ autonomy | telemetry | permissions | harness | dev-server | free-tier | ui | hop | activity | vault |
  registry | build | cost (extend the scope set only by standing-rule update).
- **Labels:** one type label (bug / enhancement / documentation) + area labels matching
  the scope — set via the GitHub API at creation. Deferring labels is a batch defect.
- **Retroactive hygiene:** before commenting on, referencing, or closing any issue,
  verify its taxonomy; if off-pattern, retitle + relabel in the same action
  (pre-authorized — no permission needed) and log it in the batch report.
- **Batch reports:** every batch report carries a `## Taxonomy check` section listing
  issues touched as `#NN type(scope): title [labels]`.
- **Closure:** closing comments MUST link evidence (commit sha + test/probe output).
  Closing an off-pattern issue without fixing its taxonomy first is an incomplete
  closure.

Known label areas: autonomy, telemetry, permissions, harness, dev-server, free-tier, ui, hop, activity, vault,
registry.

---

## Probe-verified claims (standing rule — #105, effective 2026-10-08)

No agent narrates a live process — a dev server above all — as "running" from captured
output alone. Captured stdout proves a process STARTED; it says nothing about whether it is
STILL RUNNING (the #105 specimen: 31s of captured banner + "Ready" + "Compiled" text,
the process already dead by return time — the narration sent the user to a panel that
could never go green). The claim path, in order: probe first (the dev-server manager's
status — `probeDevServer` under the hood, `src/lib/dev-server-manager.ts`), quote the
probe result (host/port/latency), or say honestly that you could not verify. A claim about
live state carries probe evidence or it is not made; the no-probe form is the explicit
refusal "unverified — no probe evidence". The failure card follows the same law (#98's
card + the `/api/olympus/dev-server/status` route): probe evidence when green, the refusal
when there is no probe. The interactive lane cannot host a durable process — the
dev-server manager (#86) is the host; its status is the single source of truth for
"running".
