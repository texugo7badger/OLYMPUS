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

<sub>OLYMPUS v0.1.61 · README.de.md</sub>

> **v0.1.61 — Korean (9th language) & OpenCode 2.6.6: complete Korean across the app, landing, READMEs, Android and diagrams; OpenCode 2.6.6 gated with a local mock probe; leaked-Portuguese cleanup; packaged opt-in MCP kit; minimal docs.**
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

**v0.1.61 — Korean (9th language) & OpenCode 2.6.6: complete Korean across the app, landing, READMEs, Android and diagrams; OpenCode 2.6.6 gated with a local mock probe; leaked-Portuguese cleanup; packaged opt-in MCP kit; minimal docs.**

**Modi:** ECO (Standard) · BALANCED · BURN. BURN ist explizit, sitzungsgebunden, durch `olympus.json` geschützt und umgeht nie die Ausgabengrenzen. Die saubere Installation liefert 0 MCPs und 0 Skills; Tools sind lazy opt-in aus dem Market.

Vollständige Historie: [CHANGELOG.md](CHANGELOG.md). Die Mission trägt das gemessene Detail.

## Tests und Belege

**243 PASS / 0 FAIL / 1 declared skip across 244 suites**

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
