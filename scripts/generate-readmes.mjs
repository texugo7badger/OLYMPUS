#!/usr/bin/env node
/**
 * generate-readmes.mjs — v0.1.24: eight complete READMEs, one structure.
 *
 * The English README is canonical and hand-maintained. This script writes the
 * seven localized READMEs with the SAME section list, the same tables and the
 * same size, translating the prose from scripts/readme-i18n/<code>.json —
 * never a stub. It also writes the localized SVG "screens" and "quick start
 * guide" for all eight languages, each stamped with the current VERSION, plus
 * the language buttons and the economy flowchart.
 *
 * Usage: node scripts/generate-readmes.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf-8').trim();
const CORE = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts', 'core-flow-labels.json'), 'utf-8'));

const LANGS = [
  { code: 'en', native: 'English', file: 'README.md' },
  { code: 'pt-BR', native: 'Português', file: 'README.pt-BR.md' },
  { code: 'es', native: 'Español', file: 'README.es.md' },
  { code: 'fr', native: 'Français', file: 'README.fr.md' },
  { code: 'de', native: 'Deutsch', file: 'README.de.md' },
  { code: 'ja', native: '日本語', file: 'README.ja.md' },
  { code: 'zh', native: '中文', file: 'README.zh.md' },
  { code: 'ar', native: 'العربية', file: 'README.ar.md' },
];

const INSTALL = '```bash\ngit clone https://github.com/texugo7badger/olympus.git\ncd olympus\nnpm install\nnpm run build:app\nnpm start\n```';
const APPIMAGE = '```bash\nchmod +x OLYMPUS-*.AppImage\n./OLYMPUS-*.AppImage\n```';

const FEATURES_ROWS = `| **10 Gods** | Apollo (primary) + Atlas (orchestration) + 7 specialists + Callimachus (background vault curator). Each has a fixed domain and model. |
| **61 Demigods** | Unprefixed live specialists organized under \`.opencode/prompts/agents/demigods/<god>/\`; 61 never-used ids archived with a one-command restore. |
| **Symphony v1.0** | Latent God↔Demigod protocol. Every dispatch is a \`VibrationalSignature\` — no textual dispatch path. The old 70–90% transport claim was **refuted in CAL-1**; the protocol is real, the saving is measured per campaign. |
| **VaultBrain v3.0** | Self-curating brain at \`~/OLYMPUS-VAULT/05_Auto_Learning/\`. Seed + empirical + archive instincts, cross-god patterns, 7-stage maintenance loop. |
| **Cascading Compression** | 5 layers, wired. The percentages were **design math**, not measured; the measured economy today is the hop shape + an 89.7% cache hit (\`npm run cost:audit\`). |
| **Hot/Warm/Cold Tiers** | Loads mastered + stack-relevant skills. \`[DESIGN]\` — no A/B measurement yet; the instinct gate measured **0 short-circuits in 4,754 evaluations** and is retired (\`GATE.md\`). |
| **3D Brain Atlas** | Three.js / Canvas2D visualization of gods, instincts, knowledge, and Symphony vibrations. Brain view shows only Gods / Instincts / Knowledge (Skills, Evolved, and Projects removed for focus). Scope filters (Global / Stack / Project / Cross-stack) narrow the view. |
| **Editor Bridge** | No built-in code editor — OLYMPUS launches your preferred IDE (Zed, VSCode, VSCodium, Cursor) on the active project and shares the live terminal via a token-gated WebSocket bridge. Use \`olympus terminal\` in any editor to attach. See [EDITORS.md](EDITORS.md). |
| **Native Terminal** | Built-in \`node-pty\`/\`xterm.js\` terminal — shared live with your IDE via the Terminal Bridge (port 3740). |
| **Warm Session** | One persistent \`opencode serve\` per app run — the first terminal message cold-starts it, every following message reuses the running server + session (no cold start, context retained). Applies to all strategies. |
| **Vault Backup** | Auto-commit (every 5 min) + manual push to a private GitHub repo via \`isomorphic-git\`. |`;

const PANTHEON_ROWS = `| **Apollo** | Planning & architecture | DeepSeek V4.1 Flash (1M ctx / 384k out) |
| **Atlas** | Orchestration & execution | Hy4 Flash |
| **Artemis** | Security / auditing | DeepSeek V4.1 Flash |
| **Athena** | Frontend / design | GLM-5.3-Flash |
| **Dionysus** | QA / testing | MiMo-V2.6-Flash |
| **Hephaestus** | Backend / infrastructure | DeepSeek V4.1 Flash |
| **Hermes** | Integrations / APIs / MCPs | MiMo-V2.6-Flash |
| **Persephone** | Database / persistence | DeepSeek V4.1 Flash |
| **Prometheus** | DevOps / CI-CD / deploy | MiMo-V2.6-Flash |
| **Callimachus** | Background vault curator | Hy4 Flash |`;

const STRATEGY_ROWS = `| \`go-eco\` (default) | Apollo DeepSeek V4.1 Flash · Atlas Hy4 Flash · Athena GLM-5.3-Flash · DeepSeek backend/security/DB · MiMo Flash QA/integrations/DevOps · Callimachus Hy4 Flash | the same Eco roster |
| \`go-budget\` | Apollo DeepSeek · Atlas Hy4 Flash · Athena GLM-5.3-Flash · DeepSeek specialists · MiMo Flash volume · Callimachus GLM-5.3-Flash | the same budget roster |
| \`go-balanced\` | Apollo DeepSeek · Atlas Hy4 Flash · Athena GLM-5.3-Flash · DeepSeek specialists · Dionysus Hy4 Flash · MiMo Flash integrations/DevOps | GPT-6 Luna data/DevOps |
| \`go-quality\` | Apollo DeepSeek · Atlas Hy4 · DeepSeek backend/security · GLM-5.3-Flash frontend · Hy4 Preview QA · MiMo Pro integrations · GPT-6 Luna data/DevOps | the same quality roster |
| \`go-ultra\` | Apollo DeepSeek V4.1 Flash · Atlas Hy3 · Kimi K3.1 Pro backend/frontend/security · Hy4 Preview QA · MiMo Pro integrations · GPT-5.6 Luna data/DevOps · Callimachus DeepSeek | the same top roster |`;

const DOCS_ROWS = `| [AGENTS.md](AGENTS.md) | The 10 gods, 61 demigods, dispatch protocol, instinct system, Symphony |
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
| [CLA.md](CLA.md) | Contributor License Agreement (required for all PRs) |`;

const THEMES_GRID = `| | | |
|---|---|---|
| [<img src="screenshots/themes/olympus.svg" width="360" alt="Olympus" />](screenshots/themes/olympus.svg) | [<img src="screenshots/themes/obsidian.svg" width="360" alt="Obsidian" />](screenshots/themes/obsidian.svg) | [<img src="screenshots/themes/ember.svg" width="360" alt="Ember" />](screenshots/themes/ember.svg) |
| [<img src="screenshots/themes/violet.svg" width="360" alt="Violet" />](screenshots/themes/violet.svg) | [<img src="screenshots/themes/forest.svg" width="360" alt="Forest" />](screenshots/themes/forest.svg) | [<img src="screenshots/themes/ice.svg" width="360" alt="Ice" />](screenshots/themes/ice.svg) |
| [<img src="screenshots/themes/parchment.svg" width="360" alt="Parchment" />](screenshots/themes/parchment.svg) | [<img src="screenshots/themes/eclipse.svg" width="360" alt="Eclipse" />](screenshots/themes/eclipse.svg) | [<img src="screenshots/themes/mist.svg" width="360" alt="Mist" />](screenshots/themes/mist.svg) |
| [<img src="screenshots/themes/blossom.svg" width="360" alt="Blossom" />](screenshots/themes/blossom.svg) | [<img src="screenshots/themes/sand.svg" width="360" alt="Sand" />](screenshots/themes/sand.svg) | [<img src="screenshots/themes/mint.svg" width="360" alt="Mint" />](screenshots/themes/mint.svg) |
| [<img src="screenshots/themes/vampire.svg" width="360" alt="Vampire" />](screenshots/themes/vampire.svg) | [<img src="screenshots/themes/celestial.svg" width="360" alt="Celestial" />](screenshots/themes/celestial.svg) | [<img src="screenshots/themes/abyss.svg" width="360" alt="Abyss" />](screenshots/themes/abyss.svg) |
| [<img src="screenshots/themes/rosewood.svg" width="360" alt="Rosewood" />](screenshots/themes/rosewood.svg) | [<img src="screenshots/themes/ivory.svg" width="360" alt="Ivory" />](screenshots/themes/ivory.svg) | [<img src="screenshots/themes/paper.svg" width="360" alt="Paper" />](screenshots/themes/paper.svg) |`;

const SWITCHER = LANGS.map((l) =>
  `<a href="${l.file}"><img src="public/diagrams/lang-${l.code}.svg" alt="${l.native}" height="26"></a>`,
).join('\n  ');

const SVG_LABELS = {
  en: {
    guideTitle: 'QUICK START', guideSub: 'from a clean clone to the first walk',
    steps: ['1 CLONE', '2 BUILD', '3 CONNECT', '4 STRATEGY', '5 ASK APOLLO'],
    screensTitle: 'SCREENS', screensSub: 'multi-project tabs · per-project cost · one Apollo terminal',
    panes: ['PROJECT TABS + BRAIN', 'APOLLO CHAT · TAB-SCOPED', 'COST + LANES'],
    paneSub: ['aime · 7badger · mirante · subalchemy', 'routing pinned to the project', 'per-project spend · idle lane sleep'],
  },
  'pt-BR': {
    guideTitle: 'INÍCIO RÁPIDO', guideSub: 'de um clone limpo ao primeiro walk',
    steps: ['1 CLONE', '2 BUILD', '3 CONECTA', '4 ESTRATÉGIA', '5 PERGUNTA AO APOLO'],
    screensTitle: 'ECRÃS', screensSub: 'abas multiprojeto · custo por projeto · um terminal Apollo',
    panes: ['ABAS + CÉREBRO', 'CHAT DO APOLO · POR ABA', 'CUSTO + LANES'],
    paneSub: ['aime · 7badger · mirante · subalchemy', 'encaminhamento fixo ao projeto', 'gasto por projeto · lane dorme'],
  },
  es: {
    guideTitle: 'INICIO RÁPIDO', guideSub: 'de un clon limpio al primer walk',
    steps: ['1 CLONA', '2 COMPILA', '3 CONECTA', '4 ESTRATEGIA', '5 PREGUNTA A APOLO'],
    screensTitle: 'PANTALLAS', screensSub: 'pestañas multiproyecto · coste por proyecto · un terminal Apollo',
    panes: ['PESTAÑAS + CEREBRO', 'CHAT DE APOLO · POR PESTAÑA', 'COSTE + LANES'],
    paneSub: ['aime · 7badger · mirante · subalchemy', 'enrutado fijado al proyecto', 'gasto por proyecto · lane duerme'],
  },
  fr: {
    guideTitle: 'DÉMARRAGE RAPIDE', guideSub: "d'un clone propre au premier walk",
    steps: ['1 CLONE', '2 COMPILE', '3 CONNECTE', '4 STRATÉGIE', '5 DEMANDE À APOLLON'],
    screensTitle: 'ÉCRANS', screensSub: 'onglets multiprojet · coût par projet · un terminal Apollon',
    panes: ['ONGLETS + CERVEAU', 'CHAT D’APOLLON · PAR ONGLET', 'COÛT + LANES'],
    paneSub: ['aime · 7badger · mirante · subalchemy', 'routage fixé au projet', 'dépense par projet · lane en veille'],
  },
  de: {
    guideTitle: 'SCHNELLSTART', guideSub: 'vom sauberen Clone zum ersten Walk',
    steps: ['1 KLONEN', '2 BAUEN', '3 VERBINDEN', '4 STRATEGIE', '5 APOLLO FRAGEN'],
    screensTitle: 'BILDSCHIRME', screensSub: 'Multi-Projekt-Tabs · Kosten pro Projekt · ein Apollo-Terminal',
    panes: ['TABS + GEHIRN', 'APOLLO-CHAT · TAB-GEBUNDEN', 'KOSTEN + LANES'],
    paneSub: ['aime · 7badger · mirante · subalchemy', 'Routing an das Projekt gebunden', 'Ausgaben pro Projekt · Lane schläft'],
  },
  ja: {
    guideTitle: 'クイックスタート', guideSub: 'クリーンな clone から最初の walk まで',
    steps: ['1 クローン', '2 ビルド', '3 接続', '4 戦略', '5 アポロンに聞く'],
    screensTitle: 'スクリーン', screensSub: 'マルチプロジェクトタブ · プロジェクト別コスト · 1つのApollo端末',
    panes: ['タブ + ブレイン', 'Apolloチャット · タブ単位', 'コスト + レーン'],
    paneSub: ['aime · 7badger · mirante · subalchemy', 'プロジェクトに固定されたルーティング', 'プロジェクト別支出 · レーン休止'],
  },
  zh: {
    guideTitle: '快速开始', guideSub: '从干净克隆到第一次 walk',
    steps: ['1 克隆', '2 构建', '3 连接', '4 策略', '5 询问 APOLLO'],
    screensTitle: '界面', screensSub: '多项目标签页 · 按项目成本 · 一个 Apollo 终端',
    panes: ['标签页 + 大脑', 'Apollo 对话 · 按标签页', '成本 + 通道'],
    paneSub: ['aime · 7badger · mirante · subalchemy', '路由固定到项目', '按项目支出 · 通道休眠'],
  },
  ar: {
    guideTitle: 'بدء سريع', guideSub: 'من استنساخ نظيف إلى أول مسار',
    steps: ['1 استنساخ', '2 بناء', '3 اتصال', '4 استراتيجية', '5 اسأل أبولو'],
    screensTitle: 'الشاشات', screensSub: 'تبويبات متعددة المشاريع · تكلفة لكل مشروع · طرفية Apollo واحدة',
    panes: ['التبويبات + الدماغ', 'محادثة أبولو · حسب التبويب', 'التكلفة + المسارات'],
    paneSub: ['aime · 7badger · mirante · subalchemy', 'التوجيه مثبت على المشروع', 'الإنفاق لكل مشروع · نوم المسار'],
  },
};

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function guideSvg(code) {
  const l = SVG_LABELS[code];
  const rtl = code === 'ar' ? ' direction="rtl"' : '';
  const boxes = l.steps.map((s, i) => {
    const x = 50 + i * 222;
    return `    <rect x="${x}" y="120" width="182" height="86" rx="10" fill="#111722" stroke="${i === 4 ? '#D4A574' : '#6BAEB5'}" stroke-opacity="0.4"/>
    <text x="${x + 91}" y="158" text-anchor="middle" font-size="13" fill="#E8E4DC"${rtl}>${esc(s)}</text>
    <text x="${x + 91}" y="180" text-anchor="middle" font-size="8.5" fill="#8A93A6"${rtl}>${esc(['git clone · npm install', 'build:app · verify', 'opencode /connect', 'GO · ZEN · local', 'plan · walk · report'][i])}</text>
    ${i < 4 ? `<path d="M${x + 186} 163 H${x + 216}" stroke="#D4A574" stroke-opacity="0.35" stroke-width="1.2"/><path d="M${x + 212} 159 l6 4 -6 4z" fill="#D4A574"/>` : ''}`;
  }).join('\n');
  return `<svg width="1200" height="300" viewBox="0 0 1200 300" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(l.guideTitle)}">
  <rect width="1200" height="300" fill="#0B0E14"/>
  <text x="50" y="52" font-family="ui-monospace, Menlo, monospace" font-size="20" fill="#D4A574" letter-spacing="3"${rtl}>${esc(l.guideTitle)}</text>
  <text x="50" y="76" font-family="ui-monospace, Menlo, monospace" font-size="10" fill="#8A93A6"${rtl}>${esc(l.guideSub)}</text>
${boxes}
  <line x1="50" y1="240" x2="1150" y2="240" stroke="#D4A574" stroke-opacity="0.12"/>
  <text x="50" y="270" font-family="ui-monospace, Menlo, monospace" font-size="10" fill="#8A93A6">OLYMPUS v${VERSION} · README · quick start</text>
  <text x="1150" y="270" text-anchor="end" font-family="ui-monospace, Menlo, monospace" font-size="10" fill="#D4A574">v${VERSION}</text>
</svg>
`;
}

function screensSvg(code) {
  const l = SVG_LABELS[code];
  const rtl = code === 'ar' ? ' direction="rtl"' : '';
  const pane = (x, title, sub, art) => `  <rect x="${x}" y="110" width="340" height="250" rx="12" fill="#111722" stroke="#D4A574" stroke-opacity="0.28"/>
  <text x="${x + 18}" y="142" font-family="ui-monospace, Menlo, monospace" font-size="12" fill="#D4A574" letter-spacing="1"${rtl}>${esc(title)}</text>
  <text x="${x + 18}" y="160" font-family="ui-monospace, Menlo, monospace" font-size="8.5" fill="#8A93A6"${rtl}>${esc(sub)}</text>
${art}`;
  const brain = `  <g opacity="0.9">
    <circle cx="220" cy="250" r="62" stroke="#6BAEB5" stroke-opacity="0.35"/>
    <circle cx="220" cy="250" r="40" stroke="#6BAEB5" stroke-opacity="0.25"/>
    <circle cx="196" cy="228" r="4" fill="#D4A574"/><circle cx="244" cy="236" r="4" fill="#6BAEB5"/>
    <circle cx="214" cy="272" r="4" fill="#7BAE8E"/><circle cx="252" cy="268" r="4" fill="#B79BE0"/>
    <path d="M196 228 L244 236 L252 268 L214 272 Z" stroke="#D4A574" stroke-opacity="0.25"/>
  </g>`;
  const chat = `  <g>
    <rect x="600" y="188" width="250" height="40" rx="8" fill="#0B0E14" stroke="#D4A574" stroke-opacity="0.25"/>
    <text x="614" y="212" font-family="ui-monospace, Menlo, monospace" font-size="9" fill="#E8E4DC"${rtl}>Apollo: plan the campaign</text>
    <rect x="640" y="242" width="280" height="52" rx="8" fill="#0B0E14" stroke="#6BAEB5" stroke-opacity="0.3"/>
    <text x="654" y="263" font-family="ui-monospace, Menlo, monospace" font-size="9" fill="#8A93A6"${rtl}>5 hops · 3 demigods · forecast</text>
    <text x="654" y="280" font-family="ui-monospace, Menlo, monospace" font-size="9" fill="#7BAE8E">$0 free lane · 60 min</text>
    <text x="614" y="322" font-family="ui-monospace, Menlo, monospace" font-size="8.5" fill="#D4A574"${rtl}>project pinned · aime</text>
    <text x="614" y="338" font-family="ui-monospace, Menlo, monospace" font-size="8.5" fill="#8A93A6"${rtl}>no cross-tab context</text>
  </g>`;
  const term = `  <g font-family="ui-monospace, Menlo, monospace" font-size="9">
    <text x="1014" y="196" fill="#7BAE8E">$ olympus start</text>
    <text x="1014" y="216" fill="#8A93A6">warm session ready</text>
    <text x="1014" y="236" fill="#8A93A6">hop 1/5 · atlas</text>
    <text x="1014" y="256" fill="#8A93A6">hop 2/5 · hephaestus</text>
    <text x="1014" y="276" fill="#D4A574">verification: PASS</text>
    <text x="1014" y="310" fill="#67C9E8">cost · per project</text>
    <text x="1014" y="326" fill="#8A93A6">lane · warm 10m → sleep</text>
    <rect x="1010" y="338" width="8" height="10" fill="#D4A574"/>
  </g>`;
  // v0.1.27 — the tab strip is the first thing the eye meets: three projects,
  // independent lanes, one active conversation.
  const tabs = `  <g font-family="ui-monospace, Menlo, monospace" font-size="8.5">
    <rect x="50" y="88" width="1100" height="18" rx="4" fill="#111722" stroke="#D4A574" stroke-opacity="0.2"/>
    <rect x="56" y="92" width="72" height="10" rx="2" fill="#D4A574" fill-opacity="0.18"/>
    <text x="64" y="100" fill="#D4A574">aime</text>
    <text x="142" y="100" fill="#8A93A6">7badger</text>
    <text x="228" y="100" fill="#8A93A6">mirante</text>
    <text x="316" y="100" fill="#8A93A6">subalchemy</text>
    <text x="1138" y="100" text-anchor="end" fill="#7BAE8E">4 projects · independent</text>
    <circle cx="60" cy="120" r="2.5" fill="#67C9E8"/><text x="68" y="123" fill="#8A93A6">planning</text>
    <circle cx="140" cy="120" r="2.5" fill="#7BAE8E"/><text x="148" y="123" fill="#8A93A6">execution</text>
    <circle cx="228" cy="120" r="2.5" fill="#D4A574"/><text x="236" y="123" fill="#8A93A6">paused</text>
    <circle cx="304" cy="120" r="2.5" fill="#D4A574"/><text x="312" y="123" fill="#8A93A6">finished</text>
  </g>`;
  return `<svg width="1200" height="420" viewBox="0 0 1200 420" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(l.screensTitle)}">
  <rect width="1200" height="420" fill="#0B0E14"/>
  <text x="50" y="52" font-family="ui-monospace, Menlo, monospace" font-size="20" fill="#D4A574" letter-spacing="3"${rtl}>${esc(l.screensTitle)}</text>
  <text x="50" y="76" font-family="ui-monospace, Menlo, monospace" font-size="10" fill="#8A93A6"${rtl}>${esc(l.screensSub)}</text>
${tabs}
${pane(50, l.panes[0], l.paneSub[0], brain)}
${pane(430, l.panes[1], l.paneSub[1], chat)}
${pane(810, l.panes[2], l.paneSub[2], term)}
  <text x="50" y="398" font-family="ui-monospace, Menlo, monospace" font-size="10" fill="#8A93A6">OLYMPUS v${VERSION} · real screens, not mockups</text>
  <text x="1150" y="398" text-anchor="end" font-family="ui-monospace, Menlo, monospace" font-size="10" fill="#D4A574">v${VERSION}</text>
</svg>
`;
}

function readme(code) {
  const t = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts', 'readme-i18n', `${code}.json`), 'utf-8'));
  const body = `# OLYMPUS — ${t.tagline}

<img src="public/header.svg" alt="OLYMPUS" width="100%">

<p align="center">
  ${SWITCHER}
</p>

<sub>OLYMPUS v${VERSION} · README.${code}.md</sub>

> **${t.latest}**

## ${t.quickTitle}

${t.quickLead}

${INSTALL}

<p align="center"><img src="public/diagrams/guide-en.svg" alt="${t.guideAlt}" width="100%"></p>

${t.quickAfter}

${t.quickImage}

${APPIMAGE}

${t.quickAuth}

## ${t.screensTitle}

${t.screensLead}

<div align="center">

<a href="screenshots/olympus.png"><img src="screenshots/olympus.png" width="100%" alt="OLYMPUS — ${t.screensAlt}" /></a>

<sub>${t.screensCaption}</sub>

</div>

<p align="center"><img src="public/diagrams/screens-en.svg" alt="${t.screensAlt}" width="100%"></p>

## ${t.whatTitle}

${t.whatP1}

${t.whatP2}

## ${t.economyTitle}

<img src="public/diagrams/economy-flow.svg" alt="${t.economyAlt}" width="100%">

${t.economyIntro}

${t.economyBullet1}
${t.economyBullet2}
${t.economyBullet3}

${t.economyP}

## ${t.latestTitle}

${t.latest}

## ${t.archTitle}

![OLYMPUS architecture](public/diagrams/architecture.svg)

${t.archP}

## ${t.walkTitle}

![The hop runtime](public/diagrams/hop-runtime.svg)

${t.walkP}

## ${CORE[code].title}

<img src="public/diagrams/core-flow-en.svg" alt="${CORE[code].title}" width="100%">

## ${t.tokenTitle}

${t.tokenP}

## ${t.testingTitle}

![Evidence](public/diagrams/testing.svg)

${t.testingP}

## ${t.responsiveTitle}

${t.responsiveP}

## ${t.languagesTitle}

![Languages](public/diagrams/languages.svg)

${t.languagesP1}

| | | | | | | | |
|---|---|---|---|---|---|---|---|
| **English** | **Português** | **Español** | **Français** | **Deutsch** | **日本語** | **中文** | **العربية** |

${t.languagesP2}

## ${t.mobileTitle}

![Mobile companion](public/diagrams/mobile.svg)

${t.mobileP1}

${t.mobileP2}

${t.mobileP3}

${t.mobileTalent}

## ${t.creativeTitle}

![Creative mode](public/diagrams/creative.svg)

${t.creativeP1}

${t.creativeP2}

![The stardrift loader](public/diagrams/loader.svg)

${t.creativeP3}

![Themed notifications](public/diagrams/notifications.svg)

## ${t.themesTitle}

${t.themesP1}

${THEMES_GRID}

${t.themesP2}

## ${t.voiceTitle}

${t.voiceP1}

${t.voiceP2}

${t.voiceP3}

${t.voiceReq}

## ${t.featuresTitle}

![Key features](public/diagrams/features.svg)

| ${t.featureCol} | ${t.featureWhatCol} |
|---------|--------------|
${FEATURES_ROWS}

## ${t.pantheonTitle}

![The pantheon](public/diagrams/pantheon.svg)

| ${t.godCol} | ${t.domainCol} | ${t.modelCol} |
|-----|--------|---------------------|
${PANTHEON_ROWS}

${t.pantheonNote}

## ${t.archBriefTitle}

![The three layers](public/diagrams/architecture-brief.svg)

## ${t.strategiesTitle}

![Strategies](public/diagrams/strategies.svg)

${t.strategiesP1}

| ${t.tierCol} | ${t.goMapCol} | ${t.goPlusMapCol} |
|------|--------|-------------|
${STRATEGY_ROWS}

${t.strategiesConcurrency}

${t.strategiesP2}

${t.strategiesP3}

${t.strategiesP4}

${t.strategiesP5}

${t.strategiesP6}

## ${t.uninstallTitle}

${t.uninstallP}

\`\`\`bash
bash scripts/install/uninstall.sh
\`\`\`

## ${t.docsTitle}

| ${t.documentCol} | ${t.descriptionCol} |
|----------|-------------|
${DOCS_ROWS}

## ${t.licenseTitle}

${t.licenseP}

${t.licenseBullet1}
${t.licenseBullet2}
${t.licenseBullet3}

${t.licenseVendor}

### ${t.contributingTitle}

${t.contributingP}

## ${t.supportTitle}

${t.supportIssues}
${t.supportDiscussions}

<div align="center">

  <h3>${t.supportDev}</h3>

  <table>
    <tr>
      <td><a href="https://ko-fi.com/G4H521S5GK"><img src="public/diagrams/support-kofi.svg" height="64" alt="Buy me a coffee at ko-fi.com/texugo7badger" /></a></td>
      <td width="16"></td>
      <td><a href="https://livepix.gg/texugo7badger"><img src="public/diagrams/support-pix.svg" height="64" alt="Doe via PIX at livepix.gg/texugo7badger" /></a></td>
    </tr>
  </table>

  <sub>${t.supportMade}</sub>

</div>

<sub>OLYMPUS v${VERSION} · ${t.canonicalNote}</sub>
`;
  return code === 'ar' ? `<div dir="rtl">\n\n${body}\n</div>\n` : body;
}

function langSvg(native, code) {
  const wide = native.length > 8;
  const w = wide ? 128 : 104;
  return `<svg width="${w}" height="28" viewBox="0 0 ${w} 28" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${native}">
  <rect x="0.5" y="0.5" width="${w - 1}" height="27" rx="6" fill="#0F1419" stroke="#D4A574" stroke-opacity="0.35"/>
  <circle cx="12" cy="14" r="2.2" fill="${code === 'ar' ? '#6BAEB5' : '#D4A574'}"/>
  <text x="${w / 2 + 5}" y="18" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11" fill="#E8E4DC"${code === 'ar' ? ' direction="rtl"' : ''}>${native}</text>
</svg>
`;
}

fs.mkdirSync(path.join(ROOT, 'public', 'diagrams'), { recursive: true });
// v0.1.30 — explanatory diagrams are ENGLISH ONLY. Localized SVG copies
// broke under RTL/CJK text metrics and multiplied the surface that had to be
// restamped. The language buttons stay localized (they are selectors, not
// explanations); every README links the same English guide/screens/core-flow.
const explain = ['guide', 'screens', 'core-flow'];
for (const l of LANGS) {
  fs.writeFileSync(path.join(ROOT, 'public', 'diagrams', `lang-${l.code}.svg`), langSvg(l.native, l.code));
  if (l.code !== 'en') {
    for (const kind of explain) {
      try { fs.unlinkSync(path.join(ROOT, 'public', 'diagrams', `${kind}-${l.code}.svg`)); } catch { /* already gone */ }
    }
    fs.writeFileSync(path.join(ROOT, l.file), readme(l.code));
    console.log('wrote', l.file);
  }
}
fs.writeFileSync(path.join(ROOT, 'public', 'diagrams', 'guide-en.svg'), guideSvg('en'));
fs.writeFileSync(path.join(ROOT, 'public', 'diagrams', 'screens-en.svg'), screensSvg('en'));
// The detailed core-flow infographic, English only, stamped with VERSION.
execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'core-flow-svg.mjs')], { stdio: 'inherit' });
console.log(`wrote 8 language buttons + English guide/screens/core-flow SVGs · v${VERSION}`);
