#!/usr/bin/env node
/**
 * generate-readmes.mjs — v0.1.23: the eight READMEs and the language buttons.
 *
 * One source (the T table) writes README.pt-BR/es/fr/de/ja/zh/ar.md plus the
 * self-hosted SVG switcher. The English README stays canonical and full; the
 * localized READMEs are a complete landing page (what/install/use/economy/
 * docs/license) with a pointer to the canonical docs, never a broken stub.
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
];

const WHAT_TITLE = {
  en: 'What is OLYMPUS',
  'pt-BR': 'O que é o OLYMPUS',
  es: 'Qué es OLYMPUS',
  fr: "Qu'est-ce qu'OLYMPUS",
  de: 'Was ist OLYMPUS',
  ja: 'OLYMPUS とは',
  zh: '什么是 OLYMPUS',
  ar: 'ما هو أوليمبوس',
};

const T = {
  en: {
    tagline: 'Low-cost. Excellent quality. Always free.',
    latest: `v${VERSION} — Global OLYMPUS & Economy. Arabic (RTL) joins the seven languages; the README now speaks all eight; the economy flowchart shows where every dollar goes.`,
    what: 'A standalone Electron desktop app that runs 10 gods + 61 demigods on your own machine, plans with Apollo, walks with Atlas, and keeps the brain in a local vault.',
    install: 'Install',
    use: 'Use',
    useText: 'Start the desktop app, pick a strategy, and ask Apollo. The interview sets the budget; the walk reports predicted vs actual.',
    economy: 'Economy — 30 days, honestly',
    economyText: '$40 subscription · $190 reported AI/model value · ~$113–125 OLYMPUS ledger list value. The difference is cache, routing, cheap lanes, free/local work and small hops. Step cost / list value / invoice unknown — never a fake sum.',
    docs: 'Docs',
    docsText: 'TOKEN-ECONOMY.md · WORKFLOW.md · LOCAL-LLM.md · EDITORS.md · the English README is the canonical full reference.',
    license: 'License',
    note: 'The English README is the canonical full documentation.',
  },
  'pt-BR': {
    tagline: 'Custo baixo. Qualidade excelente. Sempre livre.',
    latest: `v${VERSION} — OLYMPUS Global e Economia. O árabe (RTL) junta-se às sete línguas; o README fala as oito; o fluxograma da economia mostra para onde vai cada dólar.`,
    what: 'Uma app Electron autónoma que corre 10 deuses + 61 semideuses na tua máquina, planeia com Apolo, caminha com Atlas e guarda o cérebro num vault local.',
    install: 'Instalar',
    use: 'Usar',
    useText: 'Abre a app, escolhe uma estratégia e pergunta ao Apolo. A entrevista define o orçamento; o walk mostra previsto vs real.',
    economy: 'Economia — 30 dias, com honestidade',
    economyText: '$40 de assinatura · $190 de valor de AI/modelos reportado · ~$113–125 de list value no ledger do OLYMPUS. A diferença é cache, routing, lanes baratas, trabalho free/local e hops pequenos. Step / list / invoice unknown — nunca uma soma falsa.',
    docs: 'Documentação',
    docsText: 'TOKEN-ECONOMY.md · WORKFLOW.md · LOCAL-LLM.md · EDITORS.md · o README inglês é a referência completa.',
    license: 'Licença',
    note: 'Este é o README em português; a documentação completa canónica é o README.md.',
  },
  es: {
    tagline: 'Bajo coste. Excelente calidad. Siempre libre.',
    latest: `v${VERSION} — OLYMPUS Global y Economía. El árabe (RTL) se une a los siete idiomas; el README habla los ocho; el diagrama de la economía muestra a dónde va cada dólar.`,
    what: 'Una app Electron autónoma que ejecuta 10 dioses + 61 semidioses en tu máquina, planifica con Apolo, camina con Atlas y guarda el cerebro en un vault local.',
    install: 'Instalar',
    use: 'Usar',
    useText: 'Abre la app, elige una estrategia y pregunta a Apolo. La entrevista fija el presupuesto; el walk muestra previsto vs real.',
    economy: 'Economía — 30 días, con honestidad',
    economyText: '$40 de suscripción · $190 de valor de IA/modelos reportado · ~$113–125 de list value en el ledger de OLYMPUS. La diferencia es caché, routing, lanes baratas, trabajo free/local y hops pequeños. Step / list / invoice unknown — nunca una suma falsa.',
    docs: 'Documentación',
    docsText: 'TOKEN-ECONOMY.md · WORKFLOW.md · LOCAL-LLM.md · EDITORS.md · el README en inglés es la referencia completa.',
    license: 'Licencia',
    note: 'Este es el README en español; la documentación completa canónica es README.md.',
  },
  fr: {
    tagline: 'Coût faible. Excellente qualité. Toujours libre.',
    latest: `v${VERSION} — OLYMPUS Global & Économie. L'arabe (RTL) rejoint les sept langues ; le README parle les huit ; le schéma de l'économie montre où va chaque dollar.`,
    what: "Une app Electron autonome qui fait tourner 10 dieux + 61 demi-dieux sur votre machine, planifie avec Apollon, marche avec Atlas et garde le cerveau dans un vault local.",
    install: 'Installer',
    use: 'Utiliser',
    useText: "Ouvrez l'app, choisissez une stratégie et demandez à Apollon. L'entretien fixe le budget ; le walk montre prévu vs réel.",
    economy: "Économie — 30 jours, honnêtement",
    economyText: "40 $ d'abonnement · 190 $ de valeur IA/modèles rapportée · ~113–125 $ de list value dans le ledger OLYMPUS. La différence : cache, routing, lanes bon marché, travail free/local et petits hops. Step / list / invoice unknown — jamais une somme fausse.",
    docs: 'Documentation',
    docsText: "TOKEN-ECONOMY.md · WORKFLOW.md · LOCAL-LLM.md · EDITORS.md · le README anglais est la référence complète.",
    license: 'Licence',
    note: 'Ceci est le README français ; la documentation complète canonique est README.md.',
  },
  de: {
    tagline: 'Geringe Kosten. Exzellente Qualität. Immer frei.',
    latest: `v${VERSION} — Globales OLYMPUS & Wirtschaft. Arabisch (RTL) kommt zu den sieben Sprachen; das README spricht alle acht; das Wirtschaftsdiagramm zeigt, wohin jeder Dollar geht.`,
    what: 'Eine eigenständige Electron-App, die 10 Götter + 61 Halbgötter auf deiner Maschine ausführt, mit Apollo plant, mit Atlas läuft und das Gehirn in einem lokalen Vault hält.',
    install: 'Installieren',
    use: 'Benutzen',
    useText: 'Öffne die App, wähle eine Strategie und frag Apollo. Das Interview setzt das Budget; der Walk zeigt Prognose vs. Ist.',
    economy: 'Wirtschaft — 30 Tage, ehrlich',
    economyText: '40 $ Abo · 190 $ gemeldeter KI-/Modellwert · ~113–125 $ List Value im OLYMPUS-Ledger. Die Differenz: Cache, Routing, günstige Lanes, Free/Local-Arbeit und kleine Hops. Step / list / invoice unknown — niemals eine falsche Summe.',
    docs: 'Dokumentation',
    docsText: 'TOKEN-ECONOMY.md · WORKFLOW.md · LOCAL-LLM.md · EDITORS.md · das englische README ist die vollständige Referenz.',
    license: 'Lizenz',
    note: 'Dies ist das deutsche README; die kanonische vollständige Dokumentation ist README.md.',
  },
  ja: {
    tagline: '低コスト。高品質。いつでも自由。',
    latest: `v${VERSION} — グローバル OLYMPUS と経済。アラビア語（RTL）が7言語に加わり、README は8言語に。経済図はすべてのドルの流れを示します。`,
    what: '10の神と61の半神をあなたのマシンで動かす独立型 Electron アプリ。Apollo が計画し、Atlas が歩き、脳はローカル Vault に残ります。',
    install: 'インストール',
    use: '使い方',
    useText: 'アプリを開き、戦略を選び、Apollo に聞いてください。インタビューが予算を決め、walk が予測と実績を比べます。',
    economy: '経済 — 30日間を正直に',
    economyText: '月40ドルの購読 · 報告された AI/モデル価値 190ドル · OLYMPUS 台帳の list value 約113〜125ドル。差はキャッシュ、ルーティング、安いレーン、無料/ローカル作業、小さな hop によるもの。Step / list / invoice unknown — 偽の合計はしません。',
    docs: 'ドキュメント',
    docsText: 'TOKEN-ECONOMY.md · WORKFLOW.md · LOCAL-LLM.md · EDITORS.md · 英語 README が完全なリファレンスです。',
    license: 'ライセンス',
    note: 'これは日本語 README です。正式な完全ドキュメントは README.md です。',
  },
  zh: {
    tagline: '低成本。高品质。始终自由。',
    latest: `v${VERSION} — 全球 OLYMPUS 与经济。阿拉伯语（RTL）加入七种语言；README 支持八种语言；经济流程图展示每一美元的流向。`,
    what: '一个独立 Electron 应用，在你自己的机器上运行 10 位神与 61 位半神；Apollo 规划，Atlas 行走，大脑保存在本地 Vault。',
    install: '安装',
    use: '使用',
    useText: '打开应用，选择策略，询问 Apollo。访谈确定预算；walk 对比预测与实际。',
    economy: '经济 — 30 天，诚实呈现',
    economyText: '40 美元订阅 · 190 美元报告的 AI/模型价值 · OLYMPUS 账本约 113–125 美元 list value。差额来自缓存、路由、便宜通道、免费/本地工作和较小的 hop。Step / list / invoice unknown——绝不虚构总和。',
    docs: '文档',
    docsText: 'TOKEN-ECONOMY.md · WORKFLOW.md · LOCAL-LLM.md · EDITORS.md · 英文 README 是完整参考。',
    license: '许可证',
    note: '这是中文 README；正式完整文档是 README.md。',
  },
  ar: {
    tagline: 'تكلفة منخفضة. جودة ممتازة. حر دائمًا.',
    latest: `v${VERSION} — أوليمبوس العالمي والاقتصاد. العربية (RTL) تنضم إلى اللغات السبع؛ README يتحدث ثماني لغات؛ ومخطط الاقتصاد يوضح أين يذهب كل دولار.`,
    what: 'تطبيق Electron مستقل يشغّل 10 آلهة و61 نصف إله على جهازك؛ أبولو يخطط، أطلس يسير، والدماغ يبقى في خزنة محلية.',
    install: 'التثبيت',
    use: 'الاستخدام',
    useText: 'افتح التطبيق، اختر استراتيجية، واسأل أبولو. المقابلة تحدد الميزانية؛ والمسار يقارن المتوقع بالفعلي.',
    economy: 'الاقتصاد — 30 يومًا بصدق',
    economyText: 'اشتراك 40 دولارًا · قيمة AI/النماذج المبلّغ عنها 190 دولارًا · قيمة قائمة في دفتر أوليمبوس نحو 113–125 دولارًا. الفرق من التخزين المؤقت والتوجيه والمسارات الرخيصة والعمل المجاني/المحلي والخطوات الصغيرة. التكلفة/القائمة/الفاتورة غير معروفة — لا مجموع مزيف.',
    docs: 'الوثائق',
    docsText: 'TOKEN-ECONOMY.md · WORKFLOW.md · LOCAL-LLM.md · EDITORS.md · README الإنجليزي هو المرجع الكامل.',
    license: 'الرخصة',
    note: 'هذا README بالعربية؛ الوثائق الكاملة المعتمدة هي README.md.',
  },
};

const INSTALL = [
  '```bash',
  'git clone https://github.com/texugo7badger/OLYMPUS.git',
  'cd OLYMPUS',
  'npm ci',
  'node bin/olympus.js install',
  'node bin/olympus.js start',
  '```',
].join('\n');

const sw = LANGS.map((l) =>
  `<a href="${l.file}"><img src="public/diagrams/lang-${l.code}.svg" alt="${l.native}" height="26"></a>`,
).join('\n  ');

function readme(code) {
  const t = T[code];
  const rtl = code === 'ar';
  const body = `# OLYMPUS — ${t.tagline}

<img src="public/header.svg" alt="OLYMPUS" width="100%">

<p align="center">
  ${sw}
</p>

> **${t.latest}**

## ${WHAT_TITLE[code]}

${t.what}

## ${t.install}

${INSTALL}

## ${t.use}

${t.useText}

## ${t.economy}

<img src="public/diagrams/economy-flow.svg" alt="Economy flow: prompt → plan → hop → model → cache/short-circuit → cost" width="100%">

${t.economyText}

## ${t.docs}

${t.docsText}

## ${t.license}

AGPL-3.0-or-later. See [LICENSE](LICENSE).

> ${t.note}
`;
  return rtl ? `<div dir="rtl">\n\n${body}\n</div>\n` : body;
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

const economy = `<svg width="1200" height="540" viewBox="0 0 1200 540" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Where the OLYMPUS economy comes from">
  <rect width="1200" height="540" fill="#0B0E14"/>
  <text x="60" y="58" font-family="ui-monospace, Menlo, monospace" font-size="22" fill="#D4A574" letter-spacing="3">WHERE THE ECONOMY COMES FROM</text>
  <text x="60" y="84" font-family="ui-monospace, Menlo, monospace" font-size="11" fill="#8A93A6">prompt → plan → hop → model → cache / short-circuit → cost · step / list / invoice unknown</text>

  <g font-family="ui-monospace, Menlo, monospace">
    <rect x="60" y="130" width="190" height="110" rx="10" fill="#111722" stroke="#D4A574" stroke-opacity="0.35"/>
    <text x="155" y="165" text-anchor="middle" font-size="13" fill="#E8E4DC">PROMPT</text>
    <text x="155" y="190" text-anchor="middle" font-size="9" fill="#8A93A6">user intent + attachments</text>
    <text x="155" y="210" text-anchor="middle" font-size="9" fill="#8A93A6">interview: budget + mode</text>

    <rect x="290" y="130" width="190" height="110" rx="10" fill="#111722" stroke="#6BAEB5" stroke-opacity="0.35"/>
    <text x="385" y="165" text-anchor="middle" font-size="13" fill="#E8E4DC">APOLLO PLAN</text>
    <text x="385" y="190" text-anchor="middle" font-size="9" fill="#8A93A6">DAG · per-hop budget</text>
    <text x="385" y="210" text-anchor="middle" font-size="9" fill="#8A93A6">forecast before the walk</text>

    <rect x="520" y="130" width="190" height="110" rx="10" fill="#111722" stroke="#7BAE8E" stroke-opacity="0.35"/>
    <text x="615" y="165" text-anchor="middle" font-size="13" fill="#E8E4DC">HOP</text>
    <text x="615" y="190" text-anchor="middle" font-size="9" fill="#8A93A6">god + model lane</text>
    <text x="615" y="210" text-anchor="middle" font-size="9" fill="#8A93A6">tokens, tools, wall clock</text>

    <rect x="750" y="130" width="190" height="110" rx="10" fill="#111722" stroke="#B79BE0" stroke-opacity="0.35"/>
    <text x="845" y="165" text-anchor="middle" font-size="13" fill="#E8E4DC">CACHE / SHORT-CIRCUIT</text>
    <text x="845" y="190" text-anchor="middle" font-size="9" fill="#8A93A6">same work, fewer tokens</text>
    <text x="845" y="210" text-anchor="middle" font-size="9" fill="#8A93A6">proven instinct, no re-plan</text>

    <rect x="980" y="130" width="160" height="110" rx="10" fill="#111722" stroke="#D4A574" stroke-opacity="0.35"/>
    <text x="1060" y="165" text-anchor="middle" font-size="13" fill="#E8E4DC">COST</text>
    <text x="1060" y="190" text-anchor="middle" font-size="9" fill="#8A93A6">step cost</text>
    <text x="1060" y="210" text-anchor="middle" font-size="9" fill="#8A93A6">list value</text>
  </g>

  <g stroke="#D4A574" stroke-opacity="0.35" stroke-width="1.2" fill="none">
    <path d="M250 185 H290"/><path d="M480 185 H520"/><path d="M710 185 H750"/><path d="M940 185 H980"/>
  </g>
  <g fill="#D4A574"><path d="M286 181 l8 4 -8 4z"/><path d="M516 181 l8 4 -8 4z"/><path d="M746 181 l8 4 -8 4z"/><path d="M976 181 l8 4 -8 4z"/></g>

  <line x1="60" y1="300" x2="1140" y2="300" stroke="#D4A574" stroke-opacity="0.12"/>
  <g font-family="ui-monospace, Menlo, monospace">
    <text x="60" y="338" font-size="11" fill="#8A93A6">30 DAYS ON THIS MACHINE</text>
    <text x="60" y="382" font-size="26" fill="#D4A574">$40</text>
    <text x="60" y="404" font-size="10" fill="#8A93A6">subscription</text>
    <text x="300" y="382" font-size="26" fill="#6BAEB5">$190</text>
    <text x="300" y="404" font-size="10" fill="#8A93A6">reported AI/model value</text>
    <text x="600" y="382" font-size="26" fill="#7BAE8E">~$113–125</text>
    <text x="600" y="404" font-size="10" fill="#8A93A6">OLYMPUS ledger list value</text>
    <text x="900" y="382" font-size="26" fill="#E8E4DC">~$65–85</text>
    <text x="900" y="404" font-size="10" fill="#8A93A6">explained by cache, routing,</text>
    <text x="900" y="418" font-size="10" fill="#8A93A6">cheap lanes, local work, small hops</text>
  </g>
  <rect x="60" y="455" width="1080" height="48" rx="8" fill="#111722" stroke="#D4A574" stroke-opacity="0.2"/>
  <text x="600" y="484" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="11" fill="#8A93A6">STEP COST is the provider's own per-step field · LIST VALUE is the public catalogue price · INVOICE IS UNKNOWN — never a silent sum</text>
</svg>
`;

fs.mkdirSync(path.join(ROOT, 'public', 'diagrams'), { recursive: true });
for (const l of LANGS) {
  if (l.code === 'en') continue;
  fs.writeFileSync(path.join(ROOT, l.file), readme(l.code));
  console.log('wrote', l.file);
}
for (const l of LANGS) {
  fs.writeFileSync(path.join(ROOT, 'public', 'diagrams', `lang-${l.code}.svg`), langSvg(l.native, l.code));
}
fs.writeFileSync(path.join(ROOT, 'public', 'diagrams', 'economy-flow.svg'), economy);
console.log('wrote 8 language buttons + economy-flow.svg');
