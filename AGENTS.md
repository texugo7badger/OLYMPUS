# OLYMPUS Agents

> **v0.1.58.** Mission & Landing v3: the compact landing adds the signed Android APK card and a Web Connect card that points to the pairing QR shown only inside the installed OLYMPUS desktop (the public page never generates or accepts pairing links), plus Copy buttons pinned beside scrolling commands and a Continue button that unfolds the full landing in place in 8 languages. Study S10 intake: `data/free-lanes.json` (`free-lanes@1`, 22 lanes, Cloudflare Workers AI Tier A, training unknown→YES, dataClass gate, judgment never free, read-only seed — no routing change). The Go Plus + ChatGPT Plus build is renamed G; Build F is reserved for the free build (v0.1.64). Benchmark engine + history import (fingerprints, token coverage, event vs campaign separated). Updater v2: AppImage aliases repaired on update and at startup, SHA-512 verified custom install, relaunch waits for the old process to exit (single-instance lock), `autoInstallOnAppQuit=false`, launcher fallback to newest AppImage. Roadmap: v0.1.64 added for free-lanes canary + Build F + opt-in continuation GA. Kernel frozen.
>
> **v0.1.57.** Signed Android companion APK (`ai.olympus.mobile`, v2/v3 verified; physical-device install/update pending) wraps the user's own host over HTTPS with one-use pairing, scoped revocable device credentials, Android Keystore AES-256-GCM vault and an isolated WebView profile. Subscription-first routing parks unknown/stale/expired/zero/exhausted quota with a named cause and no model call; per-god pins; dynamic free-API radar with provenance, confidence, staleness/expiry and a visible training-on-data warning; no automatic BURN or pay-as-you-go fallback. Builds E (Go Plus-only) and F (Go Plus + ChatGPT Plus) added on bases A–D with the 15/55/30 reserve. Updater settles promise rejections and release CI verifies `latest-linux.yml` against the AppImage (version/path/size/sha512). Reversible Janitor quarantines old logs/scratch with a sha256 manifest and restores them. `electron-updater` semver override 7.8.6 clears GHSA-rfgr-cjwv-66j6. Remote mobile dispatch stays out of v0.1.57 (v0.1.63). Kernel frozen.
>
> **v0.1.55.** OpenAI connection status uses CLI metadata and carries no credentials or quota claims. Linux launcher icons are content-addressed and bounded. The hop manifest respects owner MCP flags in legacy and native OpenCode V2 configs. The standalone verifier boots with an isolated profile and no background services. Kernel frozen.
>
> **v0.1.54.** Pattern Studio exits on Escape and is no-drag; detached walkers fall back to the packaged `tsx` CLI. `olympus_context_read` is opt-in (`OLYMPUS_CONTEXT_READ_ENABLED=1` + `confirmDisclosure:true`), project-scoped, locally authenticated and capped at 600 KiB; plaintext is disclosed to the requesting CLI and may reach its model provider. Per-god activity is read-only and project/global scoped; summaries omit prompts/free-form logs and artifact labels are basenames. BrowserBox uses a dedicated sandboxed Electron session with denied permissions, external popups and bounded tracker blocking; it is not OS isolation, and embed mode depends on site policy. Craft offers an explicit web/native install choice. Kernel frozen.
>
> **v0.1.53.** Opt-in `olympus-guide` MCP (`npm run guide:install`) ships a 12-tool stdio server, skill and private workspace under `<vault>/07_Reviews/mission`; kill switch `kit.enabled=false` or remove the marker/skill. Automatic private benchmarks refresh at campaign end and turn finish; snapshots and imported contexts are AES-256-GCM at rest with `~/.olympus/mission.key` (0600). `olympus-craft` adds `olympus_context`; Settings has Mission & privacidade toggles, encrypted capsule export (passphrase never stored) and explicit-only approval. Secondary panes are fullscreen; custom screens are created by + above Settings; split panes support expand/Tab join-divide. `/api/olympus/subscriptions` reads live OpenCode Go + ChatGPT/Codex limits via local auth without leaking keys. Landing expanded; optional recommended ai-jail-inspired isolation planned v0.1.61. Kernel frozen.
>
> **v0.1.52.** Visible Thinking is operational evidence only: intent, plan, budget, route, work, verify, outcome. `GET /api/olympus/visible-thinking?slug=…` uses read auth; optional `olympus-craft` tool `olympus_progress` takes `{slug,mode?}`. Scope by project, turn and campaign. Legacy plans provide declarations only. `npx tsx scripts/bench-history.mjs` reproduces the anonymized event baseline in Mission, not a campaign success rate. No matching ledger costs means unknown USD. Ledger verification covers the full chain; response caps are 500 via HTTP and 1,000 internally. Next: v0.1.53 checkpoints, v0.1.54 release train.

![The pantheon](public/diagrams/pantheon.svg)


> AGPL-3.0-or-later · GO-primary · Apollo-primary · OpenCode-based · 10 gods · 61 demigods · Symphony protocol · Standalone Electron desktop app
>
> **v0.1.51 truth notes.** Audit closure + Decision Ledger + P1-2 per-lap odometer. Closure: `menu-audit.mjs` counts from the deduped map (`11 guide + 12 panes + 1 modal = 24`, fails on sum mismatch; `settings` no longer double-counted); mission `m` shortcut ignores `contenteditable` and Ctrl/Meta/Alt; invalid `oly_mode` falls back to Simple; `atomic-json.ts` early-returns dir fsync on `win32`; busy lock makes `activateBurn` fail closed (test A-10); burn-guard has no direct writeFileSync and all 4 mutators + migration lock; policy/go-usage/strategy-state use lock+atomic; preview/odometer/decisions routes use `requireReadAuth`; local/tunnel bind loopback, `lan` is the explicit 0.0.0.0 mode with token. Decision Ledger (`olympus.decision-ledger/1`): JSONL 0600 under lock, canonical SHA-256 chain (`seq`,`prevHash`,`hash`), tamper/order/gap detection, safe fields only; `guardedModelForGod` + policy BURN actions record decisions; read-only `GET /api/olympus/ledger/decisions`. Odometer (`olympus-odometer/1`): pure `computeLapOdometer` (no fs/network/clock/random, injected now), cycle window = first hop start → last settle, total spend MEASURED from ledger in window, per-hop allocation by token share tagged DESIGN-MATH, no-token hops null, no telemetry → null spend; read-only `GET /api/olympus/odometer?slug=` with safe slug under `<vault>/02_Projects/<slug>` + `requireReadAuth`, strips prompts/reasoning/outputTail/session. Tests: `decision-ledger.test.mjs` 10, `lap-odometer.test.mjs` 9, `audit-closure.test.mjs` 6; battery **96/96 PASS**; hygiene 13/13; kernel untouched. Road: v0.1.52 visible-thinking in Simple/Advanced modes; v0.1.53 C6 narrative/checkpoints; odometer delivered in v0.1.51.
>
> **v0.1.50 truth notes.** Mission 3.0: the three-level disclosure control is gone from the mission shell (`data-act="disc"`, `disc-cycle`, `disc-2/3`, `oly_disc` removed; historical decision records in the data corpus still mention it). The top bar has one **Simple / Advanced** switch; Simple is the default (`body.mode-simple`, persisted in `oly_mode`, keyboard `m`), Advanced adds `body.mode-advanced` revealing `.adv-only` sections (categories, decisions, prep checklist, stack table, risks) and `.l2/.l3` details. Launch opens as a clean landing-aligned home: canonical animated peak/orbit mark (`orb-a`/`orb-b`/`bd`, `brandOrbitA/B`, `brandPulse`, reduced-motion honored), tagline "TEN GODS · ONE LIVING MACHINE / a brain that learns — and forgets on purpose", four quiet metrics, four primary actions, latest measured milestone, local-first note; Corpus footer hidden in Simple. `scripts/f0-menu-manifest.json` + `scripts/menu-audit.mjs` now require `modes:["simple","advanced"]`, `defaultMode:"simple"`. New suite `scripts/mission-mode.test.mjs` (10 assertions); battery **93/93 PASS**; hygiene 13/13; kernel untouched; P1-2 odometer moved to v0.1.53.
>
> **v0.1.49 truth notes.** Task Router + disconnect safety + MED-01 hardening. `src/lib/task-router.ts` (`olympus-task-router/1`) is pure/deterministic (injected `now`, no fs/network/`Date.now()`/`Math.random()`): pre-lane order Broker → cost-caps → BURN guard → entitlement; BURN-only lanes are rejected unless strategy `go-ultra` has an active confirmed BURN session (never a fallback/upgrade); `judge`/`review` block unknown quota with a named reason (D2), write keeps unknown with null limits/`SEED` tag; explicit `local/` lane is the only judgment exception, never automatic fallback; degradation is explicit `{from,to,reason,avoidedCostUsd:null,tag:DESIGN-MATH}`. `guardedModelForGod` routes GO lanes through the pure router (walker/gates/P1-2/cost-caps untouched); `GET /api/olympus/router/preview` is read-only behind `requireReadAuth` and exposes no secrets. `src/lib/atomic-json.ts` adds `atomicWriteJson` (temp+fsync+rename+dir fsync, 0600) and `withFileLock` (O_EXCL + dead-pid stale steal); burn-guard/policy/go-plan/strategy-state use them, and burn mutations re-read inside the lock so concurrent kill+confirm never resurrects BURN. Disconnection harness: `scripts/disconnect-resume.test.mjs` (pause with state, resume without re-running A / duplicate writes / duplicate spend, lock clean) + `scripts/task-router.test.mjs` + `scripts/atomic-write.test.mjs`. Battery **92/92 PASS**; hygiene 13/13; kernel diff vs v0.1.48 empty. Base includes main's security baseline (`auth.ts` strict Host/Origin, `auth-origin-guard`, `docs/PORTFOLIO-SECURITY.md`, `.well-known/security.txt`) and the 3 post-v0.1.48 commits.
>
> **v0.1.48 truth notes.** Policy layer: root `olympus.json` (`olympus.policy/1`, version 1) and `builds/*.json` (`olympus.build/1`: `clean`, `a`, `b`, `c`, `d`) are the declarative policy; canonical SHA-256 hashes are recorded in `~/.olympus/go-plan.json` (`policyHash`, `buildsHash`, combined `hash`). The strategy picker exposes exactly **three modes**: **ECO** (`go-eco`, default), **BALANCED** (`go-balanced`) and **BURN** (`go-ultra`, max quality). Legacy aliases normalize and migrate (`go-budget` → ECO; `go-quality`/`go-max-quality` → BALANCED, never implicit burn; `burn`/`go-burn` → BURN) and internal lanes (`zen-*`, `local`, `free-*`, `custom-*`) are hidden from the policy picker. **BURN is OFF by default**: activation requires explicit `burnConfirm:true` (Settings or `POST /api/olympus/policy`), opens one session capped by policy defaults **$5 / 30 min [SEED]** (clamped to **$25 / 120 min**), expires, has a kill switch (`action:"burn-kill"`), and never bypasses `cost-caps.ts` or the Budget Broker. Builds are user-editable through `POST /api/olympus/policy/builds` with strict whitelist validation; a build requiring a missing subscription is refused at install. The **AppImage is a real clean install**: `prepare-standalone-clean.mjs` + `after-pack.cjs` + `verify-standalone.mjs` enforce **10 gods · 61 demigods · 0 MCP · 0 skills** in `resources/next-standalone`; tools and skills stay lazy opt-in from the Market. Evidence: `scripts/policy.test.mjs`; battery **89/89 PASS** (includes main's merged `auth-origin-guard` security suite); `policy:check` and the clean-install package gate are part of F0.
>
> **v0.1.45 truth notes.** Shell 2.0 is the fullscreen stage: one surface at a time (Apollo, command box, brain, preview, gods, cost, Market) behind a seven-item dock; the brain is a framed box with a filter drawer; the command box is a separate allowlisted console (`/api/olympus/terminal/exec`), never the Apollo chat. The Market is a local catalog hub (MCP plugins, Skills, Builds, References) — installs stay local, never a core marketplace. The clean install contract is `builds/clean.json` (10 gods · 61 demigods · five protocol instincts · 0 MCP · 0 skills; catalogs lazy). Community reference links ride a text-only `#ref=` fragment rendered by the static mission. F0 is closed: D-16 benchmarks are DESIGN-MATH/`design`, menu 24/24 with three disclosure levels, `hy3`/`hy4-preview` recorded as strategy-only, and the README hero + SVGs are version/hash-gated by `screenshots/assets.manifest.json` and `npm run assets:check`. The landing adds the decorative four-state brain atlas (Pure/Medium/Wise/Addicted) with the Compact Brain rule. Runtime 83/83; hygiene all gates PASS (battery included) — the release body carries the measured run.
>
> **v0.1.44 truth notes.** `docs/guide.html` is the canonical corpus: one offline HTML file with a hashed `DTA` data block (sha256 `76cd77b96bb6…`, 305,428 bytes), target host `https://olympus.7badger.com` (landing at `/`, mission at `/mission/`, privacy at `/privacy/`) served by **Vercel free** (project `olympus`, build `node scripts/build-site.mjs` → `dist-site`); there is no VPS. `VERSION` is the single release id; D-14..D-20, the menu audit (24 items) and the lane audit (386-id catalogue) are CI gates. The app shell is minimal: four primary nav items plus Gods/More flyouts and a quieter status bar; six shared themes drive the site and mission; the Electron window shows on boot with a 6s show/center watchdog and packaged icons from `resources/next-standalone/public`; the install/auth wizard uses a pinned SHA-256 download; `/data/olympus.json` plus gzip/Brotli and a verified manifest are public. The repo now keeps 15 root docs (the minimum set); 26 superseded docs were pruned and the mission is the manual. OpenCode v2 is **2.5.1** (isolated gate 15/15 APPROVED). Runtime **83/83**; hygiene **13/13**. The old build trees (21.1 GB) are measured but not deleted without an explicit removal command.
>
> **v0.1.40 truth notes.** Session maps are per project with merge-on-save, a cross-process lock and mismatch refusal. Session reset is scoped to the project; `hard: true` is the explicit admin reset. Manual capacity defaults to 4 walks, 4 previews and 8 tabs. The preview manager probes before mounting, adopts a live preview PID, resolves Node/Bun/Cargo and custom preview commands before the static fallback, and rebuilds build-once previews after frontend artifacts. Every hop carries the project brief. Runtime 74/74; hygiene 9/9.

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

**Apollo rides DeepSeek V4.1 Flash** (1M ctx, 173k req/mo on GO) in every GO strategy — the 1017 line is the planner floor; the old GLM-5.3 "sacred" rule was retired with DeepSeek V4 Pro in v0.0.23. v0.1.48 exposes exactly three visible modes: ECO (`go-eco`, default), BALANCED (`go-balanced`) and BURN (`go-ultra`, explicit session only — see the v0.1.48 truth notes); each keeps its GO and GO Plus map. `go-quality`/`go-max-quality` are hidden aliases that migrate down to BALANCED; `go-budget` migrates to ECO. **Lane truth (v0.1.18):** L4 validates every id against the live `opencode models` catalogue at apply time and refuses dead ids without `--force`; a real 1-token probe on 2026-12-04 verified deepseek-v4.1-flash, mimo-v2.6-flash/pro, hy3, kimi-k3/k3.1-pro, glm-5.3-flash, gpt-5.6/6-luna and hy4-preview. qwen3.7-plus, qwen3.8-flash/max and minimax-m3 answer "OpenCode Go requires an API key"; gemini-4-argon is in the catalogue but its provider route returns HTTP 404 — all four are marked dead in `~/.olympus/lane-health.json` and never assigned a role. **The free-tier clause is RETIRED (v0.0.22)**: the zero-cost path is the `local` strategy (Ollama / LM Studio / vLLM / llama.cpp / any OpenAI-compatible endpoint), where the probe names the model. Atlas runs Hy3 only on Ultra; Eco/Balanced/Budget use Hy4 Flash and Quality uses Hy4 (Zen substitutes GPT 6.1 Sol / GPT 6 Luna because Hy3 is GO-only).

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

> **Editor Bridge:** OLYMPUS does not ship a built-in code editor. Gods edit code by launching the user's preferred external editor (Zed, VSCode, VSCodium, Cursor) on the active project via the Editor Bridge tab. The live terminal is shared between the Electron app and the user's IDE via the Terminal Bridge (port 3740) — see [the living guide](https://olympus.7badger.com/mission/). Agent dispatch + Symphony + instinct system are unchanged.

> **Strategy engine + teams (v0.0.23):** DeepSeek V4.1 Flash (1017) is the preferred lane across the GO strategies — it replaced DeepSeek V4 Pro and GLM-5.3-Flash on the quality roles; BYOK is deleted (every provider, OpenRouter and NVIDIA included, is registered in OpenCode and chosen in the Strategy Builder). A hop's god leads a TEAM: the arsenal directive requires 2–5 independent demigods in one parallel wave, artifact verification, and a synthesis that reports the chain — trivial hops work alone. The MCP arsenal is measured (`scripts/mcp-audit.ts`) and curated to 39 tools by default, measured 2026-11-01 (filesystem, memory, git, context7, sequential-thinking, olympus-craft, github); heavy servers (rea 207 tools, grafana 79, comfyui 41) are opt-in. A campaign's plan declares `hop.mcp`; the run manifest adds the curated baseline, drops known-broken servers, and filters the lane's `opencode.json` before the warm server starts. The old "44 tools" line was the v0.0.30 census; the measured default is 39.

> **Local lane + telemetry (v0.0.22):** the free tier is **retired**. The zero-cost path is **`local`** — the user's own hardware (Ollama `:11434`, LM Studio `:1234`, vLLM `:8000`, llama.cpp `:8080`, or any OpenAI-compatible endpoint). `scripts/local-llm-probe.js` probes all five; `apply-strategy local` wires the `local/<model>` ids into the full 71-agent config and REFUSES with the probe table when nothing answers (see [the living guide](https://olympus.7badger.com/mission/)). Paid paths: the four plan-aware GO tiers (`go-ultra`, `go-quality`, `go-balanced`; the legacy budget entry is hidden and `go-max-quality` is legacy) and the Zen strategies (`zen-max-quality`, `zen-balanced`, `zen-budget` with explicit USD/token caps). Custom strategies are editable (`custom-*`). **Models are lanes; the cable carries context** — the gods share context through Symphony regardless of which pool each god rides. **Sessions are lanes; the disk carries the campaign** (#109's hop runtime) — an architectural task is a DETERMINISTIC SPINE (a script, zero LLM tokens) walking PLANNER-SIZED LLM HOPS (`src/lib/hop-runtime/`): Apollo emits `dispatch-plan.json` (a DAG of coherent hops, default 16k output, planner ceiling 64k, one god each, artifacts on disk), the walker dispatches per hop on the god's lane, verifies deterministic-first (0 tokens), and PARKS on exhaustion with resume — a burst kills one hop, never a 5-minute run. Every instinct gate evaluation is logged to `~/OLYMPUS-VAULT/05_Auto_Learning/shortcircuit-log.jsonl` for live telemetry (see the Short-Circuit Health panel in the God Intelligence Dashboard). Vault TTL pruning prevents unbounded growth (see [the living guide](https://olympus.7badger.com/mission/)).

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

Every version ships its documentation in the SAME release: the living guide is updated in real time as behavior changes, and any other
`.md` the change touched follows. Release notes are published as the **GitHub
Release body for the tag** — never committed as `release-notes-vX.md` in the
repository root (`repo:privacy` enforces it). A tag without its release body,
or a release whose docs contradict the code, is an incomplete release.

## Golden rule — repo minimalism (unslop, effective v0.1.42)

The repository is the code, the gates and the minimum legal/agent surface. The
living guide (`https://olympus.7badger.com/mission/`) carries the explanation,
the empirical data, the flows, the costs, the roadmap and the contribution
entry points. Keep root docs to the 15-doc set: README (+7 localized),
CHANGELOG, ROADMAP, CONTRIBUTING, SECURITY, AGENTS, CREDITS and CLA. Everything
explanatory — architecture, costs, benchmarks, stability, mobile, responsive,
build details — lives in the mission. A new root document requires an explicit
removal; release notes are the GitHub Release body, never a
`release-notes-vX.md` in the root. Every new
project after OLYMPUS inherits this rule.

## Golden rule — one brand mark (effective v0.1.42)

The canonical mark is `public/logo.svg`: a **flat gold peak**, two rings and
three orbital dots. The site header, loader, favicon, mission, README header,
Electron window/tray/dock icon and installer consume it; no gradient
wordmark, no glow, no extra orbit dots and no language pills inside the mark.
The palette is fixed: `#080B12` background, `#0D1322` panel, `#1D2740` line,
`#D4A574` gold, `#E9CDA6` gold-soft, `#DDE2E9` text, `#9BA4B5` dim. The
Electron default theme is `olympus`; the static site and the mission use the
same tokens.

Phased design overhaul: **phase 1 (this release)** is the brand mark, header,
icons, default theme and tokens; **phase 2** is the app-shell reduction
(sidebar, top bar, cards, one primary action per surface, no decorative
glow); **phase 3** is mission/app parity and the same rules on every later
project. A new mark variant must update `public/logo.svg`, the generated PNGs
and the favicons together.

## Golden rule — maximum SEO / social card (effective v0.1.42)

Every public page ships the full social contract, in static HTML or the
Next.js metadata API:

- **Open Graph:** `og:type`, `og:site_name`, canonical `og:url`, `og:title`,
  `og:description`, and an absolute `og:image` on a public `https://` URL —
  **1200×630** (1.91:1), with `og:image:width`, `og:image:height`,
  `og:image:type`, `og:image:secure_url` and `og:image:alt`.
- **Twitter/X:** `twitter:card=summary_large_image`, plus
  `twitter:title`, `twitter:description`, `twitter:image` and
  `twitter:image:alt`.
- **Icons:** PNG favicons at 32 and 192, `apple-touch-icon` at 180, the SVG
  mark as an extra, and manifest icons at 192/512. The square 512 mark is a
  logo, never the primary card.
- **Discovery:** `<link rel="canonical">`, `robots`, `sitemap.xml`,
  `hreflang` for every locale when the page is localized, and JSON-LD
  (`SoftwareApplication` or `Organization`) carrying `logo` and `image`.
- **Cache:** image URLs carry a version (`og.png?v=N`); a new image gets a
  new URL. Validate with the Facebook Sharing Debugger, the Twitter Card
  Validator and the LinkedIn Post Inspector, then re-scrape.
- **Per page:** unique title and description; no placeholder image, no
  relative URL, no auth. The same contract applies to every later project.

## Golden rule — assets move with the release (2026-12-14)

Every release refreshes the README screen, `public/header.svg` (animated
mark), and the SVG/flowchart affected by the change. Screens and diagrams are
version-stamped; a stale screen/diagram is an incomplete release. Before
deleting a public asset or an export, search every reference; the same release
removes the dead file. The periodic sweep is part of the release checklist,
not an optional cleanup.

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

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
