# Changelog

All notable changes to OLYMPUS are documented in this file.

## [v0.2.14] — 2026-12-24

- **Strategy-controls POST guards (R-11).** Every `strategy-controls` POST response (`set-payg`, `set-cloudflare-payg`, `set-opencode-payg`, `set-free`) now carries the updated `guards` summary, so callers see PAYG state without a second GET; `guardrails-gates` asserts it on enable and revoke.
- **Project-state summary (R-10).** `npm run projects:state` now prints a one-line health summary (`dirty`, `no-git`, `stale-supervisor`, `parked`, `next`, `pending-hops`) and includes the same `summary` object in `--json`; `project-state` test covers populated and empty summaries.
- **Ledger 24h summary in guardrails (R-11).** `buildGuardrailsSummary()` now includes a read-only 24h ledger view (`rows`, `rows24h`, `spend24hUsd`, `tokens24h`) from `metrics/cost.jsonl`; Model Pulse exposes it in the guardrails pill (`data-ledger-spend24h`) and tooltip. `guardrails-summary` covers empty, recent and older-than-24h rows.
- **Battery suite selection (R-09).** `scripts/battery.mjs` supports `--list`, `--help` and `--only`/`--suite <csv>` (exact or substring, case-insensitive) so focused checks can run without the full sweep; unknown arguments or an empty selection fail closed. New `battery-select` suite runs in core CI.
- **Global approval hint (R-08).** When turns await approval, the Global composer shows a localized hint naming **Aprovar e executar** and the explicit approval command.
- **Mobile session expiry (R-07).** On boot the mobile app clears a finite session that expired while closed (`mobileSessionExpired`) and shows a localized “session expired” message in all 9 languages instead of presenting a stale connected state; `mobile-session-cookie` test extended.
- **i18n guard in core CI.** `i18n-strict` now runs in the hermetic core suite, catching hardcoded accented UI strings before merge; the Global/Model Pulse labels use the repo's accent-free inline style.
- **Voice barge-in (R-06).** New `stopSpeaking()` pauses the current neural audio and cancels browser speech; `speakAs` calls it before a new reply so a new answer interrupts the previous one, and turning Global voice off stops playback immediately. `voice-fallback` covers SSR safety and the wiring.
- **Global turn labels and approval count (R-08).** Global Console renders localized human labels for turn states (na fila / rodando / respondido / bloqueado / interrompido / atenção) while keeping `data-turn-status` raw, and shows an “N aguardando aprovação / awaiting approval” chip derived from `attention` turns.
- **GitHub release artifacts (R-09).** The Release workflow now writes `SHA256SUMS-v<version>.txt` and uploads the verified AppImage, `latest-linux.yml` and checksum as the `olympus-linux-<sha>` artifact (`if-no-files-found: error`, 14-day retention), so a release can be built and published from GitHub without a local heavy build. New `release-artifacts` suite runs in core CI.
- **Visible guardrails (R-11).** Model Pulse now carries a read-only guardrails pill showing BURN (off/on/kill switch), Astra (explicit permission vs granted), shared PAYG and cost-cap state, sourced from `buildGuardrailsSummary()` (burn-guard, astra-permission, owner-consents, cost-caps) with `data-*` attributes for UI checks. `/api/olympus/strategy-controls` GET exposes the same `guards` object. New `guardrails-summary` and `guardrails-gates` suites run in core CI; the latter verifies BURN is blocked by default/without `confirm: true`/after expiry, Astra stays blocked while pending/expired/revoked, and PAYG on/off is reflected by the route.
- **Mobile full-shell exchange (R-07).** The shell token exchange retries a transient 5xx/network failure once and surfaces the real 401/403/HTTP reason via toast instead of silently staying on the 401 shell; the hash is stripped only by the success reload. `mobile-companion` M-24 covers the retry and error path.
- **Mobile session lifetime (R-07).** The paired-device full-shell exchange now sets the `olympus_token`/`olympus_shell` cookie `Max-Age` from the device's finite `expiresAt` (infinite devices keep the 30-day default) and returns `expiresAt` in the response; auth still verifies and revokes on every request. New `mobile-session-cookie` suite in core CI covers 24h, infinite and revoked cases.
- **Voice fallback reliability (R-06).** The free edge-tts lane tries known-good English/Japanese voices first (Brian before Andrew, which failed in the v0.2.13 baseline) and demotes any recently failed voice to the end of the same-gender pool for 5 minutes instead of paying its timeout on every request; a success clears the cooldown. New `voice-fallback` suite runs in core CI.
- **Project-state inventory (R-10).** New read-only `npm run projects:state` (`scripts/project-state.mjs`, `--json` supported) lists each vault project's git branch/head/dirty/untracked counts, dispatch plan/next, hop progress/park, supervisor status (stale `running` flagged) and walk-lock holder without writing, starting or killing anything. New `project-state` suite runs in core CI.
- **Battery memory admission (R-04).** The local battery now reads host memory/swap before every suite (same thresholds as `memory-pressure.ts`), waits up to `OLYMPUS_BATTERY_PRESSURE_WAIT_MS` (default 60s) for room, and declares a suite `unverified` instead of starting heavy work under pressure; the summary reports pressure-unverified suites and exits `2` for a partial run. New `host-pressure` suite runs in core CI.
- **Global approval loop (R-01).** Explicit approvals such as “Aprovado, desenvolva um de cada vez”, “Autorizo a sessão e a execução deste plano”, “Pode executar” and “Siga” are recognized as operational resume commands (real tasks such as “Implemente o painel…” still go to Apollo). When a project's latest Global turn is `attention`, the approval continues that same conversation with the unattended directive so Apollo executes instead of presenting the plan again; targets fall back to pending attention turns, then campaigns on disk, and `stopOnAttention` halts the serial queue before the next project. The Global console now shows a persistent send error when a prompt cannot be routed or a turn is still running, and an `attention` turn exposes a one-click **Aprovar e executar / Approve & run** action.
- **Packaged runtime integrity (R-02).** `sync-standalone-assets` copies `sqlite-vec` and every installed `sqlite-vec-*` platform package into the standalone tree. `verify-standalone` now resolves `sqlite-vec` from the standalone, requires a non-empty platform binary before boot and asserts the detached walker still requires it; the isolation fixture fails closed when the binary is absent.
- **Portable onboarding (R-05).** `/api/olympus/onboarding` reads and writes `<OLYMPUS_HOME>/onboarding-completed` (default `~/.olympus`), so isolated runs and screenshot captures no longer inherit the real user's wizard state; new `onboarding-home` suite runs in core CI.
- **Truthful supervisor and lock state (R-03).** `/api/olympus/walk/supervisor` reconciles a persisted `running` state with a dead PID to `failed` (naming the PID) and clears stale walk locks without touching a live holder; new `supervisor-state` suite runs in core CI.
- **Roadmap and Mission — v0.2.13 friction audit.** The session retrospective is recorded as R-01..R-12 in the living guide data (`DTA.v0213.frictions`), the Mission roadmap (`DTA.road`) and the forward table in `ROADMAP.md`. The next cycle is reliability-first: **v0.2.14** closes the Global loop, packages and verifies the runtime, reconciles supervisor/lock state, budgets resources and honors `OLYMPUS_HOME`; **v0.2.15** hardens voice, mobile full shell and terminal UX; **v0.2.16** covers battery/CI truth and project-state hygiene; **v0.2.20** adds visible consent/guardrail evidence. `docs/OWNER-BENCHMARKS.md` keeps the measured v0.2.13 baseline; planned rows stay `SEED` until measured.

- **Release surfaces (v0.2.14):** version, changelog, living guide data, 9 READMEs, roadmap, owner benchmarks manual, patch notes, stable/releases/versions/android/hygiene manifests, and fresh APK/AppImage for v0.2.14.

## [v0.2.13] — 2026-12-24

- **ECO/MODERATE/BURN no AppImage:** when `opencode.json` lives on the read-only squashfs mount, the strategy route now persists the authoritative state without trying to rewrite the mount; mode switches no longer fail with 500.
- **Free no Global:** owner override (`~/.olympus/free-lanes-owner-override.json`) unlocks connected free lanes with pending canary/estimated quota and injects OpenCode `opencode/deepseek-v4.1-flash-free` as the first write lane; default without the file stays fail-closed.
- **Workers PAYG:** owner consent (`~/.olympus/cloudflare-payg-consent.json`) enables the Workers executor fallback for blocked GO/ChatGPT turns; cost caps still apply and BURN remains explicit.
- **Build box + Global Parthenon:** the status bar and Global header expose a dynamic model-build dialog (phase models, per-god build, active preset selector) and the Global Parthenon is now a collapsible right-side rail matching project terminals. The dialog's fetch effect uses a ref for `onClose`, preventing the render/fetch loop that froze the build screen.
- **Single terminals follow the Global pattern:** every project terminal now shares Apollo Global's compact header (ECO/MODERATE/BURN switch, project-scoped build box, live model badge), the Model Pulse connection strip, a singular `Project · 1` strip and the compact Atlas/Apollo Parthenon deck in the project rail (visible on desktop even in the compact Apollo surface). Project tabs, custom screens and the compact surface all render the same updated terminal.
- **Shared PAYG toggle (Workers + OpenCode):** Model Pulse and the build box expose a PAYG switch that writes the owner's local consents for Cloudflare Workers AI overage and OpenCode credits (Go Extra Usage and `opencode/*` lanes), honored in ECO/MODERATE/BURN while cost caps, the BURN guard and the local neuron ledger still apply.
- **Voice + 9 languages:** edge-tts voice pools now cover Arabic and Korean, the pt-BR pool no longer selects the retired Andrew Multilingual voice, and each request falls back across the same-gender pool before the browser voice; faster-whisper accepts ar/ko; the user's chosen UI language overrides stale per-session language detection in the strategy block.
- **Mobile APK/webview:** the full Shell 2.0 opens from a paired device (device credential exchanged for the httpOnly session cookie + shell marker), mobile auth headers/allowlist cover language, version, theme, Model Pulse, warden and tunnel, and the mobile project view shows Model Pulse + PAYG with the compact Parthenon deck.
- **Landing + repository screens:** landing screens (all themes) and the README hero recaptured from the current build; the old v0.2.8 "What's new" modal is gone and the manifest is refreshed.

- **Release surfaces (v0.2.13):** version, changelog, living guide data, 9 READMEs, roadmap, owner benchmarks manual (`docs/OWNER-BENCHMARKS.md`), patch notes, stable/releases/versions/android manifests, hygiene, landing screens (all six themes), README hero, APK and AppImage refreshed for v0.2.13.

## [v0.2.12] — 2026-12-23

- **Compact Apollo Global.** The Global console is minimal by default: one status row for Astra/Sol/executor, collapsible Atlas and DEV panels, compact project chips, only the three newest messages visible (older history collapsed), and a tighter header/composer. The chat history stays intact and expands on demand.
- **ECO / MODERATE / BURN in Global.** A visible routing-mode switcher reads the live strategy, applies the mode with the same pause gate as Settings, persists the matching preset, and opens the explicit BURN confirmation dialog. Changes propagate to every open surface.
- **Smart GPT + Free connection.** The compact connection row in Apollo Global shows GPT (Astra/Sol and 5h/month quota) next to Free (active/off, eligible/total and the real blocking reason) with a one-click Free toggle. The smart route uses Free for eligible writes, Sol 6.2 as the write fallback and for planning/review, and Astra only with explicit estimated permission; Free never plans, reviews or judges and stays fail-closed on consent, canary, quota and training policy.
- **Packaged runtime data roots.** Free-lane data, free-radar prices, community radar and the weekly BenchLM/Community evidence now resolve from the standalone directory when `OLYMPUS_ROOT` points at the AppImage mount root. Packaged MODERATE presets therefore select Astra 6.3 for planning/review and Sol 6.2 for writing. `resolveRuntimeRoot()` now fails closed with a typed error when no candidate carries the marker (an explicit root is authoritative), and callers degrade safely instead of reading an invalid root.
- **Talent wiring.** Curated talent presets now resolve only live demigods, existing skills and enabled MCPs (no archived agents or disabled MCPs); the deterministic hierarchy benchmark goes from 1/8 to 8/8 wired with zero LLM calls.
- **DEV workflow and quota fixes.** Disabling or signalling the background DEV loop aborts an in-flight `tsc` validation and exits promptly (with a bounded `SIGKILL` escalation in the API). The ChatGPT usage parser accepts the newer "Weekly limit" label as the second quota window and ignores plan-price lines such as `R$99.90 / month` when locating that window.
- **Release surfaces.** Version, changelog, guide data, READMEs, manifests, screenshots manifest, APK and AppImage refreshed for v0.2.12.

## [v0.2.11] — 2026-12-22

- **Permission-first routing.** ECO, MODERATE and BURN are driven by weekly BenchLM.ai and Mission Community evidence. ECO prefers Sol 6.2 plus eligible Free endpoints; MODERATE uses Astra 6.3 / Sol 6.2 by limits; BURN is explicit and session-scoped. Astra always requires an explicit, expiring permission with a spend estimate, and no automatic PAYG is ever selected.
- **Free lanes are gated end to end.** Consent, freshness, a passed canary, a connected provider, confirmed quota with known local usage and data-training rules are all required. Free lanes never plan, review or judge. Cloudflare Workers AI dispatch stays blocked until a zero-overage limit can be verified; the local UTC-day neuron ledger remains visible and fails closed.
- **Live strategy controls.** ECO/MODERATE/BURN and Free changes require paused execution and propagate across Global, project terminals and other windows. Project-scoped writes, global defaults and explicit hop overrides are preserved.
- **Mission focus.** Eight public views remain (Launch, Library, Costs, Benchmarks, Community, Roadmap, Flows, Simulations); personal Vault/Studio/Audit views, prepboard and local mutation/import/export controls are removed. The live version comes from release metadata and the mobile hero icon is centered.
- **Runtime.** OpenCode 2.6.7 is pinned, the packaged walker is bundled for standalone/AppImage builds, and Model Pulse attributes dispatch to the current hop attempt instead of a prior settled telemetry row.

## [v0.2.10] — 2026-12-22

- **Apollo Global operacional e interativo.** Aprovação, retomada e consultas de `running` são comandos locais determinísticos; a fila é serial e ordenada, com parada em bloqueio, reconciliação de pausas/locks/`inFlight` e registro de checkpoint. O Global ganhou voz, microfone, cabeçalho de execução e **Model Pulse**: modelo ativo por deus, executor, fases de planejamento/arquitetura/revisão com Astra e fallback Cloudflare.
- **Cota GPT via navegador.** A página autenticada do ChatGPT pode ser lida no frame; somente os percentuais de 5h e mensal são enviados ao OLYMPUS e armazenados com proveniência. Quando a API oficial falha, essa âncora alimenta a avaliação de cota do Astra.
- **Walker empacotado e seguro.** O walker é empacotado como `scripts/walk-lane.cjs` no standalone/AppImage; o processo destacado não derruba o servidor warm compartilhado ao sair. O AppImage v0.2.10 inclui as correções de reabertura.

## [v0.2.9] — 2026-12-22

- **Global recovery and memory safety.** Apollo Global serializes campaigns across projects, binds OpenCode v2 sessions to the selected project (requiring the API's returned `location.directory`), skips automatic previews, and requires explicit review before resending an interrupted turn. Low RAM or high swap delays new work using the shared admission thresholds. A single-host machine runs one campaign and one hop at a time; the spawn transport uses `--standalone` so a shared service does not retain one MCP fleet per project. Walker memory waits no longer hang after the final hop.
- **Phase routing.** Optional `OLYMPUS_PHASE_ROUTING=1` prefers GPT-6.3 Astra for planning, architecture, audit, review and judgment, and Cloudflare Workers AI DeepSeek V4.1 Flash 1214 for implementation. A short isolated OAuth availability probe (5-minute cache) confirms access only; remaining quota stays unknown. Provider limits, hard budget blocks, explicit project overrides and local models are respected; there is no automatic PAYG or BURN fallback. The user launcher enables the flag by default.
- **Provider compatibility fix.** The olympus-router plugin no longer places OLYMPUS-private `olympus_instinct_gate` / `olympus_skill_search` telemetry into provider request options (OpenAI-compatible endpoints rejected them). Local short-circuit logs and system-prompt hints remain; the v2 adapter filters internal keys defensively.
- **Packaged entitlements registry.** The standalone/AppImage now carries `prices/providers.json`, and the registry lookup falls back to the Next server cwd when `OLYMPUS_ROOT` is the mount root. Review/plan turns in the packaged app resolve the same entitlement gates as source runs; if GO entitlements are unavailable, phase routing can still select verified Astra/Workers AI lanes.
- **Safe project and lock handling.** `resolveDispatchCwd` has strict mode for real dispatches, so a missing project directory cannot silently route a prompt into the workspace lane. OpenCode recovers dead-owner and malformed/empty lock debris after the atomic-create window, keeps live owners, and stores pid/lock files with owner-only permissions. The runtime no longer overwrites an existing project `opencode.json` from the packaged clean-install root. Model-selection failure stops the prompt instead of continuing on the default model.
- **One-shot and lock fixes from the initial candidate.** `isModelId` accepts provider-prefixed ids with `@namespace` and multiple slashes, so a quota-blocked GO turn pins `cloudflare-workers-ai/@cf/deepseek-ai/deepseek-v4.1-flash-1214`. New `scripts/v0209-recovery.test.mjs`; fresh APK v0.2.9 (versionCode 209) and AppImage.

## [v0.2.8] — 2026-12-21

- Skills and MCP screens now read the effective arsenal: active project `.opencode/skills`, OLYMPUS root, and `~/.config/opencode/skills`, following symlinks and deduplicating by name. The AppImage no longer reports 0 skills/MCPs from its read-only clean-install template.
- The status-bar API Keys button is back. Keys are stored locally in `~/.olympus/api-configs.json` (0600), injected into spawned OpenCode processes, and saving a complete key set auto-enables the matching MCP (Brave, GitHub, Figma, Grafana). Keyless MCPs start disabled instead of failing on connect.
- MCP add/sync/toggle/health/diagnostics use the effective writable `opencode.json` (global user config in the packaged app, repository config in development). New `scripts/v0208-arsenal.test.mjs`; fresh APK v0.2.8 (versionCode 208) and AppImage. Mission community talent sharing is recorded as the next step.

## [v0.2.7] — 2026-12-21

- Apollo Global now auto-selects the best verified provider when the preferred lane is quota-blocked: ChatGPT (fresh positive quota) → Cloudflare Workers AI DeepSeek V4.1 Flash 1214 → GLM 5.3 → GPT-OSS 120B. The fallback is recorded as a visible degradation and never uses PAYG or BURN. Disable with `OLYMPUS_AUTO_PROVIDER_FALLBACK=0`.
- The quota gate names the exhausted window (5 h, weekly or monthly) instead of a generic rate-limit. Global explains the block in plain language and hides stale v0.2.5 queue badges while keeping history and drafts reusable.
- New `scripts/v0207-provider-fallback.test.mjs`; fresh APK v0.2.7 (versionCode 207) and AppImage. Cloudflare Workers AI token/account verification is the free hard-ceiling gate; ChatGPT remains gated by its own fresh quota. Physical Android and live external HTTPS remain pending.

## [v0.2.6] — 2026-12-21

- Apollo Global dispatches complete prompts through the project action runtime, retains separate sessions and shows results, interruptions and pending approvals. Select destinations for long or multi-project requests. Reuse an old message as a draft to review before sending. `/status` reads a local project brief.
- Fixed the Global refresh loop. The Companion dialog leaves the draggable desktop bar, bounds requests, selects a LAN address and uses one-use links for HTTPS. Tunnel startup can be cancelled. Disconnecting all devices invalidates outstanding codes.
- Android requests microphone access only for the paired HTTPS origin. Physical device verification remains pending.
- Restored the two rotating rings, flat peak and three orbital dots. Regenerated theme captures and app icons. Mission and the landing read milestones from the guide.

## [v0.2.5] — 2026-12-21

- **Companion pairing fix (`src/lib/auth.ts`, `mobile-pair-dialog.tsx`):** the LAN bind (`0.0.0.0`) makes NextRequest carry the server's own LAN host while the browser reaches it via localhost/127.0.0.1; `resolveMobileRequestOrigin` now builds the origin from the strictly validated Host header (Origin must match), so the desktop Mobile companion gets real one-use `#pair=` codes instead of the legacy token fallback — infinite/timed sessions, new pairing codes, device listing and disconnect all work. Dialog requests are bounded by a 12s AbortController timeout so a slow host can never freeze the companion UI.
- **Modern minimalist theme-aware icon (`public/logo.svg`, `themed-logo.tsx`, `animated-mark.tsx`, `theme.ts`, `electron/desktop-notify.ts`, `electron/desktop-icon.ts`, `public/olympus-loader.svg`, `landing`, `docs/guide.html`, `android/assets/setup.html`):** one thin ring + the solid peak + one orbital dot on a **full-bleed midnight tile** (no rounded/transparent border, so mobile favicons, launchers and the system Resources view never show a white frame) with the complete OLYMPUS mark; colors follow the active theme on desktop (status bar, window/tray/dock, notifications, `.desktop` + freedesktop hicolor app icons), mobile (`/m`, `/m/widget`, APK splash/setup/launcher + Android 8+ adaptive icon), and the landing/mission favicons (regenerated PNG/ICO + cache-bust v5).
- **Dynamic browser & live-preview power (`webview-power.ts`, `browser-box.tsx`, `preview-surface.tsx`, `live-preview.tsx`, `custom-frames.tsx`, `settings-dialog.tsx`, Electron IPC):** user-configurable **Dynamic** (default: only the browser tab / live preview visible on screen stays live at 60 FPS; hidden tabs and off-screen/minimized previews unmount and free their guest renderer RAM) or **All live** (every mounted tab/preview stays live). Live guests run unthrottled/unmuted; sleeping guests are throttled/muted via main-process IPC.
- **Docs / Mission / release:** 9 READMEs, guide DTA + roadmap v0.2.5, ROADMAP, CHANGELOG, patch notes, stable/versions/releases/android/hygiene, landing metadata, screenshots manifest and release assets refreshed; roadmap remains through v0.3.0.
- **Evidence:** new `scripts/v0205-features.test.mjs`; full battery green; hygiene 13/13; landing v5; companion API smoke (secure pairing, sessions, self-revoke); fresh AppImage + APK. Kernel, gates, cost caps and quota policy untouched; physical-device pairing test remains pending.

## [v0.2.4] — 2026-12-21

- **Mobile design overhaul (`src/app/m/page.tsx`, `mobile-qr-scan.tsx`, `i18n-mobile.ts`):** new minimalist Apollo-Global-first mobile companion; Global is the default lane (Apollo Global state/chat) with per-project mode one tap away; conversation and voice are Apollo-only on both webview and APK (including `/m/studio` and companion notifications); persistent scoped credential; redesigned details/briefing/terminal/preview sheets; camera QR pairing on the connect screen.
- **APK pairing, splash and sessions (`android/assets/setup.html`, `OlympusActivity.java`, `PairingClient.java`, `mobile-device-pairing.ts`, `mobile-device-store.ts`, `/api/olympus/mobile/*`, `mobile-pair-dialog.tsx`):** initial APK screen is the centered spinning OLYMPUS mark with no text except the version; the pairing screen is theme-aware across all 6 landing themes and 9 languages with QR scan, clipboard paste and HTTP(S) link pairing; the desktop Mobile companion chooses an infinite or timed session (24 h / 7 d / 30 d), shows the QR + copy HTTPS/HTTP link, creates new pairing codes, lists paired devices/sessions and disconnects one or all; device self-disconnect revokes the server credential; direct HTTP(S) pairing works end-to-end; APK camera permission and versioned WebView UA.
- **Landing mobile + theme screens (`landing/index.html`, `capture-landing-themes.mjs`, `landing/screens/themes/*`):** `apk-setup.png` is captured per theme (olympus, vampire, celestial, paper, bloom, mint) and swapped by the landing theme selector; mobile web/APK screenshots refreshed; mobile copy/captions updated; BURN warning stays removed (27-figure gallery).
- **Repository privacy / `.gitignore` audit:** `.gitignore` now ignores APK/AppImage/deb/rpm/vsix/keystore/signing/local config artifacts and restores the public quickstart docs referenced by the README (`docs/quickstart/*`, `docs/HYGIENE.md`, `docs/PORTFOLIO-SECURITY.md`); audit found no tracked secrets and `repo:privacy` stays green.
- **Docs / Mission / release:** 9 READMEs, living guide DTA + roadmap v0.2.4, ROADMAP, CHANGELOG, patch notes, stable/releases/android/versions JSON, landing metadata, screenshots manifest and release assets refreshed; roadmap mission remains through v0.3.0.
- **Release artifacts:** Linux x86_64 AppImage + `latest-linux.yml`, signed Android APK (v2/v3) and `SHA256SUMS`.
- **Evidence:** new `scripts/v0204-release.test.mjs`; full battery green; hygiene 13/13; landing v5; APK verified with apksigner/aapt2; docs/guide/regen; kernel, gates, cost caps and quota policy untouched; physical-device pairing test remains pending.

## [v0.2.3] — 2026-12-21

- **Global orchestration validation:** exercised `/api/olympus/global/chat` with two projects — Apollo Global routed the prompt by project mention, opened the first target, queued one `[Apollo Global]` prompt per project, persisted the global conversation and left project terminals without any per-project global toggle. Global stays pinned in the status bar and inside Creativity's Global view.
- **Mobile / APK / webview validation:** signed APK rebuilt from the release tree; `/m` web companion remains Apollo-only with persistent localStorage credential, APK UA gets the full mobile deck, and the pairing setup screen stays 9-language. Physical-device pairing test remains pending.
- **Real screens & README:** README hero replaced with the clean real OLYMPUS capture (`screenshots/olympus.png`); all 31 landing screens are hashed in `screenshots/assets.manifest.json`.
- **Docs / README / Mission regenerated:** 9 READMEs, guide + DTA, ROADMAP forward plan, CHANGELOG, patch notes, stable/releases/android JSON and landing metadata updated; roadmap mission now runs through **v0.3.0** (v0.2.2 Landing v5, v0.2.3 global/mobile validation, v0.3.0 research-driven next horizon).
- **Release artifacts:** Linux x86_64 AppImage + `latest-linux.yml` updater metadata, signed Android APK (v2/v3) and `SHA256SUMS`.
- **Evidence:** new `scripts/v0203-release.test.mjs` plus v0201/v0202 suites and landing v5 test; `tsc`, docs, guide, menu audit and hygiene 13/13 green. Kernel, gates, cost caps and quota policy untouched.

## [v0.2.2] — 2026-12-20

- **Landing v5 — unslop (`landing/index.html`, `landing/i18n.js`):** removed the overlay mascot canvas/script and the fake skeleton prints; tightened copy and layout.
- **Button unfold/compact:** the guide opens with the **Unfold the whole machine** button and closes with **Compact** (no hover auto-unfold); the unfolded guide grows to every feature card plus a full real-screen gallery.
- **Real screenshots everywhere:** 31 clean English screenshots captured from the running OLYMPUS with no project (`landing/screens/*.png`): Apollo, Terminal, Brain, Live Preview, Gods, Cost, More, LLM Strategy, Skills, Demigods, Benchmarks, Vault, Activity, Logs, Craft, References, MCP, Market, Market Agents, Settings, Routing presets, Apollo Global, Guide, Guide presets, BURN warning, What's new, Pattern Studio, Pattern Studio Global, Mobile APK, Mobile Web (Apollo-only) and APK pairing. They appear in the main sections (install, walk, pantheon, mission, mobile, receipts), on all 18 feature cards and in the **Every screen, real** gallery. Mobile webview + APK screens show how the app and the webview look.
- **Real brain simulation (`landing/brain-data.js`, `landing/brain-sim.js`):** the Brain section now renders the real graph snapshot captured from the running app (`/api/olympus/graph`: 163 nodes · 160 links, gods/skills/knowledge/instincts) with simulated **Pure / Medium / Wise / Addicted** states and the Compact Brain target; theme-aware canvas, stable/reduced-motion respected.
- **Unique sequential numbering:** 00 Install, 01 Walk, 02 Pantheon, 03 Brain, 04 Mission, 05 Mobile, 06 Receipts, 07 Features — connect and curation no longer repeat numbers.
- **Minimalist download:** the desktop release card is focused on the Download AppImage action (version + release notes/all releases only); SHA blocks, copy commands and verbose notes were removed from the desktop and mobile cards.
- **Mobile next to Download at the top:** a Mobile APK button sits beside Download in the header and beside Download the latest release in the hero.
- **Updated connect:** removed OpenCode Zen; tabs are now **OpenCode Go**, **ChatGPT Plus (Codex OAuth)**, **Cloudflare Workers AI** (API token + account id) and **Local** — in 9 languages.
- **Roadmap to v0.3.0:** guide/ROADMAP forward plan now carries v0.2.2, v0.2.3 (global orchestration hardening + mobile/APK/webview validation) and v0.3.0 (research-driven next horizon).
- **Docs/screens/README/Mission:** landing test rewritten for v5; build-site copies real screens + brain simulation scripts (no texugo overlay); docs, 9 READMEs, guide/DTA, patch notes, stable/releases/android JSON regenerated; `landing/screens` hashes added to the assets manifest.
- **Evidence:** `scripts/landing.test.ts` (v5), `scripts/v0201-features.test.mjs`, `scripts/v0202-features.test.mjs`; `tsc`, docs, guide, menu audit and landing checks green. Kernel, gates, cost caps and quota policy untouched.

## [v0.2.1] — 2026-12-20

- **Tooltips (`global-tooltip.tsx`):** theme-driven surface (uses the active theme's CSS variables for background, border, text, glow and accent bar), a pointer arrow, and a 16px gap so tips stay clear of icons.
- **Icons & pinned panes (`activity-bar.tsx`, `surface-stage.tsx`, `olympus-store.ts`):** Vault uses the Library (books) icon everywhere and Talents keeps the Gem (jewel); secondary icons are unique; LLM Strategy and Skills are pinned in the dock by default; the Skills pane is back.
- **Skills & Demigods (`skills-demigods-pane.tsx`, `/api/olympus/skills`, `/api/olympus/demigods`, `authoring.ts`):** verify every skill and demigod prompt, preview them and author new ones with a mandatory provenance URL + websearch evidence URL and quality gates (kebab names, headings/sections, no path traversal). Creation syncs the demigod registry. The `olympus-skill-author` and `olympus-demigod-author` tools now require websearch `sources` and refuse ungrounded entries.
- **Guide / What's new (`onboarding-wizard.tsx`):** single close X (default dialog close disabled), open-book icon matching the three-dots menu, selected options highlighted in the current OLYMPUS theme colour, and BURN confirmed through the themed interactive dialog instead of window.confirm.
- **Settings presets (`settings-dialog.tsx`, `burn-confirm-dialog.tsx`, `campaign-lock.ts`):** ECO / BALANCED / BURN are concise clickable boxes (no scrolling textareas) that activate the real strategy through `/api/olympus/providers/gods`; the selected box uses the theme colour; changes are locked while a campaign is running (lock badge + tooltip; pause to change) and the lock also applies to the onboarding presets. BURN requires an explicit acknowledgement checkbox in the themed dialog.
- **Live model badge (`project-strategy-badge.tsx`, `model-display.ts`, `/api/olympus/strategy`):** the terminal chip shows the live model with its version suffix (e.g. `deepseek-v4.1-flash-1214`), polls and listens to strategy changes, and no longer truncates the version.
- **Apollo Global (`global-console.tsx`, `global-orchestrator.ts`, `/api/olympus/global/state|chat|resume`):** pinned in the status bar as the single global lane (no project terminal autonomy toggles). Apollo Global receives the intent, selects targets (explicit selection → mentioned project → all projects → active project), opens the first target, queues one `[Apollo Global]` prompt per project and keeps a local conversation history. Global unattended lives in the Global console.
- **Creativity (`immersive-panel.tsx`, `studio/converse`):** only Apollo is selectable — the god selector and god switching are gone and the server enforces Apollo with a warmer, human/organic prompt. The center OLYMPUS logo is animated (breathing mark, rotating rings and orbiting dots; disabled under stable/reduced motion). A Global toggle in the studio shows every project as a constellation/list and routes the conversation through Apollo Global; project tabs still switch to project view dynamically.
- **Evidence:** new `scripts/v0201-features.test.mjs` and `scripts/v0202-features.test.mjs`; `tsc`, docs, landing, menu audit and i18n audit green. Kernel, gates, cost caps and quota policy untouched.

## [v0.2.0] — 2026-12-20

## v0.2.0 — the release

- **Release verification (`src/lib/release-020.ts`):** `verifyRelease` checks version 0.2.0, tag v0.2.0, the four required assets (AppImage, latest-linux.yml, APK, SHA256SUMS), SHA-256 format, regenerated docs (9 READMEs + guide) and that builds A–D were tested before a release may be marked stable.
- **Builds A–D tested fallback matrix:** A = OpenCode Go → local; B = ChatGPT Plus (Codex OAuth) → local; C = OpenCode Go Plus only → local; D = Go Plus + ChatGPT Plus → Go Plus → ChatGPT Plus → local. Every fallback is subscription-safe or local — **never automatic pay-as-you-go**.
- **Branch policy for work on OLYMPUS itself:** use an `olympus/self-dev-*` branch, never push directly to `main`; merging to `main` requires explicit review, with the last stable tag as fallback.
- **API (`/api/olympus/release`):** read-auth config/matrix; write-auth `verify`, `self-dev` and `fallback` — pure validation, no I/O.
- **Release artifacts:** Linux x86_64 AppImage + `latest-linux.yml` updater metadata, signed Android APK (v2/v3), `SHA256SUMS`, annotated tag `v0.2.0`, regenerated guide/DTA, ROADMAP, CHANGELOG, patch notes, stable/releases/android JSON, screenshots manifest, landing v4 notes and 9 READMEs.
- **Also in this release (v0.1.75 → v0.1.99):** Landing v4 (hover-unfold huge guide with prints and config tips, 00–07 numbering, latest-only download, APK-only mobile, 9 languages incl. Korean); Symphony 2026 (`return_to(god, slice)`, one writer per surface, layered review, ≤2 cycles, 30% quality cap, 89.7% cache floor); artifact dispatch + routed previews + Blender/Godot/Playwright MCP canary (opt-in, default-off, kill switch); sealed vault (per-category compression, verify-before-discard, memory fallback, AES-256-GCM/scrypt export/import); community exchange encrypted capsules (secret refusal, review quarantine, approved import); Callimachus composite score, deterministic daily discovery, post-canary quick-circuits, benchmark intake and price ledger; A/B/C/D+F experiment on a fixed six-task set with a deterministic published baseline; final calibration, pruning and feature freeze.
- **Evidence:** new `scripts/v0200-features.test.mjs` plus v0176/v0180/v0185/v0188/v0190/v0195/v0199 suites; `tsc`, docs, guide, landing, menu audit and hygiene gates green. Kernel, gates, cost caps and quota policy untouched; physical-device pairing remains pending; no quota claim.

## [v0.1.99] — 2026-12-20

- **Feature freeze (`src/lib/freeze-2026.ts`):** from v0.1.99 the primary surfaces and secondary panes are frozen until after v0.2.0; `guardChange` allows only `bugfix`, `docs`, `tests`, `release-engineering`, `security` and `calibration` changes and refuses new or frozen surfaces with a named reason.
- **Pruning:** `planPruning` never touches protected areas (kernel, gates, cost caps, quota, privacy, security, auth); used or explicitly kept items stay; unused default-on items become **opt-in** (never deleted); only unused non-protected opt-in items are marked prune candidates.
- **Calibration:** `calibrateLanes` orders lanes by composite score (price tie-break), excludes stale prices, and derives `minQualityScore` and `maxBlendedPriceUsd` thresholds from fresh medians.
- **API (`/api/olympus/freeze`):** read-auth config; write-auth `guard`, `prune` and `calibrate` — pure validation, no I/O.
- **Evidence:** new `scripts/v0199-features.test.mjs` (7 checks); `tsc`, docs, landing and guide checks green. Kernel, gates, cost caps and quota policy untouched.

## [v0.1.95] — 2026-12-20

- **Fixed task set (`src/lib/experiment-2026.ts`):** six tasks (fix a failing test, add a validated API route, audit a dependency, refactor a duplicated component, write a deterministic E2E check, update docs) with categories and acceptance criteria, hashed by `taskSetHash()` so every build runs the same set.
- **Builds A/B/C/D+F:** A = OpenCode Go, B = ChatGPT Plus (Codex OAuth), C = OpenCode Go Plus only, D = Go Plus + ChatGPT Plus, F = free-lanes canary (opt-in, default off).
- **Validated runs:** a run is accepted only when all five builds report all six tasks with outcome pass/fail/parked, the `MEASURED` tag, an http(s) provenance URL and non-negative cost/duration; otherwise named problems are returned.
- **Published baseline:** per-build pass rate, cost and average duration plus a deterministic 16-char `baselineId`; `verifyBaseline` checks schema, task-set hash, task ids, build coverage and ranges for apples-to-apples comparison.
- **API (`/api/olympus/experiment`):** read-auth config/tasks; write-auth `run` and `verify` — pure validation, no I/O.
- **Evidence:** new `scripts/v0195-features.test.mjs` (9 checks); `tsc`, docs, landing and guide checks green. Kernel, gates, cost caps and quota policy untouched.

## [v0.1.90] — 2026-12-20

- **Composite score (`src/lib/callimachus-2026.ts`):** one 0..100 score per lane/artifact combining quality (50%), cost (20%), latency (15%) and success rate (15%), with configurable cost/latency ceilings and bands (excellent/good/fair/poor).
- **Daily discovery:** one deterministic pick per UTC day from the candidate pool (same date + pool always yields the same pick); discoveries stay quarantined until approved.
- **Post-canary quick-circuits:** only open when the canary status is `passed` AND evidence reaches ≥5 samples and ≥0.85 confidence.
- **Benchmark intake:** opt-in rows require god, model, outcome (pass/fail/parked), non-negative duration/tokens, an http(s) provenance URL and the `MEASURED` tag; rows are normalized before intake.
- **Price ledger:** per-1M-token entries require provenance, checkedAt (not in the future), confidence, TTL and non-negative prices; the ledger computes a 3:1 blended price, flags stale entries and sorts fresh/cheap first.
- **API (`/api/olympus/callimachus/score`):** read-auth config; write-auth `composite`, `discovery`, `quick-circuit`, `benchmark`, `price` and `ledger` — pure validation, no I/O.
- **Evidence:** new `scripts/v0190-features.test.mjs` (8 checks); `tsc`, docs, landing and guide checks green. Kernel, gates, cost caps and quota policy untouched.

## [v0.1.88] — 2026-12-20

- **Encrypted capsules (`src/lib/community-exchange.ts`):** portable sealed units of curated knowledge (instinct, skill, knowledge doc or benchmark summary) encrypted with AES-256-GCM and a scrypt-derived key; the envelope carries schema, id, payload checksum, pseudonymous author, provenance URL, license and tags. Nothing is published automatically.
- **Secret refusal:** creating a capsule refuses payloads that look like private keys, provider API keys, bearer tokens or AWS keys.
- **Review before import:** `reviewCapsule` inspects schema, metadata, license, required fields and size before any decryption; problems quarantine the capsule with named reasons.
- **Approved import:** `importCapsule` requires explicit approval, verifies authentication + payload checksum + metadata match, and re-scans the decrypted payload for secrets; unapproved or tampered capsules are quarantined.
- **API (`/api/olympus/exchange/capsules`):** read-auth config; write-auth `create`, `open`, `review` and `import` — pure computation, no disk writes or publishing.
- **Evidence:** new `scripts/v0188-features.test.mjs` (11 checks); `tsc`, docs, landing and guide checks green. Kernel, gates, cost caps and quota policy untouched.

## [v0.1.85] — 2026-12-20

- **Per-category compression (`src/lib/sealed-vault.ts`):** instincts, knowledge, patterns, benchmarks and sessions each have a confidence floor and entry cap; entries rank by confidence (60%), hits (20%) and recency (20%).
- **Verify-before-discard:** pruned entries are archived first; the archived copy checksum must verify before anything is dropped. Archive failure or checksum mismatch retains every entry with a named reason.
- **Memory fallback:** when persistent storage throws, the sealed snapshot stays in memory with a warning instead of failing.
- **Encrypted export/import:** the vault exports as an AES-256-GCM envelope with a scrypt-derived key (N=16384) and a schema + checksum; import fails closed on wrong passphrase, tampering or checksum mismatch.
- **API (`/api/olympus/vault/sealed`):** read-auth config; write-auth `compress`, `seal` and `unseal` — pure computation, no disk writes.
- **Evidence:** new `scripts/v0185-features.test.mjs` (11 checks); `tsc`, docs, landing and guide checks green. Kernel, gates, cost caps and quota policy untouched.

## [v0.1.80] — 2026-12-20

- **Artifact dispatch (`src/lib/artifact-dispatch.ts`):** classifies every artifact (web, image, doc, 3D model, game project, E2E trace) and routes it to an isolated preview lane with a validated same-origin proxy route (`/api/olympus/artifacts/preview?lane=…&path=…`).
- **Routed previews:** web artifacts open in Live Preview (iframe, isolated); images and docs open in the inline viewer.
- **MCP canary (`blender`, `godot`, `playwright`):** off by default and opt-in; consent is stored in `~/.olympus/mcp-canary-consent.json` (0600) and the kill switch (`OLYMPUS_MCP_CANARY=0` or `OLYMPUS_MCP_CANARY_KILL=1`) disables them immediately. Dispatching a 3D/game/E2E artifact without consent is refused with a named reason.
- **API (`/api/olympus/artifacts/dispatch`):** read-auth config/state; write-auth `route`, `consent` and `dispatch` operations.
- **Evidence:** new `scripts/v0180-features.test.mjs` (9 checks); `tsc`, docs, landing and guide checks green. Kernel, gates, cost caps and quota policy untouched.

## [v0.1.76] — 2026-12-20

- **Symphony 2026 (`src/lib/symphony-2026.ts`):** pure coordination rules closing Sprint 2 — `returnTo(god, slice)` builds a bounded hand-back to one god for one artifact slice (rejects unknown gods, empty/broad slices and cycles above 2); `claimSurface` enforces **one writer per surface** with explicit `releaseSurface`/`releaseWriter`; `layeredReview` runs deterministic gates → cheap rubric → expensive judgment only for survivors and only while judgment spend stays within the **30% quality cap** of the slice budget; `checkSymphonyBudget` enforces the **≤2 cycles** limit and the **≥89.7% cache hit floor**.
- **API (`/api/olympus/symphony`):** read-auth config/constants and write-auth pure validation for `return_to`, `claim`, `review` and `budget` — never mutates plans or writes files.
- **Evidence:** new `scripts/v0176-features.test.mjs` (12 checks covering the constants, return_to bounds, writer exclusivity, layered review, budget/cap/cycle/cache boundaries and route purity); `tsc`, docs, landing and guide checks green. Kernel, gates, cost caps and quota policy untouched.

## [v0.1.75] — 2026-12-20

- **Landing v4 (`landing/index.html`, `landing/i18n.js`):** compact by default with the same visual language; the full guide unfolds on hover/pointer (also tap/focus; Escape collapses) — no Continue/Collapse buttons. The unfolded guide is large: 18 feature cards, each with an illustrative screen print and a plain-language config tip, plus the dynamic next-versions list.
- **Sequential numbering:** 00 Install, 00 Connect, 01 Walk, 02 Pantheon, 03 Brain, 04 Mission, 04 Curation, 05 Mobile, 06 Receipts, 07 Features — sections reordered to match.
- **Latest-only download:** removed the version dropdown; the page always offers the latest AppImage with SHA-256.
- **APK-only mobile:** removed the public web-connect/QR box; the mobile section offers only the signed APK download with HTTP/HTTPS direct pairing, one-use QR (inside the app) and revocable Keystore credential.
- **9 languages:** added `hreflang="ko"`; all new v4 keys (numbering, unfold, mobile copy, 6 new feature cards, 12 config tips) translated in en, pt-BR, es, fr, de, ja, zh, ar (RTL) and ko.
- **Docs/screens/README/Mission:** regenerated 9 READMEs, guide data/manifest, ROADMAP, CHANGELOG, patch notes, stable/releases/android JSON, screenshots manifest and landing metadata; landing.test rewritten for v4.
- **Evidence:** `scripts/landing.test.ts`, `scripts/v0175-features.test.mjs`, `tsc`, docs/guide checks green. Kernel, gates, cost caps and quota policy untouched.

## [v0.1.74] — 2026-12-20

- **HTTPS optional (`auth.ts`, `PairingClient.java`, `CredentialVault.java`, `OlympusActivity.java`, `AndroidManifest.xml`):** direct pairing/companion over `http://` or `https://` is accepted outside tunnel mode (LAN/VPS direct connection); tunnel mode still requires forwarded HTTPS and refuses downgrades. The APK allows cleartext only for the user-paired origin (manifest `usesCleartextTraffic="true"`, WebView intercepts only the paired origin).
- **One-use QR + revocable credential:** the QR carries only a one-use code in the URL fragment (`#pair=…`), redeemed natively with `POST /api/olympus/mobile/session`; the code never travels in a query string. The scoped device credential (`oly_device_…`) is stored AES-256-GCM encrypted in Android Keystore and revocable from the desktop.
- **Persistent PWA/webview (`mobile-session.ts`, `/m`, `/m/widget`, `OlympusActivity.java`):** the device credential is persisted in `localStorage` (and injected into session+localStorage by the APK) so the installed web app and webview reopen without reconnecting.
- **Apollo-only web, full APK (`/m`):** on the web the phone talks only with Apollo (god switcher hidden, hint shown); the APK (detected by its `OlympusAndroid` UA) gets god switching and the full mobile deck. Pairing dialog explains one QR for APK + web, fragment-only code, revocable credential and optional HTTPS.
- **Evidence:** new `scripts/v0174-features.test.mjs`; existing mobile auth/pairing/store suites still pass; APK rebuilt with Keystore via the release bump. Kernel, gates, cost caps and quota policy untouched.

## [v0.1.73] — 2026-12-20

- **Market (`surface-stage.tsx`):** three tabs — **catalog** (with a plain-language explanation of MCP = external tool servers, Skills = reusable playbooks, Agents = demigod specialists, Craft = local vendored apps), **browse** (embedded BrowserBox) and **agents** (live demigod list per god from the dispatch graph, click to open its god).
- **Craft (`craft-apps-panel.tsx`):** removed the Studio card and the Engine bridge strip from the UX; apps stay live/vendored only, with the vendor updater exposed as "update to latest".
- **References (`craft-apps-panel.tsx`, `/api/olympus/ui-references/learn`):** toolbar toggle opens embedded web search (DuckDuckGo) beside the catalog; a save-link form stores https links (pasted from the web or terminal) into the local learned catalog (`community` library, 0600, auth-gated, validated).
- **Evidence:** new `scripts/v0173-features.test.mjs`; `tsc`, docs and landing checks green. Kernel, gates, cost caps and quota policy untouched.

## [v0.1.72] — 2026-12-20

- **Cost dashboard (`cost-dashboard.tsx`):** provider rows gain a persisted pin (`olympus:cost-provider-pins`, pinned first) and an external link to the provider's own dashboard; the usage chart is dynamic (bars / area / line) and sits beside a plain-language explanation of step cost, list value, invoice unknown, chart and free endpoints.
- **Opt-in local telemetry averages:** off by default (`olympus:cost-telemetry`); when enabled, OLYMPUS computes average step cost, tokens per request and in/out averages from your own ledger on this machine — nothing is uploaded.
- **Free endpoints panel (`free-lanes-optin.tsx`, `/api/olympus/free-lanes`):** default-off, explicit opt-in with revoke and kill switch; each lane shows the exact model/lane, measured tokens/s (or "not measured"), quota, roles and the training warning (unknown counts as YES). Read-only API, secrets never sent, paid calls stay 0.
- **Evidence:** new `scripts/v0172-features.test.mjs`; `tsc`, docs and landing checks green. Kernel, gates, cost caps and quota policy untouched.

## [v0.1.71] — 2026-12-20

- **Gods (`god-detail.tsx`, `god-intelligence-dashboard.tsx`):** new plain-language legend separating the **base arsenal** (shipped demigod routes, skills, MCPs) from the **acquired arsenal** (proven skills/MCPs/demigods learned from dispatches via the resonance loop, plus learned instincts), and explaining Callimachus' VaultBrain maintenance loop and the local hybrid retrieval (FTS5 + 768d dense vectors + RRF, incremental, on-machine).
- **Logs (`logs-dashboard.tsx`):** hops get outcome filter chips (all / completed / parked / running) with live counts; detail views close with Escape; export and incremental pagination kept.
- **Notifications (`notification-center.tsx`):** every event now belongs to one of four families — **Instincts** (learning, curation), **Knowledge** (compaction), **Tools** (design, errors) and **Talents** (ready, walks) — with icons, filter chips, counts and a category badge on each row.
- **Evidence:** new `scripts/v0171-features.test.mjs`; `tsc`, docs and landing checks green. Kernel, gates, cost caps and quota policy untouched.

## [v0.1.70] — 2026-12-20

- **BrowserBox (`browser-box.tsx`):** starts truly blank (`BROWSER_BOOKMARK_DEFAULTS = []`) — the user defines favorites with pin/unpin. Webviews listen to `did-navigate` / `did-navigate-in-page` and same-origin iframes sync on load, updating the address bar and per-tab history; webviews run with `backgroundThrottling=no`.
- **Live Preview (`preview-surface.tsx`, `live-preview.tsx`):** in-page webview navigation updates the URL bar through `onNavigate`, `backgroundThrottling=no`, memoized surface and bounded probes kept.
- **GPU / WebGL / VA-API (`electron/main.ts`, `scripts/gpu-diagnose.mjs`):** hardware acceleration remains the default with safe flags (`enable-gpu-rasterization`, `ignore-gpu-blocklist`, `enable-zero-copy`, VA-API on Linux, no background timer/renderer throttling, `backgroundThrottling:false` on windows); software rendering remains only the crash (2 GPU crashes) or explicit recovery. `npm run gpu:diagnose` reports the fallback marker and `--reset` clears it.
- **Terminal (`interactive-terminal.tsx`, `autonomy-controls.tsx`, `autonomy.ts`):** removed the Plan a feature / Fix a bug / Open the brain prompt buttons (free open chat); unattended autonomy now lives in the Terminal header with per-project (`olympus:unattended:project:<slug>`) and Apollo Global scopes, read at send time.
- **Evidence:** new `scripts/v0170-features.test.mjs`; `tsc`, docs and landing checks green. Kernel, gates, cost caps and quota policy untouched.

## [v0.1.69] — 2026-12-20

- **Dashboard/More dedupe (`surface-stage.tsx`, `activity-bar.tsx`):** removed Market, Settings and the duplicate God Intelligence entry from More; added Strategy and Vault panes; the user can pin any secondary pane to the left dock (persisted in `pinnedPanes` / `olympus:pinned-panes-v1`).
- **Explanatory LLM Strategy page (`llm-strategy-page.tsx`):** visual explanation of automatic routing, ECO/BALANCED/BURN notes, builds (shipped + user, create/install with subscription guards), user presets and connected providers — not a mandatory setup screen.
- **Full Benchmarks + Vault + extensions (`benchmarks-panel.tsx`, `page.tsx`):** Benchmarks explains why it exists, stays local and OFF by default with project/global scope and session history; Vault view is reachable from More; new editor extensions card documents VS Code bridge and Zed/JetBrains roadmap.
- **v0.1.68 follow-ups:** the capsule action now auto-uses the stored/generated Mission passphrase (`ensureMissionPassphrase`) and Settings masks it; active user presets are consulted by `agent-model.ts` (`explicit > pin > user preset > configured strategy`).
- **Evidence:** new `scripts/v0169-features.test.mjs`; `tsc`, docs and landing checks green. Kernel, gates, cost caps and quota policy untouched.

## [v0.1.68] — 2026-12-20

- **OpenCode latest preflight (`scripts/opencode-preflight.mjs`, `npm run opencode:preflight`):** checks `npm view @opencode/cli version` against the pinned CLI/plugin versions and the isolated gate report; `--check` exits non-zero when behind or ungated.
- **Settings cleanup (`src/components/olympus/settings-dialog.tsx`):** Mission & privacy moved to the end; Version, Autonomy · unattended and Fast hops removed from Settings; spacing improved; Brain unified into one section with measured Brain v2, Brain health and Compact Brain; editable routing presets section (automatic remains the default, ECO/BALANCED/BURN notes editable, optional user presets mapping gods to models) backed by `src/lib/user-presets.ts` and `/api/olympus/presets`.
- **Persistent Mission passphrase (`src/lib/mission-passphrase.ts`, `/api/olympus/mission/passphrase`):** a strong passphrase is generated once and stored at `~/.olympus/mission-passphrase` (0600), prefilled and used automatically for capsule encryption, with copy/save/regenerate controls; never sent over the network or logged.
- **Status bar + Create Screen (`status-bar.tsx`, `activity-bar.tsx`):** Diagnostic bundle button removed from the UI (API kept), Compact Brain moved out of the dots menu into Settings → Brain, unique icons (creativity Sparkles, guide BookOpen, updater RefreshCw); Create Screen closes on outside click and Escape, custom screens delete with Delete/Backspace and reveal the remove button on hover/focus.
- **Evidence:** new `scripts/v0168-features.test.mjs`; `tsc` and docs checks green. Kernel, gates, cost caps and quota policy untouched.

## [v0.1.67] — 2026-12-20

- **Release hardening (`scripts/v0167-features.test.mjs`):** verifies VERSION 0.1.67 across package/manifests/READMEs/landing/screen, guide DTA blocks v0161..v0167, the measured roadmap v0.1.61..v0.1.67 with v0.1.70..v0.2.0 planned, all shipped feature modules/Build F, and the packaged opt-in MCP kit gate.
- **Roadmap to v0.2.0 (`docs/guide.html`, `ROADMAP.md`):** Sprint 2 rows v0.1.62 (curation/simulations/discoveries), v0.1.63 (controlled MCP dispatch/resume), v0.1.64 (free-lanes canary R3 + Build F + DEGRADAÇÃO), v0.1.65 (run ledger/telemetry flag), v0.1.66 (isolation profiles) and v0.1.67 (hardening) are marked measured; v0.1.70 Symphony 2026, v0.1.80 artifact dispatch, v0.1.85 sealed vault, v0.1.88 community exchange, v0.1.90 Callimachus/price ledger, v0.1.95 A/B/C/D+F experiment, v0.1.99 calibration and v0.2.0 release remain planned.
- **Docs/assets:** living guide DTA + manifest, 9 READMEs (incl. Korean), landing copy/next-version list, patch notes, releases/stable/versions manifests, Android APK 0.1.67, screen/SVG asset manifest and version stamps regenerated in the same release.
- **Evidence:** full battery green at release time, docs:check/docs:regen:check/guide:check/assets-check/policy-check/repo:privacy green, tsc clean. Kernel, gates, cost caps and quota policy untouched.

## [v0.1.66] — 2026-12-20

- **Isolation profiles (`src/lib/isolation-profiles.ts`):** optional recommended profiles for desktop and VPS (inspired by ai-jail). Default OFF: with the profile disabled every action is allowed unchanged (`isolation-disabled-default-off`). When enabled, default-deny sensitive paths (`~/.ssh`, `~/.aws`, `~/.gnupg`, session token, `.env*`, `*.pem`, `*.key`, `/etc/shadow`, `/etc/sudoers`) and destructive commands (`rm -rf /`, `sudo`, `curl`, `chmod 777`, `git push --force`, `dd`, plus `apt`/`systemctl` on VPS), with allow lists and documented limits (advisory policy, not an OS sandbox).
- **Kill switch:** `OLYMPUS_ISOLATION_KILL=1`, `OLYMPUS_ISOLATION=0`, or POST `action: 'kill'` disables enforcement immediately and is visible in the policy.
- **API (`src/app/api/olympus/isolation/route.ts`):** GET is read-auth and returns both visible profiles + state + limits; POST is write-auth with `confirm: true` for enable/disable/kill, storing `~/.olympus/isolation.json` (0600).
- **Evidence:** new `scripts/v0166-features.test.mjs`; docs/tsc green. Kernel, gates, cost caps and quota policy untouched.

## [v0.1.65] — 2026-12-20

- **Optional run ledger (`src/lib/run-ledger.ts`):** schema `olympus.run-ledger/1`, disabled unless `OLYMPUS_RUN_LEDGER=1` (default OFF). Recording also requires an explicit consent record (`~/.olympus/run-ledger-consent.json`, 0600). With the flag off nothing is written and routing/budget modules never import the module, keeping routing byte-identical to v0.1.60.
- **Allowlisted telemetry rows:** only `kind` (run/free-lane), `lane`, `outcome`, `tokensIn`, `tokensOut`, `durationMs`, `at` and `degraded` are accepted; prompts, output, secrets and private paths are refused. Rows append to `~/.olympus/run-ledger.jsonl` (0600) bounded to the last 500 lines.
- **API (`src/app/api/olympus/run-ledger/route.ts`):** GET is read-auth (flag, consent, routing snapshot, recent entries only when enabled); POST is write-auth with `confirm: true` for grant/revoke consent.
- **Evidence:** new `scripts/v0165-features.test.mjs` (default off, flag-off no write, consent round-trip, sanitization, bounded file, route pins, routing isolation); docs/tsc green. Kernel, gates, cost caps and quota policy untouched.

## [v0.1.64] — 2026-12-20

- **Free-lanes canary R3 (`src/lib/free-lanes-canary.ts`):** pure evaluation with explicit consent + opt-in, data-class gate (secret never uses free lanes; internal requires `training=no`; public shows a training warning), at least one measured sample, and gate-green within 2pp of the baseline. Failed or all-dead lanes park (`next: 'park-never-paid'`, `paidCalls: 0`) — never a paid fallback. The kill switch (`OLYMPUS_FREE_CANARY=0`, `OLYMPUS_FREE_CANARY_KILL=1`, or API kill) blocks immediately.
- **Opt-in free continuation API (`src/app/api/olympus/free-lanes/canary/route.ts`):** GET is read-auth and reports `defaultOff: true`; POST is write-auth with `confirm: true` and supports grant/revoke/kill, storing consent in `~/.olympus/free-lanes-consent.json` (0600).
- **Build F (free) (`builds/f.json`):** clean opt-in build with base A, `go-eco`, no required subscription, 0 MCP, 0 skills, `freeLanes: explicit-consent`, `freeContinuation: opt-in`, `judgmentAllowed: false`. The policy bundle now ships 8 builds (clean + A/B/C/D + E/F/G).
- **DEGRADAÇÃO fields:** `buildDegradationBlock()` emits `olympus.degradation/1` with degraded, reason, cause, fallback (`park`/`free-only`/`local-only`) and `paidCalls: 0`.
- **Evidence:** new `scripts/v0164-features.test.mjs`; updated `scripts/policy.test.mjs` (8 builds); docs/tsc green. Kernel, gates, cost caps and quota policy untouched.

## [v0.1.63] — 2026-12-20

- **Controlled MCP execution (`src/lib/mcp-control.ts`, `src/app/api/olympus/mcp/control/route.ts`):** new write-auth POST endpoint with strict validation (safe slug, bounded prompt, `confirm: true`, idempotency key), a bounded 0600 idempotency cache (`~/.olympus/mcp-control-idempotency.json`) that replays the same result for a repeated key, and resume guards (lane exists, `dispatch-plan.json` exists, not paused, no live lock/supervisor).
- **Dispatch enqueues only:** `dispatch` writes to the shared prompt queue with `source: 'mcp'` (deduped, no model call, 0 paid calls). `resume` delegates to `startDetachedWalk({ resume: true })`, so budget, spend and quota guards stay untouched.
- **MCP tools (`scripts/mcp-craft-server.mjs`):** `olympus_dispatch` and `olympus_resume` with `confirm: { const: true }` and required `idempotencyKey`; a call without explicit confirm is refused before any network request. The server forwards the local session bearer token to `/api/olympus/mcp/control`.
- **Evidence:** new `scripts/v0163-features.test.mjs` (validation, idempotency replay, resume guards, route pins, stdio tools/list, confirm refusal); tsc + docs checks green. Kernel, gates, cost caps and quota policy untouched.

## [v0.1.62] — 2026-12-20

- **Weekly curation, simulations and discoveries (`data/curation-flows.json`, `src/lib/curation-flows.ts`):** new `olympus.curation-flows/1` document defines the weekly cadence (Monday 08:00 UTC), three flows (curation, simulation, discovery) with https provenance (source, checkedAt, tag) and explicit approval, plus three contribution prompts (benchmark, instinct, knowledge crystal). Every contribution is schema-checked, enters quarantine, requires provenance and explicit approval.
- **Public/private separation (`src/app/api/olympus/curation/route.ts`):** the public view strips private workspace paths (`workspace: 'private'`) and keeps provenance only; private Mission content stays in the vault. GET is read-auth with no-store headers.
- **Mission + landing expansion (`docs/guide.html`, `landing/index.html`, `landing/i18n.js`):** DTA gains the public `curation` document and `disc` discoveries with provenance; landing adds the 05 — curation section (weekly curation, simulations, discoveries) in 9 languages (en, pt-BR, es, fr, de, ja, zh, ar, ko).
- **Evidence:** new `scripts/v0162-features.test.mjs`; docs:check, guide:check, i18n:audit, tsc green. Kernel, gates, cost caps and quota policy untouched.

## [v0.1.61] — 2026-12-20

- **Korean — the complete 9th language (`src/lib/i18n-ko.ts`, `src/lib/i18n-learning.ts`, `src/lib/i18n.ts`):** 1,126 Korean entries cover every English key in the core, shell, menus, patch notes, mobile, cost, browser, limits, settings, wizard, cleanup and surface dictionaries; activity/intel/learning copy, god names/domains, categories and search aliases are Korean. Every dictionary carries a complete `ko` entry (no English fallback), the landing carries 183 Korean keys, `README.ko.md` + `lang-ko.svg` ship, Android setup and `core-flow-labels.json` / `languages.svg` carry Korean. `i18n:audit` and `i18n-strict` now gate 9 languages (Hangul values, placeholder parity).
- **OpenCode 2.6.6 gated without quota (`scripts/opencode-gate.mjs`):** new `--probe mock` starts a local OpenAI-compatible server (chat completions streaming + deterministic usage), so the isolated conformance gate approves the candidate with no provider quota. 2.6.6 passed all checks; `@opencode/cli` and `@opencode/plugin` pins moved 2.5.1 → 2.6.6, `npm install` updated, patch notes and tests record the approved gate.
- **Leaked Portuguese cleanup (`src/components/olympus/*`, `src/app/m/*`, `src/app/api/olympus/learning/recent/route.ts`):** removed hardcoded Portuguese from project profile, immersive panel, logs dashboard, screen stage, live activity, mobile page/widget and learning detail; new 9-language keys in `i18n-cleanup-v159.ts`; the learning route now localizes summaries/recommendations through `learningCopy(lang)` and accepts `?lang=`.
- **Packaged opt-in MCP kit + HOME-isolated tests (`scripts/sync-standalone-assets.mjs`, `electron-builder.yml`, `scripts/verify-standalone.mjs`):** the guide MCP server, lib, guide data, skill source, `VERSION` and `docs/guide.html` ship inside the standalone/package (still 0 MCP / 0 skills at clean install; opt-in only). `mcp-craft-server.mjs` honors `OLYMPUS_HOME`; `craft-apps` and `olympus-guide` tests spawn MCP servers with isolated HOME/OLYMPUS_HOME.
- **Minimal docs (`AGENTS.md`, `CONTRIBUTING.md`):** trimmed to the standing rules, live pantheon census and contribution gates; explanatory material stays in the living guide.
- **Evidence:** new `scripts/v0161-features.test.mjs`; `i18n-strict`, `i18n-audit`, `landing.test`, `v092-runtime`, `docs-check`, `docs-freshness` and `opencode-gate.test` green; `tsc` clean. Kernel, gates, cost caps and quota policy untouched.

## [v0.1.60] — 2026-12-20

- **Real connections (`src/lib/subscriptions.ts`):** reads OpenCode v2 `opencode.db` credentials, legacy `auth.json`, `~/.olympus/.env` + `api-configs.json` (decrypting `enc:` values via `loadIntegrationEnv`), OpenCode provider config, Codex/wrangler auth and env. OpenAI / ChatGPT, Cloudflare Workers AI, OpenRouter, NVIDIA, OpenCode and OpenCode GO free lanes are detected and shown as connected; OpenAI OAuth stored in OpenCode v2 without an account id is honestly shown as connected; credentials never enter the snapshot.
- **Cost window rewritten (`src/components/olympus/cost-dashboard.tsx`, `src/lib/olympus.ts`, `src/components/olympus/budget-broker-panel.tsx`):** one live limits card (`SubscriptionLimits`) + Budget Broker only when a cap is configured; real ledger cards (step cost, list value, invoice unknown, requests, tokens, cache hit), provider breakdown from the ledger, hourly usage and recent requests. Removed duplicate local GO usage bar/forecast, Smart Burn panel, strategy chip, per-god model table and the 10-fetch dispatch-graph/hop polling. Status cost chip opens the Cost surface directly without a strategy label. Mobile `/m` and studio/immersive panels use the single `SubscriptionLimits` card instead of legacy GO bars.
- **Automatic Settings (`src/components/olympus/settings-dialog.tsx`, `activity-bar.tsx`, `page.tsx`):** removed LLM strategy presets, per-god model classes, Budget & project limit controls, Simple/Advanced switch and Strategy Builder entry; Settings keeps Mission & privacy, Appearance/language and a collapsed Advanced section, plus an automatic-routing card. Legacy strategy/provider components remain unmounted for API/test compatibility.
- **Lean Market (`src/components/olympus/surface-stage.tsx`):** no embedded BrowserBox and no preset Builds/Settings cards; only MCP plugins, Skills, References and Craft. The browser remains a custom screen from the + button.
- **Browser fluidity (`src/components/olympus/browser-box.tsx`):** blank local start page with favorites, visited tabs stay mounted (hidden with `display:none`), memoized `TabViewport`, local address draft (typing never re-renders webviews), lazy Electron detection; same sandbox partition and tracker policy.
- **Preview fluidity (`live-preview.tsx`, `preview-surface.tsx`, `live-preview` + `projects/preview` routes, `preview-window`):** memoized surface, 6s live-preview poll with in-flight guard and no loader reset on visibility resume, 5s preview-window poll pausing when hidden, route probes reuse the manager result and use a single 800ms probe.
- **Evidence:** new `scripts/v0160-features.test.mjs`; updated tests for the automatic UI; battery 111/111, hygiene 13/13, APK 0.1.60 rebuilt. Kernel, gates, cost caps and quota policy untouched.

## [v0.1.59] — 2026-12-19

- **Live limits redesigned (`src/lib/subscriptions.ts`, `src/lib/i18n-limits.ts`, `src/components/olympus/subscription-limits.tsx`):** Favorites (ChatGPT/GPT, OpenCode Go/Go Plus — pay-to-go credit is part of the connected GO account — and Cloudflare Workers AI) and Free lanes (NVIDIA, OpenCode, OpenCode GO, OpenRouter). Unknown/stale/exhausted quota is never rendered as zero; all labels, messages and tooltips localized in 8 languages; theme tokens only.
- **BrowserBox (`src/lib/i18n-browser.ts`, `src/components/olympus/browser-box.tsx`):** tabs with default favorites (Mission, OpenCode, GitHub, DuckDuckGo AI), pin/unpin, URL bar and DuckDuckGo search, 8-language i18n; sandbox/security boundaries unchanged.
- **OLYMPUS Guide wizard (`src/lib/i18n-wizard.ts`, `src/components/olympus/onboarding-wizard.tsx`, `src/app/api/olympus/onboarding/route.ts`, `src/app/page.tsx`):** first-run 4-step guide (connect a provider in OpenCode, automatic presets ECO/BALANCED/BURN, privacy, mobile) plus “What is new in vX” opened once per version; permanent access from the status bar More menu; state stores completed/seenVersion; 8 languages.
- **ZEN removed, strategies simplified (`provider-settings.tsx`, `settings-dialog.tsx`, `strategy-builder.tsx`, `builds/d.json`, `auth/status`):** Zen became Console pay-as-you-go, so ZEN strategies are gone from the UI and recommendations; GO credit stays on the connected GO account. LLM Strategy shows Automatic presets (ECO/BALANCED/BURN) and “My strategies” (empty by default); Strategy Builder offers only models from providers connected in OpenCode (no “all providers” toggle).
- **Strict 8-language i18n (`src/lib/i18n-settings-v159.ts`, `src/lib/i18n-cleanup-v159.ts`, `scripts/i18n-strict.test.mjs`):** new settings/wizard/cleanup dictionaries; hardcoded Portuguese UI strings removed from logs, god detail, learning, live activity, immersive panel, provider settings, strategy builder, mobile studio/widget, pair dialog, craft panel and project profile; strict gate checks 8-language parity, hardcoded Portuguese scanner and no ZEN label on v0.1.59 surfaces.
- **Docs hygiene + gates (`scripts/docs-check.mjs`, `scripts/docs-freshness.test.mjs`, `scripts/private-dev-privacy.test.mjs`):** old planning/private notes moved out of the repo to the HD archive, D-17 ignores git-ignored local docs, AGENTS trimmed; freshness gate pins VERSION across docs/public manifests; privacy gate keeps private development material off public landing/guide/README/Mission.
- **Android (`android/assets/setup.html`, `android/README.md`):** setup screen rewritten in 8 languages with system light/dark theme and RTL Arabic; APK 0.1.59 (versionCode 159) built and verified on the Android 34 emulator (KVM boot, adb install, screenshots).
- **Kernel frozen:** `walker.ts`, deterministic gates, P1-2/budget/verification, `cost-caps.ts` and budget libraries untouched; no automatic BURN/PAYG; quota unknown/stale/exhausted still parks with no model call.

## [v0.1.58] — 2026-12-19

- **Landing v3 (`landing/index.html`, `landing/i18n.js`, `scripts/build-site.mjs`):** compact landing gains a Mobile section with (a) the signed Android APK card (version, size, SHA-256, minSdk, direct download from the release, injected from `public/android.json`) and (b) Web Connect: the public page explains that the pairing QR is shown **only inside the installed OLYMPUS desktop** (Mobile companion → HTTPS tunnel), so the public page never generates or accepts pairing links — safer for users without Android or who do not want to install an app. Command boxes keep the **Copy** button pinned on the right while only the command scrolls horizontally. A **Continue** button unfolds the full landing in place (`#explore`, `aria-expanded`/`aria-controls`, collapse, `#explore`/`?full=1` deep-link, reduced-motion respected): 12 plain-language cards covering everything OLYMPUS has plus the next-version roadmap injected from the guide DTA. All new strings ship in 8 languages (en, pt-BR, es, fr, de, ja, zh, ar).
- **Study S10 intake (Free Lanes, Build F and the Free-API Radar):** original HTML preserved on the HD research folder (sha256 `db13b058…`), private encrypted English context and plan in the private Mission workspace, and public guide summary/roadmap.
- **`free-lanes@1` radar seed (`data/free-lanes.json`, `src/lib/free-lanes.ts`, `src/lib/free-lanes-store.ts`):** 22 lanes (14 Tier A, 5 Tier B, 3 watchlist) with provider, lane, base URL, auth/env, roles, `judgmentAllowed:false` invariant, quota, training (`yes|no|unknown`, unknown treated as YES), `dataClassMax`, jurisdiction, ToS, provenance, `checkedAt`, `expiresAt`, confidence, probe/breaker/canary/escape-hatch metadata. **Cloudflare Workers AI is Tier A** (10k neurons/day, no card, hard ceiling, cache-aware; the owner reports it works very well). Gates: expired/stale lanes unselectable, secret data never uses free lanes, internal data only training=no lanes, public data gets a visible training warning, judgment is never free. **Read-only seed: no routing change in v0.1.58.**
- **Build naming:** the Go Plus + ChatGPT Plus build is renamed **G** (`builds/g.json`); **Build F is reserved** for the free-lanes build from Study S10 (planned for v0.1.64).
- **Benchmark engine + history import (`src/lib/benchmark-engine.ts`, `scripts/benchmark-import.mjs`):** pure aggregation with source fingerprints, token coverage and separate **event** (hop telemetry rows) vs **campaign** (project walk-state snapshots) denominators; `spendUsd` stays null without measured evidence. CLI is read-only.
- **Updater v2 (root-cause fix):** electron-updater moves the new AppImage to a versioned filename and deletes the old one, leaving `OLYMPUS-current.AppImage` dangling; it also spawns the new instance before the old one exits, so the single-instance lock makes the new instance forward show-window and quit. Fixes: `electron/appimage-links.ts` repairs `OLYMPUS-current.AppImage` and `OLYMPUS-<version>.AppImage` on `appimage-filename-updated` and at startup **before** the single-instance check; the custom Linux AppImage install verifies SHA-512, moves the pending file to the versioned name, cleans the pending cache and relaunches through `olympus-desktop` **after** the old process exits; `autoInstallOnAppQuit` is disabled so installs happen only through the explicit Restart and install path; the UI shows "Installing update — OLYMPUS will reopen automatically."; the local `~/.local/bin/olympus` launcher falls back to the newest `OLYMPUS-*-linux-x86_64.AppImage` when the current symlink is dangling.
- **Roadmap:** v0.1.58 row updated (benchmark engine + history import, Mission & Landing v3, radar seed, updater v2); new **v0.1.64** row for free-lanes canary R3 + Build F (free) + opt-in continuation UX GA + DEGRADAÇÃO fields; v0.1.59 adds free-lane telemetry behind a flag; v0.1.95 adds F to the A/B/C/D experiment. Kernel frozen; no BURN, no automatic PAYG, remote mobile dispatch stays v0.1.63.
- **Evidence:** new offline tests `free-lanes.test.ts`, `benchmark-engine.test.ts`, `landing.test.ts`, extended `updater.test.ts` (alias repair, idempotency, regular-file safety, wait-for-exit relaunch); `policy.test.mjs` (7 builds: clean + A/B/C/D + E/G), `task-router` T-1..T-22, `mobile-companion`, `auth-origin-guard`, `v0154-features`, `tsc` (app + electron), eslint changed files, `guide:check`, `docs:regen`, `assets-check`, `policy-check`. Pre-existing local notes remain: docs-check D-17 (ignored root docs), suites-manifest drift from ignored local suites, `warm-stall` N2/N3/N4 string drift.

## [v0.1.57] — 2026-12-19

- **Signed Android companion APK (`ai.olympus.mobile`, versionCode 157, minSdk 26, targetSdk 34):** minimal WebView wrapper around the user's own OLYMPUS host (`/m`), built without Gradle from a minimal SDK toolchain kept outside the repository. APK Signature Scheme v2/v3 verified with `apksigner`; the release keystore lives outside git (`~/.olympus/android`, 0600). Physical-device install/update remains pending (no adb/emulator on this host).
- **HTTPS-only pairing + scoped device credentials:** the desktop issues one-use `#pair=` codes over HTTPS; `POST /api/olympus/mobile/session` redeems them for `oly_device_…` credentials (verifier-only locked store), with rate limiting, origin binding, an exact method/path allowlist, listing/revocation routes (`/api/olympus/mobile/devices`) and Android Keystore AES-256-GCM storage in the app. Legacy `#t=` pairing remains compatible; device credentials cannot reach admin routes and cannot publish preview tunnels.
- **Subscription-first routing and quota gate:** fresh live quota evidence (≤30s) for OpenCode Go and ChatGPT Plus; unknown, stale, expired, zero or exhausted quota parks with a named cause and **no model call**. No automatic BURN (blocked without a confirmed session) and no automatic pay-as-you-go fallback (explicit approval only). Per-god pins (`~/.olympus/model-pins.json`, precedence explicit > project > pin > strategy); router preview exposes quota state/reason/checkedAt without secrets; one-shot fallback pins `--model`.
- **Dynamic free-API radar:** `prices/free-radar.json` plus pure evaluation with provider, lane, free/paid status, explicit training-on-data flag, provenance URL, `checkedAt`, confidence tag, max age and expiry; stale/expired/unlisted free lanes are refused and a visible data-training warning always accompanies fresh free lanes.
- **Builds E/F:** Go Plus-only (`requires: ["go_plus"]`, base A, `go-balanced`) and Go Plus + ChatGPT Plus (`requires: ["go_plus","chatgpt_plus"]`, base C, `go-balanced`), clean install with 0 MCP / 0 skills and the 15/55/30 reserve kept.
- **Updater:** electron-updater promise rejections are settled (no unhandled `404 latest-linux.yml` rejection), missing metadata maps to a clear message, and release CI runs `scripts/verify-updater-metadata.mjs` to verify `latest-linux.yml` matches the built AppImage (version, path, size, sha512) without adding publish or overwrite commands.
- **Reversible Janitor:** `scripts/olympus-janitor.mjs` (`npm run janitor`) scans only allowlisted roots (OLYMPUS logs/tmp/rotated logs and the scratch root), never follows symlinks or touches the vault, quarantines with a sha256 manifest and restores to the exact path without overwriting; dry-run is the default.
- **Security:** `overrides["electron-updater"].semver = "7.8.6"` resolves the Dependabot ReDoS alert (GHSA-rfgr-cjwv-66j6; `npm audit --omit=dev` reports 0 vulnerabilities); `projects/active` GET/PUT/POST require read/write auth; the tunnel same-origin proxy accepts the forwarded public HTTPS host on loopback.
- **Kernel frozen:** `walker.ts`, deterministic gates, P1-2/budget/verification libraries and cost caps untouched; remote mobile dispatch remains out of v0.1.57 (v0.1.63).
- **Evidence:** offline tests for subscription-first/quota/radar/pins (`scripts/subscription-first.test.ts`), transport/warm quota boundaries (`quota-transport-stop.test.ts`, `quota-warm-boundary.test.ts`), mobile device access/auth/routes (`mobile-device-access.test.ts`, `mobile-device-auth.test.ts`, `mobile-pairing-routes.test.ts`), updater (`updater.test.ts`), Janitor (`janitor.test.ts`); `task-router` T-1..T-22, `policy.test.mjs`, `mobile-companion`, `auth-origin-guard`, `v0154-features`, `tsc` and `policy-check` green. Real model E2E remains pending positive authenticated quota; APK device test pending.

## [v0.1.55] — 2026-12-18

- Detect OpenAI connections from OpenCode CLI metadata and show the result in Providers. Connection status does not indicate remaining GPT quota.
- Key the Linux launcher's icon path by the palette and canonical icon bytes so the desktop picks up a theme change even when the mark stays the same. Keep the current icon and one previous generated icon.
- Scan the public Mission and source candidates for private content and remove private examples from public documentation.
- Preserve the owner's enabled and disabled MCP settings when filtering the legacy or native OpenCode V2 hop configuration.
- Verify the standalone in a temporary profile without provider credentials or background services. Check build IDs, HTTP readiness, UI chunks and LAN/tunnel authentication.
- Keep authentication in OpenCode and preserve per-god model selection in custom builds. Live GPT acceptance in OLYMPUS and independent review are deferred to manual follow-up; the release does not attest to live model access or subscription limits.

## [v0.1.54] — 2026-12-17

- **Pattern Studio exit fix:** the fullscreen overlay opts out of the window drag region and closes with Escape or its accessible close button.
- **Packaged detached walker recovery:** launch the bundled `tsx` CLI through Node when the `.bin/tsx` shim is absent.
- **Opt-in private Mission context read:** `olympus_context_read` is disabled by default, requires explicit disclosure confirmation, validates project scope, uses local auth, and caps the response at 600 KiB. Returned plaintext is disclosed to the requesting CLI and may be sent to its model provider.
- **Per-god activity:** authenticated read-only project/global activity; summaries omit prompts and free-form log messages, artifact labels are basenames, and measured token counts remain distinct from unknown counts.
- **Sandboxed BrowserBox:** dedicated Electron session, sandboxed guest, denied web permissions, external popups, and a bounded known-tracker blocklist. BrowserBox is not OS isolation; embed mode depends on site framing policy.
- **Craft install choice:** users can explicitly select the in-OLYMPUS web build or native application.
- **API access:** the app applies the existing authentication policy at the API boundary. Remote modes require a valid credential, and cross-origin browser requests are rejected. The boot ping remains public and mobile session exchange checks its own credential.
- **Verified downloads:** release CI validates the candidate without publishing installers. The website catalogue pins the audited AppImage and the Linux release includes matching updater metadata.
- **Docs and release-gate accuracy:** roadmap extraction parses the DTA data object; push dry checks version stamps for diagrams actually referenced by the localized READMEs, not locale diagrams removed in v0.1.30. README testing text now reflects all 14 hygiene gates.

## [v0.1.53] — 2026-12-15

- **olympus-guide kit (opt-in):** real stdio MCP server with 12 tools, local skill, installer (`npm run guide:install`), private Mission workspace under the vault, kill switch via `kit.enabled=false` or local opt-in marker. Guide data patches are validated and never touch the kernel; capsules are AES-256-GCM + PBKDF2-SHA256 150k and imports land in quarantine only. The installer is opt-in; clean install keeps 0 MCP and 0 skills.
- **Private automatic benchmarks:** every project with hop telemetry plus a global session snapshot refresh automatically at campaign end and turn finish. Snapshots are encrypted at rest with AES-256-GCM (`~/.olympus/mission.key`, 0600) and never include prompts/reasoning or invented spend; spend is null unless measured evidence exists.
- **Contexts from any CLI:** `olympus-craft` adds `olympus_context` → authenticated local `/api/olympus/mission/context`; contexts are encrypted in the vault and never sent anywhere.
- **Mission & privacy in Settings:** automatic benchmark toggles, refresh, encrypted capsule export with passphrase (never stored), explicit-only benchmark publication approval. Nothing is published without the button.
- **Full-width clean UI + custom screens:** secondary panes render fullscreen instead of a half-screen split; a + button above Settings creates extra Terminal, Preview, Dashboard or split screens; split panes expand/collapse and join/divide with the Tab control.
- **Live combined subscription limits:** Cost dashboard reads OpenCode Go live usage (`/zen/go/v1/usage` via local auth) and ChatGPT/Codex usage (OpenCode/Codex OAuth credentials) side by side, showing used/remaining/reset with theme-token design; keys never leave the server; missing auth or network shows unknown, never 0%.
- **Landing expanded** with the Mission-for-humans-and-agents, privacy and optional recommended ai-jail-inspired isolation plan (v0.1.61). Prompt packs ready for the next development cycle and projects.

## [v0.1.52] — 2026-12-15

- Visible Thinking: seven operational stages, scoped by project, turn and campaign. Simple shows a summary; Advanced adds evidence. Legacy plans supply declarations only.
- `olympus-craft` adds optional `olympus_progress` via the read-auth GET route. No dispatch. `npx tsx scripts/bench-history.mjs` reproduces the anonymous historical event aggregate for Mission.
- The decision ledger recovers an incomplete last write under lock and refuses corrupt records. Project readers reject symlinks. Odometer allocations conserve micro-USD; no matching cost evidence means unknown. The time window can include other concurrent work.

## [v0.1.51] — 2026-12-15

### Added — Audit closure, Decision Ledger and P1-2 per-lap odometer

- **Audit closure (LOW-01 + hypotheses from v0.1.49/v0.1.50).**
  - `scripts/menu-audit.mjs` now derives counts from the deduped `actual` map (`guide 11 views · app 12 panes + 1 modal · manifest 24`) and adds a failing integrity check `guide_views + app_panes + app_modals === manifest_items`. The old raw-array sum counted `settings` twice (13+1=25).
  - Mission shortcut `m` ignores `contenteditable` targets and Ctrl/Meta/Alt combos; invalid `oly_mode` storage falls back to Simple; no disclosure control residue in the shell (tested in `mission-mode` M-11/M-12).
  - `atomic-json.ts` has an explicit `win32` early return for directory fsync; `BurnGuardOptions` accepts a lock timeout override and a busy lock makes `activateBurn` fail closed (`ok:false`, no `burn-guard.json` written) — tested as `atomic-write` A-10.
  - Source-verified: burn-guard has zero direct `writeFileSync` and all four mutators plus legacy migration lock; policy/go-usage/strategy-state use lock + atomic writes; preview/odometer/decisions routes use `requireReadAuth`; Electron local/tunnel bind is `127.0.0.1`, only explicit `lan` binds `0.0.0.0` (with token).
- **Decision Ledger (`src/lib/decision-ledger.ts`).** Schema `olympus.decision-ledger/1`: append-only JSONL at `~/.olympus/decision-ledger.jsonl`, mode 0600, written under `withFileLock`, canonical sorted-key SHA-256 hash chain (`seq`, `prevHash`, `hash`). Editing, reordering, seq gaps and malformed lines are detected at a named seq. Only safe decision fields are stored (no prompts/keys/tokens). `guardedModelForGod` records router decisions (disable with `OLYMPUS_DECISION_LEDGER=0`); `/api/olympus/policy` records BURN confirm/refusal/stop/kill/reset. Read-only `GET /api/olympus/ledger/decisions` behind `requireReadAuth` returns verified chain metadata + latest entries (limit capped 500), no writes/secrets.
- **P1-2 per-lap odometer (`src/lib/lap-odometer.ts`).** Schema `olympus-odometer/1`, pure core (`computeLapOdometer`, no fs/network/clock/random): cycle window = first hop start → last hop settle; total cycle spend = MEASURED sum of ledger `spend_estimated_usd` rows inside the window (USD canonical); per-hop allocation = token-share share of measured spend, tagged `DESIGN-MATH`; hops without tokens keep `allocatedSpendUsd=null`; no telemetry returns no cycle and `spendUsd=null` (never fake $0). Read-only `GET /api/olympus/odometer?slug=` uses safe slug resolution under `<vault>/02_Projects/<slug>` (rejects `..`/traversal) + `requireReadAuth`; reader strips prompts/reasoning/outputTail/session. No new UI/menu.
- **Roadmap/docs.** `DTA.v0151`, `road v0.1.51` measured; visible-thinking moved to `v0.1.52` (Simple/Advanced modes), C6 narrative/checkpoints to `v0.1.53`; P1-2 odometer is delivered in v0.1.51. READMEs (8), AGENTS, patch notes, stable manifest, guide manifest, assets manifest updated.

### Evidence

- New suites: `decision-ledger.test.mjs` (10 checks: chain, tamper, order/gap, normalization, `guardedModelForGod` integration, route read-only/guard, absent ledger), `lap-odometer.test.mjs` (9 checks: cycle, measured totals, DESIGN-MATH allocation, no-token/unallocated, grace, order independence, privacy strip, route guard), `audit-closure.test.mjs` (6 checks: menu count, atomic win32/timeout, writers locked, route/bind guards, mission shortcut/mode/no-residue).
- Extended: `atomic-write` A-10 (busy lock fail-closed), `mission-mode` M-11/M-12.
- `menu-audit`: `guide 11 views · app 12 panes + 1 modal · manifest 24` PASS. Battery: **96 PASS / 0 FAIL / 0 SKIP (declared) of 96**; `hygiene` 13/13; `f0:check` green; kernel (`walker.ts`, gates, P1-2 library, `cost-caps.ts`) untouched.
- Honest limits: per-hop odometer cost is an allocation (`DESIGN-MATH`), only cycle totals are `MEASURED`; odometer reads the local ledger/telemetry, not provider invoices. The ledger verifies the full chain; returned entries are capped at 1,000 internally (including odometer decision counts) and 500 via HTTP.

## [v0.1.50] — 2026-12-14

### Added — Mission 3.0: Simple/Advanced and clean redesign

- **Disclosure control removed.** The three-level `disclosure 1/2/3` control in the rail and the top-bar cycle button are gone from the mission UI/JS/CSS (`data-act="disc"`, `disc-cycle`, `disc-2/3`, `oly_disc`). A single **Simple / Advanced** segmented switch in the top bar replaces it: **Simple is the default**, persisted in `localStorage` (`oly_mode`), and keyboard `m` toggles it.
- **Clean mission redesign aligned to app + landing.** Flatter surfaces (`var(--p)` cards with 1px borders, no gradient cards), quieter type scale, fewer cards and more whitespace; the rail, top bar, tables and footer follow the landing/app tokens and the six themes.
- **Simple home.** The Launch view now opens as a compact home: canonical animated hero mark, honest tagline (`TEN GODS · ONE LIVING MACHINE` / `a brain that learns — and forgets on purpose`), four quiet metrics, four primary actions (Library, Community, Costs, Roadmap), latest measured milestone and a local-first note. Footer Corpus list hidden in Simple.
- **Advanced mode.** `body.mode-advanced` reveals the reference detail: categories, decisions, prep checklist, stack table and risks, plus `.l2/.l3` details inside records. There is no third level.
- **Same brand SVG/animation.** Hero mark uses the canonical OLYMPUS peak with crossed orbit rings and three pulsing dots; `brandOrbitA`/`brandOrbitB` + `brandPulse` mirror the landing/app animation and honor `prefers-reduced-motion` (animations disabled).
- **Menu contract.** `scripts/f0-menu-manifest.json` and `scripts/menu-audit.mjs` now declare/require `modes: ["simple","advanced"]`, `defaultMode: "simple"` for every item, with no disclosure field.
- **Tests + docs.** New `scripts/mission-mode.test.mjs` (10 assertions: no legacy control, default Simple, handlers, two-mode CSS, home/adv-only blocks, footer rule, animated mark, EN/PT parity, 11 views, menu contract). `DTA.v0150`, `road` v0.1.50 measured, `DTA.v0149` hash preserved, READMEs, AGENTS, patch notes, stable manifest updated. P1-2 odometer moved to the free slot v0.1.53.

### Evidence

- `scripts/mission-mode.test.mjs`: all 10 checks pass; menu-audit PASS (11 guide views + app panes); `guide:check`, `docs-check`, `docs:regen:check`, `assets:check` green.
- Headless Chromium renders verified at 1440px and 390px: Simple home clean, top-bar Simple/Advanced switch visible, Advanced shows the full sections; no console error.
- Battery: **93 PASS / 0 FAIL / 0 SKIP (declared) of 93**; hygiene **13/13 PASS**; kernel diff unchanged.
- Honest limits: historical records inside the data corpus still mention the old three-level policy as history; the live UI shell has no disclosure control. Mobile keeps the horizontal rail scroll pattern already used by the mission.

## [v0.1.49] — 2026-12-14

### Added — Task Router, disconnect safety and atomic locked state

- **Entitlement-aware Task Router.** `src/lib/task-router.ts` (schema `olympus-task-router/1`) is pure and deterministic: explicit inputs, injected `now`, no `node:fs`, no `Date.now()`, no `Math.random()`. Inputs: god, phase (`plan|write|review|judge`), requested lane, fallback candidates, normalized policy strategy, lane-health, Entitlement Ledger summary, GO plan, BURN guard status, Budget Broker and cost-caps.
- **Pre-lane order.** Budget Broker → cost-caps → BURN guard → entitlement → lane choice. A blocked broker/cap/BURN returns `chosen: null` before any candidate is evaluated.
- **BURN can never be a fallback or upgrade.** BURN-only lanes (`kimi-k3.1-pro`, `hy3`, `hy4-preview`, `mimo-v2.6-pro`, `gpt-5.6-luna`) are rejected unless the active strategy is `go-ultra` AND an explicit allowed BURN session is active — even when they are the only healthy lane. `go-ultra` with BURN off blocks with `burn-guard:<reason>`.
- **Unknown quota blocks judgment (D2).** `judge`/`review` phases with no confirmed entitlement block with a named reason (`judgment-blocked:<reason>`); write/plan phases may proceed with unknown but keep limits/remaining null and tag the decision `SEED` — never unlimited. Windows with known remaining ≤ 0 are skipped (`entitlement-exhausted`). The only judgment exception is a `local/` lane explicitly requested by the user (tagged `LOCAL`, still subject to broker/caps); automatic local fallback is forbidden.
- **Visible degradation.** Degrading from the requested lane to a fallback returns `{ from, to, reason, avoidedCostUsd, tag }`; `avoidedCostUsd` is `null` and tagged `DESIGN-MATH` until measured; USD is canonical.
- **Integration without touching the kernel.** `guardedModelForGod` (`src/lib/agent-model.ts`, already called by the walker) now routes GO lanes through the pure router; `routeGodModel` exposes the full decision. `walker.ts`, deterministic gates, P1-2 and `cost-caps.ts` are unchanged. Read-only `GET /api/olympus/router/preview` returns the decision + entitlement/lane-health/burn summaries behind `requireReadAuth` (Host/Origin guard), no writes, no credentials/source URLs.
- **Disconnection harness.** `scripts/disconnect-resume.test.mjs` uses public walker APIs + fixtures only: hop A completes once, simulated provider disconnect before hop B parks B with named state, lane-health marks the lane dead, router degrades B to a live non-BURN fallback, resume completes B without re-running/rewriting A, without duplicate ledger charge, within the cap, and releases the walk lock cleanly.
- **MED-01 hardening — atomic writes AND lock/CAS.** `src/lib/atomic-json.ts`: `atomicWriteJson` (temp in same dir → fsync file → rename → fsync dir, mode 0600, no temp leftover) and `withFileLock` (exclusive `O_EXCL` lock, stale-lock stealing only when owner pid is dead, timeout). Applied to `burn-guard.ts` (activate/deactivate/kill/reset/migrate), `policy.ts` (go-plan sync, user build save, installed record), `go-usage.ts` (`writeGoPlan`) and `strategy-state.ts` (`writeStrategyState`). Burn mutations re-read state **inside** the lock; a concurrent `burn-kill` and `burn-confirm` can never resurrect BURN (final state killed, locked re-read refuses confirm after kill).
- **Tests + CI.** New suites `task-router.test.mjs` (22 assertions), `disconnect-resume.test.mjs` (12), `atomic-write.test.mjs` (9, cross-process races via child processes). `core.yml` runs them and adds a frozen-kernel diff gate against `v0.1.48`.
- **Docs.** `docs/guide.html` `DTA.v0149`, `ver`, `road` v0.1.49 measured, anchors, 8 READMEs, AGENTS, patch notes, stable manifest.

### Evidence

- Battery: **92 PASS / 0 FAIL / 0 SKIP (declared) of 92**; hygiene **13/13 PASS**; `f0:check` green; `policy:check` unchanged (`olympus.policy/1`, 5 builds, 0 MCP / 0 skills) and `clean:check` green.
- `git diff v0.1.48..HEAD --name-only` has no `walker.ts`, deterministic gates, P1-2 or `cost-caps.ts`.
- New files: `src/lib/atomic-json.ts`, `src/lib/task-router.ts`, `src/app/api/olympus/router/preview/route.ts`, `scripts/task-router.test.mjs`, `scripts/disconnect-resume.test.mjs`, `scripts/atomic-write.test.mjs`.
- Honest limits: disconnection is a deterministic harness (simulated outage, not a live provider incident); provider quota unknown remains unknown and is not treated as unlimited; `avoidedCostUsd` is null (`DESIGN-MATH`) until measured; the router's unknown-entitlement write path does not claim limits or headroom.

## [v0.1.48] — 2026-12-14

### Added — Policy layer, BURN guard and real clean install

- **Declarative policy.** Root `olympus.json` (`olympus.policy/1`, version 1) plus `builds/*.json` (`olympus.build/1`: `clean`, `a`, `b`, `c`, `d`) are validated against versioned schemas. `scripts/policy-check.mjs` and `npm run policy:check` gate the policy (part of `f0:check`).
- **Reproducible hashes in `go-plan.json`.** `src/lib/policy.ts` canonicalizes objects (sorted keys), computes `policyHash` / `buildsHash` / combined `hash`, and records them under `~/.olympus/go-plan.json → policy` while preserving `plan`, `startedAt` and existing fields (`writeGoPlan` now preserves the record too).
- **Three visible modes.** `src/lib/policy-modes.ts` and `strategyEntries()` expose exactly **ECO** (`go-eco`, default), **BALANCED** (`go-balanced`) and **BURN** (`go-ultra`). Legacy aliases normalize and migrate (`go-budget` → ECO; `go-quality`/`go-max-quality` → BALANCED, never implicit burn; `burn`/`go-burn` → BURN); internal lanes (`zen-*`, `local`, `free-*`, `custom-*`) and legacy tiers are not exposed by the policy picker. Strategy labels use ECO/BALANCED/BURN.
- **BURN guard.** `src/lib/burn-guard.ts` + `GET/POST /api/olympus/policy`: BURN is off by default; activation refuses without explicit `confirm:true` / `burnConfirm:true`; one session defaults to **$5 / 30 min [SEED]** and is clamped to **$25 / 120 min**; sessions expire; the per-session USD ceiling is checked against the ledger; `burn-kill` stops and blocks reactivation until explicitly reset. Open budget-guard mode and time-boxed trials cannot unlock BURN; `apply-strategy.js` refuses `go-ultra` without an active confirmed session even with `--force`. `spendGuardBlockForProject` degrades an unconfirmed/expired stored BURN to BALANCED and keeps the Budget Broker / `cost-caps.ts` in front of any active session — BURN never bypasses caps.
- **User-editable builds + subscription gate.** `src/lib/policy.ts` validates builds with a strict field whitelist; `POST /api/olympus/policy/builds` supports `save`, `install` and `delete`. A build that requires a missing subscription (`go`, `go_plus`, `chatgpt_plus`, `zen`, `local`) is refused with `MISSING_SUBSCRIPTION`; normalized builds can never install BURN implicitly. Installed records are written `0600`.
- **Real clean install in the package.** `scripts/prepare-standalone-clean.mjs` sanitizes `.next/standalone`: `opencode.json` with `mcp: {}` (0 MCP), `.mcp.json` removed, `.opencode/skills` removed (0 skills), `olympus.json` + `builds/*.json` shipped, dev-only trees pruned. `verify-standalone.mjs` and `after-pack.cjs` refuse to package unless the runtime root is 10 gods · 61 demigods · 0 MCP · 0 skills. `electron-builder.yml` excludes the dev `opencode.json`, `.mcp.json` and `.opencode/skills/**` from `app.asar` and updates the package description.
- **UI.** Settings and Provider Settings show three mode buttons; selecting BURN requires an explicit confirmation dialog naming the session ceiling, expiry, kill switch and that cost-caps/Broker still apply. Provider routes normalize aliases and require `burnConfirm:true` for BURN; switching back to ECO/BALANCED ends the session.
- **Mission + docs.** `docs/guide.html` `DTA.v0148`, `ver`, `road` v0.1.48 measured, F0 checks, policy hash anchors; READMEs (8 languages) and AGENTS.md updated with the three modes, BURN guard and clean-install contract.

### Evidence

- `scripts/policy.test.mjs`: 39 assertions covering schema/hash reproducibility, canonical JSON, invalid policy/build rejection, user build validation, missing-subscription refuses, install when complete, `go-plan.json` hash preservation, 3-button surface and aliases, BURN default-off/confirm/clamp/expiry/ceiling/kill switch/reset, legacy migration, budget-guard interplay, cost-caps never bypassed, clean-install contract and packaging wires.
- Updated suites for the new contract: `budget-guard`, `spend-guard`, `v092-runtime` (3-button picker + ECO/BALANCED/BURN labels). Merged main's parallel security baseline (`auth-origin-guard`, strict local Host/Origin matching, `PORTFOLIO-SECURITY.md`, `.well-known/security.txt`) into this release; `battery`: **89 PASS / 0 FAIL / 0 SKIP (declared) of 89**.
- `policy:check`, `clean:check`, `f0:check`, `hygiene` and the packaged runtime clean-install gate (after `build:app`).
- Kernel paths (`walker.ts`, deterministic gates, P1-2 library, `cost-caps.ts`) are unchanged.

## [v0.1.47] — 2026-12-14

### Added — Chamber of Limits and Budget Broker

- **Budget Broker.** `src/lib/budget-broker.ts` reserves plan 15% / write 55% / review 30%, protects the review reserve from plan/write spending, and evaluates the tightest configured cost window.
- **80% breaker + Economy Mode.** At 80% of the active cap the breaker trips; non-eco strategies degrade to eco, the review reserve remains protected, and the state is visible in the Cost surface.
- **Live budget panel.** `src/components/olympus/budget-broker-panel.tsx` shows spend, cap, remaining, phase allocations and breaker state with MEASURED/SEED/UNKNOWN tags. `GET /api/olympus/budget-broker` is read-only.
- **Additive enforcement.** `spendGuardBlockForProject` consults the Broker before the existing spend guard. `cost-caps.ts`, the walker, deterministic gates and the P1-2 library are unchanged.

### Evidence

- `scripts/budget-broker.test.mjs`: 15/55/30 reserve, review protection, 80% breaker, Economy Mode, phase overspend, no-cap honesty, NaN guards, real cost-caps/ledger snapshot and spend-guard integration.
- Existing `spend-guard`, `cost-caps`, `budget-guard`, `context-handoff` and `provider-entitlement` suites stay green.
- Mission `road` v0.1.47 and `DTA.v0147` updated to measured.

## [v0.1.46] — 2026-12-14

### Added — provider foundation

- **Provider Registry.** `src/lib/provider-registry.ts` and `prices/providers.json` keep subscriptions, plans and quota windows in versioned data: 14 providers seeded from `DTA.subs` and the verified GO limits, content hash verified on load, seven-day staleness degraded to `unknown`, and unknown is never unlimited.
- **Three-state Entitlement Ledger.** `src/lib/entitlement-ledger.ts` projects the registry into `confirmed` / `estimated` / `unknown` rows with explicit reasons; missing or stale limits keep limits and remaining null, and judgment requires a confirmed month limit. `GET /api/olympus/entitlements` is read-only and never exposes credentials.
- **Leaderboard ingest.** `scripts/leaderboard-ingest.mjs` validates the CSV schema, records the raw `sha256`, preserves `supported`/`estimated`, keeps aliases and unmatched names, tags every row `SOURCE`, and fails closed without partial output.
- **MCP guards.** `scripts/mcp-security.test.mjs` locks the GitHub token to its environment placeholder, roots the filesystem MCP at the project sandbox, keeps GitHub planner-scoped and filesystem baseline-scoped, and preserves the clean-install contract of zero MCP.

### Fixed

- **Clean chat clear.** The eraser now leaves a genuinely empty transcript (the intent empty state only); the stored transcript and model context stay untouched.
- **Mission mobile header.** The redundant left rail-collapse button is hidden below 900px; the mobile menu stays in the header and desktop collapse remains.

### Evidence

- New suites: `provider-entitlement`, `leaderboard-ingest`, `mcp-security`; context-handoff `T-2` updated for the clean clear.
- `npx tsc --noEmit`, lint, `f0:check`, `docs:check`, `guide:check`, `menu:audit`, `lane:audit`, `assets:check`, `clean-install-check` and `repo:privacy` pass.
- Kernel paths (walker, deterministic gates, P1-2 library and `cost-caps.ts`) are unchanged.

## [v0.1.45] — 2026-12-14

### Added — Shell 2.0

- **One fullscreen stage.** The split dashboard is reserved for secondary
  panes. Apollo, the command box, the brain, the preview, the gods, the cost
  and the Market are full screens behind a quiet seven-item dock; one primary
  action per surface and three disclosure levels (dock, box, full stage).
- **The brain in a box.** The atlas is framed as a level-2 box with the node
  and edge truth in its header; filters open as a drawer. `Cmd/Ctrl+B` flips
  between Apollo and the brain, and a compact node-count box in the Apollo
  header opens the map.
- **A command box separate from Apollo.** The terminal screen runs one
  allowlisted binary in the active project through `/api/olympus/terminal/exec`
  — no shell metacharacters, a minimal environment, a 20s ceiling and a 64KB
  cap. Apollo's chat stays on its own surface and is never unmounted by it.
- **The Market.** MCP plugins (the existing verified market), Skills (a new
  read-only catalog of the shipped SKILL.md files), Builds (the Build Hub) and
  References live in one quiet hub. Installs stay local; the catalog is never
  the main screen.
- **Crystal builds with Callimachus.** `crystal-reference` and `crystal-skill`
  seed the curation lane: provenance, expiry, a scan and a restore gate.
- **Community reference links.** A saved reference can be shared as a
  text-only `#ref=` fragment that the static mission renders; no account, no
  server, no execution.
- **The landing brain atlas.** Four decorative states — Pure, Medium, Wise,
  Addicted — with the Compact Brain maintenance rule. It is an animated SVG,
  not a live data surface.
- **Clean install contract.** `builds/clean.json`: 10 gods, 61 demigods, five
  protocol instincts, zero MCP and zero skills by default; catalogs are lazy.
- **Assets move with the release.** `screenshots/assets.manifest.json` records
  the version, build id and sha256 of the hero screen and the stamped SVGs;
  `npm run assets:check` fails a stale image.

### Changed — less chrome, the same machine

- The Apollo header is named Apollo; the Parthenon column is hidden on the
  full-stage terminal and remains available on the Gods screen.
- The project tab bar only appears with a second project; the status bar no
  longer carries the focus-mode toggle.
- The mobile companion's Details sheet opens **the full shell** on the same
  origin: the `#t=` token is exchanged once for the desktop's httpOnly cookie.
- The mission's mobile header is a fixed, compact stack: the rail is fixed at
  the top, the top bar sits directly below it, the body scroll is locked and
  the main view owns the scroll. The static version chip is a registered
  docs-regen surface and reads v0.1.45.

### Fixed — F0 closure

- D-16: the eight canonical benchmark rows are tagged DESIGN-MATH and marked
  `design`, not promoted to verified.
- The menu audit now checks disclosure levels and the dynamic pane entries;
  the guide's Studio/Audit views have keyboard shortcuts.
- `hy3` and `hy4-preview` are recorded as strategy-only lanes with their
  probe source instead of warning on every run.
- The published README screen is recaptured from the Shell 2.0 build.

### Evidence

- `npm run f0:check`: docs, guide hash, menu 24/24, lane 386 ids, assets hash,
  clean install, privacy.
- `npm run assets:check`: the hero screen and the stamped SVGs are current.
- The full battery and hygiene gates are recorded in the release body.

## [v0.1.44] — 2026-12-14

### Fixed — the Electron window actually opens

- The BrowserWindow is created with `show: true` and the palette background;
  `ready-to-show` still focuses it, but a missing event can no longer hide the
  app forever.
- A 6-second watchdog logs `visible`/`bounds` and calls `show()` + `center()` +
  `focus()` when the window is not visible; the old 30-second net remains.
- Packaged icons resolve from `resources/next-standalone/public` first, so the
  AppImage finds `logo.png`/`logo.ico` without an extraction symlink. The Linux
  desktop entry uses the same icon root.
- `ready-to-show` is logged; window/tray/dock now use the flat OLYMPUS mark on
  the packaged app.

### Evidence

- Hygiene 13/13; docs D-1..D-19 PASS (D-16 documented); battery 83/83.
- The v0.1.44 AppImage was launched on this Wayland host and the window check
  reports `visible=true` before publishing.
- Provider Registry moved to v0.1.45; the rest of the minimal shell and open
  data are unchanged.

## [v0.1.43] — 2026-12-14

### Changed — the minimal shell

- **Activity bar:** four primary destinations (Brain, Intelligence, Cost,
  Benchmarks) plus a **Gods** flyout and a **More** flyout. The old 10 nav
  icons and 10 god icons no longer occupy the rail at once.
- **Status bar:** the brain metric wall (instincts/skills/agents/confidence)
  and the secondary launchers moved out of the bar. A single **More** menu
  holds Compact Brain, Follow Agent, Studio, Mobile, Talent, diagnostics and
  patch notes; the bar keeps the project, run-state, cost, SSE, APIs and
  window controls.
- **Flat surfaces:** no decorative gradient in the activity bar, no backdrop
  blur on the mission top bar, flat gold buttons and `--on-accent` tokens.
- **Six shared themes:** OLYMPUS (official), Vampire, Celestial, Paper, Bloom
  and Mint. The landing and the mission use the same selector, palette and
  persisted `oly_theme`.
- **One brand mark:** flat gold peak, two rings and three dots across the
  site, README header, Electron ICO/PNG icons, favicons and the themed mark.
- **Open data:** `scripts/data-bundle.mjs` extracts the guide DTA block,
  verifies gzip/Brotli/JSON round-trips before writing, and publishes
  `/data/olympus.json`, `.json.gz`, `.json.br` and a SHA-256 manifest.
- **Install/auth:** the pinned download shows size and SHA-256; the auth flow
  is `olympus opencode` → `/connect` → close → open OLYMPUS.

### Evidence

- App shell: tsc and lint green; hygiene 13/13.
- Landing/mission: six themes, 4-step auth, `/data` 200 with gzip/br headers.
- Battery 83/83; docs D-1..D-19 (D-16 remains the documented warning).

## [v0.1.42] — 2026-12-14

### Added — the public door, in eight languages

- **Landing v2.** A complete install lane for Linux (AppImage), Windows
  (WSL2 + WSLg) and macOS (a Linux VM, because WSL is Windows-only), an
  animated install diagram, the latest release card with patch notes, and a
  source path that names the Node 22 LTS prerequisites.
- **Eight languages** (en, pt-BR, es, fr, de, ja, zh, ar) with a persisted
  selector and RTL Arabic. The selector translates the front door, the
  install steps, the privacy notice and the footer; proper nouns stay.
- **Privacy by construction.** A dismissible banner and `/privacy/` page state
  the truth: no analytics, no tracking cookies, no account; only `oly_lang`
  and `oly_consent` live in localStorage. The policy ships in English and
  Portuguese.
- **A single orbit mark** across landing, loader, footer, favicon and mission,
  with animated rings and orbital dots; the install diagram and loader are
  self-hosted SVGs.
- **A shared CSP** that allows only self scripts, self manifests and
  same-origin fetches; the Vercel header and the page meta agree.

### Fixed — the mission flow and disclosure

- **Flow viewer camera.** The `fit()` routine mixed screen pixels with SVG
  viewBox units; the viewBox now does the fitting and the group transform is
  the relative zoom. The default is **100%**, with **Fit**, **1:1**, **+/−**,
  a live percentage and pan/wheel in graph units.
- **Disclosure 1/2/3.** The buttons had CSS but no handler; the body classes
  are now applied, persisted in `oly_ui.disc` and restored on boot.
- **Mission alignment.** Gradient wordmark and uppercase tracked labels are
  gone; active navigation is flat, the brand is the shared orbit mark, and
  the version chip reads the manifest at runtime.

### Changed — repo and release hygiene

- Removed `ISSUES.md`, `KNOWN-ISSUES.md` and `HYGIENE.md`; the living guide
  and GitHub issues are the source. `docs-check` and `docs-regen` were
  updated with the new surface list.
- `docs/guide.html` is the canonical corpus; the landing is generated from
  `VERSION`, `public/patch-notes.json`, `public/stable.json` and
  `public/hygiene.json`, so the front door cannot drift.
- **Repository unslop.** Twenty-six superseded docs were removed (ISSUES,
  KNOWN-ISSUES, HYGIENE, EDITORS, LOCAL-LLM, MODEL-STRATEGIES, VOICE,
  LANGUAGES, MEDIA, RETRIEVAL, BRAIN-HEALTH, MCP, TESTING, WORKFLOW, GATE,
  DISTRIBUTION, IMAGE-GEN, ARCHITECTURE, BENCHMARKS, TOKEN-ECONOMY,
  STABILITY, V1-READINESS, MOBILE, RESPONSIVE, BUILD-HUB, BUILD-VERIFY).
  The root keeps 15 docs; the README is a five-minute front door, and the
  code strings and tests point at the living guide.
- **The rule is standing law.** `AGENTS.md` and `CONTRIBUTING.md` now require
  repository minimalism: the root is the code, the gates and the minimum
  legal/agent surface; explanation and empirical data live in the mission.
  A new root document requires an explicit removal. Every later project
  inherits the rule.
- The demo generator now uses one canonical release note and one canonical
  testing block, so a regeneration cannot resurrect a stale v0.1.36/v0.1.17
  claim in the localized READMEs.
- Stale branches `feat/v0.1.40` and `perf/v0.1.39` are removed; the open
  Dependabot updates are merged after the release checks.
- Gates: hygiene 13/13, battery 83/83, docs D-1..D-19 green (D-16 remains an
  open human decision on 8 DESIGN-MATH rows marked verified).

## [v0.1.41] — 2026-12-14

### Added — the living guide and the F0 gate

- **`docs/guide.html` is now the canonical corpus.** The mission guide ships
  in the repository (one offline HTML file, 296 KB), with its data block
  extracted and hashed by `scripts/guide-data.mjs`; `docs/guide.manifest.json`
  records the version, the data hash, the source hash and the audit results.
- **Vercel free is the primary host; GitHub Pages is the fallback.**
  `.github/workflows/pages.yml` is materialized from the guide's `DTA.pages`
  block; the guide is the community surface and the bridge for sharing
  configurations.
- **Divergence gate D-14..D-19.** The guide must exist and name `VERSION`, the
  manifest hash must match the data block, verified benchmarks may not carry
  `DESIGN-MATH`/`SEED`, every technical doc carries a release stamp,
  `public/stable.json` names the release, and the data block keeps its
  required sections (including AES-256-GCM metadata).
- **Editorial landing page.** The front door carries a branded loader, an
  animated orbit, the walk/pantheon/receipts sections and measured release
  numbers injected by `scripts/build-site.mjs`. The page is branded for OLYMPUS.
- **Menu audit.** `scripts/menu-audit.mjs` derives 11 guide views and 12 app
  panes + the settings modal from the UI and requires exactly one pillar
  (E1..E5) or port (P0-1..P0-4) per item in `scripts/f0-menu-manifest.json`.
- **Lane audit.** `scripts/lane-audit.mjs` validates every assigned lane
  against a dated `opencode models` snapshot and refuses a dead assigned
  lane; strategy-only lanes are warnings, never silent.
- **CSP + privacy.** The guide carries a Content-Security-Policy (no network
  except the user-initiated `https://benchlm.ai` fetch), `no-referrer`, a
  host-path detector, and a repository privacy allowlist for exactly four
  files under `docs/` (guide, manifest, header, Vercel config).

### Changed

- **OpenCode v2 updated:** `@opencode/cli` and `@opencode/plugin` 2.4.6 →
  2.5.1 (`opencode v2.5.1`).
- **`VERSION` 0.1.41; `package.json`/lock aligned.** The forward roadmap table
  in `ROADMAP.md` is generated from the guide data; README carries the living
  guide link and a new Latest entry.
- **`gods:check` catalogue fallback:** the check now accepts a lane present in
  the live `opencode models` catalogue when the local cache is stale, and
  reports the context window as unknown instead of inventing it.

### Evidence

- `docs-check` PASS with D-14..D-19; guide data sha256 `02baacfede36…`
  (297,708 bytes) recorded in `docs/guide.manifest.json`.
- **Battery 83/83 green** (2026-12-14); **hygiene 13/13**; TypeScript and lint
  green.
- **OpenCode 2.5.1 isolated gate APPROVED** (serve boot, suspend recovery, v2
  sessions, agent/model/prompt, SSE, token usage, abort, schema, clean exit).
- Menu audit: 11 guide views + 12 app panes + 1 modal, 0 undeclared.
- Lane audit: 0 assigned lanes outside the live catalogue. The 2.5.1 catalogue
  no longer lists `hy3` and `hy4-preview`; two strategy-only references are
  reported as warnings and are not assigned by the current config.
- Guide privacy scan: 0 blocking findings; only `docs/guide.html`,
  `docs/guide.manifest.json`, `docs/header.svg` and `docs/vercel.json` are
  public under `docs/`.
- Static deployment: Vercel project `olympus`; canonical host
  `https://olympus.7badger.com` (landing at `/`, mission at `/mission/`) built
  by `node scripts/build-site.mjs` → `dist-site`; the mirror is
  `https://olympus.7badger.com`.

### Known limits

- The guide's 8 canonical benchmark rows are tagged `DESIGN-MATH` while their
  status says `verified`; D-16 reports this as a warning until the maintainer
  decides whether they were measured (re-tag `M`/`F`) or design premises
  (demote to quarantine).
- The Vercel custom domain needs a DNS-only CNAME: `olympus` →
  `7c808d6eb1e1cdb9.vercel-dns-017.com` (proxy off). Until it verifies, the
  site is live at `https://olympus.7badger.com`.
- The single host is **Vercel free** (no VPS): `olympus.7badger.com` is a
  static build (`node scripts/build-site.mjs` → `dist-site`) with the landing
  at `/` and the mission at `/mission/`. The custom domain needs the Cloudflare
  CNAME to Vercel; until it verifies, the same site is live at
  `https://olympus.7badger.com`. Enabling GitHub Pages is a repository
  setting, not a code change; the workflow is ready as a fallback.
- The 21.1 GB disk reclaim (five old merged build trees) is measured and
  documented but not executed without an explicit removal command.

## [v0.1.40] — 2026-12-09

### Fix — preview runtimes and stable ownership (2026-12-10)

The manager always spawned `npm run dev`, which could miss a custom preview command or a runtime binary. The resolver now prefers `scripts.preview`, adopts a live `.preview.pid` and restarts a build-once preview after a frontend artifact. It respects the project package manager and includes the usual Bun and Cargo binary directories in its PATH.
- **Any runtime.** `previewCommand` in `project.md`, Cargo projects
  (`cargo run`), npm preview/dev, Bun dev, shell commands and static HTML are
  resolved before the static shortcut. `ensureProjectDeps` skips Cargo and
  uses `bun install` for Bun.
- **Manager port truth.** `/api/olympus/live-preview` probes the manager's
  proved port when it differs from the note, so adopted/daemon previews open
  on the real URL. Stop removes the matching `.preview.pid` and frees the port.
- **Verification:** the preview contract suite passed all eight checks.

### Fix — per-project session readers (2026-12-09)

The v0.1.40 writer moved the conversation→session map to
`~/.olympus/sessions/<slug>.json`, but the context bar, phone queue, Sync Map
and cost attribution still read the legacy global file.

- `session-map.ts` now exposes `lookupConversation`, `allSessionRecords` and
  `sessionProjectIndex`; a named project never adopts an unowned legacy record.
- `/api/olympus/context-usage` accepts `project`; `ContextIndicator` sends the
  tab's slug. A new conversation returns `unknown` until usage is available.
- Phone queue, `atlas-sync` app-session set, cost project attribution and
  `apply-strategy` clean-up all read/clear every per-project map.
- The context-isolation probe now covers lookup, mismatch, all-records and
  session→project indexing.



### Multi-project isolation — one project can no longer eat another's context

- **Context is per project.** `~/.olympus/opencode-sessions.json` was one
  global conversationId map written by the app and every lane serve; the live
  file held 3 of 40 conversations, and 6 conversations were shared by two or
  three projects. The new `session-map.ts` stores one file per project, merges
  on save under a cross-process lock, writes atomically, and refuses a record
  owned by another project. The terminal runs a one-time duplicate audit and
  rotates every shared conversation to a clean id.
- **Reset is per project.** `reset-session` no longer calls `cleanupServer()`
  (which aborted every other tab's run). It forgets only this project's
  conversation, keeps the shared warm serve, and the next prompt creates a
  fresh session. `hard: true` remains the explicit whole-serve admin reset.
- **Capacity unlocked.** `multi-project.json` (default `manual`: 4 walks,
  4 previews, 8 tabs, quota advisory) replaces the hardcoded 2/1/1 policy.
  The v0.1.39 bug — spend guard OFF but the Parthenon still showed 0 projects
  because monthly 93% >= 85% and weekly 97% >= 95% — is cured: quota is a
  warning unless `quotaBlocks: true`, and the supervisor only enforces the
  limit in `auto` mode. The Parthenon card shows the real slots and a
  one-click "Enable multi-project mode".
- **Preview recovery.** The surface mounts only after the probe answers, and
  a `did-fail-load` no longer gets overwritten by `did-stop-loading` (the
  error-page-that-stayed-blank specimen). The manager cap is 4 previews with
  a 1.5 GB V8 heap; the app scope max is 8G.
- **Hop context.** Every hop prompt now carries the project brief (generation,
  hops, park, design) and tells the god to read `project.md`,
  `.olympus-context.json` and `plan.md`; a hop never imports another project's
  chat or decisions.

**Verification:** the context-isolation probe covers per-project files, merge-on-save and mismatch refusal. The capacity probe covers the configured walk and tab limits.

## [v0.1.39] — 2026-12-08

### Host Containment & Cleanup — the terminal stops taking the host down

- **Cleanup lanes.** `olympus cleanup` now accepts `--tests` (Playwright,
  Chromium and test-spawned `next dev`), `--mcp` (idle MCP fleets whose cwd is
  not this session or the app root), `--files` (logs/temp/dead pid files) and
  `--deep` (all three). `--include-cli` stops OTHER OpenCode CLI/serve trees;
  the current session and its ancestors are always protected. `--dry-run`
  censuses without killing, deleting or rewriting a registry.
- **One test lane.** `scripts/lane-lock.mjs` is a cross-process, owner+command
  checked lock with stale-pid/TTL reclaim. `olympus run --lane test -- <cmd>`
  runs a heavy lane under the lock and the `olympus-tests.slice` cgroup. The
  Olympus `permission.ask` hook refuses a second concurrent test command and
  releases the lane on `tool.execute.after`.
- **CLI cgroup.** `olympus opencode` launches inside `olympus-cli.slice`
  (3G high / 4G max / 1G swap) instead of inheriting the terminal's
  `MemoryMax=infinity`. The app defaults to 4G high / 6G max / 1G swap and all
  scopes set `ManagedOOMMemoryPressure=auto` at 60%.
- **Flight recorder.** `src/lib/host-guard.ts` appends memory, swap, load,
  cgroup usage and the top RSS processes to `~/.olympus/perf/host.jsonl` every
  15s (8 MB, rotates). `OLYMPUS_HOST_GUARD=off` disables it.
- **Scoped GPU relaunch.** A GPU/renderer crash relaunch goes back through
  `systemd-run` with the same slice/limits (`OLYMPUS_SCOPED=1`), instead of
  escaping the app's cgroup.
- **Measured cleanup.** The live run stopped 38 processes (two Playwright
  runs, `next dev` 1.67 GB, two idle fleets), moved host memory from ~10.9 GB
  used to 4.1 GB used (swap 0) and freed 8 GB of disk (npm cache, obsolete
  `_npx`, old Playwright browsers, config backups).

## [v0.1.38] — 2026-12-08

### Performance Hardening — the freeze stops here

- **The MCP fleet is a tree, not a process group.** `cleanupServer` now walks
  the PPID tree; the old `kill(-servePid)` reached the serve and left every
  MCP child alive (the live specimen had three fleets and 20+ children).
  `terminateTree` SIGTERMs, waits, SIGKILLs the survivors and returns the
  measured reclaim. Hibernate, quit, reclaim and the orphan sweep use it.
- **One serve, one port.** The app chat serve owns 3777; a probe timeout is
  "busy", not "dead"; a foreign listener is named instead of bypassed. No more
  3778/3779 fleets.
- **The MCP orphan sweep.** Boot + 60 s: every known MCP command is checked
  against its owning serve; a dead serve's children are reaped, a live lane
  serve and a live foreign CLI are never touched. The census and the cleanup
  script share the ancestor guard.
- **Role-aware autoequip.** The planner lane keeps the curated six + GitHub +
  Brave; execution hops keep the six; design/QA hops add Nakkas/Playwright per
  hop. The root config drops Playwright and OriginKit from the always-on set;
  a hop manifest is capped at 8 servers.
- **Hibernate reclaims by measurement.** A live campaign between hops no
  longer pins the app chat/MCP fleet or every preview. Wake restores only the
  active project; the rest come back on demand. The HUD/notification reports
  the measured `freedMb`.
- **Light boot.** The default pane is the God Intelligence dashboard, not the
  WebGL2 brain. The 3D atlas remains one click away and is bounded in software
  mode.
- **GPU fallback with a time box.** The marker is JSON `{createdAt, appVersion,
  launches, crashes}` and expires after 24h, 5 launches or a version change.
  `--reset-gpu` remains the explicit retry; software is no longer forever.
- **The event loop is free.** `buildGraph`/`brainHealth` are cached for 30s
  (no second scan of 2,091 instincts), the `/resources` census is async with
  stale-while-revalidate, and the boot warm list is bounded.
- **Preview budget.** At most 2 managed previews (env
  `OLYMPUS_MAX_PREVIEWS`), the oldest inactive evicted, the active project
  protected; each preview gets a 2 GB V8 heap.
- **Host guard.** The launcher runs the app inside a systemd user scope
  (`MemoryHigh=6G`, `MemoryMax=8G`, `MemorySwapMax=2G`, env-configurable);
  hosts without cgroup delegation fall back to a direct launch. An OOM kills
  the scope, not the desktop.
- **CI truth.** The OpenCode gate test no longer pins a release date; the
  approved `gateDate` is validated as a real date. `main` core is green again
  with this release.
- **Docs move with the tag.** README/ROADMAP/STABILITY/V1-READINESS follow the
  v0.1.37 concise truth shape; STABILITY gains the Performance Contract.

**Gates:** `tsc` clean, `lint` clean, `docs:check` green, `repo:privacy`
green, `npm ci` + `npm audit` 0, battery 74/74 (recorded in
`public/stable.json`), build + standalone gate green. Linux x86_64 only;
Windows/macOS deferred.

**Published v0.1.38 on the v0.1.x line; v0.1.37 remains the previous stable.**

## [v0.1.37] — 2026-12-08

### Release Truth & the Linux Door

- **The installer exists again.** The `tar@8` security override broke node-gyp 13's header download (`extract needs input or file`), so v0.1.17 → v0.1.36 tagged without a single artifact. A root `preinstall` (npm 11) plus an explicit `node scripts/seed-node-headers.mjs` step in CI seed node-gyp's header cache with the system `tar` **before** `npm ci`; the README carries the one-time command for npm 10. `npm ci` builds `node-pty` and `better-sqlite3`, `tar@8` stays everywhere, and `npm audit` reports **0 vulnerabilities**. No audit exception, no forked node-gyp.
- **The release gate refuses an empty release.** `release.yml` fails if `dist-electron` has no `OLYMPUS-*` artifact, uses `--publish never` so electron-builder cannot race the explicit release step, and uploads the **AppImage** to the tag. The `.deb` was built and verified locally (1.3 GB, xz) but ships after the AppImage lane is proven; the `.tar.gz` is retired. The timeout is 60 minutes (install + Next build + package).
- **The front door is readable.** README reduced to the download, the five-command source path, the evidence, the capabilities and a grouped docs index; the 18-theme wall and the per-feature essays moved to their existing docs. Linux x86_64 is the only shipping lane; Windows and macOS are explicitly deferred.
- **The issue map is current.** `ISSUES.md` names the four open issues (all `good first issue`) and stops claiming 22.
- **Repository stance.** OLYMPUS stays public under AGPL-3.0. The future open-core edition is a separate MIT repository, private while it is in development; this release does not relicense the original tree.
- Gates: `tsc` clean, `lint` clean, `docs:check` green, `repo:privacy` green, `npm audit` 0; runtime **73/73** (0 FAIL, 0 declared skip) and hygiene 9/9. `public/stable.json` is the manifest of record.

## [v0.1.36] — 2026-12-08

### Close/Reload & Simple Settings

- **X quits for real.** The close handler now calls `app.quit()` explicitly. Before, it only set `app.isQuitting`; a hidden HUD/tray window could suppress `window-all-closed`, leaving the Electron main + Next server alive as the 1.68 GB "closed" process.
- **No more infinite loading.** The boot now runs the cleanup **before** the existing-server check (the script's parent guard protects a live external server), and `isNextAlreadyRunning` requires `/api/olympus/ping`. A stale Next that served the static shell but not the API is reaped instead of attached.
- **Settings simplified.** In Advanced, the per-god model matrix and the benchmark/diagnostics/brain/resource cards are **collapsed drawers**; Simple hides the trial/ceiling and all diagnostic cards. The spend guard off/on control stays visible, with the new labels localized.
- **App shutdown:** the reaper cleans app-managed server and preview processes left by a closed session.
- **Release truth restored in v0.1.37.** The `tar@8` security override broke node-gyp 13's header download, so v0.1.17 → v0.1.35 tagged without an installer. v0.1.37 seeds node-gyp's header cache before `npm ci`, keeps `tar@8` and ships the Linux AppImage; see the v0.1.37 entry above.
- **Repository front door.** README reduced to the download, the five-command source path, the evidence and the docs index; Windows/macOS marked deferred (Linux x86_64 is the only shipping lane); `ISSUES.md` now points at the four open issues.
- OpenCode 2.4.6; runtime 77/77; hygiene 9/9.

## [v0.1.35] — 2026-12-08

### Preview Fix, Add Project & OpenCode 2.4.6

- **Preview ownership.** Static/Eleventy lanes serve on the configured lane port. Preview failures and logs belong to the requesting project, and the error resets on project switch.
- **Visible + Add in the tab bar** (new project or an existing project), localized.
- **OpenCode 2.4.6** — CLI and plugin updated (`opencode v2.4.6`), isolated gate passed (schema v2, tokens, abort, clean exit).
- **New arsenal skill `exploded-view`** — 2D image/drawing → interactive 3D teardown. It fuses the measurement gate (`mechanism`), staged explosion/x-ray/clip/labels (`exploded-view`), self-contained offline HTML (`blueprint-3d-sheet`), one-image → 3D film (`cutaway`) and gltf-exploder. Original OLYMPUS text; references credited in `CREDITS.md` and `NOTICE.md`.
- Next 16.5.1; OpenCode 2.4.6; runtime 77/77; hygiene 9/9.

## [v0.1.34] — 2026-12-08

### Eco Unblock & Performance

- **Guard off, Eco stays.** The spend guard now has an explicit `enabled` switch. Settings → spend guard and the Parthenon's blocked state expose **turn guard off (keep Eco)**; the provider windows stay visible and can still rate-limit, but the local guard no longer blocks a turn or a hop. The weekly 75% block that stopped AIME is gone.
- **The legacy GO Budget strategy is hidden** from the Settings picker (and from the README/MODEL-STRATEGIES tables). Eco is the only economy tier; older saved states still resolve.
- **Performance: hardware acceleration re-enabled.** The stale `~/.olympus/gpu-fallback` marker was cleared; the app launches with GPU acceleration (target 60 FPS) instead of software rendering.
- **Performance: stray previews reaped.** Three test previews under `/tmp/opencode` and one AIME preview were alive (one at 88% CPU, 13 GB used). The cleanup reaper now owns test previews (`/tmp/opencode`, `aime-proof`, `aime-nobreak`) and only the preview commands; memory returned to 9.3 GB used / 5.8 GB available.
- **AIME resumed on Eco** (1/3) with the guard off and the AIME preview deliberately stopped to free memory.
- Next 16.5.1 (from the clean dependency install); OpenCode 2.4.5; runtime 77/77; hygiene 9/9.

## [v0.1.33] — 2026-12-07

### Security & Polish

- **CVE-2026-144291 / GHSA-c6wh-w8c3-cv3g (glob) fixed.** The dev-only transitive `glob@7.2.3` (electron-builder → @electron/asar / rimraf) is replaced by a root `overrides.glob: "14.0.6"`; a clean install resolves a single `glob@14.0.6`, `npm audit` reports **0 vulnerabilities**, and `@electron/asar` loads against it.
- **Safe dependency updates applied:** `better-sqlite3` 13.2.0 (native prebuild), `marked` 18.4.0, `tailwind-merge` 3.7.3, `zustand` 5.1.0. The VS Code extension's `ws` is already 8.23.1.
- **Deferred, with reasons:** `chokidar@6` is a major that changes the watcher/glob API used by the vault and the FS watch route; the extension's TypeScript 7 / @types/vscode 1.146 group needs its own migration. Both PRs are closed rather than merged blind.
- **All 7 open Dependabot PRs are closed** — four applied here, one superseded, two deferred.
- **Screens SVG fixed.** The Apollo chat cards are re-laid out inside the chat panel; no text sits on a box or under the cost panel. The tab strip names the four projects; the footer is v0.1.33.
- Runtime: 77/77 suites (42 public); hygiene 9/9; OpenCode 2.4.5.

## [v0.1.32] — 2026-12-07

### Capacity Advisor

- **The app answers how many projects fit now.** A new card in the Parthenon reads two independent limits and shows the number plus the binding reason: **RAM** (available memory vs ~1.1 GB per walk and ~1.5 GB per preview above the 1.2 GB floor, 15% headroom) and **cost** (monthly provider % vs the 85% hard stop, days left, ~$0.50 Eco project-day).
- **A deliberate policy on top:** 1 active + 1 background walk, 1 preview at a time, capped at 2 walks. The advisor never recommends more than the host and the budget can carry, even when RAM is free.
- **Measured on this machine:** RAM allows 2 walks (6.1 GB free), cost allows 1 (monthly 79%, $0.41/day to the hard stop) — so the verdict is **1 walk**, cost binding. `GET /api/olympus/resources` returns `capacity`; the card polls only while visible.
- **Eight languages:** the capacity title, number, free/walk/daily line, RAM and cost reasons and the policy are localized (en, pt-BR, es, fr, de, ja, zh, ar).
- **Project flow in the tabs.** Each tab carries one of four states — planning, execution, paused, finished — with a colour, icon, tooltip and hop count; the active tab writes the state in words. The **+** button opens a menu: new project, or an existing project not yet open. The list refreshes every 20s from the brief, so a paused walk stops looking green.
- **A stopped preview stays stopped.** The hop trigger used to resurrect the preview after every frontend artifact; a user stop is now a persistent intent (`~/.olympus/preview-stopped.json`). The stop route also reaps an unmanaged preview process for that project, so the port cannot stay green behind a "stopped" label.
- **The language survives a reboot.** The saved choice is read server-side from `~/.olympus/language.json` and injected into `<html data-language>`; a cleared localStorage now falls back to it instead of English.
- **No terminal MCP profiles.** The Minimal/Research/Design presets are gone: the interactive Apollo terminal keeps every enabled healthy MCP so Apollo can plan freely. Hops auto-equip the curated baseline plus their manifest, and Atlas follows the same rule.
- **Smart Burn explains itself.** The panel states what it does at the next hop/message and how Reserve/Pace/Burn differ, in seven cost locales.
- **Mobile terminal.** `/m` gained a terminal sheet with the campaign report, every project (tap to switch) and a prompt box, reusing the same authenticated stream.
- Runtime: 77/77 suites (42 public); hygiene 9/9; OpenCode 2.4.5.

## [v0.1.31] — 2026-12-07

### Simple Mode & Eco Onboarding

- **One switch, fewer defaults.** Settings opens in **Simple**: a single Simple/Advanced control at the top, the three presets that matter (Eco, Balanced, Quality) and the cost guard. **Advanced** restores every tier (including Ultra/Zen), the custom strategy builder and the per-god matrix. The per-god grid stays hidden in Simple.
- **Eco is the onboarding default again.** `/api/olympus/auth/status` recommended `go-balanced` and applied it during onboarding, contradicting the v0.1.28 Eco single-spend policy. It now recommends `go-eco` on GO and `zen-budget` on Zen; Balanced/Quality remain time-boxed, project-scoped trials that keep the caps and auto-revert to Eco.
- **The preset copy is honest.** Simple mode states that Eco is the lowest list value with a quality floor, and that Balanced/Quality are trials — not a silent spend increase.
- **Eight languages.** The mode switch, its hint and the Eco-default copy are localized (en, pt-BR, es, fr, de, ja, zh, ar), including the Arabic dictionary.
- Runtime: 77/77 suites (42 public); hygiene 9/9; OpenCode 2.4.5.

## [v0.1.30] — 2026-12-07

### Unslop & Design Quality

- **The unslop skill is vendored, with its credit.** `.opencode/skills/unslop/` carries the upstream audit, direction and nine passes (spacing → color → icons → copy → type → layout → details → visuals → motion) plus the CC BY 4.0 license, NOTICE and Damir Sokolovsky attribution. The OLYMPUS overlay (`references/olympus.md`) pins the gates: the direction is a `olympus-design-review` user choice in interactive sessions, project tokens come from `globals.css`, every string goes through eight-language i18n, RTL uses logical properties, WCAG 2.2 AA, transform/opacity only at 60 FPS, and a visual fix ships with screenshot evidence.
- **The lane uses it.** Athena declares `unslop` in her hot skills and carries the anti-slop gate in her prompt; `.opencode/rules/common/operating-principles.md` makes the craft rules standing law; `/unslop` runs the audit → direction → passes on a target. `impeccable` runs after the direction is set — diagnosis and execution, not two competing redesigns.
- **OpenDesign MCP verified dead and removed.** `open-design-mcp@0.16.1` is a client for an external OpenDesign daemon: with no `OD_DAEMON_URL` it exits with `FATAL: invalid core env vars` before listing a tool, and OLYMPUS never shipped that daemon. It is gone from `opencode.json`, `.mcp.json`, the router tiers, the dispatch graph, the MCP panel and the API requirements. The static design-system references and `src/lib/design-wisdom.ts` remain; the retirement is documented in the living guide with the reason.
- **Explanatory diagrams are English-only.** The localized `guide-*`, `screens-*` and `core-flow-*` SVGs are removed: RTL/CJK text metrics made those copies buggy and multiplied the restamp surface. Every README now links the English `guide-en.svg`, `screens-en.svg` and `core-flow-en.svg`; headings and alt text stay localized, language buttons stay localized. `docs-check` fails if a localized copy or a per-language link returns.
- Runtime: 77/77 suites (42 public); hygiene 9/9; OpenCode 2.4.5.

## [v0.1.29] — 2026-12-07

### Clean Close & Clarity

- **X means quit, and quit means everything stops.** The default `closeToHibernate` is now false. `quit-cleanup` stops every alive walker, pauses its lane, kills lane servers, managed previews, the warm OpenCode server and the Terminal Bridge; the tray keep-running is an explicit opt-in. A boot reaper (`scripts/olympus-cleanup.mjs --boot`) clears detached walkers, lanes, previews and Playwright/Chromium survivors from a previous close. The 12–14 GB after a closed window was exactly these detached children.
- **Global Eco is the single source.** `strategy.json`, `active-strategy.json` and the legacy `llm-providers.json` now agree on `go-eco`; all four projects are Eco. The Cost header no longer reads a stale Balanced. `Allow Balanced` is off for maximum economy; the Budget tier remains the one with the Balanced option.
- **Interview is opt-in.** Prompts follow the global/project strategy by default; Settings has a visible `Ask strategy before each prompt` toggle (off = global Eco). `Simple mode` hides the per-god grid and advanced model rows, leaving the strategy cards, cost guard, benchmark and preview.
- **You can see the model.** The terminal header has a project strategy badge (`Eco · god model`), and every delegation/hop line names the model. The badge tooltip lists all ten god models and whether the strategy is global or a project override.
- **Benchmarks have Global and This project scopes** over the same project-tagged ledger. The panel switches without duplicating data.
- **Campaign reports stay in their tab** (v0.1.28) and **preview start/stop carries the slug** (v0.1.28); this release makes close/quit own the process tree.
- Runtime: 76/76; hygiene 9/9; OpenCode 2.4.5.

## [v0.1.28] — 2026-12-07

### Lean Mode & Spend Guard

- **Eco is the default.** DeepSeek V4.1 Flash stays on Apollo/backend/security/data (the quality floor); Hy4 Flash takes Atlas and Callimachus; Athena rides GLM-5.3-Flash; Dionysus/Hermes/Prometheus ride MiMo V2.6 Flash. No Kimi, Hy3 or Hy4 Preview in the default map. The strategy declares hard caps: **$2/5h, $10/week, $40/month list value**.
- **One spend guard.** It combines the provider's 5h/weekly/monthly windows with a forward USD allowance. Only spend after `since` counts, so a user already at 77% could set the remaining budget without the historical month tripping the cap. `GET/POST /api/olympus/spend-guard` exposes the truth; Settings shows provider %, forward caps, daily allowance, the blocked reason and an **arm forward budget** action.
- **Chat is braked too.** The interactive terminal now checks the same guard the walker uses; a blocked turn gets a clear SSE error and no provider call. Local/free strategies bypass the GO windows.
- **Campaigns stop before the line.** `startDetachedWalk` refuses a GO campaign at the hard line; the walker checks the provider window + forward allowance + USD caps before every hop and parks with `budget-guard`. Existing campaigns are paused at the next hop boundary, never cut mid-hop.
- **Gradual strategy trials.** Quality/Ultra/Zen are no longer a permanent unlock. A trial is time-boxed (15/30/60 min), scoped to one project, and never raises the caps. It auto-reverts to Eco; the project model falls back to the global/burn map when the trial expires. The old permanent “unlock” button is replaced by **Start a trial**.
- **Preview reliability.** Desktop actions send the tab’s project slug. Bun reads `PORT`, the preview card has a Start control, and idle previews sleep and wake explicitly.
- **Campaign reports are project-scoped.** The terminal shows only entries for its tab’s project, determined by `meta.slug` or the lane directory name.
- **Creative mode safety.** The studio falls back to the server/first project when the store has no active project, filters malformed persisted tabs, and is wrapped in an error boundary so a panel failure cannot take the app down.
- **Honest limits.** No local LLM is installed on the current machine, so 8h/day on GO is not compatible with the remaining budget; the guard will block after the forward allowance. Install a local Ollama/LM Studio model for the bulk of the day, or use GO only for final checks. Process/cwd isolation remains v0.1.29. Runtime: 76/76.

## [v0.1.27] — 2026-12-06

### Project Isolation & Budget Guard

- **Explicit project routing:** the desktop terminal, the phone and the
  studio send the project they own with every prompt. The action route
  validates it against the vault and never falls back to the globally active
  project; intake, retrieval, status and the model lane all follow the tab.
  The conversation map persists the project, so a warm process with one fixed
  cwd still attributes each turn correctly.
- **Per-project reports:** the cost ledger joins `session_id` to the
  conversation project, hop telemetry is read for every project (not only the
  active one), and Cost, Benchmarks, Logs and Activity accept `?project=` /
  `?lane=` filters. The panels pass the active tab's slug by default; "all
  lanes" is an explicit choice.
- **Per-tab pane state:** `leftPane`, `rightTab` and the per-tab UI memory are
  saved on switch and restored when the tab returns. A background tab's
  Cost/Logs/Benchmarks/Activity view never leaks into the foreground tab.
- **Budget-only by default:** Quality, Ultra and Zen are blocked unless the
  user unlocks them (`~/.olympus/budget-guard.json` or Settings). GO Budget,
  GO Balanced and local remain allowed. `apply-strategy` enforces the same
  guard; a project strategy cannot opt itself into an expensive tier.
- **Smart project ceiling:** the limit is MIN(hardware, GO quota). Hardware
  weighs cores, total/free RAM and load; the account weighs the 5h, weekly and
  monthly windows. New campaigns above the ceiling are refused with the
  reason; existing campaigns always resume. `GET /api/olympus/project-limit`
  exposes the decision, and Settings shows it.
- **Idle lanes sleep, active lanes stay warm:** a per-project `opencode serve`
  sleeps after 2 minutes of background idleness (10 minutes for the active
  project, at most 2 warm lanes) and wakes on the next hop. A running turn or
  a live walk supervisor is never cut. Closing a tab hibernates its lane and
  preview only when no walk owns it. `GET/POST /api/olympus/lanes` exposes the
  state and an explicit sleep/hibernate action.
- **Creative mode + mobile follow the tabs:** the immersive studio has a
  project tab strip and clears/rebuilds the constellation on switch. The phone
  shows every open project with status and hop count, and `/m/studio` has a
  project selector. Mobile prompts carry the project.
- **Honest limits:** process/cwd isolation (one `opencode serve` per project
  with its own OS process boundary) remains the v0.1.28 slice; v0.1.27 closes
  the data/UI isolation. A context reset still restarts the shared chat serve;
  the hop-lane servers are per project. Runtime: 75/75.

## [v0.1.26] — 2026-12-06

### Project strategies, real pause & request-aware GO tiers

- **Per-project strategies:** every project can own its god map in
  `~/.olympus/project-strategies.json`. AIME and 7badger ran independently;
  changing one does not touch the other. Settings, the statusbar chip, the
  Parthenon and the Apollo interview read the active project. Precedence is
  explicit hop override > project strategy > Smart Burn > global config.
- **Pause is real:** `stopSupervisor` kills the whole process group (SIGTERM,
  then SIGKILL) plus the lane-lock holder; `atlas-paused.json` is a persistent
  marker and the Atlas warden refuses to restart a paused lane. Resume/Start is
  the only unpause. Live-tested on AIME: `paused:true`, lock dead, resumed on
  the same hop; 7badger stayed untouched.
- **Request-aware GO maps:** Budget/Balanced use only lanes at or above ~4k
  requests/5h — Hy4 Flash (60,700), DeepSeek V4.1 Flash 1017 (43,300),
  MiMo-V2.6-Flash (30,100), GLM-5.3-Flash (6,320) and GPT-6 Luna (4,230).
  Kimi K3.1 Pro (588) is out of Quality after a single 7badger hop consumed
  13.6% of its monthly model cap. Quality is opt-in; Ultra remains specific-task
  only. Global default is **Budget**.
- **Qwen3.8 Flash finding:** it is the benchmark frontend/TypeScript winner
  and is included in Go (5,400/5h), but OpenCode 2.4.5 returns
  `401 OpenCode Go requires an API key` on its Anthropic Messages route; direct
  probe succeeds, `opencode-go@messages`, Zen and OpenRouter routes failed.
  OLYMPUS does not assign it until upstream fixes the route; GLM-5.3-Flash is
  the working frontend lane.
- **DeepSeek finding:** V4 Pro exists (1,040/5h, $15) but is older/lower-cap;
  V4.1 Flash 1017 remains the planner/backend default (43,300/5h, $100,
  1M ctx / 384k out). There is no V4.1 Pro in the catalog.
- **Apollo interview:** project-scoped, recommends Budget/Balanced, and
  reprices the six-hop forecast per hop and per walk when the strategy changes.
  The user still chooses; Quality is never the default recommendation.
- **Window truth:** reopening OLYMPUS restores the main shell; preview/share
  windows no longer outlive the main window as a preview-only app. The
  Parthenon Atlas header reads the project-effective model (Hy4 Flash), not the
  legacy Hy3 constant.
- **Gates:** runtime **72/72** (PN29–PN46), hygiene **9/9**, strategy-sync
  **8/8**, i18n **8/8**, docs D-1…D-13.

## [v0.1.25] — 2026-12-06

### Optimization, Brain v2 & the i18n long tail

- **Atlas tells the truth:** the Parthenon and the phone read Atlas's
  **effective** model from the active strategy + Smart Burn through one
  server-side source (`src/lib/effective-models.ts`) — never a hardcoded
  HY3. Settings and Provider Settings now show the policy (reserve/burn/off),
  the model source and the Atlas lane; `/api/olympus/atlas/warden` returns the
  effective model and source.
- **Plan with quality, execute cheap:** the burn policy treats a fresh
  monthly cycle honestly (a 5h burst must not read as a 900% month). With the
  monthly projection guarded, a new 5h window opens on daily/top lanes and
  steps down only when the 5h/weekly window actually fills; Apollo and Atlas
  keep their planning lanes in reserve in every mode.
- **Optimization:** a persisted hop-variant switch (`standard`/`low`) in
  Settings, written to `~/.olympus/hop-variant.json` and read by the walker at
  the next hop boundary. `OLYMPUS_HOP_VARIANT` still wins. The measured B5
  probe cuts thinking tokens ~83% on the same prompt; artifacts and
  verification are unchanged.
- **Brain v2:** `npm run brain:v2` writes a deterministic, model-free
  scorecard (`reports/brain-v2.json` + `.md`) with pool counts, context weight,
  confidence and retrieval. Measured: **218 active (79 seed + 139 empirical) ·
  187 project · 0 quick · 51 knowledge · ~95,271 context tokens · confidence
  0.669 avg (79 ≥0.8) · retrieval P@5 73% / MRR 0.733**. Settings renders it;
  a missing report is an honest “run `npm run brain:v2`”, never a fake number.
- **Multi-project tabs:** the workspace bar keeps one **mounted terminal per
  open project** (`project-tabs.tsx`), each with its own OpenCode
  conversation, transcript and queue. Switching tabs is instant, a background
  run keeps streaming, tabs persist across restart, Alt+1…9 switches, and
  closing a working tab asks first. Each tab's **Parthenon is scoped to its own
  lane/slug** (tasks, patrol, Atlas warden decision), so switching tabs changes
  the whole command deck — not just the transcript. Project identity is the **folder name**
  (`aime`, never an “AIME” alias), and the Parthenon Atlas header now uses the
  theme variables instead of a fixed `#080B12` (light mode is readable).
- **i18n long tail:** Craft, MCP configuration, References, Logs, Live
  Preview, Vault Summary, Benchmarks, Frames, Task sheet, the Patch notes
  chrome, Parthenon/status/Settings/notifications/provider settings are
  localized in **eight languages** (en, pt-BR, es, fr, de, ja, zh, ar), with
  Arabic RTL preserved. Patch-note release entries remain the English source
  data — the chrome is localized, the historical bodies are not.
- **Gates:** runtime **66/66** (PN29–PN40 added); i18n audit **8/8 complete**;
  docs D-1…D-13; hygiene 9/9. The last full 72-suite stable battery remains
  v0.1.17.

## [v0.1.24-hotfix.3] — 2026-12-06

### Core Flow

- **Eight localized core-flow infographics** (`public/diagrams/core-flow-<lang>.svg`,
  1800×1000) explain one real call end to end: OLYMPUS **on top of OpenCode v2**,
  Apollo/Atlas, the hop DAG, VaultBrain/RAG (FTS5 + 768d nomic + RRF), opt-in
  RLM (depth ≤2, ≤4 children), Symphony, verification, memory and the measured
  **$40 / $190 / ~$113–125** ledger story (step cost / list value / invoice
  unknown). Technical identifiers stay universal; titles and cost labels are
  localized.
- **READMEs now carry 24 sections** (the core-flow section) in all eight
  languages; `npm run docs:core-flow` regenerates the diagrams with `VERSION`.
- **Gates:** D-12 checks the eight `core-flow-<lang>.svg` stamps; `push:dry`
  checks all 24 localized SVGs; PN28 pins the files, stamps and README links.
- **Runtime:** 54/54 assertions.

## [v0.1.24-hotfix.2] — 2026-12-05

### Arabic language card

- `public/diagrams/languages.svg` now renders **العربية** with
  `text-anchor="end"` + `direction="rtl"` and an Arabic font stack
  (`Noto Sans Arabic`, `Segoe UI`, Tahoma). The word sits inside the card,
  right of the AR icon, instead of being clipped over it.
- PN27 pins the anchor/font; runtime **53/53**. The hotfix.1 time/i18n work is
  unchanged and the v0.1.25 i18n list remains.
- **Core-flow infographic:** `public/diagrams/core-flow-<lang>.svg` (8 languages,
  v0.1.24-hotfix.2 stamp) explains one real call end to end — OLYMPUS on
  OpenCode v2, Apollo/Atlas, RAG, RLM, Symphony, verification, memory and the
  measured $40/$190/~$113–125 cost story. The eight READMEs now carry 24
  sections; the diagram is generated by `npm run docs:core-flow`.

## [v0.1.24-hotfix.1] — 2026-12-05

### Time & i18n polish (critical loop)

- **Quality × cost × time:** every image rung now carries an honest wall-clock
  `timeHint` (Pollinations ~10–20s, ComfyUI ~20–60s local, fal ~3–30s,
  Muapi ~15–60s), shown in the Atelier selector, the pack header and
  the living guide. It is an estimate, never a guarantee.
- **Critical-loop verification:** the single strategy (Settings/Cost/statusbar/
  interview = **GO Balanced**; **GO Ultra = EXTREMO**), the statusbar
  `step / list / invoice unknown` chip, the Parthenon and brain in light mode
  (pointer + ink contrast), the God Intelligence/Recent Activity dashboards in
  Portuguese, and AIME still walking were all checked live.
- **Docs audit:** `V1-READINESS` now says 8 languages + the v0.1.25 i18n list;
  `KNOWN-ISSUES` carries the current 1 moderate GitHub Dependabot alert
  (runtime high/critical 0); `ROADMAP` records the v0.1.25 scope.
- **Runtime:** 52/52 assertions (PN26 pins the time hints and the eight
  interview locales).

## [v0.1.24] — 2026-12-05

### Media & Growth

- **Honest media matrix:** `GET /api/olympus/media` probes the real GPU
  (`nvidia-smi`/`lspci`), VRAM, RAM and ComfyUI (`:8188/system_stats`), then
  recommends the local model tier — 24 GB+ → FLUX dev / SD3.5 Large at
  1024–1536, 12–16 GB → FLUX dev at 1024, 8 GB → SDXL / quantized FLUX, no
  GPU → the free/BYOK lane. Every modality is labelled **real / alpha /
  partial / not-yet / pilot**; the probe never installs anything.
- **Craft maturity, stated:** PhotoCraft and PdfCraft are **early alpha**;
  VectorCraft/FilmCraft/WordCraft/SoundCraft/CADCraft are **in development**.
  CAD, a full video editor and a full game pipeline are not claimed.
- **Asset pack pilot:** `POST /api/olympus/media/pack` generates 1–4 images
  through the same free/BYOK ladder the Atelier uses and saves each one in the
  Media Vault with model + prompt; a partial pack is reported as partial.
  No autonomous ad spend and no platform automation.
- **Atelier → Media & Growth:** the panel shows the hardware probe, the
  recommended lane, the modality badges, the guardrails and the pack prompt
  box; the free Pollinations lane stays the default, BYOK stays opt-in.
- **Docs:** the living guide capability matrix, `media-lanes` and
  `growth-guardrails` knowledge notes, README docs table, and every linked
  strategy/architecture page aligned to the current release (four GO tiers +
  GO Plus maps, ZEN USD/token caps, OpenCode 2.4.5).
- **Seven complete READMEs:** `README.pt-BR/es/fr/de/ja/zh/ar` now carry the
  same 23 sections and tables as the canonical English page, with the prose
  translated; model ids, commands and doc filenames stay canonical. **Latest**
  keeps only the newest release, with the full history in this file.
- **Localized SVG screens + guide:** `public/diagrams/screens-<lang>.svg` and
  `guide-<lang>.svg` exist for all eight languages and are stamped with the
  current version on every regeneration. `docs:check` D-12/D-13 enforce
  section parity and the version stamp; `push:dry` checks all 16 SVGs.
- **One active strategy, everywhere:** Settings, the Cost panel, the
  statusbar and the Apollo interview now read the same `strategy.json`
  record through `/api/olympus/strategy` (and the Settings route no longer
  reads the legacy mirror). The GO Ultra cost tier is **extreme** and every
  tier label is localized; no menu can show a different strategy again.
- **Statusbar cost comparison returns:** a responsive chip shows the active
  strategy label plus **step cost / list value** (invoice unknown) on wide
  windows, the two figures on medium, the icon alone on narrow, and the full
  ledger in the tooltip. Clicking it opens the strategy pane.
- **Apollo interview localized:** the pre-plan interview (strategy, time
  budget, mode, forecast, list/invoice labels) follows the Settings language
  in all eight locales; the forecast uses the user's number formatting.
- **Arabic is one language on every path:** the language route, the Studio
  chat, the converse route and the god names/domains/personas now accept
  `ar` (the desktop core and the god character are fully Arabic).
- **ComfyUI local lane:** when a ComfyUI server answers on `:8188`
  (`COMFYUI_URL` override), the ladder exposes a real local rung: standard
  `CheckpointLoaderSimple` → `KSampler` → `SaveImage` workflow, checkpoint
  discovery (`COMFYUI_CHECKPOINT` or the first installed), submit/poll/view.
  No cloud key; no install by OLYMPUS; a missing checkpoint is a named error.
- **Muapi BYOK lane:** with `MUAPI_KEY`, the ladder unlocks FLUX schnell/dev,
  SDXL, Nano Banana and Ideogram V2 through the Muapi submit/poll API. The key
  stays server-side, the price hint is **Muapi credit** (never an invented
  dollar), and the rung is locked and named without the key.
- **Theme polish:** the stack tiles use a soft theme-aware surface (no harsh
  white) and the shelf no longer hides most stacks; the Parthenon uses theme
  variables, localized status labels and visible hover/focus; the light-theme
  brain palette is deepened toward the ink for legible nodes.
- **i18n surfaces:** the **God Intelligence Dashboard** and **Recent Activity** now follow the selected language in all eight locales (headers, KPIs, statuses, empty states, time-ago, ETA and actions). The audit list for v0.1.25: craft-apps, MCP config, Parthenon tooltips, terminal composer placeholders, immersive/status/settings/notification/provider-settings long tail.
- **Runtime:** 51/51 assertions (PN20–PN25 cover the media matrix, the
  single-strategy law, the statusbar cost chip, localized cost tiers, the
  Arabic server paths, the theme fixes and the ComfyUI/Muapi lanes).

## [v0.1.23] — 2026-12-05

### Global OLYMPUS & Economy

- **Arabic (RTL), first-class:** `ar` joins the language selector with a
  332/332-key desktop core (chrome, terminal, settings, status, brain, logs,
  cost, burn, GO, Parthenon, gods, strategy). `dir="rtl"` is applied on switch;
  code/paths stay LTR. Settings persists the choice and the same language
  drives the chat prompt.
- **Seven languages stay complete:** the audit now reads the shell dictionary
  too, and the missing shell keys (logs cards/table, Compact Brain, talent/
  mobile) were filled for es/fr/de/ja/zh. Audit: 415 core + 130 mobile each.
- **`i18n:audit` is a release gate:** hygiene is now **9 gates**. Arabic core
  must be complete; its mobile surface reports the English fallback honestly.
- **Eight READMEs:** English stays canonical; `README.pt-BR/es/fr/de/ja/zh/ar`
  are complete landing pages with the same install/use/economy/docs/license
  sections and a self-hosted **SVG language switcher**.
- **Economy flowchart:** `public/diagrams/economy-flow.svg` shows where the
  money goes: prompt → Apollo plan → hop → model lane → cache/short-circuit →
  cost, with **$40 subscription · $190 reported AI value · ~$113–125 ledger
  list value**. Labels remain step cost / list value / invoice unknown.
- **Push workflow:** `npm run push:dry` (and `/push-release`) verifies branch,
  clean tree, VERSION, docs, i18n, the eight READMEs/SVGs, the tag and the
  notes file; it prints the exact commands and never pushes or force-pushes.

## [v0.1.22-hotfix.1] — 2026-12-05

### The campaign report cannot take the terminal down

- **Root cause:** an unpriced telemetry row produced `NaN` in
  `actualWalkCost`; JSON serialized it as `null`, and the campaign card called
  `.toFixed(2)` on that null. The right-pane error boundary then replaced the
  whole terminal with “Something went wrong loading this panel.”
- **Cost engine:** every value is finite (`finiteCost`); a lane the catalogue
  cannot price is counted as `unpricedRows`, never priced as `NaN`/`null`.
- **Card:** safe `money`/`count` formatters; no method is called on a null.
- **Isolation:** `SafeCampaignReportCard` wraps the report in its own boundary;
  a malformed report degrades to a note and the terminal stays alive.
- **Tests:** unknown lane → finite `$0` + `unpricedRows: 1`; the malformed-meta
  guard is pinned (45/45 runtime assertions).

## [v0.1.22] — 2026-12-05

### Apollo Interview, Cost & Live Logs

- **Interview in the chat:** strategy (four GO tiers, Apollo recommends from
  the plan + fresh quota), time budget (8h/5h/3h/custom), interactive vs
  independent mode, free-text notes. The default is the **current** strategy;
  a change applies only when the user picks another tier.
- **Pre-plan forecast:** `cost-forecast.ts` prices a representative six-hop
  shape at the recommended lanes with the live catalogue (35% input ratio,
  minimum 2k, list prices). It is labelled an estimate; the real DAG replaces
  it.
- **Predicted vs actual:** the end-of-walk report prices the plan's budgets
  and the telemetry's real tokens; the card and digest show both, with
  unpriced rows counted rather than invented. Invoice remains unknown.
- **Independent mode:** the chat suppresses hop narration and reports the
  walk's end summary; the Parthenon still shows live god/atlas activity.
- **Live Logs:** the dashboard subscribes to the hops SSE, coalesces one
  refetch per ~1s and keeps a 30s fallback poll. A live/poll badge names the
  source.
- **Cost/Settings consistency fix:** the Cost table now reads the model
  actually applied in `opencode.json` instead of the static GO base map. A
  regression test pins Cost = Settings = applied config for all ten gods.
- **Cost table model source:** the row model is the configured model; recent
  requests still show the model that actually ran.

## [v0.1.21] — 2026-12-05

### Chat, Marks & Walk Report

- **Multi-attachments:** the composer stages a LIST of images and marks, and
  the whole batch rides the message. The old single `pendingImage` overwrote
  every image but the last (and `handleImageUpload` broke after the first);
  both are gone. Files keep their rich upload metadata and are removable
  chips too.
- **Marks land in the chat:** adding a mark in Live Preview dispatches
  `olympus:mark-attached`; the composer shows its screenshot/video thumbnail,
  page and instruction. Multiple marks accumulate, and the instruction can be
  typed in the chat instead of the mark panel. Files are named
  `screenshot-<stamp>-<tag>.png` / `recording-<stamp>.webm` under
  `~/.olympus/marks/<slug>/<markId>/`.
- **Photo or video with the mark:** a persisted foto/vídeo switch auto-records
  the 6-second sample once the mark is placed (the manual re-record stays).
- **GLM-style walk report:** `walk-report.ts` reads the lane's git state and
  classifies A/M/D/R with line deltas; the campaign card lists every file,
  opens the exact path in the configured editor (Zed on this machine) and
  copies the path for deleted files. The digest Markdown carries the same
  table, and a deterministic hygiene strip checks README, .gitignore,
  tracked .env and files >5 MB. No git = the plan artifacts are labelled
  present/missing instead of pretending a diff.
- **No silent deletion:** the report is read-only. It never edits, commits or
  removes lane files.

## [v0.1.20] — 2026-12-05

### Strategy & Control Plane

- **Four plan-aware GO tiers:** `go-ultra`, `go-quality`, `go-balanced`,
  `go-budget`. Each declares a GO map and a stronger `godsGoPlus` map;
  `apply-strategy.js` reads `~/.olympus/go-plan.json` and writes the right one.
  `go-max-quality` remains a hidden legacy alias.
- **Settings tells the truth:** the strategy cards show the active plan
  (GO / GO Plus / GO Teams) and which map will run; the preview uses the
  canonical `resolveStrategyGods()` instead of a hand-written mirror.
- **ZEN ceilings:** ZEN Max Quality, Balanced and Budget declare explicit
  5h/weekly/monthly USD and token caps. `cost-caps.ts` merges the active
  strategy's ceiling with `cost-caps.json` and the env caps — the stricter
  value wins.
- **Custom strategies:** edit, duplicate and delete from Settings. New
  `PUT`/`DELETE` routes on `/api/olympus/strategy/custom`; optional monthly
  USD/token caps; no fixed count limit. Editing a parked strategy does not
  switch the live one; editing the active one re-applies it.
- **OpenCode 2.4.5:** the isolated gate approved the candidate (serve boot,
  suspend recovery, v2 session/agent/model/prompt, SSE, tokens, schema, abort,
  clean exit). CLI/plugin are pinned to 2.4.5.
- **GO lane probe (measured):** alive — DeepSeek V4.1 Flash, MiMo V2.6
  Flash/Pro, Hy3, Kimi K3/K3.1 Pro, GLM-5.3-Flash, GPT-6 Luna, GPT-5.6 Luna,
  Hy4 Preview. Dead — Gemini 4 Argon (provider HTTP 404), qwen3.8-flash/max,
  qwen3.7-plus and minimax-m3 (provider auth). No dead lane is assigned.

## [v0.1.19-hotfix.1] — 2026-12-05

### Truth & Speed

- **GO usage reset truth:** the console anchor now expires at its own
  `resetAt` and after five minutes without a sync. A 99% reading captured
  before the monthly reset is no longer presented as current, and it can no
  longer pause upgrades or mislead the walk.
- **Billing cycle from the console:** the period start is derived from the
  console renewal (Jan 1 renewal → Dec 1 start) and persisted to
  `go-plan.json` on every sync; the local month resets on the same day.
- **Live sync:** a hidden authenticated GO console window reads the page
  every 30s at boot (when an anchor already exists), so the percentage stays
  live without keeping a window open. `OLYMPUS_GO_BACKGROUND_SYNC=0` opts out.
- **Poll storm cut:** the 250ms brain tick, the 3s terminal queue pull and
  several 2–15s timers are removed or slowed; GO usage panels use one slow
  fallback plus the sync event instead of four independent polls.
- **GPU fallback threshold:** two GPU crashes, not one, before software
  rendering is persisted. `--reset-gpu` retries hardware acceleration.
- **Build hygiene:** `.next/dev` and `.next/cache` are cleaned before the
  production build; the standalone tracing audit is reported.

## [v0.1.19] — 2026-12-05

### Security and status bar fit

- **Clean install restored:** `node-gyp` 13.1.0 + `tar` 8.0.2; the native
  `better-sqlite3` build no longer fails with `extract needs input or file`.
- **Extension security:** `ws` 8.22.0 → **8.23.1** and `minimatch` 11.0.5 →
  **11.0.10**; the extension audit is now **0 vulnerabilities**.
- **Root audit:** `glob` 14.0.6 (scoped to `@opencode/util`), the unused
  `@tarquinen/opencode-dcp` optional dependency removed, and the safe
  Dependabot patches folded in (`isomorphic-git` 1.44.19, `concurrently`
  10.0.7, `eslint-config-next` 16.4.6, `@opencode-ai/plugin` 1.19.6).
- **CI/Dependabot:** a dedicated `extension-audit` job, extension path filters
  and a Dependabot entry; `hygiene` is now 8 gates (root + extension audit).
- **Status bar fit:** the redundant `$` shortcut is gone (Cost stays in the
  ActivityBar); `agents` is ordered before `conf`, its word label drops at
  narrow widths before the number, and no label is clipped mid-word.
- **Gates:** hygiene 8/8, tsc/lint/docs/strategy-sync/privacy/audit-high,
  `build:app` and the standalone verifier.

## [v0.1.18] — 2026-12-04

### GO Ultra and planner-sized hops

- **GO Ultra**: a new maximum-quality strategy — DeepSeek V4.1 Flash keeps the
  1M planner/context floor; Hy3 orchestrates; Kimi K3.1 Pro covers backend,
  frontend and security; Hy4 Preview runs QA; MiMo V2.6 Pro runs integrations;
  GPT-5.6 Luna covers data and DevOps. Every lane was probe-verified on
  2026-12-04; Argon (HTTP 404) and the Qwen/MiniMax auth-denied lanes are never
  assigned.
- **Planner-sized hops**: the output ceiling rises 16k → 64k, the per-hop tool
  budget 20 → 60 (ceiling 120), the hop ceiling 10 → 20 minutes and the
  campaign budget 60 → 120 minutes. Apollo chooses each hop's budget from its
  complexity in the planner prompt; the budget is a ceiling, not a target.
- **Settings truth**: the per-god model map now follows the selected strategy
  instantly (custom strategies included), and a pure strategy switch makes one
  apply instead of ten.
- **Apply truth**: L4 validates every id against the live `opencode models`
  catalogue and suggests the nearest live id; the 33-id GO catalogue is synced
  across the strategy, pricing and prompt mirrors.
- **Security**: DOMPurify 3.4.17 → 3.5.1 closes GHSA-qm7q-q8h9-jg8q and
  GHSA-hrxw-jjj6-2g2j.
- **Gates**: hygiene 7/7 (typescript, lint, docs, strategy-sync, privacy,
  suite-manifest, audit-high); targeted hop-runtime and hop-deadline suites
  green.

## [v0.1.17] — 2026-12-03

### Share links and OpenCode 2.4.4

- **Share starts the preview:** POST `/preview/share` starts the managed dev
  server when it is closed and waits for a probe before opening a public door.
- **Tunnel-only share:** cloudflared is health-checked; stale quick-tunnel
  URLs are replaced; the HTML-rewriting proxy fallback is no longer returned
  as a “live” share. A Next app keeps its chunks, API calls and login.
- **HTTP/2 transport:** `TUNNEL_TRANSPORT_PROTOCOL=http2` avoids the QUIC
  datagram timeouts seen in the preview log; phone preview auto-opens the
  tunnel on the first remote poll.
- **Verified live:** `https://appendix-carrying-terminal-illustrated.trycloudflare.com`
  served the real AIME home (200) and `/login` (200) through the quick tunnel.
- **OpenCode 2.4.4:** isolated gate approved; CLI/plugin pinned to 2.4.4.
- **Gates:** 8/8 hygiene, **72/72 suites**, v0.1.17 UI gate, `build:app`.

## [v0.1.16] — 2026-12-01

### Cost truth, Smart Burn and i18n

- **Live anchor overlay:** the cached attribution is overlaid with the current
  console anchor on every request; the chart headline and account month show
  the same percentage (76/76, not 75/76).
- **Chart geometry:** Y scale in 25s, capped at 200; 76/88 uses 100, not 200;
  the live point is anchored at `now`; the actual path requires two points.
- **Cost resilience:** three consecutive misses are required before the
  reconnect banner; one slow poll keeps the last good ledger.
- **Smart Burn:** AbortError is normalized to a localized timeout message;
  the isolated GO console opens from the header and its sync event reaches
  the main renderer (`olympus:go-console-synced`).
- **i18n:** Cost, Burn, Chart and UsageBar labels, Vault/Frames tabs and the
  PLANNING state are translated in all seven languages; `i18n-audit` includes
  the cost dictionary and reports COMPLETE.
- **Gates:** 8/8 hygiene, **71/71 suites**, v0.1.16 UI gate, `build:app`.

## [v0.1.15] — 2026-12-01

### OpenCode 2.4.3

- **Approved by the isolated gate:** v2 API, session list/create, agent/model
  select, token usage, abort and schema all passed on 2.4.3.
- **Pins:** `@opencode/cli` and `@opencode/plugin` 2.4.2 → 2.4.3; the real
  binary reports `opencode v2.4.3`.
- **Security:** `cross-spawn` 7.1.2 override closes the critical advisory
  inherited by the 2.4.2 tree.
- **Rollback:** the 2.4.2 packages and the pre-update DB/auth backup remain
  the rollback path; the gate report is `~/.olympus/opencode-updates/2.4.3/`.
- **Gates:** 8/8 hygiene, **70/70 suites**, v0.1.15 UI gate, `build:app`.

## [v0.1.14] — 2026-12-01

### Stability & walk truth

- **Watchdog:** `/api/olympus/ping`, process-alive first, `active-turn.json`
  and `active-walk.json` guards; a live Next is never spawned over and the
  window is not blind-reloaded.
- **Restart recovery:** boot restores `active-project.json` even when no walk
  lock exists; explicit close remains the only clean boot.
- **Memory/GPU:** memory-pressure signal pauses ledger/background work and
  caps hop concurrency at 1; the first GPU crash enters software mode without
  killing Next; dev-server RSS is visible at 1.2 GB.
- **Walk truth:** preflight is DAG-aware; a completed hop with an unfinished
  dependency is re-run; finalize is invalidated by pending hops; `parks` is
  cleared on completion; QA repairs key by root hop and stop after 2 cycles.
- **Timeouts:** per-hop ceiling 10 min, silence 90 s, first byte 120 s.
- **Final gate:** `scripts/verify-final.mjs` runs tsc/lint/build with a hard
  timeout outside the model and writes `evidence/final-gate.json`.
- **Gates:** 8/8 hygiene, **69/69 suites**, v0.1.14 UI gate, `build:app`.

## [v0.1.13] — 2026-12-01

### Marks 2.0 — element, screenshot, recording

- **Element identity.** The click probes `elementFromPoint` inside the
  Electron `<webview>` and stores the stable selector, tag, id/classes, role,
  `aria-label`, `data-testid`, visible text, rect, computed styles and a short
  HTML snippet.
- **Screenshot.** The preview surface is captured as PNG at click time and
  saved under `~/.olympus/marks/<slug>/<mark-id>/screenshot.png`.
- **Recording.** An on-demand 6s sample (2 fps JPEG) is assembled into
  `recording.webm`; the raw frames stay under `frames/` when ffmpeg is absent.
- **Durability + prompt.** The store accepts only paths inside the marks root.
  The Apollo prompt names the selector, screenshot and recording and removes
  the blanket “do not launch a browser” rule.
- **Both surfaces.** The main Live Preview and the large preview window capture
  the element/screenshot; a browser iframe degrades honestly to coordinates.
- **Gates.** 8/8 hygiene, **68/68 suites**, v0.1.13 UI gate, `build:app`.

## [v0.1.12] — 2026-12-01

### Cost/GO stability and the isolated console

- **Incremental ledger, off the request path.** `go-ledger.ts` uses the
  `time_created` index to find the current subscription window by rowid,
  reads it in 500-row batches with a yield between each, then scans forward by
  rowid. `cost.jsonl` is read from its last byte offset. The compact
  `~/.olympus/go-usage-cache.json` is all `/go-usage` and `/burn` read.
- **Correct backfill.** Rowid order and `time_created` can disagree; the first
  pass no longer stops at the first old row. Current window: 57,947 rows,
  US$ 98.8 local attribution, US$ 149.6 cap, 241 forecast points.
- **GO console isolated.** A separate BrowserWindow with its own preload reads
  the visible percentages every 30s and posts them to
  `/api/olympus/go-usage/console/raw`; `render-process-gone` is contained.
- **Chart guards.** Invalid dates, NaN points and empty series are rejected;
  a slow response keeps the last graph and labels it stale; the 12s abort is
  gone.
- **Marks foundation.** A click now captures the DOM element (selector, tag,
  role, aria-label, test id, text, rect, styles, short HTML) through
  `executeWebviewJs`; the prompt names it. Screenshot and recording follow in
  v0.1.13.
- **Gates.** 8/8 hygiene, **67/67 suites**, v0.1.12 UI gate, `build:app`.

## [v0.1.11] — 2026-11-30

### P0 stability hotfix

- **Cost/GO fast path.** `/go-usage` and `/burn` return the console anchor +
  cached snapshot immediately; the 812 MB ledger scan no longer runs on the
  Next request thread. Health stays responsive, so the watchdog no longer
  respawns a live server.
- **External server/watchdog.** Boot skips the 60s wait when an external Next
  server is already listening; the watchdog never spawns on an occupied port
  and does not reload a healthy page just because `/health` is briefly busy.
- **Campaign recovery.** Boot restores a live/parked campaign (walk lock or
  in-flight/parked hop state); `run-state`, `tasks-sheet` and the Parthenon see
  it. Clean boot only when no campaign exists.
- **Window/dock.** Removed the GNOME favorite append. Opening is a normal
  window; close/hibernate lives only in the Linux tray/statusbar, with no
  taskbar HUD.
- Marks 2.0 and the isolated GO console are the next 0.1.x patches.
## [v0.1.10] — 2026-11-28

### Modal and i18n patch

- The Atlas evidence modal portals to `document.body` at `z-[400]` with a
  strong backdrop blur, matching the task sheet; the resize grip, brain
  controls and status bar can never sit above it.
- Settings headings (Per-God Model Class, Benchmark Recording, resource
  governor) follow all seven languages.
- Everything from v0.1.9 remains unchanged.

## [v0.1.9] — 2026-11-28

### Final polish and truth

- **Repository surface.** One clean 1920×1080 screenshot from a fresh user
  window (no project, Smooth brain); gallery/tour and legacy captures are gone.
  Only `main` and `dev` remain.
- **Consolidated base.** 79 seed instincts + 51 knowledge notes + 187 AIME
  project-memory instincts; 0 archived, 0 quick circuits. The archive was
  audited and removed; the pre-reset full tree stays outside the vault.
- **MCP/Craft.** Terminal profiles (Minimal/Research/Design), the five-tool Craft
  core shelf + Extras, and the Godot/Blender Engine bridge; `tamp`/`serena`
  defaults remain removed.
- **Evidence.** `npm run brain:bench` (before/after) and
  `npm run bench:report` (durable AIME run) are the measurement path; the
  Settings Brain health card explains Compact vs Recycle with a confirm gate.
- **Shell.** Clean boot/empty Parthenon, Smooth startup, cost-free status bar,
  seven-language Parthenon/menu i18n, body-portal modals with blur, GNOME dock
  launcher.
- **Gates.** 8/8 hygiene, 66/66 suites, v0.1.9 UI gate, build:app.

## [v0.1.8] — 2026-11-28

### MCP profiles and Craft focus

- **MCP terminal profiles.** The panel explains that its toggles are the
  interactive Apollo terminal; hops auto-equip from the run manifest. Minimal,
  Research and Design profiles add the intended tools without a 23-toggle hunt.
- **Broken defaults removed.** `tamp` and `serena` are gone from the default
  registry; `opendesign` stays optional/off until configured.
- **Craft focus.** The default shelf is the five dev-adjacent tools (FigCraft,
  VectorCraft, PhotoCraft, CADCraft, PdfCraft); the rest live under Extras. The
  native row is labelled Engine bridge: MCP drives Godot/Blender, the app is for
  live human preview.
- **Benchmark run record.** `npm run bench:report` writes
  `07_Reviews/benchmarks/runs/<slug>-<date>/` with completion, park causes,
  null-token share, p50/p90, tokens and per-god/lane breakdown.
- **Version truth.** VERSION/package/status fallback/patch notes at 0.1.8.

## [v0.1.7] — 2026-11-28

### Base brain, clean boot and shell i18n

- **AIME audit and reset.** 187 AIME instincts moved to
  `05_Auto_Learning/project-instincts/aime/` (visible only in AIME);
  1,157 stale/synthetic archived files were deleted after the audit (full backup
  kept outside the vault); 3 retired seeds were removed. The active base is
  **79 seeds + 51 knowledge notes**. Active context fell from ~89.9k to ~15.1k
  tokens (-83%); retrieval P@5 stayed 73% / 73%, MRR 0.733 (15-query local set).
- **Strict quick circuits.** Only cross-project proof (>=20 samples, >=90%
  success, confidence >=0.82, 2+ projects) sets `quick_circuit: true`. Project
  patterns are `project_hint` and never short-circuit. The census reports 0.
- **Brain health.** Settings → Brain health explains Compact vs Recycle, shows
  active/project/archived/quick counts, previews the Vault Policy and requires
  confirmation for a live recycle. `npm run brain:bench` snapshots the pools,
  context weight and retrieval metrics; the living guide carries the model and
  the v0.1.7 measurement.
- **Clean boot.** No project is auto-selected; the last project is a
  “Continue” suggestion. The Parthenon no longer inherits the newest campaign
  when no project is active (tasks sheet returns empty). The brain always starts
  in Smooth.
- **Status bar.** Cost numbers removed (icon only) to free space; full labels
  for instincts/confidence/skills/agents at 1920/1600/1280. The same labels stay
  readable in Portuguese.
- **Parthenon + menus i18n.** Parthenon command deck, state pills, menu names
  (MCP Configuration, Settings), project switcher and brain-health/system
  headings translated in English, Português, Español, Français, Deutsch, 日本語
  and 中文.
- **Modal layering.** The task sheet is portaled to `document.body`, uses
  `z-[400]` and a strong backdrop blur; the resize grip, brain controls and
  status bar can no longer sit above the modal.
- **Dock presence.** Linux (GNOME) appends `olympus.desktop` to the dock
  favourites once, without reordering existing favourites.
- **Version truth.** VERSION/package/status fallback/patch notes at 0.1.7.

## [v0.1.6] — 2026-11-27

### Shell truth and focus

- **One screen.** The repository keeps a single screenshot, captured from the
  running app: the brain atlas and the Apollo chat. The gallery, the UX tour,
  the old capture script and the 97 legacy PNGs (~20 MB) are gone. `npm run
  shots` regenerates the one image.
- **Status bar never cuts a word.** Agents, skills, instincts and confidence
  keep their full labels; when the window is narrow, whole low-priority
  segments (diag, SSE/API text, art/talent labels) drop first. Portuguese no
  longer clips `agentes`/`skills`; `skills` is the product term in every
  language.
- **One loader language.** `src/app/loading.tsx` (a fullscreen route loader)
  is removed. Cost, MCP, Craft, Atelier and Vault use the branded
  `OlympusLoader` and render only when their data is complete; no bare spinner
  is a panel's loading state.
- **Clean boot.** OLYMPUS no longer auto-opens the last project. The boot read
  clears the server-side active pointer and returns the last project as a
  suggestion; the project switcher shows “Continue <project>”. A project is
  active only after the user selects it.
- **Alt+tab / taskbar.** Hibernation still destroys the heavy renderer, but it
  now leaves a lightweight OLYMPUS window in the taskbar/alt-tab (the HUD) with
  a Restore button that recreates the full window and resumes the campaign.
- **Logs: six runtime tabs.** Overview, Hops, Campaigns (walks + plan), Issues
  (blocked + recovery + errors), Models, Economy. Boot health and the release
  Hygiene gate moved to Settings → System & release; Portfolio stays in
  Projects. The stale “132 local suites” footnote is gone.
- **Brain truth.** `brainHealth()` counts active instincts (seed + empirical)
  separately from `_archive` and exposes `total_quick_circuits`. The Vault panel
  shows **242 active / 1,041 archived / 0 quick circuits**; the table's
  “Archived” column is no longer mislabeled “Quick Circuits”. The status bar
  reads the active count. The “brain maturity” card and the
  `strategy_recommendation` hook are removed: the old rule compared a
  structurally-zero short-circuit rate with an average confidence and defaulted
  to go-balanced.
- **Version truth.** `VERSION`, `package.json`, the status-bar fallback and the
  patch notes move to 0.1.6. v0.1.5 remains the previous stable until this
  release's battery is green.

## [v0.1.5] — 2026-11-27

### Cleanup and truth (stable release)

- **Dead surfaces removed.** The legacy `build-talent-editor`, the
  `design-studio-modal`, the `mcp-detail-panel` and the `plasma-orb` are gone.
  The `sync-map` panel/left-pane, the perf-route probe and the stale
  `sync-map-scope` suite entry went with them. The prompt-scope helper stays:
  the overlay still classifies app turns even though the panel is retired.
- **Dependencies pruned.** Nine unused devDependencies removed: CodeMirror
  (4), xterm (3), `@uiw/react-codemirror` and `@radix-ui/react-tooltip`.
  `npm` pruned 34 packages; the runtime and build are unchanged.
- **Docs truth pass.** README's go-balanced roster corrected (Athena,
  Dionysus, Hermes and Prometheus no longer show Qwen3.7 Plus / MiniMax M3).
  AGENTS.md now states the v0.1.5 truth: 10 gods + 61 live demigods, 39 tools,
  1,032 retrieval chunks, 609 resonance signatures, 8/8 gates and 66/66
  suites. The model-strategy comments no longer claim GLM-5.3 is Apollo.
  the living guide lists the 35 public suites and the 66-suite total.
- **Version truth.** `VERSION`, `package.json`, the status-bar fallback and
  the patch notes move to 0.1.5. `public/stable.json` stays at 0.1.2 until the
  AIME test and the explicit stable promotion.
- **Front pass.** The brain keeps its full cloud in Smooth/Balanced/Battery
  saver, keeps it during drag (capture-phase pointerup restore), auto-rotates in
  Smooth/Balanced and no longer renders the Y/Z compass. The status bar drops
  the `brain:` prefix. The shell follows the language selector (activity bar,
  status bar, Compact Brain, notifications, Logs header/overview and right-pane
  tabs; seven languages). Minimize keeps the window; closing hibernates by
  default; the tray Quit is the explicit exit.
- **Screens and banner.** The README gallery, UX tour and manifest are v0.1.5
  captures (including a pt-BR proof); the header/badge SVGs and ARCHITECTURE
  header carry v0.1.5.
- **Gates.** 8/8 hygiene, 66/66 suites, v0.1.5 UI gate, `build:app`.
- **Released stable.** v0.1.5 is the current stable; v0.1.4 remains a
  prerelease. The full battery was green (66/66) before the tag.

## [v0.1.4] — 2026-11-27

### Resonance, derived builds, bounded RLM (development release)

- **Symphony Resonance Index.** 8,235 historical outcomes pre-aggregated into
  **609 task signatures**; coherence is Laplace-smoothed and a quick circuit
  needs **3+ samples and 0.85+**. The first backfill's 31 "quick circuits" were
  hop ids (`root`, `h0`) and certification fixtures; the vocabulary rejects
  them, so the honest real count is **0** until a task class repeats. The index
  answers `olympus-resonance` and `/api/olympus/resonance`; `npm run
  resonance:index` rebuilds it in 0.2s.
- **Build Compiler.** A hop that matches no curated build gets a **derived**
  loadout, validated against real skills, registered MCPs and god-owned
  demigods (3/3/5 limits, executable gate). Derived builds are cold, recorded
  in `derived-builds.jsonl`, never written to the catalog. Promotion requires
  **5+ samples at 80%+ coherence plus a human click**; the Build Hub shows a
  Derive shelf. The hop prompt now carries the build's real tier instead of a
  synthetic zero-sample view.
- **RLM Context Envelope.** Recursion rides the hop DAG: depth ≤2, ≤4 children
  per parent, child budgets ≤ parent, cycles rejected at plan time. The child
  prompt carries the goal, parent artifacts and its slice — never the whole
  campaign. `OLYMPUS_RLM=1` enables it; off is byte-identical.
- **Retrieval first-run.** Content-addressed embedding cache (a `--force`
  rebuild skips unchanged text), background index job with real progress
  (`core` skills+knowledge, then `all`), and a Cost-style pane skeleton. The
  index card now shows chunks, vectors, cache entries and a Build/Refresh
  button.
- **AIME instinct audit.** Read-only scan: 190 empirical instincts, **187 AIME
  project-scoped**, 1 fixture, **0 true duplicates** (38 trigger-similarity
  candidates were reviewed and rejected as false positives), 0 stale/global-
  AIME. Quarantine and restore tools move files to `_archive` with a sha256
  manifest and bring them back byte-for-byte. **Nothing was moved**; the apply
  waits for the AIME test.
- **v0.1.2 regressions fixed.** The atlas no longer auto-drops haze/cloud/
  signals (the brain's outline is back; the user's preset is the only quality
  switch); the LLM Strategy offline fallback comes from the canonical strategy
  table (no more Apollo GLM-5.3); the Cost pane paints its own skeleton instead
  of the full-surface loader; god-detail never opens empty.
- **Gates.** 8/8 hygiene, **66/66 suites**, v0.1.4 UI gate, `build:app`.
- **Not in this release:** v0.1.5 repository cleanup and docs rewrite. The
  AIME quarantine apply, if approved, is a post-test action.

## [v0.1.3] — 2026-11-27

### Retrieval & Learning Foundation

> Released retroactively as a prerelease; the foundation is folded into v0.1.4.

- **Local hybrid retrieval.** FTS5/BM25 + 768d `nomic-embed-text:v1.5`
  (local Ollama) + RRF, with project/stack/kind/expiry filters. 644 docs /
  1,032 chunks / 14.3 MB. Eval: P@5 **100% vs 73% FTS-only**, MRR **0.933 vs
  0.733**; hybrid p50/p95 **184–205 / 235–286 ms**. Full contract in
  [the living guide](https://olympus.7badger.com/mission/).
- **ECC learning corrected.** Outcomes are normalized (`completed` without
  verify is not success); confidence uses the ECC formula; `successes` /
  `failures` are recorded; project-scoped instincts no longer leak into other
  projects; quick circuit is a hint, short-circuit only at 0.85 + proof;
  1-in-10 verification is real; dispatch outcomes recalibrate deterministically.
- **Skill index repaired.** Metadata rowid alignment and L2→cosine conversion
  fixed; relevant top-5 queries now return positive similarities; the index is
  injected as compact `[SKILL HINTS]` and exposed via `olympus-skill-search` /
  `olympus-retrieval-search`.
- **Context7 becomes memory.** Tool results are cached with library/version/
  query/answer/TTL and indexed as cited docs.
- **Hibernate-safe indexing.** File-backed pause, content-hash idempotence,
  no partial docs; resume skips unchanged chunks. Tests cover pause/resume.
- **AIME instincts are not deleted.** `npm run migrate:instincts` is dry-run
  by default; cleanup/revalidation is a v0.1.4 decision after AIME finishes.
- **Battery:** 61/61 suites green. **Does not include RLM/resonance**
  (v0.1.4) or the v0.1.5 repository cleanup.

## [v0.1.2] — 2026-11-26

### Performance and truth — 60 FPS, separate Craft/References, honest quick circuits

- **The atlas renders on demand.** After 2.2s without interaction the brain
  stops scheduling frames; pointer, wheel, resize, graph and option changes
  wake it in one event. A working god keeps the signals alive. The Pantheon
  measures **60 FPS p50/p95 with no long tasks** in the real Electron software
  window (the GPU process segfaults on this host; that is declared, not hidden).
- **Automatic lean mode.** If the measured frame time cannot hold ~50 FPS, the
  atlas drops haze/cloud/signals/labels passes and caps DPR at 1.25, once per
  session. Smooth keeps every pass at DPR ≤ 1.5. `stable` motion still works.
- **Craft and References are separate menus.** Craft is the app hub: ArtCraft
  stays on, the 13 vendored apps remain, and a native-tool registry detects
  Blender, Godot, OBS, Inkscape, Krita, DaVinci Resolve and Shotcut and launches
  one in the active project — fixed args, no shell string, no bundling.
- **References is its own library.** Search, collections, live studies,
  Use/Queue. **Use** stages an editable Apollo prompt that asks how the user
  wants the reference used (page/section, keep/adapt/recreate, constraints); it
  never sends automatically. New free/open-source sources: ReactBits (MIT +
  Commons Clause), Motion Primitives (MIT) and Kokonut UI (MIT).
- **Callimachus: deterministic first, model only on evidence.** A 15-minute
  deterministic pass archives synthetic smoke patterns, scopes project memory,
  and promotes a quick circuit only with ≥2 distinct projects, samples ≥2 and
  confidence ≥0.90. A model pass is capped at 1/hour and runs only for
  cross-project candidates. The old confidence heuristic invented **33 quick
  circuits**; the honest census is **0 validated / 187 project / 55 technical**.
  God Intelligence shows last/next pass, validated circuits, technical vs
  project counts and the hourly model budget.
- **Cost cache-first.** GO usage and the forecast paint the last measured
  reading before the console sync; the chart never opens as a skeleton. The
  hourly chart always reports its real bucket count and the empty state is
  explicit.
- **Sync Map removed.** The stale 32-entry/662-total screen had no unique
  purpose; its route, panel and CI suite are gone.
- **Description truth.** OLYMPUS calls itself a **multi-agent AI workspace**,
  not an "operating system" — in the app metadata, package, installer,
  README and architecture docs.
- **Screens.** One clean screen per menu (14 total), including a fully loaded
  Cost chart; README and UX-TOUR updated.

## [v0.1.1] — 2026-11-26

### Fluidity — one Apollo terminal, clean Parthenon, quick circuits

- **One conversation surface.** Marks no longer create a god inbox or a
  background `runGodTurn`; the batch is formatted once and enqueued as a HIGH
  item in Apollo's terminal. The parallel chat modal/route and the mark plan
  routes are deleted. Apollo asks up to three questions with 2–4 concrete
  options when intent is ambiguous.
- **Clean Parthenon.** Removed the “where is the project” card, the duplicated
  campaign/Atlas strips and the second Ask Apollo. The loop-blocked Continue
  now opens Apollo with Atlas evidence and asks for a new generation instead
  of retrying the blocked hop.
- **Fluidity.** Removed the 5s Parthenon re-render tick, reduced inactive-pane
  polls, capped the brain at 120 high-confidence instincts (archived hidden),
  and cleared the GPU fallback so hardware acceleration is retried.
- **Hibernate.** A live campaign keeps its OpenCode/MCP server and preview;
  the window sleeps without parking the walk. Window controls show whenever
  the preload window API exists.
- **Instincts.** Completed hops write a global technical/quick-circuit pattern
  (project provenance retained); project facts stay scoped. The brain shows
  quick circuits, not the whole archive.
- **OpenCode 2.4.2** is vendored and gate-approved (the first run hit a
  transient `v2-session-list` 503; the clean retry passed every check).
- **i18n.** Learning notifications translated in all seven languages.
- **Screens/release.** Six current screens; README and UX-TOUR trimmed.

## [v0.1.0] — 2026-11-25

### The stable launch — lane truth, the walk continues, Apollo answers where

- **GO lane truth.** Every GO lane was probed with a real 1-token turn:
  `deepseek-v4.1-flash`, `mimo-v2.6-flash`, `hy3`, `kimi-k2.7-code` and
  `glm-5.3-flash` answer OK; `qwen3.7-plus`, `qwen3.8-flash` and `minimax-m3`
  answer "OpenCode Go requires an API key". The dead lanes are marked `auth`,
  never assigned a role, and a turn/hop fails over to the verified roster
  with the provider's own words. A raw harness-only refusal no longer aborts
  a healthy turn; the pre-flight probes the model the turn will use.
- **The walk continues across a generation boundary.** A DONE generation
  applies the staged `dispatch-plan.next.json` and the detached walker keeps
  walking (bounded to 8 generations per process). A park never auto-advances;
  artifacts already on disk are still adopted at zero tokens.
- **The brain learns from hops.** Every completed hop writes/updates an
  empirical instinct (samples + confidence), one quiet "new instinct"
  notification is emitted per new pattern, and the gate short-circuits only
  when both specific tags match. 139 empirical instincts were backfilled from
  AIME telemetry; the short-circuit was proven with a fixture.
- **Apollo reports where.** The prompt carries a disk-truth brief (project,
  generation, completed/total, current hop, park, preview, design provenance)
  and the God panel shows a status brief card. The reply contract is WHERE /
  WHAT HAPPENED / NEXT / NEED YOU / FILES.
- **Preview and marks.** The preview window uses the browser iframe (the
  Electron popup no longer renders black). Marks queue durably and batch to
  Apollo; the per-card chat is Apollo-only and a card opens the latest
  activity sheet.
- **Boot handshake.** Next 16 emits CSS under `static/chunks`; the boot check
  walks the static tree, so a complete production build no longer shows the
  repair card or the stacked loaders.
- **Cost and burn.** The ledger is incrementally cached; the dashboards time
  out at 20s, keep the last good reading, expose retry, and show a
  campaign-aware empty state instead of spinning forever.
- **Design truth.** `design-review.json` is the project score with
  floor/target/reviewedAt/source; a dated page review is a separate fallback
  number. The repair loop keeps the project's floor instead of accepting 7.8
  under an 8 gate. One design gate per generation is the contract.
- **Notifications.** Identical events inside 10 minutes collapse into one row
  with an honest ×N on the PC and phone, sharing one palette.
- **Tests.** 57 hermetic suites green, including the new
  `learning-loop` and `go-lane-fallback` suites. `npm run hygiene` remains
  the gate of record; every remaining limit is declared in HYGIENE.md.

## [v0.0.99] — 2026-11-24

### Hygiene total — zero errors

- **`npm run hygiene`** runs tsc, lint, docs:check, repo:privacy, the suite
  manifest and `audit --audit-level=high`; all six pass. `--battery` adds the
  hermetic suites (55 at 0.0.99).
- **HYGIENE.md** is the contract: every gate has a bar; the 23 moderate
  transitive advisories, the 132 local suites and the unclaimed drills are
  declared, not hidden.
- **Retired previews.** The 0.0.98-10…-17 GitHub Releases are removed (tags
  kept); `v0.0.98` is the base and `v0.0.99` the current stable.
- **The 0.0.98 line is complete:** generation boundary, Portfolio, delivery
  profiles, Plan Health, Recovery Log/real errors, OpenCode 2.4.1, boot truth,
  slow-lane truth and the verification guard.

### Live preview — the app, not a mirror

- **The loopback alias is retired.** `127.0.0.2` isolated the iframe but lost
  the app's cookies and localStorage (cookies are host-scoped), so a logged-in
  project arrived logged out — a static mirror. Electron now renders the
  preview in a `<webview>` at the REAL origin: its own process AND the shared
  session. Browsers get a same-origin iframe.
- **The surface is interactive from the first paint.** It is never
  `display:none` behind the loader; the loader is a translucent,
  pointer-events-none overlay, so a click can reach the app immediately.
- **No replay reloads.** The hop SSE replays history on every connect; the
  preview now ignores everything before `stream_ready`. A landed part is
  offered ("part ready · refresh"); auto-follow only reloads after 15s of no
  interaction and never yanks a click. The 3s probe no longer re-renders on
  latency jitter.
- **Responsive and multi-device.** Phone/tablet/desktop presets, fullscreen,
  a wrapping toolbar, and a LAN origin so the shell opened from another PC
  shows the real preview. An HTTPS shell states the mixed-content limit
  instead of showing a blank frame.
- **Share is honest.** The public link is labelled a read-only live view;
  hashed `_next/static` assets are cached for speed.

### The phone — prompts, voice, language, the door

- **The phone answers in the user's language.** `/m` now sends
  `x-olympus-language` like the terminal; before it defaulted to English.
- **The answer is the answer.** A shared SSE accumulator merges `text` parts
  and never lets a progress log or a late error replace the god's reply (the
  old parser kept whichever frame came last, truncated to 400 chars). The
  reply streams into the log while the turn runs, and a Stop button aborts it.
- **Voice works on the first gesture.** `unlockVoice()` primes the shared
  AudioContext and the speech engine on pointerdown, so the TTS answer that
  arrives minutes later is not blocked by autoplay policy.
- **The preview sheet is a real app surface.** Reload + loader, pointer
  capture for marks, the URL/preview origin in the mark, localized mark
  labels, and the same sandboxed surface as the desktop.
- **The pairing door stays on.** A server-lifetime supervisor restarts the
  `desired` Cloudflare tunnel after a crash or a wake; the pairing card reads
  a phone heartbeat (`phone connected · last seen 12s ago`).
- **Less work on a low-end phone.** 10s/20s polling (down from 6s/12s),
  state-equality bailouts, automatic performance mode on ≤4 cores/≤4 GB or
  reduced-motion, and the expensive hop-event parse is cached by file stat.

- **Tests.** 55/55 hermetic; `v099-preview-mobile` 27/27; `generation-boundary`
  6/6; `portfolio` 13/13; `delivery-profiles` 17/17; `v092` 37/37.

**The 2h drill and the 8h/100-hop certification remain unclaimed.** The 132
local suites read the live app/vault and were not re-run while AIME walks.

## [v0.0.98-17] — 2026-11-24

### Generation boundary — the last 98

- **Automatic boundary apply.** With no live walk, a staged
  `dispatch-plan.next.json` is applied before the plan is read; gen 46 → 47
  no longer freezes the night. A live planning turn is allowed to settle
  first; the UI Apply button remains for an explicit early apply.
- **Portfolio generation.** Project cards show the generation, so a resumed
  campaign is visible at a glance.
- **Tests.** `generation-boundary.test.mjs` — gen46 frozen + gen47 staged →
  applied, the gen47 hop dispatched and the state saved as generation 47.
  Battery: 54/54 hermetic.

**This is the last 0.0.98 release. The 2h drill and the 8h/100-hop
certification remain unclaimed; 0.0.99 is the hygiene release.** The 132
local suites read the live app/vault and were not re-run while AIME walks; the
full 180-suite battery at v0.0.98-9.1 was 179/0/1.

## [v0.0.98-16] — 2026-11-23

### Portfolio — the multi-project dashboard

- **Logs → Portfolio.** Every project lane in one read: profile, status,
  progress, first-green (proxy), done time, park rate, tokens and last signal,
  plus portfolio totals (projects/running/parked/done, hops, average
  first-green/park rate).
- **Measured metrics.** first-green = first completed telemetry row −
  plan.createdAt; done = last completed row − createdAt; park rate = parked
  rows/rows. The UI labels first-green a proxy, never a browser paint.
- **Two-project MVP drill.** A Spike lane (3 script hops) and a Demo lane
  (6 script hops with design + QA) both reach DONE; an over-profile plan is
  refused before a token.
- **Tests.** `portfolio.test.mjs` — 13 checks: two profiles, DONE, metrics,
  totals, over-profile refusal, API/UI wiring. Battery: 53/53 hermetic.

**The 132 local suites read the live app/vault and are not re-run while AIME
walks; the full 180-suite battery at v0.0.98-9.1 was 179/0/1. The 2h drill and
8h/100-hop remain unclaimed.**

## [v0.0.98-15] — 2026-11-23

### Delivery profiles — the size contract

- **Spike / Demo / Base / Complete.** Spike 4 hops / 30 min; Demo 6 / 45,
  design 7 + smoke QA; Base 10 / 90, design 8 + core E2E/a11y; Complete 60 /
  4h, design 9 + full QA/a11y/perf.
- **Project selector.** The project profile card shows the four profiles, the
  DoD, the plan check and the current selection. The choice is stored in the
  lane (`.olympus-delivery-profile.json`).
- **Enforced at the boundary.** The walker refuses an over-profile plan before
  any token; the profile sets the campaign budget while a hibernation window
  remains the explicit ceiling. A live walk keeps its profile; the next
  boundary uses the new one.
- **Tests.** `delivery-profiles.test.mjs`: definitions, refusal rules, store,
  plan-vs-lane precedence, budget and wiring. Battery: 52/52 hermetic.

**The 132 local suites read the live app/vault and are not re-run while AIME
walks; the full 180-suite battery at v0.0.98-9.1 was 179/0/1. The 2h drill and
8h/100-hop remain unclaimed.**

## [v0.0.98-14] — 2026-11-23

### Recovery Log + real errors

- **Logs → Recovery.** The recovery ledger as a timeline: lane, hop, class,
  kind, action, tool budget, next lane and message, newest first.
- **Logs → Errors.** Only real errors: Chromium preload, CSP, GitHub-stats
  CORS and ResizeObserver noise filtered; source/version/message/stack kept.
- **Payload.** `logs-index` now returns `recoveries` (bounded 200) and
  `errors` (bounded 200, benign filter); the UI never receives the raw noise.
- **Tests.** `logs-truth.test.mjs` builds a fixture lane + error log and proves
  the recovery ledger, the real/benign split and the two tabs. Battery: 51/51
  hermetic.

**The 132 local suites read the live app/vault and are not re-run while AIME
walks; the full 180-suite battery at v0.0.98-9.1 was 179/0/1. The 2h drill and
8h/100-hop remain unclaimed.**

## [v0.0.98-13] — 2026-11-23

### Plan health — the plan before the walk

- **Logs → Plan.** New Plan Health tab: plan size, pending hops, verification
  count, tight tool budgets (below the declared-work estimate), large hops
  (>6 checks or >6k prompt), soft cap 20 and hard warning 40, plus the
  delivery-profile recommendation.
- **Apply guard.** `campaign-health` exposes `liveWalk`; the Apply button is
  disabled while the walker holds the lane, says “walk live”, and an API 409
  is shown inline instead of only in the console.
- **Advisory guardrails.** The walker never blocks on Plan Health; the
  delivery profiles (0.0.98-15) will enforce the selected budget.
- **Tests.** `plan-health.test.mjs`: pure signals, tight/large flags,
  liveWalk true/false and the Apply guard wiring. Battery: 50/50 hermetic.

**The 132 local suites read the live app/vault and are not re-run while AIME
walks; the full 180-suite battery at v0.0.98-9.1 was 179/0/1. The 2h drill and
8h/100-hop remain unclaimed.**

## [v0.0.98-12] — 2026-11-23

### OpenCode 2.4.1 + slow-lane truth

- **OpenCode 2.4.1.** `@opencode/cli`/`@opencode/plugin` pinned to 2.4.1 and
  approved by the isolated conformance gate: serve boot, suspend recovery, v2
  session/agent/model, prompt/SSE, DB schema, tokens, abort, clean exit.
- **Slow is not dead.** A ceiling-kill with recent output (the
  `mimo-v2.6-flash` specimen produced 1s before the hard cap) writes
  `status: 'slow'`, not `timeout`. The lane stays available; the provider
  panel says "slow", not "1 dead". The timeout still tries one alternate lane,
  and if that fails the original result is returned instead of "all lanes
  dead".
- **Tests.** `hop-failure-class` adds F-12b–d: slow status, not in
  blockedLanes, walker progress detection. Battery: 49/49 hermetic.

**The 132 local suites read the live app/vault and are not re-run while AIME
walks; the full 180-suite battery at v0.0.98-9.1 was 179/0/1. The 2h drill and
8h/100-hop remain unclaimed.**

## [v0.0.98-11] — 2026-11-23

### Boot truth — the socket owns the port, the group owns the MCP

- **TCP ownership before spawn.** The watchdog probes `127.0.0.1:3737` with a
  socket, not only the HTTP health route; a busy port is attached/reused. The
  watchdog is single-flight. This is the 174-EADDRINUSE cure.
- **Process-group shutdown.** `opencode serve` is detached; `performWarmServerKill`,
  `cleanupServer` and `killStaleServe` signal the whole group (SIGTERM → 5s →
  SIGKILL), so `uvx mcp-server-git` children die with the serve. A boot reaper
  clears ppid-1 MCP children older than 30 minutes.
- **Boot Health.** Electron writes `~/.olympus/boot-health.json`; the new
  `/api/olympus/boot-health` route and Logs **Boot Health** tab show app
  health/latency, port, Electron/Next PIDs, watchdog respawns, OpenCode port,
  MCP git children and error-log size.
- **Regression suite.** `boot-health.test.mjs`: TCP/HTTP probes, a real
  process-group kill, reaper bounds and watchdog/boot-health wiring.

**Battery: 49/49 hermetic suites on the release branch.** The 132
maintainer-local suites read the live app/vault and are not re-run while AIME
walks; the full 180-suite battery at v0.0.98-9.1 was 179/0/1. The 2h drill
and 8h/100-hop certification remain unclaimed.

## [v0.0.98-10] — 2026-11-23

### Hygiene + guard v2 — every verification hop is one class

- **Release line reset.** The retired `v0.0.98-9` and `v0.0.98-9.1` releases
  are out of Releases; the tags remain for history. `v0.0.98` is the base and
  `v0.0.98-10` starts the 98.2–98.9 series (semver-safe: `-10 > -9.1`).
- **One verification definition.** `qa-*`, `gate-*` and `design-gate` share
  `isVerificationHop`; QA 16 calls/12 min, gate 20/18 min, design gate 24/20.
  A failed gate gets an upstream fix (from its evidence) or a deterministic
  harness + JSON judge; two cycles, then BLOCKED with evidence.
- **One blocked signal.** A loop-blocked hop emits one event/decision per plan
  generation; repeated walks keep the state current but stay silent.
- **Narrowed tool-budget retry.** 28 calls, missing artifacts only, one shell
  batch — no blind 36-call inflation.
- **Evidence, not console mirror.** `errors.log` filters Chromium preload/CSP
  noise and rotates to `.1` at 10 MB; the desktop launcher rotates its log.
- **Blocked & Recovery.** New Logs tab: latest park per hop, cause, evidence,
  artifacts and the next action.
- **Repo hygiene.** #361/#362/#359 merged, #358/#360 deferred to 0.0.99,
  branches reduced to `main`/`dev`, `delete_branch_on_merge` on, and
  `suites:manifest` covers 180 suites.

**Battery: 48/48 hermetic suites on the release branch** (the 132
maintainer-local suites read the live app/vault and are not re-run while AIME
is walking; the full 180-suite battery at v0.0.98-9.1 was 179 PASS / 0 FAIL /
1 declared skip). The 0.0.98-11 boot/MCP work and the 8h/100-hop
certification remain unclaimed.

## [v0.0.98-9.1] — 2026-11-22

### The loop breaker — a QA gate repairs or blocks, never re-runs

- **Same-hop loop guard.** A deterministic failure (`tool-budget`,
  `verify-failed`, `script`, `unknown`) is counted per lane + plan generation
  + hop. The second failure blocks the hop. A new plan generation starts a
  fresh count; the user's Continue on an unchanged plan is refused. The live
  AIME specimen (`qa-glow-local`, 16 parks) is seeded from its telemetry and
  blocks on the first tick after the update.
- **Stable campaign id.** The walk lock reuses the state's `campaignId` while
  the plan generation is unchanged. A new campaign id no longer resets the
  per-hop recovery budget on every resume.
- **QA repair, not a blind retry.** A QA `verify-failed` schedules one
  upstream fix hop built from the evidence's FAIL rows and its own "next hop"
  paragraph, then the QA re-runs as a small judge. A QA `tool-budget` schedules
  a deterministic harness hop (`scripts/qa/<name>.mjs` + JSON), then the QA
  judge reads the JSON. Max 2 cycles; the third failure blocks the hop.
- **QA budget and ceiling.** A `qa-*` hop is clamped to 16 tool calls and a
  hard 12-minute ceiling; the repository-wide lint baseline is not the gate.
- **Autonomy window.** `opts.unattended` is the explicit night-shift
  permission; a stale hibernation marker or a supervisor's `autoResume: true`
  outside an active window is not. The warden refuses a loop-blocked lane.
- **One notification, one decision.** A repeated park of the same hop no
  longer appends a second desktop notice; the loop guard writes one
  `needs-user` decision and the digest reports the real auto-resume count.

**Battery: 179 PASS / 0 FAIL / 1 declared skip of 180.**
`scripts/v092-runtime.test.mjs` **37 passed**; `hop-loop-guard` 24 checks
(loop guard, stable campaign, QA fix+judge, warden refusal); `tsc` clean;
build + standalone gate green. The 2-hour night drill and the 8h/100-hop
certification remain unclaimed.

**Published v0.0.98-9.1 on the v0.0.98-9 line; v0.0.98-9 remains the base
stable.**

## [v0.0.98-9] — 2026-11-21

### The 98.x culmination — every hop has a definition, a ledger and a brain

- **Plan archive per generation.** `freezePlan`/`applyNextPlan` keep the
  replaced generation under `.olympus-plan-archive/gen-<n>.json` (last 20).
  The Logs detail resolves an old hop's prompt/artifacts/checks from the
  archive, so a plan rewrite no longer erases its evidence.
- **Telemetry carries the definition and the tools.** Every settled row now
  records artifacts, checks, abilities, a prompt excerpt, the tool budget and
  a tool-call summary. The Logs and the task sheet use the row as a fallback
  when the plan moved on; the tool chips and the output tail are visible.
- **Old-hop cost, labelled.** When the session id is absent, the Logs sums
  the ledger's one-minute window for the hop's model and marks it with `~`;
  step cost/invoice unknown keep their labels.
- **Callimachus status + brain health.** The card shows the last curation,
  the next regular/deep window, the reference-doc count and the 85% gate;
  `curar agora` runs the 7-stage heartbeat. His reference shelf now includes
  the vault and the new `brain/` notes (instinct lifecycle, seven-stage loop).
- **Learning animation.** Fresh learning rows flash as the bell polls; the
  detail box still shows confidence/samples and the gap to 0.85.
- **Task sheet tools from telemetry.** When the live feed carries no tool
  calls, the sheet uses the row's tool summary; the output tail remains.
- **Everything from v0.0.98 remains:** quota wait, blocked-dependency
  recovery, deterministic report, chat reporter, Logs, terminal meter,
  interactive Pattern Studio and the single boot loop.

**Battery: 178 PASS / 0 FAIL / 1 declared skip of 179.**
`scripts/v092-runtime.test.mjs` **37 passed**. `tsc`/`eslint`/`docs:check`/
`repo:privacy` clean; build + standalone gate green.

**Published v0.0.98-9; v0.0.98 remains the previous stable. The 2-hour night
drill and the 8h/100-hop certification remain unclaimed.**

## [v0.0.98] — 2026-11-21

### The walk that waits, recovers and reports — with a flight recorder

- **The GO 5-hour limit is a WAIT, not an unknown stop.** `provider.go-limit`
  and `provider.quota` canonicalize to `provider-quota`; the walk reads the
  console reset, pauses, and resumes the same hop. The old overnight
  `fix-design` park (21:31 → 06:25) can no longer burn a night.
- **A blocked gate recovers its dependencies.** The hop state now keeps a
  `parks` map (one entry per hop), not just the last park. When the design gate
  is `blocked-dependencies`, the walk recovers the quarantined QA hops — never
  the gate blindly — and the `retryHopIds` contract carries them through the
  detached walker/warden.
- **The report always lands.** The digest merges the hop state with telemetry
  (AIME 6/10, not 4/10), includes the quarantined dependencies and the next
  action, and is posted to Apollo's inbox. The terminal polls the durable
  campaign entries, so a detached walk still speaks after a reload.
- **Recovery budget = the night window.** 4 recoveries per hop and a
  window-derived campaign budget (up to 120 starts), instead of 2/6. Tool
  budget recovery rises to 36 (verify 32) with a narrower directive.
- **Hibernation starts the detached walk.** The night plan opts the active
  lane in and starts the supervisor; the warden also treats an active plan as
  opt-in, so the walk survives the renderer being destroyed.
- **The Logs workspace.** A new left-nav `Logs` opens Visão geral, Hops, Walks,
  Models and Economy, with full hop/walk detail: god, build, model, declared
  abilities, artifacts, checks, park, recovery, resonance, tokens,
  step cost/list/invoice. One API read, 10s cache, no 57k-row scan.
- **The terminal limit meter.** The header shows the GO 5-hour window by
  default; one button cycles weekly/monthly. It reads the console anchor only,
  labels a stale anchor and a quota hit, and never fabricates 0%.
- **The v0.0.97 guards remain:** exact console windows, stale-anchor pause,
  rolling 65/80/100, qwen3.7-plus → verified DeepSeek, and the per-god model
  pin. OpenCode v2 2.3.2 remains the latest npm release and gate-approved.

- **The task sheet tells the whole story.** The build's own loadout (even
  when the hop declares none), lane health, live tool counts, the last
  park/recovery and the settled output tail are visible. The Logs hop detail
  adds the output tail and falls back to the frozen plan for old hops.
- **Learning is live and explainable.** The bell polls the learning ledger;
  clicking an item opens the box with the teaching, confidence/samples and the
  exact gap to the 85% short-circuit gate, plus the last outcomes.
- **Callimachus has a brain-health card and a `curar agora` action.** His
  reference shelf now includes the vault knowledge docs; the card explains
  why a seed-only brain shows 0% short-circuits.
- **Pattern Studio is interactive.** The pointer attracts the particle field,
  a background click pulses it, and a thought opens its analysis box (what it
  is, connections, associated learning). The learning rows open the same box.
- **Boot is one loop.** The full-screen loader waits for every mounted panel
  (30s emergency ceiling) instead of revealing a stack of per-panel loaders;
  the brain's focus card is lifted off the live logo.

**Battery: 178 PASS / 0 FAIL / 1 declared skip of 179.**
`scripts/v092-runtime.test.mjs` **37 passed** (taxonomy, blocked-gate recovery,
digest 2/2, meter/logs wiring, qwen guard, exact windows). `tsc`/`eslint`/
`docs:check`/`repo:privacy` clean; production build and standalone gate green.

**Published v0.0.98; v0.0.97 remains the previous stable release.**

## [v0.0.97] — 2026-11-21

### The GO console is the anchor — no more stale burn

- **The console frame is the source.** The logged-in OpenCode GO console is a
  custom OLYMPUS frame; every 30s the frame is parsed (monthly, rolling,
  weekly, reset) and posted as the anchor with `source:browser`. The app graph
  now follows the real 46% / 100% / 52% instead of a stale 41% / 71% snapshot.
- **Stale anchor pauses upgrades.** More than 5 minutes old → no roster, no
  upgrade; the Burn panel says “paused (stale)” and points at the frame.
- **Rolling is the immediate ceiling.** ≥65% steps down, ≥80% enforces Reserve,
  and 100% is a quota hit: the walker parks with the console resume time,
  Burn/Pace are disabled, and Off/Reserve remain available.
- **The first sync no longer stalls boot.** The frame sync never starts a
  cold 57k-row ledger scan: it reads a resolved snapshot or the previous
  anchor's attribution, so the console percentages land immediately and the
  burn route stays responsive. The Cost/usage route warms the cache for the
  next sync.
- **The session no longer keeps the wrong god's model.** The interactive chat
  pins the session model to the current god on every message. The unverified
  GO `qwen3.7-plus` lane (provider.auth / “requires an API key”) falls back to
  the verified DeepSeek GO lane; a qwen turn can no longer leave Apollo riding
  the same dead model.
- **Verified live:** the console frame auto-sync posted 46/100/52; the quota
  guard parked the walk; the qwen guard maps to
  `opencode-go/deepseek-v4.1-flash`. After the rolling window reset the frame
  reported 0% rolling, then 1% as the first post-reset turn landed, and the guard
  released. OpenCode v2 2.3.2 remains the
  latest npm release and gate-approved.
- **Repo hygiene:** the v0.0.96 design brief (`docs/design/TAG-ICON-BRIEF.md`)
  was tracked even though `docs/` is a private root. It is now local-only, and
  `repo:privacy` is clean (2086 tracked files). `security:audit` reports 0
  high/critical (23 moderate, tracked for the next dependency pass).

**Battery: 178 PASS / 0 FAIL / 1 declared skip of 179.**
`scripts/v092-runtime.test.mjs` **33 passed** (console parser 41/71/40 and
46/86/46, stale/rolling/quota guards, qwen guard); `tsc`/`eslint`/`docs:check`
clean; production build and standalone boot gate green.

**Published v0.0.97; v0.0.96 remains the previous stable release.**

## [v0.0.96] — 2026-11-20

### Hibernation v2, GO truth and the smart burn

- **X quits; hibernate is explicit.** The old `close` handler turned every X
  into a background hibernate, and `window-all-closed` kept the tray app (and
  its preview/MCP fleet) alive. Now X quits by default, the tray/lock actions
  hibernate, and a `closeToHibernate` preference keeps the old behavior for
  anyone who wants it. A real quit calls `power/quit-cleanup` to stop managed
  preview servers and the chat/MCP fleet.
- **Hibernation waits instead of cutting.** The chat route waits up to 60s for
  active warm turns; the Electron main awaits it before destroying the window
  and keeps the window (with a named reason) if a turn is still streaming.
- **Preview lifecycle is honest.** A live in-flight hop keeps its preview;
  idle previews stop. The stopped list is recorded in
  `hibernation-devservers.json` and the wake restores each server with the
  manager's probe. A force-free request is available for the drill/CLI.
- **The HUD collapses.** A dedicated minimal preload exposes one action:
  420×720 → 340×190, keeping only campaign progress, GO month and the
  in-flight hop; expand restores the full widget. The phone widget is
  unchanged.
- **Strategy apply works from the real app root.** The Settings route used
  `process.cwd()`; a standalone run has `.next/standalone` there, so Max
  Quality hit a missing `opencode.json` and a missing `.bin/opencode`. It now
  uses `findOlympusRoot()` (plus the `OLYMPUS_ROOT` env from Electron) and the
  L4 probe falls back to the package binary. Verified: `go-max-quality`
  returned `ok:true, strategyApplied:true` from the standalone server.
- **Wake is not a reload loop.** Electron's `did-fail-load` now ignores
  `ERR_ABORTED` (-3), a superseded navigation (wake splash → APP_URL), rather
  than treating it as a dead server. The wake restore probes the live preview
  after each start and retries up to 3 times; the live drill logged
  `preview restore aime: verified`.
- **GO truth.** The top line is the **console anchor** (monthly/5h/weekly) plus
  the local ledger delta after the sync. The weekly window is Monday 00:00 UTC,
  not a rolling 7 days. Measured on this machine: **25.1%** account,
  **50.1%** projection, **1.7%/day** — matching the console's 25% /
  on-pace-50%. The per-model table remains for attribution.
- **Smart burn.** A deterministic band controller picks a GO-only roster per
  god at the next hop/message. It respects per-model headroom, the 5h/weekly
  windows, a target (Pace 90 / Burn 95 / Reserve 70), and diversifies top lanes
  (max two top / four daily roles per model). It never rewrites
  `opencode.json`, never kills the warm server, and never cuts a streaming
  turn. Claude Opus/Sonnet are Zen models, not in the GO catalog; the UI shows
  that instead of guessing. Kimi K3/K2.7 Code, DeepSeek V4.1 Flash 1017, Qwen3.7
  Plus and MiniMax M3 are the GO ladder.
- **OpenCode 2.3.2.** Still the latest npm release and gate-approved
  (13/13 checks + a real Apollo turn).
- **Tag icon/logo audit.** The 16px marks are hand-authored pixel glyphs, not
  model/MCP output. The brief for a 24px vector set and the AIME logo is in
  `docs/design/TAG-ICON-BRIEF.md`.

**Battery: 178 PASS / 0 FAIL / 1 declared skip of 179.**
`scripts/v092-runtime.test.mjs` **29 passed** (including the GO anchor, Monday
reset, burn ladder/ceiling and hibernate v2 pins); `tsc` clean; `eslint` clean;
`docs:check` clean; `check-strategy-sync` green; production build and
standalone boot gate green with Next.js 16.4.6.

**Published v0.0.96; v0.0.95 remains the previous stable release.**

## [v0.0.95] — 2026-11-19

### OpenCode 2.3.2 alignment, visible where the wait is

- **OpenCode v2 2.3.2 is the vendored CLI and plugin.** `@opencode/cli` and
  `@opencode/plugin` are pinned at **2.3.2**. The isolated conformance gate
  passed all checks (serve, v2 session list/create, agent/model select,
  prompt ack, SSE first event, turn completion, DB schema, tokens, abort) and
  a real Apollo turn on `opencode-go/deepseek-v4.1-flash`.
- **The boot and hibernate-return loader now carries a What's new card.** It
  appears after the first second (a fast boot stays clean), shows the latest
  OLYMPUS release and the tested OpenCode version, and opens the full screen
  in one click. A hibernate return repaints the same loader, so the alignment
  is visible during a slow wake.
- **The patch notes & updates screen is available inside OLYMPUS.** A
  status-bar button opens it at any time; `/patch-notes` is also a standalone
  page. It shows the OLYMPUS release timeline, the running and stable versions,
  the installed/tested/npm-latest OpenCode triple, and the conformance-gate
  status.
- **Always updatable, never blind.** The installed and npm-latest OpenCode
  versions are read live; the tested version comes from
  `public/patch-notes.json`, so a new release updates the manifest instead of
  hardcoding a UI string. The update button still requires the gate; an
  ungated candidate is refused with the exact `opencode:gate` command. On a
  fresh install that already runs the shipped tested version, the gate card
  says `approved (shipped)` instead of a false negative.
- The v0.0.94 preview/marks/hibernation work remains the previous release.

**Battery: 178 PASS / 0 FAIL / 1 declared skip of 179.**
`scripts/v092-runtime.test.mjs` **26 passed** (including the OpenCode 2.3.2
pin and the patch-notes surface); `tsc` clean; `eslint` clean; `docs:check`
clean; `check-strategy-sync` green; production build and standalone boot gate
green with Next.js 16.4.6.

**Published v0.0.95; v0.0.94 remains the previous stable release.**

## [v0.0.94] — 2026-11-19

### The preview that obeys, the marks that cannot be lost

- **Browser previews keep the project origin.** Firefox and the OLYMPUS web
  surface use the direct `127.0.0.1:<port>` URL, so the project's cookies and
  session survive; Electron alone uses `127.0.0.2` with site-per-process for
  the isolated 60 FPS renderer. Navigation and marks were exercised **inside
  the OLYMPUS iframe**, not only in a standalone browser.
- **Apollo mark batches are durable background plans.** `POST
  /api/olympus/marks/send` writes the batch to the god's inbox and returns an
  `inboxId` immediately; the turn runs in the background with a **20-minute**
  budget (the five-mark AIME batch measured 593s, so the old 600s cap was a
  seven-second margin). `plan`, `latest` and `retry` restore the plan or the honest error
  after a closed window or an app restart. A batch still `running` under a
  previous process boot is reported failed and is immediately retryable (the
  boot id is stamped in the inbox); a live turn that overruns its budget
  becomes retryable one minute later. This is how the old five-mark batch
  (Apollo timed out at 300s) is recovered instead of copied by hand.
- **The small preview sends to Apollo**, beside Athena, and every non-quick
  mark is written to the project's durable queue before the turn.
- **Preview health is explicit.** If the page is slow or unreachable, the god
  is told to plan from the marks and the project source instead of waiting on
  a dead preview.
- **Dev server truth and reclaim.** The manager reports the real RSS from
  `/proc`, adopts the process that actually owns the port when the managed pid
  died, and the preview offers `restart` (stop → deps/boot → probe) beside
  `stop`. A multi-GB preview no longer requires a terminal restart.
- **Hibernation frees the real hogs.** It stops managed dev servers, prunes an
  expired `hibernation-plan.json`, and keeps the chat/MCP cleanup; servers
  restart on demand.
- **Next.js 16.4.6.** The 16.4.2 security advisory became a fatal
  `SecurityFatalError` at build time; the patch is required, not cosmetic.

**Battery: 178 PASS / 0 FAIL / 1 declared skip of 179.**
`scripts/v092-runtime.test.mjs` **25 passed** (preview origin, durable batch,
boot recovery, hibernation); `tsc` clean; `eslint` clean; `docs:check` clean;
`check-strategy-sync` green; production build and standalone boot gate green
with Next.js 16.4.6.

**Published v0.0.94; v0.0.93 remains the previous stable release.**

## [v0.0.93] — 2026-11-15

### Performance: the preview gets its own renderer

- **GPU: the stale fallback was the first cause.** The app had been running
  with `--disable-gpu` since the 2026-11-09 marker. On the AMD RX 6600 the
  brain atlas now renders at **59.9 FPS** instead of software.
- **OOPIF preview isolation.** The live preview iframe is served from
  `127.0.0.2` (same loopback server, different SITE) and Electron runs with
  `site-per-process`; the iframe gets its own renderer. AIME measured **parent
  54 → 60 FPS** and **iframe 52 → 60 FPS**. A 127.0.0.1-only project falls back
  to the direct URL automatically (server-side probe).
- **Progressive boot.** The shell waits for health/run-state/projects and the
  window, not nine endpoints plus every dynamic chunk; heavy panes show their
  own branded loader. The boot ceiling dropped from 20s to 8s.
- The design studio and choice card still follow the project contract; the
  walk, marks, hibernation and phone behavior are unchanged.

**Published v0.0.93; v0.0.92 remains the previous stable release.**

## [v0.0.92] — 2026-11-15

### The walk owns itself

- **The hop prompt now carries the exact verify contract.** A plan asked for
  `file-contains:evidence/…::## Result`; the prompt only said "write the
  artifact". Seven AIME roots wrote complete evidence without the marker and
  failed after doing the work. The prompt now prints every deterministic check
  and the `## Result` law.
- **Verify the disk before re-running.** File-only gates are checked at walk
  start; an artifact that already passes is marked done at zero tokens. The
  AIME generation 22 preflight unlocked its seven roots from disk.
- **Quarantine and recovery are scoped per campaign/generation.** The old
  ledger counted six retries from 7–8 November and stopped every later campaign
  at 6/6; the warden's start count was 69 against a lifetime limit of 6. Legacy
  rows no longer block a new campaign, and a new generation does not inherit the
  old roots' quarantine.
- **A sick lane no longer stops the whole campaign.** The 4-parks/50% breaker
  now quarantines the failing hop and lets independent branches continue; the
  walk ends only when no ready, non-quarantined hop exists.
- **Auth/no-route lanes do not expire on their own.** `qwen3.7-plus` was
  re-admitted every 30 minutes although the GO credential still rejected it.
  Only an explicit probe or `markLaneAlive` clears the mark.
- **Status truth.** The campaign context and `run-state` now say `PARKED` when a
  park exists without a live in-flight hop, even if the supervisor holds the
  lock. `RUNNING + parked` is no longer possible.

### Marks that survive

- One JSON queue per project under `~/.olympus/marks`, written atomically.
- The large preview window loads/saves through `/api/olympus/marks`, keeps the
  queue across reloads and app restarts, shows the pin, and offers **copy all**.
- `/api/olympus/marks/send` sends the whole batch to **Apollo** (default) or
  Athena as one consolidated planning turn; the reply is written back to the
  god's durable inbox.
- `M` toggles mark mode; `Esc` cancels; the draft bar keeps the page editable.

### Hibernation, phone and OpenCode

- An expired `hibernation-plan.json` is no longer a plan; the window is a
  ceiling (10 minutes left means 10 minutes, not a fresh 60). Hibernating
  without a window authorizes a default 8h; unattended walks ignore user
  activity; the supervisor gets 8 resumes; `campaign-budget` is retryable in
  the night shift.
- The phone action gets 30 minutes, the server drain owns phone items awake or
  hibernating, and stale `sending` claims are requeued instead of stranded. The
  tunnel is supervised when the user asked for it.
- OpenCode 2.3.0 passed the isolated gate and a real Apollo turn; `effect` is
  4.1.0.

### Athena design follows the project

- The design studio and the in-chat choice card derive accent, surface,
  elevated, border, radius and density from `design-contract.json`; the
  fallback is the neutral OLYMPUS surface, never a fixed purple.

**Battery: 178 PASS / 0 FAIL / 1 declared skip of 179.**

## [v0.0.91] — 2026-11-09

### The startup update box

- **The box finally appears.** The main process already sent
  `olympus:update-available`, `update-download-progress`, `update-downloaded`
  and `update-error`; nothing in the renderer listened. `AppUpdateBox` now
  subscribes, and the root layout mounts it on every surface.
- **On launch:** packaged builds check 5s after the window opens (was 30s);
  source/dev builds check the stable manifest immediately and fall back to the
  GitHub release page.
- **The card:** version + notes, **Update now**, **Later**, download progress,
  **Restart and install**. Preferences persist in
  `olympus:update-prefs`: **check on startup** (default ON) and **download
  automatically** (default OFF).
- **Honest failure:** a dev build never pretends the download started; if
  `electron-updater` has no `app-update.yml`, the card opens the release page
  and says so.
- 9 assertions pin the semver compare, preference validation, layout mount,
  event listeners and the 5s packaged check.

**Battery: 176 PASS / 0 FAIL / 1 declared skip of 177.**

### Multi-page marks and the verified mark model

- The **large preview window** now has a mark session: one-shot capture (the
  app stays navigable between marks), a persisted per-project queue, add/
  remove, and **send N marks** in one request. Athena receives all marks as
  ONE batch and returns one consolidated plan grouped by page/file.
- The 2026-11-12 401 is diagnosed and fixed: `qwen3.7-plus` is **not admitted**
  by the current GO credential (`provider.auth` 401), while
  `deepseek-v4.1-flash` replies in seconds. The mark turn now requests the
  verified model explicitly; it no longer spends the turn on the known 401 or
  the 180s fallback stall.
- The same guard covers **every qwen-configured agent** in `runGodTurn` — god
  chat, quick edit and preview generation included, not only the mark route.
- The preview overlay can no longer stick: when the iframe finishes loading
  before hydration, the `onLoad` event is missed; a 3s fallback clears the
  "Opening…" layer so the page is always visible and markable.

### The contract, the 60-second lane and the night shift

#### Design is an artifact, not a late surprise

- **Design contract** (`design-contract.json`): filesystem page map, P0/P1/P2
  priorities, unknowns, signature stops and a strict validation. A refactor
  lane with a pending P0 page or P0 unknown **refuses the walk**
  (`design-contract-incomplete`) before taking the lane lock.
- **Athena design studio** in her chat: style board, build recipes, contract
  and review tabs. The ArtCraft design/build tabs are gone; ArtCraft is apps +
  references.
- **Signed approval** (`design-approval.json`): binds the contract hash, the
  review hash and the score. The gate refuses a review below 7; the walker
  parks a signature design stop until the approval matches.
- **Design gates never leave Athena**: the balance pass no longer classifies
  a `design-review.json` artifact as a script hop and moves it to Persephone;
  `kind: 'design-gate'` is a first-class plan kind.

#### Quick Edit — the 60-second lane

- A mark or one-line request that fits in **≤3 files / ≤200 lines** is one
  bounded Athena turn, not a hop: sha256 snapshot, diff, typecheck + lint,
  preview reload, and a visible **undo** that restores the exact snapshot.
- A larger patch or a failed verify restores the snapshot and names the
  reason; the campaign budget is untouched.

#### The ETA is a band, and quality is measured

- `src/lib/eta.ts`: critical-path p50/p90 plus the **park rate** and the
  **design-gate loop**. The Parthenon shows `p50 · p90 · park · confidence`,
  the next visible hop, `design 7.0` (latest review by `measuredAt`) and the
  measured list value with tokens/hop.
- AIME snapshot: 400 completed telemetry rows, 28.4% park, duration
  p50 731s / p90 1,579s, 64,035 tokens per completed hop, $0.94 list value,
  design 7.0.

#### Per-hop MCP activation + the design kit

- `buildHopMcpManifest()`: baseline + the hop's own MCP(s) + `nakkas` and
  `playwright` for design hops (+ `originkit` when keyed); `git` only in a
  git lane; known-broken servers excluded. The walker re-applies it before
  every dispatch.

#### Night shift — headless, outside the app cgroup

- `npm run campaign:night-shift -- --slug <slug> --hours 8 --max-hops 100
  --headless` launches through `systemd-run --user`; hard stop, hop cap,
  bounded restarts, stop on provider/auth/unknown, and a morning letter with
  the six release gates. It refuses a lane with a live walk. The Parthenon
  has the same control in one tap.

#### Surface

- Parthenon header: two rows, wrapped pills, `parthenon-mark.svg` + static
  twin; status bar `71 agents` no longer clips; references open on **8
  curated collections** with finite pages; the phone keeps the live preview
  and mark with a 220ms sheet animation and **no screen captures**.
- Parks always carry a class and `.olympus-park-diagnostics.json`; a park
  with no provider text uses the reason (`verify-failed`, `design-evidence-
  missing`, …).

**Battery: 175 PASS / 0 FAIL / 1 declared skip of 176.**

## [v0.0.90] — 2026-11-07

### The wand plans — mark → Athena → approve → Apollo + Atlas

#### The mark is a planning turn, on the right pixels

- The live preview now sends the **preview iframe's viewport** and the
  `previewUrl` with the mark, not the OLYMPUS app window. The pixel the user
  clicks is the CSS pixel Athena receives.
- Athena's mark turn is **planning-only**: identify the area at the coordinates,
  ask at most two short questions, propose a 2–4 bullet plan (component/file,
  the change, whether it fixes the current parked hop or is new scope), and end
  with "Approve to send to Apollo + Atlas." She does not edit in this turn.
- The mark opens her chat automatically (a real UI event + toast); the chat
  polls the durable inbox, so the mark and her plan are visible immediately.
- The mark prompt names the preview URL, viewport and route; the old app-window
  dimensions are gone.

#### The approval gate

- Athena's mark reply carries **Approve → Apollo + Atlas**; it calls
  `POST /api/olympus/athena/approve`.
- Apollo receives the approved plan and writes
  `.olympus-hop-overrides.json` for the current/parked hop, or
  `dispatch-plan.next.json` for new scope. The live plan is never rewritten;
  Atlas's warden resumes the walk and the override is consumed on the next
  attempt. The Apollo handoff (or its failure) lands in Athena's thread.
- This is a user-clicked action, never an automatic Apollo prompt.

#### The GO auth fallback

- The account's `opencode-go` credential admits `deepseek-v4.1-flash` but
  answers `401 Go requires a credential` for `qwen3.7-plus`. `runGodTurn` now
  retries **once** on the verified GO fallback and reports `fallbackModel`;
  Athena's planning turn answered in 11.5s instead of dying at the provider.
- The provider catalog in the config lists every `opencode-go` model the agents
  use; the runtime fallback protects a lane that still lacks one.

#### The preview window

- The Live Preview header gains **window**: it opens
  `/preview-window?slug=<slug>` as its own OS window (the Electron app-origin
  window, Alt+Tab friendly).
- The new window shows the OLYMPUS loader until the project dev server is
  ready, then the real app; it follows the measured port/URL and reloads when a
  hop settles (the hop stream). `open ↗` still opens the raw URL in the browser.

#### Verification

- New assertions P-30..P-33: iframe viewport + preview URL, planning + approval,
  the GO fallback, and the preview window's loader/auto-follow.
- Full battery: **170 PASS / 0 FAIL / 1 declared skip of 171**; tsc 0; lint 0
  errors.

#### Honest limits

- Athena identifies the element from the preview URL + CSS coordinates; a
  cross-origin preview cannot be inspected by the app itself. The plan is her
  reading of the mark.
- The approval writes the campaign change, but a running hop finishes first; the
  override applies at the next attempt, and a staged generation applies at a
  hop boundary.
- The preview window needs the project dev server; the OLYMPUS loader is the
  honest waiting state, never a blank frame.

## [v0.0.89] — 2026-11-07

### Atlas stays on — the command deck

#### The Atlas warden (always on, HY3, no Apollo prompt)

- **`atlas-warden.ts`** scans every lane with a plan every 30s. Inside a live
  walk it only observes (the walker owns the lane). After the user opts a
  campaign into auto-resume, it applies the deterministic recovery and starts
  the detached walk again — throttled per lane, bounded by the recovery ledger
  and a 6-start campaign budget. A provider/auth/unknown park becomes
  **NEEDS-YOU**, never a blind restart.
- **One decision, not a chat prompt.** When there is no live walk and the
  campaign is not opted in, the warden writes `~/.olympus/atlas-decision.json`
  and `/api/olympus/atlas/warden` serves it: **Continue <project>**,
  **Start another project**, **Not now**. Continue writes the opt-in and starts
  the detached walk; the next park is handled without the user.
- **Apollo is never prompted automatically.** The warden source has no
  `runGodTurn`, `askAtlas` or `--agent` call; the user talks to a god only by
  clicking a button. The old "Hy3 sends Apollo a prompt to check a park" loop is
  gone.
- **Atlas is pinned to `opencode-go/hy3`.** A drifted lane config is backed up
  and corrected before the next walk; the recovery policy refuses a
  free/nemotron failover for Atlas on timeout/transport.
- Started by `src/instrumentation-node.ts`; `OLYMPUS_ATLAS_WARDEN=0` disables
  the loop. The detached walk keeps its own overnight recovery when the app is
  closed.

#### The Parthenon command deck (desktop + mobile)

- **Desktop:** a new `ParthenonCommand` above the god cards — Atlas always-on
  (HY3 chip, patrolling/recovering/needs-you, health, **Pause/Resume**, **Ask
  Atlas**, **apply +N**, **Evidence**) and Apollo (**Ask Apollo**, **New
  project**), plus the single decision card. Every button calls a real API.
- **Mobile:** a Parthenon button in the header opens the same deck; the
  decision card appears on its own before the sheet. `?newProject=1` opens the
  project wizard on the desktop.
- **Nakkas SVG:** `public/diagrams/parthenon-nakkas.svg` (animated CSS, orbit +
  pulse + twinkle) with a static twin for stable motion and
  `prefers-reduced-motion`. Chrome bbox audit: **95 SVGs, 0 clipped texts**.

#### The GO forecast chart

- **`buildGoForecast`** (pure) and `forecast` in `/api/olympus/go-usage`:
  current monthly %, measured daily burn, projected % at renewal, the date the
  forecast crosses 100%, the **subscription** month (Nov 5 → Dec 5, not the
  calendar month) and the actual cumulative ledger points.
- **`GoForecastChart`** on the cost screen and the mobile details: the big %,
  "Renews <date>", "On pace to hit the limit <date>", the usage line, the dashed
  forecast, the hatched forecast area, the 100% monthly limit, the average %/day
  and the legend. It is a linear burn of the local ledger; the console remains
  authoritative.
- `readSpendRows` scans the subscription month even when it began last month.

#### Verification

- New assertions: `plan-recovery` W-1..W-5 (decision → opt-in → auto-resume,
  HY3 pin, no model dispatch) + H-2 (live inFlight outranks a stale park);
  `cost-speed` C-11..C-14 (forecast, hit date, ledger points, honest zero);
  `parthenon-live` P-25..P-29 (command deck, mobile Parthenon, warden route,
  forecast chart, Nakkas twin).
- Full battery: **170 PASS / 0 FAIL / 1 declared skip of 171**.

#### Honest limits

- The warden runs while the app is open; a detached walk keeps its own
  overnight recovery while the app is closed.
- The forecast is a linear estimate from the local ledger; historical null
  usage is not backfilled and the console can disagree.
- The decision box is one per campaign/interruption, never an automatic model
  prompt.

## [v0.0.88] — 2026-11-07

### The campaign that finishes: generations, Atlas recovery, one health line

#### A plan is a generation, not a mutable file

- **The AIME 07/11 specimen:** `dispatch-plan.json` went 79 → 67 → 72 → 75 → 76
  → 27 → 35 hops while walks were running. A walk held a 21-hop snapshot, the
  log said `5/21`, and the next resume read a 35-hop plan with 61 completed ids
  from older generations. The user could never know where the campaign stood.
- Every plan now carries `generation`, `createdAt`, `parentGeneration` and a
  sha256 **definition hash per hop**. A completed id survives a generation
  change only when its prompt/command/verify/artifacts/deps are byte-identical;
  a changed definition is re-run and the log says so.
- The live walk **freezes** its snapshot in `.olympus-plan-frozen.json`. A
  planner rewrite while a walk is live (or parked) is staged as
  `dispatch-plan.next.json` and the live file is restored; the next generation
  applies only at a hop boundary (`POST /api/olympus/walk/plan`). The Parthenon
  shows `apply +N` when a next generation is waiting.
- `GET /api/olympus/walk/plan` exposes the generation and the diff; apply is
  refused (409) while a walk is live.

#### Atlas acts, then the walk resumes

- **The Atlas verdict is deterministic and instant.** v0.0.87's verdict was a
  full hop dispatch raced against 120s; in a heavy campaign it always lost
  (`Atlas verdict skipped`) and the dispatcher kept running in the background
  (a leak). The post-run now uses `patrolLane` (0 tokens), writes
  `.olympus-atlas-verdict.md`, and sends the finding; deep think is opt-in
  (`OLYMPUS_ATLAS_DEEP=1`) and never blocks the summary.
- **The blind auto-resume is gone.** The recovery policy decides per park:
  - `tool-budget` → hop override (budget 24 + “batch tools, write the artifact
    first”), retry once;
  - `timeout`/`transport` → lane quarantine + next healthy lane;
  - `verify-failed` → targeted fix directive naming the failing check;
  - `script` → retry once with the trace;
  - `provider`/`auth`/`no-route` → STOP and ask the user;
  - `unknown` → STOP with the evidence.
  Max 2 recoveries per hop and 6 per campaign; the ledger is
  `.olympus-recovery.jsonl` and the override is
  `.olympus-hop-overrides.json` (no plan rewrite). The walk resumes
  automatically after a recovery, and a stop publishes `Atlas needs the user`.
- The **tool budget defaults to 20** (was 14), per-hop `toolBudget` and the
  override are honored; the prompt states the number. The AIME tool-budget
  park class was the dominant failure in the 07/11 logs.

#### Apollo sees the campaign and steers instead of rewriting

- Every turn prepends a **CAMPAIGN CONTEXT** block: project, generation,
  per-generation progress, walk state, park, Atlas verdict, last recovery, and
  any staged next generation.
- It carries the **STEERING LAW**: while RUNNING/PARKED, do not write
  `dispatch-plan.json`, do not add/remove hops; steer a hop via
  `.olympus-hop-overrides.json` or write `dispatch-plan.next.json` for a
  boundary. The follow-up “corrija o parked e reinicie” no longer becomes a
  bigger plan.

#### One health line

- `campaign-health.ts` returns `HEALTHY | DEGRADED | BLOCKED | NEEDS-YOU |
  PAUSED | DONE` with the reasons, generation, per-generation X/Y, running,
  parks, dead lanes, staged diff and ETA. It rides `run-state` and the tasks
  sheet; the Parthenon header has the chip and the phone shows the line.
- The Parthenon shows the Atlas patrol (`1 parked · replan → lane`, ask Atlas)
  and the `apply +N` staged-plan control.

#### Warm hop tokens and the cost truth

- The warm transport now reads session totals from the **global** OpenCode DB
  as well as the hop-data DB; the 59.6% null-token class gets a measured value
  where the session exists. When it truly cannot, telemetry records
  `nullReason: warm-session-no-usage` (never a silent gap).

#### Tests, CI and the two stale pages

- The public hermetic core grows to **23 suites** in the core CI, including
  `plan-recovery`, `campaign-smoke`, `concurrency`, `build-packs`,
  `demigod-archive`, `atlas-patrol`, `cost-speed`, `apollo-narrative`,
  `parthenon-live`, `hop-failure-class`, `builds-check`, `build-execution`,
  `bench-hops`, `sync-map-scope`, `mobile-companion`, `companion-apps`.
- `docs-check` now covers **V1-READINESS** and the README Testing numbers
  (derived from `public/stable.json`); the V1 header and the Testing count are
  current, not three releases behind.

#### Builds: the next wave and packs

- **8 new builds** (68 curated): creative-3d, gen-art-pipeline, game-prototype,
  audio-lane, pentest-build, supply-chain-gate, k8s-terraform, homelab-ops —
  all with real gates; `builds:check` resolves 68/68.
- **Build packs v0 (#344):** export a build set as a digest-signed JSON,
  import with a deterministic ToxicSkills-style scan (prompt injection,
  credential exfiltration, pipe-to-shell, command injection, secrets, opaque
  blobs). A high finding blocks unless the caller explicitly accepts the risk.
  API: `/api/olympus/design-builds/pack`.

#### The fleet cut (reversible)

- **61 never-used/never-referenced demigods archived**, build-aware: the keep
  set is the union of the census keep, all 58 demigods referenced by the 68
  curated builds, and the active plan. The 122 declared → **61 live demigods**
  (10 gods + 61 = **71 agents**). The prompt files move to
  `_archive/<god>/`, `opencode.json` agents leave, and
  `.opencode/demigods-archive-manifest.json` stores the definition;
  `npx tsx scripts/archive-demigods.mjs --restore` brings them back byte-faithful.
  `AGENTS.md`/README state the new count and the restore.

#### Concurrency: the 3→4 experiment is real

- Default stays **3**; the hard cap is **4**, `OLYMPUS_HOP_CONCURRENCY`
  overrides, and `OLYMPUS_HOP_AIMD=0` pins the width for an A/B. The fixture
  walk (8 hops, 120ms each) measured **317ms at 4 vs 415ms at 3** with peak 4
  vs 3; the paid/plan lane cap remains lane-aware, the free pool cap stays 2.

#### Note-8 harness

- `npm run soak:note8` runs the 100-hop deterministic certification + a soak
  (default 480 min; `--smoke` 2 min) + an explicit `--external <slug>` leg. It
  never invents an external user; a smoke run is labelled SMOKE and the claim
  stays **NOT CLAIMED**. The soak now sends the auth token, so a healthy app
  cannot fail every run-state probe with 401.

#### Verification

- New suites: `plan-recovery` 18, `campaign-smoke` 7, `concurrency` 4,
  `build-packs` 7, `demigod-archive` 8.
- `campaign-smoke` proves the acceptance: 10 hops, one tool-budget park, Atlas
  recovery, resumed walk **10/10, no human**, health `DONE`.
- The note-8 smoke: 100-hop PASS + 2-min soak PASS; claim NOT CLAIMED.
- Full battery: **170 PASS / 0 FAIL / 1 declared skip of 171 suites**.

## [v0.0.87] — 2026-11-07

### Apollo speaks, Atlas thinks, the ledger tells the truth

#### Apollo narrates the wait and names a dead lane

- Every warm turn now emits a 45-second narration line with elapsed time and
  the last tool (`⏳ apollo is working — 96s · last tool: shell · the warm
  session and its context are preserved`). A long tool chain no longer shows a
  silent `thinking (Ns)` and then nothing.
- The preflight probe is evidence, not a footnote: a failed lane is recorded
  in `lane-health.json` with its class, and an auth/no-route lane fails fast
  with the next healthy lane named. A transient 429 keeps the turn alive but
  still suggests the fallback. The old behavior — log a warning and let Apollo
  hang for 180s — is gone.
- The 48 KB reasoning cap, the 26rem thinking box and the 30-min turn ceiling
  from v0.0.86 stay.

#### The cost ledger is truthful, and speed is everywhere

- **The GO ledger reads the hop-data DB's real shape.** It looked for
  `model.providerID` while the walker writes `providerID`/`modelID`, so every
  AIME hop row was skipped. It now reads both shapes, merges the app's
  `_step-finish_` ledger (deduped) and prices with the catalog; the 5h/week/
  month windows finally move with the walk. The console remains authoritative
  and the note says so.
- **The cost screen has a time series.** `/api/olympus/costs` returns hourly
  input/output/request buckets and the last 12 step-finish rows; the dashboard
  renders a bar chart, three honest tips (step/list/invoice, cache hit, tok/s
  labels) and a recent-requests log inside the existing scroll.
- **Measured tok/s in every surface.** `TaskRecord` and `DemigodLive` carry
  `tokensPerSec` (output tokens / wall-clock, settled hops only); the
  Parthenon task rows, the task sheet, the demigod chips, the phone's recent
  list and the briefing line show it. A running hop shows its elapsed time and
  `… tok/s` — never a fabricated rate. `hopSpeed()` returns `null` for a
  zero-duration turn; the UI renders `—`.
- **The Android status strip follows the theme.** The PWA manifest's
  `theme_color` was the gold accent, so a dark theme had a gold system bar; it
  is now the theme background. The accent stays in the icon and in-app chrome.

#### Atlas patrols every park

- A new deterministic patrol (`src/lib/atlas-patrol.ts`) reads the plan, state
  and telemetry, classifies each park (timeout, provider, tool-budget,
  verify-failed, script, unknown), checks the declared artifacts, picks the
  next healthy lane and emits a verdict: `retry`, `replan` or `ask-user`.
- The walker calls it on every park; the finding is appended to
  `.olympus-atlas-patrol.jsonl` and the shared activity feed. The Parthenon
  header shows `Atlas patrol · N parked · verdict → next lane` with **ask
  Atlas**. `GET/POST /api/olympus/atlas/patrol` exposes the scan and opt-in
  `think` (Atlas) / `escalate` (Apollo) model turns — never a hidden LLM turn
  on every park.
- The live AIME resume showed the first classified park
  (`d3-day-all-routes`, `dispatch-failed:timeout`, 20 min) and the next lane
  (`deepseek-v4.1-flash-free`) in the same feed.

#### Late truth fixes
- The cost chart and the recent list use the same `isRealCostRow` predicate as
  the per-god table, so 13M chart tokens can no longer sit next to a 3M table.
- `lane-health.json` honors `OLYMPUS_HOME` like every other home-scoped file;
  the dev lane no longer inherits the stable lane's dead models.
- The preview manager adopts a probe-verified listener; a retried hop clears
  its stale park; a live inFlight outranks a stale park; `campaign_end` is not
  a park.

- A retried hop clears its stale park at launch; a live `inFlight` record
  outranks a stale park in the task sheet and the phone briefing.
- `campaign_end`/unknown walk events are no longer formatted as
  `Hop 'undefined' PARKED (undefined)`.
- A lane is health-checked before the **first** attempt, and a ceiling-kill
  with no provider error quarantines the lane for 10 minutes and tries one
  alternative.
- The preview manager adopts a probe-verified listener (pid cwd === project)
  instead of refusing a healthy preview.

#### Verification

- New suites: `atlas-patrol` 10, `cost-speed` 10, `apollo-narrative` 7.
- Updated: `parthenon-live` 24, `hop-failure-class` 22, `companion-apps` A-33
  (theme color follows bg).
- Full battery must be green before the tag; the release body carries the
  final counts.

## [v0.0.86] — 2026-11-07

### Every god live, every park named

#### The Parthenon is live for all ten gods

- **All ten cards exist from second zero.** `godStates` started as an empty
  Map and only Apollo ever emitted a terminal event, so the panel showed one
  god while nine hops could be running. The terminal now seeds every god idle
  (`idleGodStates()`), and the panel overlays the live tasks API: a running
  hop marks its god `working` even when no terminal frame has arrived, a
  parked hop marks it `blocked`, and a completed count fills the step chip.
- **Every card opens that god's own terminal.** The per-card chat control was
  implicit before; it is now a labelled button on each card, including the
  idle gods.
- **One durable thread per god.** `~/.olympus/god-inbox.json` stores chat
  turns and mark-preview requests; `/api/olympus/god/inbox` serves the last 80
  entries and the modal polls while open. Close it, reopen it, switch device:
  the conversation is still there.
- **A mark now reaches Athena.** The click-to-element route writes the mark
  as `pending` in Athena's inbox, runs her turn in the background, and appends
  the reply (or the failure) to the same thread. The prompt frames the mark as
  a steering adjustment to the work she is already doing. Nothing is spawned
  detached with `stdio: 'ignore'` any more.

#### The turn that no longer dies at 15 minutes

- **The action route ceiling is 30 min** (was 15) and the session default is
  30 min (was 10), both overridable with `OLYMPUS_MAX_RUNTIME_MS`. The hop
  hard cap is 40 min (`OLYMPUS_HOP_HARD_CAP_MS`) because AIME ran a real
  31-minute green hop. A turn that owns an artifact is not a hang.
- **The pre-step reasoning cap is 48 KB** (was 8 KB) and the thinking box is
  26rem tall, auto-scrolls only when the reader is already at the bottom, and
  no longer yanks the viewport while the model streams.
- **A lane that dies mid-hop fails over.** Before every retry the dispatcher
  re-reads lane health; a lane marked dead during the turn hands the class to
  the chain instead of burning another full crescendo. A lane-config change
  while hops are in flight is deferred to the hop boundary — the warm server is
  never killed under a running turn.

#### Parks that name their cause

- **`parked-dispatch-failed` is classified**, never generic: `transport`,
  `tool-budget`, `provider`, `agent-missing`, `model-missing`, `timeout`,
  `script`, `unknown`. The class lands in the park reason
  (`dispatch-failed:transport`), the hop state and the telemetry row — the 75
  AIME rows with an empty error are now diagnosable.
- **A failing script is traced.** `bash -x` runs the command, and the park
  records the first command line plus the stderr tail, so a silent
  `set -euo pipefail` test failure is no longer `script exit 1: `.
- **A partial plan is never called walked.** If hops remain and no park is
  named, the walker parks `blocked-dependencies` (naming the unmet edges) or
  `walk-stopped-early` instead of printing "campaign complete, every wave
  GREEN".
- **A fixed plan clears the stale quarantine.** When `dispatch-plan.json` is
  newer than the hop state, the auto-resume drops the quarantine so a hop
  whose command/prompt was corrected can actually re-run.
- **The dead-model-lane chip is actionable.** `run-state` returns the blocked
  lane names, statuses and retry times; the status chip lists them; Settings →
  LLM Strategy loads the same table (it previously declared the state and
  never fetched it, always saying "all clear") and offers a real **Retry** per
  lane through `POST /api/olympus/lane-health`.

#### Build Hub Phase 0

- **H1** `cache-layer` now belongs to Persephone and `craft-prototype` equips
  Athena's `ui-designer` — no build crosses god ownership.
- **H2** `npm run builds:check` resolves every skill (deep discovery), MCP
  (local + optional) and demigod (leader god), and fails a build whose checks
  are guidance-only. A fixture with a dead ref fails the gate.
- **H3** the skill index uses path-based ids (`superpowers/writing-plans`)
  with a `skill_alias` basename, and the gate rejects two paths sharing one id.
- **H4** the hub badges MCPs whose key is missing (`needs ORIGINKIT_API_KEY`)
  from the merged integration env.
- **H5** the 200 `mx-*` matrix entries left the default shelf: they are
  generated on demand (`?matrix=1`), labelled `generated`, carry no demigods,
  and are never counted as curated builds.
- **H6** `spec-first` + `spec-review` → `spec-lifecycle`; `docs-curation` +
  `doc-truth` → `docs-truth`; `visual-asset` + `illustration-set` →
  `asset-pipeline`; the `brain-backup` build is now `vault-backup`.
- **12 new builds** with real gates: eval harness, RAG pipeline, ETL pipeline,
  browser agent, skill scanner, agent architecture audit (Atlas's first
  build), mobile app, MCP lifecycle, FinOps audit, canary release, learn
  OLYMPUS and artifact suite — 60 curated builds total.
- **The build reaches the dispatch.** A hop's `buildId` (or the best
  god+skill/MCP fit, score ≥ 3) injects `buildPrompt()` into the hop contract,
  records the build on the telemetry row, and appends the outcome to
  `03_Index/arsenal-resonance.jsonl` so the tier can actually learn.

#### The benchmark and the QR

- **`npm run bench:hops -- --lane <project>`** reports rows, completion/park
  shares, p50/p90/max durations, token totals/medians, null-token share, park
  classes, top causes and the last completed hop. `--gate` fails on a >20%
  park share, >40% null tokens, zero completed rows or a recent park with no
  cause. The first AIME run: 345 rows, 258 completed, 87 parked (25.2%),
  61.7% null tokens, p90 27.3 min.
- **One QR for the OLYMPUS app.** The mobile pairing dialog no longer offers a
  separate widget QR; the single code opens `/m`, and the widget opens from
  the app's header.

#### Late-night truth fixes (the live AIME run)

- **The Parthenon names the EXECUTING god.** The walker rebalances an
  overloaded plan in memory (Athena over 40% moves a hop to another god), but
  the plan on disk keeps the declared god: the Parthenon showed
  `f2-flip-fix` under Athena while the walker ran it as Persephone. The task
  sheet and the phone briefing apply the same deterministic `balancePlan()`,
  so the card, the task sheet and the inFlight state agree. The live capture
  `screenshots/29-parthenon-live-086.png` shows Persephone **blocked** on
  f2-flip-fix while Athena works her own hops.
- **Progress counts the plan's hops only.** After a plan rewrite the state
  held 26 stale ids and the chip read 33/27; `run-state` now intersects the
  completed set with the plan's hop ids.
- **A healthy preview is adopted, not refused.** The manager refused a
  listening port it did not spawn ("busy by a process this manager does not
  own"), so the AIME preview served 200 while the panel said down. When the
  listener's `/proc/<pid>/cwd` is the project path, the manager adopts it
  (state `adopted: true`, probe-verified) and stop kills the verified pid
  only — never the app's process group.
- **Live evidence at 2026-11-07 04:20Z:** AIME 10/27 hops, 1 parked
  (`f2-flip-fix`, `dispatch-failed:timeout`, 20.2 min), 2 Athena hops running,
  preview 3038 adopted and 200, walk resumed on v0.0.86. Captures:
  `screenshots/29-parthenon-live-086.png` (all ten gods, Persephone blocked on
  the parked hop, Athena working), `30-build-hub-086.png` (60 curated builds,
  `needs FAL_KEY` badge, generated fallback toggle),
  `31-lane-health-086.png` (two named dead lanes with Retry),
  `32-athena-terminal-086.png` (her durable thread + mark notice),
  `33-olympus-app-qr-086.png` (one QR for the OLYMPUS app).

#### Verification

- `scripts/parthenon-live.test.mjs` — 19 assertions (all gods, overlay,
  per-card chat, durable inbox, mark flow, ceilings, reasoning, lane health).
- `scripts/hop-failure-class.test.mjs` — 20 assertions (classification,
  telemetry cause, script trace, mid-hop failover, config deferral, partial
  plan, quarantine invalidation).
- `scripts/builds-check.test.mjs` — 6 assertions (clean catalogue, cross-god
  failure, dead skill/MCP/demigod, guidance-only gate, npm wiring).
- `scripts/build-execution.test.mjs` — 10 assertions (build resolution,
  schema alias, prompt injection, telemetry, resonance write-back).
- `scripts/bench-hops.test.mjs` — 4 assertions (totals/percentiles, classes,
  gate, null tokens).
- Updated for the new contract: `god-chat`, `hop-deadline`, `hop-runtime`,
  `skill-index-refresh`.

## [v0.0.85] — 2026-11-06

### The Apollo companion — one app family, one briefing, one feed

#### Two installable PWAs with the theme's own icon

- **`/m` is now a real PWA.** The companion had a layout but no manifest; it
  now ships `/m/manifest.webmanifest`, a themed icon and the same install
  prompt as the widget. `/m/widget` gets the same treatment. Both declare
  `scope: /m`, share one icon family and one palette, and start on their own
  surface: the home screen can hold the companion, the live widget, or both.
- **The icon follows the active theme.** The manifest and the mark are
  generated per request from `~/.olympus/theme.json`; `/m/icon/<size>` renders
  the real OLYMPUS mark through sharp, with a maskable variant that respects
  the Android safe zone. The manifest carries a theme hash in the icon URL, so
  a theme change is a new icon URL instead of a stale gold square.
- **One worker, two surfaces.** `public/m-sw.js` (scope `/m`) caches only the
  two navigation shells — never API data, never hashed JS chunks — and
  migrates the v0.0.84 `/widget-sw.js` registration. Tap-to-open notifications
  focus the installed phone surface, never the PC app.
- **Switching is in-app.** The companion header opens the live widget; the
  widget header and footer open the companion. Both sides keep the same token
  in localStorage, so the switch never asks for the QR again.

#### The living briefing (zero tokens)

- **`GET /api/olympus/briefing` is the phone's project document.** It reads
  `dispatch-plan.json`, `.olympus-hop-state.json`, the hop telemetry and the
  project note — never writes, never calls a model. It returns the honest
  percentage, the hops running now, the parked hop and its reason, the recent
  settles, the next hops and the screenshot metadata.
- **The widget renders it as a readable card.** Current, parked, recent and
  next are separate sections; a parked hop has the one-tap `investigate`
  action that queues the investigation to Apollo. Every card has a speaker
  and uses the responsible god's voice (Apollo for the overall summary).
- **The companion answers "brief me" without a model.** "Resumo do projeto",
  "briefing", "me atualiza", "o que está sendo desenvolvido" and their
  translations are recognized only when the request is unambiguous; Apollo
  speaks the summary. A real task ("continue o projeto", "resume the
  campaign", a fix/deploy/build command) still goes to the terminal.
- **A chat that feels alive.** The widget keeps the high-priority terminal
  queue, but "brief me" now answers inline as Apollo and is spoken. Everything
  else still goes to Apollo in the terminal, and the answer appears there.

#### Screenshots the user can critique

- **Real mobile and desktop captures of the live preview.** `POST
  /api/olympus/screenshots` probes the project's own dev-server port first,
  then drives a locally installed Chromium over the DevTools Protocol. Mobile
  is 390×844 at 2×, desktop 1440×900. The images live under
  `~/.olympus/screenshots/<slug>/` with 0600 permissions.
- **No fake frame.** No preview means an explicit 409; no Chromium means an
  honest refusal with `OLYMPUS_CHROME` as the override. The widget shows the
  capture age and a critique box right under the image; the critique goes to
  Apollo with the viewport named.

#### Notifications — the same feed on the PC and the phone

- **The walker now appends hop settled/parked events to the desktop
  notification feed.** The PC center already reads that file; the phone reads
  the same `/api/olympus/notify` (now read-gated). A hop done, a hop parked, a
  design/compact/curate event is one feed, not two systems.
- **The phone raises native OS notifications through the service worker**
  when the PWA is hidden and permission is granted; while visible it shows a
  quiet in-app toast with the responsible god's voice. The sheet explains the
  limit honestly: this works while the PWA process is alive; true background
  push arrives with the native wrapper (v0.1.0).
- **Seven languages** for the companion chrome and the hop notification
  text; the notification provenance carries `hop`, `god`, `slug` and `status`
  so the phone can name the work instead of saying "something changed".

#### Theme remote and a dev lane that does not touch stable

- **The widget is a theme remote.** One tap cycles the preset, applies it to
  the phone immediately and writes the same store the PC and the companion
  watch. The theme choice changes the other sessions, not just the current one.
- **`OLYMPUS_HOME` and `OLYMPUS_PORT` are honored** by auth, the project
  registry, the vault root, run-state, the mobile tunnel and Electron, so a dev
  build runs on 3747 with its own store/vault while the stable app stays on
  3737. The tunnel now points at the active PORT, never a hardcoded 3737. On a
  memory-tight host, `OLYMPUS_BUILD_CPUS=1` lowers the Next build workers and
  `OLYMPUS_MEMORY_FLOOR_MB` lowers the dev-server admission floor for the
  battery/CI runner; both defaults keep the production guard (the SIGSEGV and
  low-RAM escape hatches).
- **The native Samsung/home-screen widget is a v0.1.0 priority**, with the
  PWA limitation named in `ROADMAP.md`: a PWA can install an app icon, not an
  OS home-screen widget. The plan is a thin Capacitor/TWA wrapper with Glance
  (Android/Samsung) and WidgetKit (iOS), reusing these same surfaces.

#### The queue that works while OLYMPUS hibernates (backported to v0.0.84)

- **`investigar` no longer waits for the window to wake.** A server-side drain
  runs while the hibernation marker is active: it claims phone items, pins the
  active project, calls the normal action route on the warm session, marks the
  item sent and publishes the answer to the shared notification feed. A failed
  dispatch returns to `queued` with a two-minute backoff; while awake the
  terminal renderer remains the only sender. Pinned by
  `scripts/prompt-queue-hibernate.test.mjs`.

#### A context reset never forks a project (backported to v0.0.84)

- **The compaction handoff stays in the active lane.** The reset prompt now
  carries `[OLYMPUS-PROJECT <slug>]`, and the intake recognizes that pin (and
  the older `[OLYMPUS HANDOFF]` marker) before any fuzzy classification. A
  parked-hop/campaign question inherits the active project too; a real new
  request still creates one. The 18:54 `olympus-handoff-context-window`
  specimen is pinned by `scripts/handoff-continuity.test.mjs`.

#### The Sync Map is the app's ledger, not every OpenCode session

- **The operator conversation and the walker's hop prompts no longer appear
  as Apollo project turns.** The Atlas `chat.message` hook was unscoped: it
  recorded every prompt in the shared `~/.olympus/sync-map.json` (657 entries,
  0 with the app marker at the specimen). The hook now ingests only sessions
  mapped in `opencode-sessions.json` (or an explicit `[OLYMPUS-SESSION]`
  marker), skips `[HOP CONTRACT]` and internal strategy/verdict prompts,
  stamps `meta.app`, and scopes `session.idle` finalization to its own session.
- **The read path has an app default and an audit view.** `/api/olympus/sync-map`
  defaults to `scope=app` (mapped app sessions + dispatches); `scope=all` shows
  the historical/operator rows. The panel has an `app`/`all` toggle and shows
  the filtered vs total count. The hash-chained ledger is untouched.
- Pinned by `scripts/sync-map-scope.test.mjs` (17 assertions); the new-session
  handoff also carries the session marker.

#### Verification

- New `scripts/companion-apps.test.mjs`: **38 assertions** covering the two
  manifests, themed icons, one worker, the briefing function, the intent
  parser, the seven locales, the notification feed, the capture route and the
  native-widget plan. Live dev probe: manifest, PNG icons, briefing and a
  phone notification exercised on `:3747` with an isolated vault.
- **Full battery: 156 PASS / 0 FAIL / 1 declared skip (157 suites).** The
  host shares RAM with the live AIME preview, so the full local suite was run
  with `OLYMPUS_MEMORY_FLOOR_MB=400`; the production guard still defaults to
  1200 MB. Captures: `screenshots/24-companion.png`,
  `screenshots/25-widget-briefing.png`, plus the real AIME run
  `screenshots/26-aime-companion.png`, `screenshots/27-aime-widget.png` and
  the app-scoped ledger `screenshots/28-sync-map-app.png` (30 app entries /
  660 total, operator conversation hidden).

## [v0.0.84] — 2026-11-05

### Hotfix (2026-11-06) — a context reset stays in the active project

- **The compaction handoff no longer mints a project.** The reset prompt now
  carries `[OLYMPUS-PROJECT <slug>]`; the intake recognizes it (and the older
  `[OLYMPUS HANDOFF]` marker) before any fuzzy classification and routes to the
  active project. The 18:54 specimen — `olympus-handoff-context-window` created
  while AIME was active — is pinned by `scripts/handoff-continuity.test.mjs`.
- **A parked-hop question inherits the active lane.** "O hop X está parked.
  Investigue…" and campaign/status questions no longer create
  `hop-…-est-parked` projects; a real new request still creates a project.
- **A short follow-up also inherits the lane.** A ~300-char design critique
  (`background-escolhido-para-padr`) had minted a project and stolen the active
  pointer; short instructions now inherit the active project unless they
  explicitly ask to create/build a new one (`create`, `crie`, `novo projeto`,
  `do zero`). The New Project button remains the explicit fork.
- The bogus workspaces created by the bug were moved to
  `~/.olympus/workspaces/_archive/2026-11-06-broken/` (recoverable, not deleted).

### Hotfix (2026-11-06) — the phone queue drains while OLYMPUS hibernates

- **`investigar` works with the window gone.** The only queue drainer lived in
  the terminal renderer, and hibernate destroys that renderer; the phone item
  waited until the user woke OLYMPUS. A server-side drain now runs while
  `~/.olympus/hibernation.json` is active: it claims the phone item
  (`queued → sending`), pins the active project, calls the normal action route
  on the warm session, marks it sent, and writes the answer to the shared
  notification feed. A failed dispatch returns to `queued` with a 2-minute
  backoff. While awake, the terminal renderer remains the only sender (no
  duplicates). Pinned by `scripts/prompt-queue-hibernate.test.mjs`.


### Edit — the park that survives a resume, and a model-free resume

#### The park that survives a resume

- **A machine resume no longer re-runs the hops that just parked.** The
  quarantine was written to disk but every walk rebuilt the set **empty**, so
  the AIME overnight auto-resume at 06:51 re-ran three `dispatch-failed` hops
  (34–40 min each) from scratch instead of walking the ready work. The walker
  now loads `quarantined` when `keepQuarantine` is set: the overnight
  auto-resume and the boot orphan pickup pass it; a human start does not, so
  the explicit retry still retries (the docs' contract). The overnight
  auto-resume adds `retryParkedHop`: it gives ONLY the most recently parked
  hop one bounded retry, so a transient park can still complete the night
  while the older quarantined hops stay skipped.
- **A park is truth on disk from second zero.** The initial state write
  nulled `parked`, so a walk killed before its first completion erased the
  reason. The observed specimen: AIME `cmp_mw4m8xqxttt16u` at **55/78**,
  `parked: null`, no in-flight, no walker process — a silent stop. The prior
  park now survives the initial write until the parked hop is re-run and
  passes, or a new park replaces it.
- **The parked hop clears the park only by its own success:** `parkedHop` is
  initialized from the state and cleared when that hop completes.

#### The resume that does not need a model

- **A bare resume command starts the detached walk without an LLM turn.**
  "Continue o projeto aime" / "resume the project aime" used to be classified
  as planning and dispatched to Apollo; when the provider returned 429 and the
  lane stalled, the turn never completed and the walk was never resumed — the
  user could not resume from the phone or the PC. `parseResumeIntent` now
  recognizes **only** an unambiguous resume command (extra instructions still
  go to Apollo) and the action route starts the supervisor directly: zero
  tokens, no provider dependency. It also clears the action-route user lease
  so the resumed walker is not held by the 90 s "human is driving" window.

#### Terminal: no duplicate answer, clear view, copy the worklog

- **The same answer rendered twice.** The v2 final readback re-emits the whole
  assistant text under a new part id, so the terminal printed it a second time
  (the 13:06 specimen). A per-turn set of normalized long texts suppresses the
  replay; short chunks and real repeats under 80 chars still pass.
- **Clear view, not clear context.** A cosmetic button empties the visible
  transcript; it does not rotate `conversationId`, abort the run, restart the
  warm server, or touch the model context. The stored transcript is preserved
  (the persistence effect is suppressed for that update).
- **Copy worklog.** A header button copies the durable transcript — user
  turns, god responses, tool frames, system lines — with a Check confirmation
  and a textarea fallback when the Clipboard API is unavailable.

#### Stability: the phone prompt, the warm server, and hibernate

- **Phone prompt delivery is retried once.** A hibernate/wake can overlap the
  phone's POST with a Next restart; a transient 5xx/network failure now waits
  1.5s and retries before surfacing an error. The composer already sends the
  callback `text`, not stale component state.
- **The watchdog no longer respawns a live/compiling Next.** It probes the
  port first, treats an answering server as alive even when the health route is
  slow under a walk, and only respawns a dead process or one silent for 60s.
  This kills the `EADDRINUSE` → kill → reload loop seen during wake.
- **Lane config is keyed by the ROOT hash.** The old refresh rewrote
  `opencode.json` on every hop because the lane always differs by its `-hop`
  agents and MCP manifest; the warm server then respawned mid-hop. The root
  content hash is the truth: copy only when the root changed.
- **The resume ACK does not wait on the spawn.** The action route flushes the
  `action_start` / "starting the detached walker" events before it spawns; a
  loaded host can no longer make the phone wait 60s for a resume that already
  happened. Hop processes run at `nice 10`, so the Next UI and phone APIs stay
  responsive while agents/eslint/builds run.
- **A finished walk with a parked hop resumes on boot** when the user's
  hibernate plan says `autoResume`: it retries only the last park, bounded,
  and keeps the older quarantine. A lane lock that is alive now refuses a
  duplicate start before spawning, so a resume prompt can never overwrite the
  real supervisor state with `failed`.
- **Close means hibernate.** X now opens the live HUD instead of a full
  teardown; Quit stays explicit in the tray. The stale GPU fallback marker is
  cleared so the renderer starts on hardware acceleration (60 FPS) and only
  falls back after real GPU crashes.

#### The live phone widget + hibernation HUD

- **`/m/widget` is the full-screen live widget**: campaign progress, in-flight
  hop, parked reason + one-tap `investigar`, GO Plus 5h/week/month bars,
  step/list/invoice, and a **terminal queue** that sends small questions at
  high priority (`source: phone`). It polls every 5s while visible and never
  exposes the vault; there is deliberately **no link to the full OLYMPUS
  screen**.
- **Install it from a QR.** The desktop pairing dialog has a `widget` tab
  (default) and a `companion` tab. The widget QR is generated with the active
  theme — paper field + deep theme-accent bronze, theme name in the frame —
  and prefers the **HTTPS mobile tunnel** so the phone can install it as a
  PWA. The token persists on first scan, so the installed `start_url`
  (`/m/widget`) keeps its session.
- It ships `manifest-widget.webmanifest`, a service worker and 192/512 icons;
  the dialog says when the QR is only a LAN shortcut (start the HTTPS tunnel
  to install).
- **Hibernation opens the widget as a themed HUD window**, not a native toast
  and not the full app: the campaign stays alive, the renderer is destroyed,
  and the user can check progress/spend/hops and queue a question on the PC
  without waking OLYMPUS. The tray has `Live status HUD` / `Hide HUD`; Escape
  hides it.
- Captures: `screenshots/21-mobile-widget.png`,
  `screenshots/22-hibernate-widget.png`, `screenshots/23-widget-chat.png`.

#### Verification (edit)

- `hop-runtime.test.mjs`: five new Q assertions — the first walk parks and
  quarantines; a machine resume never re-runs the quarantined hop; the park
  survives the machine resume (result **and** state); the initial write keeps
  the park while the walk is live; the human resume retries and clears it.
- `overnight-queue.test.mjs` S4c and `planner-patience` (25) pin the
  retry-only-the-last-park and the durable initial state.
- `context-handoff.test.mjs`: 21 PASS (the six R assertions cover the parse
  accept/reject set, the action-route short-circuit, and the lease handback).
- `tsc --noEmit` PASS; `hop-deadline`, `hop-agent`, `hop-script`,
  `walk-lock` and `hop-transport` PASS.


### The animated preview, the real share, and mark on the phone

- **Root cause of the static AIME preview:** the AIME `next.config.ts` only
  allowed `127.0.0.1`/`localhost` in `allowedDevOrigins`. Next 16 gates the
  dev `/_next/*` debug/HMR channel by Origin; the tunnel host was rejected,
  the RSC/debug streams never closed, `hydrateRoot` was never called, and the
  page rendered **server-only** (static, no animations, no console error).
  The config now allows `*.trycloudflare.com` / `**.trycloudflare.com`; the
  public trycloudflare tunnel hydrates and animates (measured: client opacity
  changing 0.326→0.279 over 1.2s, 153 animated elements).
- **Share means the real app, not the HTML-rewriting proxy.** The share POST
  now starts/reuses the **preview tunnel** and returns the direct HTTPS app
  URL (`mode: live-tunnel`); the old `/share/preview/<token>` remains a
  read-only proxy fallback. Revoking a share also stops the tunnel. The link
  never carries the OLYMPUS session or vault — only the project preview port.
- **Mark on the phone.** The OLYMPUS user's `/m` preview now opens an
  in-app sheet with the **animated app** in an iframe, a `mark` crosshair,
  the tapped coordinates, an instruction, and `enviar` → the existing
  `/api/olympus/athena/edit` lane. The public share has no mark; only the
  OLYMPUS session can dispatch an edit. The iframe stays interactive when
  mark is off.
- **Honest caveat:** the AIME app still logs a hydration mismatch (server vs
  client HTML); the client regenerates the tree, so the animations run, but
  the app has a real hydration difference to fix in the project. The AIME
  walk reached **48/67**; `v5g3-mobile-gate` remains the retried/parked hop.

### A full context window becomes a handoff, not amnesia

- **The one-click box.** When the measured window reaches **95%**, the
  indicator offers (once per session) a clean continuation: Apollo writes a
  compact brief to `~/.olympus/handoffs/<stamp>-<conversation>.md` (0600,
  capped at 16k chars), the warm server restarts with an empty window, and
  the terminal sends ONE short pointer prompt — the file path — then continues
  the same task. The old transcript is not re-injected; the full text stays on
  disk. `Start empty` remains available, secondary.
- **Why a file and not a summary in the prompt:** the summary-in-prompt path
  measured 53% → 82% on the first message of the "fresh" session. A file costs
  zero context until Apollo reads it and keeps the claim checkable.

### Per-model caps and the strict cost gate

- **#277 closed.** `cost-caps.json` accepts `models: { "<id>": { fiveHourUsd,
  weeklyUsd, monthlyUsd, ...Tokens } }`; the brake evaluates each model's
  bucket against the ledger rows for that model (suffix match handles
  `opencode-go/qwen3.7-plus`), and the verdict names the model.
- **#279 closed as the gate.** `npm run cost:audit:gate` runs the audit with
  `--strict`; it exits non-zero on null-token hops or unmatched sessions. At
  this release it honestly fails on 40 null-token hops and 2 unmatched AIME
  sessions — the debt is named, not hidden.

### The left column is alive on both screens

- The PC creative's left-column hop rows are now buttons that open the same
  `TaskSheetModal` as the phone; the phone's cost/details sheet (campaign +
  24h spend) carries the same clickable in-flight chips and parked-hop link.
  A hop is never a dead label on either surface.

### CI and security

- **CI root cause:** the broad `*token*` ignore rule also hid
  `src/lib/token-speed.ts`; every fresh checkout failed `tsc` with TS2307 in
  three routes. The file is tracked now and the ignore has an explicit
  negation — `core`, `Release` and `Eval` all reach the same clean tree.
- **The two Dependabot alerts (#107/#108):** `minimatch` 10.x is vulnerable
  to a globparts amplification DoS (GHSA-g3hv-75wg-m249, patched 11.0.1).
  The root and the VSCode extension override `minimatch` to **11.0.5**; the
  extension's `@vscode/vsce` moves to 4.1.0. Root `npm audit` no longer
  reports a high/critical finding; the extension reports zero.

### Verification

- Battery: **153 PASS / 0 FAIL / 1 declared skip (154 suites)** — the new
  `context-handoff` suite is 15/15 and `cost-caps` is 14/14.
- Build + standalone verify: **PASS** (`next build --webpack`, ws tracing,
  BUILD_ID and boot gate).
- The AIME public link is 200 and animates; the phone preview sheet loads it
  and the mark pins at the tapped coordinates (203,272 in the capture).

### Honest limits

- The direct share is an unguessable **quick tunnel**, not a token-gated
  request; revoke kills the tunnel, and a named tunnel is the stable path.
- The AIME unit suite debt and the mobile gate still need their own repair.
- The handoff is only as good as the compact brief; it carries the last
  meaningful messages, not the full history. Apollo may still ask for a file
  the brief does not mention — it can read the project from disk.
- The AIME walk was at 46/64 with `v5g4`/`v5g5` in flight at this reading;
  the parked `v5g3` gate is a project failure, not a preview/share failure.

## [v0.0.83] — 2026-11-05

### Speed is measured, and the user lane wins

- **The studio god can measure now.** `studio/converse` receives the local
  ledger's measured numbers (last turn, p50 by model, hop wall-clock p50) and
  the sharing truth: the GO plan's per-model buckets are **workspace-wide**,
  not per API key. The god cites numbers instead of saying "I cannot measure".
- **Bounded studio sessions.** The studio thread key rotates per god/project/
  hour (`studio-<god>-<project>-<YYYY-MM-DD-HH>`), so a long chat cannot turn
  every answer into a huge-prefix prefill. The UI history stays.
- **Agent-scoped speed chip.** `/api/olympus/token-speed?agent=<god>` filters
  the ledger to the selected god; the mobile chip says `apollo last turn`, not
  an unrelated campaign lane.
- **The user lane holds new hops.** A chat, mark, voice idea or queued prompt
  writes a bounded lease (`~/.olympus/user-activity.json`); the walker waits
  before launching a NEW hop (the in-flight one finishes) so the human's turn
  is not competing with the campaign for the same provider. The lease expires
  on its own (max 5 min).

### Mobile creative

- **Apollo-only microphone.** The creative ring is a hold-to-talk button only
  when Apollo (the mandante) is selected; the transcript is queued **HIGH**
  for the terminal, so Apollo answers in the campaign conversation/planning,
  not in a read-only side chat. Other gods have no mic.
- **PC visual language on the phone.** `MobileAmbient` adds the particle field
  to the studio (44 particles, DPR capped, no link pass), respects reduced
  motion and hides entirely in performance mode. The "Febo, o Lúcido" epithet
  line is gone.
- **All themes, including whites.** The details sheet now lists every theme
  preset (Parchment, Eclipse, Mist, Blossom, Sand, Mint + the dark families)
  instead of the first six.
- **Performance mode on the phone.** A dedicated toggle writes
  `data-performance="low"`, and `MobileAmbient` reacts live (no reload).
- **Audio proof on enable.** Turning the voice on speaks a short sample; the
  browser SpeechSynthesis remains the fallback when edge-tts is unavailable.
- **Hops are visibly clickable.** The in-flight chips carry a pointer/tooltip
  and open the TaskSheet.

### The Cost panel

- The GO Plus bar is now in the **Cost** panel (PC) as well as the creative
  and the phone, so the limit/usage is visible where the cost is read.

### Verification

- Battery: **152 PASS / 0 FAIL / 1 declared skip (153 suites)**.

### Honest limits

- **No automatic DAG pruning yet.** The 40-hop/38 example is the next slice:
  a hop must be able to emit `plan-prune.json` and the walker must cascade the
  skip with evidence. Planned for v0.0.84, not claimed here.
- The measured p50 is generation speed, not TTFT; a huge cached prefix can
  still delay the first token. The studio session rotation reduces that, but
  it does not make the provider faster.
- The auto-drain of high-priority queue items runs on the desktop terminal;
  the phone can see/send but does not auto-drain.
- AIME remains parked at `v5g-mobile-gate` (43/53, 6.6 < 7).

## [v0.0.82] — 2026-11-05

### The markview bridge

- **USE stages, QUEUE works.** In the References markview, `usar` now puts the
  reference into the terminal/creative **composer** (via the
  `olympus:reference-use` event) and keeps the style-board behavior. `enviar
  para a fila` posts to the **shared prompt queue** (`source: markview`,
  `priority: high`) with the reference metadata, not only to the design board.
- **The queue is visible where the work happens:** the terminal shows
  `high`, `ref: <name>`, `MARKVIEW` and the text; the mobile creative queue
  shows the same. High-priority items are **auto-drained** by the terminal
  when it is idle (700 ms), so a markview send is worked without another
  click. Normal/low items still wait for the explicit send.
- **Shortcut:** with a reference open, **⌘/Ctrl+Enter** queues it immediately.
- The prompt queue is ordered high → normal → low; duplicates return 409
  (“already queued”), and the reference survives the JSON round-trip.

### The two dead clicks

- The project switcher dropdown and the notification panel were children of
  the **status bar with `overflow-hidden`**: they opened in the DOM but were
  clipped, so the UI looked dead. Both are now **portals** to `document.body`
  at `z-[220]`, above the creative studio. The profile card moved from
  `z-[140]` to `z-[220]` for the same reason. Outside-click handling includes
  the portal so a row click is not swallowed.
- The project profile now opens with its **identity immediately** (name,
  description, stack) while the bounded scan runs; the scan is capped at
  2,200 entries / 700 stats and cached for 20 s. Measured on AIME: **1.2 s**
  first (dev compile included), **0.02 s** cached — instead of a 4 s
  synchronous scan that blocked the Next server (and made the notification
  bell/API feel frozen too).

### Verification

- `prompt-queue.test.mjs` 14/14 (priority order, reference persistence,
  dedupe, sent, project isolation, the bridge/shortcut/auto-drain static
  contracts).
- Portal probes: project menu fixed at `z 220` under the status bar;
  notification panel fixed at `z 220`; profile card opens with the AIME
  description and 16 stacks.
- Battery: **151 PASS / 0 FAIL / 1 declared skip (152 suites)**.

### Honest limits

- AIME remains **parked at `v5g-mobile-gate`** (43/53, design review 6.6 < 7:
  scrollLife/phoneSpeed). The walker refused a sub-7 gate; the mobile fix and
  the unit/E2E test-repair are still required.
- The markview queue is worked by the terminal/creative worker; the mobile can
  see and send it, but the auto-drain runs on the desktop terminal.
- The AIME public quick-tunnel URL (`reuters-…`) is preserved by the detached
  tunnel state; it is still ephemeral — a named tunnel is the stable path.
- Windows/macOS installers and the ≤220 MB AppImage remain the v0.1.0 plan
  (the living guide).

## [v0.0.81] — 2026-11-04

### The fix pass (re-release, 2026-11-05)

- **Notifications are doors again:** a native click restores the hibernated
  window and opens the notification center; the themed in-app toast is
  clickable too.
- **Mobile:** `/m/studio` has **no microphone** (chat + project + hops +
  share); the resume-walk button only appears when the lane is idle; state
  fetches are bounded by `mobileFetch` (a stalled poll can no longer look
  like a frozen app).
- **Restarts ask, they do not silently continue:** the supervisor defaults
  to `autoResume: false`; the AIME lane's flag was flipped in place.
- **Voices stop reading logs:** `toNarration` drops JSON, stack frames,
  shell lines, paths and tables; a log-only turn is silent (204), an answer
  passes through.
- **AIME profile + alignment:** the profile degrades instead of 500 on a
  non-git lane; alignment is mode-aware (`new`/`continue`/`refactor`), so a
  running project is judged on progress/next/invariants/acceptance/evidence,
  not on a missing audience sentence.
- **GO Plus instrument:** per-model 5h/weekly/monthly consumption from the
  local OpenCode ledger × the public Go catalog, calibrated to the console
  (5h 20% / week 8% / month 4% specimen); the console remains authoritative.
- **Settings stable plug:** the running version, the stable version and its
  test evidence, and the channel. `scripts/mark-stable.mjs` writes
  `public/stable.json` **only** on a green battery; development versions are
  selectable only when stable is disabled.
- **Measured tok/s:** turn (`created→streamed`), hop (wall-clock, includes
  tools), per-god/strategy averages; "—" when unverifiable.
- **Hibernate transition:** hide first, destroy on the next tick — the Linux
  compositor no longer paints "application is not responding" during the
  destroy.

### The public core

- **Ten pure suites are published** (no vault, no credentials): cost-caps,
  docs-check, terminal-paste, preview-share, alignment-preview, i18n-audit,
  theme-gallery, god-chat, brain-live, cost-window. `.gitignore` un-ignores
  exactly these; `.github/workflows/core.yml` runs `tsc` + lint + the ten
  suites on a clean clone.
- Verified from a **fresh clone** with a linked `node_modules`: **10/10 exit 0**.

### The measured frames

- `npm run fps:probe` loads four surfaces in headless Chromium and counts rAF
  for 5s each. Measured (software renderer — a lower bound):

  | surface | p50 | p95 |
  |---|---:|---:|
  | brain + terminal | 60 | 61 |
  | creative studio (full) | 28 | 31 |
  | creative (performance mode) | **61** | 61 |
  | mobile creative | 60 | 61 |
  | mobile /m | 60 | 61 |

  The creative studio's full particle field is the only surface below 58 in
  software; the existing **performance mode** takes it to 61. The number is
  reported, not hidden.

### Hygiene and security

- `npm run repo:privacy`: **clean** (1,893 tracked files; private roots
  ignored). `.gitignore` now un-ignores the public suites and the share route's
  `[token]` segment (a broad `*token*` rule was hiding it from git).
- `npm audit`: **39 moderate, 0 high, 0 critical**; the open Dependabot alerts
  are the minimatch ReDoS through dev tooling and the VS Code extension. The
  paths and the exposure are documented in `SECURITY.md`; a lockfile-wide
  upgrade is v0.0.82.

### The checkpoint (honest)

- Cost measured ✅ · public tests ✅ · FPS probe ✅ · docs coherent ✅ ·
  supervisor ✅ · the pruning **census** ✅ but the **cut was not executed** ❌ ·
  one external user ❌ · AIME 23/34 (the maintainer's run, read-only).
- Therefore the checkpoint is **7.x**, not 8.0 — the v3 rubric requires the
  pruning, the public tests and an external user; two of the three are here.

### Distribution

- AppImage v0.0.81 attached; the installed launcher
  (`~/.local/bin/olympus-desktop` → `olympus dev` in the repo) runs this tree.

## [v0.0.80] — 2026-11-04

### The alignment meter

- `src/lib/alignment.ts` turns "is the project clear?" into five explainable
  signals — **goal, audience, stack, style, plan** — 20 points each, with the
  evidence that earned each one. `GET /api/olympus/project/alignment` returns
  the score and what is missing; the creative studio shows the bar with the
  per-signal evidence in the tooltip.
- At **70+** the preview button unlocks; below it, the bar names exactly what
  is missing. No automatic spend.

### The fast preview

- `POST /api/olympus/preview/generate`: **one bounded Athena turn** returns
  `{html, css}`; the route writes a single static page to
  **`~/.olympus/previews/<slug>/`** — never into the project, so a read-only
  lane is never touched — and starts a tiny detached static host
  (`scripts/preview-server.mjs`) on a free localhost port.
- The page is a real skeleton (hero, sections, footer), OLYMPUS palette,
  responsive 320px→desktop, semantic HTML, skip link, no external assets.
- The bar shows **open** and **copy** once the preview exists; the state is
  re-read on reload.

### Evidence

- `alignment-preview.test.mjs` 11/11: the complete brief scores 100 and is
  ready; the empty one names the missing signals; the answer parses through
  fences; garbage is refused; the page is written under the app home (the lane
  is untouched); the static host serves it; the URL is readable from state.
- `tsc` + eslint clean; production build + standalone verify PASS.
- Battery: see the release body.

### Honest limits

- **The generated page is a skeleton, not the final product**; the style PDF
  and the per-change regeneration are the next slice.
- **The route was not exercised with a live LLM turn in this release** — its
  parts are tested (god-run is live-tested by the god chat; parse/write/serve
  by the suite); the first real generation is the maintainer's click.
- **The share link points at the project's running preview**, not the
  generated one yet (the generated port is stored and can be shared next).
## [v0.0.79] — 2026-11-04

### Share the preview, safely

- The Live Preview toolbar gains **Share**: a scoped, expiring, revocable link
  to ONE preview. The token is 32 random bytes, stored hashed at rest
  (`~/.olympus/preview-shares.json`, 0600); expiry 1h–30d (default 24h).
- `GET /share/preview/<token>/…` reverse-proxies the preview and rewrites
  root-relative URLs into the share prefix; redirects stay inside it; the
  response is `noindex`, `no-referrer`, `no-store`. The recipient never
  reaches the OLYMPUS session.
- The popover offers copy, **WhatsApp**, **Telegram** and revoke, with the
  expiry shown.

### Review fixes

- The status bar no longer overlaps at 1600px (left group clips; agents and
  cost detail appear at ≥1680px).
- The README support buttons sit in a table with an empty 16px spacer cell —
  no character, no stray underline.
- A discreet coffee in the status bar opens the Ko-fi/PIX popover.

### Evidence

- `preview-share.test.mjs` 11/11 (token, hash-at-rest, resolve, wrong token,
  expiry, revoke, list, URL rewrite, absolute URLs).
- Live proxy proof: an upstream HTML came back rewritten and its asset served
  inside the prefix.
- `tsc` + eslint clean; production build + standalone verify PASS.
- Battery: see the release body.

## [v0.0.78] — 2026-11-04

### The voice ladder, probed

- `src/lib/voice-engines.ts` probes **Chatterbox Multilingual V3** (MIT, 23+
  languages, cloning, emotion) on `:4123`, **Kokoro 82M** (Apache-2.0, CPU) and
  **edge-tts** (the zero-install default), and reports `available`, `detail`,
  `setup` and `preferred` in `/api/olympus/voice/status`. A probe answers only
  when the engine answers.
- the living guide documents the ladder, the licenses (XTTS v2 rejected as
  non-commercial), the per-god pitch/rate profiles, and the exact Chatterbox
  sidecar setup — including the language-metadata rule that keeps the voice
  correct in Portuguese.

### The phone is a companion, not a second boss

- `/m` can **queue** a typed prompt for the terminal (source `phone`) and
  **resume a parked/interrupted campaign** through the detached supervisor.
- The terminal's queue banner now shows every queued item with its source
  (`creative` / `phone` / `terminal`), not only the creative ones.

### A discreet coffee in the status bar

- A small cup opens a two-link popover (Ko-fi and PIX) and closes on click
  outside/Escape. It never interrupts, never nags and never appears mid-task —
  the user is king.

### The suspend contract, proven

- `npm run suspend:drill` runs a detached script hop with 1.5s timers, writes
  the suspend marker mid-hop, resumes it, and asserts the hop still completes
  with its artifact — no park. **PASS.**
- This is a simulation of the marker (a real OS suspend cannot be automated on
  a machine in use); the contract it proves is the one the walker relies on.

### Evidence

- `suspend-drill.test.mjs` 1/1; `god-chat.test.mjs` 12/12; `i18n-audit` 1/1.
- `tsc` + eslint clean; production build + standalone verify PASS.
- Battery: see the release body.

## [v0.0.77] — 2026-11-04

### The creative flow, first slice

- **Click a hop** in the Pattern Studio (desktop) or the mobile studio: the
  same live info sheet Recent Activity uses opens — thinking, files, tokens,
  build, status — scoped to the active lane and polling while the hop runs.
- **The god chat has a microphone**: hold-to-talk (server STT, browser
  fallback) fills the message; the answer can be **queued** with one click
  (`queue this`), landing in the creative queue as the next prompt.
- **God↔god working session**: a second god joins the chat (`discuss with`),
  reads the user's message + the first god's answer, and replies with its own
  view, the risks and one next step. One round, two turns — bounded.
- Every exchange is appended to the **shared activity feed** (the terminal's
  activity strip and God Intelligence are the durable log).

### The queue checks itself

- `enqueuePrompt` now refuses a duplicate: same project + normalized text
  already queued → no second card. A god's suggestion that is already waiting
  for a fix is not enqueued twice.

### Support, elegant

- The README's support block is two self-contained SVG buttons
  (`support-kofi.svg`, `support-pix.svg`) wrapped in the real links — no
  third-party image hosts, no sales copy.

### Evidence

- `god-chat.test.mjs` 12/12 (allowlist, own agent, parser, timeout, modal,
  thought, entry point, no Apollo, god↔god, activity log, selector, speakers).
- Live: Athena + Hephaestus discussed a verification plan in **17.6s**
  (two turns) in an isolated lane.
- `tsc` + eslint clean; production build + standalone verify PASS.
- Battery: see the release body.

## [v0.0.76] — 2026-11-04

### Talk to one god (the Parthenon chat)

- The Parthenon header now opens a **chat with the focused god**: its own
  agent, its own session, no Apollo in the middle. `POST
  /api/olympus/god/chat` validates the 10 gods, runs one bounded turn
  (`opencode run --agent <god>`), parses the JSON stream and returns the text.
- The modal shows the god's **last thought** (the reasoning captured from its
  last hop) and what it is doing (task status, tokens) above the conversation.
- A god chat is a spawn per message: occasional by design, isolated from the
  terminal's session.

### The voice orb follows the theme

- The studio's voice orb had a hardcoded near-black background — on the light
  themes it read as a black hole. It now uses the palette: a paper ball with
  the god's ink ring on light, the original dark plasma on dark.

### Responsive: no more overlap

- The terminal header wraps instead of overlapping the title, the context
  indicator and the `new session` button; the CLI/gods badges hide below XL.
- The composer textarea keeps `min-w-0` (the placeholder no longer collapses
  into a vertical letter column at ~1200px).
- The status bar clips instead of overlapping (`overflow-hidden`, `min-w-0`)
  and the cost detail only shows at ≥1600px.

### i18n: the seven languages are complete

- `npm run i18n:audit` mirrors the runtime composition (base + west/east +
  ui + studio + projects + mobile) and fails on any missing key.
- It found 2 loader keys (`common.loadingPantheon`, `common.loadingSubtitle`)
  missing in es/fr/de/ja/zh; they are now translated. **268 keys · 7
  languages · COMPLETE.**

### Evidence

- `god-chat.test.mjs` 8/8, `i18n-audit.test.mjs` 1/1 (allowlist, own agent, parser, timeout, modal,
  thought, entry point, no Apollo).
- `tsc` + eslint clean; production build + standalone verify PASS.
- Battery: see the release body.

## [v0.0.75] — 2026-11-04

### The dashboard reads the lane (live truth)

- `brain-stats` now reads the **active lane's hop telemetry** and merges it
  with the activity feed: per-god `dispatchCount` = turns + hops, plus
  `hops`, `hopCompleted`, `hopParked`, hop tokens and the last hop. A campaign
  that ran 23 hops no longer shows "0 dispatches" on every god except Apollo.
- The **live campaign** comes from the lane's state + plan (23/34, in-flight,
  parked with the reason, last hop with tokens) instead of the last
  `campaign_start` that happened to be in the feed.
- **Hop Detail is live**: the sheet reads the lane the hop belongs to (the
  feed mixes campaigns), and it polls every 5s while the hop is running —
  thinking, files, tokens and the build stay current.
- Architecture docs: the three-layer ASCII block and the vault tree are now
  `architecture-layers.svg` and `vault-map.svg`; ARCHITECTURE.md carries the
  v0.0.75 truth (39 curated tools, 28 servers, 132 agents).

### Two new light themes (the family turns 18 again)

- **Eclipse** replaces the old Paper slot: the inverse of Celestial — soft
  white paper, near-black ink, royal gold accents. Light, but regal.
- **Paper** replaces the old Arctic slot: warm manga stock, black ink, a
  vermilion seal. High contrast is the point.
- The gallery cards were regenerated from `THEME_PRESETS`; the README and
  `screenshots/THEMES.md` point at the new ids; the two real theme captures
  were re-shot.

### References: dedupe + refresh within the daily budget

- The reference grid resets its page count when the filter changes — the
  "repeated cards while scrolling" class is gone.
- `npm run references:refresh` (new): reads the public OriginKit sitemap,
  diffs the component slugs against the catalog and appends up to the daily
  limit (default 30) with `--write`. Dry-run by default; it never copies code,
  only the reference (the fetch lane keeps the MCP budget honest).
- First run: 758 upstream slugs · 945 in the catalog · **0 new** — the catalog
  is current today.

### Evidence

- `brain-live.test.mjs` 7/7 (lane telemetry, turns+hops, lane campaign, sheet
  lane, live poll, timeline lane).
- `tsc` + eslint clean; production build + standalone verify PASS.
- Battery: see the release body.

## [v0.0.74] — 2026-11-04

### Paste anything, read `[name]`

- The terminal composer accepts **Ctrl+V** with images, documents and
  archives. Images ride the reference-image lane (`/api/olympus/image-upload`,
  saved under the project); everything else rides the upload lane
  (`/api/olympus/upload`). Each attachment is inserted into the prompt as a
  compact **`[name]`** token, and the staged image renders as `[name]` instead
  of a large chip — the input stays clean, the transcript keeps the chips.
- Plain-text paste is untouched (the browser handles it); the send path
  already carries `uploadedFiles` + the image path.

### The agents census (the pruning evidence, not the cut)

- `npm run agents:census` answers three questions with files: **declared**
  (122 demigods on disk), **dispatched** (the resonance + gate logs) and
  **referenced** (every project `dispatch-plan.json`).
- First reading: **122 declared · 14 dispatched · 3 referenced by a plan**;
  115 demigods have zero dispatches and zero references. That is a proposal,
  not an action — a demigod named by a future plan is not dead. The cut waits
  for the maintainer's approval (user is king).

### The docs become self-explanatory

- The README's ASCII architecture block is now `architecture-brief.svg`.
- Every document linked from the Documentation table carries a diagram in the
  same visual language: `pantheon` (AGENTS), `architecture` (ARCHITECTURE),
  `editors`, `strategies` (MODEL-STRATEGIES), `benchmarks`, `workflow`,
  `security`, `contributing`, `credits`, `cla`.
- The README sections below Voice already carry `what-is-olympus`,
  `quickstart`, `features`, `pantheon`, `strategies`; V1/STABILITY/ISSUES carry
  `readiness`, `stability`, `issues`.
- "Support the dev" lost the sales copy: two buttons, one heading.

### Evidence

- `terminal-paste.test.mjs` 8/8 (paste handler, `[name]` token, both upload
  lanes, plain-text paste, attachments on send).
- `tsc` + eslint clean; production build + standalone verify PASS.
- Battery: see the release body.

## [v0.0.73] — 2026-11-04

### The walk survives the app (detached supervisor, #291)

- `src/lib/hop-runtime/supervisor.ts` spawns **one detached process per lane**
  (`tsx scripts/walk-lane.ts`), with its own log
  (`~/.olympus/supervisor/<slug>.log`) and state
  (`~/.olympus/supervisor/<slug>.json`). The app is a reader: killing the
  server no longer kills the walk.
- The approved plan (Pantheon gate) and the post-turn walk start detached by
  default; `OLYMPUS_WALK_INLINE=1` keeps the old in-process path, and a spawn
  failure falls back to inline (the product never stops).
- Boot adoption: a state that says `running` with a dead pid is resumed once
  (bounded at 2 attempts, `autoResume` only). A manual stop says `failed` and
  is never resumed.
- `GET/POST /api/olympus/walk/supervisor` — list (pid, alive, lock, hop
  state, last telemetry) and start/stop.
- The `alive` verdict requires the pid **and** the same boot id: a recycled
  pid never reads as a running walk.

### Evidence

- `supervisor.test.mjs` 10/10, including the **crash drill**: a starter
  process spawns the runner and exits; both script hops still complete and the
  state says `finished` with the outcome.
- `tsc` + eslint clean; production build + standalone verify PASS.

## [v0.0.72] — 2026-11-04

### The cost truth, measured

- `npm run cost:audit` — the campaign's economics from two existing files: the
  lane's hop telemetry and the cost ledger. Tokens in/out, p50/p95 duration,
  cache hit, list value, invoice, null-token gaps, top hops. A null token row
  is a measurement gap, never a zero.
- Three money numbers, never one: **step cost** (provider), **list value**
  (catalog estimate) and **invoice** (unknown while the plan is a
  subscription). The audit prints `invoice: unknown` instead of a silent sum.
- Measured on the AIME campaign: 23 green hops, 1,009,005 in / 74,613 out,
  p50 9.1 min, 89.7% cache hit, ≈ $0.19 list value, invoice unknown.

### The spend brake

- `~/.olympus/cost-caps.json` (or `OLYMPUS_CAP_*` env): 5h / weekly / monthly
  caps on the list value and on tokens.
- The walker checks the caps before a hop launches. A cap parks the hop by
  name (`cost-cap-5h|weekly|monthly`) and stops the walk — a budget is a human
  decision, not a transient error to retry.
- Caps are opt-in: no file and no env means unlimited (existing campaigns are
  never surprised).

### The docs gate

- `npm run docs:check` — VERSION vs package.json, the status-bar fallback, the
  README Latest section, the CHANGELOG entry, the ROADMAP and STABILITY
  headers, and the retired 97% claim in TOKEN-ECONOMY. Docs that contradict
  the code now fail the gate.
- TOKEN-ECONOMY rewritten: measured row first, design intent tagged
  `[DESIGN]`, the instinct gate recorded as **0/4,754 — retired**.

### The strategy guard

- `POST /api/olympus/providers/gods` refuses a strategy switch while any lane
  has a live walk lock (409 with the holder named). Rewriting `opencode.json`
  mid-hop is the "Agent not found" class that killed hops; the switch now
  happens at the hop boundary, or with an explicit `force:true`.

### Evidence

- `cost-caps.test.mjs` 10/10, `docs-check.test.mjs` 5/5.
- `tsc` + eslint clean; production build + standalone verify PASS.
- Battery: see the release body.

## [v0.0.30] — 2026-11-01

**"TRUTH FIRST"** — the AIME day-of-build exposed the measurement layer, the MCP delivery path, and one data-loss event. This release makes the numbers honest and closes the destructive gap; it does not claim the campaign is fast.

- **MCP keys reach the process.** `src/lib/integration-env.ts` loads `api-configs.json` + `.env` + `process.env`; `buildOpencodeEnv` and every MCP probe use it. Originkit/brave no longer say "configured" while returning 401.
- **The real god owns the MCP.** `permission.ask` resolves the last session registered by `chat.params` (never hardcoded Apollo); the equip ledger is per god/session. The Athena/Hephaestus MCP path is reachable.
- **Campaign MCP manifest.** `src/lib/mcp-run-manifest.ts` filters the lane config to the plan's `hop.mcp` + curated baseline; known-broken servers are excluded; `git` only in a git lane. 16 servers/107 tools → the plan's set.
- **Destructive data gate.** `src/lib/destructive-guard.ts` denies destructive commands in unattended hops and backs up project databases before a destructive hop. The AIME 226→0 wipe is the regression fixture.
- **Context truth.** `session_v2`/`session_message` support; "—" when unknown; the live session reads ~52%, not a fake 0%.
- **Benchmark truth.** Zero-activity starts go to `no-start.jsonl`, excluded from work success; the panel labels "Work runs"/"Work success" and reports no-start separately.
- **Cost truth.** Step cost / list value / invoice unknown; the aggregate $12/5h fiction is hidden; per-god rows carry a step+list tooltip.
- **Counts.** Atlas is a god in every list (132 agents); army counts from disk; the 30-minute "running" heuristic is gone; dead-lock hops are lost.
- **Hop resilience.** 5-minute rolling silence; a warm stall retries on spawn once before parking; the mini "building now" card names the real hop/god/artifacts.
- **Docs.** Measured baseline in `BENCHMARKS.md`; corrections in `TOKEN-ECONOMY.md`, the living guide, `ARCHITECTURE.md`, `BUILD-AND-PUBLISH.md`, `README.md`; audit at `reports/audit-2026-10-31/REPORT.md`; backlog at `docs/plans/v0.0.30-truth-first.md`.
- **Tests.** New `integration-env`, `destructive-guard`, `mcp-run-manifest`; the stale hop-transport T6 dialect and the tasks-telemetry live-lock fixture are fixed.
- **Version:** `VERSION` + `package.json` → 0.0.30.

## [v0.0.29] — 2026-10-31

**"THE LIVING FLOOR"** — the AIME walk ran to completion (6/6) and exposed the accounting and interactivity seams: the plan normalizer silently destroyed every content gate, chat went mute while a campaign held the lane, the hop ledger was invisible, and Nakkas could not boot. Plus the OpenCode 2.2.5 update that cures #266.

- **#266 CURED — THE WARM LANE ACTUALLY WORKS.** opencode **2.2.5** removed `POST /session` (405) and serves the v2 API: `POST /api/session` 200, `/api/session/:id/agent` + `/model` 204, `/prompt` with the bare `{ text }` body 200 (`{ prompt: { text } }` is now the 400). The warm server probes `GET /api/session` once at creation and selects v2; older builds keep v1. Probed end-to-end against a real 2.2.5 serve.
- **THE NORMALIZER NO LONGER EATS THE GATES.** `normalizePlanForWalk`'s `SUPPORTED` regex did not know `file-contains:` / `file-omits:` / `design-score:`, so every content check in the live AIME plan was **demoted to `file-exists:<first artifact>`** — the exact false-DONE the checks were added to kill. All four classes are now supported.
- **CHAT STAYS OPEN DURING A WALK.** The live walk lock is checked **before** the plan-freshness guard. The 23:17 specimen: a 4-minute Apollo turn during the b1 hop ended in "the plan predates this turn" and the user got no answer. A live campaign now returns a log line and lets the assistant's reply through.
- **THE HOP LEDGER IS REAL.** The walk's children are spawn processes whose step-finish events never reached `cost.jsonl`: a 29-minute Athena hop with 5,766 output tokens left the dashboard at Athena = 0. `readCostRows` now merges the active project's `.olympus-hop-telemetry.jsonl` (tagged `hop-telemetry`, session-deduped, priced with `priceTokens`). Measured after the fix: **3 gods active**, Athena 5 req / 42k out, Dionysus 2 req / 11k out.
- **THE LANE CONFIG SURVIVES THE CAMPAIGN.** The post-campaign residue cleanup deleted `opencode.json`, `opencode.demigods.json` and the `.opencode` symlink from a fully-walked lane, and `resolveWorkspaceLane` force-copied the root config over it — silently resetting every per-lane MCP choice (the AIME lane's playwright/nakkas ON + git OFF reverted to the root defaults). The cleanup now keeps the config on disk (`.gitignore` keeps it out of git) and the lane sync captures/re-applies the lane's `mcp[*].enabled` map. AIME restored: 132 agents, 7 servers ON (playwright, nakkas, no git).
- **MONEY THAT ADDS UP, HONESTLY.** Subscription lanes report provider cost $0, so `spend_usd` alone read `$0.00` forever. Step-finish rows now carry `spend_estimated_usd` (list price); the aggregates keep **4 decimals** (sub-cent no longer rounds to zero); the status bar and Cost pane say **"GO plan — $0 charged · list $X"** instead of implying free.
- **HONEST LABELS.** "Sub-agent routes 122" was the demigod **catalog**, not routes → **"Sub-agent capacity"**; the per-god column is now **"Sub-agents (used/cap)"**.
- **NAKKAS BOOTS.** `npx nakkas@latest` resolved `@resvg/resvg-js` without its optional native package (`@resvg/resvg-js-linux-x64-gnu` → MODULE_NOT_FOUND). `scripts/mcp-nakkas.mjs` pins nakkas 0.5.0 **and** the platform package into the same npx environment, detects musl, and inherits stdio. Verified with a real JSON-RPC handshake: **3 tools** (`render_svg`, `preview`, `save`). Enabled in the AIME lane for Athena's SVG work.
- **AIME: 6/6 GREEN.** b1 brand, b2 auth/onboarding, b4 hero/deck, f3-7 e2e spec, design-review, b3 verify. Every artifact re-checked with the **real content gates** (all PASS). `BRAND-CHECK.md` reports a GREEN build and lint, and names one remaining defect: the unused `aime-card.tsx` export still carries pre-contract paint.
- **OPENCODE 2.2.5** — `@opencode/cli` + `@opencode/plugin` 2.2.2 → 2.2.5; `@opencode/cli` added to `allowScripts` (npm 12 blocks install scripts by default; the CLI's postinstall is what materializes the binary).
- **Tests**: `hop-verify-content` (15 assertions, now accepting either the deterministic build/lint gate or the quoted BRAND-CHECK evidence), the intake plan-paste fixtures, the hop-runtime suite, the MCP suites.
- **Version**: `VERSION` + `package.json` → 0.0.29.

## [v0.0.28] — 2026-10-31

**"THE GATE THAT BITES"** — the v0.0.27 fixes were incomplete in ways the AIME continuation exposed: the plan-paste guard was unreachable, hops ran as Apollo, the verify gate passed on pre-existing files, and the CAL-2 plan had no dependency edges. This release makes each fix real and pins it with a test.

- **PLAN-PASTE GUARD, REACHABLE** — v0.0.27 put the guard AFTER the `#144` distinct-name law, which returns NEW as soon as any quoted 2–6 word phrase exists. Plan pastes are full of quoted phrases, so the guard was dead code for the exact specimen (`your taste`). It now runs BEFORE `extractProjectName`, with a narrow signal: **2+ `##` hop headings AND 2+ `DONE:` markers**; a stale active pointer asks instead of routing. Pinned by three fixture cases in `first-prompt-intake.test.mjs`.
- **THE HOP RUNS AS ITS GOD** — the spawn lane passed `--model` but never `--agent`, so every hop ran the default agent (`apollo`, the planner) with the hop god's model; `OLYMPUS_LANE_GOD` was a telemetry stamp only. The spawn args now carry `--agent <hop.god>` (probed on opencode 2.2.2: `--agent athena` resolves; unknown names error `Agent not found`). The warm lane already selected the agent.
- **THE DIALECT IS PROBED IN BOTH LANES** — `warm-server.ts` hardcoded the wrapped v2 body and its comment asserted the bare form fails; the chat now asserts the inverse. One rule: try `{ text }`, flip once on the exact 400 `Missing key at ["prompt"|"text"]`, keep every other error. #266's 405 on `POST /session` had masked the hop-lane contradiction.
- **THE FALSE-DONE CURE** — `file-exists` alone marked `aime-b2-brand-ui` green with zero work (its three artifacts already existed), and the v0.0.27 artifact rescue re-ran that same check. `verify.ts` now supports `file-contains:<rel>::<text>` and `file-omits:<rel>::<text>` (0 LLM tokens). The AIME plan uses them; `b3` runs `build` + `lint` deterministically.
- **THE PLAN HAS EDGES** — the CAL-2 plan was 5 independent hops, so `b3` could build while `b1`/`b2` were still editing. The `after` edges the schema already supports are now used (`b2`/`b4` ← `b1`; `f3-7` ← `b1,b2`; `b3` ← all). The completed `aime-f3-4` is removed (its ids never matched the state's `f3-*`, so a FRESH walk would have re-run it).
- **BRAND COVERAGE** — the brand pass now includes the missing `aime-b4-hero`: `/` and the deck were still the ink/red brand (19 residues: `#e11d2e`, gradients, `blur()`, `rounded-3xl`), and the dashboard's "BACK TO DECK" CTA landed there. `b1` also imports `brand-tokens.css` into `globals.css` (the file alone was dead) and explains the Geist Mono load.
- **DASHBOARD TRUTH** — the streak counted consecutive rows, not days, so a skipped day (no row) inflated it; it now walks the calendar. The energy bar is a real `role="progressbar"` with `aria-valuenow`; `rounded-sm` is gone (hard edges).
- **ERROR HONESTY** — any exit `-1` told the user "the provider is rate-limited, resend"; the 21:51 failure was a 400 schema rejection. A 400 / `Missing key` / schema error now says resending cannot help.
- **MCP: THE AIME LANE IS EXPLICIT** — `playwright` (25 tools) is ON in `02_Projects/aime/opencode.json` for browser verification; `git` is OFF (the lane has no `.git`, so its 12 tools were dead). The repo curated default stays 6 / 44. Lane total: 57 tools.
- **Tests**: `hop-verify-content` (15 assertions: positive/negative content checks, malformed specs, traversal, the b2 false-pass specimen, the live plan's content+build+lint edges); `first-prompt-intake` +3 plan-paste cases.
- **Version**: `VERSION` + `package.json` → 0.0.28.

## [v0.0.27] — 2026-10-31

**"THE LIVE FLOOR"** — three defects found by the real AIME continuation, fixed before the manual test.

- **PROMPT DIALECT PROBE (blocker)** — the chat dispatch died with `Missing key at ["text"]`: opencode 2.2.2 has shipped BOTH v2 bodies (`{ text }` and `{ prompt: { text } }`), and the code hard-coded one. The chat now tries `{ text }`, flips once on the exact `Missing key at ["prompt"|"text"]` 400, and keeps other errors intact. The warm hop lane keeps its fallback.
- **PLAN-PASTE CONTINUATION GUARD** — pasting the CAL-2 prompt list created a project named `your taste` from a phrase in the dashboard prompt and stole the active pointer from AIME. A message with `##` blocks + `DONE:` is now a continuation: route to the active project, or ask — never derive a name from prose. The empty `your-taste` scaffold was archived and the active project restored to **AIME**.
- **ARTIFACT RESCUE (park-verify-first)** — a hop that wrote `dashboard/page.tsx` then hung to the ceiling was parked as failed for 10 minutes. The walker now runs deterministic verification BEFORE parking; an artifact that passes is a completed hop.
- **AIME STATE RESTORED** — the CAL-2 runner overwrote the lane state. `completed` is rebuilt from the append-only telemetry (29 hops, including the rescued `f3-4`); `f3-7` + the brand pass remain.
- **CAL-2 Phase A evidence** — 55 instincts, 2,144 short-circuit evaluations / **0 firings**, 133 benchmark rows / 0 attributed (pre-v0.0.26 history). Verdicts: #2 NOT-MEASURABLE, #5 REFUTED (historical), #8 REFUTED (warm 405).
- **Version**: 0.0.27.

## [v0.0.26] — 2026-10-30

**"THE MEASURED FLOOR"** — the instruments come first: `tokens_saved` is grounded from measured demigod deltas, benchmark rows finally attribute to a god and a demigod, the classifier gets an automated agreement loop, and the docs stop claiming rosters that no longer ship. CAL-1 then runs the engine on a real medium build and publishes verdicts — including a refuted claim.

- **DOC-TRUTH** — `TOKEN-ECONOMY.md` claimed Apollo on GLM-5.3, go-balanced on DeepSeek V4 Pro and ZEN Atlas on Gemini 3.5 Flash; the shipped rosters are DeepSeek V4.1 Flash / Hy3 / GPT 6.1 Sol. AGENTS.md's god table and the "Apollo is always GLM (sacred)" paragraph were equally stale. Both now match `src/lib/model-strategies.ts`, the counts are corrected (321 skills, 44 curated tools, 28 MCPs), and every number carries a provenance tag: `[MEASURED]`, `[COUNTERFACTUAL]`, `[DESIGN-MATH]`.
- **M-1 `tokens_saved` IS REAL** — the short-circuit log's honest 0 had no backfill. The new `shortcircuit-savings.ts` grounds each short-circuit row from the **measured median demigod input** for that god (basis + sample count recorded, skipped below 3 samples), persists `shortcircuit-backfill.jsonl`, and the Short-Circuit Health panel's Tokens Saved now sums it. A heartbeat hook runs the backfill automatically.
- **M-2 BENCHMARK ATTRIBUTION** — the v1 limit (every row `god: "multi"`, `demigod: null`) was half a data problem, half a writer bug: the warm run knows its god and child sessions carry `info.agent`, but the accumulator bucketed everything as `multi` and dropped child `step-finish` tokens entirely. `benchmark-attribution.ts` resolves (agent, parent god, scope); `per_god` and the Top-10 demigod breakdowns are populated.
- **M-3 CLASSIFIER FEEDBACK** — the offline agreement metric now runs inside the Callimachus heartbeat (deterministic, no LLM), persists a window to `07_Reviews/agreement.jsonl`, and is served by `GET /api/olympus/agreement` + a Classifier Agreement card in the brain dashboard.
- **MEASUREMENT CONTROL LANE** — `OLYMPUS_INSTINCT_GATE=off`, `OLYMPUS_CAVEMAN=off`, `OLYMPUS_SKILL_TIERS=off`: the A/B switches the calibration needs, with zero surface growth.
- **CAL-1 (MERIDIAN)** — a real bookmarking service built in a sibling workspace by the hop runtime. Measured: the first hop consumed **102,761 input / 3,712 output** tokens. The report (`research/CAL-1.md`) carries a verdict per claim: the 70–90% Symphony reduction is **confirmed above ~4.7 KB** (71–83%) and **refuted below ~1 KB** (the signature is 39–159% larger); the 81% tier claim measures **90.0% on skill descriptions** only (COUNTERFACTUAL); caveman output compression is **NOT-MEASURABLE-HERE** without a second control run.
- **Tests**: `measure-close` (25 assertions: grounded backfill, attribution resolver, agreement join, control flags).
- **Version**: `VERSION` + `package.json` → 0.0.26.

## [v0.0.25] — 2026-10-30

**"THE STABLE SURFACE"** — the boot crash is gone and gated, the MCP panel tells the truth about *why* a server cannot run, the tool budget is enforced, and the panes answer from cache instead of re-reading the vault.

- **BOOT: the standalone `ws` crash is FIXED and GATED** — `olympus start` died with `Cannot find module './websocket'` because instrumentation loaded `ws` through `eval('require("ws")')`, so Turbopack never traced it and `.next/standalone/node_modules/ws` shipped 10 of 12 lib files (`lib/stream.js` requires `./websocket` at load). `ws` is now in `serverExternalPackages` + `outputFileTracingIncludes`, the instrumentation uses a traceable dynamic import, `scripts/sync-standalone-assets.mjs` completes the tree (`.next/static` + `public`), and `scripts/verify-standalone.mjs` **fails the build** if `ws` cannot be required from the standalone, `BUILD_ID` is stale, the static chunks are missing, or `server.js` does not boot. A rebuilt `node .next/standalone/server.js` now answers HTTP with no module errors.
- **MCP: HONEST STATES, NOT A RED WALL** — enabling `docker`, `postgres`, `kubernetes`, `mcp-gateway`, `rea`, `serena`, `tamp` … painted them red as “dead” when the dependency was absent. A dependency preflight now runs BEFORE any spawn: `needs-auth` (key), `needs-service` (Docker daemon, DATABASE_URL, kubeconfig, ComfyUI), `needs-binary` (`mcp-gateway`), `needs-app` (Godot/Blender/REAPER). Absent dependencies are never spawned (faster panel, no 12s timeouts); `optional-unavailable` is amber, and **red is reserved for a real failure**.
- **MCP: TOOL BUDGET + ONE-CLICK CURES** — the provider caps at 128 tools; an all-on arsenal (165) silently truncated. The panel now meters `tools N/128` (amber/red over budget) and offers **Reset to curated (6/44)**, **Disable unavailable**, **Enable available**, and a **Diagnostics** JSON (expanded command, cwd, dependency verdict, key presence, probe error — never secret values). The header names the registry source (`opencode.json · runtime · catalog`) and surfaces stale legacy toggles from older builds.
- **PANES: CACHED, NOT RE-READ** — a shared TTL cache (stale-while-revalidate) backs `brain-stats`, `episodes`, `costs`, `sync-map`, `god/references` and `arsenal-recon`. Craft apps answers from a 30s probe cache (14 live probes with an 8s timeout were run on every open); the first sweep is check-only (no silent 13-app downloads) and runs after 10 minutes. The models fallback is async (no 30s `execSync` blocking the single event loop). God Detail polls at 30s.
- **PERF GATE** — `npm run perf:routes` boots the production standalone and measures every pane endpoint (warm p95 ≤ 300ms). Measured: all endpoints p95 ≤ 69ms; Craft apps p50 9ms warm.
- **Tests** — new suites: `standalone-boot` (config + build chain + artifact), `mcp-classification` (preflight verdicts + honest statuses + budget + cures), `pane-latency` (cache, craft, async models, poll); the MCP/health suites updated for the new states.
- **PACKAGING: THE APPIMAGE COULD NOT BOOT** — found during the release audit: electron-builder's `extraResources` silently dropped `node_modules` from `.next/standalone`, so `resources/next-standalone` shipped docs + src but no `next`; the packaged server died with `Error: Cannot find module 'next'`. Only source runs worked. The standalone is now pruned of the OpenCode CLI/electron/dev packages (1.5 GB → 104 MB) and copied by `scripts/after-pack.cjs` (a deterministic `fs.cpSync`), which **fails the package** if `next`, `ws`, `react`, `BUILD_ID` or the static chunks are missing. The AppImage/deb/tar.gz now carry a server that boots.
- **Version**: `VERSION` + `package.json` → 0.0.25.

## [v0.0.24] — 2026-10-30

**"THE HONEST SURFACE"** — the MCP panel finally matches OpenCode, every `data-tip` renders as one horizontal tooltip, the retired free tier is gone from the strategy UI, Athena proposes design choices inside the chat, the gods get their missing domain knowledge, every project lives in the vault, and the four open flow issues land.

- **MCP: ONE TRUTH (28, not 50)** — the panel double-counted the 22 names present in both `.mcp.json` and `opencode.json`. The merged registry now dedupes by name and normalizes every entry to the OpenCode v2 shape: `type`, ONE `command` array (never `args`), `environment` (never `env`), a numeric `timeout`, and `{env:VAR}` placeholders. 19 of the 28 entries were invisible to OpenCode before this release; the curated six (filesystem 14, memory 9, git 12, context7 2, sequential-thinking 1, olympus-craft 6 = 44 tools) are connected now. The health probe uses the full command + environment + a real JSON-RPC remote POST, so `locked` is no longer painted as `dead`. `npm run mcp:sync`, `npm run mcp:audit`, `opencode mcp list` and the panel all agree.
- **TOOLTIPS: ONE PORTAL** — the vertical `timeout after 5000ms` text was a CSS `::after` pseudo-element shrink-to-fitting inside an 8px health dot. The rule is gone; `GlobalTooltip` renders one fixed-position, edge-aware, horizontally wrapped tooltip for every `data-tip` (MCP dots, god cards, status pills). No clipping, no vertical text.
- **LLM STRATEGY: NO FREE FICTION** — removed “No GO or ZEN plan? Free”, the `FREE` badge on Local, “Free-tier Providers”, the dead `FREE_STRATEGY_PROVIDER` plumbing, the old custom-strategy modal/button (the search Builder is the only entry point), and the stale `free-*` recommendations. Local is its own “Local hardware” card. The Builder defaults to **registered providers**, has a `Free only` filter and a `free` search match, provider chips with counts, and a warning that free endpoints are rate-limited and slow. The custom route refuses a provider that is not registered in OpenCode.
- **ATHENA: IN-CHAT DESIGN CHOICES** — the Design Studio modal is deleted. `olympus-design-review` now takes 2–6 dynamic options (SVG logo concepts, palettes, images, layout recipes) and `DesignChoiceCard` renders them inline in the terminal with a refinement box (“warmer”, “more minimal”, or a free-text prompt). A pick/refine is injected as a normal user turn and the decision is saved to `02_Projects/<slug>/design-decisions.jsonl`.
- **KNOWLEDGE FOR EVERY GOD** — 13 new sourced references (planning, orchestration, design/a11y, design systems, performance, QA, evidence gates, schema, query performance, knowledge ops, release engineering, threat modeling) plus the updated MCP reference, installed by `npm run seed:knowledge`. `knowledge-hints.ts` selects the top 3 by god/stack/task and injects a bounded `[OLYMPUS-KNOWLEDGE]` block; the atlas maps the new categories to the right gods.
- **PROJECTS LIVE IN THE VAULT** — the interactive/dispatch lane now defaults to `~/OLYMPUS-VAULT/02_Projects/<slug>` (never `~/.local/share/olympus/workspace`, never the repo). `createProject` imports an outside folder into the vault home (build dirs skipped) and a VCS exclude keeps OLYMPUS runtime files out of git. `npm run projects:migrate -- --apply` moved the existing projects with a manifest + archived collision.
- **#231 ADAPTIVE POLLING + PAGINATED FEED** — the status bar, god panel, context indicator, HITL toast, god detail and live preview pause in a hidden tab; the activity feed loads 60 at a time, polls only `since` deltas, dedupes by id, and has a “Load older” cursor.
- **#226 CAMPAIGN GROUPING** — every hop carries the walk lock’s `campaignId`; Recent Activity groups rows into collapsible campaign chains (project, hop count, duration, running/done/parked) with legacy rows in one “Earlier” bucket.
- **#227 LIVE IN-FLIGHT PANEL** — the hop state now carries god, artifacts, skill/MCP, status and heartbeat; a single file-backed hop stream (`/api/olympus/hops/stream` + `/api/olympus/hops`) feeds the God Intelligence “Live campaign” card (god · lane · artifacts · elapsed) and the terminal strip.
- **#241 WARM HOP TRANSPORT** — a pluggable transport (`auto` default = warm first, spawn fallback; `OLYMPUS_HOP_TRANSPORT=spawn|warm`). One `opencode serve` per project lane replaces the per-hop process spawn, with first-byte/silence/ceiling watchdogs, auto-approved permissions, idle kill and no orphan servers. Dynamic AIMD concurrency (2 → 3, halve on overload) and the transport recorded in telemetry. The warm lane uses OpenCode's v1 `/session` + `/session/:id/message` API (the v2 prompt endpoint cannot select an agent or model); the chat keeps the v2 `{prompt:{text}}` body. A real 1-hop campaign completed via warm in 18.3s with the artifact on disk.
- **CLI RESOLUTION (release-blocking, found at packaging)**: a plain `npm install` left `node_modules/.bin/opencode` pointing at the legacy `opencode-ai` 1.x CLI. The v1 CLI cannot open the v2 database (`Database is not empty and has no session table`), so every dispatch would have failed. `findOpencodeBinary` now prefers the v2 `@opencode/cli` binary (and the packaged platform package `@opencode/cli-<platform>-<arch>`), and `postinstall` relinks a shadowed bin to v2 and reports the resolved lane honestly instead of claiming "v2" for any file that exists. Pinned by `opencode-update` (resolved path, real `--version`, packaged-shape fixture).
- **Version**: `VERSION` + `package.json` → 0.0.24; header/badge + README/AGENTS/MODEL-STRATEGIES/TOKEN-ECONOMY aligned.
- **Gates**: `tsc --noEmit` 0; the new MCP/design/knowledge/vault/hop suites green; `opencode mcp list` shows the curated six connected; `npm run mcp:audit` 44 tools; `next build` green.

## [v0.0.23] — 2026-10-29

**"THE STRATEGY ENGINE"** — the rosters are rebuilt from the live OpenCode catalogue, BYOK is gone, the user can build their own strategy from any model registered in OpenCode, the MCP arsenal is probed and curated, and the gods now lead teams of demigods by contract.

- **THE ROSTERS, REBUILT (GO first)** — DeepSeek V4.1 Flash (the 1017 line: 1M ctx / 384k out, $0.15/$0.60, 173k req/mo) is the preferred lane everywhere, replacing **DeepSeek V4 Pro (retired)** and **GLM-5.3-Flash** on the quality roles. `go-max-quality`: Apollo DS 4.1 Flash, Atlas Hy3, Hephaestus Kimi K2.7 Code, Athena/Hermes Qwen3.7 Plus, Artemis Kimi K3, Dionysus/Persephone/Callimachus DS 4.1 Flash, Prometheus MiniMax M3. `go-balanced`: DS 4.1 Flash on Apollo/Hephaestus/Artemis/Persephone/Callimachus, Qwen3.7 Plus on Athena/Dionysus/Hermes, Hy3 + MiniMax M3. `go-budget`: DS 4.1 Flash on the quality floor, Qwen3.8 Flash (frontend), MiMo-V2.6-Flash (volume). ZEN rebuilt on the private catalogue: GPT 6.1 Sol, Claude Sonnet 5.5 / Opus 5.5, GPT 6 Sol, Gemini 3.1 Pro, Grok 4.7, Claude Haiku 5.5.
- **BYOK DELETED** — `byok-deepseek` and the BYOK family are gone. Every provider (OpenRouter and NVIDIA included) is registered inside OpenCode; there is no second billing path in OLYMPUS. `custom-*` is the only bring-your-own lane and may use **any model registered in OpenCode**.
- **THE STRATEGY BUILDER (new screen)** — Settings → LLM Strategy → **Build**: one search box over the live catalogue (id, name, provider), a per-god picker with context/output/price and a fit hint, a live lane/cost summary, and Save & apply. Backed by `GET /api/olympus/models` and `POST /api/olympus/strategy/custom` (validates every id before applying).
- **THE MCP ARSENAL, PROBED** — new `scripts/mcp-audit.mjs` performs the JSON-RPC handshake (`initialize` + `tools/list`) on every server (28) and reports alive/dead, latency, tool count and the exact failure. Curated default set enabled (44 tools): filesystem (14), memory (9), git (12), context7 (2), sequential-thinking (1), olympus-craft (6). The heavy/domain servers (rea 207 tools, grafana 79, comfyui 41, godot, blender) stay one click away — the 128-tool provider limit is now measured, not guessed.
- **DEMIGOD TEAMS (contract)** — every hop's arsenal directive now carries the TEAM CONTRACT: size the work first, dispatch 2–5 independent sub-tasks in ONE parallel wave, verify every artifact, synthesize and report the chain. A trivial hop works alone (cost discipline is part of the contract).
- **STALE IN-FLIGHT RECONCILIATION** — a resumed walk drops `inFlight` entries older than 20 minutes (the walk lock is the process evidence) and re-enters them in the DAG (#244).
- **IDENTITY** — `public/header.svg` and `badge-bar.svg` corrected and simplified: v0.0.23, real counts (10 gods · 122 demigods · 321 skills · 28 MCPs · 4 plugins), `GO · ZEN · LOCAL`, one gold accent, no gradient glow. The README highlight stays **“Low-cost. Excellent quality. Always free.”**
- **Docs hygiene (same release)**: the README Pantheon table now shows the real go-balanced roster (DeepSeek V4.1 Flash everywhere it runs, Hy3 orchestration, Qwen3.7 Plus, MiniMax M3); the quick start says to **authorize providers inside OpenCode before opening the app** (no key field anywhere in OLYMPUS); the AppImage example is v0.0.23 (~457 MB); SECURITY.md no longer claims OLYMPUS stores keys — OpenCode's `auth.json` is the only key store and the legacy `.env` is documented as legacy-only; the installer README/scripts drop the free-tier paths and say the same; `.opencode/rules/common/cost-discipline.md` carries the v0.0.23 request budgets.
- **Repository hygiene**: `docs/` is now maintainer-only (gitignored, removed from the index — the files stay on the maintainer's machine) and the public the living guide moved to the repo root; the 4.7 MB field-notes export and `tmp/` were removed; four test suites now declare a skip when `docs/` is absent instead of failing.
- **Security**: seroval pinned to **1.6.11** (two medium advisories: typed-array constructor code injection + RegExp source script injection); `npm audit` → 0 vulnerabilities.
- **Badge bar restored (same release)**: the eight interactive badges are back (version · license · downloads · forks · stars · last commit · size · contributors) in the new minimalist style — one gold accent, thin dividers, no glow, real current values.
- **Deep skill discovery (same release)**: `scripts/build-skill-index.js` now walks every depth, so the eleven **superpowers** skills (`skills/superpowers/<name>/SKILL.md`) are indexed by OLYMPUS's own router (380 documents, was 369). They were always functional as native OpenCode skills — they were simply invisible to the hot/warm/cold search.
- **Gates**: `tsc` 0, `check-strategy-sync` green, battery green, `next build` green.

## [v0.0.22] — 2026-10-29

**"THE LOCAL LANE"** — the free tier is retired, and OLYMPUS gets its zero-cost path back without lying about it: your own hardware. Every strategy now ships ONE config shape (the full 132-agent arsenal); the free tier's degraded 10-agent / 1,000-char-prompt shell is gone, and with it a whole class of drift, dead-lane and silent-fallback bugs.

- **THE FREE TIER IS RETIRED (W0)**: `free-hybrid` and its aliases (`free-openrouter`, `free-big-pickle`, `free-nvidia-build`) are removed from the strategy registry, the type, the picker and the apply. `POST /api/olympus/strategy` refuses any `free-*` id with a 400 that names the working alternatives (`go-*`, `zen-*`, `byok-*`, `custom-*`, `local`); `apply-strategy.js` throws the same retirement error. The free-era suites (`free-hybrid`, `free-pantheon`, `free-lane-generator`, `refresh-anchor-pin`) are deleted, replaced by `strategy-registry.test.mjs` (17 assertions) and `local-lane.test.mjs` (24 assertions).
- **THE DEGRADED SHAPE IS GONE**: `FREE_CONFIG_SHAPE` was a second runtime (10 agents, prompts truncated to 1,000 chars, `execute: deny` for Apollo, 3 plugins). Every strategy now applies `GO_CONFIG_SHAPE` — 132 agents, `{file:}` prompts, 4 plugins, demigods loaded. The dynamic demigod injector (`dynamic-dispatch-loader.js`) becomes a no-op guard (deleted with the free path).
- **THE LOCAL LANE (W1)**: new `local` strategy — Ollama (`:11434`), LM Studio (`:1234`), vLLM (`:8000`), llama.cpp (`:8080`), or any OpenAI-compatible endpoint. `scripts/local-llm-probe.js` probes all five (3 s each) and prints a JSON report; `apply-strategy local` wires the `local` provider block + `local/<model>` ids into the full 132-agent config, skips the cloud catalogue preflight (the probe IS the validation) and **refuses with the probe table when nothing answers**. Docs: `docs/the living guide` (S/A/B/C hardware tiers, tool-calling + ≥32k context requirement).
- **ONE STATE TRUTH (W2)**: `~/.olympus/strategy.json` is now the single record (`src/lib/strategy-state.ts`). The legacy `active-strategy.json` + `llm-providers.json` are migrated once and mirrored, never authoritative. The `reconcileStrategy()` band-aid in the run-state route is deleted; the strategy route reads and writes the unified state. Kills the #251/#256/#259 divergence class by construction.
- **PROVENANCE IN THE RUN-STATE (W4)**: `GET /api/olympus/run-state` now returns `provenance { god, model, hopId, skill, elapsedMs }` and the status line names them — `RUNNING · hephaestus · kimi-k2.7-code · f0-3 · 2m14s · 4 hop(s) ok`. Unknown values stay `null`/`—`, never invented.
- **BANNER + DOCS**: `public/header.svg` reads **v0.0.22 — Full arsenal. Always clear.**; README/MODEL-STRATEGIES drop the free promise and document the local lane; tooltips remain OlympusTooltip-only (`tooltips.test.mjs` 6/6).
- **Version**: `VERSION` + `package.json` → 0.0.22.
- **Gates**: `tsc --noEmit` 0; `check-strategy-sync` 7/7; `strategy-registry` 17/17; `local-lane` 24/24; `tooltips` 6/6.

### Backfill — v0.0.15 → v0.0.21 (shipped 2026-10-25)

- **v0.0.21 "AUTO-HEAL"**: boot-time strategy sync, lane-health prune, lane refresh; 30 s session-create window; 60 s stall budget; clean rebuild from scratch; providersStrategy reconciled. Battery 64 PASS / 0 FAIL.
- **v0.0.20** — auto-heal boot, provider sync, lane refresh (superseded by v0.0.21).
- **v0.0.19** — free strategy remodel (NVIDIA verified models, Nemotron banned, one free strategy) — now RETIRED by v0.0.22.
- **v0.0.18 / v0.0.17** — strategy sync, lane refresh, classifier planning, lane-health diagnostic; WebSocket port pre-check.
- **v0.0.16** — 60 s grace, SSE backoff, lane-health prune, DB auto-repair (missing `session_input` table), 402 as dead lane.
- **v0.0.15** — mini-task mini-card, MCP sync on mount, one-click diagnostic bundle, tool disables under the 128-tool provider limit.

## [v0.0.14] — 2026-10-24

**"THE HONEST LANE"** — the app was not broken by a bug; it was broken by five faults that multiplied. The GO plan's monthly quota was spent and nothing knew it, the walker threw away the provider's own error (it read `stderr`; v2 emits errors on `stdout`), five walkers ran the same hop at once, a Portuguese "planeje e execute" classified as `simple / no-planning` (so Apollo narrated instead of writing the plan), and the shell ran Turbopack in dev with `loading: () => null` on every panel (a blank pane looks like a dead dashboard). All five are fixed, with the evidence pinned in two new suites.

- **THE V2 ERROR TRUTH (`parseJsonEvents`)**: OpenCode v2 reports provider failures as STDOUT events — `{"type":"error","error":{"type":"provider.quota","message":"Go usage limit exceeded","retryAfterMs":392658000}}` — while `stderr` stays EMPTY and the process exits 1. The dispatcher built its message from `stderr` only, so five hops parked with the classless `error: "exit 1"`. The stream is now parsed first: the class, the provider's words and its `retryAfterMs` all survive, and an error event marks the run FAILED even at exit 0 (the `provider.no-route` + exit 0 specimen).
- **THE LANE FAILOVER (`src/lib/lane-health.ts`)**: a durable registry of what each model lane can do right now (alive / quota / no-route / rate-limit / auth), written by both the hop dispatcher AND the chat session, persisted at `~/.olympus/lane-health.json` so a restart does not re-learn a monthly cap the hard way. A LANE-DEAD class no longer retries inside the dispatcher (retrying a 4.5-day quota burns the whole crescendo budget) — the SAME hop re-posts on the next healthy lane for that god, the applied lane always first. Only when every lane is dead does the hop park, and it parks NAMING each lane and its cause.
- **THE CAMPAIGN LOCK (`src/lib/hop-runtime/walk-lock.ts`)**: five concurrent walks of hop `f0-1` in ninety seconds produced contradictory durations in the same second and a hop state rewritten by whoever finished last. One campaign per lane is now enforced on disk (atomic `wx` create, pid + boot id + heartbeat, steal-on-death, release never deletes a stolen-from lock). A second send answers "já existe uma campanha caminhando nesta lane" instead of forking a silent second walk.
- **THE PT-BR PLAN CLASSIFIER**: "Planeje e execute o desenvolvimento do AIME" became `complexity=simple, needsPlanning=false`, so the `[OLYMPUS-PLANNER]`/`[OLYMPUS-DESIGN]` markers were never injected and Apollo narrated. The Portuguese plan/build imperatives (planeje, desenvolva, implemente, construa, monte/crie/fazer + o projeto|app|sistema|site|dashboard) and the Portuguese architecture vocabulary are now architectural, with no over-trigger on short prompts.
- **THE LANE-AWARE POOL CAP (`maxHopsPerPoolFor`)**: the per-pool ceiling stays 2 for `nvidia-*` free pools (the #POOL-CONTENTION cure) but a paid/plan lane rides the full global cap — otherwise a single-lane strategy (every god on one OpenRouter lane) would be pinned to 2 concurrent hops for its whole life.
- **BYOK — `byok-deepseek`**: a new strategy family for the user's OWN paid key: all ten gods on DeepSeek V4.1 Flash v1017 (1M ctx / 393k out, $0.15/$0.60 per 1M). Deliberately NOT `custom-*` (hard-restricted to free models by the money-safety guard); mirrored in all four places `check-strategy-sync` verifies, and the guard now covers the prefix instead of silently skipping it. `apply-strategy` also records the strategy in `llm-providers.json`, so the LLM Strategy panel can never again show `free-hybrid` while the config runs `go-budget`.
- **THE RUN-STATE API (`/api/olympus/run-state`) + the StatusBar pill**: "is it working?" now answers from PROCESS evidence (walk lock pid + heartbeat, hop state on disk, lane health) instead of the 3-minute activity window that made a healthy 8-minute hop read as idle. RUNNING / PARKED / IDLE / UNVERIFIED, and a ⚠ when lanes are dead.
- **PRODUCTION BY DEFAULT**: the app ran `next dev` for the whole UAT because `isDev = !app.isPackaged`, so every dashboard click triggered an on-demand compile under load. A source run now serves the standalone build by default (`--dev` / `OLYMPUS_DEV=1` opt back in, a missing build degrades to dev, and a staleness check warns when the artifact predates the source tree).
- **VISIBLE PANEL LOADING**: all 27 dynamic panels used `loading: () => null`. `PanelLoading` renders a gold spinner + the panel name, so loading reads as loading and a failed chunk falls through to the error card instead of an empty rectangle.
- **GPU FALLBACK TTL**: the marker was forever, so one bad driver week left the Three.js brain rendering on the CPU ("OLYMPUS está bem travado"). It now expires after 7 days, `--reset-gpu` retries immediately, and the runtime no longer calls `disableHardwareAcceleration()` after ready (the errors.log specimen).
- **THE PREVIEW SPAWN ROOT**: the dev-server GATE validated a lane root (it read `package.json` there) while the manager spawned from the SLUG-derived path — a different, empty directory (the stale `aime-uploaded-files-aime` note home). The manager now accepts the gated root and wins with it.
- **Gates**: battery **61 PASS / 0 FAIL / 1 declared SKIP** (62 suites, incl. the new `lane-failover` 18 assertions and `walk-lock` 13), `tsc --noEmit` 0, electron `tsc` 0, `check-strategy-sync` 11/11.

## [v0.0.13] — 2026-10-24

**"THE IGNITION"** — the AIME campaign never walked, and the reason was not the "seam" Apollo kept reporting: the plan was in the workspace LANE while the post-run read the project NOTE HOME in the vault. The walk now reads the plan where it was written — the real 23-hop AIME plan walks 23/23.

- **THE ROOT SPLIT (the AIME 00:00–00:11 specimen)**: the intake creates the project note at `~/OLYMPUS-VAULT/02_Projects/aime`; the warm session's cwd (and the planner's write) is `~/.local/share/olympus/workspace/aime`. The post-run resolved `reconcileProjectPath(slug).path` → the NOTE HOME, found no `dispatch-plan.json` there, and returned **silently** (a follow-up turn is `expectPlan=false`). Six "continue"s, zero hops, zero telemetry — and Apollo could only see "no hop-state anywhere", which was true because the walk never read the plan. The planner marker had the same split, so the plan kept landing in a root the walk did not read.
- **`pickPlanRoot()` (`src/lib/hop-runtime/walk-root.ts`)**: the deterministic resolver used by BOTH the planner marker and the post-run — 1) the first candidate holding `dispatch-plan.json` wins; 2) else the first holding `plan.md` (the planner's working lane); 3) else the first existing directory; 4) else the caller's first choice (a fresh planning turn polls there). Candidates are ordered lane-first (the dispatch cwd), then the note home. When the root moves, the turn says so: "Plan root resolved to <lane> — the project note home <vault> had no plan."
- **THE PROOF, ON THE REAL PLAN**: a fixture dispatcher ran the actual AIME `dispatch-plan.json` (23 hops, 30 declared artifacts) through `maybeWalkThePlan` on a copy of the lane → **walked: true, completed: 23/23**, 241 ms, the DAG's file-exists checks green. New suite `walk-root.test.mjs` (S1–S6) pins the resolver, including the real AIME path.
- **THE REFUSAL WAS RIGHT**: Apollo's four "I cannot dispatch by hand" answers are the EXECUTION LAW working as designed (a hand-dispatched hop fights the watchdog — the 00:49 specimen). The law stays; the ROOT was the defect. With the plan read where it exists, the post-run ignites the walk on the next prompt — no manual dispatch, no re-planning, no state loss.
- **Gates**: battery **60 PASS / 0 FAIL / 1 declared SKIP** (61 suites, incl. walk-root), `tsc --noEmit` 0, eslint 0, `npm audit` 0, `check-strategy-sync` 10/10.

## [v0.0.12] — 2026-10-24

**"THE RELIABLE FREE"** — the 23:08 AIME run exposed that the free roster was riding a **quota-dead lane**: the Zen free models answer "Free usage limit reached" while the GO-plan lanes, NVIDIA and OpenRouter work. The roster is rebuilt on the lanes that actually serve, and the session setup no longer aborts to the one-shot lane.

- **THE LANE CENSUS (live probes, 2026-10-23 23:xx)**: ✅ `opencode-go/beam-free` (GO free), ✅ `opencode-go/deepseek-v4.1-flash` (GO flat plan — included, no per-token charge), ✅ `nvidia-glm/z-ai/glm-5.3` (NVIDIA free), ✅ `openrouter/thinkingmachines/inkling:free`, ❌ `opencode/deepseek-v4.1-flash-free` → **"Free usage limit reached. Connect a provider or subscribe to OpenCode Go…"**. The v0.0.11 roster put Apollo, Hephaestus and Callimachus on that dead Zen lane — every AIME turn failed there.
- **THE ROSTER v3 — GO-first, Zen-free last**: Apollo/Atlas/Artemis → **GO Beam 1.0** (1M/131k) with **GO DeepSeek V4.1 Flash** second; Athena/Dionysus/Hermes → **OpenRouter inkling** (1M/262k out); **Hephaestus/Persephone/Callimachus → GO DeepSeek V4.1 Flash** (included in the flat plan — the user's pick for the vault, still reserved first); Prometheus → **flint-v1.0** (235k out). The **Zen free lanes remain only as the last-resort column** (quota-gated, honest). Without a GO plan the resolver falls to the NVIDIA free (GLM-5.3 1M / MiniMax / Muse Glimmer / GPT-OSS) and OpenRouter free lanes — the same distributed pantheon.
- **THE SMALL LANE FIX**: `small_model` (title generation + compaction) was `opencode/deepseek-v4.1-flash-free` — **every turn burned the dead lane before the turn even started**. It now rides `opencode-go/beam-free` (free, quota-safe) with OR/NVIDIA fallbacks.
- **THE SESSION SETUP TIMEOUT**: a cold serve can take >10s to accept `POST /session`; the 10s default aborted the setup ("Session setup failed (This operation was aborted) — using one-shot run") and dropped the whole turn to the one-shot lane, which then hit the same quota wall. The create now gets **30s**.
- **Gates**: battery **59 PASS / 0 FAIL / 1 declared SKIP** (60 suites), `tsc --noEmit` 0, eslint 0, `npm audit` 0, `check-strategy-sync` 10/10; end-to-end probe through the real warm path (read + answer) returns code 0 on the GO Beam lane, and the live `opencode run` probes for GO Beam, GO DeepSeek, NVIDIA GLM and OpenRouter inkling all answer OK.

## [v0.0.11] — 2026-10-24

**"THE TOOL LOOP"** — the AIME field run exposed the last turn-completion bug (a finished `tool-calls` wave taken as the turn's end, killing live runs with "the model produced no answer"), and the Free Hybrid roster moves to **DeepSeek V4.1 Flash as Apollo's planner** — the strongest free tool-caller — over Beam's wide window.

- **THE TOOL LOOP FIX (the AIME 21:55 specimen)**: the v2 turn is idle only on a **terminal finish** — a wave completing with `finish=tool-calls` is the tool LOOP (the runtime executes the tools and re-prompts the model), not the answer. The old check accepted it, so the poll declared the turn done ~1s after the last tool output and failed with "the turn ended without assistant text (finish=tool-calls)" while the session was still alive (three consecutive AIME runs). The final readback also names the mid-loop shape honestly ("the turn ended right after a tool call, before the model produced its answer — resend to continue"). Regression: `w1-turn-completion` **S9** (tool-calls wave completes at +1.2s, the text lands at +5s, the run must wait and return code 0).
- **THE FREE ROSTER v2 — DeepSeek-first**: **Apollo → `opencode/deepseek-v4.1-flash-free`** (the benchmark cost-benefit king, strong tool-calling) with **Beam 1.0 (GO)** as the wide-window second; **Atlas → GO Beam** (1M/131k dispatch plans); **Artemis → Zen Beam**; **Athena/Dionysus/Hermes → OpenRouter inkling** (1M/262k out); **Hephaestus → Zen DeepSeek V4.1 Flash**; **Persephone → north-mini-code** (64k out); **Prometheus → flint-v1.0** (235k out); **Callimachus → Zen DeepSeek V4.1 Flash**, still **reserved first** so the user's pick survives the lane cap. Every god also carries GLM-5.3 Flash (Zen) + GO Beam as universal late fallbacks.
- **THE TWO-PASS RESOLVER**: the task-fit gods claim their lane BEFORE the fallback gods — a god merely falling back can never displace the god the lane was chosen for (the Zen-only case put Hephaestus on flint because Athena had taken the last DeepSeek slot; now calli/Apollo/Athena hold DeepSeek and the rest spread). GO-only resolves all 10 gods to the GO Beam lane; Zen-only stays entirely on Zen ids.
- **THE NVIDIA DEEPSEEK 4.1 PROBE (honest)**: NVIDIA's catalogue (`GET /v1/models`, HTTP 200) lists `deepseek-ai/deepseek-v4.1-flash`, but a real chat completion **aborts at 60s** (three attempts across the day, including tonight) — it is catalogued, not servable. It is **not** wired into the roster; the NVIDIA fallback column keeps GLM-5.3 (1M, probe-verified), MiniMax M3.1 Flash, Muse Glimmer and GPT-OSS-20B. The servable DeepSeek 4.1 free lane is OpenCode's.
- **Gates**: battery **59 PASS / 0 FAIL / 1 declared SKIP** (60 suites, incl. the new S9), `tsc --noEmit` 0, eslint 0, `npm audit` 0, `check-strategy-sync` 10/10.

## [v0.0.10] — 2026-10-23

**"FREE HYBRID"** — the three free splits become ONE strategy that reads every free source the user registered (OpenCode GO free, OpenCode Zen free, OpenRouter free, NVIDIA Build free), resolves the best lane per god and per TASK, spreads the load, honours user pins — and gets stronger with every API added.

- **THE ONE FREE STRATEGY (#216 — COST-4, implemented)**: `free-hybrid` replaces `free-openrouter` / `free-big-pickle` / `free-nvidia-build` as the single free strategy. A **per-god roster** (`FREE_HYBRID_ROSTER`, mirrored in model-strategies.ts + apply-strategy.js) ranks every god's lanes best-first; `resolveFreeHybrid()` picks the first AVAILABLE source, spreads load (**≤3 gods per lane**) and applies `~/.olympus/free-hybrid-overrides.json` pins ("o usuário pode modar"). With **zero** sources the apply refuses with registration guidance — never a config that cannot serve one request. The three old ids remain as **deprecated aliases** (saved configs keep working; hidden from the picker).
- **THE ROSTER FIT — each god on the model built for its task**: Apollo → **Beam 1.0** (501B MoE, 1M ctx) as planner; Atlas → **Beam 1.0** on the Zen pool (1M/131k out) for dispatch plans; Artemis → Beam (deep reasoning, 1M); Athena → **inkling** on OpenRouter (1M/**262k out** for whole pages); Dionysus → inkling (262k out for suites + evidence); Hephaestus → **DeepSeek V4.1 Flash** (the benchmark cost-benefit king); Hermes → inkling (1M for integrations/research); Persephone → DeepSeek V4.1 Flash (migrations + SQL); Prometheus → **flint-v1.0** (262k ctx/**235k out** for long IaC); **Callimachus → DeepSeek V4.1 Flash** (the user's explicit pick for the vault).
- **THE SOURCES, PROBE-VERIFIED against the live CLI catalogue (2026-10-23)**: **GO free** — `beam-free` (1M/131k) is the GO plan's only free lane; **Zen free** — `beam-free` (1M/131k), `deepseek-v4.1-flash-free` (200k/32k), `flint-40b-free` (262k/64k), `glm-5.3-flash-free` (200k/32k), `mimo-v2.6-flash-free` (200k/32k); **OpenRouter free** — `inkling:free` (1M/262k), `inkling-small:free`, `north-mini-code:free` (256k/64k), `flint-v1.0:free` (262k/235k), `xing4.0-29b-a4b:free` (262k/235k); **NVIDIA Build free** — GLM-5.3 (1M), MiniMax M3.1 Flash, Muse Glimmer 30B, GPT-OSS-20B (**NO Nemotron — the ban, forever**; the deepseek-v4.1-flash NVIDIA lane stays DEAD per #191). The first roster draft trusted the cached model list (`~/.cache/opencode/models.json`) and the live preflight REFUSED five ids the catalogue does not serve (`opencode/minimax-m3.1-flash-free`, `kimi-k2.5-free`, `cat-jam-free`, `deepseek-v4-flash-free`, `opencode-go/minimax-m3.1-flash-free`) — the roster was rebuilt against `opencode models` and the preflight is green.
- **THE INCENTIVE, SPOKEN HONESTLY**: the resolver logs the detected sources, the lane chosen per god (with the task-fit reason) and what a missing source would unlock ("add opencode → DeepSeek V4.1 Flash, Kimi K2.5 (262k out), MiniMax M3.1 Flash (512k out) on Zen") — more APIs = a stronger free, visible at apply time.
- **THE GO PRICING TRUTH**: the fallback table carried the Zen prices for the GO deepseek lanes — `opencode-go/deepseek-v4.1-flash` **$0.30/$1.20 → $0.15/$0.60** and `deepseek-v4-pro` **$1.32/$3.96 → $0.66/$1.98** (live catalogue 2026-10-23). Exact cost accounting on the cheap workhorse.
- **THE PICKER + MIRRORS + SUITES**: Settings shows ONE Free Hybrid card (the legacy ids hidden); both model maps, the hooks context and the apply ship the same roster (`check-strategy-sync` **10/10**); new `free-hybrid.test.mjs` (S1–S9: full-power == static, NVIDIA-only pantheon, per-source resolutions, load spread, pins, alias normalization, $0 pricing, live-catalogue ids, TS↔JS roster parity); `free-pantheon.test.mjs` rewritten to assert the doctrine on the NVIDIA-only resolution; `apply-noop` + `free-lane-generator` fixtures made hermetic against host env keys.
- **Gates**: battery **58 PASS / 0 FAIL / 1 declared SKIP** (59 suites), `tsc --noEmit` 0, eslint 0, `npm audit` 0, `check-strategy-sync` 10/10, `overlay:compile` green.

## [v0.0.9] — 2026-10-23

**"THE FIELD POLISH + THE EDITORS + THE PAIR FOUNDATION"** — the six-wave field campaign (true idle, the poll diet, the exact-cost split, the Beam flagship, the dispatch DNA, premium chat UX), the OpenCode v2 plugin migration, the overnight auto-queue, and the v0.0.9 device foundation: the OriginKit budget, the editable preview URL, the re-verified editor bridge (extension packaged), the first-run proof, and the pair protocol probed end-to-end.

- **W1 — TRUE IDLE + NAMED ABORTS (#172 #173 #174 #175 #176 #178)**: v2 message readback goes through one normalizer (`{data:[…]}` envelope, newest-first) — the bare `/session/{id}/message` URL was serving the SPA's HTML (200), silently parsing to zero messages and hanging the poll. The poll now requires two idle readings ≥1s apart on a message from THIS turn (an early tool-only wave is no longer the end of the run); the final readback picks the newest TEXT wave and classifies the finish (error/aborted/length/content_filter) — reasoning-only waves fail with a named cause instead of "Run ended with no output"; watch-resume shares the readback + envelope; the active-run registry aborts live runs with a named reason and a 401 re-resolves the serve handle; a strategy switch during a live turn DEFERS the warm-server kill and names it; project naming strips the `[Uploaded files: …]` manifest; Electron main gains EIO/EPIPE guards + a GPU-crash fallback (`--olympus-disable-gpu` on the second child-process-gone). Suite: `w1-turn-completion.test.mjs`.
- **W2 — THE POLL DIET (#195 #196 #197)**: reasoning deltas buffer at 150ms (no per-token array map); auto-scroll throttles at 250ms near-bottom; VisibleMessage/MessageRenderer memoized. Hidden panes and hidden windows stop polling (editor/vault/cost/root/activity); the 1s god tick drops to 5s and the compact-brain clock runs only during countdowns. Server tails go byte-offset incremental (design-review, episodes feed+bus, vault walk cached 60s); the activity route uses `fs.promises` and backs off to 10s when files are missing.
- **W3a — THE EXACT-COST SPLIT (#179 #180 #181)**: `cost.jsonl` rows carry `source` (`sdk-event` real vs `estimate`); the v2 `session.step.ended` is captured (the bridge synthesizes the v1 step-finish shape and carries the last step agent). `readRealCosts` splits real/estimated spend, counts only real steps as requests, keeps reasoning/cache-write tokens, and the 5h cap tracks real spend only. The 100/100 placeholder token guess is gone. Pricing moves to `src/lib/model-pricing.ts` (live `~/.cache/opencode/models.json` first, the dated 2026-09-28 table as fallback, unknown = `$0` honestly). The status bar shows Real + estimated.
- **W3b — THE BEAM FLAGSHIP + DEEPSEEK V4.1 FLASH (#190 #191 #192 #193 #194)**: `free-big-pickle` becomes **Free Beam** — all 10 gods on `opencode-go/beam-free` (Beam 1.0 501B MoE A23B, 1M ctx, $0; requires the GO plan; `OLYMPUS_BIG_PICKLE_MODEL` stays as legacy override). GO Balanced moves dionysus+persephone to DeepSeek V4.1 Flash ($0.15/$0.60, 1M/384k); GO Budget moves every volume god to it while Apollo stays GLM and Atlas stays Hy3 (both sacred). `free-nvidia-build`: the dead gemma volume lane (20s timeouts) retires — atlas+callimachus+vault+small_model move to the probe-verified minimax-m3.1-flash. The OpenRouter free list prunes the 429/dead gemma+laguna ids (the nemotron ban enforced in the ranking). **The lane-probe learns the harness-only classes**: GO/Zen lanes are probed with `x-opencode-session`; 400 MissingSessionID, 403 FreeTierError and 401 api_key_expired are quiet alive-for-us verdicts while a genuine OpenRouter 401 still fails. All mirrors + the sync checker updated (9/9).
- **W4 — THE DISPATCH DNA (#182 #183 #184 #185 #186 #187 #205)**: the VibrationalSignature now carries end-to-end — `olympus-dispatch` composes the intent vector + constraints + success criteria, the dispatch-tracker attributes tool calls to the open dispatch, and the outcome lands in the Arsenal Resonance log. New `/api/olympus/dispatches` (live + history), the episodes route grows the DNA, the dispatch-graph renders it, and the Activity Timeline + Brain Atlas 3D + God Panel consume `useDispatchDna` (the god card shows the dispatch's intent, confidence, and outcome). Suite: `w4-dispatch-dna.test.mjs` (303 lines).
- **W5 — PREMIUM CHAT UX (#204 #206 #207 #208 #210)**: **the language law** (the user's language is the conversation's language — never a translation layer), **@god addressing** (type `@athena` to address a god directly; the classifier routes it), **HITL riders** (the gate toast carries the plan's acceptance criteria + the rider controls), **the chat queue** (send while a turn runs — queued messages ride the next turn in order, never lost), and **the Design Studio** (`/api/olympus/design-studio` + the studio panel: the design lane's brief → tokens → sections handoff inside the app). Suite: `w5-ux-chat.test.mjs` (252 lines).
- **PLUGIN-V2 — the Effect API migration (#188)**: adapters export `{id, setup}` via `module.exports` and map the v1 hooks onto the v2 session/permission/tool domains; compiled output moves to `.opencode/plugin-dist` (out of the v2 auto-discovery path) while sources stay in `.opencode/src`. Five plugins the v2 runtime covers natively retire (ecc-hooks, superpowers bootstrap, go-cache, skill registry, context-cache — #189). Doctor, install script, strategy presets and tests follow the new paths.
- **OVERNIGHT + THE PINNED UPDATE LANE (#211 #212)**: unattended plan walks auto-approve the HITL gate (recorded honestly), parks auto-resume within a bounded env-tunable budget, and the morning digest + one `live.jsonl` row per wave land when the campaign settles (`hop-runtime/overnight.ts`). `@opencode/cli` + `@opencode/plugin` pin to `^2.1.4`, `OPENCODE_DISABLE_AUTOUPDATE=1` on every spawned CLI, update status/apply API + header badge, postinstall stub repair. Suites: `overnight-queue.test.mjs` (23), `opencode-update.test.mjs` (20).
- **THE ORIGINKIT BUDGET (#198)**: the free key allows 10 fetches/day; nothing counted them. The counter persists beside the MCP state (`originkit-budget.json`, local-midnight reset), the `permission.ask` hook refuses the 11th fetch synchronously with the reset time (a refusal never inflates the count), GET/POST `/api/olympus/originkit-budget` (429 at 0), the `[OLYMPUS-DESIGN]` marker carries N/10 to the gods, and the References tab shows a 15s-polled chip. Suite: `originkit-budget.test.mjs` (17, both copies).
- **THE LIVE PREVIEW URL BAR (#202)**: the preview URL is editable — Enter pins it (per project lane, persisted), Escape/reset returns to the probed dev server, invalid input is refused inline (never a silent fallback), and a pinned URL renders the frame even when the default port probe is down. New `src/lib/live-preview-url.ts` (http/https only). Suite: `live-preview-url.test.mjs` (13); the dev-server-probe G3 pin updates to the `frameUrl = customUrl ?? effectiveUrl` contract.
- **THE PREMIUM CHAT COMPOSER (#203)**: the composer is a textarea (Enter sends, Shift+Enter breaks a paragraph, grows to max-h-48 then scrolls); user messages keep their newlines. Reference images STAGE as a chip instead of auto-sending a synthetic "I uploaded…" prompt — the image rides the next real message (or the next queued message), and the transcript persists per conversation so a reload restores what the user was reading. The upload route gains a guarded GET (`?path=`) that serves saved `reference-images/` back to the restored transcript. Suite: `premium-chat.test.mjs` (14).
- **THE EDITOR BRIDGE RE-VERIFIED (#199)**: live evidence, not narration — the Terminal Bridge boots on 127.0.0.1:3740, writes a 0o600 token, answers hello/pong/sessions, rejects a wrong token with HTTP 401, and both the editor status route and `olympus terminal --status` see it; detection/resolution is pinned for all four editors. The vscode-olympus extension was unpackageable (vsce requires `media/icon.png` + a local LICENSE) — both added (a dependency-free PNG generator), so `npm run package` now yields the vsix. the living guide records the honest matrix: verified surfaces vs unverified ones (no VSCode-family editor on this machine; no marketplace credential). Suite: `editor-bridge.test.mjs` (17).
- **THE FIRST-RUN PROOF (#201)**: a fresh HOME + empty vault drives the REAL v2 plugin entry — the session context hook evaluates the first user message, emits `olympus_instinct_gate`, and appends the row to `05_Auto_Learning/shortcircuit-log.jsonl`; `getShortCircuitStats` aggregates it. The Terminal Bridge boots on the same fresh HOME and answers hello. Suite: `first-run.test.mjs` (8).
- **PAIR-1 PHASE 1 — the pair protocol probed (#200)**: the installed v2.1.4 CLI's pair lane, first-hand: the API is HTTP Basic (username `opencode` + the service password from `~/.config/opencode/service.json`); `opencode pair` (managed service required) issues a one-time 5-minute `/auth/connect/<token>` link that answers JSON (token) or, with `Accept: text/html`, a 302 + a port-scoped HttpOnly cookie. A paired device POSTed `/api/session/<id>/prompt {"text":…}` (`delivery: steer`) into a campaign session and both credentials read the same transcript. `docs/research/pair-protocol.md` records the feed + gate doctrine (one campaign session, in-app link minting, paired-device badge, deny-by-default for remote dangerous actions, unattended lanes refuse remote approvals, `--remote`/OpenTunnel behind a consent card) and names the phase-2 gaps. Suite: `pair-protocol.test.mjs` (10).
- **THE v0.0.9 VERSION SWEEP**: VERSION + package.json + package-lock, the status-bar fallback, the vscode/zed extensions (0.0.9, repackaged vsix), the `olympus-craft` MCP server info, README/BENCHMARKS/CREDITS and the extension READMEs re-stamped. The M7 badge pin now compares package.json to VERSION (release-agnostic — the hard-coded 0.0.8 equality retires).
- **COST-1 — the free-first cost remodel (the plan)**: `docs/research/cost-strategy-remodel.md` — the multi-provider architecture (Zen free → NVIDIA NIM → OpenRouter `:free` → DeepSeek V4.1 Flash paid as last resort), the workload decision matrix, the SE/ENTÃO failover tree with 80%/100% budget thresholds, the financial scenarios (US$ 5.91–59.10/mo paid vs US$ 0.30–5.91/mo at 90-95% free; the GO/ Zen Pro break-evens), the risk register, and the 6-phase implementation plan. **The probe-first finding:** the briefing's NVIDIA `deepseek-v4.1-flash` lane is DEAD (20s timeouts, #191) — the verified anchors are GLM-5.3, MiniMax M3.1 Flash, Muse Glimmer 30B and GPT-OSS-20B; Apollo stays GLM (sacred), and a `cost-first` mode needs explicit acceptance. the living guide now carries the 2026-10-23 free-lane truth (Beam, inkling planner, the NVIDIA rotation) and the COST-1 pointer.
- **SECURITY — the 19 Dependabot alerts cleared (+1 at the release cut)**: the full inventory (6 critical / 7 high / 7 moderate / 2 low — npm's own count; 19 Dependabot alerts) and its remediation are in `docs/research/dependency-security-2026-10-23.md`. Seventeen alerts are fixed by leaf-package overrides (nanoid 3.3.18/5.1.16, lodash-es 4.18.1, katex 0.19.0, shell-quote 1.12.0, seroval 1.6.8, solid-js 1.9.17, effect 4.0.1, source-map-js 1.2.2, http-cache-semantics 4.3.0); the two Withdrawn advisories (sprintf-js, braces) are dismissed as inaccurate. **The release gate caught a 20th: the zod advisory (GHSA-mrhx-c7xc-m3w5, high) that entered the registry after the sweep** — cleared by the scoped override `@opencode-ai/plugin → zod 4.6.7` (a plugin downgrade was the alternative `npm audit fix` proposed and was refused). **Then the new `security.yml` gate itself caught the 21st on the release commit: the Electron advisory GHSA-jr5w-w6x2-84p9 (high, <44.9.1) — electron 44.9.0 → 44.9.1**, rebuilt into the shipped v0.0.9 artifacts. **The Dependabot rescan that followed surfaced 8 more on the dev/build paths**: undici (GHSA-xjj6-f33q-929c / GHSA-4qv8-2p9j-2685 — 6.29.0 → 6.29.1 and 7.30.0 → 7.30.1 via per-parent overrides; 8.12.3 was already patched), fast-uri (4 advisories, 3.1.8 → 3.1.9) and @azure/msal-node (GHSA-xcx6-jx8p-x3h5, 6.0.1 → 7.1.0 in the vscode extension's build tool — the vsix re-packaged green as proof the tool still works). **`npm audit` → 0 vulnerabilities of every severity** in both lockfiles; `.github/workflows/security.yml` + `npm run security:audit` gate future drift weekly and on every lockfile change. No Excalidraw downgrade, no application-code change.
- **THE BUILD DIET (#209)**: the release-cut build sat for minutes copying **7.8 GB** into `.next/standalone` — Turbopack's dynamic-FS tracing (the lane/config reads use `path.resolve(process.cwd(), …)`) treated `dist-electron/` (the PREVIOUS packaged build), `.git/`, `docs/`, `extensions/` and the field-report markdown as runtime inputs, so every release grew by the size of the last one. `next.config.ts` now declares `outputFileTracingExcludes` for those trees (none is read by the Next server at runtime; electron-builder reads its inputs from the repo). Measured at the cut: `.next/standalone` **7,868 MB → 501 MB** and the packaging step dropped from a multi-minute copy to seconds; the shipped artifacts land at AppImage **459 MB** (from 655 MB), `.deb` 553 MB and `tar.gz` 650 MB (comparable to v0.0.6 — the app's own asar is the weight now, not the traced repo). The old packaged tree is archived outside the repo (`~/.olympus/build-archive/`), never traced again. Verified the packaged standalone boots: `node resources/next-standalone/server.js` → "Ready in 0ms" on a probe port.
- **Gates**: `npm run battery` green across the full suite (every new suite named above), `tsc --noEmit` 0, eslint clean, `npm audit` 0 (all severities), `overlay:compile` green, `electron:compile` + `build:linux` green on the release cut (AppImage 459 MB + .deb 553 MB + tar.gz 650 MB produced from the 501 MB standalone). The pre-flight probes: `opencode 2.1.4` loads all four plugins (overlay + router + dynamic-context + apollo-reasoning) in both the repo lane and the app workspace lane, and a real `opencode run` on `opencode/beam-free` answered `PROBE-OK`/`PROBE-2` with zero ToolRegistry errors after the changed-files fix.

## [v0.0.8] — 2026-10-21

**"CRAFT-VENDOR"** — the Craft Apps move from live-site embeds to DOWNLOADS INSIDE OLYMPUS: the self-hosted web builds vendored on our disk (no login, auto-update ON), the native portable lane, the OLYMPUS-built `olympus-craft` MCP, the real app logos, and the stale-version badge fix the user caught next to Compact Brain — plus the field-tested harness cures (three field specimens, one builder walk, all green).

- **W-O ORPHAN-CURE (the 16:04 field specimen — the warm lane’s death)**: the app re-opened, the pidfile was gone, the port-scan ADOPTED yesterday’s orphaned serve BLIND — a v2-passworded serve whose `/config` answers 200 unauthed, so the probe’s early-return said `authed:false`, the protocol resolved as v1, and `POST /session` answered **405** — the whole warm lane dead, every task forced onto one-shot. The cure: **the v2 fingerprint BEFORE the early-return** (`/api/info` without auth = 401 = a passworded serve we hold no key for) → the verdict rides the EXISTING orphan-kill branch (`findPortOwnerPid` + `killStaleServe` + respawn). **The one-shot re-attempt lie**: the nudge killed the mid-stream stall at 150s and promised “re-attempting once” — but the close-handler gate `!receivedOutput` skipped the re-attempt for exactly that class (exit 130, the message lying); the re-attempt now fires on `nudged` regardless. **The fossil dispatch lane**: `resolveDispatchCwd` read the PURE workspace dir — one-shot fallbacks served the NEVER-SYNCED workspace config while apply-strategy rewrote the ROOT (the 17:33 specimen: the retired NVIDIA fossil kept serving); the dispatch lane now resolves through `resolveWorkspaceLane()` — the REFRESH-ON-DRIFT law (#LANE-DRIFT) on every dispatch, serve spawn AND one-shot. Plus the logo fixes: the “AC” monogram overlay removed (the letters sat ON TOP of the mark), and the app tiles’ letter fallback renders only on image error (never over the logo). Suite: `warm-stall.test.mjs` 21 pins (N1–N7).
- **W-X THE LIVE-LANE APPLY (the 15:38 specimen — the 429 day: the pre-flight caught the lane dead and the whole flow stalled behind it)**: the pre-flight probe did its job — 'HTTP 429' in 329ms — the OpenRouter north-mini lane had hit its daily cap, both turns stalled waiting on a dead pool, and the honest no-plan fired twice. **The probe-verified apply**: `buildOpenRouterMixed` now PROBES every lane it assigns (a 1-token live question, 12s bound) and NEVER ships a dead pool — a 429/dead candidate falls to the next; the 403 'agentic harness' answer means ALIVE-FOR-US (OpenRouter serves the inkling family only to coding agents — the raw probe 403s while opencode serves it fine; the probe-blind class is `ok: true` and the pre-flight stays quiet). **The nemotron BAN rides every pick** (the user's law, forever — the fresh list's top 3 are all nemotron; every candidate filter enforces it, and Callimachus left the old curated nemotron-nano for the inkling-small lane). **The #106 distribution** (the parallelism regression the battery caught): the first probe-verified apply collapsed all ten gods onto ONE pool (inkling) — the walker's per-pool cap capped walks at 2 and the parallelism died. The picks now DISTRIBUTE: apollo+atlas share the entry lane (the orchestrator exception — never a heavy code lane), hephaestus/athena/specialists ride a DISTINCT pool when one is alive; on a 2-pool day the map is inkling (apollo, atlas) + inkling-small (everyone else), and the cap test goes 3-concurrent green again. **The proof (17:43, live)**: the pre-flight SILENT on the inkling lane, the plan written DIRECT in 10s, the gate opened, and the walk ran 2/2 hops GREEN (athena 24s, dionysus 10s) with LANE-PROVEN on disk. The free-models refresh re-ran (stale since 10-16). All four mirrors swept to the inkling truth (sync 9/9); the planner-patience pin accepts the probe-verified planner class (glm / north-mini / inkling).
- **W-V THE PLANNER LANE (the 11:53 specimen — the Code Mode lottery, decoded from the binary's own source)**: the free planner was in CODE MODE — one `execute` tool + a catalog of MCPs/plugins, and the FILE tools (write/read/bash) are registered `codemode: false` = CLASSIC = **never in the catalog and never in its search**. The 11:53 Apollo searched the catalog for 'write', found nothing (correct — it isn't there), probed every broken plugin tool ('all failing with configuration errors'), and declared itself BLOCKED — while `write` sat available as a direct tool the whole time. The 02:15 session won the same lottery by calling write directly; the user's lost on the coin flip. **The cure — the deterministic flip**: `agent.apollo.permission = { execute: 'deny' }` — the source's own switch: denying execute drops the Code Mode entirely for that agent. Apollo (the planner — who by the Execution Law never dispatches and needs no MCP) now rides CLASSIC mode: write/read/bash direct, zero code-mode instruction, zero broken-catalog noise in the prompt. The other nine gods keep code mode (the MCP lane intact). The apply-strategy asserts the flip on every apply; the planner marker carries the belt ('YOUR FILE TOOLS ARE DIRECT — the catalog search will NOT find them; call write DIRECTLY'). **The POST-WALK PREVIEW** (the gap the final e2e exposed): the pre-walk trigger runs before the hops exist ('no HTML entry' was TRUE then) and nothing re-triggered after — the panel only went green on the SECOND prompt. The walk's completion now re-triggers the static preview on the SAME run. **The ORPHAN-STATIC cure**: a stale static server from a DELETED project held its port with a dead cwd (404s) while the adopt branch called it 'already serving' — an adopt now requires the manager's own state file; a stateless port owner that is one of OUR static-preview-server processes gets killed and respawned (never a foreign process — the /proc cmdline must name it). **The proof (the 13:49 e2e, free tier)**: the planner used `['read', 'shell', 'write']` — write DIRECT, zero execute, zero BLOCKED — the plan landed, the walk ran athena ∥ hephaestus ∥ hermes in parallel with narrated heartbeats, and the post-walk preview line fired. Suite: continuation-cure 30 pins (S14-S15).
- **W-U THE NARRATION-LOOP CURES (the 01:50→02:00 specimen — the free planner narrates, translates, and invents)**: **the PLAN-HARVEST** — the free planner NARRATED complete plans four turns in a row ('REESCREVENDO EM DISCO', 'RE-AÇÃO IMEDIATA') while the file's mtime stayed frozen; the freshness gate refused honestly every time, but the user was stuck in a narration loop. The cure: the route accumulates the turn's text and the post-run HARVESTS the narrated JSON (fenced or bare, sanitized + normalized) and writes it to disk — the model's prose IS the deliverable, the write-tool gap stops blocking the walk, and the harvest fires on BOTH gates (no-plan and plan-not-written). **the PLAN-NORMALIZE** (the 01:55 schema refusal): the fresh write carried 'determinístico' — the TRANSLATED enum — and 'design-score:7', an invented check class; the schema refused 4/4 hops on an ACCENT. Every plan (disk or harvested) passes the folding: enums accent-insensitive ('determinístico' → 'deterministic'), unsupported checks demoted to file-exists:<first-artifact> LOUDLY (the artifact verification stays real). **the ENTRY PREFERENCE**: the static preview picked chart-feed.html over dashboard.html (alphabetical) — index > atlas > dashboard > first. **the PT stopwords**: 'Crie AURORA PULSE Painel' — the imperative verb leaked into the derived name (crie/criar/construa/faça/pode/vamos now filtered). **THE E2E PROOF (the 02:15 run, free tier)**: the plan landed in 46s, the normalize demoted the invented check LIVE, the gate opened with FOUR gods, and the walk ran **athena ∥ hephaestus ∥ hermes CONCURRENTLY** (layout GREEN 38s while kpis ran 145s with narrated heartbeats at 52s/97s/142s, chart-feed GREEN 29s) → assemble → review+probe parallel → **6/6 hops GREEN**, dashboard.html 13.5KB REAL (not a stub), fragments + probe-report + design-review on disk, and the static preview serving the dashboard entry (probe 200, 'Aurora Pulse — Painel Pessoal'). Suite: continuation-cure 27 pins (S11-S13: the harvest, the enum folding, the check demotion — live tests).
- **W-T THE 00:53 SPECIMEN CHAIN (the echo without the write, the mid-walk kill, the silent hop)**: **the PLAN-FRESHNESS gate** — Apollo ECHOED a new plan in chat text but never WROTE dispatch-plan.json; the walk settled, found the STALE plan from a prior session (now parseable through the W-S sanitizer, complete with retired hop ids and malformed checks) and walked it. A plan whose file predates the planning turn never answers that turn: the honest refusal names the gap (`plan-not-written` — 'resend with the words: escreva o dispatch-plan.json em disco, sobrescrevendo'), and the stale file stays unwalked. **the WALK-STALL-RETIRE** — the W-N warm-stall bound (a TURN budget) stayed armed through the WALK: a hop running silently in its spawn for >180s tripped it MID-WALK and killed the stream over a healthy walk (the 00:56 death). The stall bound now retires with the turn's other timers — the walk bounds itself per-hop. **the HOP-HEARTBEAT** (the 'demora mt' cure) — every 45s each in-flight hop narrates its elapsed time ('running — 90s — the spawn works; the next event lands on completion'); a silent 2-minute spawn reads as work, never a hang. Plus the cosmetic: the static-preview line no longer prints 'ready: undefined'. **The projects reset per the user's directive**: atlas-dos-of-cios, atlas-dos-of-icios and eu-publicaria-isso deleted (the from-zero state returns); the orphan static server + the stale dev-server states cleaned.
- **W-S CONTINUATION-CURE + STATIC PREVIEW (the 23:31→23:36 specimen chain — the walk raced the planner, the plan corrupted, the state hybridized, and the front was invisible)**: **the classifier escalation** — a continuation that asks for NEW work (dispatch-plan / TRABALHO NOVO / new plan / numbered hop scope) is architectural planning regardless of length; the English-only architectural regex had missed the Portuguese scope and the >200-char gate demoted the whole new-work brief to moderate/planning=false — Apollo narrated instead of planning. **the TURN-SETTLE** (`maybeWalkThePlan` + `OLYMPUS_TURN_SETTLE_MS`, default 150s, narrated): the v2 prompt resolves a STEP EARLY — the old walk-check fired on the stale plan while Apollo's turn was still writing the new one (the hybrid-state maker); the walk now waits for the turn to settle server-side (`isTurnAliveServerSide` wired through the route). **the plan sanitizer** (the 23:32 'Bad control character' specimen): model-written plans carry raw line breaks inside string values — a string-aware repair pass escapes every control character inside literals BEFORE JSON.parse (the mechanically-repairable never refuses the walk); the planner marker now demands STRICT JSON. **the state machine** (the '12/5 hops GREEN' hybrid): the plan-to-state relation decides — parked∈plan RESUMES, all-plan-hops-done is the HONEST stale-complete echo (never the liar's GREEN at a fresh ask), unrelated completed ids RESET the campaign memory, and every summary counts PLAN-SCOPED ids. **the criterion-not-name gate** (the 'eu publicaria isso' junk lane): quoted acceptance bars and sentence-shaped phrases are NOT project names — the #144 distinct-name law no longer hijacks criteria; real quoted names (STARLIGHT CIDER) still route. **the STATIC PREVIEW**: an HTML entry with no package.json is the static lane — `scripts/static-preview-server.mjs` (zero-dep, MIME-honest, SPA-fallback, traversal-guarded) hosted by the manager's new `startStatic` on the note's livePreviewPort; the trigger auto-starts it and the Live Preview panel goes GREEN for atlas-class fronts. Suite: `continuation-cure.test.mjs` (19 pins incl. the live static-server probe).
- **The GLM-law cure (the battery catch)**: the planner-patience suite caught the free-openrouter pick violating the sacred law — **Apollo is always on the GLM family, never downgraded** (the AGENTS.md law; the planner is the quality bottleneck). The live probe (2026-10-21): the OpenRouter free catalog carries ZERO glm*:free ids — so the law lands on the NVIDIA GLM anchor (`nvidia-glm/z-ai/glm-5.3`, the #106 entry lane; the nvapi key mirrors automatically). The pick, the builtin default, and all four mirrors (model-strategies, apply-strategy, olympus-hooks, settings-dialog) cured in sync (check-strategy-sync 9/9); the step-lane bar pin accepts the #129 retirement (step-5-preview died from the catalogue — an absent lane is honest; a present one keeps the 32768 reasoning bar). The overlay rebuilt.
- **W-R THE FINAL CURES (the 21:03→22:31 builder sessions — four more specimens, all felled, the walk now runs SMOOTH end-to-end)**: **the free-tier planner clause** (the 19:27 stall): the 18:40 GLM-law cure had put Apollo back on the nvidia free lane — the exact lane that stalls first-byte on large planning prompts (now 4/4 specimens: 13:21, 16:04, 17:33, 19:27 — the user's 'thinking never works' complaint was this same hang: the reasoning never began). The probe-verified truth: ZERO glm*:free exists on OpenRouter today, and a stalled lane is not planning quality — the law's free-tier clause rides the strongest SERVABLE free reasoner (cohere/north-mini-code:free, the proven 7/7 planner), the GLM preference returning the moment a GLM free lands. The pin + the law text + four mirrors cured in sync (9/9). **The plan-write race** (the 20:11 specimen): the v2 prompt resolves after the FIRST step while the planner's dispatch-plan.json lands in a LATER step — the walk-check told the user 'no plan, resend' 80 seconds before the plan arrived; the post-run now carries a narrated grace window (OLYMPUS_PLAN_WAIT_MS, default 120s) and re-checks before declaring. **The verdict bound** (the 20:30 specimen): the post-park Atlas verdict dispatch sat in the critical path with NO wall-clock bound — a slow free-lane call held the whole walk summary (and the stream) hostage for 25+ minutes after the walk itself had resolved; the verdict is a nicety, never a gate (OLYMPUS_ATLAS_VERDICT_MS, default 120s — race + skip + narrate). **The craft MCP surfaces** (the craft-catalog park, 3 specimens): the hop spawns run at non-repo cwds where the opencode config discovery resolves NONE of the repo registry (probe-proven: the lane .mcp.json alone stayed invisible) — the craft MCP now rides the ONE surface every opencode process reads, the GLOBAL config, asserted idempotently by the lane self-healing (path anchored to the app root at runtime), plus the lane .mcp.json with relative node paths absolutized. **The final proof (the 22:23 run)**: catalog GREEN 31s (the thrice-parked hop, now carrying the vendored truth), logos GREEN 40s, design-review GREEN 23s, probe GREEN 33s — **'The plan is walked: 8/8 hops GREEN'** with the honest dionysus evidence pack (the SVG validated, probe-report.json, the pt-BR honesty report citing every source) and a clean stream close. Suite: warm-stall.test.mjs 26 pins (N1–N11).
- **The builder proof (the 17:39→18:15 walk — the field evidence)**: the full lane re-tested END-TO-END on the free tier — orphan killed + respawned, warm session created, Apollo’s planning turn completed, `dispatch-plan.json` landed (7 hops), the HITL gate answered ‘s’, and the walker walked **7/7 hops GREEN in parallel** (hermes on inkling-small:free, hephaestus on north-mini-code:free, athena on inkling-small:free — hops at 40s/97s/161s), producing the real deliverables: `atlas.html` (DOCTYPE + closed + 13 logo refs + the hero SVG + the 3 Pollinations artes), `gridcraft-atlas.csv`, `design-review.json`, and the dionysus evidence files (svg-validacao.txt included). Zero stalls, zero 15-minute deaths — the lane runs SMOOTH on free. The strategy note: the walk ran on **free-openrouter** (applied after the third NVIDIA first-byte hang — the free-anchor stall class is three-for-three on large prompts; `node scripts/apply-strategy.js --strategy free-nvidia-build` switches back).

- **W-M CRAFT-VENDOR** (the user's directive, 2026-10-21: "nós baixarmos cada aplicação lançada... sem necessidade de login, como um app baixado mesmo, com autoupdate ligada"): the **web lane (primary)** — every app publishes a self-hostable WebAssembly build (`<id>-web-<ver>.zip`, 7-14 MB; probe-verified 13/13 incl. FilmCraft — the v0.0.7 "hundreds of MB" deferral was the NATIVE estimate, the real web numbers are an order smaller). The manager (`src/lib/craft-vendor.ts`) downloads + **SHA-256-verifies** against the release `SHA256SUMS.txt` + extracts + **atomically swaps** into `~/.olympus/craft-apps/web/<id>/current` (one previous generation kept), and the new serve route (`/api/olympus/craft-apps/serve/[...path]`) hosts the build on the **OLYMPUS origin** — the pane embeds OUR copy, never theirs: no account, no login, works offline after install. **The native lane**: the per-OS portable build (Linux AppImage / Windows portable zip / macOS dmg via hdiutil — no sudo, no system install) into `~/.olympus/craft-apps/native/<id>/`, launched as its own OS window; a running native app is never replaced (the upstream launcher law). **Auto-update ON**: the background sweep (pane-lazy start, one timer) rides the `releases/latest` redirect (zero GitHub API quota — the craftcenter lesson) and re-vendors on new releases; the refresh button forces a re-check. **The live web lane stays as the honest fallback** (the W-G probe layer intact — the Get view offers it explicitly; never a dead frame). The menu reads **"Craft apps"** (the user's label). **The real logos**: the 13 official app icons vendored into `public/craft-apps/logos/` (each app's own icon, copied unmodified, MIT OR Apache-2.0 — `scripts/fetch-craft-logos.mjs` is the refresh lane); the Studio card originally kept the "AC" monogram — SUPERSEDED by the closing edits below (the user directed the official mark onto the card; CREDITS.md carries the trademark attribution).
- **W-M CRAFT-MCP**: upstream ships NO MCP (the org census: 66 repos, none MCP — craft-ai-integrations is the AI-provider layer) — per the user's directive ("se não tiver criaremos"), OLYMPUS builds **`olympus-craft`** (`scripts/mcp-craft-server.mjs` + `.mcp.json`): a stdio JSON-RPC server driving the vendored apps through the app route (one source of truth — the same manager + manifest the pane uses). Tools: `craft_catalog`, `craft_status`, `craft_install {app, lane}`, `craft_update`, `craft_launch {app, file?}`, `craft_exec {app, args}` (the upstream agent-ready CLI/JSON channel, headless). Free, local-only, keyless; the port rides `OLYMPUS_APP_PORT` (default 3737). The forge demigods (image-generator, 2d-asset-designer, 3d-asset-engineer) now cite the vendored lane + the MCP as their heavy-editor escalation.
- **W-M VERSION-STAMP** (the user's specimen: the badge next to Compact Brain still said v0.0.6): `status-bar.tsx` reads `window.__OLYMPUS_VERSION__` — which was **never defined anywhere**, so the fallback lied forever. The root layout now injects the real `package.json` version as an inline script — the badge can never go stale again (the fallback swept to v0.0.8 as the belt to the suspenders).
- **W-N FIELD-POLISH (the correction commit — the user's 13:21 specimen: a planning turn posted to a dead free endpoint burned the FULL 15-minute ceiling in total silence)**: the **WARM-STALL bound** — the warm lane had only the startup timer (defeated by OLYMPUS's own "dispatching…" log) + the max-runtime ceiling; a stalled turn now gets the LOUD diagnosis at `OLYMPUS_WARM_STALL_MS` (default 180s): the #129 free-anchor stall class named, the remedy spelled (resend — the warm session is preserved — or switch the free strategy), never 15 silent minutes. The **LANE-PROBE pre-flight** (`src/lib/lane-probe.ts`): one token asked of the active lane BEFORE the real turn posts — fire-and-forget (a healthy lane costs nothing; the live GLM lane answered in 2.9s on the re-probe — the 13:21 hang was transient cap pressure, the ORBITAL 17:44 class), a dead lane named in seconds. The **brave-search MCP** — the websearch lane for the FREE strategies (on GO the websearch tool rides Exa free; on free-openrouter/free-nvidia-build there was NO search lane): free tier 2,000 queries/month, `BRAVE_API_KEY` in the requirements map + the api-configs allowlist (the Originkit free-key pattern), the header census honest at 28 MCPs. Suite: `warm-stall.test.mjs` (14 pins — the stall bound, the exclusions, the fixture lane, the key surfaces).
- **W-N the finding logged honestly**: the spawned runs load WITHOUT the OLYMPUS plugins — the installed CLI's loader expects the **Effect-based v2 plugin API** (`{ id, effect/setup }` / `server()` entrypoints) while the repo's 9 plugins still ship the old Promise-hooks shape ("Plugin export is not a function" × every entry, the auto-scan rejections). Non-fatal for chat, fatal for the router/context-cache/reasoning machinery — the PLUGIN-V2 migration is its own v0.0.9 campaign (ROADMAP).
- **W-M the closing edits (the user's v0.0.8 directives)**: **the design lane moved home** — `2d-asset-designer` now rides **Athena** (the registry entry + the model lane qwen3.7-plus + the prompt house `.opencode/prompts/agents/demigods/athena/` + the dispatch-graph block + the AGENTS.md census — Hephaestus 21→20, Athena 13→14, the 122 total unchanged — the vault seed instinct relocated, the reload sentinel touched for the live dispatch). The **Studio card carries the official ArtCraft mark** (`public/craft-apps/logos/artcraft-icon.svg`, copied unmodified from getartcraft.com — the user's call) and **the credits grew to everything added**: the 13 apps each named + linked, the icon licenses, the mark's trademark attribution, and the craft-launcher laws OLYMPUS adopted (the releases/latest redirect, the SHA-256 verify, never-replace-a-running-app). The **added tooltips were removed** (off the OLYMPUS design pattern — the chips carry their truth in the label text, the a11y iframe titles stay).
- **W-M honesty sweep**: `docs/research/craft-apps.md` rewritten (the deferral is dead — SHIPPED with the real sizes + the trademark note), README + CREDITS + ROADMAP + ARCHITECTURE carry the vendored truth, `scripts/refresh-craft-apps.js` gained the web-asset probe (13/13 web builds verified per run). Suite: `craft-apps.test.mjs` extended to 22 pins (the vendored lane, the serve route, the MCP registration, the logos, the version stamp — fixtures, no network beyond the live probe pins).
- **W-M the v0.0.8-everywhere sweep** (the user's directive: "v0.0.8 em todo lugar"): the header + badge SVGs re-stamped (v0.0.8 · the honest counts — 27 MCPs, 9 plugins, 334 skills verified), README/BENCHMARKS/BUILD-AND-PUBLISH artifact names + examples swept, the extensions lane re-versioned (vscode package.json + README + the zed Cargo.toml/extension.toml — 0.0.3 → 0.0.8), the ancient "deferred to v0.0.2" Flatpak/Snap note made version-honest, the ROADMAP restructured (the v0.0.8 slot honestly consumed by CRAFT-VENDOR; the field-polish items carried to the v0.0.9 wave — the ladder to v0.1.0 is two releases), the `.mcp.json` plugin-array count corrected (9, not 10), and **the `migrations/` folder deleted** (an untracked 2026-10-02 Postgres experiment — `0001_create_user_preferences` — alien to the SQLite stack; zero code references, zero git history, confirmed deletable). The v0.0.7 GitHub release notes retro-filled with the real 0.0.6→0.0.7 story (the drafter's "No changes" was the direct-to-main commit shape, not the truth).

## [v0.0.7] — 2026-10-20

**"THE CRAFT INSIDE"** — the thirteen open-source ArtCraft apps embedded in OLYMPUS, the demigod naming law, React 19 back on the line, and the from-zero test state.

- **W-G CRAFT-EMBED** (the user's directive: everything inside OLYMPUS): the **Craft Apps pane** — the ArtCraft Studio (34k stars, MIT/Apache-2.0) + **all 13 Crafting Apps** (PhotoCraft, VectorCraft, FilmCraft, LightCraft, PdfCraft, EffectCraft, DesignCraft, FigCraft, WordCraft, SoundCraft, DeckCraft, CADCraft, GridCraft — Apache-2.0, github.com/storytold/*) embedded as live web builds (probe-green on ship day: **14/14 reachable, 14/14 embeddable**). The auto-update truth layer: the route probes reachability + the X-Frame-Options/CSP embed verdict on EVERY open (`scripts/refresh-craft-apps.js` is the maintenance lane); a frame-blocking upstream honestly falls back to the external-open chip — never a dead frame, never a stale catalog. The Atelier's artcraft button opens the Studio INSIDE the pane (the vault path on the clipboard for the handoff; the local install stays the strongest lane when detected); the craft-launcher joins the deeplink detections (the agents drive locally-installed apps via their upstream agent-ready CLI/JSON control channel — their own design); the vendored-offline WASM lane documented and DEFERRED with the size + toolchain honesty (docs/research/craft-apps.md). Suite: `craft-apps.test.mjs` (13 pins incl. the live 14/14 probe).
- **W-H DEMIGOD-RENAME** (the user's law: a demigod is a DESCRIPTION, never a mythic proper name): `pygmalion -> image-generator`, `argos -> vision-describer`, `daedalus -> 3d-asset-engineer`, `apelles -> 2d-asset-designer` — the full surface swept (files, registry, AGENTS.md, the vault instinct seeds — including the two the W-B registration had missed — panel strings, the VLM prompt persona, docs, the suites). **The community-research enrichment** (the user's standing rule, now in CONTRIBUTING's checklist: websearch the community BEFORE authoring any demigod — the tool's own agent rules, skills.sh, the ECC vault, the MCP repos): all four gained `Canonical Reference Patterns` citing the ArtCraft AGENTS.md doctrines (the honest model-comparison table, "build the scene before generating"), the upstream repos, and the ECC skills. The four also entered GOD_DISPATCH_CATALOG (rich task text).
- **React 19 HOME (#167 CLOSED)** — the coordinated renderer migration ran GREEN on the first full pass: react + react-dom 18.3.1 -> **19.3.1** (the line the October campaigns rode; the v0.0.5-era detour is over). Gates: tsc 0, the full lint clean, battery 42/42, build:app compiled with zero errors.
- **The from-zero test state** (the user's directive): the vault's 02_Projects cleared — every campaign (Lumina, ORBITAL, and the rest) removed for the fresh manual test (all regenerable from prompts; the parked ORBITAL walk went with it — its state is a test artifact, not a dependency). The freed disk: ~99GB (96% -> 49% used). **reports/ moved to .gitignore** (local-only campaign evidence; untracked from the repo, kept on disk).
- **W-J UI-REFERENCES** (the user's community picks, 2026-10-20): the curated component inspiration — **OriginKit** (250+ animated components; the official MCP at mcp.originkit.dev/vellumai, probe-verified 401-without-key) + **Skiper UI** (106+ un-common shadcn components, the Kowalski/Rauno motion-craft school). The catalog (`src/lib/ui-references.ts`, ~24 marquee entries with the honest free/premium split); **the [OLYMPUS-DESIGN] marker now carries the UI-REFERENCES block** (bounded — the gods pick at most ONE signature interaction per section, adapted to the design tokens, never a copied demo); **the originkit MCP by the full 8-step checklist** (remote, DISABLED, the FREE `ORIGINKIT_API_KEY` gate — 10 fetches/day, browse unlimited — in both requirements maps, cold-tier athena + hephaestus, the catalog chips, the vault-brain notes, the API Keys dialog field); **the References tab in the Craft pane** (the searchable catalog for the USER — the live demos embedded per the frameability probe + the copy-lane button); the ui-designer / 2d-asset-designer / image-generator enrichment (the websearch rule executed); `docs/research/ui-references.md` — **the never-vendor doctrine** (OLYMPUS carries the WHAT + the demos + the fetch lanes, never the component source; Skiper premium = paid upstream, link-only). Suite: `ui-references.test.mjs` (16 pins).
- **W-L hygiene + W-K the release law**: the release-title law enforced — every release titled exactly **"OLYMPUS v0.0.x"** (v0.0.7/v0.0.6 edited; the release.yml gained the deterministic post-publish title step — the drafter never sees PR merges so the plain title is enforced explicitly); the version stamps swept (ARCHITECTURE/README/CREDITS v0.0.3 -> v0.0.7); **CREDITS grew the v0.0.7 upstreams** (model-viewer, Excalidraw, mcpollinations, REA, three.js + the Craft Apps + the UI-references sections); **ROADMAP rewritten** — the shipped v0.0.3-v0.0.7 arc + the v0.1.0 plan (**PAIR-1 #170** the phone lane + **EDITORS-2 #171** the extension audit — both filed); the scripts audit verdict: no dead scripts (the diagnostics + campaign tools all live — selftest-campaign.mjs IS the from-zero test driver); PR #169 superseded (follow-redirects 1.16.1 landed box-side). Gates: tsc 0, lint clean, battery 43/43.
- **THE PLUGIN CURE (the user's 2026-10-20 specimen: "7 plugins failed" on every opencode v2 open)** — OpenCode v2's auto-discovery scans `.opencode/plugins/` and tried to load the RAW TypeScript sources (`.ts` files + source subdirectories) that only compile under the build tsconfig — 7 crashes on every launch. The fix: the sources moved to `.opencode/src/` (outside the scan), the COMPILED JavaScript copied into `.opencode/plugins/` (what v2 loads), `superpowers.js` renamed to `superpowers.mjs` (the ESM import fix), the `opencode.json` plugin array points at every compiled entry, and the 3 test suites' source paths updated to the new location. **Probe: `opencode plugin list` shows all 7 loading clean; `opencode run` responds with zero failures** (the "7 plugins failed" banner is gone). The doctor's Calimachus check (#40) also cured — it now accepts the v2 applier's inline prompt shape (was a false-positive warning).
- **The v0.0.7 release** — the version stamped (VERSION, package.json, the header SVG); the re-cut with the W-J/W-L/W-K arc; the CI assets; the plain title enforced by the workflow itself.

## [v0.0.6] — 2026-10-19

**"THE FORGE COMPLETES"** — the Atelier grows its third dimension, its RAG reaches every god, and the pipeline flows both ways.

- **FORGE-3D** (#163): the embedded 3D viewport — @google/model-viewer (Apache-2.0) + three.js 0.183.0 (the pinned peer — 0.186 was a doc slip): the GLB assets (the t2-3D generation lane's output) render with orbit/zoom/auto-rotate in the Atelier's 3d view; the honest fallback for non-GLB assets names the deep-link lane (Blender/ArtCraft for the heavy work). The `3d` button rides the asset sheet.
- **RAG-AGENTIC** (#164): the semantic retrieval reaches EVERY god's context — `composeHopPromptWithRag` (the async twin, additive to the sync contract) fuses the #150 vec layer + the #84 instinct RAG: every hop prompt carries the vault's prior-asset art direction ("style of my previous assets" as a planning input), keyword-honest without a key, semantic with one. Live-probed: the red-minimalist + anime-portrait assets surface as prior context.
- **PIPE-1** (#165): the asset-inject route — POST /atelier/inject copies a vault asset into `<project>/public/assets/` (kebab-case, root-relative — the check-9 contract), collision-suffixed never overwriting, and the **exit gate check 9 verifies the injected asset ships** (probe-proven: inject → check 9 PASS on the live gate run).
- **BLENDER-MCP-1 + COMFY-LOCAL-1**: the MCP registrations (ahujasid/mcp-for-blender + comfyui-mcp) — disabled-by-default honest (probes at spawn), the GPL tools stay separate processes.
- **REA-MCP + JET** (#166): the v0.0.6 evaluation items — probe-first, committed only on green. **REA GREEN, WIRED** (2026-10-19): `mcp.rea` in opencode.json (`npx -y rea-agents@6.7.0 mcp`, MIT, DISABLED by default — the #155 honest-optional pattern; probes at spawn, Linux needs procps `ps`) + the optional-MCP line in Artemis's vault-brain arsenal (the ROADMAP's reverse-engineering + reference-analyzer lane). Probe evidence: rea@6.7.0 live on Node 22.23.1; `rea doctor` honest (the native engines Hopper/Ghidra/IDA absent — the optional lanes); the real probe — `analyze-javascript-application` on a fixture Electron app produced a sealed Evidence record (modules, the ipcMain Electron boundary, honest limitations) with NO analysis engine. **JET PARKED honest** (this box): the structured-decision lane is real (Apache-2.0; JSONL CLI + HTTP on the OpenRouter Decisions contract) but the build toolchain is absent (no mise/cargo/rustc/cmake; the build needs rust 1.98 + cmake + LLVM 22.1.8 + a ~700MB GGUF, no prebuilt releases) — the demigod authoring waits for a green `jet judge` run, the install campaign is the user's call (evidence: the #166 comment).
- **THE CONTINUATION-HEADER LAW** (the user's own specimen): 'Continue ORBITAL project ... a "next pass" countdown card' hijacked to the 'next-pass' project — the QUOTED FEATURE DESCRIPTION inside the brief won the intent over the explicit continuation naming ORBITAL. The cure (three layers): the continuation header suppresses quoted-string extraction entirely; a continuation with one slug-token hit in the HEADER ZONE (the first 80 chars) routes there directly, never the ask; feature vocabulary deeper in the brief is noise, never intent. All #110 intake fixtures green (the 22:30 specimen + the quoted continuation preserved).
- **#CTX-CUMULATIVE**: the context indicator pinned at 100% from the first turns — the session row's `tokens_*` are CUMULATIVE across turns (every turn re-sends the full context; 16,121,033 on a healthy ~107k session). The honest "current context" is the LAST message's `tokens.total` (v2 shape; aborted all-zero turns skipped by the > 0 filter), the cumulative sum only as the pre-v2 fallback. The `any`-typed fallback (`row` is `any`) silently un-narrowed `used` — wrapped in `Number()`, tsc green.
- **#DEMO-LOGIN**: the live preview surfaces the project note's `demoLogin:` frontmatter as a chip (an auth-gated preview never makes the user guess at the login form — the ORBITAL campaign's own `dana.whitfield@heliosdynamics.example / orbital-demo` was the specimen). The note is the user's territory — no value, no chip.
- **W-A RAG-CERT** (the v0.0.6-premio plan's first wave — the RAG actually configured, 2026-10-19): the audit found the skill index NEVER BUILT on this machine (the watcher probed a legacy schema, exited on every launch), the planner RAG dead, the hop query a shared 400-char mush, the instinct gate stubbed to Apollo, the short-circuit log writerless, and the Arsenal Resolver write-only. ALL CURED, RED-first (4 new suites: skill-index-refresh, shortcircuit-gate, arsenal-recon, atelier-keyfront + the hop-runtime RAG pins): (1) **the watcher is a debounced full-rebuild** (one schema, one builder — build-skill-index.js is the authority; self-heals an absent index, never exit-1s; the Electron spawn is the wiring); **the index is LIVE on this box: 337 documents, 5044 vocab terms** — the router's top-5 skill hints fire again (probe: react-performance/react-testing top hits for athena). (2) **The planner RAG wired** — `composePlannerRag` (zero callers before) rides the action route's planner turn: the campaign prompt's style words retrieve the vault BEFORE the plan. (3) **Per-hop retrieval** — each hop queries with its OWN slice (the campaign mush deleted); **the #84 instinct fusion at hop level** makes the CHANGELOG #164 "fused" claim true in code (the same proven-instinct block the demigod dispatches carry). (4) **The gate un-stubbed** — chat.params registers the REAL agent per session (the only hook that carries it); athena consults athena's pool, not Apollo's; **the shortcircuit-log.jsonl writer ships** — the Short-Circuit Health panel finally has data (tokens_saved honestly 0 until the resonance loop backfills real deltas). (5) **The Arsenal Resolver reads again** — olympus-dispatch composes the `[ARSENAL RECON]` hints block from the resonance log (38 live rows; quick-circuit at coherence ≥ 0.85; lean on no-match); dead config retired (searchByVector, the unread OLYMPUS_EMBED_* docs). (6) **The embedding key front door** — POLLINATIONS_KEY in the API Keys dialog (new Atelier section), the canonical api-configs store wins over the legacy atelier.json (one truth), and **POST /atelier/reindex + the panel's re-index button** expose the maintenance pass (reindexVault had zero callers — pre-key assets were never embedded). Gates: tsc 0, eslint 0, battery 35/35 green.
- **W-D MISSION-CONTROL-TRUE** (the v0.0.6-premio plan's second wave — TOTAL VISIBILITY made true, 2026-10-19): the dashboard audit found the running-hop render path DEAD, the whole-project time projection ABSENT, the brain-health KPI row zeroing itself on a poll race, the Plan panel emitter-less, three dead components, five dead routes, and the user's own specimen — the left god panel STUCK on Apollo. ALL CURED, RED-first (3 new suites: god-selection, tasks-telemetry, sync-map-retention): (1) **The god-selection fix** — a `selectedGod` store slice; the click WRITES it (toggle, the Parthenon precedent); the highlight SPLITS: the gold ring is the user's persistent SELECTION, the pulsing dot is the LIVE god; the empty-pane guard builds the god node before the graph loads; aria-pressed; the StatusBar fallback reads the selection (its comment finally true). (2) **The running hop is VISIBLE** — the walker persists `inFlight` (hopId + startedAt) in the hop-state on every launch/settle (the disk carries the campaign); the tasks join extracted to `src/lib/tasks-sheet.ts` (the route a thin shell) marks the inFlight hop RUNNING with startedAt + an honest telemetry-derived progress — the timer + bar light up in the Parthenon, Timeline, and Cost, and the fresh-first-hop "pending/0 active" lie dies (inFlight is ground truth, not the 30-min window heuristic). (3) **The whole-project projection** — `stats.projectedRemainingMs`, the honest CRITICAL-PATH model (per-god serial expected time — the pool serializes same-lane hops; running hops count down their elapsed; the max across gods, never a flat /3): rendered in the Parthenon header (N/M hops + parked badge + ~Xm left), the Timeline's new ETA card, and the parked walk_summary's RESUME contract ("~X min of projected work left"). (4) **The brain-health KPI row** — `brainHealth ?? health` on the God Intelligence Dashboard (the 15s subsystem poll was overwriting the brain payload; the zeros lie dies). (5) **The Task Sheet completes** — the derived $ per hop (tokens × the active strategy's rates, the honest $0 on free tiers) + the verify contract rendered (the plan's own checks as chips). (6) **Atlas the orchestrator's missing half** — on a PARK, the Atlas lane gets the failure context and writes a bounded verification verdict (`.olympus-atlas-verdict.md` + the `atlas_verdict` event + the summary line's first line); deterministic checks stay first and free; the verdict is non-fatal by contract. (7) **The Plan panel LIVES** — the action route's event wrapper maps the gods' `todowrite` calls to bulk `todo` events (plan-panel's normalizer eats them in one pass; the panel shipped with NO emitter). (8) **The Arsenal Resonance feedback loop is VISIBLE** — `arsenalResonanceByGod` + the aggregate mode on /arsenal-recon + the god-detail "Proven arsenal" chips (samples × confidence, the honest empty). (9) **The dead-surface cleanup** — node-detail-panel/skill-detail-panel/terminal-tabs deleted; five dead routes retired (metrics, recent-additions, delegations, projects/auto, vault/size); the glm-5.2 stale fallback → glm-5.3. (10) **#85 + #90 + #100 CLOSED** — the sync-map (386-entry hash-chained ledger) gets its READ side: GET /sync-map + the Sync Map panel (who is doing what + the chain-integrity header) on the activity bar; **#90 the retention policy** (env-tunable `OLYMPUS_SYNC_MAP_MAX_ENTRIES`, default 2000; past the cap the oldest entries ARCHIVE to sync-map.archive.json with the chain re-anchored at the archive boundary — archive + live verify as ONE continuous chain, nothing ever deleted); **#100 the Live Preview ↔ durable manager** — the manager truth layer on the live-preview route + start/stop routes + the panel's DevServerControls (start when nothing runs, stop only when the manager owns the server, honest pending states, the #105 probe doctrine throughout). Gates: tsc 0, eslint 0, battery 38/38 green.
- **W-E MCP-UNIFY** (the v0.0.6-premio plan's third wave — every MCP configurable in the MCP option, like the others, 2026-10-19): the pattern audit found the app's MCP Configuration panel reading `.mcp.json` ONLY — while godot/blender/comfyui/rea live in opencode.json's mcp block (the honest-optional tool lane whose own notes say "Settings or flip this flag"… a Settings they never appeared in). The cure, RED-first (suite `mcp-unify`): `src/lib/mcp-registry.ts` — ONE merged registry (`listMcpServers`: both files, a `registry` tag per entry, the opencode `enabled` flag surfaced, `_comment`/`_olympus_note` as the description) + `setMcpEnabled` — the DUAL-STORE toggle: a .mcp.json entry flips `~/.olympus/mcp-state.json` (the runtime gate, unchanged); an **opencode-native entry ALSO flips the surgical `enabled` boolean in opencode.json** (parse → flip the one flag → stringify, the strategy applier's own discipline — without it the toggle would LIE, opencode reads the flag at spawn). The list route is a shell; the state route delegates; the single-MCP detail route resolves opencode-native names (no more 404s); the panel renders the `oc` registry tag + the honest defaults (the four tool MCPs ship DISABLED — the default-on lie for opencode entries dies). Production probe: the panel now lists **24 MCPs** — rea/blender/comfyui/godot visible + toggleable "like the others". Gates: tsc 0, eslint 0, battery 39/39 green.
- **W-B IMAGE-GEN** (the v0.0.6-premio plan's fourth wave — free + BYOK image creation, the ladder that finally runs, 2026-10-19): the audit found the app's ONLY generation lane was the anonymous Pollinations endpoint (fixed 768×768, no model, no seed) and the entire GENERATION_LADDER was unconsumed data — no key entry anywhere, no editing lane at all, and pygmalion + argos ON DISK but UNREGISTERED (the 120/118 drift — roster-visible, dispatch-REFUSED). ALL CURED, RED-first (suite `image-gen`, 31 pins): (1) **The provider engine** — `src/lib/image-providers.ts`: the availability matrix (keys decide), the PURE request builders + the response parser (the three wire shapes: fal JSON `images[].url`, direct bytes, Google inlineData), keys read from the CANONICAL api-configs store with the legacy atelier.json fallback (canonical wins). (2) **The ladder LIVE** — `/atelier/generate` consumes it: free anonymous Pollinations as the always-on default (probe-green live: HTTP 200 image 28KB), the BYOK rungs behind keys — fal (SDXL Turbo ~$0.0002 drafts / FLUX schnell ~$0.003 / Nano Banana edit ~$0.02) + Google (Nano Banana via generateContent); a locked rung is refused HONESTLY (the key env named, never a silent fallback). (3) **The keys** — FAL_KEY + GOOGLE_AI_KEY join POLLINATIONS_KEY in the API Keys dialog's Atelier section (the allowlist + the three-field card). (4) **The gen box** — the model selector (locked rungs greyed WITH their key named), the seed field, the honest price badge per model. (5) **The img2img lane** — `POST /atelier/edit` + the asset sheet's edit button: the vault asset + prompt -> a NEW vault asset (the lineage in source; Argos re-tags; the free lane's no-edit is the honest refusal naming the key). (6) **The fal MCP by the full 8-step checklist** — opencode.json `mcp.fal` (remote mcp.fal.ai/mcp, DISABLED, probe-verified endpoint: POST initialize 401 without key — the auth gate works), FAL_KEY in BOTH requirements maps (the panel renders it LOCKED via the W-E merged registry; the mcp-gate mirror blocks at runtime), hephaestus cold tier + the dispatch-graph chip + the vault-brain arsenal note. (7) **The pollinations agent lane** — @pinkpixel/mcpollinations 1.3.1 probe-GREEN (initialize handshake verified live) -> registered in .mcp.json (surgical insert, zero churn) + hephaestus cold tier. (8) **pygmalion + argos REGISTERED** (the 120/118 drift dies: registry 120, disk 120, AGENTS.md census 120/19, the doctor's stale 118 prose fixed) + both **re-skeletoned per the house format** (Cognitive Style / Skills boilerplate / Quality Gates / Collaboration Signatures / Forbidden / Output Contract — the negative specimen class cured). Gates: tsc 0, eslint 0, battery 40/40 green, doctor green (120/120 registry=disk).
- **W-C FORGE-2D/3D** (the v0.0.6-premio plan's fifth wave — the 3D pipeline gets an input channel, the 2D forge sees its asset, the new-area demigods ship, 2026-10-19): the audit found a GLB could not ENTER the vault (upload gated image/* mimes) — so FORGE-3D was a viewer whose input channel was manual file copying; the "3d" button sent EVERY asset (images included) into model-viewer's error card; FORGE-2D never loaded the selected asset (initialData blank); and pygmalion named a "Daedalus pipeline" with no Daedalus in existence. ALL CURED, RED-first (suite `forge-23d`, 17 pins): (1) **GLB ingestion** — `model/gltf-binary` + `model/gltf+json` in EXT_BY_MIME, the upload route accepts them (with the `.glb` filename sniff for browser octet-stream mimes), the assets route serves `.glb` as model/gltf-binary (never image/glb), the drop zone takes `.glb/.gltf` — and the ingest is HONEST about Argos: model binaries skip the VLM pass with a named reason (tag by hand or via a note). (2) **FORGE-2D loads the asset** — initialData built from the vault bytes (fetch -> dataURL -> a real image ELEMENT on the scene, movable/scalable from first paint); the canvas still opens empty if the fetch fails (the asset never blocks the editor). (3) **The 3d button dispatches by mime** — glb/gltf -> model-viewer; images -> the honest labeled 2D LOOK in the same dark viewport (the error-card specimen dies). (4) **The 3D lanes documented honestly** — `docs/research/3d-lanes.md`: what ships NOW (ingestion + viewer + the Blender MCP lane), **TRELLIS PARKED with its real requirements** (microsoft, MIT — Linux + NVIDIA GPU >= 16GB + CUDA + the conda submodule campaign + the HF models; THIS BOX HAS NO GPU — no wiring until a green probe on real hardware) + **Meshy declared as the hosted BYOK candidate** (wiring deferred behind a key + the user's opt-in — no new paid dependency by default); the FORGE-3D error card names the lanes. (5) **The new-area demigods** — `daedalus` (3D asset engineering: GLB/mesh/Blender-via-MCP/the TRELLIS operator/the requirements-honest lane discipline) + `apelles` (2D: vector-before-raster, the forge-2d lane, the design-token discipline) — the FULL checklist: house skeleton, registry (122, hephaestus 21), AGENTS.md census, the seed instincts in the live vault, the reload sentinel; the doctor confirms 122/122 registry=disk. The B6 count pins in image-gen went CONSISTENCY-BASED (registry === disk, the living number — waves add demigods; no more frozen-count churn). Gates: tsc 0, eslint 0, battery 41/41 green.
- **W-F HOUSEKEEPING** (the v0.0.6-premio plan's closing wave — the dependabot set, the docs truth, the dead-doc sweep, the issue closures, 2026-10-20): (1) **The dependabot safe-set** (commit a7e5dde): zod 4.4.3→4.6.7, eslint-config-next 16.2.12→16.4.2, @alloc/quick-lru 5.2.0→5.3.0, electron 43.7.7→**44.9.0** (the manifest range moved, the `build:app` gate green — next build + the electron tsc + the postcompile all passed on 44), @types/react 19.2.18→19.3.0 — **react 18.3.1 HELD** (the 19.3.1 MAJOR parked honest per the ts-7 doctrine; the coordinated migration registered as **#167**, PR #160 closed-deferred with the rationale). The eslint-config bump surfaced REAL findings, all cured: `dist-electron/**` added to the eslint ignores (the builder's unpack trees were being linted — 103 phantom "errors"), and two genuine react-compiler violations in context-indicator.tsx (the latest-ref assigned during render -> moved into its effect; the ref-based call during render -> the prop called directly). PRs #158/#159/#161/#162 closed SUPERSEDED (their versions are IN the tree). (2) **The docs truth sweep**: every stale count corrected — 122 demigods (132 agents), **25 MCP servers** (20 .mcp.json + 5 opencode.json-native — the W-E/W-B registrations), 334 skills (README, ARCHITECTURE, AGENTS prose, bin/olympus.js, the header SVG), the three.js 0.186 doc slip → the pinned 0.183.0, and **CONTRIBUTING's demigod skeleton rewritten to the REAL house format** (the old Mission/Critical Rules/Workflow shape was the stale negative specimen; the new text carries the actual skeleton + the REGISTRY path — opencode.demigods.json, not hand-registered opencode.json — + the seed-instinct/reload-sentinel steps + the argos/pygmalion drift warning). (3) **The dead-doc sweep** (the user's marking ask): WORKLOG.md (a dead Aug-1 session log), QUEUE.md (the superseded session-queue doctrine — the issue tracker + this changelog are the truth), model-strategies-sample.md (zero consumers in the tree), RELEASE-NOTES-v0.0.2.md (the GitHub release + this changelog carry it) — all deleted; `planejamento-v0.0.4.md` moved to `docs/plans/` (the PT-BR historical plan out of the English root). The .gitignore audit: dist-electron + reports already covered, verified with check-ignore. (4) **Issue closures with live evidence**: **#142 CLOSED** (the root heartbeat — 319 events in the live bus, the latest at close time; the rootAgent default fix verified in the code), **#157 CLOSED** (the UAT-ATELIER acceptance — check 9 shipped in PIPE-1, probe-proven on the live gate run; the full drop->describe->forge->edit->inject->gate loop is one surface now). The open set is honest: #167 (react 19), #166 (JET parked), #140 (BENCH-2). Gates: tsc 0, eslint 0 (the full `npm run lint` — 0 errors, 0 warnings), battery 41/41 green.

## [v0.0.5] — 2026-10-18

**"ATELIER OF HEPHAESTUS"** — the art module is born. OLYMPUS understands images, generates them for free, and keeps every asset as searchable vault memory. Plus: THE OPENCODE V1→V2 REPLACEMENT IS COMPLETE.

### The v1→v2 replacement COMPLETE (the user's directive)
- **MAP-EVENT-V2** (#146): the live terminal feed translates the v2 event vocabulary (`session.step.started/reasoning.delta/text.delta/tool.called/step.ended`) into the v1 wire shapes — ONE downstream path for both protocols, so the liveness stamping, the god cards, the terminal feed, and THE STEP-FINISH COST CAPTURE all work on the v2 runtime. E2E proof through the full app stack: `step_start → tool_use → text → step_finish → action_done`.
- The stale v0.0.4 wave issues closed with commit evidence (12 issues); #141/#143 closed by the activation.

### The Atelier (the v0.0.5 core)
- **The Media Vault** (#149): drop ANY image from ANY AI — it lands in `10_Media_Vault/` with a frontmatter entry; **Argos** (the VLM cascade: Gemma 4 31B → 26B → dots-3-note, all `:free` on the OpenRouter key, NO Nemotron) describes + tags + names the dominant colors + suggests the use — probe-verified end-to-end ("vibrant, solid red… minimalist" + 8 tags).
- **Pygmalion** (#151, the free lane): text-to-image via Pollinations — probe-verified (24KB image in 7.3s, $0). The BYOK price ladder (SDXL-turbo drafts → FLUX → Nano Banana finals) is the strategy layer; the free lane carries today.
- **The Atelier tab** (#152): the gallery grid, drag-and-drop from anywhere, the forge box, the vault search, and the asset sheet (description, tags, color swatches, suggested use) — Olympus-styled.
- **Hephaestus** (#147): the forge god — an 11th agent + the Argos/Pygmalion demigod prompts under `demigods/hephaestus/`.
- **VISUAL-STRATEGY** (#148): the vision cascade + the generation price ladder as canonical strategy data.
- **The exit gate grows check 9** (#157): every referenced visual asset in a generated project must EXIST and render — the visual ship is structural now.

**The Atelier's tools (the second build arc, same release):**
- **The semantic search** (#150): sqlite-vec v0.1.9 pinned + loaded into better-sqlite3 (the KNN probe: perfect neighbors), the vec0 table behind media-vault-vec — the ONLY door. The embedding source: Pollinations /v1/embeddings (text-embedding-3-small, key-gated BYOK at ~/.olympus/atelier.json — a free enter.pollinations.ai key); without the key the honest keyword pass answers (the route reports its mode).
- **The Forge canvas** (#153): the embedded Excalidraw (0.18.1, MIT) — full-screen dark canvas from the asset sheet; save exports the scene as a PNG back into the vault. Heavy compositing deep-links out (by design).
- **The deeplinks** (#154): PATH detection (ArtCraft/Godot/Krita/Blender/ComfyUI) + the asset-sheet artcraft button + the WEB FALLBACK for ArtCraft (the honest Linux lane — probe-verified: app.getartcraft.com until desktop binaries ship). GPL tools stay separate processes, never embedded.
- **The pipeline MCP** (#155): the Coding-Solo godot MCP (MIT verified) registered — disabled-by-default (honest: probes Godot at spawn).
- **The skill pack** (#156): art-vlm + art-generate + ffmpeg-asset + asset-inject — the pipeline contract (root-relative refs so check 9 passes; NO Nemotron; honest lane/cost naming).
- **The battery catch** (a real bug): the GO plugin preset STRIPPED apollo-reasoning.mjs — the PLANNER-1 fix was gone on the paid lanes. Restored; the test now asserts the GLM family on any lane.

**The final cure arc (the user's free-test round):**
- **#129 closed — the rotation EXECUTED**: step-5-preview (the dead athena+hephaestus anchor) retired from all nine mirrors; both gods rotate onto gpt-oss-20b (probe-verified 200 @ 940ms — the strongest live survivor). The distribution law holds: apollo's entry lane unshared, the code pool at 3 ≤ 3, the heavy three span 2 pools. The dead nvidia-step family retired from the required set.
- **THE STRATEGY-RESPECT cure** (the "marked free but kept riding GO" specimen): a strategy switch now KILLS the warm serve (`killWarmServerForStrategy` — our child SIGTERM, an adopted serve guarded by alive + isOpencode + not-our-pid) + the pidfile — the next prompt cold-starts on the fresh config. The function split from `invalidateServer()` preserves the #61 transport-retry re-adopt contract (the fixture catch: the first draft broke S6 and even SIGTERM'd a pidfile-carrying-process.pid fixture — both cured, opencode-session 110 PASS / 0 FAIL).

## [v0.0.4] — 2026-10-18

**"Mission Control"** — the total-visibility release. The v0.0.3 bar was "it runs from the first prompt"; the v0.0.4 bar is **you SEE everything, live**: every task timed, every file clickable, every agent's own thinking, Atlas orchestrating on screen, Callimachus's lane unblocked, honest sub-agent counts, per-god light streams in the brain.

### The task sheet (W1)
- **The walker captures the child's OWN thinking** — the reasoning parts ride the `--format json` stream the walker already holds; every hop's telemetry row grows `reasoning` + `sessionId` (16KB cap; pre-0.0.4 rows degrade honestly).
- **`/api/olympus/tasks`** — the join layer: the dispatch-plan DAG × hop-state × hop-telemetry × the live feed's per-hop FILES. Per-god rollups, the active-lane resolver.
- **The TaskSheetModal** — click any task (a Parthenon row or a Recent Activity hop row): the agent's thinking above its writes, the files it touched (each chip OPENS in the user's editor via the Editor Bridge), tokens in/out, duration, retries, the directive, the artifacts, the verify contract, the parked reason.
- **The Parthenon god cards carry the god's task list** — status dot, the live second-ticking timer on running hops, tokens out. The chat's write/edit paths are clickable; read calls render a file chip.

### The visible orchestra (W2)
- **#142 — Callimachus's lane unblocked (the "Callimachus is dead" root cause):** `rootAgent` started NULL and only resolved from wire-agent fields opencode 1.18 often omits — the heartbeat lane died in silence (ZERO heartbeats in the bus despite ROOT_SESSION=1). The ROOT session now defaults to APOLLO by doctrine (`OLYMPUS_ROOT_AGENT` overrides) — the idle heartbeat fires, the 7-stage curation entry lives.
- **The Symphony bus joins Recent Activity** — dispatch outcomes + heartbeat transitions were invisible to every panel (their work rides the bus; the feed never carried it).
- **Atlas THE VISIBLE ORCHESTRATOR** — every hop transition lights his card ("walking: athena · worldmap"; PARKED = red). Apollo plans; Atlas walks; the Parthenon shows the division of labor.
- **Honest sub-agents on Cost** — hop children ARE sub-agent work; the column counts them live (the "0/N while campaigns ran" lie dies).

### The polish (W0+W3)
- The **working-gods strip**: the static "active god: Apollo" dies; the StatusBar shows every working god's ICON, side by side, blinking, no names — one shared `useWorkingGods` hook feeds the strip, the Parthenon, and the brain.
- **Per-god brain lights** — each working god's inter-neuron signals carry ITS OWN HUE (the signal palette): two gods working read as two distinct light streams.
- The **chat scroll hole** cured (overscroll-contain + the overflow chain); the **screen-collapse gap** cured (minSize 0 in focus mode — the chat expands FULL-WIDTH); the **TASKS counter** replaces the dead "Delegations 0" (hops ARE the delegations).
- **The opencode v2 assessment** (#141): the V2 HTTP API audit maps OLYMPUS-first surfaces — `session.diff` (per-task files as server truth), `session.message.list` (first-class thinking), `/api/info` (the dual-protocol probe). The adapter lane is filed; v2 is dev-branch (not on npm) — v0.0.4 ships on 1.18.10 with the join layers already shaped for the upgrade.

**The night-fix arc (the user's manual-test round):** the god-card task rows were `<button>` nested in `<button>` (invalid HTML — two hydration errors); they are now `role="button"` divs with keyboard support. **The progress bars:** every running task carries an honest telemetry-derived pct (elapsed vs the god's own median hop duration) — in BOTH the Parthenon god cards and the Recent Activity rows (one story, both panels). **The node glow:** working gods' neurons grow +60%, breathe with a live pulse, brighten, and carry their own hue — in both renderers (canvas2d pulse + GL buffer rebuild). **The live preview** opens in the user's DEFAULT browser now (only the app's own origin stays in-app). The logo version label: the stale hardcoded v0.0.1 → v0.0.4. In the wild: ORBITAL COMPLETED 13/13 via the resume path (16 hop rows, 1.14M in / 169k out) — the user's "finalizar ORBITAL" ask, self-fulfilled.

**The #144 DEEP CURE + the #145 hang cure:** the misroute's root cause was probe-verified (the project notes store the full original prompt as their description → every spec-shaped prompt shared the vocabulary → Jaccard 0.55 against an unrelated project → every new campaign routed into the old lane, contaminating it twice). **THE DISTINCT-NAME LAW**: a prompt that names its project (quoted, called/named, or the 'Build X — …' headline) with no known project carrying that name is NEW, period — verbatim → existing, partial (Lumina ⊆ Lumina CRM) → existing, two subsets → ask; similarity never overrides the user's words. +3 fixtures, the full #110 suite green. And the selftest's dev-server restart hang (the four burned 90-min budgets): the health probes had no timeout against a zombie port — now 5s-bounded probes + the port freed before the spawn + the bounded 180s failure; verified live (port freed → server UP in 4s). Both re-runs (ORBITAL from zero + AURORA in its own lane) walked on go-balanced as the in-the-wild proof.

## [v0.0.3] — 2026-10-13 (final cut 2026-10-17: the tag rides the release-hygiene pass — every improvement below is IN the release)

The fix-OLYMPUS-itself release. Two campaigns + five UAT rounds + the Design Intelligence evolution — the machine that couldn't deliver a project now delivers one, critiques it, and self-corrects.

### The Campaign Arcs

**PLANO-MASTER-1** (12 merges): the four UAT symptoms — OPACITY, CONTEXT, LOCAL, INTERACTIVITY — all dead with evidence. The plan is WALKED by the product flow (wire-the-walk), the orphan lane loses to the intake home (note-home), the dev-server has dignity (deps before spawn + staged patience), the planner contract rides inline, the HITL gates are wired (Pantheon + terminal), the build banner names both halves, the Lumina CRM acceptance test PASSED (14/14 hops walked, the house gate 7/7, HTTP 200, the URL live).

**HIGIENIA-1+2** (9 merges): 18 of 23 open issues closed — the guard's surface declaration, the GO-prose reconciliation (11 surfaces + the GO-CARD-PROSE lint), the battery contract (npm run battery), the root-lane kill-switch, the one-shot retry+watchdog, the crash-recovery reader, the instinct RAG wired into BOTH dispatch paths, the RLM learning loop run LIVE (the first empirical instinct promoted from real outcomes), the drift detector, the Callimachus certification mark EARNED, the CDP-vs-Playwright decision, the sizing matrix with live evidence.

**UAT-2 through UAT-5** (5 merges): the lane-root pin (the planner marker carries the ABSOLUTE home path), the gate short-circuit (regex matching for choice labels + the already-resolved path + the Pantheon walk trigger), the execution law (NEVER hand-build what the walker should walk), the .opencode symlink, the peak-hour evolution (OLYMPUS_HOP_VARIANT=low cuts thinking tokens ~83%), the conversation continuity, the continuation guard, the env-tunable max-runtime.

**DESIGN-INTELLIGENCE** (this merge): the anti-AI-slop evolution. The [OLYMPUS-DESIGN] marker (distinctive typography, bold accent, 3+ elevation layers, personality-required components, generic shadcn clones FORBIDDEN), the cultural context detection (PT-BR → Brazilian fixtures), the design-review gate (design-score:7 — the Athena critiques the output 0-10), the SELF-CORRECTION LOOP (the walker reads the review's fixInstructions, generates fix hops, walks them, re-reviews — max 2 iterations), the RESIDUE CLEANUP (the deliverable contains ONLY deliverable files), the page-styles extractor (CDP-adjacent visual data for text-only models — slop signals, font checks, spacing generosity, component quality signals from the served page).

### The Late Arc (2026-10-16 → 2026-10-17 — post-tag completion, IN this release)

**THE ANCHOR ROTATION + THE STRATEGY REDESIGN** (af60609 + c52d5ca): the kimi-k3 death (410 Gone from the NVIDIA catalogue) cured — all 10 gods redistributed across 4 LIVE anchors; the dead pools (kimi-k3, glm-5.3-flash, deepseek-v4.1-flash) retired; the new anchors (gemma-4-31b-it, gpt-oss-20b) wired; every tier re-anchored on the probe-verified 2026-10-16 catalog with all four mirrors + prose surfaces honest. Battery 28/0/2 + sync 9/9 + drift clean.

**#LANE-DRIFT + PLANNER-1** (fef9a0e + 40deb04): the lane copies REFRESH-ON-DRIFT, never created-if-missing; the peak-hour planning turn cured end-to-end — reasoning_effort=low ON THE WIRE (the chat.params plugin) + the watch-resume (no prompt pileup); the exact killer prompt went 20.6min/at-cap/output=0 → 2min33s with the full 9-hop plan written and verified.

**WALK-1 + PANTHEON-RAIL + SELFTEST-1** (6f20405 + a959405 + 41789a5): the overnight campaign chain cured end-to-end — the walk survives (hop-state from second zero + first-byte fast-fail), the continuation routes, and the execution law reaches EVERY turn; the 00:00:48 walk-budget kill cured + the Parthenon minimizes (icons only) with per-god FILES + the dev server adopts a live port; the full-campaign self-test probe-verified (8/10 hops delivered, build green in the lane).

**The #81 cost stamp** (this hygiene pass): the deterministic-spawn COST STAMP — the hop runtime stamps the spawning god onto the child's environment (`OLYMPUS_LANE_GOD`), so agent-less one-shot cost rows resolve the real god — never the catch-all 'global' — with zero event-ordering dependency; the ladder stays intact, the stamp is additive (telemetry-pulse 24/24, the unstamped control falls to 'global' by construction). Closes the D17/D20 class.

**The #96 form check** (this hygiene pass): the exit gate grows check 8 (dup-handlers) — a static pass over every JSX opening tag: duplicated props on ONE element (the silent-override class: `onChange` twice, JSX keeps the LAST silently, builds + renders 200 and the form misbehaves) fail the gate with the element + props named; zero false positives on the ordinary shapes; the bench corpus is now OPTIONAL (the cafeteria/escola assertions self-skip loudly; the #96 fixtures are local and always run).

**The hygiene pass** (this hygiene pass): the `ss` vacuous-green killed (the gate test's lingering-listener probe now DECLARED-skips when `ss` is absent, never fakes green); the battery header's stale project-exit-gate prereq corrected; 10 dependabot merges (typescript 7.0.2, opencode plugin 1.18.34, next 16.4.2, codemirror, tsx, react, @electron/rebuild, handlebars, the multi group, the radix group); battery 31/0/1 + tsc 0 + lint 0 + sync 9/9 at the close.

**The STALL-KILL cure (the 17:44 ORBITAL specimen — the first-prompt bar):** the alive-but-silent watch is BOUNDED, DECISIVE, and narrated now. The specimen: a planning turn's provider request hung mid-stream on the free glm-5.3 pool (alive server-side, zero bytes) — the old doctrine held the user hostage for 453s+ with one silent message and would have ended in a 10-minute max-runtime death the retry layer classifies as NO-RETRY. Both halves cured: a FIRST-BYTE hang (zero mapped frames since the POST for 180s, UN-scaled — a hung request is a hung request at any task size) and a MID-STREAM stall (the class-scaled stall patience + a 120s kill-bound, narrated every 30s with the live countdown) both end in the pileup-safe server-side kill (the #60 abort lands before the local abort — no zombie, no prompt pileup) and an automatic re-post via the #61 retry layer (stream_idle_timeout). Every stall now ends in a RETRY, never the no-retry death; the user always sees frozen-vs-building plus what happens next and when. The pure decision (`stallKillDecision`) is fixture-asserted 6/6 in the battery.

**The LIVE ACTIVITY cure + the neuron glow** (the dead-panel specimen — the user's own report): the Recent Activity panel said "episodes 0 · high impact 0 · delegations 0 · No activity yet" while the live feed carried 2,026 real events from his own ORBITAL run — the route read only `05_Auto_Learning/episodes/*.md` (a flat read that ALSO missed the vault's `<god>/` subdirectories, and the learning loop rarely writes episode files anyway). The route now reads `06_Activity_Feed/live.jsonl` as the PRIMARY source (last 24h, newest 400, tail-capped for path-size safety): every event becomes a panel episode with its god, action badge, the demigod NAMED on dispatches (`apollo → researcher`), real impact classes (dispatch/outcome/error/milestone = high; hop/classification = medium; tool_call = low) and true delegation counting; vault episodes stay as the secondary source, now read RECURSIVELY. The BRAIN GLOWS WITH REAL WORK now: the atlas polls the same feed and derives the set of gods with events in the last 3 minutes — the renderer's inter-neuron signal particles (previously random) bias to the working gods' neurons, firing ~2x faster with longer trails: Apollo planning = signals streaming from the frontal lobe; a delegation = pulses on the dispatching god. Probe evidence: 0 → 400 events, 9 high-impact, 2 delegations live at the check; build green (`✓ Compiled successfully`), and the build-blocking `tmp/ffprof-*` Firefox-profile residue (a Turbopack tracing death on the profile `lock` symlink) disposed per the zero-residue doctrine.

**The CI cure (V003-CI)** (the release-day chain): the Eval Harness had been silently red since PLANNER-1 (it only fires on `.opencode/**` + `src/**` pushes, so the dependabot merges never tripped it) — four causes in a chain, all cured with evidence: (1) the overlay compile — the #84 instinct-RAG dynamic import in `olympus-dispatch` rode 2 directory levels where the doctrine demands 3 (and the RAG had been silently degrading into its own try/catch at runtime — now it resolves for real), plus the extensionless `./vault-root` import fatal under NodeNext; (2) the `VERSION` straggler (0.0.2 vs the v0.0.3 tag — the Release gate's tag-match check); (3) the dead `ling-3.0-flash:free` specialist fallback in the free-openrouter apply — retired from the OpenRouter free list, caught red by the L4 catalogue preflight (the D19 net working as designed), replaced with `inkling-small:free` (1M ctx, live-verified); (4) the L4 skip knob (`OLYMPUS_PREFLIGHT_SKIP_PROVIDERS`) — a provider whose catalogue a CI runner cannot QUERY (no NVIDIA key) leaves the probe set LOUDLY, while queryable providers keep full dead-id strictness. Plus the 2026-10-17 anchor-health discovery filed as **#129** (step-5-preview dead from the NVIDIA catalogue; gemma stalled in the probe window; the rotation is user-pinned). Release + Eval Harness both green at the final tag; the GitHub release retitled clean (`OLYMPUS v0.0.3`).

### The Standing Rules Born
- #101: the close-out is a FILE on disk before any chat summary.
- #105: verified ≠ claimed — every green cites a probe.
- The execution law: when a plan exists, the HOP RUNTIME is the ONLY engine — the god plans, the machine walks.
- The design law: every component must have ONE distinctive detail. Generic shadcn clones are FORBIDDEN.

## [v0.0.2] — 2026-10-05

Every line carries its evidence pointer. The night's register: `docs/registers/ISSUES.md`;
full reports under `reports/m3r2-p1/`, `reports/m3r2-p2/`, `reports/bench-in-1/`, `reports/fix-1/`.

### Added

- **The dispatch spine, closed end-to-end (L1–L5 dead)** — free-tier configs grant the full 11-tool OLYMPUS overlay to every god (L1); every dispatch self-registers in the dispatch registry with {id, god, target, timestamp, directive hash, status} and an unregistrable dispatch fails loudly, never silently (L2); invoke directives are registry-curated per god — the generic `"apollo"` default is dead (L3); emission records are schema-validated before the directive is emitted (L4); the full chain fires end-to-end — god → `symphony-dispatch` → zero-loss Vault signature (checksum-verified) → live feed event → registry entry → auto-injected demigod (L5). Evidence: commits `83362e9` + `97c6997`; `reports/m3r2-p1/` (27/27 + 22/22 fixtures).
- **Atlas, the single writer** — the sync-map records EVERY prompt the system receives (project via the chat.message hook; dispatch via the tool's entry; broadcast via symphony-resonate) with the full lifecycle (received → routed → done/failed); only Atlas writes the map (unforgeable token + hash-chain tamper evidence); any god queries identical state. Evidence: commit `04c6c2c`; `reports/m3r2-p2/` (16/16 fixture).
- **The generated-project EXIT GATE** — `scripts/project-exit-gate.mjs`: seven deterministic checks (lockfile, `npm ci`, build, dev + `curl /` == 200 on a self-cleaned ephemeral port, zero absolute symlinks, imports-vs-deps, route composition). "A generated project runs on the first try" is now structural. Wired at BOTH points: the generator's done-condition (the delivery contract) and the driver's census — the byte-counting census is retired (D30). The bench estimates this gate would have caught 15/16 failures automatically. Evidence: commit `53b8a27`; `reports/fix-1/` (9/9 RED/GREEN fixture).
- **The delivery contract (prompt layer)** — composition-first, `npm view` version resolution, export-surface validation, lockfile, gate-as-done: `.opencode/rules/common/generated-project-delivery.md` + the campaign driver's prompt verbatim. Evidence: commit `53b8a27`; 35/35 wiring fixture.
- **THE PROOF (the headline)** — one fresh cafeteria-class landing ("Cafeteria Grão & Alma") regenerated end-to-end with the corrected pipeline and **passed the exit gate with zero manual fixes** — all seven checks green (lockfile, ci, build, dev HTTP 200, portable tree, imports declared, composed route). Evidence: `reports/fix-1/` F4 (gate output verbatim); the tree at `~/olympus-bench/fix1/projects/cafeteria-grao-e-alma/`.

### Fixed

- **D18 (dispatch_outcome never fires on one-shot exits)** — process-exit finalize in both gate paths; mid-flight deaths land `failed`, never dangle; a failed finalize write is loud and keeps the entry open. Evidence: `04c6c2c`; `reports/m3r2-p2/` E1 (16/16).
- **D19 (dead model ids break subagent spawns)** — the `nvidia/z-ai/glm-5.2` pin retired → `glm-5.3` (live-verified against the catalogue); apply-time catalogue preflight executes the binary directly, with the catalogue's own suggestions and a loud `--force` escape. Evidence: `83362e9`; fixture G1/G3/G4 22/22.
- **D21 (two vault env vars; the real vault leak class)** — `OLYMPUS_VAULT` is the one canonical variable; `OLYMPUS_VAULT_DIR` deprecated with a loud warning; all 14 overlay call sites migrated; shipped src/lib artifacts now SELF-HEAL (the overlay postcompile syncs them every compile — the D22 stale-artifact class is structurally dead). Evidence: `04c6c2c`; zero direct env reads, grep-proven.
- **P-E harness hygiene (D27)** — the driver's lane scaffold puts ALL harness artifacts (opencode.json, .opencode, transcripts, injection root) at the LANE level; deliverables carry zero absolute symlinks/paths. The F4 deliverable verified: zero absolute paths in source, zero harness artifacts. Evidence: driver.mjs:76-90; `reports/fix-1/` F2.

### Changed

- **D12 verdict (misattribution corrected)** — the repo's cost parser was never broken (`readRealCosts` reads the on-disk snake_case shape); the zero-rows parser was bench-driver-side. rev-1's unverifiable register claim retired. Evidence: `reports/bench-in-1/` E2.
- **D17 struck + re-opened** — the agent-present attribution ladder predates the claimed night; the observed agent-less one-shot rows need session→god linkage at deterministic spawn → Part 5 (with D20). Evidence: `reports/m3r2-p2/` E2.

### Also in this release (landed batch 13, on main since `6694a3f` — cited for completeness)

- **#61** auto-retry on transient provider failures (`{429, 500, 502, 503, 504, provider_overloaded, stream_idle_timeout}`; 2 retries, same warm session, loud #56-style exhaustion guidance). Evidence: commit `3ef01b5`; `reports/13/`.
- **#62** watchdog auto-nudge before kill + permission-pending rendered distinct from stall. Evidence: commit `32d8967`; `reports/13/`.
- **#63/#64/#65** continuation inheritance, round-cap + declared defaults, decision checkpointing. Evidence: `reports/13/BATCH-13-REPORT.md` (146 assertions).

### Release facts

- **Suites: 14 green** (agreement-metric, context-distill, task-classifier, telemetry-slice, autonomy-gate, opencode-session, checkpoint, findings-foldback, dispatch-spine, free-lane-generator, atlas-sync, project-exit-gate, generation-contract + the bench RED/GREEN run) — ~250 deterministic assertions.
- **E4 (live config)** — explicitly ACCEPTED as gated-generator-equivalent: the dry-run reports "No changes needed" (zero diff); `opencode.json` @ sha256 `fcaf7c13…`. Evidence: `reports/m3r2-p2/` E4.
- **D10 cause-(c) CONFIRMED live** — the god prompts' #64 round-cap semantics read as "end the round" in one-shot runs, and turns end at the output-token limit mid-kit (`reason: 'length'` in the transcripts); minimal resumes complete in one shot (the D16 dilution curve held all night). Evidence: `reports/fix-1/` F4 (all strikes verbatim).


### Known Issues

- **D31 — one-shot generation turns can end at the output-token limit mid-kit (`reason: 'length'`) and the #64 round-cap god-prompt semantics read as "end the round" in one-shot runs** (the live-confirmed mechanical twin of D10). Mitigations shipped in this release: the single-turn override clause in the generation contract, minimal-strike automated resumes (the D16 dilution curve's compliant shape), and the exit gate as the deterministic catch-all — but a model/budget sizing fix remains open (Part 4/5 scope). Evidence: `docs/registers/ISSUES.md` D31; `reports/fix-1/` F4 (three `reason: 'length'` cuts verbatim).

## [Unreleased]

- **PLANO-MASTER-1 CLOSE (2026-10-10): the campaign to fix OLYMPUS itself, CLOSED.** The 11-merge trail (the plan → the dependabot safe-set + the ts-7 park → the forensics → the orphan-lane cure → wire-the-walk → dev-server dignity → the inline contract + the thinking OBS → observability + the wired HITL gates → the acceptance walk) — all ff-only on origin/main, 12 of the 12 cap held. **The four UAT symptoms DEAD with evidence**; **#116–#121 filed, cured, closed** (the open set at close = the same 23 as entry, delta 0); the Lumina DoD MET (the house gate 7/7 + **http://127.0.0.1:3011 probe-green HTTP 200**, live durably); the machine green at close (battery 30/30 + tsc 0 + sync 9/9 + glm-5.2=0 + R4 byte-identical + the frozen pair zero-diff + 0 CJK in the campaign's total diff + zero orphans, the :3011 serve declared deliberate); the honest deviations ledger + the follow-ups disclosed (ts-7 parked with the peer-cap evidence; the 3 new dependabot PRs #113–#115; the thinking-variant wiring proposal; the multisession minimal slice). **The user's clean re-UAT (the original Lumina prompt, a clean terminal) is THE final gate.** `reports/plano-master-1/CLOSE-OUT.md` — on disk before this line's summary (#101).
- **PLANO-MASTER-1 B7 (2026-10-10): #121 — the acceptance test PASSED. LUMINA walked by the cured machine — 20 hops, the DoD met, the URL live.** The 19-hop plan that died on paper at the UAT's 13:47 was WALKED to completion by `walkPlan` through the product seam — **516,734 tokens in / 76,811 out, $0.00 on the free tier; 18 parked attempts honestly survived by resume (the disk carried the campaign); 34 source files in the VAULT HOME** — the full tree the user's prompt specified (landing, /login, /signup, /dashboard with KPIs + the rich leads table + pipeline, /leads/[id], the ui library, the single fixtures file). **The DoD: the house gate 7/7 PASS (npm ci, build, dev-curl-200, symlinks, imports, composition) + the trigger's own words: `probe-green ipv4 :3011 in 1ms` — the live preview at http://127.0.0.1:3011, THE port of the UAT's failure.** The acceptance test ALSO found and cured a real seam (#121): opencode resolves config from the CWD and the intake home carried NO config copy — the walk's first dispatch died `ProviderModelNotFound`, and this was the TRUE root cause of the UAT afternoon's two "dispatch-failed exit 1" hops (not just the dead deepseek lane). The cure: `ensureLaneConfig` in the walker (the #99 lane doctrine extended to the intake home), pinned RED-first. Three declared lane-aware plan edits rode the walk (the dead-lane reassignments; the 9-file base hop SPLIT per the spine's own small-hop doctrine when glm-5.3's default thinking twice ate the output budget before a single write — the B5 OBS biting in production); the 15-min hop ceiling raised to 30 via the R3 knob (zero code; a green 21-minute hop would have died on the default); the orphan lane DISCARDED with the reason on record (fixtures byte-identical in the home; the lane inert, never able to shadow again); the improvised harness residue removed from the home (copies preserved). Evidence: `reports/plano-master-1/b7-acceptance.md` + `b7/` (the driver, the original plan, the walk log).
- **PLANO-MASTER-1 B6 (2026-10-10): #120 — observability + the wired HITL gates. The OPACITY symptom dies.** (a) The build banner: `/api/olympus/build-info` (the renderer's git rev + the Electron main's compile date — BOTH halves) rendered once at terminal mount — the B1 verdict (c)'s mixed-build blindness dies. (b) The pool narration: every hop event carries WHO + WHERE + WHICH pool (`resolveGodModelLane` threaded through the walk bridge). (c) THE WIRED HITL GATE: a fresh plan opens the vault-persisted plan-walk approval gate BEFORE any dispatch — the SAME record the Pantheon toast polls AND the terminal question renders; approve/abort from either surface resolves it (no state bifurcation), and 's'/'n' typed in the terminal (PT-BR vocabulary incl.) hit the `resolvePlanWalkAnswer` short-circuit: the approving turn resolves the gate and WALKS the plan inline, no LLM turn burned on the approval word; aborted plans stay withheld; resumed walks skip the gate (the approval already happened). (d) The cross-session hop feed: the product flow opts in (`publishActivity`) and every hop lands in the durable activity feed — #85's foundation (cross-link posted); the live god panel tracks walking/done/parked. (e) The multisession proposal doc: the honest buildable-now (readers on existing surfaces) vs the incremental full arc (the per-god session pool deliberately last). GREEN: hop-runtime full — the child fixture proves the whole cycle (gate → approve → park with the resume contract → resume 2/2; abort withholds; no-plan skips; the pool pinned) · battery 30/30 + tsc 0 · the real vault verified untouched (the fixtures moved to a child process BEFORE any gate run could touch it). Evidence: `reports/plano-master-1/b6-observability-gates.md` + `b6-multisession-proposal.md`.
- **PLANO-MASTER-1 B5 (2026-10-10): #119 — the planner contract rides INLINE (F4), + the thinking-knob OBS (real, serializable, measured — wiring proposed, not snuck).** The F4 defect (the UAT verbatim): Apollo opened the orchestrator source at 13:43 to learn the plan contract — the marker pointed at `plan-schema.ts` instead of carrying it. The cure: the `[OLYMPUS-PLANNER]` marker now carries THE CONTRACT INLINE — a minimal canonical 2-hop plan example (shown, not described) + the hard rules (version 1, unique ids, one god per hop, acyclic after-edges, budgetTokens ≤ 16384 with 8192 the sane default, deterministic verify with file-exists checks) + "do NOT open any source"; ~280 bounded tokens on planning turns; the source-dive dies (pinned). The OBS (the #111 methodology, live on this box): OpenCode 1.18.10's `--variant` knob is REAL — NVIDIA's endpoint accepts `reasoning_effort` with a measured token delta (default 161 completion/643 reasoning chars vs low 28/ZERO — the #83 thesis confirmed at the wire, cross-link comment posted); it IS serializable in config — `variants: {"high": {"reasoning_effort": "high"}}` lands the param in the body (two green live runs), while the nested-`options` shape dies with `400 — Unsupported parameter(s): 'options'` (verbatim). The per-god default is a strategy-level change (R4 + the generator + the mirrors) — left UNBLOCKED and PROPOSED at the gate, not snuck into a batch. GREEN: hop-runtime full (2 RED pins → green) · battery 30/30 + tsc 0 · R4 untouched (scratch-config probes only). Evidence: `reports/plano-master-1/b5-inline-contract-obs.md`.
- **PLANO-MASTER-1 B4 (2026-10-09): #118 — dev-server dignity CURED, RED-first: deps BEFORE the spawn + the growing probe patience.** The s0 specimen, verbatim: the trigger spawned `next dev -p 3011` with the deps never installed (`sh: 1: next: not found` — the child died in ~1s, the terminal showed 15s of silence, no word of the death). The cure: (1) `ensureProjectDeps` in `start()` — deterministic (0 LLM), bounded (`OLYMPUS_DEPS_TIMEOUT_MS`, default 300s, the #107/R3 knob family), logged to the trigger log; skips when node_modules exists or the project declares zero deps (an empirical finding: npm does not even create the dir); a failed install = the HONEST REFUSAL naming the step + the log — never a spawned corpse, never a silent probe. (2) The flat 15s died — two env-tunable windows: the FAST window (`OLYMPUS_DEV_FAST_SILENCE_MS`, 15s) — a DEAD pid refuses in seconds, the death NAMED + the LOG TAIL surfaced into the terminal; the PATIENCE ceiling (`OLYMPUS_DEV_PROBE_PATIENCE_MS`, 90s) — a LIVE pid compiling a cold next + Tailwind gets the full window; the #105 doctrine text verbatim in both. GREEN: dev-server-manager 56/56 (A16 the install-before-spawn e2e · A17 the honest refusal, no pid ever · the knob pins) · first-prompt-intake full (the dead-child e2e: death named + log tail in ~2s) · battery 30/30 + tsc 0. Honest notes: the fixture parser NaN bug my RED exposed (both fixtures guarded), my driver-scope test bug caught by the battery (the R-deps pins). Evidence: `reports/plano-master-1/b4-dev-server-dignity.md`.
- **PLANO-MASTER-1 B3 (2026-10-09): #117 — wire-the-walk CURED, RED-first. The plan is walked; the completion line tells the truth.** The defect (the user's UAT verbatim): the planner emitted a valid 19-hop plan and the run ENDED there — "Task completed. writes 1" (the 1 write WAS the plan), 0 hops walked by the product, the walker living only in test harnesses + Apollo's improvised `walker-local.ts` copy. The cure: `src/lib/hop-runtime/post-run.ts` — `maybeWalkThePlan` in the route's post-run seam (after the dev-server trigger, before `finish(0)`): the lane's `dispatch-plan.json` is walked INSIDE the stream — hops narrated live (`hop_start`/`hop_done`/`hop_parked`, WHO the god + WHERE the lane — the walker's new optional `onEvent` bridge), concurrency ≤ 3, deterministic verify, park-on-exhaustion with the RESUME CONTRACT printed; the resume doctrine — the hop state on disk carries the campaign, the next successful prompt in the project resumes the walk. **THE INVARIANT:** `walk_summary` streams the honest line ("The plan is walked: N/M hops GREEN" / "Plan parked at hop X (reason) — RESUME: …") and the client's bare "Task completed" census is GATED on it — unwalked hops never read as completed. RED 4 named FAILs → GREEN: hop-runtime full (the park→resume→2/2 fixture + the honest no-plan skip) · battery 30/30 + tsc 0. Evidence: `reports/plano-master-1/b3-wire-the-walk.md`.
- **PLANO-MASTER-1 B2 (2026-10-09): #116 — the orphan-lane collision CURED, RED-first; + the panel-visibility rider.** The user's exact UAT case became the fixture: a live intake home in `02_Projects` + an orphan lane with content — today (`project-context.ts:231-235`) the note-stale decision handed the run to the orphan (the RED reproduced it at three seams: the resolver returned the LANE verbatim; the manager spawned in the orphan AND served THE ORPHAN'S page `orphanMarker:true`). The cure: the discriminator is `PROJECTS_DIR` — a live note path inside 02_Projects (the user's territory, #110's home shape) NEVER loses: new `source: 'note-home'` + the orphan surfaced via the new `lanePath` field (content to absorb — announced, never silenced; B7 decides the absorption with the user); the preserved classes stay pinned (bench fossil → lane/note-stale; dead note → self-heal; no note → legacy lane; in-root guard). FREE BONUS: the post-run dev-server trigger seam now resolves THE HOME — the trigger that spawned the orphan at 13:47 would spawn in 02_Projects (B4 still owns deps+patience). The rider (B1 verdict (b), corrected honestly — the intake ALWAYS set the pointer server-side; the gap was the client's mount-once read): the route emits the typed `project_created` event (slug+kind) and the client calls `refreshProjects()` on it — the panel learns the home within seconds of the prompt. GREEN: project-context 24/24 · dev-server-manager 45/45 · first-prompt-intake full (incl. the pointer preservation pin) · battery 30/30 + tsc 0. Evidence: `reports/plano-master-1/b2-orphan-lane.md` + the s1 ADDENDUM (the verdict (b) self-correction).
- **PLANO-MASTER-1 B0 group 2 (2026-10-09): typescript-7 (#74) parked honest — 5.9.3 stays, the PR stays open.** The probe: `npm install typescript@7.0.2 --package-lock-only` writes 7.0.2 into the lock, but the real `npm install` **silently backtracks typescript to 5.9.3** during tree reconciliation — npm's resolver honoring two hard peer caps: `@typescript-eslint/*@8.65.0` peers `typescript >=4.8.4 <6.1.0` (the eslint toolchain) and `opencode-pty@0.4.0` peers `^5` (the opencode terminal integration). The `latest` dist-tag IS 7.0.2 (verified) — the PR's intent is the registry's latest; the toolchain is the blocker, not the tag. Taking the bump = a coordinated migration on upstream releases; parked per the plan's clause. Evidence: `reports/plano-master-1/b0-ts7-park.md` + the open PR's comment; state healthy on 5.9.3 (tsc 0 + battery 30/30).
- **PLANO-MASTER-1 B0 group 1 (2026-10-09): the dependabot safe-set — lock-only, the manifest keeps its `latest` doctrine.** tsx 4.23.1→4.23.15 (#72), @opencode-ai/plugin 1.18.33→1.18.34 (#75), the codemirror group @codemirror/lang-markdown 6.5.1→6.5.2 + state 6.7.1→6.7.6 + view 6.43.7→6.43.13 + @uiw/react-codemirror 4.25.11→4.25.12 (#71), react 19.2.8→19.3.0 + @types/react 19.2.18→19.3.0 (#73). The dependabot branches sit 72 commits behind (lock-only vs a `latest`-range manifest that never changes) — the lock regenerated box-side against CURRENT main (`npm install --package-lock-only`, then the root range entries restored to `latest`; the resolved entries keep the new versions + integrity; 32 lines, zero reformat churn), node_modules re-synced, all 8 targets verified + the dedupe tree, **battery 30/30 + tsc 0 re-proven with the bumps live** (per-suite harness patience raised to 600s — the Phase 1 flat-timeout lesson). typescript 5.9.3→7.0.2 (#74, MAJOR) rides ISOLATED as group 2, park-honest if it breaks.
- **PLANO-MASTER-1 Phase 1 (2026-10-09): the campaign to fix OLYMPUS itself — the plan on disk, zero product code.** Entry gates E1–E8 verbatim (battery 30/30 + tsc 0 — the sweep's one FAIL was my own flat 300s harness timeout killing the exit-gate suite at its tail; isolated re-run GREEN 284s 9/9, disclosed; sync 9/9; glm-5.2=0; R4 `4e6b35ac…` byte-identical + snapshotted; open set exactly 23, next free #113; E8 the afternoon-contention window: glm-5.3/kimi/muse alive, flash DEAD @40s+@80s, deepseek DEAD the 6th consecutive window, OR gemma 429 — #83 window-2 data). Stage 0: the user's failed UAT window archived byte-level (`reports/plano-master-1/s0/` — the 13:41–14:41 BRT timeline: F1 the dual dispatch-plan diff (laneRoot-only), F2 two hephaestus hops `parked-dispatch-failed` on the dead deepseek lane + the walker-local.ts improvisation, F3 `next: not found` verbatim in the trigger log, F5 the vault folder EXISTS born 13:41:29). MASTER-PLAN.md: the batch spine B0–B7 + CLOSE (dependabot → forensics → orphan-lane cure → wire-the-walk → dev-server dignity → inline planner contract + thinking-knob OBS → observability + createGate wiring + minimal multisession → LUMINA the acceptance test), the approval-gate protocol, the park/resume contract, merge budget 11/12. The PREVIEW-2 frontier sha-fill paid (`76c121c`). The build releases only at the user's gate.
- **PREVIEW-2 the port-argv follow-on + the live garnish (2026-10-09): #112 fully end-to-end on the live FREE tier.** `devServerPortArgs(devScript, port)` — the vite class gets `--port N --strictPort` (the bare `-p` died with vite's CACError on the FIRST live run — the served dir was right, the argv dialect was next-shaped; strictPort keeps vite on the PROBED port so the claim can't lie), the next/node classes keep `-p`, PORT threaded as the vendor-neutral env channel; RED-first (C7 + the U-port table RED 2/39 → GREEN 39/39) and then the LIVE proof: intake creates `preview-two-live` in 02_Projects (0 LLM) → one hop on apollo/glm-5.3 (49,903+1,877 tok, 180s, 0 retries) writes the four artifacts → vite install → the cured trigger path → **probe-green 1ms, HTTP 200, the URL http://127.0.0.1:3078 served the marker** → clean stop, zero orphans (`reports/preview-2/s4/`). Batch B (#111 first look): NO internal-retry knob exists in opencode 1.18.10 — CLI/env/config-schema all exhausted, finding recorded on #111 (`issuecomment-6077229097`), no speculative code. Batch C: the R1-origin experiment — byte-identical `stacks:` on all three samples; the specimen's only venue was the chat tail; the SMOKE-1 `__anomalies` guard stands as the permanent loud surface (`reports/preview-2/s3/`).
- **PREVIEW-2 Batch A (2026-10-09): the preview seam closed — #112 CURED.** `dev-server-manager.start` now resolves the project dir through `reconcileProjectPath` (the #103 lane-aware truth: the note path when alive outside the repo, the lane copy when present, the lane — never the repo — when the note points inside the root) with the legacy `workspaceLaneDir()/slug` derivation as the note-less fallback and a never-the-bare-lane-root guard; the inside-Olympus-root guard stays as defense-in-depth. The autonomous intake's projects (02_Projects, the user's pinned directive) now go gate → start → probe-green → URL end-to-end; unknown slugs and missing dirs still earn the honest refusal (#105 scoped, not weakened). RED-first: dev-server-manager RED 6/33 → GREEN 33/33 (the A13 intake-02 fixture reproduces SMOKE-1's live refusal then passes probe-green + HTTP 200 + clean stop + zero orphans), first-prompt-intake RED 3 → GREEN (the user's exact scenario, 0 LLM: intake creates → trigger → probe-green → URL → clean stop). Frozen pair zero-diff. Battery 30/30 + tsc 0.

- **SMOKE-1 Batch A (2026-10-09): the owed live smoke — GREEN.** A real 2-hop build through the hop runtime on free-nvidia-build (R4 untouched): hop-landing (apollo on `z-ai/glm-5.3`, 51,022+3,445 tokens, 190s) + hop-interactive (hephaestus on `moonshotai/kimi-k3`, 53,937+2,254 tokens, 75s), **zero terminal deaths, zero bursts to absorb** (the off-peak window held — 06:09Z probe all-green on the two smoke lanes), the intake routing proof GREEN (`existing: fluency-smoke`, 0 tokens — the FLUENCY-1 proof's own project, reused). The preview trigger fired and returned **the honest #105 refusal** — surfacing a REAL seam filed as **#112** (the manager resolves workspace-lane-only; intake-created projects live in 02_Projects). Transcript + telemetry: `reports/smoke-1/s3/`. The R3 pin tightening (the named-default constant vs the blunt literal grep) rides this merge — disclosed.
- **SMOKE-1 riders + 429 forensics (2026-10-09):** the exhaustion card now prints the plan the loop USED (never a fresh re-resolution) and its numbers self-reconcile (headline count = ledger count; the 429 fixed lane named on the card when the class rode it) — the auditor's R2 (`opencode-session.ts`, suite `S10/R2` RED 3 → GREEN); the intake-note frontmatter parser surfaces bracket-eaten flow sequences as `__anomalies` instead of silently emptying them — the auditor's R1, plus the write→read→identical round-trip pin (`project-context.ts`, suite RED 1 → GREEN 22/22; the observed specimen itself was the #101 chat-tail class, byte-proven absent from every durable surface); the per-hop ceiling is env-tunable via `OLYMPUS_HOP_TIMEOUT_MS` (15-min default preserved) — R3 (`hop-runtime/walker.ts`, suite RED 2 → GREEN 46/46). The 429 forensics (header capture + the live internal-cadence diagnostic: clean 2s→128s doubling, ≥8 attempts, shadowing the crescendo rather than stacking) filed as **#111** (evidence: `reports/smoke-1/s2/`); **#83** receives the window-1 sizing comment (stays open). Battery 30/30 + tsc 0; R4 untouched.
### Fixed (MADRUGA-FLUENCY-1 — the close paper rider)

- **The rider (found BY the live exit gate — the gate doing its job):** (1) `stack-detector.ts:112` used `require('path')` in an ESM context — the autonomous intake crashed (`require is not defined`) on any route call; cured with the top-level import. (2) The intake rider: `resolveAndRegisterIntent` pre-mkdir'd the lane dir which collided with `createProject`'s existence check; AND `createProject` rejected a BARE directory (note + code co-located at `02_Projects/<slug>` per the user's directive) — the guard now means a REAL project (`project.md` present); a duplicate of a real project still throws (the project-context suite re-run green). (3) The hop walker's `--format json` parser missed the bare `{type:'step-finish', tokens}` event shape (probe-verified against the live CLI) — tokens now land from both shapes. The #110 suite carries the rider pins; the deterministic intake proof went green after the cures. Battery 30 + tsc 0 re-run at close. Evidence: `reports/fluency-1/`.

### Added (MADRUGA-FLUENCY-1 — Batch D, the fluency + intake night)

- **#110 (part 2) — the action-route wiring (the directives go live).** The prompt branch runs the intent stage before any dispatch (`resolveAndRegisterIntent(promptText, classification.stack)`, gated off `'trivial'`, wrapped non-fatal — a failed intake never breaks the run); the outcome rides the session as a log event ("Created project 'X' at …" / "Routed to existing project …" / the HITL ask) via `WarmStreamOptions.intent`; and after a SUCCESSFUL run on a routed project, the deterministic dev-server trigger fires (`maybeStartDevServer` with the lane root from `reconcileProjectPath` — the #105 doctrine: "Live preview ready: <url> — probe-green …" or the honest refusal; never a narrated "running"). The frozen pair untouched. Suite grows the 3 route pins → **31/31**. Battery 30 + tsc 0 green per-batch.

- **#110 (part 1) — the autonomous first-prompt intake core + the deterministic dev-server trigger.** The user's pinned directives: OLYMPUS opens with NO folder selected, the FIRST prompt decides (new | existing | ask), new projects register their NAME + a SHORT DESCRIPTION + the classifier's stack hints autonomously — and when a frontend ships, `npm run dev` runs automatically so the user SEES it in the live preview. `src/lib/project-intent.ts`: `classifyFirstPrompt` (pure, deterministic, no LLM — word-set Jaccard against `listProjects()`, the arsenal-resolver class; quoted/`called|named|titled` name extraction with stopword filtering; derived names when unnamed; ONE strong match → existing, >= 2 → the HITL `ask` seam, none → new; threshold = the named `INTENT_MATCH_THRESHOLD`) + `resolveAndRegisterIntent` (new → `quickIntake` with the classifier's stack hints + `setActiveProject`; existing → activate; ask → the question, never a silent guess). `src/lib/dev-server-trigger.ts`: `detectFrontendDevScript` (the deterministic gate — dev script + frontend marker from disk; a plain node server is not the preview the user asked for) + `maybeStartDevServer` (gate → `devServerManager.start` → bounded probe poll → **the #105 doctrine: probe evidence or the honest refusal** — never a narrated "running"; the frozen pair untouched, the status route already exists). `intake-orchestrator.ts`: `laneProjectDir` threading (the autonomous intake creates the project in the explicit lane dir — NEVER `process.cwd()`, which for an API route is the OLYMPUS repo, the #99 shape) + `quickIntake` gains `manualStacks` (the prompt's stack hints, honest before any file exists). Suite #30 `scripts/first-prompt-intake.test.mjs` RED 6 (the modules absent — "the first prompt decides nothing") → GREEN **31/31**: the 9-row classification table (both name forms, derived, description overlap, the honest threshold, the 2-candidate ask, the trivial fallback), the 6-row gate table, the e2e trigger through the REAL #86 manager on real ephemeral servers (green: probe evidence with latency + url + HTTP 200 marker + clean stop; refusals: no marker / no dev script / start-with-silent-probe → the #105 honest refusal — the first e2e attempt FOUND the boot race: the instant probe raced the server boot, cured with the bounded poll, disclosed), the lane-dir threading + route-wiring pins. Battery 30 suites + tsc 0 green per-batch. Evidence: issue #110; `reports/fluency-1/s4/`.

### Added (MADRUGA-FLUENCY-1 — Batch C, the fluency + intake night)

- **#109 — the hop runtime: the spine and the hops (sessions are lanes; the disk carries the campaign).** The architectural cure for the 150k-token monolith: the task classifier's `needsPlanning` (architectural/complex, `task-classifier.ts:247-273` → `estimatedTokens: 150000`) used to buy NOTHING — one god-session carried plan+code+verify for minutes of continuous pool exposure, and the user's 2026-10-09 run died at ~80% (~5.5 min lost). Now it buys the PLAN: Apollo's output is `dispatch-plan.json` (the `[OLYMPUS-PLANNER]` contract block on the action route, gated on `classification.needsPlanning` — the smallest honest change on the Apollo prompt surface), a DAG of hops `{id, god, prompt (the SLICE), artifacts[], after[], verify, budgetTokens<=16384}` — and THE SPINE (a script, zero LLM tokens) walks it: `src/lib/hop-runtime/plan-schema.ts` (schema-validated BEFORE the walker — a 15-row garbage table dies loudly at plan time, never mid-flight; the #76 bar + cycle check), `hop-state.ts` (the park/resume state, corrupt-state-refusal), `verify.ts` (deterministic-first: file-exists per declared artifact + build/lint — 0 tokens; `review:'llm'` the honest not-wired note, default OFF), `walker.ts` (topological order, concurrency <= 3 — the #106 law; prompt = slice + FILE POINTERS, never full context; the walk STOPS at the first park with in-flight hops settling + recording first; durable state after every settle; per-hop telemetry JSONL `{ts, hop, god, lane, tokensIn, tokensOut, durationMs, retriesAbsorbed, status}` in the lane; the default `spawnHopDispatcher` rides the one-shot model-lane transport per FREE-1 §6.2 with the **#107 crescendo INSIDE** — `resolveRetryPlan` + `classifyRetry` reused, jitter, exhaustion → PARK). Why this wins on free: a <=16k hop needs ~30-60s of pool availability — bursts fit BETWEEN peaks; monoliths don't. Blast radius: "lose one hop — resume costs one prompt", never a 5.5-minute run. The doctrine lands in the docs: AGENTS.md + TOKEN-ECONOMY.md gain **"Sessions are lanes; the disk carries the campaign"** with the hop economics (the #83 sizing matrix will cite the telemetry). Suite #29 `scripts/hop-runtime.test.mjs`: RED 6 (the module absent) → GREEN **40/40** (the schema table, the cap USED + HELD — max in flight exactly 3 across 4 runnable roots, never 4; topological order; park-on-exhaustion with the state file verbatim; resume skipping completed + re-running the parked; 4 telemetry rows across two walks; the liar-hop verify-fail park; verify burns zero dispatches; the planner-contract pins on the route + both docs). Battery 29 suites + tsc 0 green per-batch. Honest finding, disclosed: the first batchC battery run used a per-suite `timeout 180` wrapper — the SIGKILL orphaned a `next dev` that the project-exit-gate suite's own hygiene check then caught (the check WORKED); the orphan was killed and the battery re-run green with the plain house invocation. Evidence: issue #109; `reports/fluency-1/s3/`.

### Fixed (MADRUGA-FLUENCY-1 — Batch B, the fluency + intake night)

- **#108 — the preflight key-sight: the exhaustion card names EVERY configured lane incl. the GO valve.** When the user's 2026-10-09 run died, the #98 card claimed "No alternative free strategy has a key present either" — while his auth.json carried `opencode-go` (the GO plan), `openrouter`, `groq`, and 4 nvidia family ids. The EYE was broken, not the vault empty: `freeTierPreflight()` read ONLY the 3 hardcoded fields (openrouter/groq/nvidia) in 2 auth.json paths. The cure: `authLaneCensus(authDirs?)` — enumerates EVERY provider id with a usable key in both auth.json paths (accepting the `{key}` shape), detects the nvidia family (the bare id OR the #106 family mirrors — the shipped R4 shape now satisfies the preflight), and detects the GO valve (`opencode-go`); `freeTierPreflight(strategy, authDirs?)` renders the census + alternatives + the GO line in its ERROR block; `retryExhaustionGuidance(..., authDirs?)` computes the card's alternatives from the CENSUS (not the preflight harvest — a pool-contention death is a REAL reason to switch providers even when the dying strategy's own key is present: different pools entirely) and names the GO valve explicitly: `GO key present: node scripts/apply-strategy.js --strategy go-balanced (premium valve)`. Never auto-switches — the card's job is SIGHT. The live proof (this box's real vault): `Lanes with keys present: groq, nvidia, nvidia-deepseek, nvidia-glm, nvidia-kimi, nvidia-meta, opencode-go, openrouter` + both free alternatives + the GO valve — exactly what the 16:23Z death should have shown. New suite #28 `scripts/auth-lane-census.test.mjs` (fixture auth trees, never the real vault): RED 4 (the census absent, the card blind) → GREEN **20/20** (the 8-lane real-shape census, the GO valve, the family-mirror satisfaction, the honest none on the empty vault, the GO line iff GO auth, the card's census + real alternatives + GO valve). Battery now 28 suites + tsc 0 green per-batch. Evidence: issue #108; `reports/fluency-1/s2/` (the RED + GREEN + the live card verbatim).

### Fixed (MADRUGA-FLUENCY-1 — Batch A, the fluency + intake night)

- **#107 — the retry crescendo: class-aware, env-overridable patience for the free tier.** The user's UAT re-run (2026-10-09, the Lumina CRM architectural build on free-nvidia-build) died at ~80% when a rush-hour "Service temporarily overloaded" burst outlived the hard-coded 20s retry plan (`WARM_RETRY_PLAN = [5s, 15s]`, 3 attempts — `opencode-session.ts:1295`, zero env override anywhere): two bursts absorbed, the third killed the run, ~5.5 min of work lost. The cure: `resolveRetryPlan()` — the default crescendo `[5s, 30s, 120s, 300s]` (~7.5 min of patience — it costs $0 on free, only time) + 0–30% jitter, attempts = list length + 1, all env-overridable (`OLYMPUS_RETRY_BACKOFF_MS` comma list, `OLYMPUS_RETRY_RATE_LIMIT_MS`, `OLYMPUS_RETRY_JITTER`); the provider class SPLIT in `classifyRetry` (now exported) — 429 is the key-limit lane (fixed cap-aware backoff, never hammering the ~40-RPM-per-key aggregate), while 503 / provider_overloaded / stream_idle_timeout / 5xx ride the crescendo (pool contention recovers on minute scales), and 400/401/403/404 still never retry; the #98 exhaustion card gains the **patience ledger** (what it waited, which classes it absorbed — "waited 30ms across 3 retries (upstream 429 x3)") and the retry count now follows the env list. Suite `scripts/opencode-session.test.mjs` grows the #107 layer: RED 4 (resolveRetryPlan/applyRetryJitter/classifyRetry absent, the 20s plan still ruling) → GREEN **79/79** (the crescendo default, env parsing + junk tolerance, the jitter transform floor/ceiling/mid, the class table incl. 401→never, the 429 fixed lane proven by the ledger total 30ms ≠ the crescendo's 15ms, the env-following exhaustion count). Existing scenarios ride the env override (the fixture injects its own patience; the battery never sleeps the minutes-by-design default). Battery 27 suites + tsc 0 green per-batch. Cross-linked to #83 (the D14/D15 recovery class — the crescendo + the per-run ledger make recovery cost visible; the sizing MATRIX itself stays #83's open scope). Evidence: issue #107; `reports/fluency-1/s1/` (the RED + GREEN verbatim).

### Fixed (MADRUGA-FREE-1 — Batch C, the distributed pantheon night)

- **#106 (rider) — the anchor-pin availability check reads the REAL refresh-file shape:** the apply-side verification compared bare anchor ids against the refresh file's `nvidia/`-prefixed ids — a prefix drift that made every apply scream a false "10 lane(s) not in the live refresh list" warning (a broken verification is worse than none). The check now normalizes (`rawId || id`, then strips the `nvidia/` prefix), and `free-lane-generator.test.mjs`'s fixture now carries the REAL file shape (prefixed ids + rawId — the fixture previously tested a fantasy shape, which is exactly how the bug slipped past the suite) + a G1 assertion that the happy path logs "all anchor lanes verified live". RED (the false positive, verbatim) → GREEN 27/27. Evidence: `reports/free-1/`.

### Docs (MADRUGA-FREE-1 — Batch C, the distributed pantheon night)

- **The #106 docs surface:** the living guide (the free-nvidia-build section rewritten to the distributed doctrine — the distribution law, the anchor table with the live-card shapes + the dead-pool disclosure, the provider split, the ban), TOKEN-ECONOMY.md (the free-tier section — the anchor lanes table, the 40-RPM-per-key aggregate vs per-model serving-pool contention distinction, the Symphony compression math that fits 9 gods + the vault in the window, the ban + the anchor-pin), AGENTS.md (the standing note: **models are lanes; the cable carries context** — the gods share context through Symphony regardless of which pool each god rides; the anchor set is USER-PINNED, a dead anchor surfaces loudly, never silently swapped). Evidence: `reports/free-1/`.

### Fixed (MADRUGA-FREE-1 — Batch B, the distributed pantheon night)

- **#106 (the refresh doctrine) — the anchor-pin: the free-model scorer serves the distribution, never overrides it:** `scripts/refresh-free-models.js` learns the #106 law. The ANCHOR SET is USER-PINNED (`NVIDIA_ANCHOR_PINS` — the four anchors + the alternate fast on their family lanes, honest contexts per the live model cards); the refresh VERIFIES availability against the live list, UPDATES ids when NVIDIA renames (the curated `NVIDIA_RENAMES` table — a human-supplied mapping applied ONLY when the old id left the list AND the new id is live, never a heuristic guess), and RECORDS the windows — but NEVER auto-replaces an anchor with "the strongest live" (the same law as no-silent-downgrade, applied to models). A DEAD anchor surfaces LOUDLY: stderr + `dead_anchors` in the output + exit 1 after the write — never a silent swap; the free-nvidia-build apply then refuses loudly at the L4 preflight until the pin is updated. The **nemotron family is on the ban list forever** (the user's ban): banned ids never enter the NVIDIA ranked lists (top + all), never get suggested. The scorer ranks WITHIN the anchor set (the `anchors` section — the fast-lane alternate choice), never across it. The module is now import-safe (the direct-run guard) with the pure resolver exported. New battery suite #27 `scripts/refresh-anchor-pin.test.mjs`: a mocked "stronger nemotron" list must NOT change the anchor set; a renamed anchor id MUST be updated (the curated path); a dead anchor is flagged + NO replacement swapped in; the within-set ranking; the ban pins; the loud path. RED 6 violations (the exports absent, the ban absent, the loud path absent) → GREEN 16/16. Battery now 30 (27 suites + 2 self-tests + tsc). Evidence: issue #106; `reports/free-1/` (the Batch B RED verbatim).

### Changed (MADRUGA-FREE-1 — Batch A, the distributed pantheon night)

- **#106 — the distributed free pantheon (per-god model lanes, no single pool, no Nemotron):** the user's UAT died on `Service temporarily overloaded` — the harness behaved correctly (#98: retry, context preserved, honest exhaustion card), but the STRATEGY'S SHAPE was the defect: `free-nvidia-build` pinned apollo+atlas (the entry lane, the most-loaded) on the most-contended pool (`nemotron-3-ultra-550b-a55b`), 7 other gods on a single `z-ai/glm-5.3` pool, and callimachus+vaultLlm on a banned nemotron nano. The cure — the user's directive, the distribution law: every god on exactly ONE user-pinned anchor lane routed through its per-family provider entry (`nvidia-glm` / `nvidia-deepseek` / `nvidia-kimi` / `nvidia-meta` — one client pool per family, same base URL `https://integrate.api.nvidia.com/v1`, same nvapi key via auth.json family entries mirrored by the apply); ZERO gods on any `nemotron-*` id (the user's ban, forever); the three heavy paths (apollo entry / athena frontend-kit / hephaestus build) on three DISTINCT pools; callimachus + vaultLlm + the strategy's small_model on the flash lane (volume, not depth); ≤3 gods per anchor. The assignment (probe-verified live 2026-10-08, the E8 record — `deepseek-v4.1-flash` pool DEAD ×3 timeouts, EXCLUDED, disclosed): apollo+dionysus+persephone on `z-ai/glm-5.3`, atlas+athena+callimachus on `z-ai/glm-5.3-flash`, artemis+hephaestus+prometheus on `moonshotai/kimi-k3`, hermes on `meta/muse-glimmer-30b`; honest windows per the live model cards (kimi-k3 1,048,576; muse-glimmer 131,072 — never inflated); output 16384 everywhere (the #76 bar). The apply-time map resolution is now USER-PINNED (the anchor-pin: the refresh VERIFIES availability + carries renames, NEVER replaces an anchor with "the strongest live" — the exact defect mechanism, dead); a retired anchor fails the apply LOUDLY with the D19 shape. The provider split is empirically verified end-to-end (a scratch config dispatched `nvidia-glm/z-ai/glm-5.3` "OK" through the real opencode binary via npm `@ai-sdk/openai-compatible` + baseURL + an auth.json key per family id). Suite #26 `scripts/free-pantheon.test.mjs`: the doctrine as 40 assertions (the ban, the lanes, the heavy three, the volume lane, the cap, the live set vs the probe snapshot, the four mirror surfaces + sync 9/9, the generator table, the provider split, the terminal, the description) — RED 20 violations naming the defect verbatim (`apollo/atlas=nemotron-3-ultra-550b`, `nvidia/z-ai/glm-5.3=7`) → GREEN 40/40. `free-lane-generator.test.mjs` updated to the doctrine: the fake "stronger nemotron live #1" must appear NOWHERE in a generated config (the anchor-pin), the retired-anchor loud failure, the family provider entries + the honest limits + the old single-provider block GONE at the generated-config level (26/26). Fixtures XDG-isolate the auth mirror (a pre-isolation battery run briefly wrote the family entries to the real auth store — the user's own key under aliases, restored; the sanctioned apply re-adds them in the open — disclosed in the report). Battery now 29 (26 suites + 2 self-tests + tsc). #106 closes with the sanctioned apply + the live proofs. Evidence: issue #106; `reports/free-1/` (the E8 probe record + the RED verbatim).
### Fixed (MADRUGA-SERVE-1 — Batch C, the durable manager night)

- **The complete dispatch-cwd class (#104's promised follow-up — every one-shot lane):** #104 cured only the athena/edit spawn; the other six `spawnOpencode` call sites still inherited `getOpencodeSpawnOptions()`'s default `cwd: findOlympusRoot()` — the OLYMPUS repo root — so every one-shot `opencode run` (the Callimachus heartbeat, the stocktake/bookkeeping actions, the action route's one-shot fallback, the intake handoff, the doc-summarizer, the compact shim) dispatched with the working tree as its cwd. Each now carries `cwd: resolveDispatchCwd(...)` with the #104 lane-preference semantics (slug + `<lane>/<slug>` exists -> the project dir; absent -> the lane dir; NEVER the repo): `heartbeat/route.ts:101`, `action/route.ts:444` + `:733`, `intake/route.ts:134` (the project slug threaded — `result.project?.slug`), `doc-summarizer.ts:174`, `compact/route.ts:25`. The serve spawn (`opencode-session.ts`, #99's own lane cwd) and the athena/edit lane (#104) already carried explicit cwds — untouched. The suite `scripts/dispatch-cwd.test.mjs` grows the class: per-site pins + the GLOBAL invariant (every `spawnOpencode` call site in `src/` carries an explicit `cwd:` — no site anywhere spawns with the inherited repo-root default). RED (proven by stash against pre-cure code): the global invariant failed 6/8 sites, naming each one; GREEN 15/15. Battery stays 28 (the suite grows, no new suite). No new issue — #104 already closed; the complete class is this line + the #104 pointer comment + `reports/serve-1/`. Evidence: `reports/serve-1/`.

### Fixed (MADRUGA-SERVE-1 — Batch B, the durable manager night)

- **#105 — the probe-verified-claim doctrine (the phantom-success narration is probe-impossible):** the #105 specimen — Apollo narrated "the dev server is running" from 31s of captured bash output while the process was already dead — is now structurally refused. The law: a live-state claim carries PROBE EVIDENCE or it is not made. New `src/lib/dev-server-claim.ts` (pure, client-safe): `buildDevServerClaim` shapes the only honest claim the input permits — probe green → the claim carries host/port/latency; probe silent → the honest down sentence, never "running"; NO probe → the explicit refusal `unverified — no probe evidence` (the exported constant, one sentence, one source) with the captured text never quoted as evidence. New route `/api/olympus/dev-server/status` (additive — the live-preview route stays frozen; the panel's own manager integration is #100's night): the manager's probe-verified status + the server-built claim, active-project fallback when the card has no slug. The #98 failure card gains the doctrine: when the failure smells like the dev-server class (`DEV_SERVER_SIGNAL_RE` — EADDRINUSE / next dev / port-in-use / localhost), the card fetches the probe route and renders `Dev-server probe: <host/port/latency>` when verified, `Dev-server claim refused: unverified — no probe evidence` when not — captured output is never a source of liveness. The rule lands verbatim in spirit in AGENTS.md (the standing rule) + the narrator god's prompt (`apollo.txt` — Live-State Claims: probe first, quote the probe result, or say honestly you could not verify; the manager's status is the single source of truth for "running"). Battery suite #25 `scripts/probe-claim.test.mjs`: the claim unit (the green/silent/phantom/captured+probe cases — the phantom's claim is EXACTLY the refusal, "Ready" never quoted), the route pins, the card pins, the prompt pins. RED 11/11; GREEN 23/23; battery now 28 (25 suites + 2 self-tests + tsc). #105 closes with this merge (the structural cure is the #86 manager landed in Batch A; this rule covers the narration half). Evidence: issue #105 close comment; `reports/serve-1/`.

### Added (MADRUGA-SERVE-1 — Batch A, the durable manager night)

- **#86 (manager half) — the durable dev-server manager:** the interactive lane cannot be the dev-server host (#105's lesson, proven 3x: the bash tool kills the foreground server on timeout, and captured output text is never a live server) — so the manager IS the host. New `src/lib/dev-server-manager.ts`: `start(slug, port?)` spawns DETACHED (`detached: true` + `unref`, stdio to a log file) in the PROJECT'S LANE DIRECTORY (`workspaceLaneDir()` — #99, never the repo; an `insideOlympusRoot` guard refuses any misresolution), preferred port = the vault note's `livePreviewPort` (parity with the panel) with an honest ephemeral fallback, state in `~/.local/share/olympus/dev-servers/<slug>.json` with EXACTLY `{pid,port,host,projectPath,startedAt,logFile,lastProbe}`; `status(slug|port)` is the ONLY legitimate source of the phrase "running" — it re-probes with the #102 dual-stack `probeDevServer`, a state file with a dead pid is the honest "down (stale state, pid dead)" and self-heals; `stop(slug)` SIGTERMs the process GROUP (npm and the server die together — no orphans), SIGKILL the disclosed last resort, verifies the port free, removes the state; `list()` probes every known lane; idempotent start answers "already running" with the SAME state, and a busy port the manager does not own is an honest refusal, never a double-spawn. Battery suite #24 `scripts/dev-server-manager.test.mjs` (child-gate hermetic env): the full lifecycle against REAL npm-spawned fixture servers (start → probe green → HTTP 200 → stop → port free → zero orphans, PIDs listed), the crash-orphan heal + clean restart, the never-inside-the-repo guard behaviorally (OLYMPUS_WORKSPACE inside a fake root → the HOME-default lane fallback, never the root), the state-contract pin, and the content pins (detached/unref/guard/probe/stop-ladder). RED 7/7; GREEN 25/25; battery now 27 (24 suites + 2 self-tests + tsc). Live proof on the real lane project: `start(exemplo-landingpage)` → probe-verified green in 1ms on :3015 → HTTP 200 (`Nexus — Automação Inteligente para Equipes Modernas`) → stop → port free, zero orphans (timestamps in `reports/serve-1/`). Evidence: issue #86 scope-split comment; `reports/serve-1/`.

### Fixed (MADRUGA-PREVIEW-1 — Batch C, the preview truth night)

- **#104 — the one-shot dispatch cwd, cured on the athena/edit lane:** every one-shot `opencode run` dispatch inherited `findOlympusRoot()` as its cwd (#99's cure reached only the serve spawn) — the Live Preview "Mark for editing" lane would have dispatched Athena to edit INSIDE THE REPO. Cure: `resolveDispatchCwd(projectSlug?)` in `opencode-spawn.ts` — the lane-preference resolver (slug + `<lane>/<slug>` exists → the project dir; missing → the lane dir; null → the lane dir; the never-the-repo guard inherited from `workspaceLaneDir()` makes every branch land outside the working tree) — threaded into the athena/edit spawn's `cwd:` option (the only lane tonight; the other six call sites — heartbeat `:101`, action `:444`/`:733`, intake `:134`, doc-summarizer `:174`, compact `:25` — stay as-is, enumerated in #104 as the follow-up audit; bookkeeping lanes, changed blind = out of scope). Battery suite #26 `scripts/dispatch-cwd.test.mjs` (child-gate hermetic env): the resolver unit ×4, the guard mode (OLYMPUS_WORKSPACE inside the root → the default lane, never the fake root, never the real repo), and the content pins incl. the invariant (every `spawnOpencode` call in the route carries an explicit `cwd:` — RED 5/5; GREEN 9/9; battery now 26). Evidence: issue #104 close comment; `reports/preview-1/`.

### Fixed (MADRUGA-PREVIEW-1 — Batch B, the preview truth night)

- **#103 — the stale project note vs the workspace lane, reconciled:** the vault project note still carried the previous benchmark workspace path after #99 moved the project to `~/.local/share/olympus/workspace/`, and the Live Preview offline tip pointed at the old path. The pure `workspaceLaneDir()` resolves the lane without creating files; `reconcileProjectPath(slug)` repairs the note only when its path no longer exists and a lane copy is available. An existing old path is surfaced as `note-stale`, without modifying the note. The panel uses the resolved path. The hermetic `scripts/project-context.test.mjs` suite passed 17/17; see the #103 closing evidence.

### Fixed (MADRUGA-PREVIEW-1 — Batch A, the preview truth night)

- **#102 — the Live Preview probe is dead code, cured (+ the dual-stack hardening):** the panel component fetched `/api/olympus/live-preview/status` but the route serves `/api/olympus/live-preview` — no `status/` route, no middleware, no rewrites — so the fetch 404'd on every probe since the initial import (`57366b6`), Next served an HTML error page, `r.json()` threw, and the catch branch set `offline` forever: every project, every port, every build. The user's UAT proved it conclusively (a perfect IPv4 listener on :3015 + a correct `-H 127.0.0.1` workaround — the panel stayed offline; nothing client-side could ever fix it). Cure: the fetch path fixed (the `/status` suffix dropped, one line — the headline); new `src/lib/dev-server-probe.ts` (`probeDevServer(port, timeoutMs=1500)` probes 127.0.0.1 AND ::1 in parallel, first connect wins, simultaneous success → ipv4 wins, bracketed IPv6 url); the route uses the shared probe and returns the REACHABLE url + `host`; the component threads `status.url` into the iframe src and the "open ↗" href (the local `http://127.0.0.1:<port>` guess survives only as the pre-first-probe fallback). Battery suite #24 `scripts/dev-server-probe.test.mjs` gates it forever: the path-agreement invariant (every `fetch('/api/olympus/…')` in the component must map to an existing route file — RED named the dead path), the dual-stack unit (real `net.Server` on ::1-only/ipv4-only/both/none — RED: module missing), and the content pins (RED 5 → GREEN 16/16; battery now 24, 26 at the night's close). Evidence: issue #102 close comment; `reports/preview-1/`.

### Fixed (MADRUGA-UAT-BUILD-1 — Batch C, the stabilization build)

- **#99 — interactive projects land inside the repo, cured:** the session serve inherited `findOlympusRoot()` as its cwd, so the 2026-10-07 UAT created `exemplo-landingpage/` untracked INSIDE the OLYMPUS working tree (DB-evidenced: the warm session's messages carry `path.cwd` = the repo). Cure: `resolveWorkspaceLane()` in `opencode-spawn.ts` — `OLYMPUS_WORKSPACE` env → default `~/.local/share/olympus/workspace`, bootstrapped with the UAT-kit's proven lane shape (`.opencode` symlink + `opencode.json`/`opencode.demigods.json` copies, created-if-missing), with a never-the-repo guard (a workspace pointing inside the OLYMPUS root falls back to the default). The serve spawn threads the lane as cwd on every cold start; a one-time notice (the ask seam) renders in the terminal on the first start that creates the lane; the spawn env now also carries `OLYMPUS_ROOT_SESSION=1` (#95 ROOT-LANE-ADOPT materialized — the app-spawned serve IS the root session; its live-heartbeat verification stays #95's own acceptance). The same code path covers the packaged Electron lane (one fix, both lanes — live verification rides the installed-app UAT). Fixtures: `opencode-session.test.mjs` S7 (unit: resolution/freshness/guard/bootstrap; content pins: cwd threading + the seam + the notice; RED 4 FAILs → GREEN 56/56). Docs: the living guide "The workspace lane". Evidence: issue #99 close comment; `reports/uat-fix-1/`.

### Fixed (MADRUGA-UAT-BUILD-1 — Batch B, the stabilization build)

- **#98 — provider-overload errors die raw, cured:** the in-run error text never reached `classifyRetry` — an in-stream/message-level provider error (the UAT night's `UnknownError "Service temporarily overloaded"`, no statusCode) collapsed to the generic `'OpenCode reported an error during the run'` at the attempt return, matched no retry regex, and the run died raw: no "retry 2/2", no backoff, no exhaustion guidance, bare `Task failed (exit code -1)` — and an immediate "Continue!" hit the same wall. Cure: the real text is captured at EVERY ingestion path (in-stream error parts `:1207`, message `info.error` `:1812` — including the finish='error' dedup-gate shape the RED run exposed — and non-2xx POSTs) and threaded into the attempt return; the retry line now names the failure class honestly (`Provider error` vs `Transport failure`); the terminal failure card names the last error + the resend hint instead of a bare exit code. The #61 machinery (3 attempts, 5s/15s, the loud exhaustion guidance naming strategy + alternatives + the switch command) now actually fires on this class. Fixtures: `opencode-session.test.mjs` S6/S6B (the DB-verbatim shape; RED 11 FAILs → GREEN 46/46); retry budget deliberately UNCHANGED (#83 sizes it from measurement). Evidence: issue #98 close comment; `reports/uat-fix-1/`.

### Fixed (MADRUGA-UAT-BUILD-1 — Batch A, the stabilization build)

- **#97 — the Settings duplicate-key crash cured:** `FREE_MODEL_CLASSES` carried `nvidia/nvidia/nemotron-3-nano-omni-30b-a3b-reasoning` twice (adjacent literals, introduced by `5cb2db7`, unreleased) — with free-nvidia-build or any custom-* strategy active, the Settings per-god dropdown rendered two `<option key={c}>` nodes with the same key and React crashed the dialog (the user's first UAT attempt, 2026-10-07T16:52Z class). Cure, both layers: the duplicate literal removed + `modelClassesForStrategy()` now dedupes at its return boundary (`[...new Set(...)]` — every consumer structurally safe against future hand-edits). Battery suite #23 `scripts/catalog-uniqueness.test.mjs` gates the invariant forever (RED 5 FAILs naming the dupe → GREEN 26/26; battery now 23). Evidence: issue #97 close comment; `reports/uat-fix-1/`.

### Added (MADRUGA-GAP-1 S4 — the future ledger, the campaign's close)

- **The future ledger filed — 19 issues (#78–#96), never closed on arrival:** the drift detector with a case-INSENSITIVE bar (#78 — the S4 audit's case-shadow class is its evidence spine), the live RLM learning loop (#79), the budget-guard's surface declaration (#80), session→god cost linkage (#81), the whitespace-only text channel (#82), the sizing matrix (#83), instinct RAG (#84), the who-is-doing-what panel (#85), dispatch journal replay (#86 — the R14 incident is the case study), the page-gate ruler (#87), the browser-automation inventory (#88), the host-mode probe (#89), sync-map retention (#90), one-shot retry coverage (#91), the CERT-CALLIMACHUS re-try (#92), the GO/Zen mirror divergence (#93 — the whole divergence named), the battery contract (#94), ROOT-LANE-ADOPT (#95), and the form-level onChange check (#96 — the register's promised D28 split, the one beyond the card's 18). Every body carries o quê / por quê / spec / aceitação / EVIDÊNCIA; existing labels only. Filing log: `reports/gap-1/s4/FILING-LOG.md`.
- **ROADMAP.md extended** — the near arc (the v0.0.3 gate = the USER's manual UAT → tag Monday 2026-10-12 → cert night N10 → MADRUGA-4) + the future arc (the P2/P3 ladder: telemetry truth → the drift detector + guard surface → the sizing matrix → the live learning loop → instinct RAG → crash recovery, with the support items placed where they earn their keep).
- **The registers wired to the tracker** — every GAPS/FEAT-IDEAS/ISSUES pending row carries its issue number; the final reconciliation summary recorded; zero register/tracker divergence.
- **The campaign report** (`reports/gap-1/GAP-1-CAMPAIGN-REPORT.md`): four nights, four pushes, #70/#69/#77/#67 all closed with post-merge evidence, the S2 LOST-WORK incident told plainly, the honest handoff — "the machine is aligned; the gate is the user's."

### Fixed (MADRUGA-GAP-1 S4 — D0)

- **The two case-shadow rows cured** (`c08c7ed`): the S3 grep was lowercase (honest, followed verbatim) and uppercase prose survived it — `the living guide:26` ("coding gods on pinned GLM-5.2" → GLM-5.3, matching :236 in the same file) and `TOKEN-ECONOMY.md:99` ("the strongest NVIDIA free model live (GLM-5.2, 1M ctx)" → Nemotron 3 Ultra 550B, 1M ctx). Prose consistency only — every machine surface already current; the broader comment/label class and the GO/Zen prose are FILED (#78/#93), not touched.

### Fixed (MADRUGA-GAP-1 S3 — the foundry night)

- **AN11 closed — the dead context-override key**: `NVIDIA_CONTEXT_OVERRIDES` in `scripts/refresh-free-models.js` still carried `'z-ai/glm-5.2'` while the NVIDIA endpoint serves the glm-5.3 family only (live-verified against `https://integrate.api.nvidia.com/v1/models` — 80 models, 2026-10-07 — recorded verbatim before any edit). The refresh removed ALL 18 override keys the live list no longer serves (glm-5.2 + the llama-3.3/deepseek/minimax/mistral-medium/stepfun-era residue) and added the current coding family (`z-ai/glm-5.3` + `z-ai/glm-5.3-flash`, 1M ctx).
- **AN12 closed — the stale "best coding model" prose**: the living guide still described glm-5.2 as the platform's best coding model. The `free-nvidia-build` section now pins `nvidia/z-ai/glm-5.3` with the live verification date; TOKEN-ECONOMY.md and the README strategies table cured in the same stroke. The four code mirrors were verified already-5.3 (FIX-3's work stands — tonight's residue was docs + script only). The GO/Zen live-provider ids untouched (the stale GO-card prose is ledgered as the GO-CARD-PROSE S4 filing candidate).
- **#67 closed — the Apollo project scaffold**: on a NEW project session (a distinct task/project detected — never a continuation), Apollo creates the project folder with `README.md` before anything else: the project description in the task's own words, the chosen stack with a one-line justification per choice, and a `## Decisões` block APPENDED each approval round — never rewritten (the session-retention alicerce texugo asked for 2026-10-04; the prompt-level proxy for #65). Placement honors the D16 dilution law: a short directive after the Identity paragraph, INSIDE the free 1000-char inline window (char ~447 — the free tier sees the law), plus a one-line cross-reference in the Project Auto-Creation section. The tracked `opencode.json` apollo inline refreshed via the stash-dance (surgical, the guard read the tracked 10/10 + generator 16/16 + sync 9/9 in-window; the live cp-restored byte-exact).
- **Battery suite #22** — `scripts/apollo-scaffold.test.mjs`: red-first hermetic. RED 13 FAILs (no directive → the simulated session produces no folder/README/decisions); GREEN 17/17 — the directive's presence, completeness, free-window placement, and mechanical executability (first turn = 1 scaffold write; the second round appends under `## Decisões` with prior lines intact; the census proves the file GROWN, never rewritten). Transcripts: `reports/gap-1/s3/`.

### Fixed (MADRUGA-GAP-1 S2R — the pulse pair, re-landed)

- **#69 closed — one-shot spawns write to live.jsonl**: driver-spawned `opencode run` sessions never fire `session.created` (opencode 1.18.10), so `state.agentId` never populated and the hard `if (!state.agentId) return;` gate froze every activity write while the cost line kept flowing — a busy one-shot session with a rich cost.jsonl and a dead feed (the D8 blindness, now reproduced deterministically as the suite's RED). The fix: `activityAgent = state.agentId || eventAgent || null` — attribution falls back to the same trusted sources the cost path uses (#25): the call's own agent, else the bus-recorded agent for the callID, else "global" via godId. The tracker is never mutated by the fallback; interactive behavior unchanged with zero duplicate rows (asserted, before and after).
- **#77 closed — the root session heartbeat lane (opt-in)**: the #25 managed-process gate silenced foreign runs AND the user's interactive root session (heavy tool activity, zero heartbeats on the bus). The root session now declares itself with `OLYMPUS_ROOT_SESSION=1` and `buildRootSessionHooks()` registers exactly the Part-3 wiring — acting heartbeats at `tool.execute.before`, idle at `session.idle`, on the bus + Atlas — driven by an in-memory session-local tracker. The #25 contract preserved verbatim (asserted, not assumed): no cost writes, no active-agent.json, no VaultBrain/Callimachus/dispatch registration; foreign processes keep the bare tools-only return.
- **Battery suite #21** — `scripts/telemetry-pulse.test.mjs`: red-first hermetic (temp OLYMPUS_ROOT/VAULT/HOME/HOME before any import; the real state never touched). RED verbatim: the one-shot shape `rowsTotal: 0` with `costRows: 2` + the root shape `hooks.event is not a function` (the filed live evidence's deterministic twin) — 7 FAILs / 17 checked, exit 1; GREEN 17/17, exit 0. Transcripts: `reports/gap-1/s2r/`.
- **R14 disclosure — this is the redo**: the original S2 ran on a credential-less container box; its local-only merge and the honest bundle substitute were LOST to a box reset before the user could apply them. The lost shas are never evidence; the work above was re-implemented from the recovered spec with new shas and fresh RED/GREEN transcripts, and pushed for real this time (R15 — the box had credentials).

### Fixed (MADRUGA-GAP-1 S1 — the reset night)

- **#70 closed — harness portability**: `scripts/opencode-session.test.mjs` derives the repository root from `import.meta.url` instead of using a machine-specific path. The suite passed 33 checks with zero failures. Evidence: commit `8f822fa`.
- **AN13a — the N37 no-op regression test persisted** (battery 19 → 20): `scripts/apply-noop.test.mjs` guards the no-op marker — apply-1 (changes > 0) → state WITHOUT the marker; apply-2 (no-op) → `noOp: true` + the budget-guard pointer note verbatim. Hermetic (temp `OLYMPUS_ROOT`/`OLYMPUS_HOME`/`HOME`; the real state never touched) + offline-deterministic (`--force` escapes key validation and the catalogue preflight; no fresh refresh file → the curated table). Red-first: against the pre-N37 mutant the two N37 assertions FAIL (exit 1, verbatim); against the real script 12/12. Evidence: commit `e284dc2`.
- **N38 — the load-bearing dead id marked**: the free-lane-generator fixture's `z-ai/glm-5.2` datum now carries the deliberate-dead-id comment + the swap rule (the day the catalogue retires glm-5.3, swap in a fresh dead id). Datum unchanged; suite 22/22. Evidence: commit `e8743f2`.
- **AN10 — the auditor's residue-lane claim REFUTED, no removal**: `openrouter/nvidia/nemotron-3.5-lightning:free` is ALIVE on all three probe surfaces (the live OpenRouter list — free, 1M context; the strategy's cached top-10, ranked #2; the opencode binary's provider catalogue) and is pinned by 6 gods in the tracked config. The card's ALIVE branch taken: tracked stays 10 lanes, guard green on both surfaces.
- **AN6-extra — the two empty pre-campaign dirs disposed** (the user's full-hygiene call): `docs/callimachus/` + `src/app/api/olympus/providers/keys/` removed via rmdir after a zero-files verification; recreatable the day Callimachus ships.
- **The register reconciliation (63 rows, verdicts + pointers only)**: the F6 exit-gate class verified against the gate's seven checks — D24/D25/D26/D27/D29/D30 CLOSED; D28 SPLIT (the duplicated-onChange half is genuinely uncovered → GAP-1-S4 filing); N37 CLOSED + persisted; N38 marked; AN6-extra resolved; N39-old superseded by the pinned row; UAT-R1 resolved-by-R2; D31's config-side done (the live bar is #76, the user's UAT); D27's stale row now agrees with the landed P-E CHANGELOG entry; 19 rows marked OPEN → GAP-1-S4 filing. Evidence: commit `f1b12d9`; `docs/registers/`.

### Fixed (MADRUGA-SWEEP-1 — the ledger night)

- **AN6**: the strike-residue captured first (tar + sha manifest, `reports/sweep-1/an6-capture/`) then removed — the repo root is clean for the v0.0.3 tag (two empty pre-campaign dirs remain, reported not blind-cleaned). **AN5**: the tracked config folded — the dead plain-nano lane + the groq residue removed (the tracked converges to the live's lane set; guard green on both). **AN2**: the static-map dead pin (callimachus's plain-nano, catalogue-absent) repointed to the live omni lane across all four surfaces — the canonical, the generator, the hooks (R12: dist rebuilt + grep-verified), the settings-dialog mirror (sync 9/9) — plus the stale "GLM-5.2 (best coding)" UI string. **AN3**: the refresh script's inert dead-pin override removed; the OUTPUT_CAP doctrine rewritten to the 16384 floor law. **N37 closed**: a no-op apply now records `noOp: true` + a guard-pointer note (red-first hermetic: apply-2 carries the marker, apply-1 does not) — the false-green's silent accomplice disarmed.
- **N39 PINNED (the diagnostic lane)**: the skill-load storm is the turn-death mechanism — the skills-trimmed lane (the 2 skill-data plugins out of the lane copy) completed the Aurora brief with 22 clean step-finishes, ZERO unknown-deaths, ZERO length-cuts, and **the exit gate ALL-7 FIRST-TRY** — a live full-kit generation under the sized caps. Evidence: `reports/sweep-1/n39/N39-VERDICT.md` + the transcript (swept before cleanup, AN7). The KIT §3 watch extended with the re-try shape.
- **Errata (AN4)**: the FIX-3 entry's "17/17" table count — the guard's real generator count is 16/16 (register N35's accounting: 17 lanes minus the dead plain-nano removed).

### Tested (UAT-R1·R2 — the dress rehearsal, round 2)

- The convergence signal MET and re-verified: budget-guard BOTH surfaces GREEN (live 8/8 + generator 16/16, exit 0); live glm-5.2 zero — the curative apply executed by texugo (13 changes, auditor-verified). The rehearsal body ran for real: the **#76 sweep** (`reports/uat-r1/length-cut-sweep.mjs` + `#76-sweep.md`) — **zero length-cuts across both strikes** (the sized budget holds); the closure bar honestly NOT met (both turns died `reason:'unknown'` pre-write — a NEW class, N39: the skill-storm turn-death). The **UAT KIT revised by execution** (3 `[rev: executed R2]` marks): the brief-gate structural mismatch corrected (Next-shaped scaffold), the N34 single-invocation script (`SPAWN-INVOCATION.sh`), the unknown-death watch. #76 stays OPEN with the sweep evidence; the residual registered.


### Fixed (MADRUGA-FIX-3 — the generator night)

- **The generator carried the disease (N35, closed)** — `FREE_MODEL_LIMITS` in `scripts/apply-strategy.js` hard-coded output 2048 (1024 nano) + the dead `z-ai/glm-5.2`, with curated-wins-over-refresh merge (refresh immunity BY DESIGN) — so the live apply FALSE-GREENED over a sick config and a healthy live would be re-infected. All table lanes → 16384; the dead pin → `glm-5.3` across ALL mirrors (apply-strategy, model-strategies, olympus-hooks [R12: dist rebuilt + grep-verified], settings-dialog — found by check-strategy-sync). Evidence: `scripts/budget-guard.test.mjs` (the generator case, green 17/17).
- **Preflight lane-blindness (N36, closed)** — `preflightModelCatalogue` collected pinned models only; provider-block LANES were invisible (how glm-5.2 escaped the D19 gate). Lanes now join the id set; a dead lane fails the apply loudly. Plus **F3**: the modelsInUse scope fix (legacy lanes healed to the floor — groq, stale nvidia lanes) + **F3b** dead-residue cleanup (the apply removes lanes the table no longer knows). Cure-path proof: a dry-run over the live tree heals 12 lanes + removes 5 dead/residual lanes + passes the lane-sighted preflight. Evidence: the FIX-3 session log.
- **A second dead table lane found + fixed**: `nvidia/nvidia/nemotron-3-nano-30b-a3b` absent from the live catalogue (verified 2026-10-06, 57 models — only the omni-reasoning variant remains); pickNano's fallback moved to the live variant.

### Fixed

- **#76/D31 — the config-level output budget (the top killer)** — every provider lane in the shipped `opencode.json` declared `limit.output` 1024–2048 while a complete landing kit measures ~9,633 output tokens; turns ended mid-kit with `reason: 'length'` BY CONFIGURATION (three cuts verbatim, 2,015–2,039 tok at death). All 12 lanes now `16384` (floor 8192, derived from the F4 evidence — the derivation is in the guard's header). The **budget-guard** joins the battery (`scripts/budget-guard.test.mjs`, red 12/12 → green 12/12). Evidence: `scripts/budget-guard.test.mjs`; issue #76 progress comment.
- **D19 shipped-config completion** — the dead `z-ai/glm-5.2` pin (tracked `opencode.json:482`) → `z-ai/glm-5.3` (the live catalogue's own suggestion); grep-zero in the tracked config; the L4 apply-time preflight passes through the designed flow. Evidence: the p1 fixture family + the fix-2 dry-run.



### Added

- **Strategy activation gate** — strategies are blocked until the API they need is authorized inside OpenCode (see Changed).
- **10 built-in LLM strategies** (was 6): the Zen plan has the full 3-tier treatment — `zen-max-quality`, `zen-balanced`, `zen-budget` — on OpenCode Zen (`opencode/<id>`, pay-as-you-go, full 128-agent shape). Since the proprietary-API redesign, the ZEN tiers run Claude Sonnet 5 / GPT-5.4 / Gemini 3.5 Flash / Kimi K2.7 Code / MiniMax M2.7 (see the Changed entry).
- **`free-openrouter`** — the OpenRouter-only split of the Free config: primary trio on #1, specialists on #2, Callimachus on a fast background model.
- **`free-nvidia-build`** — NVIDIA Build free endpoints (build.nvidia.com): GLM-5.2 + the Nemotron family for free. Apollo + Atlas on the strongest NVIDIA free model live (Nemotron 3 Ultra 550B), the coding trio (Hephaestus/Athena/Dionysus) on pinned GLM-5.2 (best coding model), other specialists on #2, Callimachus on a nano-class background model. The NVIDIA model list is fetched live (public endpoint, no key needed); requests use a free `nvapi-...` key configured inside OpenCode. Model ids use the `nvidia/<vendor>/<model>` prefix (OpenCode's built-in `nvidia` provider).
- **Real-time free-model refresh across all free strategies** — `scripts/refresh-free-models.js` now fetches OpenRouter + Groq **+ NVIDIA Build** lists; apply-strategy.js routes the Free Groq / Free OpenRouter / Free Big Pickle / Free Nvidia Build strategies to the strongest free models currently live (24-hour TTL, `--refresh-models` to force).

### Changed

- **ZEN strategies redesigned around proprietary APIs** — `zen-max-quality` (Atlas Gemini 3.5 Flash, Athena+Hephaestus Claude Sonnet 5, others GPT-5.4, vault Gemini 3.5 Flash), `zen-balanced` (Athena+Hephaestus Claude Sonnet 5, specialists Kimi K2.7 Code, vault MiniMax M2.7), `zen-budget` (all others MiniMax M2.7). GO stays on the open-weight line (GLM, DeepSeek, Qwen, Hy3); ZEN is now the proprietary-API plan. Apollo stays on GLM-5.2 in both (sacred). All per-god maps updated in `model-strategies.ts`, `apply-strategy.js`, and the hooks mirror.
- **Full Zen catalog in the model picker** — `ZEN_MODEL_CLASSES` now covers every model OpenCode Zen currently supports (verified 2026-07-31, deprecated models excluded): GPT-5.x family, Claude, Gemini, Grok, Qwen-Max/Plus, Kimi, MiniMax, the open-weight line, and the free-on-Zen trials. Custom strategies and per-god overrides can now pin any of them.
- **ZEN branding** — the three Zen strategies display as **ZEN Max Quality** / **ZEN Balanced** / **ZEN Budget** in Settings and the LLM Strategy menu (ids unchanged: `zen-max-quality`, `zen-balanced`, `zen-budget`).
- **FREE badge** — the three free strategies (`free-openrouter`, `free-big-pickle`, `free-nvidia-build`) show **FREE** instead of `cost: low` in the strategy menu (their `estCostPerDay` is `free`).
- `isFreeTierStrategy` / `strategyFamily` now cover every `free-*` strategy id; the Zen family covers all three `zen-*` ids.
- Free-tier prompt char limits are provider-aware: OpenRouter **and NVIDIA** gods get 1000 chars, Groq gods 300.
- Auth status now detects a configured NVIDIA key (`auth.nvidia`, `OLYMPUS_NVIDIA_KEY`, `nvidia_key` in llm-providers.json) and recommends `free-nvidia-build`.
- Per-god overrides accept `nvidia/...` models; provider limits (context/output) are written for NVIDIA Build endpoints.
- **Strategy activation gate** — strategies are now **blocked** until the API they need is authorized inside OpenCode (GO plan for `go-*`, ZEN key for `zen-*`, Groq/OpenRouter/NVIDIA keys for the free strategies). Blocked cards render disabled with a lock + what's missing; the Settings save flow and the providers API (`/api/olympus/providers/gods`, 403 `API_NOT_CONFIGURED`) both reject blocked switches. Auth detection shared via the new server-only `src/lib/llm-auth.ts`; `strategyApiRequirement()` (pure) defines the strategy→API map.

### Removed

- **`go-with-free-fallback` ("Free") strategy removed** — the free tier is provider-specific now: `free-openrouter` (the direct successor — same split, OpenRouter-only), `free-big-pickle`, `free-nvidia-build`. All migration-remap code for a persisted `strategy: "go-with-free-fallback"` in `~/.olympus/llm-providers.json` has also been removed — re-apply a current strategy (`olympus apply-strategy <id>`) if an old value is still persisted.
- **Auto model fallbacks removed** — the `--use-fallbacks` flag, the `FALLBACKS` map (apply-strategy.js), and `GOD_FALLBACK_MODELS` / `getFallbackModel()` (model-strategies.ts) are gone. When a model's cap is hit, switch strategies manually (`go-balanced`, a Zen strategy, or one of the three free strategies).
- **`free-groq` strategy removed** — Groq's free tier (12K TPM window) cannot serve the ~46K-token OLYMPUS system prompt: every request overflowed and opencode's auto-compaction fell into an endless "anchored summary" loop (reproduced on free-groq, free-openrouter and free-big-pickle — all three had been running the same stale groq/gpt-oss-120b config because strategy switches never restarted the warm `opencode serve` server). All `groq/*` model entries and Groq's live-refresh entry were removed too.
- **Strategy switches now restart the warm OpenCode server** — `apply-strategy.js` kills the running `opencode serve` (and clears the conversation→session map) after rewriting opencode.json, so the new per-god models actually take effect instead of the server serving its stale startup config. This was the root cause of "one corrupted session is corrupting others": every strategy test ran the same stale model.

### Fixed

- **Free strategies no longer load cost telemetry** — the free config shape dropped `./.opencode/olympus` (the overlay that writes `~/.olympus/metrics/cost.jsonl`), so the status bar / Cost menu showed no token usage during free sessions. The overlay is back in the free plugin set (now 4 plugins) and cost events flow again.
- **Context indicator always showed 0%** — OpenCode ≥1.18 stores sessions in SQLite (`~/.local/share/opencode/opencode.db`), but `/api/olympus/context-usage` only read legacy JSON session files that no longer exist. The route now reads real usage from the DB (keyed by `conversationId` → warm session, fallback: newest session), so the ctx % + "new session" button work again.
- **"Stop" / reset / new-session didn't actually stop the run** — the terminal's `stop()` only reset client state; the in-flight POST kept streaming for up to 10 minutes (the stuck "anchored summary" loop the user saw, which kept appending events even after reset). `submit()` now uses an AbortController; `stop()`, reset, and new-session abort it, which propagates to `req.signal` and cancels the server-side warm opencode POST.
- **Handoff summaries could poison the next session** — `buildConversationSummary` fed the last 8 messages verbatim; a run of repeated assistant output (e.g. the loop) was replayed into the new session. Consecutive assistant/system/delegation/todo entries now collapse to the last one.

## [0.0.1] — 2026-07-27

The base release — the most complete and alternative way to run OLYMPUS.

### Added

- Initial public release.
- 10 gods (Apollo, Atlas, Artemis, Athena, Dionysus, Hephaestus, Hermes, Persephone, Prometheus, Callimachus) + 118 demigods (128 agents).
- Symphony v1.0 latent dispatch protocol with VibrationalSignatures.
- VaultBrain v3.0 self-curating brain with instinct short-circuits.
- Electron desktop app with Next.js 16 dashboard (localhost:3737).
- 3D Brain Atlas (Three.js / Canvas2D) visualizing gods, instincts, and knowledge.
- Editor Bridge — launchpad for Zed, VSCode, VSCodium, Cursor.
- Terminal Bridge (port 3740) — token-gated WebSocket for IDE extension PTY sharing.
- WebSocket bridge (port 3738) for real-time UI activity feed.
- **Persistent OpenCode session:** every conversation message runs on one warm `opencode serve` instance (`src/lib/opencode-session.ts`, port 3777, env override `OLYMPUS_OPENCODE_PORT`), with context retained across follow-ups. Applies to all strategies.
- 5-layer cascading compression stack (caveman, strategic-compact, Symphony).
- Hot/Warm/Cold skill + MCP tier system (81% input reduction).
- Skill index (sqlite-vec TF-IDF cosine search, 330 skills).
- 8 plugins (dispatch tracker, instinct gate, MCP gate, skill registry, go-cache, dynamic-context, ECC hooks, superpowers).
- 19 MCP servers with 3-layer gating (toggle, API key, god allowlist).
- 6 LLM strategies: go-max-quality, go-balanced, go-budget, **zen-balanced (Zen — OpenCode's pay-as-you-go gateway, full 128-agent shape, no request caps)**, go-with-free-fallback (Free), free-big-pickle (Free Big Pickle).
- 4 LLM providers (OpenCode GO, OpenCode Zen, OpenRouter free, Groq free).
- Eval harness with 5 golden tasks (CI gate via GitHub Actions).
- Benchmark recording (always-on opt-in, local-only).
- Vault backup via isomorphic-git (auto-commit every 5 min).
- AGPL-3.0-or-later license with CLA requirement.

### Changed

- **Free strategy:** `go-with-free-fallback` is labeled **Free** (id kept for back-compat). Primary gods run on the strongest free model currently live (550B / 1M-context flagship), specialists on the second-strongest, Callimachus on a fast background model.
- **Live model refresh:** `scripts/refresh-free-models.js` fetches the current OpenRouter + Groq free model lists, scores them, and writes `~/.olympus/free-models.json`. The Free strategies route gods to the current top models when that file is fresh (≤ 7 days).
- **Free Big Pickle:** all 10 gods — Callimachus included — run on the same best free model (default: `nvidia/nemotron-3-ultra-550b-a55b:free`, 550B params / 1M context). `small_model` + `vaultLlm` stay on Nemotron nano.
- **Groq path upgraded:** Groq-only config uses `groq/openai/gpt-oss-120b` instead of llama-3.3-70b.
- Action route startup timeout raised 45s → 120s with a clearer error message that covers free-tier rate limiting.
- Router plugin hardened: `isMcpTool` / `getMcpServer` guard non-string tool values.
- Action route: prompt/answer/context/new-session messages stream through the warm session; falls back to one-shot `opencode run --format json --session <id>` if the server dies mid-run.
- Settings: per-god model classes are filtered to the active strategy family (GO → `opencode-go/*`, Zen → `opencode/*`, Free → `openrouter/*` + `groq/*`).

### Fixed

- Overlay compile error in `dispatch.ts` (`lastInjectedAt` type missing on the injected tracker).
- Stale per-god overrides no longer silently pin old free models after a strategy default change.
- Auth detection no longer misreads Zen (`opencode`) or free-tier keys as a GO plan.
- Free-tier provider card no longer duplicates the provider list / models in use.

[0.0.1]: https://github.com/texugo7badger/olympus/releases/tag/v0.0.1

## v0.0.57 — 2026-11-03
- Talent Studio simplified: god symbol hero, sector chips, five temperature dots.
- Talent execution profile (temperature/speed/budget/quality) saved and exported.

## v0.0.56 — 2026-11-03
- Per-god animated sigils; night hibernation dialog (1-12h, auto-resume).

## v0.0.55 — 2026-11-03
- DAG balance: max 40% of non-script hops per god; unambiguous artifact reassignment.

## v0.0.54 — 2026-11-03
- Context indicator fixed; light-theme brain contrast; strategy sync; GitHub per project; hibernation plan API.

## v0.0.53 — 2026-11-03
- Talent Studio, MCP market, instinct gate wired, tool budget, cost windows, campaign report, 900 references.

## v0.0.52 — 2026-11-03
- Notification replay/badge fixed; 30-min hop cap; hibernation auto-resume.

## v0.0.58 — 2026-11-03
- Mobile companion (/m): QR pairing, campaign, projects, prompt, voice, preview, git.
- Pairing uses the existing session token in the URL fragment; auth-gated route; rotate revokes.
- Spawn transport enforces the 14-tool budget (v0.0.53 covered warm only).
- campaign-report defaults to the current campaign; --all keeps history.

## v0.0.60 — 2026-11-03
- Remote companion: Cloudflare quick tunnel from the pairing dialog / `npm run mobile:tunnel`; detached, 0600 URL state.
- Phone theme sync both ways; ambient particle field on /m; one boot loader until data/fonts/SSE; pane preloads.
- Project archive (09_Archive, never erased); GitHub source-only .gitignore + init/first commit.
- LAN pairing fixed (IPC token, allowedDevOrigins for LAN/tunnel); hibernation preservation drill.

## v0.0.59 — 2026-11-03
- /talent one click + status-bar button; hydration-stable sigil; god hero contrast.
- Hop launch floor (150s); hibernation auto-resume bounded by the window; token fill from session_v2.

## v0.0.61 — 2026-11-03
- Windowed default; fullscreen opt-in while the Linux renderer crash is cured.
- Crash-loop guard: 3 crashes/2min relaunch once in safe mode; no infinite loop.
- Warm page before load; chat restores last 30 rows and caps Markdown at 16k.
- Performance mode (battery-saver brain, no particles, stable motion).
- Nakkas SVG docs: architecture, hop runtime, token economy, testing, mobile, languages.
- TESTING/RESPONSIVE/LANGUAGES pages; test suites become maintainer-local.

## v0.0.62 — 2026-11-03
- Desktop auth cookie: the terminal's reset-session and every desktop API call
  pass the LAN gate; the phone keeps the bearer header.
- Verified: pair 200, reset-session 200, a real prompt streamed to Apollo.
