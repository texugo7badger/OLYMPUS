**v0.1.32 is the current release** (2026-12-07) — Capacity, Project Flow & Mobile Chat: the Parthenon shows how many projects fit now from measured RAM (~1.1 GB/walk, ~1.5 GB/preview, 1.2 GB floor) and cost (monthly % vs the 85% hard stop, ~$0.50 Eco project-day); policy 1 active + 1 background walk, 1 preview, capped at 2 — today 1 walk (cost). Tabs carry planning/execution/paused/finished and + opens a new or existing project; a stopped preview stays stopped; the saved language survives a reboot; terminal MCP profiles are gone (baseline + hop autoequip, Atlas included); Smart Burn explains itself; the mobile companion has a terminal with report, project switch and prompts. OpenCode 2.4.5; runtime 77/77.

**v0.1.26 is the current release** (2026-12-06) — Project strategies, real pause & request-aware GO tiers: every project owns its strategy in `project-strategies.json` (AIME and 7badger independent); pause kills the walker process group and lane lock and the Atlas warden refuses to restart a paused lane; Budget/Balanced stay on lanes at or above ~4k requests/5h (Hy4 Flash, DeepSeek V4.1 Flash, MiMo-Flash, GLM-5.3-Flash, GPT-6 Luna); Kimi K3.1 Pro is out of Quality after 13.6% of its monthly cap; Qwen3.8 Flash is benchmark-best for frontend but OpenCode 2.4.5 returns 401 on its Go Anthropic route, so GLM-5.3-Flash is the working frontend lane; DeepSeek V4 Pro is 1,040 req/5h and V4.1 Flash remains the planner/backend default; the Apollo interview reprices per hop/walk and recommends Budget/Balanced; global default is Budget; runtime 72/72.

**v0.1.25 was Optimization, Brain v2 & the i18n long tail** (2026-12-06) — the Parthenon/phone show Atlas's effective model from the strategy + Smart Burn (no hardcoded HY3); Settings expose the burn policy, model source and Atlas lane; a fresh 5h cycle plans with quality and only execution steps down; a persisted hop-variant switch (`standard`/`low`, B5 ~83% thinking-token cut) applies at the next hop boundary; `npm run brain:v2` writes a deterministic scorecard (218 active, 187 project, 0 quick, 51 knowledge, ~95k context tokens, confidence 0.669 avg, retrieval P@5 73% / MRR 0.733); multi-project tabs keep one mounted terminal + OpenCode conversation per project (folder identity, no alias; light-theme Atlas); Craft/MCP/References/Logs/Preview/Vault/Benchmarks/Frames/Task sheet/Patch notes chrome and the shell surfaces are localized in eight languages; runtime 66/66.

**v0.1.24-hotfix.3 was Core Flow** (2026-12-06) — eight localized 1800×1000 infographics explain one real call end to end (OLYMPUS on OpenCode v2, Apollo/Atlas, RAG, RLM, Symphony, verification, memory, $40/$190/~$113–125). v0.1.24-hotfix.2 was Arabic language card: `languages.svg` renders **العربية** with an RTL end anchor and an Arabic font stack inside the card. v0.1.24-hotfix.1 was Time & i18n polish: the image ladder shows **quality · cost · time**; the critical loop verified the single strategy (GO Balanced everywhere, GO Ultra = extreme), the statusbar step/list/invoice-unknown chip, the Parthenon and brain in light mode, and the God Intelligence/Recent Activity dashboards in Portuguese. v0.1.24 was Media & Growth: the honest media matrix (`GET /api/olympus/media`) probes the real GPU/VRAM/RAM/ComfyUI, recommends the local model tier (8/12/24 GB), lists the free/BYOK image ladder and labels every Craft app by maturity; PhotoCraft/PdfCraft are early alpha, CAD/full video/full game pipeline are not claimed. `POST /api/olympus/media/pack` generates 1–4 real assets into the Media Vault (games/marketing pilot), with no autonomous ad spend. Seven localized READMEs are complete with the same 24 sections (including the new core-flow infographic), and localized SVG screens/guide/core-flow are version-stamped on every push. v0.1.23 was Global OLYMPUS & Economy: Arabic (RTL) first-class with a 332/332 desktop core; eight READMEs with self-hosted SVG language buttons; the economy flowchart ($40/$190/~$113–125, step/list/invoice unknown); `npm run push:dry`; hygiene 9 gates. v0.1.22-hotfix.1 was the campaign-report isolation fix. v0.1.22 was Apollo Interview, Cost & Live Logs. v0.1.21 was Chat, Marks & Walk Report. v0.1.20 was Strategy & Control Plane. The last full 72-suite stable gate remains v0.1.17. **v0.1.18 was** GO Ultra and planner-sized hops (64k output ceiling, 60/120 tool budget, 20-min hop, 120-min campaign). **v0.1.17 was** share links and OpenCode 2.4.4; **v0.1.16 was** Cost truth, Smart Burn and i18n; **v0.1.15 was** OpenCode 2.4.3; **v0.1.14 was** Stability & walk truth; **v0.1.13 was** Marks 2.0 (element + screenshot + recording); **v0.1.12 was** Cost/GO stability and the isolated console; **v0.1.11 was** P0 stability hotfix; **v0.1.10 was** (2026-11-28) — modal/i18n patch; **v0.1.9 was** (2026-11-28) — final polish and truth: one 1920×1080 clean screenshot, the consolidated base brain, MCP profiles + Craft focus, clean boot/Smooth, seven-language Parthenon/menus and the final release gates. **v0.1.8 was** **v0.1.7 was** base brain, clean boot and shell i18n: the AIME audit/reset (79 seeds, 51 knowledge notes, 187 project memories), strict quick circuits, Brain health + brain:bench, Smooth startup, cost-free status bar, Parthenon/menu translations in 7 languages, and the modal/dock fixes. **v0.1.6 was shell truth and focus:** one repository screen, a status bar that never clips labels, one branded loader language, clean boot without a project, the hibernate window in taskbar/alt-tab, six Logs tabs, and the Vault truth (242 active instincts, 1,041 archived, 0 quick circuits; the brain-maturity card removed). **v0.1.5 is the previous stable.**

**Next — v1.0:** the final hardening audit (docs, gates and the long-run stability battery) before the 1.0 release.

**v0.1.3 was the retrieval and learning foundation** (2026-11-27) — local hybrid retrieval, ECC confidence/scope/1-in-10, skill index repair and the Context7 cache; folded into v0.1.4.

**v0.1.4 was the test candidate** (2026-11-27) — resonance, derived builds and a bounded RLM: the Resonance Index pre-aggregates 8,235 outcomes into 609 signatures (0 fake quick circuits), the Build Compiler gives an unmatched hop a validated derived loadout with evidence-gated promotion, the RLM envelope caps recursion at depth 2 and 4 children, retrieval gained an embedding cache and a background job, and the v0.1.2 brain/strategy/cost regressions are fixed. 66 hermetic suites were green. **v0.1.5 later became the stable baseline; v0.1.4 remains a prerelease.**

**v0.1.2 was performance and truth** (2026-11-26) — performance and truth: the idle atlas pauses its frame loop (render on demand), lean mode drops the expensive passes, the Pantheon measures 60 FPS p50/p95 in the software window (no long tasks), Craft and References are separate menus, native tools are detected, References Use stages an editable question, and Callimachus runs a deterministic 15-minute pass with a 1/hour model budget that only spends on cross-project evidence. The fake 33 quick circuits are gone: 0 validated, 187 project-scoped, 55 technical. `npm run hygiene -- --battery` runs 8 gates and 57 hermetic suites.

**v0.1.1 was fluidity** — one Apollo terminal, a clean Parthenon, loop-blocked Continue asks Apollo with Atlas evidence, hibernate keeps a live campaign server, and OpenCode 2.4.2 is gate-approved.

**v0.1.0 was the stable launch** (2026-11-25) —
GO lane truth (real 1-token probes; dead qwen/minimax lanes fail over to
verified lanes), the generation boundary applies the staged next plan, every
completed hop writes an empirical instinct, Apollo reports WHERE / WHAT / NEXT /
NEED YOU / FILES from disk, the preview window uses the browser iframe, marks
batch to Apollo, the boot handshake accepts Next 16 CSS, cost/burn keep the
last good reading, design truth carries provenance, and notifications dedupe
with an honest ×N. `npm run hygiene` passes tsc, lint, docs, strategy sync, privacy, suite
manifest and audit-high; the 57 hermetic suites are green; HYGIENE.md declares
the limits. v0.0.99 is the previous stable: hygiene total plus the interactive
REAL-origin preview (Electron webview, replay-safe hop reloads) and the phone as
a first-class prompt/voice lane. The 0.0.98 line is complete (generation
boundary, Portfolio, delivery profiles, Plan Health, Recovery Log/real errors,
OpenCode 2.4.1, boot truth, slow-lane truth and the verification guard);
`v0.0.98` is the base.
v0.0.97 remains the previous release: the GO console anchor, stale-anchor
pause, rolling 65/80/100 and the qwen→DeepSeek guard. v0.0.96: hibernation v2, GO truth and the smart burn: X quits by default while hibernate is explicit; hibernate waits
for streaming turns, keeps a preview only when a live hop needs it, records and
restores stopped previews; the GO graph uses the console anchor plus local
delta with a Monday 00:00 UTC weekly reset; smart burn picks a GO-only roster
at hop/message boundaries without rewriting `opencode.json` or killing the
warm server. v0.0.95 remains the previous release: OpenCode v2 2.3.2
gate-approved, boot/hibernate patch-notes teaser and the `/patch-notes` screen.
v0.0.94 remains the browser-session preview, durable Apollo mark plans and
dev-server-aware hibernation; v0.0.93 delivered the walk that owns itself and the marks that stay: durable per-project mark queues with copy/send to Apollo; the hop
prompt carries the exact deterministic contract and `## Result`; artifacts are
verified on disk before a plan re-runs; quarantine and recovery budgets are
scoped per campaign/generation; auth lanes do not silently expire; independent
branches keep walking; hibernation rejects an expired plan and pauses no
unattended walk for user activity; OpenCode 2.3.0 passed the isolated gate and a
real Apollo turn; Athena's design skin follows the project contract. The
previous release, v0.0.91, delivered the page map + design contract, the Athena
design studio, Quick Edit, the ETA band and the startup update box; a
≤3-file/≤200-line mark becomes a Quick Edit with typecheck/lint and undo; the
ETA is a p50/p90 band with park rate and the Parthenon carries the design score
and list value; per-hop MCP activation gives design hops Nakkas + Playwright;
and the night shift runs headless through systemd-run, outside the app cgroup,
with a hard stop and a morning report. The startup update box surfaces the
electron-updater events on launch (5s), with Update now / Later / progress /
Restart and persisted check-on-startup and auto-download preferences. Battery
**176 PASS / 0 FAIL / 1 skip of 177**. **v0.0.90** — the wand plans: the live-preview
mark sends the iframe viewport/URL, Athena plans in her chat, the user approves
and Apollo writes the campaign change while Atlas resumes/fixes the walk; a GO
auth 401 falls back once to a verified model; the preview opens in its own OS
window with the OLYMPUS loader until the project is live. **v0.0.89** — Atlas stays on: the
server-side warden (deterministic, no Apollo prompt) keeps opted-in campaigns
walking, pins Atlas to HY3 and writes one decision box; the Parthenon command
deck lands on desktop and mobile over the animated Nakkas SVG; the GO cost
window gains the usage-vs-pace forecast (renewal, daily burn, hit date, hatched
forecast). **v0.0.88** — the campaign that
finishes: plan generations + definition hashes + staged next plans; Atlas
deterministic verdicts and a cause-specific recovery policy that resumes the
walk by itself; campaign context/steering law so a follow-up never rewrites a
live plan; one health line on the Parthenon and the phone; tool budget 20 with
per-hop overrides; warm token truth; 23 public CI suites; 68 builds + build
packs with a ToxicSkills-style scan; a reversible 61-demigod archive (71
agents); a measured 3→4 concurrency experiment; and the note-8 harness (claim
still not made). **v0.0.87** — Apollo speaks, Atlas thinks, the ledger tells
the truth: Apollo narrates every long turn and fails fast on a dead lane;
Atlas patrols every park with a deterministic retry/replan/ask-user verdict;
the GO ledger reads the walker's real token rows, the cost screen adds an
hourly chart, tips and a recent-request log; measured tok/s is shown across
the Parthenon, task sheet, demigod chips, phone and briefing; the PWA status
strip follows the theme background. **v0.0.86** — every god live, every park
named: the Parthenon renders all ten gods from second zero with a durable
per-god terminal, the turn ceiling is 30 min with a 40-min hop hard cap and a
48 KB reasoning prelude, parks are classified by cause with mid-hop lane
failover and honest partial-plan reporting, and the Build Hub ships Phase 0
plus 12 new builds with a `builds:check` gate and dispatch-time build
injection.
**v0.0.86** — every god live, every park named:
the Parthenon renders all ten gods from second zero with a durable per-god
terminal (a mark-preview request lands in Athena's thread and she steers her
current work), the turn ceiling is 30 min with a 40-min hop hard cap and a
48 KB reasoning prelude, parks are classified by cause with mid-hop lane
failover and honest partial-plan reporting, the dead-lane chip names the lane
and retries it, and the Build Hub ships Phase 0 plus 12 new builds with a
`builds:check` gate and dispatch-time build injection.
**v0.0.85** was the Apollo companion in
your pocket: `/m` and `/m/widget` are two installable PWAs with the same
themed icon, one worker and in-app switching; a zero-token briefing (current
hop, parked reason, recent settles, next hops) spoken by Apollo and every
god; real mobile/desktop captures of the live preview with a critique lane;
one notification feed on PC and phone, with native OS notifications while
the PWA runs. The native home-screen widget is the v0.1.0 priority.
**v0.0.84** was the park that survives a resume:
a machine auto-resume keeps the quarantine instead of re-running the hops
that just parked; the park stays on disk from the initial write until the
hop passes (the AIME 55/78 silent-stop specimen). A human start still
retries — the explicit decision.
**v0.0.84** was the animated preview, the real share, mark and handoff:
AIME dev origins allowed; share uses the direct tunnel app; revoke kills it;
`/m` preview sheet with mark → Athena; a 95% context offers a one-click
handoff + clean window; per-model cost caps and the strict cost gate; clickable
hops on the PC left column and the phone cost sheet. **v0.0.83** was the user
lane and the measured speed:
measured telemetry in the studio, hourly bounded sessions, agent-scoped tok/s,
user-activity lease holding new hops, Apollo-only mobile mic into the terminal
queue, mobile particle field/performance/all themes, Cost-panel GO bar.
**v0.0.82** was the markview bridge and the two dead clicks:
references stage/queue with priority and auto-drain; the project switcher and
notification panel are portals; the profile scan is bounded/cached.
**v0.0.81** was public core + measured frames + the fix pass:
notifications open, mobile creative is chat-only, voices stop reading logs,
restarts ask, the GO Plus bar matches the console, tok/s is measured and the
stable-version channel lands in Settings. The original v0.0.81 cut was:
ten pure suites + CI, the fps probe, hygiene/security, the honest 7.x
checkpoint. v0.0.80 was alignment + fast preview:
five explainable signals, a bounded Athena turn, a static skeleton served
locally. v0.0.79 was the secure preview share:
scoped/expiring/revocable link, reverse proxy with URL rewriting, copy/
WhatsApp/Telegram/revoke. v0.0.78 was voice + phone + suspend:
the voice ladder probed + VOICE.md, the phone queue/resume, and the suspend
drill. v0.0.77 was the creative flow:
hop click → live sheet (desktop + phone), god chat with mic + queue, god↔god
session, queue dedupe, SVG support buttons. v0.0.76 was the god chat:
the Parthenon opens a conversation with the focused god (own agent, own
session, last thought + status), and the voice orb follows the theme.
v0.0.75 was the live-truth + themes release:
Eclipse (inverse Celestial) and Paper (manga) replace the old Paper/Arctic
slots; the reference grid resets on filter and `references:refresh` diffs the
sitemap within the daily budget. v0.0.75 was the live-truth release:
God Intelligence counts turns + hops from the lane telemetry, the campaign
reads the lane state + plan, and the hop sheet is lane-scoped and live.
v0.0.74 was the clean-input release:
Ctrl+V attachments become `[name]` tokens, the agents census publishes the
pruning evidence (122/14/3), and every Documentation page carries a diagram.
v0.0.73 was the detached-walk release:
one process per lane that survives the app, boot adoption (bounded), a
start/stop/status route and a green crash drill. v0.0.72 added the campaign
cost audit, opt-in spend caps, a docs gate and the strategy guard. See [CHANGELOG.md](CHANGELOG.md) and
[TOKEN-ECONOMY.md](TOKEN-ECONOMY.md) for the measured numbers.

> The plan of record for the climb to v0.0.81 is the maintainer's
> `ROADMAP.md` in `~/.opencode/plan/` (ladder, runbook, definition of done).
> This file is the public, short version: what ships next and what evidence
> closes each step. A version without evidence does not count.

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
