<p align="center">
  <img src="public/header.svg" alt="OLYMPUS" width="100%" />
</p>

<p align="center">
  <strong>Low-cost. Excellent quality. Local when you need it.</strong>
</p>

<p align="center">
  <img src="public/badge-bar.svg" alt="OLYMPUS — AGPL-3.0, downloads, forks, stars, last commit, size, contributors" width="840" />
</p>

<p align="center">
  <a href="README.md"><img src="public/diagrams/lang-en.svg" alt="English" height="26"></a>
  <a href="README.pt-BR.md"><img src="public/diagrams/lang-pt-BR.svg" alt="Português" height="26"></a>
  <a href="README.es.md"><img src="public/diagrams/lang-es.svg" alt="Español" height="26"></a>
  <a href="README.fr.md"><img src="public/diagrams/lang-fr.svg" alt="Français" height="26"></a>
  <a href="README.de.md"><img src="public/diagrams/lang-de.svg" alt="Deutsch" height="26"></a>
  <a href="README.ja.md"><img src="public/diagrams/lang-ja.svg" alt="日本語" height="26"></a>
  <a href="README.zh.md"><img src="public/diagrams/lang-zh.svg" alt="中文" height="26"></a>
  <a href="README.ar.md"><img src="public/diagrams/lang-ar.svg" alt="العربية" height="26"></a>
</p>

---

## Quick Start

**Five commands from a clean clone to the desktop app.**

```bash
git clone https://github.com/texugo7badger/olympus.git
cd olympus
npm install
npm run build:app
npm start
```

`npm start` opens OLYMPUS as its own desktop window. The first terminal message
starts the warm session; every message after it reuses the same context.

**Prefer the AppImage?** Download the latest `OLYMPUS-*.AppImage` from
[Releases](https://github.com/texugo7badger/olympus/releases), then:

```bash
chmod +x OLYMPUS-*.AppImage
./OLYMPUS-*.AppImage
```

Authorize providers inside OpenCode once (OLYMPUS has no API-key field):
`olympus opencode` → `/connect` → OpenCode Go (plan) or OpenCode Zen
(pay-as-you-go). The zero-cost path is **Local** — Ollama, LM Studio, vLLM,
llama.cpp or any OpenAI-compatible endpoint ([LOCAL-LLM.md](LOCAL-LLM.md)).

## Screens

One clean screen from the running OLYMPUS app: the brain and the chat, no
mockups.

<div align="center">

<a href="screenshots/olympus.png"><img src="screenshots/olympus.png" width="100%" alt="OLYMPUS — the brain atlas and the Apollo chat" /></a>

<sub><b>OLYMPUS</b> · the 3D brain on the left, the Apollo chat on the right.</sub>

</div>


## What is OLYMPUS?

OLYMPUS is a multi-agent AI workspace built on OpenCode, packaged as a
standalone Electron desktop app. **Apollo** is the only god who talks to you;
he plans the DAG and hands execution to **Atlas** and the specialist gods. The
campaign runs as small hops on disk — sessions are lanes, the disk carries the
campaign — so an app restart, a provider hiccup or a closed window does not
erase the work.

The brain learns from completed hops: empirical instincts grow samples and
confidence, and the gate short-circuits only when both specific tags match.

## Economy — where the money goes

<img src="public/diagrams/economy-flow.svg" alt="Economy flow: prompt → plan → hop → model → cache/short-circuit → cost" width="100%">

The 30-day story on this machine is three numbers and one refusal:

- **$40** — the subscription;
- **$190** — the AI/model value reported by the user (market/list reference);
- **~$113–125** — the OLYMPUS ledger's list value for the measured month.

The difference is not a discount coupon: it is cache hits, routing to the right
lane, cheap workhorses for volume, free/local work and small hops that never
re-send the whole context. The labels are strict: **step cost** is the
provider's own per-step field, **list value** is the public catalogue price,
and **the invoice is unknown** — the UI never adds them into a fake total.

## Latest

**v0.1.23 — Global OLYMPUS & Economy.** Arabic is now a first-class, **RTL** language: the desktop core is translated **332/332** keys, `dir="rtl"` flips the shell, Settings persists the choice, and the same language drives the chat prompt. The other seven languages remain complete (415 core + 130 mobile). The README is now **eight pages** with self-hosted **SVG language buttons**, and the **economy flowchart** shows prompt → plan → hop → model → cache/short-circuit → cost with the **$40 subscription · $190 reported AI value · ~$113–125 ledger list value** story — step / list / **invoice unknown**, never a fake sum. A new `npm run push:dry` verifies branch, version, docs, i18n, READMEs and tag before any push, and never force-pushes. Hygiene is now **9 gates** (i18n added).

**v0.1.22-hotfix.1 was the campaign report isolation.** The AIME 11/11 report exposed it: an unpriced telemetry row made `actualWalkCost` produce `NaN`, JSON serialized it as `null`, and the campaign card called `.toFixed(2)` on that null — the right-pane ChunkErrorBoundary then showed “Something went wrong loading this panel.” The cost engine now keeps every value finite and counts unknown lanes as unpriced; the card uses safe formatters; and the report is wrapped in its own boundary, so a malformed report degrades to a note while the terminal stays alive. Regression tests: unknown lane → finite `$0` + `unpricedRows: 1`; the malformed-meta guard is pinned. 45/45 runtime assertions.

**v0.1.22 was Apollo Interview, Cost & Live Logs.** The four GO tiers with Apollo's plan-aware recommendation (defaulting to the current strategy), 8h/5h/3h/custom time, interactive vs independent mode, free-text notes, a pre-plan forecast, predicted vs actual in the walk report, and a Logs dashboard driven by the hops SSE (~1s coalesced refetch). The v0.1.21 Cost/Settings mismatch is fixed: Cost reads the model actually applied in `opencode.json`.

**v0.1.21 was Chat, Marks & Walk Report.** Every attachment is a visible chip and the whole batch rides the message; marks land in the chat with their screenshot/video thumbnail, photo or 6-second video is chosen with the mark, and the files are written with readable names under `~/.olympus/marks`. The end-of-walk report is GLM-style: an A/M/D/R file ledger with line deltas, each path clickable to open Zed, the same table in the digest Markdown, and a deterministic hygiene strip.

**v0.1.20 was Strategy & Control Plane.** The GO strategies are four plan-aware tiers (Ultra, Quality, Balanced, Budget), each with a GO map and a stronger GO Plus map resolved from the console's `go-plan.json`; ZEN declares 5h/weekly/monthly USD and token ceilings merged into the spend brake, and custom strategies are editable, duplicable and deletable with optional caps. OpenCode 2.4.5 passed the isolated gate. The live GO probe is honest: Argon returns HTTP 404 at the provider and is never assigned; qwen/minimax require a key.

**v0.1.19-hotfix.1 was Truth & Speed.** The GO account anchor expires at its own reset and after five minutes without a sync: a 99% reading can no longer survive a monthly reset, the billing cycle comes from the console's renewal date (Jan 1 renewal → Dec 1 start), and a hidden authenticated console sync keeps the number live every 30s without asking you to keep a window open. The same build stops the poll storm (250ms–5s timers removed or slowed, GO usage read by one slow fallback instead of four panels), retries GPU acceleration after two crashes instead of one, and cleans the dev caches before the production build. Honest limits: a hidden console window costs RAM (disable with `OLYMPUS_GO_BACKGROUND_SYNC=0`), and a stale anchor is shown as "last known", never as a fake 0%.

**v0.1.19 was Security and status bar fit.** A clean `npm ci` builds again: `node-gyp` 13.1.0 uses the patched `tar` 8.0.2, the VS Code extension moves to `ws` 8.23.1 and `minimatch` 11.0.10, the root lock moves `glob` to 14.0.6 and drops the unused DCP optional dependency. The extension now has its own audit job and Dependabot entry, so its two high alerts cannot drift back. The status bar drops the redundant `$` shortcut and keeps the agents count visible, with priorities that never clip a label mid-word.

**v0.1.18 was GO Ultra and planner-sized hops.** A new `go-ultra` strategy runs Kimi K3.1 Pro on backend/frontend/security, Hy4 Preview on QA, MiMo V2.6 Pro on integrations and GPT-5.6 Luna on data/DevOps — every lane probe-verified on this account. Hops are planner-sized: the output ceiling rises from 16k to 64k, the tool budget from 20 to 60 (max 120), the hop ceiling from 10 to 20 minutes and the campaign budget from 60 to 120 minutes; Apollo chooses each hop's budget from its complexity in the prompt. The Settings per-god map follows the selected strategy instantly, the live GO catalogue is validated at apply time, and DOMPurify is patched to 3.5.1.

**v0.1.17 was Share links and OpenCode 2.4.4.** The public share is a real cloudflared tunnel: the share request starts the preview if it is closed, health-checks cloudflared, uses HTTP/2, and refuses to return the broken HTML proxy fallback. The phone preview opens the HTTPS door on its first remote poll. OpenCode is pinned to 2.4.4 after the isolated gate approved it.

**v0.1.16 was Cost truth, Smart Burn and i18n.** The account percentage is overlaid live from the console anchor, so the chart and the account line cannot disagree; the Y scale rounds in 25s and never turns a 101% projection into a 0–200 chart; the current point is anchored at `now`. A single slow cost poll no longer flashes the reconnect banner. Smart Burn normalizes aborts, opens the isolated GO console from its header, and receives the sync event in the main renderer. Cost/Burn/Chart/UsageBar, the Vault/Frames tabs and PLANNING are translated across the seven languages.

**v0.1.15 was OpenCode 2.4.3.** The isolated conformance gate approved v2.4.3 (v2 API, sessions, token usage, abort, schema); CLI and plugin are pinned to 2.4.3, the patch-notes surface records the gate, and the cross-spawn advisory is closed by a 7.1.2 override. The 2.4.2 session/DB path remains the rollback.

**v0.1.14 was Stability & walk truth.** The watchdog now uses the I/O-free `/ping`, never replaces a live Next process, and treats an active Apollo turn or a live walk as a hard no-restart. A restart restores the persisted project even without a walk lock. Memory pressure pauses background work and reduces hop concurrency; the first GPU crash relaunches into software mode without killing Next; dev-server RSS is surfaced. The walker's preflight respects `after`, finalize is invalidated by unfinished hops, QA repairs key by the root hop (no recursive names), and the hop ceiling/silence are 10 min/90 s. The AIME run is re-finalized with the deterministic gate.

**v0.1.13 was Marks 2.0.** A mark is now an artifact: the DOM element behind the click (stable selector, tag, role, `aria-label`, `data-testid`, text, rect, styles and a short HTML snippet) plus a PNG screenshot and an optional 6s recording assembled to WebM by ffmpeg. Both preview windows capture them, the mark store only accepts paths inside `~/.olympus/marks`, and the Apollo prompt names the selector and files instead of forbidding the browser. A failed capture never drops the mark; it falls back to the element plus coordinates.

**v0.1.12 was Cost/GO stability.** The local attribution comes from a chunked, incremental ledger served from a compact cache: `/go-usage` and `/burn` answer in milliseconds while the 812 MB DB is scanned by `time_created` rowid in the background. The forecast rejects invalid dates and NaN points and keeps the last valid graph labelled stale. The authenticated GO console opens in its own BrowserWindow, so a console renderer crash cannot reload OLYMPUS.

**v0.1.11 was the P0 stability hotfix.** Cost/GO no longer scans the 812 MB ledger on the request thread, external Next servers are attached without a 60s wait, a restart mid-walk restores its campaign, and OLYMPUS is no longer pinned in the dock: close/hibernate lives in the Linux tray/statusbar.

**v0.1.10 was the modal and i18n patch.** The Atlas evidence modal now portals to the body with the same high z-index and strong blur as the task sheet, so the resize grip, brain controls and status bar can never sit above it. Settings headings follow all seven languages. Everything from v0.1.9 remains: the clean 1920×1080 screenshot, the 79-seed/51-knowledge/187-project-memory base, MCP profiles + Craft focus, clean boot/Smooth and the cost-free status bar.

**v0.1.9 was final polish and truth.** OLYMPUS opens clean: no project, an empty
Parthenon and the brain in **Smooth**. The base brain is intentional — 79 seed
instincts, 51 knowledge notes and 187 AIME project-memory instincts, with zero
archived files and zero unearned quick circuits. MCP Configuration explains the
terminal-vs-campaign contract and offers Minimal/Research/Design profiles;
Craft opens on a five-tool development shelf (FigCraft, VectorCraft, PhotoCraft,
CADCraft, PdfCraft) with the rest under Extras, and the Godot/Blender Engine
bridge keeps the agent in the engine and the human in the app. The status bar
keeps full labels without cost numbers, the Parthenon and menus follow all seven
languages, modals portal above the resize grip with blur, and the GNOME dock
gets the OLYMPUS launcher. The repository carries one clean 1920×1080
screenshot, captured from a fresh user window.

Measurement is a command, not a claim: `npm run brain:bench` records the
before/after brain state and `npm run bench:report` saves a durable AIME run.
The full history lives in [CHANGELOG.md](CHANGELOG.md).

## Architecture at a glance

![OLYMPUS architecture](public/diagrams/architecture.svg)

Ten gods plan, dispatch and execute through **Symphony**; a deterministic
spine walks small hops with artifacts on disk; the vault carries the brain.
The same Next server serves the desktop and the phone. Deep dive:
[ARCHITECTURE.md](ARCHITECTURE.md).

## How a walk runs

![The hop runtime](public/diagrams/hop-runtime.svg)

A plan becomes a DAG, the DAG is balanced (max 40% per god), the walker runs
at most three hops, the transport prefers warm and falls back to spawn, and
**verification decides** — never the model's claim. Budgets: 60-minute
campaign, 30-minute hop, 14 tool calls, 16k output tokens. A park names its
cause and resumes from disk.

## Token economy

Context is compressed and cited; the ledger separates **step cost**, **list
value** and the **invoice** (unknown on GO — never invented); cache hit is
measured, not guessed. Read [TOKEN-ECONOMY.md](TOKEN-ECONOMY.md).

## Testing & evidence

![Evidence](public/diagrams/testing.svg)

**72 PASS / 0 FAIL / 0 declared skip** across 72 suites is the v0.1.17 stable
gate (37 public in a clean clone; the tracked-local suites need the live
app/vault). The previous v0.1.2 gate was 57/57.
`npm run hygiene -- --battery` runs all nine gates (typescript, lint, docs,
i18n, strategy-sync, privacy, suite-manifest, audit-high, extension-audit).
The 100-hop deterministic
certification passed (100/100, p50/p95 189/225 ms); the 8-hour model soak is
**not claimed**. The campaign's economics are measured by `npm run cost:audit`
(tokens/hop, cache hit, list value, invoice unknown) and the docs are gated by
`npm run docs:check`. Read [TESTING.md](TESTING.md) and
[HYGIENE.md](HYGIENE.md).

## Responsive by design

Phone, tablet, desktop and TV are one machine. `/m` is the premium phone
surface; the desktop shell is resizable; the status bar collapses; performance
mode is one switch for low-end hardware. The breakpoints, rules and the queue
live in [RESPONSIVE.md](RESPONSIVE.md).

## Languages — OLYMPUS is global

![Seven languages](public/diagrams/languages.svg)

The Settings selector applies instantly to the app chrome, the terminal, the
build queue, the projects, the reference catalog, the Pattern Studio and the
gods' replies. The chat carries the language to the model; the voices are
chosen from the same language.

| | | | | | | |
|---|---|---|---|---|---|---|
| **English** | **Português** | **Español** | **Français** | **Deutsch** | **日本語** | **中文** |

God names and domains localize too — *Apolo, Atena, Hefesto, Perséfone* in
Português; *Apollon, Athéna, Héphaïstos* in Français; *アポロン, アテナ* in
日本語. Missing keys fall back to English, so a partial dictionary never
renders blank. The full table and speech locales live in
[LANGUAGES.md](LANGUAGES.md).

## Mobile companion — the walk leaves the desk

![Mobile companion](public/diagrams/mobile.svg)

**v0.0.71.** The phone opens `/m` — one screen, voice first: the plasma ring
fills the view, **hold the mic in the middle**, speak, release; the server STT
transcribes and the request goes to Apollo in the active project's lane. The
god row below the ring picks the voice/persona; the details sheet holds the
campaign, the project, the live preview, git, cost, theme and language. The
creative button opens `/m/studio`: the desktop creative surface, responsive
from 320 px to tablet, with the progress per god, the development feed, the
prompt queue and the same ring.
Pairing is one QR in the status bar; the token rides the URL fragment, never a
query string. Outside the house, **start remote tunnel** gives an HTTPS
Cloudflare link for the phone (stop it when done); the theme follows the PC
both ways and the creativity particle field rides along. The switch to LAN mode is explicit and says a restart is
required. Rotate the token to revoke every paired phone.

The preview is a SERVER answer now, not a client-side guess. `GET
/api/olympus/projects/preview?slug=` probes the port and returns the reachable
URL: the desktop's LAN IPv4 on the same Wi-Fi, or a per-port HTTPS
`cloudflared` tunnel when you are away (the old
`http://<location.hostname>:<port>` could never work through the tunnel —
wrong host, mixed content). Start/stop the dev server and the tunnel from the
phone. The phone speaks the desktop's language (it reads the shared choice and
never overwrites it), and `/m/studio` is the creativity surface: the same
particles, orb and per-god voice, stacked for one hand. Every god keeps its
Greek epithet and tone (Phoebus the Luminous, Kore of the Two Worlds, the
Forethinker) in all seven languages.

Read [MOBILE.md](MOBILE.md) for the security model and the honest limits.

**Talent Studio** is a first-class route (`/talent`) and a status-bar button:
the god's own animated symbol, ten sector chips, five temperature dots, speed,
output budget and quality — saved, exportable and in the build prompt.

## Creative mode — progress you can question

![Creative mode](public/diagrams/creative.svg)

The creativity screen (desktop and phone) is the same surface: the live
development feed, the progress bar (completed ÷ the **current plan** — a new
prompt can lower it because the plan grew), one bar per god, the build crystal,
the prompt queue, and the plasma ring. **Hold the mic inside the ring**, speak,
release: the server STT transcribes and the request goes to Apollo in the
project's lane. Tap a god's bar and that god explains its number, aloud, in
your language. The phone mirrors the god and voice switches of the desktop.

**The loader is the theme's logo.** A sphere of stars drifts around the peak;
the light fills it as the app boots. Same component on PC and phone, 60 FPS,
static in stable mode.

![The stardrift loader](public/diagrams/loader.svg)

**Notifications follow your palette.** When the app is visible, the toast is
themed (type accent + your bg/panel/text); when it is hidden, the OS owns the
notification and follows the system theme — stated, not hidden.

![Themed notifications](public/diagrams/notifications.svg)

## Themes — eighteen families and a palette lab

Every theme repaints the app, the terminal, the brain, the loader, the tray,
the system icon and the scrollbars. The full gallery lives in [screenshots/THEMES.md](screenshots/THEMES.md);
click a card to open it.

| | | |
|---|---|---|
| [<img src="screenshots/themes/olympus.svg" width="360" alt="Olympus" />](screenshots/themes/olympus.svg) | [<img src="screenshots/themes/obsidian.svg" width="360" alt="Obsidian" />](screenshots/themes/obsidian.svg) | [<img src="screenshots/themes/ember.svg" width="360" alt="Ember" />](screenshots/themes/ember.svg) |
| [<img src="screenshots/themes/violet.svg" width="360" alt="Violet" />](screenshots/themes/violet.svg) | [<img src="screenshots/themes/forest.svg" width="360" alt="Forest" />](screenshots/themes/forest.svg) | [<img src="screenshots/themes/ice.svg" width="360" alt="Ice" />](screenshots/themes/ice.svg) |
| [<img src="screenshots/themes/parchment.svg" width="360" alt="Parchment" />](screenshots/themes/parchment.svg) | [<img src="screenshots/themes/eclipse.svg" width="360" alt="Eclipse" />](screenshots/themes/eclipse.svg) | [<img src="screenshots/themes/mist.svg" width="360" alt="Mist" />](screenshots/themes/mist.svg) |
| [<img src="screenshots/themes/blossom.svg" width="360" alt="Blossom" />](screenshots/themes/blossom.svg) | [<img src="screenshots/themes/sand.svg" width="360" alt="Sand" />](screenshots/themes/sand.svg) | [<img src="screenshots/themes/mint.svg" width="360" alt="Mint" />](screenshots/themes/mint.svg) |
| [<img src="screenshots/themes/vampire.svg" width="360" alt="Vampire" />](screenshots/themes/vampire.svg) | [<img src="screenshots/themes/celestial.svg" width="360" alt="Celestial" />](screenshots/themes/celestial.svg) | [<img src="screenshots/themes/abyss.svg" width="360" alt="Abyss" />](screenshots/themes/abyss.svg) |
| [<img src="screenshots/themes/rosewood.svg" width="360" alt="Rosewood" />](screenshots/themes/rosewood.svg) | [<img src="screenshots/themes/ivory.svg" width="360" alt="Ivory" />](screenshots/themes/ivory.svg) | [<img src="screenshots/themes/paper.svg" width="360" alt="Paper" />](screenshots/themes/paper.svg) |

Beyond the presets, the **palette lab** generates all 14 colors of a family
from a hue + harmony, with contrast floors (text ≥ 7:1, dim ≥ 4.5:1, accent
≥ 3:1). Apply it and every surface follows — including the OS icon.


## Voice — the gods speak, and they listen

**They speak.** The free, open-source [`edge-tts`](https://github.com/rany2/edge-tts)
lane gives each of the ten gods a distinct, calm neural voice in the selected
language — no API key. Apollo is warm and measured, Hephaestus is deep and
slow, Hermes is quick and light. The Pattern Studio's orb is an organic plasma
sphere that expands while the god speaks, tinted by the active god; the
terminal speaks the final reply once per run.

**They listen.** Choose any audio input on your machine in the studio, press
the mic, and speak. The clip is transcribed locally by
[`faster-whisper`](https://github.com/SYSTRAN/faster-whisper) (Whisper base via
ffmpeg → 16 kHz PCM), and the transcript is sent as your question. The god
answers in persona and speaks the answer. **No audio leaves the machine** for
STT.

The voice answers **only what you ask** — it does not narrate the walk. If the
neural lane is missing, the app falls back to the browser voice and says so;
`GET /api/olympus/voice/status` reports the honest state of TTS, STT and
ffmpeg.

**Requirements:** `pip install --user --break-system-packages edge-tts faster-whisper`
and `ffmpeg` on PATH. The first transcription downloads the Whisper base model
(~74 MB); it is cached by faster-whisper.

## Key Features

![Key features](public/diagrams/features.svg)

| Feature | What it does |
|---------|--------------|
| **10 Gods** | Apollo (primary) + Atlas (orchestration) + 7 specialists + Callimachus (background vault curator). Each has a fixed domain and model. |
| **61 Demigods** | Unprefixed live specialists organized under `.opencode/prompts/agents/demigods/<god>/`; 61 never-used ids archived with a one-command restore. |
| **Symphony v1.0** | Latent God↔Demigod protocol. Every dispatch is a `VibrationalSignature` — no textual dispatch path. The old 70–90% transport claim was **refuted in CAL-1**; the protocol is real, the saving is measured per campaign. |
| **VaultBrain v3.0** | Self-curating brain at `~/OLYMPUS-VAULT/05_Auto_Learning/`. Seed + empirical + archive instincts, cross-god patterns, 7-stage maintenance loop. |
| **Cascading Compression** | 5 layers, wired. The percentages were **design math**, not measured; the measured economy today is the hop shape + an 89.7% cache hit (`npm run cost:audit`). |
| **Hot/Warm/Cold Tiers** | Loads mastered + stack-relevant skills. `[DESIGN]` — no A/B measurement yet; the instinct gate measured **0 short-circuits in 4,754 evaluations** and is retired (`GATE.md`). |
| **3D Brain Atlas** | Three.js / Canvas2D visualization of gods, instincts, knowledge, and Symphony vibrations. Brain view shows only Gods / Instincts / Knowledge (Skills, Evolved, and Projects removed for focus). Scope filters (Global / Stack / Project / Cross-stack) narrow the view. |
| **Editor Bridge** | No built-in code editor — OLYMPUS launches your preferred IDE (Zed, VSCode, VSCodium, Cursor) on the active project and shares the live terminal via a token-gated WebSocket bridge. Use `olympus terminal` in any editor to attach. See [EDITORS.md](EDITORS.md). |
| **Native Terminal** | Built-in `node-pty`/`xterm.js` terminal — shared live with your IDE via the Terminal Bridge (port 3740). |
| **Warm Session** | One persistent `opencode serve` per app run — the first terminal message cold-starts it, every following message reuses the running server + session (no cold start, context retained). Applies to all strategies. |
| **Vault Backup** | Auto-commit (every 5 min) + manual push to a private GitHub repo via `isomorphic-git`. |

## The Pantheon

![The pantheon](public/diagrams/pantheon.svg)

| God | Domain | Model (go-balanced) |
|-----|--------|---------------------|
| **Apollo** | Planning & architecture | DeepSeek V4.1 Flash (1M ctx / 384k out) |
| **Atlas** | Orchestration & execution | Hy3 |
| **Artemis** | Security / auditing | DeepSeek V4.1 Flash |
| **Athena** | Frontend / design | DeepSeek V4.1 Flash |
| **Dionysus** | QA / testing | MiMo-V2.6-Flash |
| **Hephaestus** | Backend / infrastructure | DeepSeek V4.1 Flash |
| **Hermes** | Integrations / APIs / MCPs | MiMo-V2.6-Flash |
| **Persephone** | Database / persistence | DeepSeek V4.1 Flash |
| **Prometheus** | DevOps / CI-CD / deploy | MiMo-V2.6-Flash |
| **Callimachus** | Background vault curator | DeepSeek V4.1 Flash |

The table above is the **go-balanced** roster (the default). DeepSeek V4.1 Flash (the 1017 line) is the preferred lane across the GO strategies; DeepSeek V4 Pro is retired; the planner rides DeepSeek V4.1 Flash in every GO strategy; the old GLM-5.3 planner rule is retired.

## Architecture (brief)

![The three layers](public/diagrams/architecture-brief.svg)

## Strategies

![Strategies](public/diagrams/strategies.svg)

| Strategy | Apollo | Atlas | Specialists | Callimachus |
|----------|--------|-------|-------------|-----------|
| `go-max-quality` | DeepSeek V4.1 Flash | Hy3 | Kimi K2.7 Code (backend/security) · DeepSeek V4.1 Flash (frontend/QA/DB/vault) · MiMo-V2.6-Flash (integrations/DevOps) | DeepSeek V4.1 Flash |
| `go-balanced` (default) | DeepSeek V4.1 Flash | Hy3 | DeepSeek V4.1 Flash (frontend/backend/security/QA/DB/vault) · MiMo-V2.6-Flash (integrations/DevOps) | DeepSeek V4.1 Flash |
| `go-budget` | DeepSeek V4.1 Flash | Hy3 | DeepSeek V4.1 Flash (frontend/backend/security/DB) · MiMo-V2.6-Flash (QA/integrations/DevOps/vault) | MiMo-V2.6-Flash |
| `zen-max-quality` (**Zen**) | GPT 6.1 Sol | GPT 6.1 Sol | Claude Sonnet 5.5 (backend/integrations) · GPT 6 Sol (frontend) · Claude Opus 5.5 (security) · Gemini 3.1 Pro (DB) · Grok 4.7 (DevOps) | Claude Haiku 5.5 |
| `zen-balanced` (**Zen**) | GPT 6.1 Sol | GPT 6 Luna | Claude Sonnet 5.5 (backend/security) · GPT 6 Luna (frontend/integrations) · Claude Haiku 5.5 (QA) · DeepSeek V4.1 Flash (DB) · Grok Build 0.1 (DevOps) | Claude Haiku 5.5 |
| `zen-budget` (**Zen**) | GPT 6 Luna | GPT 6 Luna | DeepSeek V4.1 Flash (backend/security/QA/DB) · GLM-5.3-Flash (frontend/DevOps) | Claude Haiku 5.5 |
| `local` (**Local**) | your harness model | same | same | same |

The **Zen** strategies (`zen-max-quality`, `zen-balanced`, `zen-budget`) run the full 71-agent OLYMPUS on OpenCode Zen — pay-as-you-go, **no request caps**, built around **proprietary APIs** (GPT 6.1 Sol, Claude Sonnet 5.5/Opus 5.5, Gemini 3.1 Pro, Grok 4.7) while the GO plan runs the open-weight line (DeepSeek V4.1 Flash, MiMo-V2.6-Flash, Hy3, Kimi K2.7 Code, GLM-5.3-Flash). Model ids use `opencode/<id>`. Authorize via `olympus opencode` → `/connect` → OpenCode Zen (key stored in OpenCode's own auth.json under the `opencode` provider; env override `OPENCODE_API_KEY`). NOTE: OpenAI/Anthropic requests are retained 30 days per their data policies — the open-weight and trial models are zero-retention.

DeepSeek V4.1 Flash (the 1017 line) is the preferred lane across GO Balanced/Budget and the max-quality specialists; DeepSeek V4 Pro is retired. **Lane truth (v0.1.0):** each GO lane is probed with a real 1-token turn; on the reference account qwen3.7/3.8 and minimax-m3 are denied by the provider, so no role is assigned to them and a dead lane fails over to the verified roster with its cause. **ZEN** is the private-model lane (GPT 6.1 Sol, Claude Sonnet 5.5/Opus 5.5, Gemini 3.1 Pro, Grok 4.7) for users who want proprietary models.

The **Local** strategy (`local`) requires no plan and no key: OLYMPUS probes your machine for a local LLM server (Ollama `:11434`, LM Studio `:1234`, vLLM `:8000`, llama.cpp `:8080`, or any OpenAI-compatible endpoint) and wires the full 10-god + 61-demigod arsenal to it. The apply refuses with the exact probe result if nothing answers — no dead config, no hidden fallback. Requirements: tool calling + ≥32k context; see [LOCAL-LLM.md](LOCAL-LLM.md) for the honest hardware table.

## Uninstall

Vault-safe — never deletes your vault or project folder without confirmation.

```bash
bash scripts/install/uninstall.sh
```

## Documentation

| Document | Description |
|----------|-------------|
| [AGENTS.md](AGENTS.md) | The 10 gods, 61 demigods, dispatch protocol, instinct system, Symphony |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Layered architecture, plugin/MCP stacks, cache instrumentation, Symphony |
| [EDITORS.md](EDITORS.md) | Supported external editors (Zed, VSCode, VSCodium, Cursor), per-OS install commands, Terminal Bridge protocol |
| [MODEL-STRATEGIES.md](MODEL-STRATEGIES.md) | LLM strategy reference — GO plan strategies, Zen (private models), Local (your hardware), the Strategy Builder, demigod inheritance, switching strategies |
| [BENCHMARKS.md](BENCHMARKS.md) | Eval harness (CI golden tasks) + always-on opt-in benchmark recording (real-world metrics), vault pruning policy |
| [BRAIN-HEALTH.md](BRAIN-HEALTH.md) | The four brain pools, what Compact Brain vs the recycler does, the health score and the before/after benchmark |
| [VOICE.md](VOICE.md) | The voice ladder (Chatterbox / Kokoro / edge-tts), licenses, per-god profiles and setup |
| [TOKEN-ECONOMY.md](TOKEN-ECONOMY.md) | Token cost flow — how OLYMPUS achieves quality at low cost |
| [HYGIENE.md](HYGIENE.md) · [KNOWN-ISSUES.md](KNOWN-ISSUES.md) | The zero-error gate of record and every declared limit / post-0.1.0 backlog |
| [WORKFLOW.md](WORKFLOW.md) | How a task flows end-to-end — standard dispatch + Symphony latent path |
| [SECURITY.md](SECURITY.md) | Security policy + vulnerability reporting |
| [CONTRIBUTING.md](CONTRIBUTING.md) | How to contribute (setup, demigods, skills, MCPs, code style) · [good first issues](https://github.com/texugo7badger/olympus/labels/good%20first%20issue) |
| [Discussions](https://github.com/texugo7badger/olympus/discussions) | Ideas and Q&A — the feedback channel after a launch post |
| [CREDITS.md](CREDITS.md) | Open-source projects that make OLYMPUS possible |
| [CLA.md](CLA.md) | Contributor License Agreement (required for all PRs) |

## License — AGPL-3.0-or-later

OLYMPUS is licensed under the [GNU Affero General Public License v3 or later](LICENSE). This is a strong copyleft license that guarantees:

- Free to use, modify, distribute, and host (personal, commercial, SaaS — any purpose).
- **Network use triggers source disclosure** — if you modify OLYMPUS and expose it to users over a network, you MUST offer those users the source code of your modified version (AGPL-3.0 §13).
- **Derivative works must also be AGPL-3.0-or-later.** You cannot relicense OLYMPUS under a proprietary or permissive license.

Vendored code (ECC, OpenDesign, superpowers, caveman, impeccable, context-cache, go-cache recipe) retains its upstream license (MIT or Apache-2.0). See [CREDITS.md](CREDITS.md).

### Contributing

All contributors must accept the [Contributor License Agreement (CLA)](CLA.md) before their pull request can be merged. The CLA is managed automatically by [CLA Assistant 2.0](https://cla-assistant.io/) — the first time you open a PR, the bot posts a comment with a one-click acceptance link.

## Support

- **Issues:** [github.com/texugo7badger/olympus/issues](https://github.com/texugo7badger/olympus/issues)
- **Discussions:** [github.com/texugo7badger/olympus/discussions](https://github.com/texugo7badger/olympus/discussions)

<div align="center">

  <h3>Support the dev</h3>

  <table>
    <tr>
      <td><a href="https://ko-fi.com/G4H521S5GK"><img src="public/diagrams/support-kofi.svg" height="64" alt="Buy me a coffee at ko-fi.com/texugo7badger" /></a></td>
      <td width="16"></td>
      <td><a href="https://livepix.gg/texugo7badger"><img src="public/diagrams/support-pix.svg" height="64" alt="Doe via PIX at livepix.gg/texugo7badger" /></a></td>
    </tr>
  </table>

  <sub>Made by <a href="https://github.com/texugo7badger">@texugo7badger</a></sub>

</div>
