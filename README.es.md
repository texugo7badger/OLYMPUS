# OLYMPUS — diez dioses, una máquina viva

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

<sub>OLYMPUS v0.1.61 · README.es.md</sub>

> **v0.1.61 — Korean (9th language) & OpenCode 2.6.6: complete Korean across the app, landing, READMEs, Android and diagrams; OpenCode 2.6.6 gated with a local mock probe; leaked-Portuguese cleanup; packaged opt-in MCP kit; minimal docs.**
>
> [Abrir la guía viva →](https://olympus.7badger.com/mission/) · [Releases](https://github.com/texugo7badger/OLYMPUS/releases/latest) · [Issues](https://github.com/texugo7badger/OLYMPUS/issues)

## Instalar

AppImage Linux x86_64, sin Node.js. Windows lo ejecuta con WSL2; macOS dentro de una VM Linux — ambos documentados en la guía.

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

## Qué es

OLYMPUS convierte la intención humana en ejecución verificada. Diez dioses planifican, despachan y demuestran el trabajo; una espina determinista recorre hops del tamaño del planificador y escribe artefactos en disco. La verificación decide, no una afirmación narrada.

## Pantallas

<a href="screenshots/olympus.png"><img src="screenshots/olympus.png" width="100%" alt="OLYMPUS — the fullscreen Apollo stage, the quiet dock and the brain box" /></a>

<sub>Shell 2.0: una pantalla completa, un dock silencioso y el cerebro en una caja.</sub>

<p align="center"><img src="public/diagrams/screens-en.svg" alt="OLYMPUS screens" width="100%"></p>

All themes: [screenshots/THEMES.md](screenshots/THEMES.md).

## Cómo corre un walk

Primero un contrato, después una espina determinista de hops pequeños en el carril correcto. Cada hop escribe en disco, las puertas corren antes del juicio y un park se reanuda desde el disco. Un escritor por superficie.

<p align="center"><img src="public/diagrams/core-flow-en.svg" alt="OLYMPUS core flow" width="100%"></p>

## Costes

<p align="center"><img src="public/diagrams/economy-flow.svg" alt="OLYMPUS token economy" width="100%"></p>

USD es canónico y cada número lleva una etiqueta. La guía tiene el ledger medido, los snapshots de precio y la matemática del presupuesto; la app aplica el límite.

## Última versión

**v0.1.61 — Korean (9th language) & OpenCode 2.6.6: complete Korean across the app, landing, READMEs, Android and diagrams; OpenCode 2.6.6 gated with a local mock probe; leaked-Portuguese cleanup; packaged opt-in MCP kit; minimal docs.**

**Modos:** ECO (predeterminado) · BALANCED · BURN. BURN es explícito, por sesión, protegido por `olympus.json` y nunca omite los límites de gasto. La instalación limpia trae 0 MCP y 0 skills; las herramientas son opt-in lazy del Market.

Historial completo: [CHANGELOG.md](CHANGELOG.md). La misión lleva el detalle medido.

## Pruebas y evidencia

**243 PASS / 0 FAIL / 1 declared skip across 244 suites**

The public core runs in CI; tracked-local suites need the live app/vault and declare their reason in the suite manifest. `npm run hygiene -- --battery` runs the fourteen gates. The 100-hop certification passed (100/100); the 8-hour soak is **not claimed**. Read the [living guide](https://olympus.7badger.com/mission/).

## Documentación

El repositorio conserva solo las docs de las puertas. La guía viva es el manual: flujos, costes, benchmarks, hoja de ruta y el intercambio comunitario.

| Document | Description |
|---|---|
| [AGENTS.md](AGENTS.md) | The 10 gods, the 61 demigods and the agent rules |
| [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md) | How to contribute and how to report a vulnerability |
| [ROADMAP.md](ROADMAP.md) · [CHANGELOG.md](CHANGELOG.md) | Forward plan and full release history |
| [CREDITS.md](CREDITS.md) · [CLA.md](CLA.md) | Upstream projects and the Contributor License Agreement |
| [the living guide](https://olympus.7badger.com/mission/) | Flows, costs, benchmarks, roadmap, community exchange |
| [Open data](https://olympus.7badger.com/data/olympus.json) | The guide data block as JSON, gzip and Brotli, with SHA-256 |

## Apoyar

Si OLYMPUS te ahorra tiempo, apoya el proyecto: [Ko-fi](https://ko-fi.com/G4H521S5GK) · [Livepix](https://livepix.gg/texugo7badger).

## Licencia

AGPL-3.0-or-later. OLYMPUS is free to use, modify, distribute and host; network use triggers the AGPL source obligation. The future open-core edition is a separate MIT repository, private while in development.
