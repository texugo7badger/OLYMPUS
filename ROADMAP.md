# OLYMPUS Roadmap

> Mission through v0.3.0 · v0.2.14 ships the v0.2.13 friction-audit reliability slices: Global approval loop, verified packaged runtime, truthful supervisor state, memory-budgeted battery, portable HOME, voice fallback and barge-in, mobile session lifetime, release artifacts and visible guardrails. Upcoming entries are planning targets.

**v0.2.5** — v0.2.5 fixes the companion setup (LAN Host-origin pairing so one-use QR/sessions/devices work; bounded dialog requests), replaces the OLYMPUS mark with the modern minimalist theme-aware icon (one ring + peak + single dot) across desktop, mobile, APK splash/setup/launcher and landing/mission favicons, and adds a user-configurable browser/live-preview power policy — Dynamic (default: only the on-screen tab/preview stays live at 60 FPS; hidden guests unmount and free RAM) or All live — with Electron guest throttling via IPC.

**v0.2.4** — v0.2.4 overhauled mobile (Apollo-Global-first `/m`, Apollo-only web/APK, theme-aware APK setup with splash and QR/paste, infinite/timed sessions and device management) and audited repo privacy.

**v0.2.3** — v0.2.3 hardened the multi-project global layer and closed the release lane: Apollo Global routing/queue verified end-to-end, Skills/Demigods evidence-gated authoring, mobile/APK/webview checks, README hero + 31 real landing screens hashed, docs/9 READMEs/guide/DTA/patch-notes/stable/releases/android regenerated, and the mission roadmap updated through v0.3.0.

The full release history lives in [CHANGELOG.md](CHANGELOG.md). This page is
the forward-looking plan: the score, the ladder, the rules of the climb and
the post-v0.1.0 community work.

<!-- OLYMPUS:FORWARD:BEGIN (generated from docs/guide.html — do not edit by hand) -->
## Forward plan (from the guide data block)

| Version | Sprint | Theme | Evidence | Gate | Status |
|---|---|---|---|---|---|
| v0.1.40 | — | measured baseline: walker 100/100, GO guard, SRI, VaultBrain, Apollo panel | state measured and published | all | measured |
| v0.1.41 | S1 | F0: canonical VERSION + deterministic doc regenerator + divergence CI + menu and dead-lane audit | 0 divergent docs · 0 assigned lanes 404 · 24/24 menu items declared · 2 strategy-only lanes flagged | E2/hygiene | measured |
| v0.1.42 | S1 | F0b: landing v2 + bare-machine installers + repo prune + mission flow/disclosure | 8-language landing · Linux/WSL2/macOS-VM install · flow 100%/Fit/1:1 · privacy page · hygiene 13/13 | E2/hygiene | measured |
| v0.1.43 | S1 | minimal shell: 4 primary nav + Gods/More flyouts, quiet status bar, 6 themes, flat mark, open data | 4 primary nav · 6 themes · /data br 31.8 KB · hygiene 13/13 | E2/hygiene | measured |
| v0.1.44 | — | Electron launch reliability: show the window on boot, packaged icon root, force-show fallback | window opens on Wayland/X11 · packaged icon loaded · hygiene 13/13 | E2/hygiene | measured |
| v0.1.45 | S1 | Shell 2.0: one fullscreen stage, a quiet dock, the brain in a box, a separate command box, the Market and the community reference link | F0 0 warnings · 24/24 menus at 3 levels · 390/768/1440/1920 captured · clean install 10/61/0 · assets hash current · battery 83/83 | E2/E4 | measured |
| v0.1.46 | S1 | Provider Registry + three-state Entitlement Ledger + guarded GitHub/filesystem MCPs + deterministic leaderboard ingest + clean chat + mobile mission header | registry hash-verified · unknown blocks judgment · zero-secret MCP guards · deterministic ingest · clean chat clear · mobile header fixed | E1/E2 | measured |
| v0.1.47 | S1 | Chamber of Limits + Budget Broker: per-phase reserve 15/55/30 + 80% breaker + visible Economy Mode + live budget panel | reserve/breaker tests green · live panel with tags · spend-guard hook additive · review reserve protected · kernel untouched | E1/P0-4 | measured |
| v0.1.48 | S1 | Policy layer: olympus.json + builds/*.json + 3 modes ECO/BALANCED/BURN + BURN guard + AppImage clean install | hash in go-plan.json · invalid build refused · missing subscription blocks install · BURN explicit-only · 10/61/0/0 packaged · 3 buttons | E1/E3 | measured |
| v0.1.49 | S1 | Entitlement-aware Task Router + fallback/degradation + disconnection test + atomic locked writes | router pure deterministic · unknown blocks judgment · BURN never fallback · disconnect parks/resumes without duplicate writes · kill/confirm lock · kernel untouched | E1/E2 | measured |
| v0.1.50 | S1 | Mission 3.0: clean redesign aligned to app and landing + Simple/Advanced modes + canonical animated brand mark | Simple default · Advanced reveals full detail · three-level control removed · 11 views intact · reduced-motion honored · mission-mode 10/10 | E3/E4 | measured |
| v0.1.51 | S1 | Audit closure (menu count, shortcut/mode guards, win32 fsync guard, fail-closed lock) + hash-chained Decision Ledger + P1-2 per-lap odometer | menu 11+12+1=24 · tamper-evident ledger · cycle spend MEASURED · hop allocation DESIGN-MATH · kernel frozen · audit-closure 6/6 | E2/E3 | measured |
| v0.1.52 | S1 | Visible Thinking: seven operational stages, read-only MCP progress and historical event baseline | Simple by default · Advanced evidence · project/turn/campaign isolation · read-auth GET + stdio test | E4 | measured |
| v0.1.53 | S1 | Private Mission kit: olympus-guide MCP (12 tools), encrypted automatic per-project/global benchmarks, explicit approval, full-width custom screens | opt-in kit + 12 tools · AES-256-GCM local snapshots · explicit approval · live Go+ChatGPT limits · battery 99/99 | E1/E3/E4 | measured |
| v0.1.54 | S2 | Pattern Studio exit fix; detached walker recovery; opt-in Mission context read; per-god activity; sandboxed BrowserBox; web/native Craft choice; API authentication boundary | Battery 100/100 PASS · 0 FAIL · 0 SKIP; hygiene 14/14 PASS; clean standalone and three Linux installers verified; isolated AppImage root and health HTTP 200 | E2/E3/privacy | measured |
| v0.1.55 | S2 | OpenAI/GPT connection metadata; palette-aware Linux launcher cache with the canonical mark; public privacy, MCP settings and isolated standalone verification | 105 suites passed with no failures or skips. Linux AppImage, Debian package and tarball audited; packaged standalone root and health returned HTTP 200. Provider authentication stays in OpenCode; Settings retains per-god model selection. Live GPT acceptance and independent review are deferred to manual follow-up; no quota claim. Provider quota follow-up: GitHub issue #417. | E2/F0/privacy | measured |
| v0.1.56 | S2 | Apollo Global in the paired mobile PWA; project isolation; sanitized resume and scoped approvals; quota gate; secure voice | PWA-only; no APK. Full tests, package and persistent health evidence required before stable release | E1/E2/E3/security | planned |
| v0.1.57 | S2 | Signed Android APK using the shared mobile web surface and the user’s own OLYMPUS host | APK ai.olympus.mobile signed (v2/v3, minSdk 26/targetSdk 34) and verified with apksigner/aapt2; HTTPS one-use pairing + scoped device credentials + Android Keystore AES-256-GCM vault; physical-device install/update pending. Subscription-first quota gate parks unknown/stale/exhausted without a model call; per-god pins; free-API radar with training warning; builds E/F; updater metadata gate; reversible Janitor. Offline tests green; kernel frozen. | E1/E2/E3/security | candidate |
| v0.1.58 | S2 | Benchmark engine + history import; Mission & Landing v3 (APK + Web Connect QR + Continue/Explore); free-lanes@1 radar seed; Build F→G rename; updater v2 | Source fingerprints, token coverage, event vs campaign denominators; 22-lane free-lanes seed with Cloudflare Workers AI Tier A and training/dataClass gates (no routing change); Landing 8-language parity; updater alias repair + single-instance-safe relaunch; APK/installers audited | E1/E2/E3 | measured |
| v0.1.59 | S2 | Refinement & Hygiene: minimal UX/UI, live limits (Favorites + Free), BrowserBox tabs/favorites, Guide & Update wizard once per version, ZEN removed, automatic presets ECO/BALANCED/BURN + user strategies empty by default, strict 8-language i18n, docs hygiene, Android setup i18n + emulator test | Battery 110 PASS / 0 FAIL / 0 SKIP of 110 · hygiene 13/13 · tsc clean · i18n-strict + docs-freshness + private-dev-privacy green · APK 0.1.59 installed and captured on Android 34 emulator · kernel untouched | E2/E4/i18n | measured |
| v0.1.60 | S2 | Real cost & automatic routing: OpenCode v2 DB + integration-env connections (OpenAI, Cloudflare Workers AI, OpenRouter, NVIDIA, OpenCode), single live limits card, real ledger cost window (providers, tokens, cache, recent requests; no per-god presets or duplicate GO measures), automatic Settings, lean Market (no browser), faster BrowserBox + previews | Battery 111 PASS / 0 FAIL / 0 SKIP of 111 · hygiene 13/13 · tsc/lint clean · OpenAI + Cloudflare Workers AI detected connected from OpenCode v2 DB · one live limits card + real ledger cost window · automatic Settings · lean Market · faster BrowserBox/previews · APK 0.1.60 | E2/E4/i18n | measured |
| v0.1.61 | S2 | Korean (9th language) & OpenCode 2.6.6: complete ko dictionary across app, landing, READMEs, Android and diagrams; --probe mock gate + pins; leaked-PT cleanup; packaged opt-in MCP kit + HOME-isolated tests; minimal AGENTS/CONTRIBUTING | Battery green · hygiene all PASS · tsc clean · i18n-audit + strict 9 languages · OpenCode 2.6.6 gate approved with mock probe · 0 hardcoded PT · MCP kit packaged · README.ko.md | E2/E4/i18n | measured |
| v0.1.62 | S2 | Landing + Mission expanded for humans and agents: weekly curation, simulations and discoveries flow | Public pages carry provenance · private workspace separated · contribution prompts verified · 9-language landing · curation API read-auth | E3/E4 | measured |
| v0.1.63 | S2 | Controlled dispatch and resume via MCP | Authenticated explicit execution · confirm=true mandatory · idempotent replay · dispatch enqueues only (0 paid calls) · resume delegates to startDetachedWalk guards | E2/E3 | measured |
| v0.1.64 | S2 | Free-lanes canary R3 (Cloudflare Workers AI opt-in) + Build F (free) + opt-in free continuation UX GA + DEGRADAÇÃO fields | Canary passes only with consent + data-class gate and gate-green ≥ baseline−2pp · Build F clean opt-in with 0 paid calls · all-dead/failed parks never paid · DEGRADAÇÃO schema with paidCalls 0 | E1/E2/E3/security | measured |
| v0.1.65 | S2 | Optional run ledger + free-lane telemetry behind a flag (default off) | Flag off → byte-identical routing to v0.1.60 · consent round-trip · allowlisted bounded JSONL · routing/budget modules never import the ledger | E2/E3 | measured |
| v0.1.66 | S2 | Optional recommended isolation profiles (default off): visible permission policy + kill switch | Default off (disabled profiles allow every action unchanged) · desktop/vps profiles deny sensitive paths and commands · visible policy with limits · kill switch (env + API) tested | E2/E3/security | measured |
| v0.1.67 | S2 | Release hardening: Korean landing/mission parity, packaged kit audit, full battery + docs regen, roadmap to v0.2.0 | Battery green · docs:check/regen/f0 green · v0.1.61..v0.1.67 measured in guide road · v0.1.70..v0.2.0 planned · packaged MCP kit + HOME isolation verified | E2/E4 | measured |
| v0.1.68 | S2 | UX refinement I — OpenCode latest preflight, Settings (Mission last, persistent passphrase, editable presets, unified Brain), unique icons, diagnostic bundle removed, Create Screen fluidity | Preflight script + npm lane · passphrase generated/saved 0600 and auto-used · presets auto default + user god->model presets · Mission at end · unified Brain with Compact Brain · no Diagnostic bundle · outside-click/Escape Create Screen · tsc/docs green | E2/E4/i18n | measured |
| v0.1.69 | S2 | UX refinement II — Dashboard/More dedupe, pinned panes, explanatory LLM Strategy, full Benchmarks, Vault + extensions card | More drops Market/Settings/God Intelligence duplicates · pinnedPanes persisted to dock · LLM Strategy explains automatic/ECO/BALANCED/BURN/builds/presets/providers · Benchmarks optional local off by default · Vault + extensions card · stored passphrase auto-used · presetModelForGod in model resolution | E2/E4/i18n | measured |
| v0.1.70 | S2 | UX refinement III — Browser/Live Preview URL sync + GPU, blank browser start, terminal free chat, project/global autonomy | Blank browser (0 preloaded sites) · did-navigate/in-page + iframe URL sync · backgroundThrottling off · GPU flags + diagnose script · terminal prompt buttons removed · autonomy per project + global | E2/E4/i18n | measured |
| v0.1.71 | S2 | UX refinement IV — Gods legend + base/acquired split, Logs filters, notification taxonomy | God detail legend + base/acquired sections · God Intelligence loops legend · Logs outcome filters + Esc · Notifications 4 categories + badges | E2/E4/i18n | measured |
| v0.1.72 | S2 | UX refinement V — Cost transparency, dynamic chart, opt-in telemetry, default-off free endpoints | Provider pins/links · local-only telemetry off by default · bars/area/line chart + explanations right · free endpoints off by default with exact lane, tokens/s, training warning, revoke/kill | E2/E4 | measured |
| v0.1.73 | S2 | UX refinement VI — Market embedded browser + Agents, Craft cleanup, References web search + saved links | Market tabs catalog/browse/agents · BrowserBox embedded · Agents from dispatch-graph · Craft no Studio/engine bridge · References web search + save link via /learn | E3/E4 | measured |
| v0.1.74 | S2 | UX refinement VII — Mobile companion: HTTPS-optional APK pairing, persistent PWA, Apollo-only web, one QR | Direct http(s) origin allowed outside tunnel · APK cleartext optional for paired origin · one-use #pair code · Keystore AES-GCM · localStorage persistence · Apollo-only web + APK god switching · QR note | E2/E4/mobile | measured |
| v0.1.75 | S2 | Landing v4 + docs/screens/README/Mission | Hover/pointer unfold (no buttons) · 00 Install, 00 Connect, 01 Walk, 02 Pantheon, 03 Brain, 04 Mission, 04 Curation, 05 Mobile, 06 Receipts, 07 Features · latest-only download · APK-only mobile · 18 prints + tips · 9 languages incl. ko · docs/readmes/guide regenerated | E3/E4/i18n | measured |
| v0.1.76 | S2 | Symphony 2026: return_to(god, slice), one writer per surface, layered review | Pure symphony-2026 module + auth-gated API · ≤2 cycles · quality cap 30% · cache ≥89.7% · 12 behavioural checks | E1/E2/E4 | measured |
| v0.1.80 | S2 | Artifact dispatch + routed previews + Blender/Godot/Playwright MCP canary | Pure artifact-dispatch module + auth-gated API · 5 lanes · canary MCPs default-off with consent + kill switch · 9 checks | E3/E4 | measured |
| v0.1.85 | S2 | Sealed vault: per-category compression, verify-before-discard, memory fallback, export/import | Pure sealed-vault module + auth-gated API · 5 categories · archive verify-before-discard · memory fallback · AES-256-GCM/scrypt envelope · 11 checks | E2/E4 | measured |
| v0.1.88 | S2 | Community exchange: encrypted capsules | Pure community-exchange module + auth-gated API · secret refusal · review quarantine · explicit approval import · 11 checks | E3/E4 | measured |
| v0.1.90 | S2 | Callimachus: composite score + daily discovery + quick-circuits + benchmark intake + price ledger | Pure callimachus-2026 module + auth-gated API · composite weights 50/20/15/15 · daily discovery · quick-circuit floors · benchmark intake · price ledger · 8 checks | E1/E2/E4 | measured |
| v0.1.95 | S2 | Experiment 2026: A/B/C/D+F fixed task set + published baseline | Pure experiment-2026 module + auth-gated API · 5 builds · 6 fixed tasks · deterministic baselineId · comparability verification · 9 checks | E1/E2/E4 | measured |
| v0.1.99 | S2 | Final calibration + pruning + feature freeze | Pure freeze-2026 module + auth-gated API · freeze guard allowlist · protected-area pruning · calibration with stale-price exclusion · 7 checks | E1/E2/E4 | measured |
| v0.2.0 | S2 | OLYMPUS v0.2.0 — release: verification + builds A–D tested fallback + branch policy for self work | Annotated tag v0.2.0 · AppImage + latest-linux.yml + APK + SHA256SUMS · 9 READMEs + guide regenerated · builds A–D fallback matrix (never automatic pay-as-you-go) · branch policy for self work · release verification API · 6 checks | E1/E2/E3/E4/i18n | measured |
| v0.2.1 | S2 | UX fixes + Apollo Global pinned + Skills & Demigods + Apollo-only Creativity | Theme tooltips · Vault Library/Talent Gem · Strategy+Skills pinned · evidence-gated skills/demigods · clickable presets + campaign lock · themed BURN dialog · live versioned model · Global pinned + orchestrator · Apollo-only studio + animated logo + Global creativity | E2/E3/E4 | measured |
| v0.2.2 | S2 | Landing v5 (unslop): button unfold, real screens everywhere, real brain simulation, unique numbering, minimalist download, updated connect, roadmap to v0.3.0 | Real screenshots 31 · 18 cards + full gallery · real graph 163 nodes/160 links simulation · button unfold/compact · unique 00–07 · minimalist download · APK next to Download · Go/GPT/Cloudflare/Local · 9 languages · roadmap v0.3.0 | E3/E4/i18n | measured |
| v0.2.3 | S2 | Global orchestration + mobile/APK/webview validation + docs/screens/README/Mission + roadmap to v0.3.0 | Global API verified with 2 projects (targets/opened/queued/messages) · 31 landing screens hashed · README hero real capture · 9 READMEs/guide/roadmap v0.3.0 · AppImage + latest-linux.yml + APK + SHA256SUMS | E1/E2/E4/i18n | measured |
| v0.2.4 | S2 | Mobile overhaul: Apollo-Global-first /m, Apollo-only web/APK, theme-aware APK setup with splash + QR/paste, infinite/timed sessions and device/session management; repository privacy/.gitignore audit | Apollo-Global-first mobile · Apollo-only web/APK · APK splash (mark + version only) · 6 theme-aware setup screens · infinite/24h/7d/30d sessions · list/disconnect devices + new pairing · 0 tracked secrets · fresh AppImage + APK | E2/E3/E4/i18n | measured |
| v0.2.5 | S2 | Companion pairing fix + modern minimalist theme-aware icon + dynamic browser/live-preview power (60 FPS rule) | LAN Host origin + bounded companion requests · complete ring+peak+dot mark on full-bleed midnight tile (no white border) desktop/mobile/favicons/hicolor · dynamic/all-live browser+preview policy · hidden guests freed · Electron guest throttling · dynamic roadmap through v0.3.0 · fresh AppImage + APK | E2/E3/E4/i18n | measured |
| v0.2.6 | S2 | Apollo Global execution and Companion recovery | SOURCE · project-scoped turns, visible results, long drafts and one-use links; physical Android verification pending | E2/E3/E4 | built |
| v0.2.7 | S3 | Auto provider fallback and Global quota clarity | SOURCE · ChatGPT → Cloudflare Workers AI ladder with visible degradation; legacy queue labels and quota diagnostics; no PAYG/BURN | E2/E3/E4 | built |
| v0.2.8 | S3 | Arsenal visibility, MCP API-key auto-equip and Mission talents | SOURCE · project/global skills + MCP visibility, status-bar API Keys with dynamic auto-enable, safe Mission community talent-sharing roadmap | E2/E3/E4 | built |
| v0.2.9 | S3 | Global recovery and phase routing | SOURCE · Cloudflare one-shot pin, dead-owner lock recovery, serial Global campaigns, RAM and swap admission, optional Astra planning and review | E2/E3/E4 | built |
| v0.2.10 | S3 | Apollo Global, Model Pulse and packaged walker | SOURCE · serial Global execution, browser GPT quota provenance, bundled walker, live operational controls | E2/E3/E4 | measured |
| v0.2.11 | S3 | Permission-first routing and Mission focus | SOURCE · ECO/MODERATE/BURN presets, Astra permission, Free eligibility gates, simplified Mission and live version | E1/E2/E3/E4 | built |
| v0.2.12 | S3 | Compact Apollo Global, routing switcher and packaged runtime roots | SOURCE · compact Global console with ECO/MODERATE/BURN, graceful DEV shutdown, weekly GPT window, standalone data roots | E2/E3/E4 | measured |
| v0.2.13 | S3 | Global-pattern single terminals, shared PAYG and 9-language voice | MEASURED · single terminals share the Global compact header/Model Pulse/Parthenon rail; shared Workers + OpenCode PAYG toggle in ECO/MODERATE/BURN; edge-tts + whisper cover 9 languages; paired mobile opens the full shell; 6-theme landing screens recaptured | E1/E2/E3/E4/i18n | measured |
| v0.2.14 | S3 | Execution reliability — Global approval loop, verified runtime, truthful state, portable HOME and visible guardrails | MEASURED · 299/299 battery green; R-01..R-11 friction-audit slices: approval loop + one-click approve, sqlite-vec packaged/verified, stale supervisor/lock reconciliation, battery pressure admission + --only/--list, OLYMPUS_HOME onboarding, voice cooldown/barge-in, mobile session lifetime, release artifact upload, projects:state inventory, visible guardrails + 24h ledger, i18n-strict in core | E1/E2/E3/E4/i18n | measured |
| v0.2.15 | S3 | Voice, mobile and terminal UX hardening | SEED · R-06..R-08: TTS retry/streaming and per-language preflight (en/ar/ko), persistent STT worker and barge-in; atomic mobile full-shell exchange; composer send state and coherent labels | E2/E3/E4/i18n | planned |
| v0.2.16 | S3 | Battery, CI and worktree hygiene | SEED · R-09/R-10: memory-budgeted serial battery with honest unverified report; standalone artifact gate; single project-state inventory and explicit plan policy | E2/E3/E4 | planned |
| v0.2.20 | S3 | Consent-based updates and visible guardrails | SEED · R-11 + Android and PWA rollout rehearsal: PAYG/BURN/Astra/cost caps auditable in the UI and ledger | E2/E3/E4 | planned |
| v0.2.25 | S3 | Optional assistant and teaching | SEED · Accessibility and resource measurements | E2/E3/E4 | planned |
| v0.2.40 | S3 | Repository workflows | SEED · Project isolation and file navigation | E2/E3/E4 | planned |
| v0.2.60 | S3 | Stabilization | SEED · Privacy, performance and usability review | E2/E3/E4 | planned |
| v0.2.99 | S3 | Release freeze | SEED · Regression and rollback gates | E2/E3/E4 | planned |
| v0.3.0 | S3 | OLYMPUS v0.3.0 — research-driven next horizon: websearch-grounded self-improvement base, multi-project orchestration, skill/demigod ecosystem, mobile parity | new-session websearch study · roadmap v0.3.0 · measured baseline | E1/E2/E3/E4 | planned |

<!-- OLYMPUS:FORWARD:END -->

## v0.2.13 friction audit — reliability first (v0.2.14 → v0.2.20)

> **SOURCE · v0.2.13 session retrospective.** Neutral product language; no
> project names, prompts, host paths or credentials. Every row is a planned
> gate until measured; the road rows above carry the matching version.

| ID | Pri | Area | Friction observed | Target | Acceptance gate |
|---|---|---|---|---|---|
| R-01 | P0 | Global | Apollo Global dispatches but stops on `attention`; an approval stayed unsent in the composer; no handoff pause between serial projects | v0.2.14 | One explicit approval continues execution; optional stop-after-project handoff; 0 stuck composer states |
| R-02 | P0 | Runtime | Packaged walker omitted `sqlite-vec` and crashed at boot with `Cannot find module 'sqlite-vec'`; the standalone gate did not catch it | v0.2.14 | `sqlite-vec` + platform binary shipped and asserted; walker boot smoke in the artifact gate |
| R-03 | P0 | State | Supervisor and lock stayed `running` with a dead PID while run-state and hop-state disagreed | v0.2.14 | Dead PID reconciles to failed/attention and stale lock clears in <30 s; one source of truth in the UI |
| R-04 | P0 | Resources | Host RAM/swap pressure blocked the full 288-suite battery and competed with walker and builds | v0.2.14 | Memory-budgeted serial execution; walker survives >80% swap; full battery without OOM/swap kill |
| R-05 | P0 | Onboarding | Onboarding ignored `OLYMPUS_HOME`, so the wizard reappeared over isolated captures | v0.2.14 | Isolated `HOME`/`OLYMPUS_HOME` keeps wizard state; captures show no overlay |
| R-06 | P1 | Voice | TTS failed or fell back in en/ar/ko; cold STT latency; no barge-in/stopSpeaking | v0.2.15 | Per-language TTS preflight + retry/streaming; persistent STT worker; barge-in measured in `docs/OWNER-BENCHMARKS.md` |
| R-07 | P1 | Mobile | Full-shell exchange depended on cookie + shell marker + reload; 401/allowlist flow was brittle | v0.2.15 | Paired PWA/APK opens the shell without manual reload; session expiry/renewal and 401 diagnostics covered |
| R-08 | P1 | UX | Composer send state, `running`/`attention`/`IDLE` labels and Model Pulse/PAYG/Parthenon discoverability caused friction | v0.2.15 | Coherent labels from one source; explicit send state; two-project usability check with no ambiguous state |
| R-09 | P1 | CI | Heavy battery lacked a memory budget and an explicit `unverified` report; artifact gate missed native dependencies | v0.2.16 | Serial battery with budget and honest `unverified` marker; CI validates standalone/AppImage |
| R-10 | P1 | Projects | Dirty worktrees, degraded campaigns and silently preserved prior plans had no single inventory or policy | v0.2.16 | One project-state inventory (git dirty + hop-state + campaign) and explicit plan-write policy |
| R-11 | P2 | Governance | PAYG/BURN/Astra/cost-cap guardrails need visible UI and ledger audit evidence | v0.2.20 | Route test blocks BURN/Astra without permission; ledger shows no unauthorized spend; guard visible in UI |
| R-12 | P2 | Portfolio | One named project scope was absent from the vault | owner decision | Owner confirms repository/folder or drops the scope; no code change before that |

**First light slices landed on `dev` (v0.2.14 in progress, not yet released):**
R-01 (explicit approval continues pending Global turns + serial stop + one-click
approve on `attention`), R-02 (standalone `sqlite-vec` copy + pre-boot
verification), R-03 (supervisor and stale-lock reconciliation), R-04 (battery
pauses/skips under host memory pressure and reports unverified suites), R-05
(`OLYMPUS_HOME` onboarding), R-06 (known-good voice first + failure cooldown +
barge-in/stopSpeaking), R-07 (full-shell exchange retry + visible error + cookie
lifetime tied to device expiry + expired session cleared on boot), R-08
(localized Global turn labels +
awaiting-approval count + composer approval hint), R-09 (Release workflow
uploads AppImage + updater metadata + checksum + battery `--only/--list`),
R-10 (read-only
`projects:state` inventory + health summary) and R-11 (visible guardrails pill in Model Pulse +
`guards` on strategy-controls GET/POST + BURN/Astra gate tests + read-only 24h
ledger summary).
Packaged evidence arrives with the v0.2.14 GitHub build; nothing here is marked
measured until that artifact exists.

## Where the score stands

The independent analysis v3 (v0.0.71) scored **6.29 → 6**: product shipped,
score flat. The three chronic debts are the reason:

| Debt | State | Closed by |
|---|---|---|
| Cost | measured tokens/hop, list value, invoice unknown | v0.0.72 (this release) |
| Focus | 132 agents, +3.958 lines, no pruning | v0.0.74 |
| People | 2 stars, 0 forks, 0 external user | v0.0.78 |

The ladder alone is worth ~7.1. **8.0 requires pruning + public tests + one
external user.** 9.0 and 10.0 are community and sustainability, not versions.

## The ladder

| Version | Theme | Evidence that closes it |
|---|---|---|
| **v0.0.81** | Public core + FPS + checkpoint | 10 suites + CI; fps probe; 7.x |
| **v0.0.80** | Alignment + fast preview | meter + one-turn skeleton |
| **v0.0.79** | Secure preview share | scoped link + proxy |
| **v0.0.78** | Voice + phone + suspend | ladder + drill |
| **v0.0.77** | Creative flow | hop sheet + mic + queue + god↔god |
| **v0.0.76** | God chat | Parthenon conversation per god |
| **v0.0.75** | Live truth | dashboard = lane telemetry; hop sheet live |
| **v0.0.74** | Clean input + census + docs | paste → `[name]`; census 122/14/3; SVG on every doc |
| **v0.0.73** | Detached supervisor (#291) | one process per lane; crash drill; boot adoption; start/stop/status |
| **v0.0.72** | Cost truth + docs gate + spend caps | `cost:audit` measured; caps tested; `docs:check` green; strategy guard |
| v0.0.73 | 8-hour soak | soak report: 0 lost hops, RSS bounded, p50/p95 |
| v0.0.74 | The pruning | census 132 → ~30 dispatched; negative line delta; #317 cancelled |
| v0.0.75 | Public tests + control | a clone runs the pure core; hop detail; real ETA; per-god chats |
| v0.0.76 | Measured 60 FPS + renderer | `fps:probe` p50 ≥ 58 on four surfaces; 24h uptime; Mark + Atelier |
| v0.0.77 | AIME 79/79 | frozen plan finished; per-hop report; 0 unnamed parks |
| v0.0.78 | Distribution + first external user | one human issue; one campaign on another machine |
| v0.0.79 | Checkpoint 8 (honest) | independent review confirms 8.0 or says 7.x |
| v0.0.80 | Headless worker < 1.5 GB | RSS measured; campaign 100% headless |
| v0.0.81 | 100-hop + 7 days + external campaign | 100/100; a campaign from another machine published |

## Rules of the climb

1. **Minors only** — never `0.0.x.1`, never skip a number.
2. **No new surface before the 8** — no theme, voice, panel or screen. Extend
   what exists. v0.0.74 must shrink the product.
3. **AIME is the exam, not the workspace** — read-only until the maintainer
   asks.
4. **No claim without a probe** — tokens need a row, FPS needs the probe,
   "running" needs the health probe.
5. **Docs move with the tag** — `npm run docs:check` is part of the gate.
6. **#317 (vendor-all MCP) is cancelled** — the curated 39 tools are the asset.
7. **Evidence is public, raw campaign data is private.**

## v0.0.72 in one screen

- `npx tsx scripts/cost-audit.ts --lane <project>` — tokens, cache hit,
  p50/p95, list value, invoice, null-token gaps.
- `~/.olympus/cost-caps.json` — 5h / weekly / monthly caps on the list value;
  a cap parks the hop by name (`cost-cap-*`).
- `npm run docs:check` — VERSION, README, CHANGELOG, ROADMAP, STABILITY and
  the retired 97% claim are gated.
- Strategy switch while a walk is live → refused with the holder named.

## After v0.1.0 — updates, changelog and the community as part of OLYMPUS

- **Update flow (stable and dev channels).** When a new build is available,
  OLYMPUS asks before updating; the update runs behind the branded animated
  loader with the OLYMPUS mark and a real progress bar. A multilingual,
  simple changelog explains the new features, fixes and known bugs. Stable
  and development channels are separate: the dev channel shows what is being
  built in real time, with an explicit “possible bugs” warning, and never
  silently replaces the stable tag.
- **The community builds the base.** Users can export/import instincts,
  skills, MCPs and vault knowledge as signed build packs; a non-developer can
  publish a pack through the app (upload/push) without touching the repo.
  The OriginKit/reference catalog feeds the same pipeline. Each OLYMPUS learns
  from its own user, and the community can share what worked.
- **Free lanes are community experiments, not a promise.** The official build
  does not ship a “free strategy” that failed the benchmark; the UI makes it
  easy to find/test a community free build and warns about small contexts,
  weak tool use and rate limits. A working free recipe can be pushed back as a
  build pack.
- **The 8-hour night benchmark.** A scheduled overnight campaign produces the
  benchmark/log bundle (workflow, token spend, instincts and knowledge
  learned, per-hop truth) that becomes the evidence for the next model,
  prompt and routing decisions.

## v0.1.0 — the native OLYMPUS app and the real home-screen widget (priority)

The v0.0.85 companion is an installable **PWA**: `/m` and `/m/widget` have
their own themed manifests, icons and service worker, and the phone can add
both to the home screen with the same mark in the active palette. A PWA can
not place a live **home-screen widget** on Android/iOS — the OS only exposes
widgets to native apps. That is a platform limit, not a missing script.

- **Delivery:** a thin Capacitor/TWA wrapper reuses the same `/m` and
  `/m/widget` surfaces (one codebase, no second UI), with **Glance** for the
  Android/Samsung home-screen widget and **WidgetKit** for iOS. The wrapper
  reads the same session token, theme store and notification feed.
- **The widget:** campaign progress, the in-flight hop, the parked reason,
  the next hops and the briefing — read-only, refreshed by WorkManager, with
  one tap opening `/m/widget` (never the PC screen).
- **Notifications:** the wrapper adds true background push (Web Push
  subscription + VAPID, or FCM/APNs) so a settled hop reaches the phone even
  when the PWA process is gone. Until then the PWA notifies while it is
  running; the UI says so explicitly.
- **Acceptance:** installable APK/IPA, themed launcher icon, one widget per
  home screen, background notification on hop done/park, and the same
  briefing in the user's language. The PWA remains the zero-install lane.
