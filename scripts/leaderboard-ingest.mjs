#!/usr/bin/env node
/**
 * leaderboard-ingest.mjs — v0.1.46: deterministic BenchLM leaderboard ingest.
 *
 * Reads a BenchLM CSV (file or URL), validates the columns, keeps the source
 * `supported` / `estimated` state untouched, records unmatched model names and
 * writes a versioned snapshot with the raw CSV sha256. Fail closed: malformed
 * or schema-drifted input exits non-zero and writes nothing.
 *
 * Tags: every row is SOURCE. An estimated row is never promoted to supported
 * or verified here. No network is used when --input is provided (tests).
 *
 * Usage:
 *   node scripts/leaderboard-ingest.mjs --input fixture.csv --now 2026-12-14T12:00:00Z
 *   node scripts/leaderboard-ingest.mjs --url <csv-url> --out prices/leaderboard-latest.json
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const LEADERBOARD_SCHEMA = 'olympus-leaderboard/1';
export const DEFAULT_SOURCE_URL = 'https://benchlm.ai/api/data/leaderboard?format=csv&mode=bench-align-v5';

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] ?? '' : '';
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const input = String(text).replace(/^\uFEFF/, '');
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"') {
        if (input[i + 1] === '"') { field += '"'; i++; }
        else quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"') { quoted = true; continue; }
    if (ch === ',') { row.push(field); field = ''; continue; }
    if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && input[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [];
      continue;
    }
    field += ch;
  }
  row.push(field);
  if (row.some((cell) => cell.trim() !== '')) rows.push(row);
  return rows;
}

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const HEADER_CANDIDATES = {
  rank: ['rank', 'position', 'place', 'index'],
  model: ['model', 'modelname', 'name'],
  creator: ['creator', 'company', 'provider', 'org'],
  license: ['license', 'openness', 'type'],
  score: ['score', 'benchalign', 'indexscore', 'benchlam', 'overall'],
  state: ['state', 'status', 'confidence', 'support'],
  inputUsd: ['inputprice', 'costinput', 'inputper1m', 'priceinput', 'input'],
  outputUsd: ['outputprice', 'costoutput', 'outputper1m', 'priceoutput', 'output'],
};

function resolveHeaders(headerRow) {
  const normalized = headerRow.map((h) => norm(h));
  const out = {};
  for (const [key, candidates] of Object.entries(HEADER_CANDIDATES)) {
    const index = normalized.findIndex((h) => candidates.includes(h));
    if (index >= 0) out[key] = index;
  }
  if (out.model === undefined || out.score === undefined || out.state === undefined) {
    const missing = ['model', 'score', 'state'].filter((key) => out[key] === undefined);
    throw new Error(`CSV schema drift: missing required column(s) ${missing.join(', ')}`);
  }
  return out;
}

function num(value) {
  if (value === undefined || value === null) return null;
  const cleaned = String(value).replace(/[$,%\s]/g, '');
  if (cleaned === '') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function normalizeState(value) {
  const s = String(value || '').trim().toLowerCase();
  if (s === 'supported' || s === 'verified' || s === 'exact') return 'supported';
  if (s === 'estimated' || s === 'estimate' || s === 'approx') return 'estimated';
  throw new Error(`CSV schema drift: unknown state ${JSON.stringify(value)}`);
}

export function ingestLeaderboard({ csvText, sourceUrl = DEFAULT_SOURCE_URL, fetchedAt, aliases = {} }) {
  const rows = parseCsv(csvText);
  if (rows.length < 2) throw new Error('CSV schema drift: no data rows');
  const headers = resolveHeaders(rows[0]);
  const aliasMap = {};
  for (const [name, id] of Object.entries(aliases)) aliasMap[String(name).trim().toLowerCase()] = String(id);
  const normalizedRows = [];
  const unmatched = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const model = String(row[headers.model] ?? '').trim();
    if (!model) throw new Error(`CSV schema drift: empty model at row ${i + 1}`);
    const state = normalizeState(row[headers.state]);
    const rank = num(headers.rank !== undefined ? row[headers.rank] : i);
    const catalogId = aliasMap[model.toLowerCase()] ?? null;
    if (!catalogId) unmatched.push(model);
    normalizedRows.push({
      rank: rank === null ? null : Math.trunc(rank),
      model,
      catalogId,
      creator: headers.creator !== undefined ? String(row[headers.creator] ?? '').trim() || null : null,
      license: headers.license !== undefined ? String(row[headers.license] ?? '').trim() || null : null,
      state,
      score: num(row[headers.score]),
      costPer1mInputUsd: headers.inputUsd !== undefined ? num(row[headers.inputUsd]) : null,
      costPer1mOutputUsd: headers.outputUsd !== undefined ? num(row[headers.outputUsd]) : null,
      tag: 'SOURCE',
    });
  }
  const hash = createHash('sha256').update(String(csvText), 'utf8').digest('hex');
  return {
    schema: LEADERBOARD_SCHEMA,
    sourceUrl,
    fetchedAt: fetchedAt || new Date().toISOString(),
    sha256: `sha256:${hash}`,
    rowCount: normalizedRows.length,
    aliases: aliasMap,
    unmatched,
    rows: normalizedRows,
  };
}

function writeAtomic(file, text) {
  const dir = path.dirname(path.resolve(file));
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, `.${path.basename(file)}.${process.pid}.tmp`);
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

async function main() {
  const input = arg('input');
  const url = arg('url') || (input ? '' : DEFAULT_SOURCE_URL);
  const out = arg('out');
  const now = arg('now') || new Date().toISOString();
  const aliasFile = arg('aliases');
  const sourceUrl = arg('source') || (input ? `file://${path.resolve(input)}` : url);
  let csvText;
  if (input) csvText = fs.readFileSync(input, 'utf8');
  else {
    const res = await fetch(url, { redirect: 'follow' });
    if (!res.ok) throw new Error(`leaderboard fetch failed: HTTP ${res.status}`);
    csvText = await res.text();
  }
  const aliases = aliasFile ? JSON.parse(fs.readFileSync(aliasFile, 'utf8')) : {};
  const snapshot = ingestLeaderboard({ csvText, sourceUrl, fetchedAt: now, aliases });
  const text = `${JSON.stringify(snapshot, null, 2)}\n`;
  if (out) {
    writeAtomic(out, text);
    console.log(`leaderboard snapshot written — ${snapshot.rowCount} rows · ${snapshot.unmatched.length} unmatched · ${snapshot.sha256.slice(0, 19)}…`);
  } else process.stdout.write(text);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  main().catch((error) => {
    console.error(`leaderboard-ingest: ${error.message}`);
    process.exit(1);
  });
}
