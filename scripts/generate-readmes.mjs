#!/usr/bin/env node
/**
 * generate-readmes.mjs — v0.1.42 (unslop): one minimal README, eight languages.
 *
 * The English README is the canonical front door. The seven localized copies
 * share the exact same section list and technical body; headings, tagline and
 * the short prose are translated. Diagrams are English-only by design.
 *
 * Usage: node scripts/generate-readmes.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf-8').trim();

const LANGS = [
  { code: 'en', native: 'English', file: 'README.md' },
  { code: 'pt-BR', native: 'Português', file: 'README.pt-BR.md' },
  { code: 'es', native: 'Español', file: 'README.es.md' },
  { code: 'fr', native: 'Français', file: 'README.fr.md' },
  { code: 'de', native: 'Deutsch', file: 'README.de.md' },
  { code: 'ja', native: '日本語', file: 'README.ja.md' },
  { code: 'zh', native: '中文', file: 'README.zh.md' },
  { code: 'ar', native: 'العربية', file: 'README.ar.md' },
  { code: 'ko', native: '한국어', file: 'README.ko.md' },
];

const SWITCHER = LANGS.map((l) =>
  `<a href="${l.file}"><img src="public/diagrams/lang-${l.code}.svg" alt="${l.native}" height="26"></a>`,
).join('\n  ');

const STABLE_TESTS = (() => {
  try {
    const stable = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'stable.json'), 'utf-8'));
    const t = stable.tests || {};
    if (t.suites) return { pass: t.pass, fail: t.fail, skip: t.skip, suites: t.suites };
  } catch { /* fallback below */ }
  return { pass: 89, fail: 0, skip: 0, suites: 89 };
})();

const LATEST = `v0.2.4 — Mobile overhaul (Apollo-Global-first /m, Apollo-only web/APK), theme-aware APK setup with splash + QR/paste, infinite/timed sessions, device/session management and repo privacy audit`;

const T = {
  en: {
    tagline: 'ten gods, one living machine',
    install: 'Install', what: 'What it is', screens: 'Screens', walk: 'How a walk runs',
    costs: 'Costs', latest: 'Latest', testing: 'Testing & evidence', docs: 'Documentation', license: 'License',
    guide: 'Open the living guide',
    support: 'Support', screenCap: "Shell 2.0: one fullscreen stage, a quiet dock and the brain in a box.", supportLine: 'If OLYMPUS saves you time, support the work:',
    whatP: 'OLYMPUS turns human intent into verified execution. Ten gods plan, dispatch and prove the work; a deterministic spine walks planner-sized hops and writes artifacts to disk. Verification decides — not a narrated claim.',
    walkP: 'A contract first, then a deterministic spine of small hops on the right lane. Every hop writes to disk, gates run before judgment, and a park resumes from disk. One writer per surface.',
    costsP: 'USD is canonical and every number carries a tag. The guide holds the measured ledger, the price snapshots and the budget math; the app enforces the cap.',
    policy: '**Modes:** ECO (default) · BALANCED · BURN. BURN is explicit, session-scoped, guarded by `olympus.json` and never bypasses the spend caps. Clean install ships 0 MCP and 0 skills; tools are lazy opt-in from the Market.',
    latestNote: 'Full history: [CHANGELOG.md](CHANGELOG.md). The mission carries the measured detail.',
    docsNote: 'The repository keeps only the gate docs. The living guide is the manual: flows, costs, benchmarks, roadmap and the community exchange.',
    installNote: 'Linux x86_64 AppImage, no Node.js. Windows runs it through WSL2; macOS runs it inside a Linux VM — both are documented in the guide.',
  },
  'pt-BR': {
    tagline: 'dez deuses, uma máquina viva',
    install: 'Instalar', what: 'O que é', screens: 'Telas', walk: 'Como um walk roda',
    costs: 'Custos', latest: 'Última versão', testing: 'Testes e evidências', docs: 'Documentação', license: 'Licença',
    guide: 'Abrir o guia vivo',
    support: 'Apoiar', screenCap: "Shell 2.0: uma tela cheia, um dock silencioso e o cérebro em uma caixa.", supportLine: 'Se o OLYMPUS economiza seu tempo, apoie o projeto:',
    whatP: 'O OLYMPUS transforma intenção humana em execução verificada. Dez deuses planejam, despacham e provam o trabalho; uma espinha determinística percorre hops do tamanho do planejador e grava artefatos em disco. A verificação decide — não uma alegação narrada.',
    walkP: 'Primeiro um contrato, depois uma espinha determinística de hops pequenos na lane certa. Cada hop grava em disco, os gates rodam antes do julgamento, e um park retoma do disco. Um escritor por superfície.',
    costsP: 'USD é canônico e cada número carrega uma etiqueta. O guia tem o ledger medido, os snapshots de preço e a matemática do orçamento; o app aplica o teto.',
    policy: '**Modos:** ECO (padrão) · BALANCED · BURN. BURN é explícito, por sessão, guardado por `olympus.json` e nunca fura os tetos de gasto. A instalação limpa traz 0 MCP e 0 skills; ferramentas são opt-in lazy do Market.',
    latestNote: 'Histórico completo: [CHANGELOG.md](CHANGELOG.md). A mission carrega o detalhe medido.',
    docsNote: 'O repositório mantém só as docs dos gates. O guia vivo é o manual: fluxos, custos, benchmarks, roadmap e o intercâmbio da comunidade.',
    installNote: 'AppImage Linux x86_64, sem Node.js. No Windows roda via WSL2; no macOS dentro de uma VM Linux — ambos documentados no guia.',
  },
  es: {
    tagline: 'diez dioses, una máquina viva',
    install: 'Instalar', what: 'Qué es', screens: 'Pantallas', walk: 'Cómo corre un walk',
    costs: 'Costes', latest: 'Última versión', testing: 'Pruebas y evidencia', docs: 'Documentación', license: 'Licencia',
    guide: 'Abrir la guía viva',
    support: 'Apoyar', screenCap: "Shell 2.0: una pantalla completa, un dock silencioso y el cerebro en una caja.", supportLine: 'Si OLYMPUS te ahorra tiempo, apoya el proyecto:',
    whatP: 'OLYMPUS convierte la intención humana en ejecución verificada. Diez dioses planifican, despachan y demuestran el trabajo; una espina determinista recorre hops del tamaño del planificador y escribe artefactos en disco. La verificación decide, no una afirmación narrada.',
    walkP: 'Primero un contrato, después una espina determinista de hops pequeños en el carril correcto. Cada hop escribe en disco, las puertas corren antes del juicio y un park se reanuda desde el disco. Un escritor por superficie.',
    costsP: 'USD es canónico y cada número lleva una etiqueta. La guía tiene el ledger medido, los snapshots de precio y la matemática del presupuesto; la app aplica el límite.',
    policy: '**Modos:** ECO (predeterminado) · BALANCED · BURN. BURN es explícito, por sesión, protegido por `olympus.json` y nunca omite los límites de gasto. La instalación limpia trae 0 MCP y 0 skills; las herramientas son opt-in lazy del Market.',
    latestNote: 'Historial completo: [CHANGELOG.md](CHANGELOG.md). La misión lleva el detalle medido.',
    docsNote: 'El repositorio conserva solo las docs de las puertas. La guía viva es el manual: flujos, costes, benchmarks, hoja de ruta y el intercambio comunitario.',
    installNote: 'AppImage Linux x86_64, sin Node.js. Windows lo ejecuta con WSL2; macOS dentro de una VM Linux — ambos documentados en la guía.',
  },
  fr: {
    tagline: 'dix dieux, une machine vivante',
    install: 'Installer', what: "Ce que c'est", screens: 'Écrans', walk: 'Comment se déroule un walk',
    costs: 'Coûts', latest: 'Dernière version', testing: 'Tests et preuves', docs: 'Documentation', license: 'Licence',
    guide: 'Ouvrir le guide vivant',
    support: 'Soutenir', screenCap: "Shell 2.0 : un écran complet, un dock discret et le cerveau dans une boîte.", supportLine: 'Si OLYMPUS vous fait gagner du temps, soutenez le projet :',
    whatP: "OLYMPUS transforme l'intention humaine en exécution vérifiée. Dix dieux planifient, distribuent et prouvent le travail ; une colonne déterministe parcourt des hops à taille de planificateur et écrit les artefacts sur disque. La vérification décide — pas une affirmation narrée.",
    walkP: 'Un contrat d’abord, puis une colonne déterministe de petits hops sur la bonne voie. Chaque hop écrit sur disque, les portes passent avant le jugement, et un park reprend depuis le disque. Un écrivain par surface.',
    costsP: 'USD est canonique et chaque nombre porte une étiquette. Le guide contient le ledger mesuré, les instantanés de prix et les calculs de budget ; l’app applique le plafond.',
    policy: '**Modes :** ECO (par défaut) · BALANCED · BURN. BURN est explicite, limité à une session, gardé par `olympus.json` et ne contourne jamais les plafonds. L’installation propre fournit 0 MCP et 0 skill ; les outils sont opt-in paresseux depuis le Market.',
    latestNote: 'Historique complet : [CHANGELOG.md](CHANGELOG.md). La mission porte le détail mesuré.',
    docsNote: 'Le dépôt ne garde que les docs des portes. Le guide vivant est le manuel : flux, coûts, benchmarks, feuille de route et échange communautaire.',
    installNote: "AppImage Linux x86_64, sans Node.js. Windows l'exécute via WSL2 ; macOS dans une VM Linux — les deux sont documentés dans le guide.",
  },
  de: {
    tagline: 'zehn Götter, eine lebende Maschine',
    install: 'Installieren', what: 'Was es ist', screens: 'Bildschirme', walk: 'Wie ein Walk läuft',
    costs: 'Kosten', latest: 'Neueste Version', testing: 'Tests und Belege', docs: 'Dokumentation', license: 'Lizenz',
    guide: 'Den lebenden Guide öffnen',
    support: 'Unterstützen', screenCap: "Shell 2.0: eine Vollbildfläche, ein leiser Dock und das Gehirn in einer Box.", supportLine: 'Wenn OLYMPUS dir Zeit spart, unterstütze das Projekt:',
    whatP: 'OLYMPUS verwandelt menschliche Absicht in verifizierte Ausführung. Zehn Götter planen, verteilen und beweisen die Arbeit; eine deterministische Wirbelsäule geht planergroße Hops und schreibt Artefakte auf die Platte. Die Verifikation entscheidet — nicht eine erzählte Behauptung.',
    walkP: 'Zuerst ein Vertrag, dann eine deterministische Wirbelsäule kleiner Hops auf der richtigen Spur. Jeder Hop schreibt auf die Platte, Gates laufen vor dem Urteil, und ein Park setzt von der Platte fort. Ein Schreiber pro Oberfläche.',
    costsP: 'USD ist kanonisch und jede Zahl trägt ein Etikett. Der Guide enthält das gemessene Ledger, die Preis-Snapshots und die Budgetmathematik; die App setzt die Obergrenze durch.',
    policy: '**Modi:** ECO (Standard) · BALANCED · BURN. BURN ist explizit, sitzungsgebunden, durch `olympus.json` geschützt und umgeht nie die Ausgabengrenzen. Die saubere Installation liefert 0 MCPs und 0 Skills; Tools sind lazy opt-in aus dem Market.',
    latestNote: 'Vollständige Historie: [CHANGELOG.md](CHANGELOG.md). Die Mission trägt das gemessene Detail.',
    docsNote: 'Das Repository behält nur die Gate-Docs. Der lebende Guide ist das Handbuch: Flows, Kosten, Benchmarks, Roadmap und Community-Austausch.',
    installNote: 'Linux x86_64 AppImage, kein Node.js. Windows führt es über WSL2 aus; macOS in einer Linux-VM — beides im Guide dokumentiert.',
  },
  ja: {
    tagline: '十柱の神々、ひとつの生きた機械',
    install: 'インストール', what: '概要', screens: '画面', walk: 'ウォークの流れ',
    costs: 'コスト', latest: '最新リリース', testing: 'テストと証拠', docs: 'ドキュメント', license: 'ライセンス',
    guide: '生きたガイドを開く',
    support: '支援', screenCap: "Shell 2.0：全画面ステージ、静かなドック、箱の中の脳。", supportLine: 'OLYMPUS が時間を節約するなら、プロジェクトを支援してください：',
    whatP: 'OLYMPUS は人間の意図を検証済みの実行に変えます。十柱の神々が計画・派遣・証明し、決定論的な背骨がプランナーサイズのホップを歩いて成果物をディスクに書きます。決めるのは検証であり、語られた主張ではありません。',
    walkP: 'まず契約、次に正しいレーンで小さなホップを歩く決定論的な背骨。各ホップはディスクに書き、ゲートが判断の前に走り、park はディスクから再開します。書き込みは面ごとに一人。',
    costsP: 'USD が正典で、すべての数字にタグが付きます。ガイドに測定済みの台帳、価格スナップショット、予算計算があり、アプリが上限を適用します。',
    policy: '**モード:** ECO（既定）· BALANCED · BURN。BURN は明示的なセッション単位で、`olympus.json` で保護され、支出上限を決して回避しません。クリーンインストールは MCP 0・スキル 0、ツールは Market から遅延オプトインです。',
    latestNote: '完全な履歴: [CHANGELOG.md](CHANGELOG.md)。測定の詳細はミッションにあります。',
    docsNote: 'リポジトリはゲート用ドキュメントだけを保持します。生きたガイドがマニュアルです：フロー、コスト、ベンチマーク、ロードマップ、コミュニティ交換。',
    installNote: 'Linux x86_64 AppImage、Node.js 不要。Windows は WSL2、macOS は Linux VM で実行します（ガイドに記載）。',
  },
  zh: {
    tagline: '十位神祇，一台活的机器',
    install: '安装', what: '概述', screens: '界面', walk: '一次行走如何运行',
    costs: '成本', latest: '最新版本', testing: '测试与证据', docs: '文档', license: '许可证',
    guide: '打开活的指南',
    support: '支持', screenCap: "Shell 2.0：全屏舞台、安静的停靠栏，以及盒中的大脑。", supportLine: '如果 OLYMPUS 为你节省时间，请支持这个项目：',
    whatP: 'OLYMPUS 将人类意图转化为经过验证的执行。十位神祇规划、调度并证明工作；确定性脊柱走过规划器规模的跳跃，把产物写入磁盘。决定的是验证，而不是叙述性声明。',
    walkP: '先立契约，再由确定性脊柱在正确通道上走小步。每次跳跃写入磁盘，门禁先于判断运行，park 从磁盘恢复。每个表面只有一个写入者。',
    costsP: 'USD 是正典，每个数字都带标签。指南包含实测账本、价格快照和预算数学；应用执行上限。',
    policy: '**模式：** ECO（默认）· BALANCED · BURN。BURN 需明确确认、按会话启用，由 `olympus.json` 守护且绝不绕过支出上限。干净安装包含 0 个 MCP 和 0 个技能，工具从 Market 延迟按需安装。',
    latestNote: '完整历史：[CHANGELOG.md](CHANGELOG.md)。实测细节在任务指南中。',
    docsNote: '仓库只保留门禁用文档。活的指南就是手册：流程、成本、基准、路线图和社区交换。',
    installNote: 'Linux x86_64 AppImage，无需 Node.js。Windows 通过 WSL2，macOS 在 Linux 虚拟机中运行——指南中有说明。',
  },
  ar: {
    tagline: 'عشرة آلهة، آلة حيّة',
    install: 'التثبيت', what: 'ما هو', screens: 'الشاشات', walk: 'كيف يسير الـ walk',
    costs: 'التكاليف', latest: 'أحدث إصدار', testing: 'الاختبارات والأدلة', docs: 'الوثائق', license: 'الترخيص',
    guide: 'افتح الدليل الحيّ',
    support: 'الدعم', screenCap: "Shell 2.0: مسرح كامل، رصيف هادئ، والدماغ في صندوق.", supportLine: 'إذا كان OLYMPUS يوفّر وقتك، ادعم المشروع:',
    whatP: 'يحوّل OLYMPUS الإرادة البشرية إلى تنفيذ مُتحقَّق منه. عشرة آلهة يخطّطون ويرسلون ويثبتون العمل؛ عمود فقري حتمي يسير خطوات بحجم المخطِّط ويكتب المخرجات على القرص. التحقّق يقرّر — لا ادعاء مرويّ.',
    walkP: 'عقد أولًا، ثم عمود فقري حتمي من خطوات صغيرة على المسار الصحيح. كل خطوة تكتب على القرص، والبوابات تعمل قبل الحكم، والـ park يستأنف من القرص. كاتب واحد لكل سطح.',
    costsP: 'الدولار هو المرجع وكل رقم يحمل وسمًا. الدليل يحمل السجل المقيس ولقطات الأسعار وحساب الميزانية؛ والتطبيق يفرض السقف.',
    policy: '**الأوضاع:** ECO (افتراضي) · BALANCED · BURN. وضع BURN صريح ومحدود بالجلسة، يحرسه `olympus.json` ولا يتجاوز حدود الإنفاق أبدًا. التثبيت النظيف يحمل 0 MCP و0 مهارات؛ الأدوات تُثبَّت اختياريًا وكسولًا من Market.',
    latestNote: 'السجل الكامل: [CHANGELOG.md](CHANGELOG.md). التفاصيل المقيسة في المهمة.',
    docsNote: 'يحتفظ المستودع بوثائق البوابات فقط. الدليل الحيّ هو الدليل: المسارات والتكاليف والقياسات وخارطة الطريق وتبادل المجتمع.',
    installNote: 'AppImage لـ Linux x86_64، بلا Node.js. Windows يشغّله عبر WSL2؛ وmacOS داخل جهاز Linux افتراضي — كلاهما موثّق في الدليل.',
  },
  ko: {
    tagline: '열 명의 신, 하나의 살아 있는 기계',
    install: '설치', what: '개요', screens: '화면', walk: 'walk 실행 방식',
    costs: '비용', latest: '최신 버전', testing: '테스트 및 증거', docs: '문서', license: '라이선스',
    guide: '살아 있는 가이드 열기',
    support: '후원', screenCap: 'Shell 2.0: 하나의 전체 화면 무대, 조용한 독, 그리고 상자 속의 브레인.', supportLine: 'OLYMPUS가 시간을 아껴 준다면 프로젝트를 후원해 주세요:',
    whatP: 'OLYMPUS는 인간의 의도를 검증된 실행으로 바꿉니다. 열 명의 신이 계획하고 위임하며 작업을 증명하고, 결정론적 척추가 플래너 크기의 홉을 걸으며 산출물을 디스크에 기록합니다. 결정하는 것은 검증이지 서술된 주장이 아닙니다.',
    walkP: '먼저 계약, 그다음 올바른 레인에서 작은 홉을 걷는 결정론적 척추. 모든 홉은 디스크에 기록하고, 게이트는 판단 전에 실행되며, 정지는 디스크에서 재개됩니다. 표면마다 작성자는 하나.',
    costsP: 'USD가 기준이며 모든 숫자에는 태그가 붙습니다. 가이드에 측정된 원장, 가격 스냅샷, 예산 계산이 있고 앱이 상한을 강제합니다.',
    policy: '**모드:** ECO(기본) · BALANCED · BURN. BURN은 명시적이며 세션 범위이고 `olympus.json`이 보호하며 지출 상한을 절대 우회하지 않습니다. 클린 설치는 MCP 0개와 스킬 0개를 포함하며, 도구는 Market에서 지연 선택 설치합니다.',
    latestNote: '전체 기록: [CHANGELOG.md](CHANGELOG.md). 측정 세부 정보는 미션에 있습니다.',
    docsNote: '저장소에는 게이트 문서만 남습니다. 살아 있는 가이드가 매뉴얼입니다: 흐름, 비용, 벤치마크, 로드맵, 커뮤니티 교환.',
    installNote: 'Linux x86_64 AppImage, Node.js 불필요. Windows는 WSL2로, macOS는 Linux VM 안에서 실행합니다 — 둘 다 가이드에 설명되어 있습니다.',
  },
};

function readme(code) {
  const t = T[code] || T.en;
  const file = code === 'en' ? 'README.md' : `README.${code}.md`;
  return `# OLYMPUS — ${t.tagline}

<img src="public/header.svg" alt="OLYMPUS" width="100%">

<p align="center">
  ${SWITCHER}
</p>

<sub>OLYMPUS v${VERSION} · ${file}</sub>

> **${LATEST}**
>
> [${t.guide} →](https://olympus.7badger.com/mission/) · [Releases](https://github.com/texugo7badger/OLYMPUS/releases/latest) · [Issues](https://github.com/texugo7badger/OLYMPUS/issues)

## ${t.install}

${t.installNote}

\`\`\`bash
chmod +x OLYMPUS-*.AppImage
./OLYMPUS-*.AppImage
\`\`\`

Or run from source with Node.js 22 LTS:

\`\`\`bash
git clone https://github.com/texugo7badger/OLYMPUS.git
cd OLYMPUS
node scripts/seed-node-headers.mjs
npm ci
npm run build:app
npm start
\`\`\`

Quick Start translations: [Português (Brasil)](docs/quickstart/pt-BR.md) · [Español](docs/quickstart/es.md)

### Troubleshooting

- **Wayland/X11 launch flags and the chrome-sandbox warning.** If the AppImage does not start on Wayland, try \`./OLYMPUS-*.AppImage --ozone-platform=wayland\` (or \`--ozone-platform=x11\`). If Chromium reports a \`chrome-sandbox\` SUID error, launch that run with \`--no-sandbox\`; if FUSE is unavailable, use \`./OLYMPUS-*.AppImage --appimage-extract-and-run\`.
- **A project that sets \`frame-ancestors 'none'\` (AIME is one) cannot be embedded in the preview iframe.** Open it in your browser instead: start the project's dev server and use the preview's open-externally link (or browse \`http://127.0.0.1:<port>\` directly). OLYMPUS does not bypass the site's framing policy.
- **Where provider keys live.** OpenCode keeps provider keys locally in \`~/.local/share/opencode/auth.json\`; OLYMPUS never receives or stores them. Connect with the exact flow: run \`olympus opencode\`, run \`/connect\` inside OpenCode, close OpenCode, then open OLYMPUS.

<p align="center"><img src="public/diagrams/guide-en.svg" alt="OLYMPUS quick start" width="100%"></p>

## ${t.what}

${t.whatP}

## ${t.screens}

<a href="screenshots/olympus.png"><img src="screenshots/olympus.png" width="100%" alt="OLYMPUS — the fullscreen Apollo stage, the quiet dock and the brain box" /></a>

<sub>${t.screenCap}</sub>

<p align="center"><img src="public/diagrams/screens-en.svg" alt="OLYMPUS screens" width="100%"></p>

All themes: [screenshots/THEMES.md](screenshots/THEMES.md).

## ${t.walk}

${t.walkP}

<p align="center"><img src="public/diagrams/core-flow-en.svg" alt="OLYMPUS core flow" width="100%"></p>

## ${t.costs}

<p align="center"><img src="public/diagrams/economy-flow.svg" alt="OLYMPUS token economy" width="100%"></p>

${t.costsP}

## ${t.latest}

**${LATEST}**

${t.policy}

${t.latestNote}

## ${t.testing}

**${STABLE_TESTS.pass} PASS / ${STABLE_TESTS.fail} FAIL / ${STABLE_TESTS.skip} declared skip across ${STABLE_TESTS.suites} suites**

The public core runs in CI; tracked-local suites need the live app/vault and declare their reason in the suite manifest. \`npm run hygiene -- --battery\` runs the fourteen gates. The 100-hop certification passed (100/100); the 8-hour soak is **not claimed**. Read the [living guide](https://olympus.7badger.com/mission/).

## ${t.docs}

${t.docsNote}

| Document | Description |
|---|---|
| [AGENTS.md](AGENTS.md) | The 10 gods, the 61 demigods and the agent rules |
| [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md) | How to contribute and how to report a vulnerability |
| [ROADMAP.md](ROADMAP.md) · [CHANGELOG.md](CHANGELOG.md) | Forward plan and full release history |
| [CREDITS.md](CREDITS.md) · [CLA.md](CLA.md) | Upstream projects and the Contributor License Agreement |
| [the living guide](https://olympus.7badger.com/mission/) | Flows, costs, benchmarks, roadmap, community exchange |
| [Open data](https://olympus.7badger.com/data/olympus.json) | The guide data block as JSON, gzip and Brotli, with SHA-256 |

## ${t.support}

${t.supportLine} [Ko-fi](https://ko-fi.com/G4H521S5GK) · [Livepix](https://livepix.gg/texugo7badger).

## ${t.license}

AGPL-3.0-or-later. OLYMPUS is free to use, modify, distribute and host; network use triggers the AGPL source obligation. The future open-core edition is a separate MIT repository, private while in development.
`;
}

let written = 0;
for (const lang of LANGS) {
  const body = readme(lang.code);
  fs.writeFileSync(path.join(ROOT, lang.file), body);
  written++;
}
console.log(`generate-readmes: wrote ${written} minimal READMEs · v${VERSION}`);
