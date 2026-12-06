# OLYMPUS — Geringe Kosten. Exzellente Qualität. Lokal, wenn nötig.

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

<sub>OLYMPUS v0.1.25 · README.de.md</sub>

> ****Projekt-Tabs:** ein gemountetes Terminal pro Projekt, jedes mit eigener OpenCode-Konversation, Transkript und Warteschlange; Tabs bleiben erhalten, Alt+1…9 wechselt, und ein Hintergrundlauf streamt weiter. Die Identität ist der Ordnername (`aime`, nie ein „AIME“-Alias), und der Atlas-Kopf im Parthenon folgt dem hellen Theme. **v0.1.25 — Optimierung, Brain v2 & der i18n-Longtail.** Parthenon und Telefon zeigen jetzt Atlases **effektives** Modell aus der aktiven Strategie + Smart Burn (nie ein fest verdrahtetes HY3); Settings/Provider Settings zeigen Richtlinie, Modellquelle und Atlas-Lane. Burn **plant mit Qualität und führt günstig aus**: Ein frischer 5h-Zyklus startet auf daily/top-Lanes und steigt erst ab, wenn das 5h/Wochen-Fenster voll ist; Apollo und Atlas behalten ihre Planungs-Lanes in Reserve. **Optimierung:** ein persistierter Hop-Varianten-Schalter (`standard`/`low`; die gemessene B5-Sonde senkt Denk-Tokens um ~83 %) gilt ab der nächsten Hop-Grenze, `OLYMPUS_HOP_VARIANT` gewinnt weiterhin. **Brain v2:** ein deterministischer, modellfreier Scorecard (`npm run brain:v2`, `reports/brain-v2.json`): **218 aktiv · 187 Projekt · 0 schnell · 51 Wissen · ~95k Kontext-Tokens · Konfidenz 0,669 Ø · Retrieval P@5 73 % / MRR 0,733**, in Settings sichtbar. **i18n:** Craft, MCP, Referenzen, Logs, Live Preview, Vault, Benchmarks, Rahmen, Aufgabenblatt, Patch-Notes-Chrome, Parthenon/Status/Settings/Benachrichtigungen/Provider-Settings in **acht Sprachen**. Ehrliche Grenze: Patch-Notes-Release-Einträge bleiben die englischen Quelldaten. Runtime **60/60**.**

## Schnellstart

**Fünf Befehle vom sauberen Clone bis zur Desktop-App.**

```bash
git clone https://github.com/texugo7badger/olympus.git
cd olympus
npm install
npm run build:app
npm start
```

<p align="center"><img src="public/diagrams/guide-de.svg" alt="OLYMPUS-Schnellstartanleitung" width="100%"></p>

`npm start` öffnet OLYMPUS in einem eigenen Desktop-Fenster. Die erste Terminal-Nachricht startet die Warm-Session; jede weitere nutzt denselben Kontext.

**Lieber die AppImage?** Lade die neueste `OLYMPUS-*.AppImage` von [Releases](https://github.com/texugo7badger/olympus/releases), dann:

```bash
chmod +x OLYMPUS-*.AppImage
./OLYMPUS-*.AppImage
```

Autorisiere die Provider einmal in OpenCode (OLYMPUS hat kein API-Key-Feld): `olympus opencode` → `/connect` → OpenCode Go (Plan) oder OpenCode Zen (Pay-as-you-go). Der Nullkosten-Pfad ist **Local** — Ollama, LM Studio, vLLM, llama.cpp oder jeder OpenAI-kompatible Endpoint ([LOCAL-LLM.md](LOCAL-LLM.md)).

## Bildschirme

Ein sauberer Screenshot der laufenden OLYMPUS-App: das Gehirn und der Chat, keine Mockups.

<div align="center">

<a href="screenshots/olympus.png"><img src="screenshots/olympus.png" width="100%" alt="OLYMPUS — der Gehirn-Atlas und der Apollo-Chat" /></a>

<sub>**OLYMPUS** · das 3D-Gehirn links, der Apollo-Chat rechts.</sub>

</div>

<p align="center"><img src="public/diagrams/screens-de.svg" alt="der Gehirn-Atlas und der Apollo-Chat" width="100%"></p>

## Was ist OLYMPUS?

OLYMPUS ist ein Multi-Agenten-KI-Arbeitsbereich auf OpenCode, verpackt als eigenständige Electron-Desktop-App. **Apollo** ist der einzige Gott, der mit dir spricht; er plant den DAG und übergibt die Ausführung an **Atlas** und die Spezialgötter. Die Kampagne läuft als kleine Hops auf der Festplatte — Sessions sind Lanes, die Festplatte trägt die Kampagne — daher löscht ein Neustart, ein Provider-Ausfall oder ein geschlossenes Fenster die Arbeit nicht.

Das Gehirn lernt aus abgeschlossenen Hops: empirische Instinkte sammeln Proben und Vertrauen, und das Gate schaltet nur kurz, wenn beide spezifischen Tags übereinstimmen.

## Wirtschaft — wohin das Geld geht

<img src="public/diagrams/economy-flow.svg" alt="Wirtschaftsfluss: Prompt → Plan → Hop → Modell → Cache/Short-Circuit → Kosten" width="100%">

Die 30-Tage-Geschichte auf dieser Maschine sind drei Zahlen und eine Ablehnung:

- **40 $** — das Abo;
- **190 $** — der vom Nutzer gemeldete KI-/Modellwert (Markt-/Listenreferenz);
- **~113–125 $** — der List Value des OLYMPUS-Ledgers für den gemessenen Monat.

Die Differenz ist kein Rabattgutschein: Es sind Cache-Hits, Routing zur richtigen Lane, günstige Arbeitstiere für Volumen, Free/Local-Arbeit und kleine Hops, die nie den ganzen Kontext neu senden. Die Labels sind strikt: **Step Cost** ist das Schrittfeld des Providers, **List Value** ist der öffentliche Katalogpreis, und **die Rechnung ist unbekannt** — die UI addiert sie nie zu einer falschen Summe.

## Letzte Version

**Projekt-Tabs:** ein gemountetes Terminal pro Projekt, jedes mit eigener OpenCode-Konversation, Transkript und Warteschlange; Tabs bleiben erhalten, Alt+1…9 wechselt, und ein Hintergrundlauf streamt weiter. Die Identität ist der Ordnername (`aime`, nie ein „AIME“-Alias), und der Atlas-Kopf im Parthenon folgt dem hellen Theme. **v0.1.25 — Optimierung, Brain v2 & der i18n-Longtail.** Parthenon und Telefon zeigen jetzt Atlases **effektives** Modell aus der aktiven Strategie + Smart Burn (nie ein fest verdrahtetes HY3); Settings/Provider Settings zeigen Richtlinie, Modellquelle und Atlas-Lane. Burn **plant mit Qualität und führt günstig aus**: Ein frischer 5h-Zyklus startet auf daily/top-Lanes und steigt erst ab, wenn das 5h/Wochen-Fenster voll ist; Apollo und Atlas behalten ihre Planungs-Lanes in Reserve. **Optimierung:** ein persistierter Hop-Varianten-Schalter (`standard`/`low`; die gemessene B5-Sonde senkt Denk-Tokens um ~83 %) gilt ab der nächsten Hop-Grenze, `OLYMPUS_HOP_VARIANT` gewinnt weiterhin. **Brain v2:** ein deterministischer, modellfreier Scorecard (`npm run brain:v2`, `reports/brain-v2.json`): **218 aktiv · 187 Projekt · 0 schnell · 51 Wissen · ~95k Kontext-Tokens · Konfidenz 0,669 Ø · Retrieval P@5 73 % / MRR 0,733**, in Settings sichtbar. **i18n:** Craft, MCP, Referenzen, Logs, Live Preview, Vault, Benchmarks, Rahmen, Aufgabenblatt, Patch-Notes-Chrome, Parthenon/Status/Settings/Benachrichtigungen/Provider-Settings in **acht Sprachen**. Ehrliche Grenze: Patch-Notes-Release-Einträge bleiben die englischen Quelldaten. Runtime **60/60**.

## Architektur auf einen Blick

![OLYMPUS architecture](public/diagrams/architecture.svg)

Zehn Götter planen, dispatchen und führen über **Symphony** aus; ein deterministisches Rückgrat läuft kleine Hops mit Artefakten auf der Festplatte; der Vault trägt das Gehirn. Derselbe Next-Server bedient Desktop und Telefon. Tiefgang: [ARCHITECTURE.md](ARCHITECTURE.md).

## Wie ein Walk läuft

![The hop runtime](public/diagrams/hop-runtime.svg)

Ein Plan wird zum DAG, der DAG wird ausbalanciert (max. 40 % pro Gott), der Walker läuft höchstens drei Hops, der Transport bevorzugt warm und fällt auf spawn zurück, und **die Verifikation entscheidet** — nie die Behauptung des Modells. Budgets: 60-Minuten-Kampagne, 30-Minuten-Hop, 14 Tool Calls, 16k Output-Tokens. Ein Park nennt seine Ursache und setzt von der Festplatte fort.

## OLYMPUS — ein Aufruf, von Anfang bis Ende

<img src="public/diagrams/core-flow-de.svg" alt="OLYMPUS — ein Aufruf, von Anfang bis Ende" width="100%">

## Token-Wirtschaft

Kontext wird komprimiert und zitiert; der Ledger trennt **Step Cost**, **List Value** und die **Rechnung** (bei GO unbekannt — nie erfunden); der Cache Hit wird gemessen, nicht geraten. Lies [TOKEN-ECONOMY.md](TOKEN-ECONOMY.md).

## Tests und Evidenz

![Evidence](public/diagrams/testing.svg)

**72 PASS / 0 FAIL / 0 declared skip** über 72 Suites ist das stabile Gate v0.1.17 (37 öffentlich in einem sauberen Clone; die lokalen Suites brauchen die laufende App/den Vault). Das vorherige Gate v0.1.2 war 57/57. `npm run hygiene -- --battery` führt die neun Gates aus (typescript, lint, docs, i18n, strategy-sync, privacy, suite-manifest, audit-high, extension-audit). Die deterministische 100-Hop-Zertifizierung bestand (100/100, p50/p95 189/225 ms); der 8-Stunden-Soak wird **nicht behauptet**. Die Wirtschaft der Kampagne wird mit `npm run cost:audit` gemessen (Tokens/Hop, Cache Hit, List Value, Rechnung unbekannt) und die Docs werden mit `npm run docs:check` geprüft. Lies [TESTING.md](TESTING.md) und [HYGIENE.md](HYGIENE.md).

## Responsiv by Design

Telefon, Tablet, Desktop und TV sind eine Maschine. `/m` ist die Premium-Telefonoberfläche; die Desktop-Shell ist größenveränderbar; die Statusleiste klappt zusammen; der Performance Mode ist ein Schalter für schwache Hardware. Breakpoints, Regeln und die Queue stehen in [RESPONSIVE.md](RESPONSIVE.md).

## Sprachen — OLYMPUS ist global

![Languages](public/diagrams/languages.svg)

Der Settings-Selektor wirkt sofort auf App-Chrome, Terminal, Build-Queue, Projekte, Referenzkatalog, Pattern Studio und die Antworten der Götter. Der Chat trägt die Sprache zum Modell; die Stimmen werden aus derselben Sprache gewählt. Arabisch ist erstklassig RTL, mit einem zu 332/332 übersetzten Desktop-Kern.

| | | | | | | | |
|---|---|---|---|---|---|---|---|
| **English** | **Português** | **Español** | **Français** | **Deutsch** | **日本語** | **中文** | **العربية** |

Auch Götternamen und Domänen werden lokalisiert — *Apolo, Atena, Hefesto, Perséfone* auf Português; *Apollon, Athéna, Héphaïstos* auf Français; *アポロン, アテナ* auf 日本語. Fehlende Keys fallen auf Englisch zurück, daher rendert ein Teilwörterbuch nie leer. Die vollständige Tabelle und die Sprach-Locales stehen in [LANGUAGES.md](LANGUAGES.md).

## Mobiler Begleiter — der Walk verlässt den Schreibtisch

![Mobile companion](public/diagrams/mobile.svg)

**v0.0.71.** Das Telefon öffnet `/m` — ein Bildschirm, Voice First: Der Plasma-Ring füllt die Ansicht, **halte das Mikrofon in der Mitte**, sprich, lass los; das Server-STT transkribiert und die Anfrage geht an Apollo in der Lane des aktiven Projekts. Die Götterreihe unter dem Ring wählt Stimme/Persona; das Detailblatt enthält Kampagne, Projekt, Live-Preview, Git, Kosten, Theme und Sprache. Der Kreativ-Button öffnet `/m/studio`: die kreative Desktop-Oberfläche, responsiv von 320 px bis Tablet, mit Fortschritt pro Gott, Entwicklungs-Feed, Prompt-Queue und demselben Ring. Das Pairing ist ein QR in der Statusleiste; das Token reist im URL-Fragment, nie in einer Query String. Außer Haus gibt **start remote tunnel** einen HTTPS-Cloudflare-Link für das Telefon (danach stoppen); das Theme folgt dem PC in beide Richtungen und das kreative Partikelfeld läuft mit. Der Wechsel in den LAN-Modus ist explizit und verlangt einen Neustart. Token rotieren widerruft alle gepaarten Telefone.

Die Vorschau ist jetzt eine SERVER-Antwort, keine Client-Schätzung. `GET /api/olympus/projects/preview?slug=` prüft den Port und liefert die erreichbare URL: die LAN-IPv4 des Desktops im selben WLAN oder einen HTTPS-`cloudflared`-Tunnel pro Port, wenn du unterwegs bist (das alte `http://<location.hostname>:<port>` konnte durch den Tunnel nie funktionieren — falscher Host, Mixed Content). Starte/stoppe den Dev-Server und den Tunnel vom Telefon. Das Telefon spricht die Sprache des Desktops (liest die gemeinsame Wahl und überschreibt sie nie), und `/m/studio` ist die Kreativoberfläche: dieselben Partikel, Orb und Stimme pro Gott, für eine Hand gestapelt. Jeder Gott behält seinen griechischen Beinamen und Ton (Phoebus der Leuchtende, Kore der Zwei Welten, der Vorausdenkende) in allen acht Sprachen.

Lies [MOBILE.md](MOBILE.md) für das Sicherheitsmodell und die ehrlichen Grenzen.

**Talent Studio** ist eine erstklassige Route (`/talent`) und ein Statusleisten-Button: das animierte Symbol des Gottes, zehn Sektor-Chips, fünf Temperaturpunkte, Geschwindigkeit, Output-Budget und Qualität — gespeichert, exportierbar und im Build-Prompt.

## Kreativmodus — Fortschritt, den du hinterfragen kannst

![Creative mode](public/diagrams/creative.svg)

Der Kreativbildschirm (Desktop und Telefon) ist dieselbe Oberfläche: der Live-Entwicklungs-Feed, die Fortschrittsleiste (erledigt ÷ der **aktuelle Plan** — ein neuer Prompt kann sie senken, weil der Plan gewachsen ist), eine Leiste pro Gott, der Build-Kristall, die Prompt-Queue und der Plasma-Ring. **Halte das Mikrofon im Ring**, sprich, lass los: Das Server-STT transkribiert und die Anfrage geht an Apollo in der Lane des Projekts. Tippe auf die Leiste eines Gottes und dieser Gott erklärt seine Zahl, laut, in deiner Sprache. Das Telefon spiegelt die Gott- und Stimmschalter des Desktops.

**Der Loader ist das Logo des Themes.** Eine Sphäre aus Sternen driftet um den Gipfel; das Licht füllt sie beim Start. Dieselbe Komponente auf PC und Telefon, 60 FPS, statisch im Stable Mode.

![The stardrift loader](public/diagrams/loader.svg)

**Benachrichtigungen folgen deiner Palette.** Ist die App sichtbar, ist der Toast thematisch (Typ-Akzent + dein bg/panel/text); ist sie verborgen, besitzt das OS die Benachrichtigung und folgt dem System-Theme — gesagt, nicht versteckt.

![Themed notifications](public/diagrams/notifications.svg)

## Themes — achtzehn Familien und ein Palettenlabor

Jedes Theme malt App, Terminal, Gehirn, Loader, Tray, System-Icon und Scrollbars neu. Die vollständige Galerie steht in [screenshots/THEMES.md](screenshots/THEMES.md); klicke eine Karte zum Öffnen.

| | | |
|---|---|---|
| [<img src="screenshots/themes/olympus.svg" width="360" alt="Olympus" />](screenshots/themes/olympus.svg) | [<img src="screenshots/themes/obsidian.svg" width="360" alt="Obsidian" />](screenshots/themes/obsidian.svg) | [<img src="screenshots/themes/ember.svg" width="360" alt="Ember" />](screenshots/themes/ember.svg) |
| [<img src="screenshots/themes/violet.svg" width="360" alt="Violet" />](screenshots/themes/violet.svg) | [<img src="screenshots/themes/forest.svg" width="360" alt="Forest" />](screenshots/themes/forest.svg) | [<img src="screenshots/themes/ice.svg" width="360" alt="Ice" />](screenshots/themes/ice.svg) |
| [<img src="screenshots/themes/parchment.svg" width="360" alt="Parchment" />](screenshots/themes/parchment.svg) | [<img src="screenshots/themes/eclipse.svg" width="360" alt="Eclipse" />](screenshots/themes/eclipse.svg) | [<img src="screenshots/themes/mist.svg" width="360" alt="Mist" />](screenshots/themes/mist.svg) |
| [<img src="screenshots/themes/blossom.svg" width="360" alt="Blossom" />](screenshots/themes/blossom.svg) | [<img src="screenshots/themes/sand.svg" width="360" alt="Sand" />](screenshots/themes/sand.svg) | [<img src="screenshots/themes/mint.svg" width="360" alt="Mint" />](screenshots/themes/mint.svg) |
| [<img src="screenshots/themes/vampire.svg" width="360" alt="Vampire" />](screenshots/themes/vampire.svg) | [<img src="screenshots/themes/celestial.svg" width="360" alt="Celestial" />](screenshots/themes/celestial.svg) | [<img src="screenshots/themes/abyss.svg" width="360" alt="Abyss" />](screenshots/themes/abyss.svg) |
| [<img src="screenshots/themes/rosewood.svg" width="360" alt="Rosewood" />](screenshots/themes/rosewood.svg) | [<img src="screenshots/themes/ivory.svg" width="360" alt="Ivory" />](screenshots/themes/ivory.svg) | [<img src="screenshots/themes/paper.svg" width="360" alt="Paper" />](screenshots/themes/paper.svg) |

Über die Presets hinaus erzeugt das **Palette Lab** alle 14 Farben einer Familie aus einem Farbton + Harmonie, mit Kontrastuntergrenzen (Text ≥ 7:1, Dim ≥ 4.5:1, Akzent ≥ 3:1). Anwenden und jede Oberfläche folgt — inklusive des OS-Icons.

## Stimme — die Götter sprechen und hören zu

**Sie sprechen.** Die freie Open-Source-Lane [`edge-tts`](https://github.com/rany2/edge-tts) gibt jedem der zehn Götter eine eigene, ruhige Neuralstimme in der gewählten Sprache — ohne API Key. Apollo ist warm und bedacht, Hephaistos tief und langsam, Hermes schnell und leicht. Der Orb des Pattern Studio ist eine organische Plasmakugel, die sich beim Sprechen ausdehnt und vom aktiven Gott gefärbt wird; das Terminal sagt die finale Antwort einmal pro Run.

**Sie hören zu.** Wähle im Studio einen beliebigen Audioeingang deiner Maschine, drücke das Mikrofon und sprich. Der Clip wird lokal von [`faster-whisper`](https://github.com/SYSTRAN/faster-whisper) transkribiert (Whisper Base via ffmpeg → 16 kHz PCM), und das Transkript geht als deine Frage. Der Gott antwortet in Persona und spricht die Antwort. **Kein Audio verlässt die Maschine** für STT.

Die Stimme beantwortet **nur, was du fragst** — sie erzählt den Walk nicht. Fehlt die Neural-Lane, fällt die App auf die Browser-Stimme zurück und sagt es; `GET /api/olympus/voice/status` meldet den ehrlichen Zustand von TTS, STT und ffmpeg.

**Voraussetzungen:** `pip install --user --break-system-packages edge-tts faster-whisper` und `ffmpeg` im PATH. Die erste Transkription lädt das Whisper-Base-Modell (~74 MB); faster-whisper cached es.

## Kernfunktionen

![Key features](public/diagrams/features.svg)

| Funktion | Was sie tut |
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

## Das Pantheon

![The pantheon](public/diagrams/pantheon.svg)

| Gott | Domäne | Modell (go-balanced) |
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

Die Tabelle oben ist das **go-balanced**-Roster (der Standard). DeepSeek V4.1 Flash (die 1017-Linie) ist die bevorzugte Lane in den GO-Strategien; DeepSeek V4 Pro ist im Ruhestand; der Planner fährt in jeder GO-Strategie auf DeepSeek V4.1 Flash; die alte GLM-5.3-Planner-Regel ist im Ruhestand.

## Architektur (kurz)

![The three layers](public/diagrams/architecture-brief.svg)

## Strategien

![Strategies](public/diagrams/strategies.svg)

**Vier plan-aware GO-Tiers.** Jeder Tier deklariert eine GO-Map und eine stärkere **GO-Plus**-Map; `apply-strategy.js` liest `~/.olympus/go-plan.json` und schreibt die richtige. `go-max-quality` bleibt ein versteckter Legacy-Alias.

| Tier | GO-Map | GO-Plus-Map |
|------|--------|-------------|
| `go-ultra` | Apollo DeepSeek V4.1 Flash · Atlas Hy3 · Kimi K3.1 Pro (backend/frontend/security) · Hy4 Preview (QA) · MiMo V2.6 Pro (integrations) · GPT-5.6 Luna (data/DevOps) · Callimachus DeepSeek | the same top roster |
| `go-quality` | Apollo DeepSeek · Atlas Hy3 · Kimi K3.1 Pro (backend/security) · DeepSeek (frontend/QA/DB/vault) · MiMo Flash (integrations/DevOps) | Kimi on frontend too · Hy4 Preview QA · MiMo Pro integrations · GPT-5.6 Luna data/DevOps |
| `go-balanced` (default) | Apollo DeepSeek · Atlas Hy3 · DeepSeek specialists · MiMo Flash on the volume gods | Kimi backend/security · Hy4 Preview QA · MiMo Pro integrations · GPT-5.6 Luna DevOps |
| `go-budget` | Apollo DeepSeek · Atlas Hy3 · DeepSeek specialists · MiMo Flash on volume + vault | MiMo Pro on the volume gods · MiMo Flash on the vault |

**ZEN ist PAYG mit expliziten Obergrenzen.** `zen-max-quality`, `zen-balanced` und `zen-budget` deklarieren **USD- + Token-Obergrenzen** pro 5h/Woche/Monat (400 $ / 150 $ / 50 $ pro Monat, mit passenden Token-Deckeln). Die Ausgabenbremse verschmilzt das Strategie-Limit mit `cost-caps.json` und den Env-Caps; der strengere Wert gewinnt. Das sind Obergrenzen, keine Rechnungen.

**Custom-Strategien sind editierbar.** Anlegen, bearbeiten, duplizieren und löschen in Settings; kein festes Limit; optionale monatliche USD/Token-Caps; jedes Modell wird gegen die tatsächlich in OpenCode registrierten Provider validiert. Der Builder startet auf der **aktuellen** Strategie, daher schaltet ein einfaches Start nie versehentlich die Live-Config um.

**Local läuft auf deiner Hardware.** OLYMPUS prüft Ollama `:11434`, LM Studio `:1234`, vLLM `:8000`, llama.cpp `:8080` oder jeden OpenAI-kompatiblen Endpoint; der Apply verweigert mit der Probe-Tabelle, wenn nichts antwortet. Voraussetzungen: Tool Calling + ≥32k Kontext; siehe [LOCAL-LLM.md](LOCAL-LLM.md).

**Lane-Wahrheit (v0.1.24).** OpenCode **2.4.5** ist nach dem isolierten Gate gepinnt. Eine echte 1-Token-Probe verifizierte DeepSeek V4.1 Flash, MiMo V2.6 Flash/Pro, Hy3, Kimi K3/K3.1 Pro, GLM-5.3-Flash, GPT-6/5.6 Luna und Hy4 Preview. **Gemini 4 Argon liefert HTTP 404 beim Provider**; qwen3.8-flash/max, qwen3.7-plus und minimax-m3 antworten „requires an API key“ — keiner bekommt eine Rolle. Die Settings-Karte zeigt den aktiven Plan und die Map, die laufen wird; die Kosten-Tabelle liest das tatsächlich in `opencode.json` angewandte Modell.

Siehe [MODEL-STRATEGIES.md](MODEL-STRATEGIES.md) für die vollständige Matrix pro Gott, die Caps und den Strategy Builder.

## Deinstallieren

Vault-sicher — löscht deinen Vault oder Projektordner nie ohne Bestätigung.

```bash
bash scripts/install/uninstall.sh
```

## Dokumentation

| Dokument | Beschreibung |
|----------|-------------|
| [AGENTS.md](AGENTS.md) | The 10 gods, 61 demigods, dispatch protocol, instinct system, Symphony |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Layered architecture, plugin/MCP stacks, cache instrumentation, Symphony |
| [EDITORS.md](EDITORS.md) | Supported external editors (Zed, VSCode, VSCodium, Cursor), per-OS install commands, Terminal Bridge protocol |
| [MODEL-STRATEGIES.md](MODEL-STRATEGIES.md) | LLM strategy reference — GO plan strategies, Zen (private models), Local (your hardware), the Strategy Builder, demigod inheritance, switching strategies |
| [BENCHMARKS.md](BENCHMARKS.md) | Eval harness (CI golden tasks) + always-on opt-in benchmark recording (real-world metrics), vault pruning policy |
| [BRAIN-HEALTH.md](BRAIN-HEALTH.md) | The four brain pools, what Compact Brain vs the recycler does, the health score and the before/after benchmark |
| [VOICE.md](VOICE.md) | The voice ladder (Chatterbox / Kokoro / edge-tts), licenses, per-god profiles and setup |
| [LANGUAGES.md](LANGUAGES.md) | The eight locales, Arabic RTL coverage, speech locales and the honest mobile fallback |
| [MOBILE.md](MOBILE.md) | The phone companion (/m), pairing, the tunnel and the security model |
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

## Lizenz — AGPL-3.0-or-later

OLYMPUS steht unter der [GNU Affero General Public License v3 oder später](LICENSE). Das ist eine starke Copyleft-Lizenz, die garantiert:

- Frei zu nutzen, zu ändern, zu verbreiten und zu hosten (privat, kommerziell, SaaS — jeder Zweck).
- **Netzwerknutzung löst die Quellcode-Offenlegung aus** — wenn du OLYMPUS änderst und Nutzern über ein Netzwerk zugänglich machst, MUSST du ihnen den Quellcode deiner geänderten Version anbieten (AGPL-3.0 §13).
- **Abgeleitete Werke müssen ebenfalls AGPL-3.0-or-later sein.** Du kannst OLYMPUS nicht unter eine proprietäre oder permissive Lizenz umlizenzieren.

Vendored Code (ECC, OpenDesign, superpowers, caveman, impeccable, context-cache, go-cache recipe) behält seine Upstream-Lizenz (MIT oder Apache-2.0). Siehe [CREDITS.md](CREDITS.md).

### Beitragen

Alle Beitragenden müssen dem [Contributor License Agreement (CLA)](CLA.md) zustimmen, bevor ihr Pull Request gemerged werden kann. Das CLA wird automatisch von [CLA Assistant 2.0](https://cla-assistant.io/) verwaltet — beim ersten PR postet der Bot einen Kommentar mit einem Ein-Klick-Akzeptanzlink.

## Support

- **Issues:** [github.com/texugo7badger/olympus/issues](https://github.com/texugo7badger/olympus/issues)
- **Diskussionen:** [github.com/texugo7badger/olympus/discussions](https://github.com/texugo7badger/olympus/discussions)

<div align="center">

  <h3>Unterstütze den Dev</h3>

  <table>
    <tr>
      <td><a href="https://ko-fi.com/G4H521S5GK"><img src="public/diagrams/support-kofi.svg" height="64" alt="Buy me a coffee at ko-fi.com/texugo7badger" /></a></td>
      <td width="16"></td>
      <td><a href="https://livepix.gg/texugo7badger"><img src="public/diagrams/support-pix.svg" height="64" alt="Doe via PIX at livepix.gg/texugo7badger" /></a></td>
    </tr>
  </table>

  <sub>Gemacht von <a href="https://github.com/texugo7badger">@texugo7badger</a></sub>

</div>

<sub>OLYMPUS v0.1.25 · Dieses README ist vollständig auf Deutsch; das englische README (`README.md`) ist die kanonische Referenz.</sub>
