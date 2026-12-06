# OLYMPUS — Custo baixo. Qualidade excelente. Local quando precisas.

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

<sub>OLYMPUS v0.1.26 · README.pt-BR.md</sub>

> ****v0.1.26 — Estratégias por projeto, pause real e tiers GO request-aware.** Cada projeto tem a sua estratégia (`project-strategies.json`): AIME e 7badger correm de forma independente, e Settings, statusbar, Partenon e a entrevista do Apolo seguem a aba ativa. O pause mata o grupo de processos do walker e o lock da lane; o warden do Atlas recusa reiniciar uma lane pausada até Resume. Budget/Balanced ficam em lanes de alto request (Hy4 Flash 60.700; DeepSeek V4.1 Flash 43.300; MiMo-Flash 30.100; GLM-5.3-Flash 6.320; GPT-6 Luna 4.230); Kimi K3.1 Pro saiu do Quality após 13,6% do cap mensal. Qwen3.8 Flash ganha os benchmarks de frontend, mas o OpenCode 2.4.5 devolve 401 na rota Go Anthropic; GLM-5.3-Flash é a lane de frontend funcional. DeepSeek V4 Pro tem 1.040 req/5h; V4.1 Flash continua o default de planner/backend. A entrevista recalcula por hop/walk e recomenda Budget/Balanced; o default global é Budget. Runtime 72/72; hygiene 9/9.**

## Início rápido

**Cinco comandos de um clone limpo até à app desktop.**

```bash
git clone https://github.com/texugo7badger/olympus.git
cd olympus
npm install
npm run build:app
npm start
```

<p align="center"><img src="public/diagrams/guide-pt-BR.svg" alt="Guia de início rápido do OLYMPUS" width="100%"></p>

`npm start` abre o OLYMPUS na sua própria janela desktop. A primeira mensagem no terminal arranca a sessão warm; todas as seguintes reutilizam o mesmo contexto.

**Preferes o AppImage?** Descarrega o `OLYMPUS-*.AppImage` mais recente das [Releases](https://github.com/texugo7badger/olympus/releases), depois:

```bash
chmod +x OLYMPUS-*.AppImage
./OLYMPUS-*.AppImage
```

Autoriza os providers dentro do OpenCode uma vez (o OLYMPUS não tem campo de API key): `olympus opencode` → `/connect` → OpenCode Go (plano) ou OpenCode Zen (pay-as-you-go). O caminho de custo zero é **Local** — Ollama, LM Studio, vLLM, llama.cpp ou qualquer endpoint compatível com OpenAI ([LOCAL-LLM.md](LOCAL-LLM.md)).

## Ecrãs

Um ecrã limpo da app OLYMPUS em execução: o cérebro e o chat, sem mockups.

<div align="center">

<a href="screenshots/olympus.png"><img src="screenshots/olympus.png" width="100%" alt="OLYMPUS — o atlas do cérebro e o chat do Apolo" /></a>

<sub>**OLYMPUS** · o cérebro 3D à esquerda, o chat do Apolo à direita.</sub>

</div>

<p align="center"><img src="public/diagrams/screens-pt-BR.svg" alt="o atlas do cérebro e o chat do Apolo" width="100%"></p>

## O que é o OLYMPUS?

OLYMPUS é um workspace multi-agente de IA construído sobre o OpenCode, empacotado como app desktop Electron autónoma. **Apolo** é o único deus que fala contigo; planeia o DAG e entrega a execução ao **Atlas** e aos deuses especialistas. A campanha corre como hops pequenos no disco — as sessões são lanes, o disco carrega a campanha — por isso reiniciar a app, uma falha do provider ou fechar a janela não apaga o trabalho.

O cérebro aprende com os hops concluídos: os instintos empíricos ganham amostras e confiança, e o gate só faz short-circuit quando ambas as tags específicas coincidem.

## Economia — para onde vai o dinheiro

<img src="public/diagrams/economy-flow.svg" alt="Fluxo da economia: prompt → plano → hop → modelo → cache/short-circuit → custo" width="100%">

A história de 30 dias nesta máquina são três números e uma recusa:

- **$40** — a subscrição;
- **$190** — o valor de IA/modelos reportado pelo utilizador (referência de mercado/lista);
- **~$113–125** — o list value do ledger do OLYMPUS para o mês medido.

A diferença não é um cupão de desconto: são cache hits, routing para a lane certa, workhorses baratos para volume, trabalho free/local e hops pequenos que nunca reenviam todo o contexto. Os rótulos são estritos: **step cost** é o campo por passo do provider, **list value** é o preço do catálogo público, e **a fatura é desconhecida** — a UI nunca os soma num total falso.

## Última versão

**v0.1.26 — Estratégias por projeto, pause real e tiers GO request-aware.** Cada projeto tem a sua estratégia (`project-strategies.json`): AIME e 7badger correm de forma independente, e Settings, statusbar, Partenon e a entrevista do Apolo seguem a aba ativa. O pause mata o grupo de processos do walker e o lock da lane; o warden do Atlas recusa reiniciar uma lane pausada até Resume. Budget/Balanced ficam em lanes de alto request (Hy4 Flash 60.700; DeepSeek V4.1 Flash 43.300; MiMo-Flash 30.100; GLM-5.3-Flash 6.320; GPT-6 Luna 4.230); Kimi K3.1 Pro saiu do Quality após 13,6% do cap mensal. Qwen3.8 Flash ganha os benchmarks de frontend, mas o OpenCode 2.4.5 devolve 401 na rota Go Anthropic; GLM-5.3-Flash é a lane de frontend funcional. DeepSeek V4 Pro tem 1.040 req/5h; V4.1 Flash continua o default de planner/backend. A entrevista recalcula por hop/walk e recomenda Budget/Balanced; o default global é Budget. Runtime 72/72; hygiene 9/9.

## Arquitetura num relance

![OLYMPUS architecture](public/diagrams/architecture.svg)

Dez deuses planeiam, despacham e executam através do **Symphony**; uma espinha determinística percorre hops pequenos com artefactos no disco; o vault carrega o cérebro. O mesmo servidor Next serve o desktop e o telefone. Aprofunda: [ARCHITECTURE.md](ARCHITECTURE.md).

## Como corre um walk

![The hop runtime](public/diagrams/hop-runtime.svg)

Um plano torna-se um DAG, o DAG é equilibrado (máx. 40% por deus), o walker corre no máximo três hops, o transporte prefere warm e recorre a spawn, e **a verificação decide** — nunca a afirmação do modelo. Orçamentos: campanha de 60 minutos, hop de 30 minutos, 14 tool calls, 16k tokens de output. Um park nomeia a causa e retoma do disco.

## OLYMPUS — uma chamada, de ponta a ponta

<img src="public/diagrams/core-flow-pt-BR.svg" alt="OLYMPUS — uma chamada, de ponta a ponta" width="100%">

## Economia de tokens

O contexto é comprimido e citado; o ledger separa **step cost**, **list value** e a **fatura** (desconhecida no GO — nunca inventada); o cache hit é medido, não adivinhado. Lê [TOKEN-ECONOMY.md](TOKEN-ECONOMY.md).

## Testes e evidência

![Evidence](public/diagrams/testing.svg)

**72 PASS / 0 FAIL / 0 declared skip** em 72 suites é o gate estável v0.1.17 (37 públicas num clone limpo; as suites locais precisam da app/vault ao vivo). O gate anterior v0.1.2 era 57/57. `npm run hygiene -- --battery` corre os nove gates (typescript, lint, docs, i18n, strategy-sync, privacy, suite-manifest, audit-high, extension-audit). A certificação determinística de 100 hops passou (100/100, p50/p95 189/225 ms); o soak de 8 horas **não é reivindicado**. A economia da campanha é medida por `npm run cost:audit` (tokens/hop, cache hit, list value, fatura desconhecida) e a documentação é verificada por `npm run docs:check`. Lê [TESTING.md](TESTING.md) e [HYGIENE.md](HYGIENE.md).

## Responsivo por design

Telefone, tablet, desktop e TV são uma só máquina. `/m` é a superfície premium para telefone; a shell desktop é redimensionável; a status bar colapsa; o performance mode é um interruptor para hardware fraco. Os breakpoints, regras e a fila vivem em [RESPONSIVE.md](RESPONSIVE.md).

## Idiomas — o OLYMPUS é global

![Languages](public/diagrams/languages.svg)

O seletor em Settings aplica-se instantaneamente à chrome da app, ao terminal, à build queue, aos projetos, ao catálogo de referências, ao Pattern Studio e às respostas dos deuses. O chat leva o idioma ao modelo; as vozes são escolhidas a partir do mesmo idioma. O árabe é RTL de primeira classe, com o core desktop traduzido 332/332.

| | | | | | | | |
|---|---|---|---|---|---|---|---|
| **English** | **Português** | **Español** | **Français** | **Deutsch** | **日本語** | **中文** | **العربية** |

Os nomes e domínios dos deuses também se localizam — *Apolo, Atena, Hefesto, Perséfone* em Português; *Apollon, Athéna, Héphaïstos* em Français; *アポロン, アテナ* em 日本語. Chaves em falta caem para inglês, por isso um dicionário parcial nunca renderiza em branco. A tabela completa e os locales de fala vivem em [LANGUAGES.md](LANGUAGES.md).

## Companheiro móvel — o walk sai da mesa

![Mobile companion](public/diagrams/mobile.svg)

**v0.0.71.** O telefone abre `/m` — um ecrã, voice first: o anel de plasma enche a vista, **mantém o mic no centro**, fala, solta; o STT do servidor transcreve e o pedido vai para o Apolo na lane do projeto ativo. A fila de deuses abaixo do anel escolhe a voz/persona; a folha de detalhes tem a campanha, o projeto, o preview ao vivo, git, custo, tema e idioma. O botão criativo abre `/m/studio`: a superfície criativa do desktop, responsiva de 320 px a tablet, com o progresso por deus, o feed de desenvolvimento, a fila de prompts e o mesmo anel. O emparelhamento é um QR na status bar; o token viaja no fragmento do URL, nunca numa query string. Fora de casa, **start remote tunnel** dá um link HTTPS Cloudflare para o telefone (para quando terminares); o tema segue o PC nos dois sentidos e o campo de partículas criativo acompanha. A mudança para LAN mode é explícita e diz que requer reinício. Roda o token para revogar todos os telefones emparelhados.

O preview é agora uma resposta do SERVIDOR, não um palpite do cliente. `GET /api/olympus/projects/preview?slug=` sonda a porta e devolve o URL alcançável: o IPv4 LAN do desktop na mesma Wi-Fi, ou um túnel HTTPS `cloudflared` por porta quando estás fora (o antigo `http://<location.hostname>:<port>` nunca funcionaria pelo túnel — host errado, mixed content). Inicia/para o dev server e o túnel pelo telefone. O telefone fala a língua do desktop (lê a escolha partilhada e nunca a sobrescreve), e `/m/studio` é a superfície de criatividade: as mesmas partículas, orbe e voz por deus, empilhadas para uma mão. Cada deus mantém o epíteto e tom grego (Phoebus, o Luminoso; Kore dos Dois Mundos; o Previsor) nas oito línguas.

Lê [MOBILE.md](MOBILE.md) para o modelo de segurança e os limites honestos.

**Talent Studio** é uma rota de primeira classe (`/talent`) e um botão na status bar: o símbolo animado do deus, dez chips de setor, cinco pontos de temperatura, velocidade, orçamento de output e qualidade — guardados, exportáveis e no prompt de build.

## Modo criativo — progresso que podes questionar

![Creative mode](public/diagrams/creative.svg)

O ecrã de criatividade (desktop e telefone) é a mesma superfície: o feed de desenvolvimento ao vivo, a barra de progresso (concluídos ÷ o **plano atual** — um novo prompt pode baixá-la porque o plano cresceu), uma barra por deus, o cristal de build, a fila de prompts e o anel de plasma. **Mantém o mic dentro do anel**, fala, solta: o STT do servidor transcreve e o pedido vai para o Apolo na lane do projeto. Toca na barra de um deus e esse deus explica o número, em voz alta, no teu idioma. O telefone espelha os switches de deus e voz do desktop.

**O loader é o logo do tema.** Uma esfera de estrelas deriva em torno do pico; a luz preenche-a enquanto a app arranca. O mesmo componente no PC e no telefone, 60 FPS, estático em stable mode.

![The stardrift loader](public/diagrams/loader.svg)

**As notificações seguem a tua paleta.** Quando a app está visível, o toast é temático (acento do tipo + o teu bg/panel/text); quando está escondida, o SO é dono da notificação e segue o tema do sistema — dito, não escondido.

![Themed notifications](public/diagrams/notifications.svg)

## Temas — dezoito famílias e um laboratório de paletas

Cada tema repinta a app, o terminal, o cérebro, o loader, a tray, o ícone do sistema e as scrollbars. A galeria completa vive em [screenshots/THEMES.md](screenshots/THEMES.md); clica num cartão para abrir.

| | | |
|---|---|---|
| [<img src="screenshots/themes/olympus.svg" width="360" alt="Olympus" />](screenshots/themes/olympus.svg) | [<img src="screenshots/themes/obsidian.svg" width="360" alt="Obsidian" />](screenshots/themes/obsidian.svg) | [<img src="screenshots/themes/ember.svg" width="360" alt="Ember" />](screenshots/themes/ember.svg) |
| [<img src="screenshots/themes/violet.svg" width="360" alt="Violet" />](screenshots/themes/violet.svg) | [<img src="screenshots/themes/forest.svg" width="360" alt="Forest" />](screenshots/themes/forest.svg) | [<img src="screenshots/themes/ice.svg" width="360" alt="Ice" />](screenshots/themes/ice.svg) |
| [<img src="screenshots/themes/parchment.svg" width="360" alt="Parchment" />](screenshots/themes/parchment.svg) | [<img src="screenshots/themes/eclipse.svg" width="360" alt="Eclipse" />](screenshots/themes/eclipse.svg) | [<img src="screenshots/themes/mist.svg" width="360" alt="Mist" />](screenshots/themes/mist.svg) |
| [<img src="screenshots/themes/blossom.svg" width="360" alt="Blossom" />](screenshots/themes/blossom.svg) | [<img src="screenshots/themes/sand.svg" width="360" alt="Sand" />](screenshots/themes/sand.svg) | [<img src="screenshots/themes/mint.svg" width="360" alt="Mint" />](screenshots/themes/mint.svg) |
| [<img src="screenshots/themes/vampire.svg" width="360" alt="Vampire" />](screenshots/themes/vampire.svg) | [<img src="screenshots/themes/celestial.svg" width="360" alt="Celestial" />](screenshots/themes/celestial.svg) | [<img src="screenshots/themes/abyss.svg" width="360" alt="Abyss" />](screenshots/themes/abyss.svg) |
| [<img src="screenshots/themes/rosewood.svg" width="360" alt="Rosewood" />](screenshots/themes/rosewood.svg) | [<img src="screenshots/themes/ivory.svg" width="360" alt="Ivory" />](screenshots/themes/ivory.svg) | [<img src="screenshots/themes/paper.svg" width="360" alt="Paper" />](screenshots/themes/paper.svg) |

Para além dos presets, o **palette lab** gera as 14 cores de uma família a partir de um matiz + harmonia, com pisos de contraste (texto ≥ 7:1, dim ≥ 4.5:1, acento ≥ 3:1). Aplica-o e todas as superfícies seguem — incluindo o ícone do SO.

## Voz — os deuses falam e ouvem

**Eles falam.** A lane gratuita e open-source [`edge-tts`](https://github.com/rany2/edge-tts) dá a cada um dos dez deuses uma voz neural distinta e calma no idioma selecionado — sem API key. Apolo é caloroso e medido, Hefesto é profundo e lento, Hermes é rápido e leve. O orbe do Pattern Studio é uma esfera de plasma orgânica que expande enquanto o deus fala, tingida pelo deus ativo; o terminal diz a resposta final uma vez por run.

**Eles ouvem.** Escolhe qualquer entrada de áudio na tua máquina no studio, prime o mic e fala. O clipe é transcrito localmente por [`faster-whisper`](https://github.com/SYSTRAN/faster-whisper) (Whisper base via ffmpeg → 16 kHz PCM), e a transcrição é enviada como a tua pergunta. O deus responde em persona e diz a resposta. **Nenhum áudio sai da máquina** para STT.

A voz responde **apenas ao que perguntas** — não narra o walk. Se a lane neural faltar, a app cai para a voz do browser e diz isso; `GET /api/olympus/voice/status` reporta o estado honesto de TTS, STT e ffmpeg.

**Requisitos:** `pip install --user --break-system-packages edge-tts faster-whisper` e `ffmpeg` no PATH. A primeira transcrição descarrega o modelo Whisper base (~74 MB); fica em cache do faster-whisper.

## Funcionalidades-chave

![Key features](public/diagrams/features.svg)

| Funcionalidade | O que faz |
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

## O Panteão

![The pantheon](public/diagrams/pantheon.svg)

| Deus | Domínio | Modelo (go-balanced) |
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

A tabela acima é o roster **go-balanced** (o default). DeepSeek V4.1 Flash (a linha 1017) é a lane preferida nas estratégias GO; DeepSeek V4 Pro está retirado; o planner anda em DeepSeek V4.1 Flash em todas as estratégias GO; a antiga regra do planner GLM-5.3 está retirada.

## Arquitetura (breve)

![The three layers](public/diagrams/architecture-brief.svg)

## Estratégias

![Strategies](public/diagrams/strategies.svg)

**Quatro tiers GO plan-aware.** Cada tier declara um mapa GO e um mapa **GO Plus** mais forte; `apply-strategy.js` lê `~/.olympus/go-plan.json` e escreve o certo. `go-max-quality` continua um alias legado escondido.

| Tier | Mapa GO | Mapa GO Plus |
|------|--------|-------------|
| `go-ultra` | Apollo DeepSeek V4.1 Flash · Atlas Hy3 · Kimi K3.1 Pro (backend/frontend/security) · Hy4 Preview (QA) · MiMo V2.6 Pro (integrations) · GPT-5.6 Luna (data/DevOps) · Callimachus DeepSeek | the same top roster |
| `go-quality` | Apollo DeepSeek · Atlas Hy3 · Kimi K3.1 Pro (backend/security) · DeepSeek (frontend/QA/DB/vault) · MiMo Flash (integrations/DevOps) | Kimi on frontend too · Hy4 Preview QA · MiMo Pro integrations · GPT-5.6 Luna data/DevOps |
| `go-balanced` (default) | Apollo DeepSeek · Atlas Hy3 · DeepSeek specialists · MiMo Flash on the volume gods | Kimi backend/security · Hy4 Preview QA · MiMo Pro integrations · GPT-5.6 Luna DevOps |
| `go-budget` | Apollo DeepSeek · Atlas Hy3 · DeepSeek specialists · MiMo Flash on volume + vault | MiMo Pro on the volume gods · MiMo Flash on the vault |

**ZEN é PAYG com tetos explícitos.** `zen-max-quality`, `zen-balanced` e `zen-budget` declaram tetos de **USD + tokens** por 5h/semana/mês ($400 / $150 / $50 por mês, com tetos de tokens correspondentes). O travão de gasto junta o teto da estratégia ao `cost-caps.json` e aos caps de ambiente; o valor mais estrito vence. Estes são tetos, não faturas.

**Estratégias custom são editáveis.** Cria, edita, duplica e apaga em Settings; sem limite fixo de quantidade; caps mensais opcionais de USD/tokens; cada modelo é validado contra os providers realmente registados no OpenCode. O Builder começa na estratégia **atual**, por isso um simples Start nunca troca a config viva por acidente.

**Local corre no teu hardware.** O OLYMPUS sonda Ollama `:11434`, LM Studio `:1234`, vLLM `:8000`, llama.cpp `:8080` ou qualquer endpoint compatível com OpenAI; o apply recusa com a tabela de probe quando nada responde. Requisitos: tool calling + ≥32k de contexto; vê [LOCAL-LLM.md](LOCAL-LLM.md).

**Verdade das lanes (v0.1.24).** O OpenCode **2.4.5** está pinado após o gate isolado. Um probe real de 1 token verificou DeepSeek V4.1 Flash, MiMo V2.6 Flash/Pro, Hy3, Kimi K3/K3.1 Pro, GLM-5.3-Flash, GPT-6/5.6 Luna e Hy4 Preview. **O Gemini 4 Argon devolve HTTP 404 no provider**; qwen3.8-flash/max, qwen3.7-plus e minimax-m3 respondem “requires an API key” — nenhum recebe um papel. O cartão em Settings mostra o plano ativo e o mapa que vai correr; a tabela de Custos lê o modelo realmente aplicado no `opencode.json`.

Vê [MODEL-STRATEGIES.md](MODEL-STRATEGIES.md) para a matriz completa por deus, os caps e o Strategy Builder.

## Desinstalar

Seguro para o vault — nunca apaga o teu vault ou pasta de projeto sem confirmação.

```bash
bash scripts/install/uninstall.sh
```

## Documentação

| Documento | Descrição |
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

## Licença — AGPL-3.0-or-later

O OLYMPUS está licenciado sob a [GNU Affero General Public License v3 ou posterior](LICENSE). É uma licença copyleft forte que garante:

- Livre para usar, modificar, distribuir e alojar (pessoal, comercial, SaaS — qualquer propósito).
- **O uso em rede obriga à divulgação do código-fonte** — se modificares o OLYMPUS e o expuseres a utilizadores por rede, DEVES oferecer-lhes o código-fonte da tua versão modificada (AGPL-3.0 §13).
- **Trabalhos derivados também devem ser AGPL-3.0-or-later.** Não podes relicenciar o OLYMPUS sob uma licença proprietária ou permissiva.

Código vendorizado (ECC, OpenDesign, superpowers, caveman, impeccable, context-cache, go-cache recipe) mantém a licença upstream (MIT ou Apache-2.0). Vê [CREDITS.md](CREDITS.md).

### Contribuir

Todos os contribuidores devem aceitar o [Contributor License Agreement (CLA)](CLA.md) antes de o pull request poder ser merged. O CLA é gerido automaticamente pelo [CLA Assistant 2.0](https://cla-assistant.io/) — da primeira vez que abres um PR, o bot publica um comentário com um link de aceitação de um clique.

## Suporte

- **Issues:** [github.com/texugo7badger/olympus/issues](https://github.com/texugo7badger/olympus/issues)
- **Discussões:** [github.com/texugo7badger/olympus/discussions](https://github.com/texugo7badger/olympus/discussions)

<div align="center">

  <h3>Apoia o dev</h3>

  <table>
    <tr>
      <td><a href="https://ko-fi.com/G4H521S5GK"><img src="public/diagrams/support-kofi.svg" height="64" alt="Buy me a coffee at ko-fi.com/texugo7badger" /></a></td>
      <td width="16"></td>
      <td><a href="https://livepix.gg/texugo7badger"><img src="public/diagrams/support-pix.svg" height="64" alt="Doe via PIX at livepix.gg/texugo7badger" /></a></td>
    </tr>
  </table>

  <sub>Feito por <a href="https://github.com/texugo7badger">@texugo7badger</a></sub>

</div>

<sub>OLYMPUS v0.1.26 · Este README está completo em português; o README inglês (`README.md`) é a referência canónica.</sub>
