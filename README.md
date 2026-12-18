# OLYMPUS — ten gods, one living machine

<img src="public/header.svg" alt="OLYMPUS" width="100%">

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

<sub>OLYMPUS v0.1.55 · README.md</sub>

> **v0.1.55 candidate — OpenAI connection status, Linux theme icons, public privacy checks, MCP owner preferences, and isolated standalone verification.**
>
> [Open the living guide →](https://olympus.7badger.com/mission/) · [Releases](https://github.com/texugo7badger/OLYMPUS/releases/latest) · [Issues](https://github.com/texugo7badger/OLYMPUS/issues)

## Install

Linux x86_64 AppImage, no Node.js. Windows runs it through WSL2; macOS runs it inside a Linux VM — both are documented in the guide.

```bash
chmod +x OLYMPUS-*.AppImage
./OLYMPUS-*.AppImage
```

Or run from source with Node.js 22 LTS:

```bash
git clone https://github.com/texugo7badger/OLYMPUS.git
cd OLYMPUS
node scripts/seed-node-headers.mjs
npm ci
npm run build:app
npm start
```

<p align="center"><img src="public/diagrams/guide-en.svg" alt="OLYMPUS quick start" width="100%"></p>

## What it is

OLYMPUS turns human intent into verified execution. Ten gods plan, dispatch and prove the work; a deterministic spine walks planner-sized hops and writes artifacts to disk. Verification decides — not a narrated claim.

## Screens

<a href="screenshots/olympus.png"><img src="screenshots/olympus.png" width="100%" alt="OLYMPUS — the fullscreen Apollo stage, the quiet dock and the brain box" /></a>

<sub>Shell 2.0: one fullscreen stage, a quiet dock and the brain in a box.</sub>

<p align="center"><img src="public/diagrams/screens-en.svg" alt="OLYMPUS screens" width="100%"></p>

All themes: [screenshots/THEMES.md](screenshots/THEMES.md).

## How a walk runs

A contract first, then a deterministic spine of small hops on the right lane. Every hop writes to disk, gates run before judgment, and a park resumes from disk. One writer per surface.

<p align="center"><img src="public/diagrams/core-flow-en.svg" alt="OLYMPUS core flow" width="100%"></p>

## Costs

<p align="center"><img src="public/diagrams/economy-flow.svg" alt="OLYMPUS token economy" width="100%"></p>

USD is canonical and every number carries a tag. The guide holds the measured ledger, the price snapshots and the budget math; the app enforces the cap.

## Latest

**v0.1.55 candidate — OpenAI connection status, Linux theme icons, public privacy checks, MCP owner preferences, and isolated standalone verification.**

**Provider setup:** Manage subscription connections in OpenCode. In OLYMPUS, the custom Strategy Builder in Settings remains available for choosing a model per god. A connection or catalog entry does not establish remaining quota or prove that a model has run inside OLYMPUS. Verified subscription limits are tracked in [#417](https://github.com/texugo7badger/OLYMPUS/issues/417).

**Modes:** ECO (default) · BALANCED · BURN. BURN is explicit, session-scoped, guarded by `olympus.json` and never bypasses the spend caps. Clean install ships 0 MCP and 0 skills; tools are lazy opt-in from the Market.

Full history: [CHANGELOG.md](CHANGELOG.md). The mission carries the measured detail.

## Testing & evidence

**105 PASS / 0 FAIL / 0 declared skip across 105 suites**

The public core runs in CI; tracked-local suites need the live app/vault and declare their reason in the suite manifest. `npm run hygiene -- --battery` runs the fourteen gates. The 100-hop certification passed (100/100); the 8-hour soak is **not claimed**. Read the [living guide](https://olympus.7badger.com/mission/).

## Documentation

The repository keeps only the gate docs. The living guide is the manual: flows, costs, benchmarks, roadmap and the community exchange.

| Document | Description |
|---|---|
| [AGENTS.md](AGENTS.md) | The 10 gods, the 61 demigods and the agent rules |
| [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md) | How to contribute and how to report a vulnerability |
| [ROADMAP.md](ROADMAP.md) · [CHANGELOG.md](CHANGELOG.md) | Forward plan and full release history |
| [CREDITS.md](CREDITS.md) · [CLA.md](CLA.md) | Upstream projects and the Contributor License Agreement |
| [the living guide](https://olympus.7badger.com/mission/) | Flows, costs, benchmarks, roadmap, community exchange |
| [Open data](https://olympus.7badger.com/data/olympus.json) | The guide data block as JSON, gzip and Brotli, with SHA-256 |

## Support

If OLYMPUS saves you time, support the work: [Ko-fi](https://ko-fi.com/G4H521S5GK) · [Livepix](https://livepix.gg/texugo7badger).

## License

AGPL-3.0-or-later. OLYMPUS is free to use, modify, distribute and host; network use triggers the AGPL source obligation. The future open-core edition is a separate MIT repository, private while in development.
