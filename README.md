<p align="center">
  <img src="public/header.svg" alt="OLYMPUS" width="100%" />
</p>

<p align="center">
  <strong>Declare the intent. OLYMPUS plans, executes and verifies — inside a budget.</strong>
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


> **Living guide — benchmarks, costs, roadmap and community exchange:** [olympus.7badger.com/mission](https://olympus.7badger.com/mission) · [live mirror](https://olympus.vercel.app/mission/)

---

> **Preview · December 2026.** The supported artifact is the **Linux x86_64
> AppImage**. Windows and macOS are not shipped yet. The original OLYMPUS
> repository stays public under AGPL-3.0; the future open-core edition is a
> separate MIT repository, private while it is in development.

## Quick Start

**Install the app (Linux x86_64, no Node.js needed).** Download the latest
`OLYMPUS-*.AppImage` from [Releases](https://github.com/texugo7badger/OLYMPUS/releases/latest), then:

```bash
chmod +x OLYMPUS-*.AppImage
./OLYMPUS-*.AppImage
```

**Or run from source.** Node.js 22 LTS, then:

```bash
git clone https://github.com/texugo7badger/OLYMPUS.git
cd OLYMPUS
node scripts/seed-node-headers.mjs   # one-time: node-gyp headers (tar@8 workaround)
npm ci
npm run build:app
npm start
```

The first command is a no-op once node-gyp's cache exists; without it,
`npm ci` on npm 10 hits node-gyp's broken `tar@8` download (see
[v0.1.37](CHANGELOG.md)).

<p align="center"><img src="public/diagrams/guide-en.svg" alt="OLYMPUS quick start guide" width="100%"></p>

On first run, connect a provider inside OpenCode (OLYMPUS has no API-key
field): `olympus opencode` → `/connect` → **OpenCode Go** (plan) or
**OpenCode Zen** (pay-as-you-go). The zero-cost path is **Local** — Ollama,
LM Studio, vLLM, llama.cpp or any OpenAI-compatible endpoint
([LOCAL-LLM.md](LOCAL-LLM.md)).

## Screens

One clean screen from the running app: project tabs, the brain and the Apollo
chat, no mockups.

<div align="center">

<a href="screenshots/olympus.png"><img src="screenshots/olympus.png" width="100%" alt="OLYMPUS — project tabs, the brain atlas and the Apollo chat" /></a>

<sub><b>OLYMPUS</b> · three project tabs, the 3D brain on demand (shown), the Apollo chat on the right.</sub>

</div>

<p align="center"><img src="public/diagrams/screens-en.svg" alt="OLYMPUS screens — project tabs, per-project cost and the Apollo terminal" width="100%"></p>

More surfaces — themes, phone, creative mode — live in
[screenshots/](screenshots/) and [screenshots/THEMES.md](screenshots/THEMES.md).

## What is OLYMPUS?

OLYMPUS is a multi-agent AI workspace built on OpenCode, packaged as a
standalone Electron desktop app. **Apollo** is the only god who talks to you;
he plans the DAG and hands execution to **Atlas** and the specialist gods. The
campaign runs as small hops on disk — sessions are lanes, the disk carries the
campaign — so an app restart, a provider hiccup or a closed window does not
erase the work.

You declare the intent and attach the references. OLYMPUS turns that into a
plan, runs it inside the project's budget, and verifies the artifacts. The
brain learns from completed hops; the gate only short-circuits when the tags
match, and the ledger never invents a number.

## Economy — where the money goes

<img src="public/diagrams/economy-flow.svg" alt="Economy flow: prompt → plan → hop → model → cache/short-circuit → cost" width="100%">

The 30-day story on the maintainer's machine is three numbers and one refusal:

- **$40** — the subscription;
- **$190** — the AI/model value reported by the user (market/list reference);
- **~$113–125** — the OLYMPUS ledger's list value for the measured month.

The difference is cache hits, routing to the right lane, cheap workhorses for
volume, free/local work and small hops that never re-send the whole context.
**Step cost** is the provider's field, **list value** is the catalogue price,
and **the invoice is unknown** — the UI never adds them into a fake total.

## Latest

**v0.1.42 — Landing v2 and mission alignment.** The front door now carries the
full install lane (Linux AppImage; Windows via WSL2; macOS via a Linux VM),
the latest release with patch notes, an eight-language selector with RTL
Arabic, a privacy banner and a `/privacy/` page with no analytics. The mission
guide aligns with the landing (orbit mark, flat active states, no gradient
text) and its Flow viewer gains a working camera: 100% by default, Fit/1:1,
+/−, percentage and pan/wheel, with the disclosure levels wired. The repo
dropped ISSUES.md, KNOWN-ISSUES.md and HYGIENE.md; the guide and GitHub are the
source. Runtime 83/83; hygiene 13/13.
Full history: [CHANGELOG.md](CHANGELOG.md).

## Architecture at a glance

![OLYMPUS architecture](public/diagrams/architecture.svg)

Ten gods plan, dispatch and execute through **Symphony**; a deterministic
spine walks small hops with artifacts on disk; the vault carries the brain.
The same Next server serves the desktop and the phone. Deep dive:
[ARCHITECTURE.md](ARCHITECTURE.md).

## How a walk runs

![The hop runtime](public/diagrams/hop-runtime.svg)

A plan becomes a DAG, the DAG is balanced (max 40% per god), the walker runs at
most three hops, the transport prefers warm and falls back to spawn, and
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

The stable gate is **83 PASS / 0 FAIL / 0 declared skip across 83 suites**
(43 public in a clean clone; the tracked-local suites need the live app/vault).
`npm run hygiene -- --battery` runs the thirteen gates. The 100-hop
certification passed (100/100); the 8-hour soak is **not claimed**. Economics
are measured by `npm run cost:audit` and the docs are gated by
`npm run docs:check`. Read [TESTING.md](TESTING.md) and [the living guide](https://olympus.7badger.com/mission).

## Responsive by design

Phone, tablet, desktop and TV are one machine. `/m` is the phone surface; the
desktop shell is resizable; performance mode is one switch for low-end
hardware. Details in [RESPONSIVE.md](RESPONSIVE.md).

## Languages — OLYMPUS is global

![Eight languages](public/diagrams/languages.svg)

Eight locales — English, Português, Español, Français, Deutsch, 日本語, 中文
and العربية (first-class RTL). The language applies to the chrome, the
terminal, the projects and the gods' replies; missing keys fall back to
English. Full table in [LANGUAGES.md](LANGUAGES.md).

## Mobile companion — the walk leaves the desk

![Mobile companion](public/diagrams/mobile.svg)

The phone opens `/m`: the plasma ring, hold the mic, speak, release — the
server transcribes and Apollo answers in the active project's lane. Pair with
one QR; the token rides the URL fragment. Outside the house, start the
Cloudflare tunnel and stop it when done. Security model and limits:
[MOBILE.md](MOBILE.md).

## Creative mode — progress you can question

The creativity screen (desktop and phone) is the same surface: the live
development feed, the progress bar (completed ÷ the current plan — a new
prompt can lower it because the plan grew), one bar per god, the build crystal
and the prompt queue. Tap a god's bar and that god explains its number, aloud,
in your language.

## Themes — eighteen families and a palette lab

Every theme repaints the app, the terminal, the brain, the loader, the tray,
the system icon and the scrollbars. The full gallery lives in
[screenshots/THEMES.md](screenshots/THEMES.md).

| | | |
|---|---|---|
| [<img src="screenshots/themes/olympus.svg" width="300" alt="Olympus" />](screenshots/themes/olympus.svg) | [<img src="screenshots/themes/obsidian.svg" width="300" alt="Obsidian" />](screenshots/themes/obsidian.svg) | [<img src="screenshots/themes/ember.svg" width="300" alt="Ember" />](screenshots/themes/ember.svg) |

Beyond the presets, the **palette lab** generates all 14 colors of a family
from a hue + harmony, with contrast floors (text ≥ 7:1, dim ≥ 4.5:1, accent
≥ 3:1).

## Voice — the gods speak, and they listen

They speak through the free `edge-tts` lane — ten distinct neural voices in
the selected language, no API key. They listen through local
`faster-whisper` (audio never leaves the machine for STT). Apollo is warm and
measured, Hephaestus deep and slow, Hermes quick and light. Requirements and
the honest fallback: [VOICE.md](VOICE.md).

## Key Features

![Key features](public/diagrams/features.svg)

| Feature | What it does |
|---------|--------------|
| **10 Gods** | Apollo (primary) + Atlas (orchestration) + 7 specialists + Callimachus (background vault curator). Each has a fixed domain and model. |
| **61 Demigods** | Unprefixed live specialists under `.opencode/prompts/agents/demigods/<god>/`; 61 never-used ids archived with a one-command restore. |
| **Symphony v1.0** | Latent God↔Demigod protocol. Every dispatch is a `VibrationalSignature`; the old 70–90% transport claim was **refuted in CAL-1** — the saving is measured per campaign. |
| **VaultBrain v3.0** | Self-curating brain at `~/OLYMPUS-VAULT/05_Auto_Learning/`: seed + empirical + archive instincts, cross-god patterns, 7-stage maintenance loop. |
| **Hop runtime** | A deterministic spine walks small hops with artifacts on disk; verification costs 0 LLM tokens; a park resumes from the last unfinished hop. |
| **Multi-project** | Independent project tabs, strategies, terminals and cost. The Capacity Advisor caps at 1 active + 1 background walk and 1 preview. |
| **Editor Bridge** | No built-in editor — OLYMPUS launches your IDE (Zed, VSCode, VSCodium, Cursor) and shares the live terminal via a token-gated bridge. See [EDITORS.md](EDITORS.md). |
| **Warm session** | One persistent `opencode serve` per app run: the first message cold-starts it, every following message reuses the server and session. |

## The Pantheon

![The pantheon](public/diagrams/pantheon.svg)

| God | Domain | Model (go-eco, default) |
|-----|--------|---------------------|
| **Apollo** | Planning & architecture | DeepSeek V4.1 Flash (1M ctx / 384k out) |
| **Atlas** | Orchestration & execution | Hy4 Flash |
| **Artemis** | Security / auditing | DeepSeek V4.1 Flash |
| **Athena** | Frontend / design | GLM-5.3-Flash |
| **Dionysus** | QA / testing | MiMo-V2.6-Flash |
| **Hephaestus** | Backend / infrastructure | DeepSeek V4.1 Flash |
| **Hermes** | Integrations / APIs / MCPs | MiMo-V2.6-Flash |
| **Persephone** | Database / persistence | DeepSeek V4.1 Flash |
| **Prometheus** | DevOps / CI-CD / deploy | MiMo-V2.6-Flash |
| **Callimachus** | Background vault curator | Hy4 Flash |

The **go-eco** roster is the default. The four GO tiers (`go-eco`,
`go-balanced`, `go-quality`, `go-ultra`) each declare a GO map and a stronger
GO Plus map; the planner rides DeepSeek V4.1 Flash in every GO strategy.

## Architecture (brief)

![The three layers](public/diagrams/architecture-brief.svg)

## Strategies

![Strategies](public/diagrams/strategies.svg)

**Four GO tiers, Eco by default**; `apply-strategy.js` reads
`~/.olympus/go-plan.json` and writes the right map. The Capacity Advisor reads
RAM and cost and answers **1 active + 1 background walk, 1 preview** (never
more than 2 walks). ZEN is pay-as-you-go with explicit USD/token ceilings.
Custom strategies are editable and validated against the providers registered
in OpenCode. Local runs on Ollama `:11434`, LM Studio `:1234`, vLLM `:8000`,
llama.cpp `:8080` or any OpenAI-compatible endpoint. See
[MODEL-STRATEGIES.md](MODEL-STRATEGIES.md).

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
| [WORKFLOW.md](WORKFLOW.md) | How a task flows end-to-end — dispatch + the hop runtime |
| [MODEL-STRATEGIES.md](MODEL-STRATEGIES.md) | GO/Zen/Local strategies, the Strategy Builder, demigod inheritance |
| [TOKEN-ECONOMY.md](TOKEN-ECONOMY.md) | Token cost flow — what is measured and what is still design intent |
| [TESTING.md](TESTING.md) · [the living guide](https://olympus.7badger.com/mission) | Test strategy, the stable gate, the zero-error gate of record |
| [MOBILE.md](MOBILE.md) · [RESPONSIVE.md](RESPONSIVE.md) | Phone companion, pairing, the tunnel, breakpoints |
| [VOICE.md](VOICE.md) · [LANGUAGES.md](LANGUAGES.md) | Voice ladder and the eight locales |
| [LOCAL-LLM.md](LOCAL-LLM.md) | The local strategy and the honest hardware table |
| [STABILITY.md](STABILITY.md) · [GitHub issues](https://github.com/texugo7badger/OLYMPUS/issues) | Stability history and every declared limit |
| [SECURITY.md](SECURITY.md) · [CONTRIBUTING.md](CONTRIBUTING.md) | Security policy and how to contribute |
| [CREDITS.md](CREDITS.md) · [CLA.md](CLA.md) | Upstream projects and the Contributor License Agreement |

## License — AGPL-3.0-or-later

OLYMPUS is licensed under the [GNU Affero General Public License v3 or later](LICENSE).
It is free to use, modify, distribute and host; network use triggers source
disclosure; derivative works must stay AGPL-3.0-or-later.

Vendored code (ECC, OpenDesign, Unslop, superpowers, caveman, impeccable,
context-cache, go-cache recipe) retains its upstream license (MIT, Apache-2.0
or CC BY 4.0). See [CREDITS.md](CREDITS.md).

### Contributing

Contributors accept the [CLA](CLA.md) before a pull request can be merged —
the bot posts a one-click acceptance link on the first PR.

## Support

- **Issues:** [github.com/texugo7badger/OLYMPUS/issues](https://github.com/texugo7badger/OLYMPUS/issues)
- **Discussions:** [github.com/texugo7badger/OLYMPUS/discussions](https://github.com/texugo7badger/OLYMPUS/discussions)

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
