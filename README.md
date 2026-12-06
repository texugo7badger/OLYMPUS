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

<p align="center"><img src="public/diagrams/guide-en.svg" alt="OLYMPUS quick start guide" width="100%"></p>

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

<p align="center"><img src="public/diagrams/screens-en.svg" alt="OLYMPUS screens — brain atlas, Apollo chat and terminal" width="100%"></p>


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

**v0.1.25 — Optimization, Brain v2 & the i18n long tail.** The Parthenon and phone now show Atlas's **effective** model from the active strategy + Smart Burn (never a hardcoded HY3), and Settings/Provider Settings expose the policy, the model source and the Atlas lane. Burn **plans with quality and executes cheap**: a fresh 5h cycle opens on daily/top lanes and only steps down when the 5h/weekly window fills; Apollo and Atlas keep their planning lanes in reserve. **Optimization** adds a persisted hop-variant switch (`standard`/`low`; the measured B5 probe cuts thinking tokens ~83%) applied at the next hop boundary, with `OLYMPUS_HOP_VARIANT` still winning. **Brain v2** is a deterministic, model-free scorecard (`npm run brain:v2`, `reports/brain-v2.json`): **218 active · 187 project · 0 quick · 51 knowledge · ~95k context tokens · confidence 0.669 avg · retrieval P@5 73% / MRR 0.733**, rendered in Settings. **Multi-project tabs:** one mounted terminal per project, each with its own OpenCode conversation, transcript and queue; tabs persist, Alt+1…9 switches, and a background run keeps streaming; each tab's Parthenon reads its own lane/slug (tasks, patrol, Atlas decision). Project identity is the folder name (`aime`, never an “AIME” alias), and the Parthenon Atlas header follows the light theme. **i18n:** Craft, MCP, References, Logs, Live Preview, Vault, Benchmarks, Frames, Task sheet, Patch notes chrome, Parthenon/status/Settings/notifications/provider settings in **eight languages**. Honest limit: patch-note release entries remain the English source data. Runtime **66/66**.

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

## Core flow — one call, end to end

<img src="public/diagrams/core-flow-en.svg" alt="OLYMPUS core flow — one call, end to end" width="100%">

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

![Eight languages](public/diagrams/languages.svg)

The Settings selector applies instantly to the app chrome, the terminal, the
build queue, the projects, the reference catalog, the Pattern Studio and the
gods' replies. The chat carries the language to the model; the voices are
chosen from the same language. Arabic is first-class **RTL**.

| | | | | | | | |
|---|---|---|---|---|---|---|---|
| **English** | **Português** | **Español** | **Français** | **Deutsch** | **日本語** | **中文** | **العربية** |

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
Forethinker) in all eight languages.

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

**Four plan-aware GO tiers.** Each tier declares a GO map and a stronger **GO Plus** map; `apply-strategy.js` reads `~/.olympus/go-plan.json` and writes the right one. `go-max-quality` remains a hidden legacy alias.

| Tier | GO map | GO Plus map |
|------|--------|-------------|
| `go-ultra` | Apollo DeepSeek V4.1 Flash · Atlas Hy3 · Kimi K3.1 Pro (backend/frontend/security) · Hy4 Preview (QA) · MiMo V2.6 Pro (integrations) · GPT-5.6 Luna (data/DevOps) · Callimachus DeepSeek | the same top roster |
| `go-quality` | Apollo DeepSeek · Atlas Hy3 · Kimi K3.1 Pro (backend/security) · DeepSeek (frontend/QA/DB/vault) · MiMo Flash (integrations/DevOps) | Kimi on frontend too · Hy4 Preview QA · MiMo Pro integrations · GPT-5.6 Luna data/DevOps |
| `go-balanced` (default) | Apollo DeepSeek · Atlas Hy3 · DeepSeek specialists · MiMo Flash on the volume gods | Kimi backend/security · Hy4 Preview QA · MiMo Pro integrations · GPT-5.6 Luna DevOps |
| `go-budget` | Apollo DeepSeek · Atlas Hy3 · DeepSeek specialists · MiMo Flash on volume + vault | MiMo Pro on the volume gods · MiMo Flash on the vault |

**ZEN is PAYG with explicit ceilings.** `zen-max-quality`, `zen-balanced` and `zen-budget` declare 5h/weekly/monthly **USD + token caps** ($400 / $150 / $50 per month, with matching token ceilings). The spend brake merges the strategy ceiling with `cost-caps.json` and the env caps; the stricter value wins. These are ceilings, not invoices.

**Custom strategies are editable.** Create, edit, duplicate and delete from Settings; no fixed count limit; optional monthly USD/token caps; every model is validated against the providers actually registered in OpenCode. The Builder defaults to the **current** strategy, so a simple Start never switches the live config by accident.

**Local runs on your hardware.** OLYMPUS probes Ollama `:11434`, LM Studio `:1234`, vLLM `:8000`, llama.cpp `:8080` or any OpenAI-compatible endpoint; the apply refuses with the probe table when nothing answers. Requirements: tool calling + ≥32k context; see [LOCAL-LLM.md](LOCAL-LLM.md).

**Lane truth (v0.1.24).** OpenCode **2.4.5** is pinned after the isolated gate. A real 1-token probe verified DeepSeek V4.1 Flash, MiMo V2.6 Flash/Pro, Hy3, Kimi K3/K3.1 Pro, GLM-5.3-Flash, GPT-6/5.6 Luna and Hy4 Preview. **Gemini 4 Argon returns HTTP 404 at the provider**; qwen3.8-flash/max, qwen3.7-plus and minimax-m3 answer “requires an API key” — none is assigned a role. The Settings card shows the active plan and the map that will run; the Cost table reads the model actually applied in `opencode.json`.

See [MODEL-STRATEGIES.md](MODEL-STRATEGIES.md) for the full per-god matrix, the caps and the Strategy Builder.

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
| [LANGUAGES.md](LANGUAGES.md) | The eight locales, Arabic RTL coverage, speech locales and the honest mobile fallback |
| [MOBILE.md](MOBILE.md) | The phone companion (`/m`), pairing, the tunnel and the security model |
| [RESPONSIVE.md](RESPONSIVE.md) | Breakpoints, the phone/tablet/desktop/TV rules and performance mode |
| [MEDIA.md](MEDIA.md) | The honest media & growth matrix — image lanes, hardware tiers, Craft app maturity, games/marketing pilot, guardrails |
| [TOKEN-ECONOMY.md](TOKEN-ECONOMY.md) | Token cost flow — how OLYMPUS achieves quality at low cost |
| [TESTING.md](TESTING.md) | Test strategy, the stable gate numbers and the evidence trail |
| [LOCAL-LLM.md](LOCAL-LLM.md) | The local strategy and the honest hardware table |
| [STABILITY.md](STABILITY.md) | Stability history and the release truth |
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
