#!/usr/bin/env node
/**
 * brain-v2.mjs — v0.1.25: the measured Brain v2 scorecard.
 *
 * Deterministic and model-free. It reads the vault and writes:
 *   - reports/brain-v2.json (the evidence)
 *   - reports/brain-v2.md   (the human summary)
 *
 * Metrics: active seed/empirical instincts, project memory, archive, quick
 * circuits, knowledge notes, context weight (~tokens), confidence
 * distribution, and — when a brain-bench report exists or --retrieval is
 * passed — retrieval P@5/MRR/latency. Missing truth is reported as null,
 * never invented.
 *
 * Usage:
 *   node scripts/brain-v2.mjs
 *   node scripts/brain-v2.mjs --retrieval
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VAULT = process.env.OLYMPUS_VAULT || path.join(os.homedir(), 'OLYMPUS-VAULT');
const OUT_DIR = process.env.OLYMPUS_REPORTS_DIR || path.join(ROOT, 'reports');

function walk(dir, out = []) {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const entry of entries) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else if (entry.isFile() && entry.name.endsWith('.md')) out.push(p);
  }
  return out;
}
function bytes(files) {
  return files.reduce((sum, f) => {
    try { return sum + fs.statSync(f).size; } catch { return sum; }
  }, 0);
}
function front(file) {
  try {
    const raw = fs.readFileSync(file, 'utf-8');
    const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    const fm = {};
    if (m) for (const line of m[1].split(/\r?\n/)) {
      const kv = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
      if (kv) fm[kv[1]] = kv[2].replace(/^["']|["']$/g, '').trim();
    }
    return fm;
  } catch { return {}; }
}

function snapshot() {
  const instincts = path.join(VAULT, '05_Auto_Learning', 'instincts');
  const project = path.join(VAULT, '05_Auto_Learning', 'project-instincts');
  const knowledge = path.join(VAULT, '04_Knowledge', 'references');
  const seed = [], empirical = [], archive = [];
  for (const god of fs.existsSync(instincts) ? fs.readdirSync(instincts) : []) {
    const base = path.join(instincts, god);
    let stat = null;
    try { stat = fs.statSync(base); } catch { continue; }
    if (!stat.isDirectory()) continue;
    seed.push(...walk(path.join(base, 'seed')));
    empirical.push(...walk(path.join(base, 'empirical')));
    archive.push(...walk(path.join(base, '_archive')));
  }
  const projectFiles = walk(project);
  const knowledgeFiles = walk(knowledge);
  const active = [...seed, ...empirical];
  const confidences = [];
  let quick = 0;
  for (const file of active) {
    const fm = front(file);
    if (fm.quick_circuit === 'true') quick += 1;
    const raw = Number(fm.confidence);
    if (Number.isFinite(raw) && raw >= 0 && raw <= 1) confidences.push(raw);
  }
  const activeBytes = bytes(active);
  const knowledgeBytes = bytes(knowledgeFiles);
  const avg = confidences.length ? confidences.reduce((a, b) => a + b, 0) / confidences.length : null;
  return {
    at: new Date().toISOString(),
    vault: VAULT,
    counts: {
      seed: seed.length,
      empirical: empirical.length,
      active: active.length,
      archived: archive.length,
      projectMemory: projectFiles.length,
      quickCircuits: quick,
      knowledge: knowledgeFiles.length,
    },
    context: {
      activeBytes,
      activeTokens: Math.round(activeBytes / 4),
      knowledgeBytes,
      knowledgeTokens: Math.round(knowledgeBytes / 4),
      totalTokens: Math.round((activeBytes + knowledgeBytes) / 4),
    },
    confidence: {
      measured: confidences.length,
      average: avg == null ? null : Math.round(avg * 1000) / 1000,
      high: confidences.filter((c) => c >= 0.8).length,
      low: confidences.filter((c) => c < 0.5).length,
    },
    archiveRatio: active.length ? Math.round((archive.length / active.length) * 1000) / 1000 : 0,
  };
}

function readBench() {
  const file = path.join(OUT_DIR, 'brain-bench-latest.json');
  try { return JSON.parse(fs.readFileSync(file, 'utf-8')); } catch { return null; }
}

function runRetrieval() {
  try {
    const out = execFileSync('npx', ['tsx', 'scripts/retrieval-eval.mjs'], {
      cwd: ROOT, encoding: 'utf-8', timeout: 180_000, stdio: ['ignore', 'pipe', 'pipe'],
    });
    const p = out.match(/P@5\s+FTS\s+([\d.]+%)\s+hybrid\s+([\d.]+%)/i);
    const m = out.match(/MRR@5 FTS\s+([\d.]+)\s+hybrid\s+([\d.]+)/i);
    const lat = out.match(/latency \(median\) FTS\s+(\d+)ms\s+hybrid\s+(\d+)ms/i);
    return {
      ok: true,
      source: 'retrieval-eval',
      p5: { fts: p?.[1] ?? null, hybrid: p?.[2] ?? null },
      mrr5: { fts: m?.[1] ?? null, hybrid: m?.[2] ?? null },
      medianMs: { fts: lat ? Number(lat[1]) : null, hybrid: lat ? Number(lat[2]) : null },
    };
  } catch (e) {
    return { ok: false, source: 'retrieval-eval', error: String(e?.message || e) };
  }
}

function retrieval() {
  const bench = readBench();
  if (bench?.retrieval) {
    return {
      ok: Boolean(bench.retrieval.ok),
      source: `brain-bench ${bench.at ?? ''}`.trim(),
      p5: bench.retrieval.p5 ?? null,
      mrr5: bench.retrieval.mrr5 ?? null,
      medianMs: bench.retrieval.medianMs ?? null,
    };
  }
  if (process.argv.includes('--retrieval')) return runRetrieval();
  return { ok: false, source: null, p5: null, mrr5: null, medianMs: null, error: 'no benchmark report — run with --retrieval' };
}

function markdown(report) {
  const c = report.counts;
  const r = report.retrieval;
  return `# Brain v2 — measured\n\n` +
    `Generated ${report.at} · vault ${report.vault}\n\n` +
    `| Metric | Value |\n|---|---:|\n` +
    `| Active instincts (seed + empirical) | ${c.active} (${c.seed} seed · ${c.empirical} empirical) |\n` +
    `| Project memory | ${c.projectMemory} |\n` +
    `| Archived | ${c.archived} |\n` +
    `| Quick circuits | ${c.quickCircuits} |\n` +
    `| Knowledge notes | ${c.knowledge} |\n` +
    `| Context weight | ~${report.context.totalTokens} tokens (${report.context.activeTokens} instincts + ${report.context.knowledgeTokens} knowledge) |\n` +
    `| Confidence (measured) | ${report.confidence.average ?? '—'} avg · ${report.confidence.high} ≥0.8 · ${report.confidence.low} <0.5 |\n` +
    `| Retrieval P@5 | FTS ${r.p5?.fts ?? '—'} · hybrid ${r.p5?.hybrid ?? '—'} |\n` +
    `| Retrieval MRR@5 | FTS ${r.mrr5?.fts ?? '—'} · hybrid ${r.mrr5?.hybrid ?? '—'} |\n` +
    `| Retrieval latency (median) | FTS ${r.medianMs?.fts ?? '—'}ms · hybrid ${r.medianMs?.hybrid ?? '—'}ms |\n\n` +
    `Retrieval source: ${r.source ?? 'unavailable'}.\n\n` +
    `Honest limits: the retrieval eval is a 15-query local set, not a universal\n` +
    `benchmark; a model-task quality suite is not claimed. Project memory and\n` +
    `archive are not loaded into the active prompt.\n`;
}

const report = {
  version: '2.0',
  ...snapshot(),
  retrieval: retrieval(),
};
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, 'brain-v2.json'), JSON.stringify(report, null, 2) + '\n');
fs.writeFileSync(path.join(OUT_DIR, 'brain-v2.md'), markdown(report));
console.log(`brain-v2: ${report.counts.active} active · ${report.counts.projectMemory} project · ${report.counts.quickCircuits} quick · ~${report.context.totalTokens} tokens`);
console.log('wrote brain-v2.json and brain-v2.md');
