# OLYMPUS — Coût faible. Excellente qualité. Local quand il le faut.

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

<sub>OLYMPUS v0.1.25 · README.fr.md</sub>

> ****Onglets de projet :** un terminal monté par projet, chacun avec sa conversation, sa transcription et sa file OpenCode ; les onglets persistent, Alt+1…9 change, et une exécution en arrière-plan continue de diffuser. L’identité est le nom du dossier (`aime`, jamais un alias « AIME »), et l’en-tête d’Atlas dans le Parthénon suit le thème clair. **v0.1.25 — Optimisation, Brain v2 et la queue i18n.** Le Parthénon et le téléphone affichent désormais le modèle **effectif** d’Atlas selon la stratégie active + Smart Burn (jamais un HY3 codé en dur), et Settings/Provider Settings exposent la politique, la source des modèles et la voie d’Atlas. Burn **planifie avec qualité et exécute à moindre coût** : un nouveau cycle 5 h s’ouvre sur les voies daily/top et ne descend que lorsque la fenêtre 5 h/semaine se remplit ; Apollon et Atlas gardent leurs voies de planification en réserve. **Optimisation :** un sélecteur persistant de variante de hop (`standard`/`low` ; la sonde B5 mesurée réduit ~83 % des tokens de réflexion) appliqué à la prochaine frontière de hop, `OLYMPUS_HOP_VARIANT` gagnant toujours. **Brain v2 :** un scorecard déterministe et sans modèle (`npm run brain:v2`, `reports/brain-v2.json`) : **218 actifs · 187 projet · 0 rapides · 51 connaissances · ~95k tokens de contexte · confiance moyenne 0,669 · retrieval P@5 73 % / MRR 0,733**, affiché dans Settings. **i18n :** Craft, MCP, Références, Logs, Live Preview, Coffre, Benchmarks, Cadres, Fiche de tâche, chrome des Patch notes, Parthénon/statut/Settings/notifications/provider settings en **huit langues**. Limite honnête : les entrées de release des Patch notes restent les données source en anglais. Runtime **60/60**.**

## Démarrage rapide

**Cinq commandes d'un clone propre jusqu'à l'app de bureau.**

```bash
git clone https://github.com/texugo7badger/olympus.git
cd olympus
npm install
npm run build:app
npm start
```

<p align="center"><img src="public/diagrams/guide-fr.svg" alt="Guide de démarrage rapide OLYMPUS" width="100%"></p>

`npm start` ouvre OLYMPUS dans sa propre fenêtre de bureau. Le premier message du terminal démarre la session warm ; chaque message suivant réutilise le même contexte.

**Vous préférez l'AppImage ?** Téléchargez le dernier `OLYMPUS-*.AppImage` depuis [Releases](https://github.com/texugo7badger/olympus/releases), puis :

```bash
chmod +x OLYMPUS-*.AppImage
./OLYMPUS-*.AppImage
```

Autorisez les fournisseurs dans OpenCode une fois (OLYMPUS n'a pas de champ API key) : `olympus opencode` → `/connect` → OpenCode Go (forfait) ou OpenCode Zen (paiement à l'usage). La voie à coût zéro est **Local** — Ollama, LM Studio, vLLM, llama.cpp ou tout endpoint compatible OpenAI ([LOCAL-LLM.md](LOCAL-LLM.md)).

## Écrans

Un écran propre de l'app OLYMPUS en marche : le cerveau et le chat, sans maquette.

<div align="center">

<a href="screenshots/olympus.png"><img src="screenshots/olympus.png" width="100%" alt="OLYMPUS — l'atlas du cerveau et le chat d'Apollon" /></a>

<sub>**OLYMPUS** · le cerveau 3D à gauche, le chat d'Apollon à droite.</sub>

</div>

<p align="center"><img src="public/diagrams/screens-fr.svg" alt="l'atlas du cerveau et le chat d'Apollon" width="100%"></p>

## Qu'est-ce qu'OLYMPUS ?

OLYMPUS est un espace de travail multi-agents IA construit sur OpenCode, empaqueté comme app de bureau Electron autonome. **Apollon** est le seul dieu qui vous parle ; il planifie le DAG et confie l'exécution à **Atlas** et aux dieux spécialistes. La campagne tourne en petits hops sur le disque — les sessions sont des lanes, le disque porte la campagne — donc un redémarrage, un incident fournisseur ou une fenêtre fermée n'efface pas le travail.

Le cerveau apprend des hops terminés : les instincts empiriques gagnent des échantillons et de la confiance, et la porte ne court-circuite que lorsque les deux tags spécifiques correspondent.

## Économie — où va l'argent

<img src="public/diagrams/economy-flow.svg" alt="Flux économique : prompt → plan → hop → modèle → cache/court-circuit → coût" width="100%">

L'histoire de 30 jours sur cette machine, ce sont trois chiffres et un refus :

- **40 $** — l'abonnement ;
- **190 $** — la valeur IA/modèles rapportée par l'utilisateur (référence marché/liste) ;
- **~113–125 $** — la list value du ledger OLYMPUS pour le mois mesuré.

La différence n'est pas un coupon de réduction : ce sont des cache hits, le routage vers la bonne lane, des chevaux de trait bon marché pour le volume, du travail free/local et de petits hops qui ne renvoient jamais tout le contexte. Les libellés sont stricts : **step cost** est le champ par étape du fournisseur, **list value** est le prix du catalogue public, et **la facture est inconnue** — l'UI ne les additionne jamais en un faux total.

## Dernière version

**Onglets de projet :** un terminal monté par projet, chacun avec sa conversation, sa transcription et sa file OpenCode ; les onglets persistent, Alt+1…9 change, et une exécution en arrière-plan continue de diffuser. L’identité est le nom du dossier (`aime`, jamais un alias « AIME »), et l’en-tête d’Atlas dans le Parthénon suit le thème clair. **v0.1.25 — Optimisation, Brain v2 et la queue i18n.** Le Parthénon et le téléphone affichent désormais le modèle **effectif** d’Atlas selon la stratégie active + Smart Burn (jamais un HY3 codé en dur), et Settings/Provider Settings exposent la politique, la source des modèles et la voie d’Atlas. Burn **planifie avec qualité et exécute à moindre coût** : un nouveau cycle 5 h s’ouvre sur les voies daily/top et ne descend que lorsque la fenêtre 5 h/semaine se remplit ; Apollon et Atlas gardent leurs voies de planification en réserve. **Optimisation :** un sélecteur persistant de variante de hop (`standard`/`low` ; la sonde B5 mesurée réduit ~83 % des tokens de réflexion) appliqué à la prochaine frontière de hop, `OLYMPUS_HOP_VARIANT` gagnant toujours. **Brain v2 :** un scorecard déterministe et sans modèle (`npm run brain:v2`, `reports/brain-v2.json`) : **218 actifs · 187 projet · 0 rapides · 51 connaissances · ~95k tokens de contexte · confiance moyenne 0,669 · retrieval P@5 73 % / MRR 0,733**, affiché dans Settings. **i18n :** Craft, MCP, Références, Logs, Live Preview, Coffre, Benchmarks, Cadres, Fiche de tâche, chrome des Patch notes, Parthénon/statut/Settings/notifications/provider settings en **huit langues**. Limite honnête : les entrées de release des Patch notes restent les données source en anglais. Runtime **60/60**.

## Architecture en un coup d'œil

![OLYMPUS architecture](public/diagrams/architecture.svg)

Dix dieux planifient, dispatchent et exécutent via **Symphony** ; une colonne vertébrale déterministe parcourt de petits hops avec des artefacts sur disque ; le vault porte le cerveau. Le même serveur Next sert le bureau et le téléphone. Pour aller plus loin : [ARCHITECTURE.md](ARCHITECTURE.md).

## Comment se déroule un walk

![The hop runtime](public/diagrams/hop-runtime.svg)

Un plan devient un DAG, le DAG est équilibré (max 40 % par dieu), le walker exécute au plus trois hops, le transport préfère warm et retombe sur spawn, et **la vérification décide** — jamais l'affirmation du modèle. Budgets : campagne de 60 minutes, hop de 30 minutes, 14 tool calls, 16k tokens de sortie. Un park nomme sa cause et reprend depuis le disque.

## OLYMPUS — un appel, de bout en bout

<img src="public/diagrams/core-flow-fr.svg" alt="OLYMPUS — un appel, de bout en bout" width="100%">

## Économie des tokens

Le contexte est compressé et cité ; le ledger sépare **step cost**, **list value** et la **facture** (inconnue sur GO — jamais inventée) ; le cache hit est mesuré, pas deviné. Lire [TOKEN-ECONOMY.md](TOKEN-ECONOMY.md).

## Tests et preuves

![Evidence](public/diagrams/testing.svg)

**72 PASS / 0 FAIL / 0 declared skip** sur 72 suites est la porte stable v0.1.17 (37 publiques dans un clone propre ; les suites locales exigent l'app/vault en marche). La porte précédente v0.1.2 était 57/57. `npm run hygiene -- --battery` exécute les neuf portes (typescript, lint, docs, i18n, strategy-sync, privacy, suite-manifest, audit-high, extension-audit). La certification déterministe de 100 hops a réussi (100/100, p50/p95 189/225 ms) ; le soak de 8 heures n'est **pas revendiqué**. L'économie de la campagne est mesurée par `npm run cost:audit` (tokens/hop, cache hit, list value, facture inconnue) et la documentation est vérifiée par `npm run docs:check`. Lire [TESTING.md](TESTING.md) et [HYGIENE.md](HYGIENE.md).

## Responsive par conception

Téléphone, tablette, bureau et TV sont une seule machine. `/m` est la surface premium pour téléphone ; la shell de bureau est redimensionnable ; la barre d'état se replie ; le performance mode est un interrupteur pour matériel faible. Les breakpoints, règles et la file vivent dans [RESPONSIVE.md](RESPONSIVE.md).

## Langues — OLYMPUS est global

![Languages](public/diagrams/languages.svg)

Le sélecteur de Settings s'applique instantanément au chrome de l'app, au terminal, à la build queue, aux projets, au catalogue de références, au Pattern Studio et aux réponses des dieux. Le chat porte la langue au modèle ; les voix sont choisies depuis la même langue. L'arabe est RTL de première classe, avec le cœur bureau traduit 332/332.

| | | | | | | | |
|---|---|---|---|---|---|---|---|
| **English** | **Português** | **Español** | **Français** | **Deutsch** | **日本語** | **中文** | **العربية** |

Les noms et domaines des dieux se localisent aussi — *Apolo, Atena, Hefesto, Perséfone* en Português ; *Apollon, Athéna, Héphaïstos* en Français ; *アポロン, アテナ* en 日本語. Les clés manquantes retombent sur l'anglais, donc un dictionnaire partiel ne rend jamais du vide. Le tableau complet et les locales vocales vivent dans [LANGUAGES.md](LANGUAGES.md).

## Compagnon mobile — le walk quitte le bureau

![Mobile companion](public/diagrams/mobile.svg)

**v0.0.71.** Le téléphone ouvre `/m` — un écran, voice first : l'anneau de plasma remplit la vue, **maintenez le micro au centre**, parlez, relâchez ; le STT serveur transcrit et la requête part vers Apollon dans la lane du projet actif. La rangée de dieux sous l'anneau choisit la voix/persona ; la feuille de détails contient la campagne, le projet, le preview en direct, git, le coût, le thème et la langue. Le bouton créatif ouvre `/m/studio` : la surface créative du bureau, responsive de 320 px à tablette, avec le progrès par dieu, le flux de développement, la file de prompts et le même anneau. L'appairage est un QR dans la barre d'état ; le token voyage dans le fragment d'URL, jamais dans une query string. Hors de la maison, **start remote tunnel** donne un lien HTTPS Cloudflare pour le téléphone (arrêtez-le ensuite) ; le thème suit le PC dans les deux sens et le champ de particules créatif suit. Le passage en LAN mode est explicite et signale qu'un redémarrage est requis. Faites tourner le token pour révoquer tous les téléphones appairés.

Le preview est désormais une réponse du SERVEUR, pas une supposition du client. `GET /api/olympus/projects/preview?slug=` sonde le port et renvoie l'URL joignable : l'IPv4 LAN du bureau sur le même Wi-Fi, ou un tunnel HTTPS `cloudflared` par port quand vous êtes dehors (l'ancien `http://<location.hostname>:<port>` ne pouvait jamais marcher via le tunnel — mauvais hôte, mixed content). Démarrez/arrêtez le dev server et le tunnel depuis le téléphone. Le téléphone parle la langue du bureau (il lit le choix partagé et ne l'écrase jamais), et `/m/studio` est la surface de créativité : les mêmes particules, orbe et voix par dieu, empilées pour une seule main. Chaque dieu garde son épithète et son ton grecs (Phoebus le Lumineux, Kore des Deux Mondes, le Prévenant) dans les huit langues.

Lire [MOBILE.md](MOBILE.md) pour le modèle de sécurité et les limites honnêtes.

**Talent Studio** est une route de première classe (`/talent`) et un bouton de la barre d'état : le symbole animé du dieu, dix chips de secteur, cinq points de température, la vitesse, le budget de sortie et la qualité — sauvegardés, exportables et dans le prompt de build.

## Mode créatif — un progrès que vous pouvez questionner

![Creative mode](public/diagrams/creative.svg)

L'écran de créativité (bureau et téléphone) est la même surface : le flux de développement en direct, la barre de progression (terminés ÷ le **plan actuel** — un nouveau prompt peut la baisser parce que le plan a grandi), une barre par dieu, le cristal de build, la file de prompts et l'anneau de plasma. **Maintenez le micro dans l'anneau**, parlez, relâchez : le STT serveur transcrit et la requête part vers Apollon dans la lane du projet. Touchez la barre d'un dieu et ce dieu explique son chiffre, à voix haute, dans votre langue. Le téléphone reflète les switches de dieu et de voix du bureau.

**Le loader est le logo du thème.** Une sphère d'étoiles dérive autour du pic ; la lumière la remplit au démarrage. Même composant sur PC et téléphone, 60 FPS, statique en stable mode.

![The stardrift loader](public/diagrams/loader.svg)

**Les notifications suivent votre palette.** Quand l'app est visible, le toast est thématisé (accent du type + votre bg/panel/text) ; quand elle est cachée, l'OS possède la notification et suit le thème système — dit, pas caché.

![Themed notifications](public/diagrams/notifications.svg)

## Thèmes — dix-huit familles et un labo de palettes

Chaque thème repeint l'app, le terminal, le cerveau, le loader, la tray, l'icône système et les scrollbars. La galerie complète vit dans [screenshots/THEMES.md](screenshots/THEMES.md) ; cliquez une carte pour l'ouvrir.

| | | |
|---|---|---|
| [<img src="screenshots/themes/olympus.svg" width="360" alt="Olympus" />](screenshots/themes/olympus.svg) | [<img src="screenshots/themes/obsidian.svg" width="360" alt="Obsidian" />](screenshots/themes/obsidian.svg) | [<img src="screenshots/themes/ember.svg" width="360" alt="Ember" />](screenshots/themes/ember.svg) |
| [<img src="screenshots/themes/violet.svg" width="360" alt="Violet" />](screenshots/themes/violet.svg) | [<img src="screenshots/themes/forest.svg" width="360" alt="Forest" />](screenshots/themes/forest.svg) | [<img src="screenshots/themes/ice.svg" width="360" alt="Ice" />](screenshots/themes/ice.svg) |
| [<img src="screenshots/themes/parchment.svg" width="360" alt="Parchment" />](screenshots/themes/parchment.svg) | [<img src="screenshots/themes/eclipse.svg" width="360" alt="Eclipse" />](screenshots/themes/eclipse.svg) | [<img src="screenshots/themes/mist.svg" width="360" alt="Mist" />](screenshots/themes/mist.svg) |
| [<img src="screenshots/themes/blossom.svg" width="360" alt="Blossom" />](screenshots/themes/blossom.svg) | [<img src="screenshots/themes/sand.svg" width="360" alt="Sand" />](screenshots/themes/sand.svg) | [<img src="screenshots/themes/mint.svg" width="360" alt="Mint" />](screenshots/themes/mint.svg) |
| [<img src="screenshots/themes/vampire.svg" width="360" alt="Vampire" />](screenshots/themes/vampire.svg) | [<img src="screenshots/themes/celestial.svg" width="360" alt="Celestial" />](screenshots/themes/celestial.svg) | [<img src="screenshots/themes/abyss.svg" width="360" alt="Abyss" />](screenshots/themes/abyss.svg) |
| [<img src="screenshots/themes/rosewood.svg" width="360" alt="Rosewood" />](screenshots/themes/rosewood.svg) | [<img src="screenshots/themes/ivory.svg" width="360" alt="Ivory" />](screenshots/themes/ivory.svg) | [<img src="screenshots/themes/paper.svg" width="360" alt="Paper" />](screenshots/themes/paper.svg) |

Au-delà des presets, le **palette lab** génère les 14 couleurs d'une famille à partir d'une teinte + harmonie, avec des planchers de contraste (texte ≥ 7:1, dim ≥ 4.5:1, accent ≥ 3:1). Appliquez-le et toutes les surfaces suivent — y compris l'icône de l'OS.

## Voix — les dieux parlent et écoutent

**Ils parlent.** La lane gratuite et open-source [`edge-tts`](https://github.com/rany2/edge-tts) donne à chacun des dix dieux une voix neuronale distincte et calme dans la langue choisie — sans API key. Apollon est chaleureux et mesuré, Héphaïstos est profond et lent, Hermès est rapide et léger. L'orbe du Pattern Studio est une sphère de plasma organique qui s'étend pendant que le dieu parle, teintée par le dieu actif ; le terminal dit la réponse finale une fois par run.

**Ils écoutent.** Choisissez n'importe quelle entrée audio de votre machine dans le studio, pressez le micro et parlez. Le clip est transcrit localement par [`faster-whisper`](https://github.com/SYSTRAN/faster-whisper) (Whisper base via ffmpeg → 16 kHz PCM), et la transcription est envoyée comme votre question. Le dieu répond en persona et dit la réponse. **Aucun audio ne quitte la machine** pour le STT.

La voix répond **uniquement à ce que vous demandez** — elle ne narre pas le walk. Si la lane neuronale manque, l'app retombe sur la voix du navigateur et le dit ; `GET /api/olympus/voice/status` rapporte l'état honnête de TTS, STT et ffmpeg.

**Prérequis :** `pip install --user --break-system-packages edge-tts faster-whisper` et `ffmpeg` dans le PATH. La première transcription télécharge le modèle Whisper base (~74 Mo) ; il est mis en cache par faster-whisper.

## Fonctionnalités clés

![Key features](public/diagrams/features.svg)

| Fonction | Ce qu'elle fait |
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

## Le Panthéon

![The pantheon](public/diagrams/pantheon.svg)

| Dieu | Domaine | Modèle (go-balanced) |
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

Le tableau ci-dessus est le roster **go-balanced** (le défaut). DeepSeek V4.1 Flash (la ligne 1017) est la lane préférée des stratégies GO ; DeepSeek V4 Pro est retiré ; le planner roule sur DeepSeek V4.1 Flash dans toutes les stratégies GO ; l'ancienne règle du planner GLM-5.3 est retirée.

## Architecture (brève)

![The three layers](public/diagrams/architecture-brief.svg)

## Stratégies

![Strategies](public/diagrams/strategies.svg)

**Quatre tiers GO plan-aware.** Chaque tier déclare une carte GO et une carte **GO Plus** plus forte ; `apply-strategy.js` lit `~/.olympus/go-plan.json` et écrit la bonne. `go-max-quality` reste un alias legacy caché.

| Tier | Carte GO | Carte GO Plus |
|------|--------|-------------|
| `go-ultra` | Apollo DeepSeek V4.1 Flash · Atlas Hy3 · Kimi K3.1 Pro (backend/frontend/security) · Hy4 Preview (QA) · MiMo V2.6 Pro (integrations) · GPT-5.6 Luna (data/DevOps) · Callimachus DeepSeek | the same top roster |
| `go-quality` | Apollo DeepSeek · Atlas Hy3 · Kimi K3.1 Pro (backend/security) · DeepSeek (frontend/QA/DB/vault) · MiMo Flash (integrations/DevOps) | Kimi on frontend too · Hy4 Preview QA · MiMo Pro integrations · GPT-5.6 Luna data/DevOps |
| `go-balanced` (default) | Apollo DeepSeek · Atlas Hy3 · DeepSeek specialists · MiMo Flash on the volume gods | Kimi backend/security · Hy4 Preview QA · MiMo Pro integrations · GPT-5.6 Luna DevOps |
| `go-budget` | Apollo DeepSeek · Atlas Hy3 · DeepSeek specialists · MiMo Flash on volume + vault | MiMo Pro on the volume gods · MiMo Flash on the vault |

**ZEN est PAYG avec des plafonds explicites.** `zen-max-quality`, `zen-balanced` et `zen-budget` déclarent des plafonds **USD + tokens** par 5h/semaine/mois (400 $ / 150 $ / 50 $ par mois, avec les plafonds de tokens correspondants). Le frein de dépense fusionne le plafond de la stratégie avec `cost-caps.json` et les caps d'environnement ; la valeur la plus stricte gagne. Ce sont des plafonds, pas des factures.

**Les stratégies custom sont éditables.** Créez, éditez, dupliquez et supprimez depuis Settings ; pas de limite fixe ; caps mensuels USD/tokens optionnels ; chaque modèle est validé contre les fournisseurs réellement enregistrés dans OpenCode. Le Builder démarre sur la stratégie **actuelle**, donc un simple Start ne change jamais la config live par accident.

**Local tourne sur votre matériel.** OLYMPUS sonde Ollama `:11434`, LM Studio `:1234`, vLLM `:8000`, llama.cpp `:8080` ou tout endpoint compatible OpenAI ; l'apply refuse avec le tableau de probe quand rien ne répond. Prérequis : tool calling + ≥32k de contexte ; voir [LOCAL-LLM.md](LOCAL-LLM.md).

**Vérité des lanes (v0.1.24).** OpenCode **2.4.5** est épinglé après la porte isolée. Une vraie probe de 1 token a vérifié DeepSeek V4.1 Flash, MiMo V2.6 Flash/Pro, Hy3, Kimi K3/K3.1 Pro, GLM-5.3-Flash, GPT-6/5.6 Luna et Hy4 Preview. **Gemini 4 Argon renvoie HTTP 404 chez le fournisseur** ; qwen3.8-flash/max, qwen3.7-plus et minimax-m3 répondent “requires an API key” — aucun ne reçoit de rôle. La carte Settings montre le plan actif et la carte qui va tourner ; la table Coût lit le modèle réellement appliqué dans `opencode.json`.

Voir [MODEL-STRATEGIES.md](MODEL-STRATEGIES.md) pour la matrice complète par dieu, les caps et le Strategy Builder.

## Désinstaller

Sûr pour le vault — ne supprime jamais votre vault ou dossier de projet sans confirmation.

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

## Licence — AGPL-3.0-or-later

OLYMPUS est sous [GNU Affero General Public License v3 ou ultérieure](LICENSE). C'est une licence copyleft forte qui garantit :

- Libre d'utiliser, modifier, distribuer et héberger (personnel, commercial, SaaS — tout usage).
- **L'usage réseau déclenche la divulgation du code source** — si vous modifiez OLYMPUS et l'exposez à des utilisateurs sur un réseau, vous DEVEZ leur offrir le code source de votre version modifiée (AGPL-3.0 §13).
- **Les œuvres dérivées doivent aussi être AGPL-3.0-or-later.** Vous ne pouvez pas relicencier OLYMPUS sous une licence propriétaire ou permissive.

Le code vendorisé (ECC, OpenDesign, superpowers, caveman, impeccable, context-cache, go-cache recipe) garde sa licence upstream (MIT ou Apache-2.0). Voir [CREDITS.md](CREDITS.md).

### Contribuer

Tous les contributeurs doivent accepter le [Contributor License Agreement (CLA)](CLA.md) avant que leur pull request puisse être fusionnée. Le CLA est géré automatiquement par [CLA Assistant 2.0](https://cla-assistant.io/) — la première fois que vous ouvrez une PR, le bot publie un commentaire avec un lien d'acceptation en un clic.

## Support

- **Issues :** [github.com/texugo7badger/olympus/issues](https://github.com/texugo7badger/olympus/issues)
- **Discussions :** [github.com/texugo7badger/olympus/discussions](https://github.com/texugo7badger/olympus/discussions)

<div align="center">

  <h3>Soutenir le dev</h3>

  <table>
    <tr>
      <td><a href="https://ko-fi.com/G4H521S5GK"><img src="public/diagrams/support-kofi.svg" height="64" alt="Buy me a coffee at ko-fi.com/texugo7badger" /></a></td>
      <td width="16"></td>
      <td><a href="https://livepix.gg/texugo7badger"><img src="public/diagrams/support-pix.svg" height="64" alt="Doe via PIX at livepix.gg/texugo7badger" /></a></td>
    </tr>
  </table>

  <sub>Fait par <a href="https://github.com/texugo7badger">@texugo7badger</a></sub>

</div>

<sub>OLYMPUS v0.1.25 · Ce README est complet en français ; le README anglais (`README.md`) est la référence canonique.</sub>
