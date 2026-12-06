# OLYMPUS — 低成本。高品质。需要时本地运行。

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

<sub>OLYMPUS v0.1.25 · README.zh.md</sub>

> ****项目标签：** 每个项目挂载一个终端，各自拥有独立的 OpenCode 会话、记录与队列；标签持久化，Alt+1…9 切换，后台运行继续流式输出。项目标识始终是文件夹名（`aime`，不是 “AIME” 别名），万神殿的 Atlas 头部跟随浅色主题。 **v0.1.25 — 优化、Brain v2 与 i18n 长尾。** 万神殿与手机现在显示 Atlas 的**实际**模型，来源为当前策略 + Smart Burn（不再是硬编码的 HY3）；Settings/Provider Settings 展示策略、模型来源与 Atlas 通道。Burn **高质量规划、低成本执行**：新的 5 小时周期以 daily/top 通道开启，仅在 5 小时/每周窗口填满时降级；Apollo 与 Atlas 保留规划通道。**优化：** 持久化的 hop 变体开关（`standard`/`low`；实测 B5 探针减少约 83% 思考 token）在下一个 hop 边界生效，`OLYMPUS_HOP_VARIANT` 仍然优先。**Brain v2：** 确定性、无需模型的评分卡（`npm run brain:v2`、`reports/brain-v2.json`）：**218 活跃 · 187 项目 · 0 快速 · 51 知识 · 约 95k 上下文 token · 置信度均值 0.669 · retrieval P@5 73% / MRR 0.733**，并在 Settings 展示。**i18n：** Craft、MCP、参考、Logs、Live Preview、Vault、Benchmarks、画框、任务表、Patch notes 界面、万神殿/状态/Settings/通知/provider settings，共**八种语言**。诚实限制：Patch notes 的发布条目仍为英文源数据。Runtime **60/60**。**

## 快速开始

**从干净克隆到桌面应用，只需五条命令。**

```bash
git clone https://github.com/texugo7badger/olympus.git
cd olympus
npm install
npm run build:app
npm start
```

<p align="center"><img src="public/diagrams/guide-zh.svg" alt="OLYMPUS 快速开始指南" width="100%"></p>

`npm start` 会在独立桌面窗口中打开 OLYMPUS。第一条终端消息启动 warm 会话；之后每条消息复用同一上下文。

**更喜欢 AppImage？** 从 [Releases](https://github.com/texugo7badger/olympus/releases) 下载最新的 `OLYMPUS-*.AppImage`，然后：

```bash
chmod +x OLYMPUS-*.AppImage
./OLYMPUS-*.AppImage
```

在 OpenCode 内授权一次提供商（OLYMPUS 没有 API key 输入框）：`olympus opencode` → `/connect` → OpenCode Go（套餐）或 OpenCode Zen（按量付费）。零成本路径是 **Local** — Ollama、LM Studio、vLLM、llama.cpp 或任何 OpenAI 兼容端点（[LOCAL-LLM.md](LOCAL-LLM.md)）。

## 界面

运行中的 OLYMPUS 应用的真实截图：大脑与聊天，没有 mockup。

<div align="center">

<a href="screenshots/olympus.png"><img src="screenshots/olympus.png" width="100%" alt="OLYMPUS — 大脑图谱与 Apollo 聊天" /></a>

<sub>**OLYMPUS** · 左侧 3D 大脑，右侧 Apollo 聊天。</sub>

</div>

<p align="center"><img src="public/diagrams/screens-zh.svg" alt="大脑图谱与 Apollo 聊天" width="100%"></p>

## 什么是 OLYMPUS？

OLYMPUS 是构建在 OpenCode 上的多智能体 AI 工作区，打包为独立 Electron 桌面应用。**Apollo** 是唯一与你对话的神；他规划 DAG，并将执行交给 **Atlas** 和专家神。活动以磁盘上的小 hop 运行 — 会话是 lane，磁盘承载活动 — 因此重启应用、提供商故障或关闭窗口都不会抹掉工作。

大脑从完成的 hop 中学习：经验本能积累样本和置信度，只有当两个特定标签都匹配时，门控才会短路。

## 经济 — 钱花在哪里

<img src="public/diagrams/economy-flow.svg" alt="经济流程：提示 → 计划 → hop → 模型 → 缓存/短路 → 成本" width="100%">

这台机器 30 天的故事是三个数字和一次拒绝：

- **$40** — 订阅费；
- **$190** — 用户报告的 AI/模型价值（市场/标价参考）；
- **~$113–125** — 实测月份 OLYMPUS 账本的 list value。

差额不是折扣券：它来自缓存命中、路由到正确 lane、用于批量任务的廉价工作马、免费/本地工作，以及从不重发整个上下文的小 hop。标签严格：**step cost** 是提供商自己的每步字段，**list value** 是公开目录价格，**发票未知** — UI 绝不把它们加成假总额。

## 最新版本

**项目标签：** 每个项目挂载一个终端，各自拥有独立的 OpenCode 会话、记录与队列；标签持久化，Alt+1…9 切换，后台运行继续流式输出。项目标识始终是文件夹名（`aime`，不是 “AIME” 别名），万神殿的 Atlas 头部跟随浅色主题。 **v0.1.25 — 优化、Brain v2 与 i18n 长尾。** 万神殿与手机现在显示 Atlas 的**实际**模型，来源为当前策略 + Smart Burn（不再是硬编码的 HY3）；Settings/Provider Settings 展示策略、模型来源与 Atlas 通道。Burn **高质量规划、低成本执行**：新的 5 小时周期以 daily/top 通道开启，仅在 5 小时/每周窗口填满时降级；Apollo 与 Atlas 保留规划通道。**优化：** 持久化的 hop 变体开关（`standard`/`low`；实测 B5 探针减少约 83% 思考 token）在下一个 hop 边界生效，`OLYMPUS_HOP_VARIANT` 仍然优先。**Brain v2：** 确定性、无需模型的评分卡（`npm run brain:v2`、`reports/brain-v2.json`）：**218 活跃 · 187 项目 · 0 快速 · 51 知识 · 约 95k 上下文 token · 置信度均值 0.669 · retrieval P@5 73% / MRR 0.733**，并在 Settings 展示。**i18n：** Craft、MCP、参考、Logs、Live Preview、Vault、Benchmarks、画框、任务表、Patch notes 界面、万神殿/状态/Settings/通知/provider settings，共**八种语言**。诚实限制：Patch notes 的发布条目仍为英文源数据。Runtime **60/60**。

## 架构一览

![OLYMPUS architecture](public/diagrams/architecture.svg)

十位神通过 **Symphony** 规划、调度和执行；确定性脊柱在磁盘上携带产物走小 hop；vault 承载大脑。同一个 Next 服务器同时服务桌面和手机。深入阅读：[ARCHITECTURE.md](ARCHITECTURE.md)。

## walk 如何运行

![The hop runtime](public/diagrams/hop-runtime.svg)

计划变成 DAG，DAG 被平衡（每位神最多 40%），walker 最多运行三个 hop，传输优先 warm 并回退到 spawn，**验证决定** — 绝不是模型的自述。预算：60 分钟活动、30 分钟 hop、14 次工具调用、16k 输出 token。park 会命名原因并从磁盘恢复。

## OLYMPUS — 一次调用，端到端

<img src="public/diagrams/core-flow-zh.svg" alt="OLYMPUS — 一次调用，端到端" width="100%">

## Token 经济

上下文被压缩并引用；账本区分 **step cost**、**list value** 和**发票**（GO 上未知 — 绝不编造）；缓存命中是测量的，不是猜的。阅读 [TOKEN-ECONOMY.md](TOKEN-ECONOMY.md)。

## 测试与证据

![Evidence](public/diagrams/testing.svg)

72 个套件中 **72 PASS / 0 FAIL / 0 declared skip** 是 v0.1.17 稳定门（干净克隆中 37 个公开套件；本地套件需要运行中的应用/vault）。上一个 v0.1.2 门是 57/57。`npm run hygiene -- --battery` 运行九个门（typescript、lint、docs、i18n、strategy-sync、privacy、suite-manifest、audit-high、extension-audit）。100-hop 确定性认证通过（100/100，p50/p95 189/225 ms）；8 小时 soak **不予声称**。活动经济由 `npm run cost:audit` 测量（tokens/hop、cache hit、list value、发票未知），文档由 `npm run docs:check` 把关。阅读 [TESTING.md](TESTING.md) 和 [HYGIENE.md](HYGIENE.md)。

## 响应式设计

手机、平板、桌面和电视是一台机器。`/m` 是高级手机界面；桌面 shell 可调整大小；状态栏会折叠；performance mode 是低端硬件的单开关。断点、规则和队列在 [RESPONSIVE.md](RESPONSIVE.md)。

## 语言 — OLYMPUS 是全球的

![Languages](public/diagrams/languages.svg)

Settings 选择器立即应用于应用外壳、终端、构建队列、项目、参考目录、Pattern Studio 和神的回复。聊天将语言带给模型；声音从同一语言中选择。阿拉伯语是头等 RTL，桌面核心已翻译 332/332。

| | | | | | | | |
|---|---|---|---|---|---|---|---|
| **English** | **Português** | **Español** | **Français** | **Deutsch** | **日本語** | **中文** | **العربية** |

神的名字和领域也会本地化 — Português 中的 *Apolo, Atena, Hefesto, Perséfone*；Français 中的 *Apollon, Athéna, Héphaïstos*；日本語中的 *アポロン, アテナ*。缺失键回退到英语，因此部分字典绝不会渲染空白。完整表格和语音区域在 [LANGUAGES.md](LANGUAGES.md)。

## 移动伴侣 — walk 离开桌面

![Mobile companion](public/diagrams/mobile.svg)

**v0.0.71。** 手机打开 `/m` — 单屏、语音优先：等离子环充满视野，**按住中央麦克风**，说话，松开；服务器 STT 转写，请求进入活动项目的 lane 交给 Apollo。环下方的神列选择声音/人格；详情表包含活动、项目、实时预览、git、成本、主题和语言。创意按钮打开 `/m/studio`：桌面创意界面，从 320 px 到平板响应式，包含每位神的进度、开发动态、提示队列和同一个环。配对是状态栏中的二维码；token 走 URL fragment，绝不走 query string。外出时，**start remote tunnel** 为手机提供 HTTPS Cloudflare 链接（用完停止）；主题双向跟随 PC，创意粒子场也随之移动。切换到 LAN 模式是显式的，并提示需要重启。轮换 token 可撤销所有已配对手机。

预览现在是**服务器**的回答，不是客户端猜测。`GET /api/olympus/projects/preview?slug=` 探测端口并返回可达 URL：同一 Wi-Fi 下桌面的 LAN IPv4，或外出时按端口的 HTTPS `cloudflared` 隧道（旧的 `http://<location.hostname>:<port>` 在隧道下永远不可用 — 主机错误、mixed content）。从手机启动/停止 dev server 和隧道。手机说桌面的语言（读取共享选择，绝不覆盖），`/m/studio` 是创意界面：同样的粒子、球体和每位神的声音，为单手堆叠。每位神在全部八种语言中保留希腊称号和语调（光明的 Phoebus、两界的 Kore、先见者）。

安全模型和诚实限制见 [MOBILE.md](MOBILE.md)。

**Talent Studio** 是一等路由（`/talent`）和状态栏按钮：神自己的动画符号、十个行业芯片、五个温度点、速度、输出预算和质量 — 可保存、可导出，并进入构建提示。

## 创意模式 — 可以质疑的进度

![Creative mode](public/diagrams/creative.svg)

创意屏幕（桌面和手机）是同一界面：实时开发动态、进度条（已完成 ÷ **当前计划** — 新提示可能因计划变大而降低它）、每位神一条进度条、构建晶体、提示队列和等离子环。**按住环内麦克风**，说话，松开：服务器 STT 转写，请求进入项目的 lane 交给 Apollo。点击某位神的进度条，该神会用你的语言大声解释数字。手机镜像桌面的神和声音开关。

**加载器是主题的标志。** 星球星体围绕峰顶漂移；启动时光线充满它。PC 和手机同一组件，60 FPS，stable mode 下静态。

![The stardrift loader](public/diagrams/loader.svg)

**通知跟随你的调色板。** 应用可见时，toast 是主题化的（类型强调色 + 你的 bg/panel/text）；隐藏时，操作系统拥有通知并跟随系统主题 — 明说，不隐藏。

![Themed notifications](public/diagrams/notifications.svg)

## 主题 — 十八个家族和一个调色板实验室

每个主题都会重绘应用、终端、大脑、加载器、托盘、系统图标和滚动条。完整画廊在 [screenshots/THEMES.md](screenshots/THEMES.md)；点击卡片打开。

| | | |
|---|---|---|
| [<img src="screenshots/themes/olympus.svg" width="360" alt="Olympus" />](screenshots/themes/olympus.svg) | [<img src="screenshots/themes/obsidian.svg" width="360" alt="Obsidian" />](screenshots/themes/obsidian.svg) | [<img src="screenshots/themes/ember.svg" width="360" alt="Ember" />](screenshots/themes/ember.svg) |
| [<img src="screenshots/themes/violet.svg" width="360" alt="Violet" />](screenshots/themes/violet.svg) | [<img src="screenshots/themes/forest.svg" width="360" alt="Forest" />](screenshots/themes/forest.svg) | [<img src="screenshots/themes/ice.svg" width="360" alt="Ice" />](screenshots/themes/ice.svg) |
| [<img src="screenshots/themes/parchment.svg" width="360" alt="Parchment" />](screenshots/themes/parchment.svg) | [<img src="screenshots/themes/eclipse.svg" width="360" alt="Eclipse" />](screenshots/themes/eclipse.svg) | [<img src="screenshots/themes/mist.svg" width="360" alt="Mist" />](screenshots/themes/mist.svg) |
| [<img src="screenshots/themes/blossom.svg" width="360" alt="Blossom" />](screenshots/themes/blossom.svg) | [<img src="screenshots/themes/sand.svg" width="360" alt="Sand" />](screenshots/themes/sand.svg) | [<img src="screenshots/themes/mint.svg" width="360" alt="Mint" />](screenshots/themes/mint.svg) |
| [<img src="screenshots/themes/vampire.svg" width="360" alt="Vampire" />](screenshots/themes/vampire.svg) | [<img src="screenshots/themes/celestial.svg" width="360" alt="Celestial" />](screenshots/themes/celestial.svg) | [<img src="screenshots/themes/abyss.svg" width="360" alt="Abyss" />](screenshots/themes/abyss.svg) |
| [<img src="screenshots/themes/rosewood.svg" width="360" alt="Rosewood" />](screenshots/themes/rosewood.svg) | [<img src="screenshots/themes/ivory.svg" width="360" alt="Ivory" />](screenshots/themes/ivory.svg) | [<img src="screenshots/themes/paper.svg" width="360" alt="Paper" />](screenshots/themes/paper.svg) |

除了预设，**palette lab** 从色相 + 和谐生成家族的 14 种颜色，并设置对比度下限（文本 ≥ 7:1、dim ≥ 4.5:1、强调色 ≥ 3:1）。应用后所有界面都会跟随 — 包括系统图标。

## 声音 — 神会说话，也会倾听

**他们会说话。** 免费开源的 [`edge-tts`](https://github.com/rany2/edge-tts) lane 为十位神各自提供所选语言中独特、平静的神经语音 — 无需 API key。Apollo 温暖而克制，Hephaestus 深沉而缓慢，Hermes 快速而轻盈。Pattern Studio 的球体是有机等离子球，在神说话时扩展，并被活动神染色；终端每次运行说一次最终回复。

**他们会倾听。** 在 studio 中选择机器上的任意音频输入，按下麦克风并说话。片段由 [`faster-whisper`](https://github.com/SYSTRAN/faster-whisper) 本地转写（Whisper base 经 ffmpeg → 16 kHz PCM），转写文本作为你的问题发送。神以人格回答并说出答案。STT **不会让音频离开机器**。

声音**只回答你问的** — 不叙述 walk。如果神经 lane 缺失，应用回退到浏览器语音并说明；`GET /api/olympus/voice/status` 报告 TTS、STT 和 ffmpeg 的诚实状态。

**要求：** `pip install --user --break-system-packages edge-tts faster-whisper` 和 PATH 中的 `ffmpeg`。首次转写会下载 Whisper base 模型（约 74 MB）；由 faster-whisper 缓存。

## 核心功能

![Key features](public/diagrams/features.svg)

| 功能 | 作用 |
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

## 万神殿

![The pantheon](public/diagrams/pantheon.svg)

| 神 | 领域 | 模型（go-balanced） |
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

上表是 **go-balanced** 阵容（默认）。DeepSeek V4.1 Flash（1017 线）是 GO 策略中的首选 lane；DeepSeek V4 Pro 已退役；规划者在所有 GO 策略中使用 DeepSeek V4.1 Flash；旧的 GLM-5.3 规划者规则已退役。

## 架构（简要）

![The three layers](public/diagrams/architecture-brief.svg)

## 策略

![Strategies](public/diagrams/strategies.svg)

**四个 plan-aware GO 档位。** 每个档位声明一个 GO 映射和一个更强的 **GO Plus** 映射；`apply-strategy.js` 读取 `~/.olympus/go-plan.json` 并写入正确的映射。`go-max-quality` 仍是隐藏的遗留别名。

| 档位 | GO 映射 | GO Plus 映射 |
|------|--------|-------------|
| `go-ultra` | Apollo DeepSeek V4.1 Flash · Atlas Hy3 · Kimi K3.1 Pro (backend/frontend/security) · Hy4 Preview (QA) · MiMo V2.6 Pro (integrations) · GPT-5.6 Luna (data/DevOps) · Callimachus DeepSeek | the same top roster |
| `go-quality` | Apollo DeepSeek · Atlas Hy3 · Kimi K3.1 Pro (backend/security) · DeepSeek (frontend/QA/DB/vault) · MiMo Flash (integrations/DevOps) | Kimi on frontend too · Hy4 Preview QA · MiMo Pro integrations · GPT-5.6 Luna data/DevOps |
| `go-balanced` (default) | Apollo DeepSeek · Atlas Hy3 · DeepSeek specialists · MiMo Flash on the volume gods | Kimi backend/security · Hy4 Preview QA · MiMo Pro integrations · GPT-5.6 Luna DevOps |
| `go-budget` | Apollo DeepSeek · Atlas Hy3 · DeepSeek specialists · MiMo Flash on volume + vault | MiMo Pro on the volume gods · MiMo Flash on the vault |

**ZEN 是按量付费，带有明确上限。** `zen-max-quality`、`zen-balanced` 和 `zen-budget` 声明 5 小时/周/月的 **USD + token 上限**（每月 $400 / $150 / $50，并有对应 token 上限）。支出刹车将策略上限与 `cost-caps.json` 和环境 caps 合并；更严格的值获胜。这些是上限，不是发票。

**自定义策略可编辑。** 在 Settings 中创建、编辑、复制和删除；没有固定数量限制；可选每月 USD/token 上限；每个模型都会针对 OpenCode 中实际注册的提供商验证。Builder 默认使用**当前**策略，因此简单的 Start 绝不会误切换实时配置。

**Local 在你的硬件上运行。** OLYMPUS 探测 Ollama `:11434`、LM Studio `:1234`、vLLM `:8000`、llama.cpp `:8080` 或任何 OpenAI 兼容端点；没有响应时，apply 会用 probe 表拒绝。要求：tool calling + ≥32k 上下文；见 [LOCAL-LLM.md](LOCAL-LLM.md)。

**Lane 真相（v0.1.24）。** OpenCode **2.4.5** 在隔离门后固定。真实 1-token probe 验证了 DeepSeek V4.1 Flash、MiMo V2.6 Flash/Pro、Hy3、Kimi K3/K3.1 Pro、GLM-5.3-Flash、GPT-6/5.6 Luna 和 Hy4 Preview。**Gemini 4 Argon 在提供商处返回 HTTP 404**；qwen3.8-flash/max、qwen3.7-plus 和 minimax-m3 回答“requires an API key” — 都没有分配角色。Settings 卡片显示活动套餐和将运行的映射；Cost 表读取 `opencode.json` 中实际应用的模型。

每位神的完整矩阵、caps 和 Strategy Builder 见 [MODEL-STRATEGIES.md](MODEL-STRATEGIES.md)。

## 卸载

Vault 安全 — 未经确认绝不删除你的 vault 或项目文件夹。

```bash
bash scripts/install/uninstall.sh
```

## 文档

| 文档 | 描述 |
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

## 许可证 — AGPL-3.0-or-later

OLYMPUS 采用 [GNU Affero General Public License v3 或更高版本](LICENSE)。这是强 copyleft 许可证，保证：

- 可自由使用、修改、分发和托管（个人、商业、SaaS — 任何目的）。
- **网络使用触发源码披露** — 如果你修改 OLYMPUS 并通过网络向用户提供，你必须向这些用户提供修改版的源代码（AGPL-3.0 §13）。
- **衍生作品也必须采用 AGPL-3.0-or-later。** 你不能将 OLYMPUS 重新许可为专有或许可性许可证。

供应商代码（ECC、OpenDesign、superpowers、caveman、impeccable、context-cache、go-cache recipe）保留其上游许可证（MIT 或 Apache-2.0）。见 [CREDITS.md](CREDITS.md)。

### 贡献

所有贡献者必须接受 [Contributor License Agreement (CLA)](CLA.md)，其 pull request 才能合并。CLA 由 [CLA Assistant 2.0](https://cla-assistant.io/) 自动管理 — 首次打开 PR 时，机器人会评论一个一键接受链接。

## 支持

- **Issues：** [github.com/texugo7badger/olympus/issues](https://github.com/texugo7badger/olympus/issues)
- **讨论：** [github.com/texugo7badger/olympus/discussions](https://github.com/texugo7badger/olympus/discussions)

<div align="center">

  <h3>支持开发者</h3>

  <table>
    <tr>
      <td><a href="https://ko-fi.com/G4H521S5GK"><img src="public/diagrams/support-kofi.svg" height="64" alt="Buy me a coffee at ko-fi.com/texugo7badger" /></a></td>
      <td width="16"></td>
      <td><a href="https://livepix.gg/texugo7badger"><img src="public/diagrams/support-pix.svg" height="64" alt="Doe via PIX at livepix.gg/texugo7badger" /></a></td>
    </tr>
  </table>

  <sub>由 <a href="https://github.com/texugo7badger">@texugo7badger</a> 制作</sub>

</div>

<sub>OLYMPUS v0.1.25 · 本 README 为完整中文版；英文 README（`README.md`）是规范参考。</sub>
