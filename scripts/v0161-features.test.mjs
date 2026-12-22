#!/usr/bin/env node
/**
 * v0161-features.test.mjs — v0.1.61: Korean (9th language), OpenCode 2.6.6,
 * leaked-Portuguese cleanup, packaged opt-in MCP kit and minimal docs.
 *
 * Run: npx tsx scripts/v0161-features.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ' — ' + String(detail).slice(0, 240)}`);
  if (!ok) failures++;
}

// ── OpenCode 2.6.7 + mock gate ──────────────────────────────────────────────
const pkg = JSON.parse(read('package.json'));
check('OC1: @opencode/cli and @opencode/plugin pinned to 2.6.7',
  pkg.dependencies['@opencode/cli'] === '2.6.7' && pkg.dependencies['@opencode/plugin'] === '2.6.7',
  `${pkg.dependencies['@opencode/cli']} / ${pkg.dependencies['@opencode/plugin']}`);
const gate = read('scripts/opencode-gate.mjs');
check('OC2: gate supports --probe mock (local OpenAI-compatible, no quota)',
  /--probe mock/.test(gate) && /mockServer/.test(gate) && /chat\/completions/.test(gate) && /mock-probe/.test(gate) && /'mock\/probe'/.test(gate));
const notes = JSON.parse(read('public/patch-notes.json'));
check('OC3: patch notes record the approved 2.6.7 gate',
  notes.opencode.tested === '2.6.7' && notes.opencode.gate === 'approved' && /probe mock/.test(notes.opencode.gateCommand),
  JSON.stringify(notes.opencode).slice(0, 160));
const reportPath = path.join(process.env.HOME || '', '.olympus', 'opencode-updates', '2.6.7', 'report.json');
if (fs.existsSync(reportPath)) {
  const report = JSON.parse(fs.readFileSync(reportPath, 'utf-8'));
  check('OC4: 2.6.7 gate report is approved with the mock probe',
    report.approved === true && report.probe === 'mock' && report.checks.every((c) => c.ok),
    JSON.stringify({ approved: report.approved, probe: report.probe, failed: report.checks.filter((c) => !c.ok).map((c) => c.name) }));
}

// ── Korean: the complete 9th language ───────────────────────────────────────
const i18n = await import('../src/lib/i18n.ts');
const koMod = await import('../src/lib/i18n-ko.ts');
check('KO1: nine languages registered, Korean last with ko-KR speech',
  i18n.LANGUAGES.length === 9 && i18n.LANGUAGES.some((l) => l.id === 'ko' && l.label === '한국어' && l.speech === 'ko-KR'),
  i18n.LANGUAGES.map((l) => l.id).join(','));
const sampleKeys = ['nav.apollo', 'terminal.placeholder', 'settings.title', 'cost.title', 'browser.back', 'limits.title', 'wiz.title', 'ms.title', 'menu.taskSheet', 'patch.opencode', 'logs.identity', 'm.identical', 'projects.brief', 'surface.patchNotes'];
const koSamples = sampleKeys.map((k) => [k, i18n.t(k, 'ko')]);
check('KO2: t() resolves Korean across every dictionary family',
  koSamples.every(([k, v]) => v && v !== k && (/[\uac00-\ud7af]/.test(v) || /^(Apollo|MCP|OpenCode|URL|README|git)/.test(v))),
  koSamples.filter(([k, v]) => !v || v === k || (!/[\uac00-\ud7af]/.test(v) && !/^(Apollo|MCP|OpenCode|URL|README|git)/.test(v))).map(([k, v]) => `${k}=${v}`).join(', '));
const koDict = koMod.KO_DICT;
const noHangul = Object.entries(koDict).filter(([, v]) => !/[\uac00-\ud7af]/.test(String(v))).map(([k]) => k);
const allowedNoHangul = new Set(['common.readme', 'god.mcps', 'status.apis', 'nav.apollo', 'term.placeholder', 'm.git', 'menu.url', 'patch.opencode']);
check('KO3: complete KO_DICT (>= 1000 keys) with Hangul values and preserved placeholders',
  Object.keys(koDict).length >= 1000 && noHangul.every((k) => allowedNoHangul.has(k)),
  `${Object.keys(koDict).length} keys; non-Hangul: ${noHangul.slice(0, 10).join(',')}`);
const { activityText } = await import('../src/lib/i18n-activity.ts');
const { intelText } = await import('../src/lib/i18n-intel.ts');
const { learningCopy } = await import('../src/lib/i18n-learning.ts');
check('KO4: activity, intel and learning copy are Korean',
  /[\uac00-\ud7af]/.test(activityText('ko').title) && /[\uac00-\ud7af]/.test(intelText('ko').title)
  && /[\uac00-\ud7af]/.test(learningCopy('ko')('learn.skillRecGap', { points: 12, more: 2 }))
  && learningCopy('ko')('learn.skillRecGap', { points: 12, more: 2 }).includes('12'));
check('KO5: god names, domains, categories and search understand Korean',
  i18n.godName('apollo', 'ko') === '아폴론' && /계획/.test(i18n.godDomain('apollo', 'ko'))
  && /갤러리/.test(i18n.categoryName('Image gallery', 'ko')) && i18n.searchTerms('갤러리', 'ko').some((t) => t.includes('gallery')));
// landing i18n
const landingSrc = read('landing/i18n.js').replace('window.OLY_I18N =', 'window.__I = I; window.OLY_I18N =');
const sandbox = {
  document: { readyState: 'loading', addEventListener: () => {}, documentElement: {}, querySelectorAll: () => [], querySelector: () => null, getElementById: () => null, title: '' },
  navigator: { language: 'ko-KR' }, location: { search: '' }, localStorage: { getItem: () => null, setItem: () => {} }, URLSearchParams, console,
};
sandbox.window = sandbox;
vm.runInNewContext(landingSrc, sandbox);
const landingEn = sandbox.__I.en; const landingKo = sandbox.__I.ko;
check('KO6: landing carries Korean with full key parity',
  !!landingKo && Object.keys(landingEn).length === Object.keys(landingKo).length && Object.keys(landingEn).every((k) => typeof landingKo[k] === 'string' && landingKo[k].trim()) && /한국어/.test(read('landing/index.html')),
  `${Object.keys(landingKo || {}).length}/${Object.keys(landingEn).length}`);
const readmeKo = read('README.ko.md');
check('KO7: README.ko.md exists with the full section set and version stamp',
  /OLYMPUS v0\.\d+\.\d+ · README\.ko\.md/.test(readmeKo) && (readmeKo.match(/^## /gm) || []).length === (read('README.md').match(/^## /gm) || []).length
  && readmeKo.includes('public/diagrams/core-flow-en.svg'));
check('KO8: Android setup, labels and languages diagram carry Korean',
  /ko:\s*\{/.test(read('android/assets/setup.html')) && /<option value="ko">한국어<\/option>/.test(read('android/assets/setup.html'))
  && !!JSON.parse(read('scripts/core-flow-labels.json')).ko?.title && /한국어/.test(read('public/diagrams/languages.svg')));

// ── Leaked Portuguese cleanup ───────────────────────────────────────────────
const leaks = [
  ['src/components/olympus/project-profile-card.tsx', /mover para 09_Archive|projeto arquivado/],
  ['src/components/olympus/immersive-panel.tsx', /abrir task sheet|>fechar<|mova o mouse para atrair/],
  ['src/components/olympus/logs-dashboard.tsx', /Nenhum modelo no recorte|Conta GO|Loadout declarado|nenhuma quarentena|copiar json|janela estimada|>modelo</],
  ['src/components/olympus/screen-stage.tsx', /Preview do projeto|Tela dividida|Tela esquerda|Tela direita|juntar ou dividir|expandir esta tela/],
  ['src/components/olympus/god-live-activity.tsx', /Atividade ao vivo|deus\(es\) trabalhando|todos os projetos|Sem atividade registrada/],
  ['src/app/m/widget/page.tsx', /'agora'|Abrir o app mobile/],
  ['src/app/m/page.tsx', /Nova tarefa: continue o projeto/],
  ['src/components/olympus/learning-detail-modal.tsx', /Pronto para o curto-circuito|Faltam \$\{/],
];
for (const [rel, re] of leaks) check(`PT: no leaked Portuguese in ${path.basename(rel)}`, !re.test(read(rel)));
check('PT: learning route localizes summaries/recommendations via learningCopy',
  /learningCopy/.test(read('src/app/api/olympus/learning/recent/route.ts')) && !/confiança|cofre|curto-circuitar/.test(read('src/app/api/olympus/learning/recent/route.ts')));

// ── MCP kit packaged + HOME isolation in tests ──────────────────────────────
const sync = read('scripts/sync-standalone-assets.mjs');
const builder = read('electron-builder.yml');
const verify = read('scripts/verify-standalone.mjs');
check('MCP1: opt-in MCP kit files ship in the standalone and package',
  ['mcp-guide-server.mjs', 'olympus-guide-lib.mjs', 'guide-data.mjs', 'install-olympus-guide.mjs', 'kits/olympus-guide/SKILL.md', 'docs/guide.html'].every((f) => sync.includes(f) && builder.includes(f) || sync.includes(f))
  && builder.includes('scripts/mcp-guide-server.mjs') && builder.includes('scripts/olympus-guide-lib.mjs')
  && verify.includes('packaged MCP kit'));
const craftServer = read('scripts/mcp-craft-server.mjs');
check('MCP2: MCP servers honor OLYMPUS_HOME and tests isolate HOME',
  /const OLYMPUS_HOME = process\.env\.OLYMPUS_HOME/.test(craftServer) && /OLYMPUS_HOME, 'craft-mcp'/.test(craftServer)
  && /HOME: home, OLYMPUS_HOME: home/.test(read('scripts/craft-apps.test.mjs'))
  && /isolatedHome/.test(read('scripts/olympus-guide.test.mjs')));

// ── Minimal docs ────────────────────────────────────────────────────────────
const agents = read('AGENTS.md');
const contributing = read('CONTRIBUTING.md');
check('DOC1: AGENTS.md and CONTRIBUTING.md are minimal',
  Buffer.byteLength(agents) < 8000 && Buffer.byteLength(contributing) < 4000,
  `AGENTS=${Buffer.byteLength(agents)}B CONTRIBUTING=${Buffer.byteLength(contributing)}B`);
check('DOC2: AGENTS.md keeps the standing rules and live census',
  /61 demigods/.test(agents) && /71 agents/.test(agents) && /Sessions are lanes; the disk carries the campaign/.test(agents)
  && /PARKS on exhaustion/.test(agents) && /captured\s+(?:bash\s+)?output\s+alone/i.test(agents) && /#105/.test(agents)
  && /unverified — no probe evidence/.test(agents) && /_archive|archived/i.test(agents));

console.log(failures ? `\nv0161-features: ${failures} failure(s)` : '\nv0161-features: all checks passed');
process.exit(failures ? 1 : 0);
