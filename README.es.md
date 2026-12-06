# OLYMPUS — Bajo coste. Excelente calidad. Local cuando lo necesitas.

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

<sub>OLYMPUS v0.1.26 · README.es.md</sub>

> ****v0.1.26 — Estrategias por proyecto, pausa real y tiers GO request-aware.** Cada proyecto tiene su estrategia (`project-strategies.json`): AIME y 7badger corren de forma independiente, y Settings, la statusbar, el Partenón y la entrevista de Apolo siguen la pestaña activa. La pausa mata el grupo de procesos del walker y el lock de la lane; el warden de Atlas se niega a reiniciar una lane pausada hasta Resume. Budget/Balanced se quedan en lanes de alto request (Hy4 Flash 60.700; DeepSeek V4.1 Flash 43.300; MiMo-Flash 30.100; GLM-5.3-Flash 6.320; GPT-6 Luna 4.230); Kimi K3.1 Pro sale de Quality tras un 13,6% del cap mensual. Qwen3.8 Flash gana los benchmarks de frontend, pero OpenCode 2.4.5 devuelve 401 en su ruta Go Anthropic; GLM-5.3-Flash es la lane de frontend funcional. DeepSeek V4 Pro tiene 1.040 req/5h; V4.1 Flash sigue siendo el default de planner/backend. La entrevista recalcula por hop/walk y recomienda Budget/Balanced; el default global es Budget. Runtime 72/72; hygiene 9/9.**

## Inicio rápido

**Cinco comandos desde un clon limpio hasta la app de escritorio.**

```bash
git clone https://github.com/texugo7badger/olympus.git
cd olympus
npm install
npm run build:app
npm start
```

<p align="center"><img src="public/diagrams/guide-es.svg" alt="Guía de inicio rápido de OLYMPUS" width="100%"></p>

`npm start` abre OLYMPUS en su propia ventana de escritorio. El primer mensaje de la terminal inicia la sesión warm; todos los siguientes reutilizan el mismo contexto.

**¿Prefieres el AppImage?** Descarga el `OLYMPUS-*.AppImage` más reciente de [Releases](https://github.com/texugo7badger/olympus/releases), luego:

```bash
chmod +x OLYMPUS-*.AppImage
./OLYMPUS-*.AppImage
```

Autoriza los proveedores dentro de OpenCode una vez (OLYMPUS no tiene campo de API key): `olympus opencode` → `/connect` → OpenCode Go (plan) u OpenCode Zen (pago por uso). La vía de coste cero es **Local** — Ollama, LM Studio, vLLM, llama.cpp o cualquier endpoint compatible con OpenAI ([LOCAL-LLM.md](LOCAL-LLM.md)).

## Pantallas

Una pantalla limpia de la app OLYMPUS en ejecución: el cerebro y el chat, sin mockups.

<div align="center">

<a href="screenshots/olympus.png"><img src="screenshots/olympus.png" width="100%" alt="OLYMPUS — el atlas del cerebro y el chat de Apolo" /></a>

<sub>**OLYMPUS** · el cerebro 3D a la izquierda, el chat de Apolo a la derecha.</sub>

</div>

<p align="center"><img src="public/diagrams/screens-es.svg" alt="el atlas del cerebro y el chat de Apolo" width="100%"></p>

## ¿Qué es OLYMPUS?

OLYMPUS es un espacio de trabajo multiagente de IA construido sobre OpenCode, empaquetado como app de escritorio Electron autónoma. **Apolo** es el único dios que habla contigo; planifica el DAG y entrega la ejecución a **Atlas** y a los dioses especialistas. La campaña corre como hops pequeños en disco — las sesiones son lanes, el disco lleva la campaña — así que reiniciar la app, un fallo del proveedor o cerrar la ventana no borra el trabajo.

El cerebro aprende de los hops completados: los instintos empíricos ganan muestras y confianza, y la puerta solo hace short-circuit cuando coinciden ambas etiquetas específicas.

## Economía — a dónde va el dinero

<img src="public/diagrams/economy-flow.svg" alt="Flujo de la economía: prompt → plan → hop → modelo → caché/short-circuit → coste" width="100%">

La historia de 30 días en esta máquina son tres números y una negativa:

- **$40** — la suscripción;
- **$190** — el valor de IA/modelos reportado por el usuario (referencia de mercado/lista);
- **~$113–125** — el list value del ledger de OLYMPUS para el mes medido.

La diferencia no es un cupón de descuento: son aciertos de caché, enrutar a la lane correcta, caballos de batalla baratos para el volumen, trabajo free/local y hops pequeños que nunca reenvían todo el contexto. Las etiquetas son estrictas: **step cost** es el campo por paso del proveedor, **list value** es el precio del catálogo público, y **la factura es desconocida** — la UI nunca los suma en un total falso.

## Última versión

**v0.1.26 — Estrategias por proyecto, pausa real y tiers GO request-aware.** Cada proyecto tiene su estrategia (`project-strategies.json`): AIME y 7badger corren de forma independiente, y Settings, la statusbar, el Partenón y la entrevista de Apolo siguen la pestaña activa. La pausa mata el grupo de procesos del walker y el lock de la lane; el warden de Atlas se niega a reiniciar una lane pausada hasta Resume. Budget/Balanced se quedan en lanes de alto request (Hy4 Flash 60.700; DeepSeek V4.1 Flash 43.300; MiMo-Flash 30.100; GLM-5.3-Flash 6.320; GPT-6 Luna 4.230); Kimi K3.1 Pro sale de Quality tras un 13,6% del cap mensual. Qwen3.8 Flash gana los benchmarks de frontend, pero OpenCode 2.4.5 devuelve 401 en su ruta Go Anthropic; GLM-5.3-Flash es la lane de frontend funcional. DeepSeek V4 Pro tiene 1.040 req/5h; V4.1 Flash sigue siendo el default de planner/backend. La entrevista recalcula por hop/walk y recomienda Budget/Balanced; el default global es Budget. Runtime 72/72; hygiene 9/9.

## Arquitectura de un vistazo

![OLYMPUS architecture](public/diagrams/architecture.svg)

Diez dioses planifican, despachan y ejecutan mediante **Symphony**; una columna determinista recorre hops pequeños con artefactos en disco; el vault lleva el cerebro. El mismo servidor Next sirve al escritorio y al teléfono. A fondo: [ARCHITECTURE.md](ARCHITECTURE.md).

## Cómo corre un walk

![The hop runtime](public/diagrams/hop-runtime.svg)

Un plan se convierte en un DAG, el DAG se equilibra (máx. 40% por dios), el walker ejecuta como máximo tres hops, el transporte prefiere warm y cae a spawn, y **la verificación decide** — nunca la afirmación del modelo. Presupuestos: campaña de 60 minutos, hop de 30 minutos, 14 tool calls, 16k tokens de salida. Un park nombra su causa y se reanuda desde disco.

## OLYMPUS — una llamada, de principio a fin

<img src="public/diagrams/core-flow-es.svg" alt="OLYMPUS — una llamada, de principio a fin" width="100%">

## Economía de tokens

El contexto se comprime y se cita; el ledger separa **step cost**, **list value** y la **factura** (desconocida en GO — nunca inventada); el cache hit se mide, no se adivina. Lee [TOKEN-ECONOMY.md](TOKEN-ECONOMY.md).

## Pruebas y evidencia

![Evidence](public/diagrams/testing.svg)

**72 PASS / 0 FAIL / 0 declared skip** en 72 suites es la puerta estable v0.1.17 (37 públicas en un clon limpio; las suites locales necesitan la app/vault en vivo). La puerta anterior v0.1.2 era 57/57. `npm run hygiene -- --battery` ejecuta las nueve puertas (typescript, lint, docs, i18n, strategy-sync, privacy, suite-manifest, audit-high, extension-audit). La certificación determinista de 100 hops pasó (100/100, p50/p95 189/225 ms); el soak de 8 horas **no se reclama**. La economía de la campaña se mide con `npm run cost:audit` (tokens/hop, cache hit, list value, factura desconocida) y la documentación se verifica con `npm run docs:check`. Lee [TESTING.md](TESTING.md) y [HYGIENE.md](HYGIENE.md).

## Responsivo por diseño

Teléfono, tablet, escritorio y TV son una sola máquina. `/m` es la superficie premium para teléfono; la shell de escritorio es redimensionable; la barra de estado se colapsa; el performance mode es un interruptor para hardware débil. Los breakpoints, reglas y la cola viven en [RESPONSIVE.md](RESPONSIVE.md).

## Idiomas — OLYMPUS es global

![Languages](public/diagrams/languages.svg)

El selector de Settings se aplica al instante al chrome de la app, la terminal, la build queue, los proyectos, el catálogo de referencias, el Pattern Studio y las respuestas de los dioses. El chat lleva el idioma al modelo; las voces se eligen desde el mismo idioma. El árabe es RTL de primera clase, con el núcleo de escritorio traducido 332/332.

| | | | | | | | |
|---|---|---|---|---|---|---|---|
| **English** | **Português** | **Español** | **Français** | **Deutsch** | **日本語** | **中文** | **العربية** |

Los nombres y dominios de los dioses también se localizan — *Apolo, Atena, Hefesto, Perséfone* en Português; *Apollon, Athéna, Héphaïstos* en Français; *アポロン, アテナ* en 日本語. Las claves ausentes caen a inglés, así que un diccionario parcial nunca renderiza en blanco. La tabla completa y los locales de voz viven en [LANGUAGES.md](LANGUAGES.md).

## Compañero móvil — el walk sale del escritorio

![Mobile companion](public/diagrams/mobile.svg)

**v0.0.71.** El teléfono abre `/m` — una pantalla, voice first: el anillo de plasma llena la vista, **mantén el micrófono en el centro**, habla, suelta; el STT del servidor transcribe y la petición va a Apolo en la lane del proyecto activo. La fila de dioses bajo el anillo elige la voz/persona; la hoja de detalles tiene la campaña, el proyecto, el preview en vivo, git, coste, tema e idioma. El botón creativo abre `/m/studio`: la superficie creativa del escritorio, responsiva de 320 px a tablet, con el progreso por dios, el feed de desarrollo, la cola de prompts y el mismo anillo. El emparejamiento es un QR en la barra de estado; el token viaja en el fragmento del URL, nunca en una query string. Fuera de casa, **start remote tunnel** da un enlace HTTPS Cloudflare para el teléfono (páralo al terminar); el tema sigue al PC en ambos sentidos y el campo de partículas creativo acompaña. El cambio a LAN mode es explícito y avisa de que requiere reinicio. Rota el token para revocar todos los teléfonos emparejados.

El preview es ahora una respuesta del SERVIDOR, no una suposición del cliente. `GET /api/olympus/projects/preview?slug=` sondea el puerto y devuelve la URL alcanzable: el IPv4 LAN del escritorio en la misma Wi-Fi, o un túnel HTTPS `cloudflared` por puerto cuando estás fuera (el antiguo `http://<location.hostname>:<port>` nunca funcionaría por el túnel — host incorrecto, mixed content). Inicia/para el dev server y el túnel desde el teléfono. El teléfono habla el idioma del escritorio (lee la elección compartida y nunca la sobrescribe), y `/m/studio` es la superficie de creatividad: las mismas partículas, orbe y voz por dios, apiladas para una mano. Cada dios conserva su epíteto y tono griego (Phoebus, el Luminoso; Kore de los Dos Mundos; el Previsor) en las ocho lenguas.

Lee [MOBILE.md](MOBILE.md) para el modelo de seguridad y los límites honestos.

**Talent Studio** es una ruta de primera clase (`/talent`) y un botón en la barra de estado: el símbolo animado del dios, diez chips de sector, cinco puntos de temperatura, velocidad, presupuesto de salida y calidad — guardados, exportables y en el prompt de build.

## Modo creativo — progreso que puedes cuestionar

![Creative mode](public/diagrams/creative.svg)

La pantalla de creatividad (escritorio y teléfono) es la misma superficie: el feed de desarrollo en vivo, la barra de progreso (completados ÷ el **plan actual** — un nuevo prompt puede bajarla porque el plan creció), una barra por dios, el cristal de build, la cola de prompts y el anillo de plasma. **Mantén el micrófono dentro del anillo**, habla, suelta: el STT del servidor transcribe y la petición va a Apolo en la lane del proyecto. Toca la barra de un dios y ese dios explica el número, en voz alta, en tu idioma. El teléfono refleja los switches de dios y voz del escritorio.

**El loader es el logo del tema.** Una esfera de estrellas deriva alrededor del pico; la luz la llena mientras la app arranca. El mismo componente en PC y teléfono, 60 FPS, estático en stable mode.

![The stardrift loader](public/diagrams/loader.svg)

**Las notificaciones siguen tu paleta.** Cuando la app está visible, el toast es temático (acento del tipo + tu bg/panel/text); cuando está oculta, el SO es dueño de la notificación y sigue el tema del sistema — dicho, no escondido.

![Themed notifications](public/diagrams/notifications.svg)

## Temas — dieciocho familias y un laboratorio de paletas

Cada tema repinta la app, la terminal, el cerebro, el loader, la tray, el icono del sistema y las scrollbars. La galería completa vive en [screenshots/THEMES.md](screenshots/THEMES.md); haz clic en una tarjeta para abrirla.

| | | |
|---|---|---|
| [<img src="screenshots/themes/olympus.svg" width="360" alt="Olympus" />](screenshots/themes/olympus.svg) | [<img src="screenshots/themes/obsidian.svg" width="360" alt="Obsidian" />](screenshots/themes/obsidian.svg) | [<img src="screenshots/themes/ember.svg" width="360" alt="Ember" />](screenshots/themes/ember.svg) |
| [<img src="screenshots/themes/violet.svg" width="360" alt="Violet" />](screenshots/themes/violet.svg) | [<img src="screenshots/themes/forest.svg" width="360" alt="Forest" />](screenshots/themes/forest.svg) | [<img src="screenshots/themes/ice.svg" width="360" alt="Ice" />](screenshots/themes/ice.svg) |
| [<img src="screenshots/themes/parchment.svg" width="360" alt="Parchment" />](screenshots/themes/parchment.svg) | [<img src="screenshots/themes/eclipse.svg" width="360" alt="Eclipse" />](screenshots/themes/eclipse.svg) | [<img src="screenshots/themes/mist.svg" width="360" alt="Mist" />](screenshots/themes/mist.svg) |
| [<img src="screenshots/themes/blossom.svg" width="360" alt="Blossom" />](screenshots/themes/blossom.svg) | [<img src="screenshots/themes/sand.svg" width="360" alt="Sand" />](screenshots/themes/sand.svg) | [<img src="screenshots/themes/mint.svg" width="360" alt="Mint" />](screenshots/themes/mint.svg) |
| [<img src="screenshots/themes/vampire.svg" width="360" alt="Vampire" />](screenshots/themes/vampire.svg) | [<img src="screenshots/themes/celestial.svg" width="360" alt="Celestial" />](screenshots/themes/celestial.svg) | [<img src="screenshots/themes/abyss.svg" width="360" alt="Abyss" />](screenshots/themes/abyss.svg) |
| [<img src="screenshots/themes/rosewood.svg" width="360" alt="Rosewood" />](screenshots/themes/rosewood.svg) | [<img src="screenshots/themes/ivory.svg" width="360" alt="Ivory" />](screenshots/themes/ivory.svg) | [<img src="screenshots/themes/paper.svg" width="360" alt="Paper" />](screenshots/themes/paper.svg) |

Más allá de los presets, el **palette lab** genera los 14 colores de una familia a partir de un tono + armonía, con pisos de contraste (texto ≥ 7:1, dim ≥ 4.5:1, acento ≥ 3:1). Aplícalo y todas las superficies siguen — incluido el icono del SO.

## Voz — los dioses hablan y escuchan

**Ellos hablan.** La lane gratuita y open-source [`edge-tts`](https://github.com/rany2/edge-tts) da a cada uno de los diez dioses una voz neural distinta y serena en el idioma seleccionado — sin API key. Apolo es cálido y medido, Hefesto es profundo y lento, Hermes es rápido y ligero. El orbe del Pattern Studio es una esfera de plasma orgánica que se expande mientras el dios habla, teñida por el dios activo; la terminal dice la respuesta final una vez por run.

**Ellos escuchan.** Elige cualquier entrada de audio de tu máquina en el studio, pulsa el micrófono y habla. El clip se transcribe localmente con [`faster-whisper`](https://github.com/SYSTRAN/faster-whisper) (Whisper base vía ffmpeg → 16 kHz PCM), y la transcripción se envía como tu pregunta. El dios responde en persona y dice la respuesta. **Ningún audio sale de la máquina** para STT.

La voz responde **solo a lo que preguntas** — no narra el walk. Si falta la lane neural, la app cae a la voz del navegador y lo dice; `GET /api/olympus/voice/status` informa del estado honesto de TTS, STT y ffmpeg.

**Requisitos:** `pip install --user --break-system-packages edge-tts faster-whisper` y `ffmpeg` en PATH. La primera transcripción descarga el modelo Whisper base (~74 MB); lo cachea faster-whisper.

## Funciones clave

![Key features](public/diagrams/features.svg)

| Función | Qué hace |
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

## El Panteón

![The pantheon](public/diagrams/pantheon.svg)

| Dios | Dominio | Modelo (go-balanced) |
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

La tabla anterior es el roster **go-balanced** (el default). DeepSeek V4.1 Flash (la línea 1017) es la lane preferida en las estrategias GO; DeepSeek V4 Pro está retirado; el planner va en DeepSeek V4.1 Flash en todas las estrategias GO; la antigua regla del planner GLM-5.3 está retirada.

## Arquitectura (breve)

![The three layers](public/diagrams/architecture-brief.svg)

## Estrategias

![Strategies](public/diagrams/strategies.svg)

**Cuatro tiers GO plan-aware.** Cada tier declara un mapa GO y un mapa **GO Plus** más fuerte; `apply-strategy.js` lee `~/.olympus/go-plan.json` y escribe el correcto. `go-max-quality` sigue siendo un alias legacy oculto.

| Tier | Mapa GO | Mapa GO Plus |
|------|--------|-------------|
| `go-ultra` | Apollo DeepSeek V4.1 Flash · Atlas Hy3 · Kimi K3.1 Pro (backend/frontend/security) · Hy4 Preview (QA) · MiMo V2.6 Pro (integrations) · GPT-5.6 Luna (data/DevOps) · Callimachus DeepSeek | the same top roster |
| `go-quality` | Apollo DeepSeek · Atlas Hy3 · Kimi K3.1 Pro (backend/security) · DeepSeek (frontend/QA/DB/vault) · MiMo Flash (integrations/DevOps) | Kimi on frontend too · Hy4 Preview QA · MiMo Pro integrations · GPT-5.6 Luna data/DevOps |
| `go-balanced` (default) | Apollo DeepSeek · Atlas Hy3 · DeepSeek specialists · MiMo Flash on the volume gods | Kimi backend/security · Hy4 Preview QA · MiMo Pro integrations · GPT-5.6 Luna DevOps |
| `go-budget` | Apollo DeepSeek · Atlas Hy3 · DeepSeek specialists · MiMo Flash on volume + vault | MiMo Pro on the volume gods · MiMo Flash on the vault |

**ZEN es PAYG con techos explícitos.** `zen-max-quality`, `zen-balanced` y `zen-budget` declaran techos de **USD + tokens** por 5h/semana/mes ($400 / $150 / $50 al mes, con techos de tokens correspondientes). El freno de gasto combina el techo de la estrategia con `cost-caps.json` y los caps de entorno; el valor más estricto gana. Son techos, no facturas.

**Las estrategias custom son editables.** Crea, edita, duplica y borra desde Settings; sin límite fijo de cantidad; caps mensuales opcionales de USD/tokens; cada modelo se valida contra los proveedores realmente registrados en OpenCode. El Builder empieza en la estrategia **actual**, así que un simple Start nunca cambia la config viva por accidente.

**Local corre en tu hardware.** OLYMPUS sondea Ollama `:11434`, LM Studio `:1234`, vLLM `:8000`, llama.cpp `:8080` o cualquier endpoint compatible con OpenAI; el apply se niega con la tabla de probe cuando nada responde. Requisitos: tool calling + ≥32k de contexto; ver [LOCAL-LLM.md](LOCAL-LLM.md).

**Verdad de las lanes (v0.1.24).** OpenCode **2.4.5** está fijado tras la puerta aislada. Un probe real de 1 token verificó DeepSeek V4.1 Flash, MiMo V2.6 Flash/Pro, Hy3, Kimi K3/K3.1 Pro, GLM-5.3-Flash, GPT-6/5.6 Luna y Hy4 Preview. **Gemini 4 Argon devuelve HTTP 404 en el proveedor**; qwen3.8-flash/max, qwen3.7-plus y minimax-m3 responden “requires an API key” — ninguno recibe un rol. La tarjeta de Settings muestra el plan activo y el mapa que correrá; la tabla de Coste lee el modelo realmente aplicado en `opencode.json`.

Ver [MODEL-STRATEGIES.md](MODEL-STRATEGIES.md) para la matriz completa por dios, los caps y el Strategy Builder.

## Desinstalar

Seguro para el vault — nunca borra tu vault o carpeta de proyecto sin confirmación.

```bash
bash scripts/install/uninstall.sh
```

## Documentación

| Documento | Descripción |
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

## Licencia — AGPL-3.0-or-later

OLYMPUS está licenciado bajo la [GNU Affero General Public License v3 o posterior](LICENSE). Es una licencia copyleft fuerte que garantiza:

- Libre para usar, modificar, distribuir y alojar (personal, comercial, SaaS — cualquier propósito).
- **El uso en red obliga a divulgar el código fuente** — si modificas OLYMPUS y lo expones a usuarios por red, DEBES ofrecerles el código fuente de tu versión modificada (AGPL-3.0 §13).
- **Los trabajos derivados también deben ser AGPL-3.0-or-later.** No puedes relicenciar OLYMPUS bajo una licencia propietaria o permisiva.

El código vendorizado (ECC, OpenDesign, superpowers, caveman, impeccable, context-cache, go-cache recipe) mantiene su licencia upstream (MIT o Apache-2.0). Ver [CREDITS.md](CREDITS.md).

### Contribuir

Todos los contribuidores deben aceptar el [Contributor License Agreement (CLA)](CLA.md) antes de que su pull request pueda fusionarse. El CLA lo gestiona automáticamente [CLA Assistant 2.0](https://cla-assistant.io/) — la primera vez que abres un PR, el bot publica un comentario con un enlace de aceptación de un clic.

## Soporte

- **Issues:** [github.com/texugo7badger/olympus/issues](https://github.com/texugo7badger/olympus/issues)
- **Discusiones:** [github.com/texugo7badger/olympus/discussions](https://github.com/texugo7badger/olympus/discussions)

<div align="center">

  <h3>Apoya al dev</h3>

  <table>
    <tr>
      <td><a href="https://ko-fi.com/G4H521S5GK"><img src="public/diagrams/support-kofi.svg" height="64" alt="Buy me a coffee at ko-fi.com/texugo7badger" /></a></td>
      <td width="16"></td>
      <td><a href="https://livepix.gg/texugo7badger"><img src="public/diagrams/support-pix.svg" height="64" alt="Doe via PIX at livepix.gg/texugo7badger" /></a></td>
    </tr>
  </table>

  <sub>Hecho por <a href="https://github.com/texugo7badger">@texugo7badger</a></sub>

</div>

<sub>OLYMPUS v0.1.26 · Este README está completo en español; el README inglés (`README.md`) es la referencia canónica.</sub>
