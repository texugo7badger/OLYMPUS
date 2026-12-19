#!/usr/bin/env -S npx tsx
/**
 * benchmark-import.mjs — v0.1.58: read-only benchmark history import.
 *
 * Collects the anonymous hop-history baseline (scripts/bench-history.mjs) and
 * the project walk-state snapshots, then prints the benchmark import JSON
 * (source fingerprints, token coverage, event vs campaign metrics).
 *
 * Usage:
 *   npx tsx scripts/benchmark-import.mjs [--json]
 *
 * Never writes files. Never prints project prompts or raw content.
 * License: AGPL-3.0-or-later.
 */
import fs from 'node:fs';
import path from 'node:path';
import { collectHistory } from './bench-history.mjs';
import { buildBenchmarkImport } from '../src/lib/benchmark-engine.ts';
import { getVaultRoot } from '../src/lib/vault-root.ts';

const vault = getVaultRoot();
let history;
try {
  history = collectHistory(vault);
} catch {
  // Absent/unreadable vault is an empty history, never an invented number.
  history = {
    schema: 'olympus.hop-history/1', sourceSha256: '', events: 0, completed: 0, parked: 0,
    projectHopPairs: 0, withTokens: 0, tokensIn: 0, tokensOut: 0, goEvents: 0, openaiEvents: 0,
    invalidRows: 0, durationCount: 0, p50Ms: null, p95Ms: null,
    measured: { projects: 0, files: 0, first: null, last: null },
  };
}
const states = [];
const sources = [];
const projectsDir = path.join(vault, '02_Projects');
let projects = [];
try {
  projects = fs.readdirSync(projectsDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
} catch { /* no vault projects */ }
for (const slug of projects.sort()) {
  const file = path.join(projectsDir, slug, '.olympus-hop-state.json');
  try {
    const raw = fs.readFileSync(file, 'utf-8');
    const parsed = JSON.parse(raw);
    states.push({
      slug,
      completed: Array.isArray(parsed?.completed) ? parsed.completed : [],
      parked: parsed?.parked ?? null,
      inFlight: Array.isArray(parsed?.inFlight) ? parsed.inFlight : [],
    });
    sources.push({ name: `state:${slug}`, content: raw });
  } catch { /* absent or invalid state is skipped, never invented */ }
}
const result = buildBenchmarkImport({ history, states, sources });
console.log(JSON.stringify(result, null, 2));
