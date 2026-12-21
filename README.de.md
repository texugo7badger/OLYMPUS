# OLYMPUS — zehn Götter, eine lebende Maschine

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
  <a href="README.ko.md"><img src="public/diagrams/lang-ko.svg" alt="한국어" height="26"></a>
</p>

<sub>OLYMPUS v0.2.4 · README.de.md</sub>

> **v0.2.4 — Mobile overhaul (Apollo-Global-first /m, Apollo-only web/APK), theme-aware APK setup with splash + QR/paste, infinite/timed sessions, device/session management and repo privacy audit**
>
> [Den lebenden Guide öffnen →](https://olympus.7badger.com/mission/) · [Releases](https://github.com/texugo7badger/OLYMPUS/releases/latest) · [Issues](https://github.com/texugo7badger/OLYMPUS/issues)

## Installieren

Linux x86_64 AppImage, kein Node.js. Windows führt es über WSL2 aus; macOS in einer Linux-VM — beides im Guide dokumentiert.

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

Quick Start translations: [Português (Brasil)](docs/quickstart/pt-BR.md) · [Español](docs/quickstart/es.md)

### Troubleshooting

- **Wayland/X11 launch flags and the chrome-sandbox warning.** If the AppImage does not start on Wayland, try `./OLYMPUS-*.AppImage --ozone-platform=wayland` (or `--ozone-platform=x11`). If Chromium reports a `chrome-sandbox` SUID error, launch that run with `--no-sandbox`; if FUSE is unavailable, use `./OLYMPUS-*.AppImage --appimage-extract-and-run`.
- **A project that sets `frame-ancestors 'none'` (AIME is one) cannot be embedded in the preview iframe.** Open it in your browser instead: start the project's dev server and use the preview's open-externally link (or browse `http://127.0.0.1:<port>` directly). OLYMPUS does not bypass the site's framing policy.
- **Where provider keys live.** OpenCode keeps provider keys locally in `~/.local/share/opencode/auth.json`; OLYMPUS never receives or stores them. Connect with the exact flow: run `olympus opencode`, run `/connect` inside OpenCode, close OpenCode, then open OLYMPUS.

<p align="center"><img src="public/diagrams/guide-en.svg" alt="OLYMPUS quick start" width="100%"></p>

## Was es ist

OLYMPUS verwandelt menschliche Absicht in verifizierte Ausführung. Zehn Götter planen, verteilen und beweisen die Arbeit; eine deterministische Wirbelsäule geht planergroße Hops und schreibt Artefakte auf die Platte. Die Verifikation entscheidet — nicht eine erzählte Behauptung.

## Bildschirme

<a href="screenshots/olympus.png"><img src="screenshots/olympus.png" width="100%" alt="OLYMPUS — the fullscreen Apollo stage, the quiet dock and the brain box" /></a>

<sub>Shell 2.0: eine Vollbildfläche, ein leiser Dock und das Gehirn in einer Box.</sub>

<p align="center"><img src="public/diagrams/screens-en.svg" alt="OLYMPUS screens" width="100%"></p>

All themes: [screenshots/THEMES.md](screenshots/THEMES.md).

## Wie ein Walk läuft

Zuerst ein Vertrag, dann eine deterministische Wirbelsäule kleiner Hops auf der richtigen Spur. Jeder Hop schreibt auf die Platte, Gates laufen vor dem Urteil, und ein Park setzt von der Platte fort. Ein Schreiber pro Oberfläche.

<p align="center"><img src="public/diagrams/core-flow-en.svg" alt="OLYMPUS core flow" width="100%"></p>

## Kosten

<p align="center"><img src="public/diagrams/economy-flow.svg" alt="OLYMPUS token economy" width="100%"></p>

USD ist kanonisch und jede Zahl trägt ein Etikett. Der Guide enthält das gemessene Ledger, die Preis-Snapshots und die Budgetmathematik; die App setzt die Obergrenze durch.

## Neueste Version

**v0.2.4 — Mobile overhaul (Apollo-Global-first /m, Apollo-only web/APK), theme-aware APK setup with splash + QR/paste, infinite/timed sessions, device/session management and repo privacy audit**

**Modi:** ECO (Standard) · BALANCED · BURN. BURN ist explizit, sitzungsgebunden, durch `olympus.json` geschützt und umgeht nie die Ausgabengrenzen. Die saubere Installation liefert 0 MCPs und 0 Skills; Tools sind lazy opt-in aus dem Market.

Vollständige Historie: [CHANGELOG.md](CHANGELOG.md). Die Mission trägt das gemessene Detail.

## Tests und Belege

**271 PASS / 0 FAIL / 0 declared skip across 271 suites**

The public core runs in CI; tracked-local suites need the live app/vault and declare their reason in the suite manifest. `npm run hygiene -- --battery` runs the fourteen gates. The 100-hop certification passed (100/100); the 8-hour soak is **not claimed**. Read the [living guide](https://olympus.7badger.com/mission/).

## Dokumentation

Das Repository behält nur die Gate-Docs. Der lebende Guide ist das Handbuch: Flows, Kosten, Benchmarks, Roadmap und Community-Austausch.

| Document | Description |
|---|---|
| [AGENTS.md](AGENTS.md) | The 10 gods, the 61 demigods and the agent rules |
| [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md) | How to contribute and how to report a vulnerability |
| [ROADMAP.md](ROADMAP.md) · [CHANGELOG.md](CHANGELOG.md) | Forward plan and full release history |
| [CREDITS.md](CREDITS.md) · [CLA.md](CLA.md) | Upstream projects and the Contributor License Agreement |
| [the living guide](https://olympus.7badger.com/mission/) | Flows, costs, benchmarks, roadmap, community exchange |
| [Open data](https://olympus.7badger.com/data/olympus.json) | The guide data block as JSON, gzip and Brotli, with SHA-256 |

## Unterstützen

Wenn OLYMPUS dir Zeit spart, unterstütze das Projekt: [Ko-fi](https://ko-fi.com/G4H521S5GK) · [Livepix](https://livepix.gg/texugo7badger).

## Lizenz

AGPL-3.0-or-later. OLYMPUS is free to use, modify, distribute and host; network use triggers the AGPL source obligation. The future open-core edition is a separate MIT repository, private while in development.
