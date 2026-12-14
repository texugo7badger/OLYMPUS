#!/usr/bin/env node
/**
 * core-flow-svg.mjs — v0.1.25: the core-flow infographic, eight languages.
 *
 * One call end to end: OLYMPUS on top of OpenCode v2, Apollo/Atlas, Symphony,
 * the hop runtime, VaultBrain/RAG, RLM, verification, memory, and the measured
 * $40 / $190 / ~$113–125 cost story. Technical identifiers stay universal;
 * section titles and the cost labels are localized.
 *
 * Usage: node scripts/generate-core-flow.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf-8').trim();
const LABELS = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts', 'core-flow-labels.json'), 'utf-8'));
const LANGS = ['en', 'pt-BR', 'es', 'fr', 'de', 'ja', 'zh', 'ar'];

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const T = (x, y, s, o = {}) =>
  `<text x="${x}" y="${y}" font-family="${o.family || 'ui-monospace, SFMono-Regular, Menlo, monospace'}" font-size="${o.size || 11}" font-weight="${o.weight || 400}" fill="${o.fill || '#8A93A6'}"${o.anchor ? ` text-anchor="${o.anchor}"` : ''}${o.opacity ? ` opacity="${o.opacity}"` : ''}${o.rtl ? ' direction="rtl"' : ''}>${esc(s)}</text>`;
const BOX = (x, y, w, h, stroke = '#D4A574', fill = '#111722', extra = '') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${fill}" stroke="${stroke}" stroke-opacity="0.28" ${extra}/>`;
const LINE = (x1, y1, x2, y2, stroke = '#D4A574', op = 0.3) =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-opacity="${op}" />`;
const ARROW = (x, y1, y2, color = '#D4A574') =>
  `<path d="M${x} ${y1} V${y2}" stroke="${color}" stroke-opacity="0.35" fill="none" stroke-width="1.3"/><path d="M${x - 3} ${y2 - 5} l3 5 3 -5z" fill="${color}" opacity="0.7"/>`;

function build(code) {
  const L = LABELS[code] ?? LABELS.en;
  const rtl = code === 'ar';
  const body = [];
  const add = (s) => body.push(s);

  // Header
  add(`<rect width="1800" height="1000" fill="#0B0E14"/>`);
  add(T(60, 62, L.title, { size: 30, weight: 700, fill: '#E8E4DC' }));
  add(T(60, 92, L.subtitle, { size: 13, fill: '#8A93A6' }));
  add(T(1740, 58, `v${VERSION}`, { size: 12, weight: 700, fill: '#D4A574', anchor: 'end' }));
  add(T(1740, 80, 'OpenCode v2 underneath', { size: 10, fill: '#6BAEB5', anchor: 'end' }));
  add(LINE(60, 110, 1740, 110, '#D4A574', 0.12));

  // Left: brain
  add(BOX(60, 132, 430, 240, '#B79BE0'));
  add(T(82, 162, L.brainTitle, { size: 15, weight: 700, fill: '#B79BE0' }));
  add(T(82, 190, '79 seed + empirical instincts · 51 knowledge notes', { size: 10.5, fill: '#D6DEE5' }));
  add(T(82, 210, 'skill index: 378 docs · TF-IDF cosine search', { size: 10.5, fill: '#D6DEE5' }));
  add(T(82, 236, 'RAG: FTS5 + 768d nomic-embed-text:v1.5 + RRF', { size: 10.5, fill: '#D6DEE5' }));
  add(T(82, 256, '644 docs → 1,032 chunks / 14.3 MB · P@5 100% vs 73% FTS', { size: 10, fill: '#8A93A6' }));
  add(T(82, 276, 'query p95 235–286 ms (measured v0.1.3)', { size: 10, fill: '#8A93A6' }));
  add(T(82, 302, 'RLM opt-in: depth ≤2 · ≤4 children · budget-capped', { size: 10.5, fill: '#6BAEB5' }));
  add(T(82, 322, 'OLYMPUS_RLM=1 · child budget ≤ parent · cycles rejected', { size: 10, fill: '#8A93A6' }));
  add(T(82, 350, 'The brain is on disk, not in a session.', { size: 10, fill: '#D4A574', opacity: 0.9 }));

  // Left: control plane
  add(BOX(60, 392, 430, 310, '#7BAE8E'));
  add(T(82, 422, L.controlTitle, { size: 15, weight: 700, fill: '#7BAE8E' }));
  add(T(82, 450, '10 gods + 61 demigods = 71 agents', { size: 10.5, fill: '#D6DEE5' }));
  add(T(82, 470, 'Apollo: the only god who talks to you', { size: 10.5, fill: '#D6DEE5' }));
  add(T(82, 490, 'Atlas: dispatches the DAG; verification decides', { size: 10.5, fill: '#D6DEE5' }));
  add(T(82, 516, 'Symphony: VibrationalSignature per dispatch', { size: 10.5, fill: '#D6DEE5' }));
  add(T(82, 536, '8,235 outcomes → 609 signatures · 0 fake shortcuts', { size: 10, fill: '#8A93A6' }));
  add(T(82, 562, 'Hop runtime: 20 min base → 40 min hard cap', { size: 10.5, fill: '#D6DEE5' }));
  add(T(82, 582, 'tools 60/120 · output 16k/64k · campaign 120 min', { size: 10, fill: '#8A93A6' }));
  add(T(82, 608, 'A long hop extends only while output is flowing.', { size: 10, fill: '#D4A574' }));
  add(T(82, 628, 'A stuck hop parks; it is never silently retried forever.', { size: 10, fill: '#8A93A6' }));
  add(T(82, 656, 'Park → named cause → resume from disk.', { size: 10.5, fill: '#D6DEE5' }));
  add(T(82, 682, 'The campaign is a DAG on disk, not one chat.', { size: 10, fill: '#D4A574', opacity: 0.9 }));

  // Left: engine (base)
  add(BOX(60, 722, 430, 180, '#6BAEB5', '#0D1A20', 'stroke-width="1.6"'));
  add(T(82, 752, L.engineTitle, { size: 15, weight: 700, fill: '#6BAEB5' }));
  add(T(82, 780, 'sessions · model lanes · tools · MCP · SSE · config', { size: 10.5, fill: '#D6DEE5' }));
  add(T(82, 800, 'OpenCode 2.4.5 pinned · 39 curated MCP tools', { size: 10.5, fill: '#D6DEE5' }));
  add(T(82, 826, 'OLYMPUS rides on top — it does not replace OpenCode.', { size: 10.5, fill: '#D4A574', weight: 700 }));
  add(T(82, 850, 'The engine owns the model call; OLYMPUS owns the plan,', { size: 10, fill: '#8A93A6' }));
  add(T(82, 868, 'the vault, the dispatch and the verification.', { size: 10, fill: '#8A93A6' }));

  // Center: example call
  add(T(540, 162, L.exampleTitle, { size: 16, weight: 700, fill: '#D4A574' }));
  const steps = [
    { title: L.s1, color: '#D4A574', lines: ['“Add a premium card to the AIME library.”', 'project aime · strategy GO Balanced · 8h'] },
    { title: L.s2, color: '#6BAEB5', lines: ['Apollo interviews: strategy, time, mode', 'forecast: list value, invoice unknown'] },
    { title: L.s3, color: '#7BAE8E', lines: ['card-law → card-core → design-review → report', 'each hop: god, model, budget, artifacts on disk'] },
    { title: L.s4, color: '#B79BE0', lines: ['Athena/Dionysus → RAG top-k → Symphony signature', 'demigod + tools/MCP → artifact on disk', 'measured example: 20–35 min/hop, output flowing'] },
    { title: L.s5, color: '#C4A265', lines: ['OLYMPUS_RLM=1 · depth ≤2 · ≤4 children', 'child budgets ≤ parent · plan-time cycle rejection'] },
    { title: L.s6, color: '#7BAE8E', lines: ['tsc · lint · build · artifacts', 'deterministic first · park names cause · resume from disk'] },
    { title: L.s7, color: '#D4A574', lines: ['A/M/D/R files · predicted vs actual', 'empirical instinct: samples + confidence', 'next call is cheaper / faster'] },
  ];
  let y = 192;
  steps.forEach((s, i) => {
    const h = i === 3 ? 110 : 86;
    add(BOX(540, y, 640, h, s.color, '#0F141B'));
    add(`<circle cx="568" cy="${y + 24}" r="13" fill="${s.color}" fill-opacity="0.14" stroke="${s.color}" stroke-opacity="0.55"/>`);
    add(T(568, y + 29, String(i + 1), { size: 12, weight: 700, fill: s.color, anchor: 'middle' }));
    add(T(594, y + 27, s.title, { size: 13, weight: 700, fill: s.color }));
    s.lines.forEach((line, j) => add(T(594, y + 50 + j * 17, line, { size: 10.5, fill: j === 0 ? '#D6DEE5' : '#8A93A6' })));
    if (i < steps.length - 1) add(ARROW(568, y + h, y + h + 12, s.color));
    y += h + 12;
  });

  // Right: cost
  add(BOX(1220, 132, 520, 420, '#D4A574'));
  add(T(1242, 162, L.costTitle, { size: 15, weight: 700, fill: '#D4A574' }));
  add(T(1242, 186, '30 days on this machine · list values, not a bill', { size: 10, fill: '#8A93A6' }));
  const bars = [
    { y: 215, label: L.costSub, value: 40, w: 88, pct: '21.1% of $190', color: '#D4A574' },
    { y: 270, label: L.costReported, value: 190, w: 420, pct: '100%', color: '#6BAEB5' },
    { y: 325, label: L.costLedger, value: '~$113–125', w: 264, pct: '59.5–65.8%', color: '#7BAE8E' },
    { y: 380, label: L.costDiff, value: '$65–77', w: 160, pct: '34.2–40.5%', color: '#B79BE0' },
  ];
  bars.forEach((b) => {
    add(T(1242, b.y, b.label, { size: 10.5, fill: '#D6DEE5' }));
    add(`<rect x="1242" y="${b.y + 8}" width="${b.w}" height="16" rx="4" fill="${b.color}" fill-opacity="0.18" stroke="${b.color}" stroke-opacity="0.35"/>`);
    add(T(1252, b.y + 20, String(b.value), { size: 10, weight: 700, fill: b.color }));
    add(T(1708, b.y + 20, b.pct, { size: 9, fill: '#8A93A6', anchor: 'end' }));
  });
  add(T(1242, 430, 'The difference is cache, routing, cheap lanes,', { size: 10, fill: '#D6DEE5' }));
  add(T(1242, 448, 'free/local work and small hops — not a discount coupon.', { size: 10, fill: '#D6DEE5' }));
  add(T(1242, 474, 'step cost / list value / invoice unknown', { size: 10, weight: 700, fill: '#D4A574' }));
  add(T(1242, 492, 'Never summed into a fake invoice.', { size: 10, fill: '#8A93A6' }));
  add(T(1242, 516, 'The $40 is the subscription; the ledger is the', { size: 10, fill: '#8A93A6' }));
  add(T(1242, 532, 'public list value of the same work.', { size: 10, fill: '#8A93A6' }));

  // Right: real data
  add(BOX(1220, 572, 520, 330, '#6BAEB5'));
  add(T(1242, 602, L.realTitle, { size: 15, weight: 700, fill: '#6BAEB5' }));
  add(T(1242, 630, '71 agents · 39 curated MCP tools · 8 languages', { size: 10.5, fill: '#D6DEE5' }));
  add(T(1242, 650, 'OpenCode 2.4.5 · 77/77 stable · 9/9 hygiene', { size: 10.5, fill: '#D6DEE5' }));
  add(T(1242, 676, 'AIME example: 9 hops · p90 4h54 · 1/9 at capture', { size: 10.5, fill: '#D6DEE5' }));
  add(T(1242, 696, 'Long hops are real: 20 min base, 40 min hard cap.', { size: 10, fill: '#8A93A6' }));
  add(T(1242, 716, 'Only a hop still producing output is extended.', { size: 10, fill: '#8A93A6' }));
  add(T(1242, 742, 'No autonomous ad spend · no fake pipeline.', { size: 10.5, fill: '#D4A574' }));
  add(T(1242, 762, 'PhotoCraft/PdfCraft early alpha; CAD/full video not claimed.', { size: 9.5, fill: '#8A93A6' }));
  add(T(1242, 788, 'The diagram is the claim; the numbers are measured.', { size: 10, fill: '#8A93A6' }));

  // Footer
  add(LINE(60, 940, 1740, 940, '#D4A574', 0.12));
  add(T(60, 968, `OLYMPUS v${VERSION} · ${L.footer}`, { size: 10, fill: '#8A93A6' }));
  add(T(1740, 968, 'OpenCode v2 is the base; OLYMPUS is the layer on top.', { size: 10, fill: '#D4A574', anchor: 'end' }));
  add(T(60, 988, 'Sources: CHANGELOG.md · the living guide · the living guide · TOKEN-ECONOMY.md · live AIME telemetry', { size: 9, fill: '#5F6773' }));

  const content = body.join('\n');
  return `<svg width="1800" height="1000" viewBox="0 0 1800 1000" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(L.title)}">\n${content}\n</svg>\n`;
}

fs.mkdirSync(path.join(ROOT, 'public', 'diagrams'), { recursive: true });
// v0.1.30 — English only. A localized core-flow SVG is a layout bug
// multiplier (RTL/CJK metrics); the README keeps localized headings and alt
// text, the drawing stays English.
for (const code of LANGS) {
  if (code === 'en') continue;
  try { fs.unlinkSync(path.join(ROOT, 'public', 'diagrams', `core-flow-${code}.svg`)); } catch { /* gone */ }
}
const file = path.join(ROOT, 'public', 'diagrams', 'core-flow-en.svg');
fs.writeFileSync(file, build('en'));
console.log('wrote', path.relative(ROOT, file));
console.log(`core-flow: 1 English SVG · v${VERSION}`);
