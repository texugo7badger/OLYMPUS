#!/usr/bin/env node
/**
 * battery.mjs — #94 (HIGIENIA-1 H1c / BATT-ENV): the battery contract,
 * pinned and declared.
 *
 * THE INVOCATION OF RECORD: every suite runs via `npx tsx` — NEVER bare
 * node (the @/lib imports crash at the loader). Per-suite patience 600s
 * (the flat-300s lesson institutionalized at PLANO-MASTER-1: a harness
 * timeout killed the exit-gate suite at its tail once; never again).
 *
 * THE DECLARED ENVIRONMENT (a fresh clone reads pointers, not stack
 * traces): the environment-dependent suites get a NAMED SKIP when their
 * prerequisite is absent —
 *   - project-exit-gate  is bench-OPTIONAL (#96): the corpus only unlocks
 *                         the cafeteria/escola assertions (self-skipped
 *                         LOUDLY when absent); the #96 check-8 fixtures are
 *                         local and ALWAYS run — no prereq, never listed
 *                         as env-dependent here;
 *   - generation-contract + parallel-pantheon read REAL vault state
 *                         (the LIVE-VS-VAULT surface — green on the
 *                         user's box by design, N29's declaration class);
 *   - the opencode-run state (`.opencode/package.json` — created by one
 *     `opencode models` run) flips tsx to the CJS transform for the
 *     overlay sources; without it the dispatch-spine class crashes with
 *     `__filename is not defined` — here it is a NAMED prerequisite.
 *
 * Usage:
 *   node scripts/battery.mjs                         full sweep
 *   node scripts/battery.mjs --list                  list suites (no run)
 *   node scripts/battery.mjs --only guardrails,docs  filtered sweep (substring/exact)
 * Exit 0 = every run suite green (skips are declared, never silent).
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { pressureLabel, readHostPressure, waitForHostRoom } from './lib/host-pressure.mjs';
import { parseBatteryArgs, selectBatterySuites } from './lib/battery-select.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
// v0.0.90 — per-suite stdout/stderr for a named failure (never a bare exit 1).
const SUITE_LOG_DIR = process.env.OLYMPUS_BATTERY_LOG_DIR || '/tmp/opencode/battery-logs';
try { mkdirSync(SUITE_LOG_DIR, { recursive: true }); } catch { /* best effort */ }
const SUITE_TIMEOUT_MS = 600_000;

// ── The declared prerequisites (checked BEFORE the sweep) ────────────────────
const BENCH_DIR = join(homedir(), 'olympus-bench');
const OPENCODE_RUN_STATE = join(ROOT, '.opencode', 'package.json');

/** The suites that read environment state beyond the repo, with the
 *  DECLARED reason a fresh clone would see as a named skip. */
const ENV_DEPENDENT = new Map([
  ['parallel-pantheon.test.mjs', 'reads REAL vault state (the LIVE-VS-VAULT surface — N29 class; green on the user\'s box by design)'],
]);

let cli;
try {
  cli = parseBatteryArgs(process.argv.slice(2));
} catch (error) {
  console.error(`battery: ${error?.message || error}`);
  process.exit(1);
}
if (cli.help) {
  console.log('usage: node scripts/battery.mjs [--list] [--only <suite[,suite...]>]');
  process.exit(0);
}
const allSuites = readdirSync(join(ROOT, 'scripts'))
  .filter((f) => f.endsWith('.test.mjs'))
  .sort();
const suites = selectBatterySuites(allSuites, cli.only);
if (cli.list) {
  for (const suite of suites) console.log(suite);
  console.log(`battery: ${suites.length} of ${allSuites.length} suite(s)`);
  process.exit(0);
}
if (cli.only.length && suites.length === 0) {
  console.error(`battery: no suite matches --only ${cli.only.join(', ')}`);
  process.exit(1);
}

let pass = 0, fail = 0, skipped = 0, pressureSkips = 0;
const pressureSkipList = [];
if (cli.only.length) console.log(`battery: filter "${cli.only.join(', ')}" — ${suites.length} of ${allSuites.length} suites`);
console.log(`battery: ${suites.length} suites — the invocation of record: npx tsx, ${SUITE_TIMEOUT_MS / 1000}s per-suite patience`);
console.log(`battery surface: the repo ${ROOT}`);
console.log(`battery prereq: opencode-run state ${existsSync(OPENCODE_RUN_STATE) ? 'PRESENT' : `ABSENT — run \`opencode models\` once (the dispatch-spine class crashes with '__filename is not defined' without it)`}`);
console.log('');

for (const suite of suites) {
  const envReason = ENV_DEPENDENT.get(suite) ?? null;
  if (envReason && /olympus-bench/.test(envReason) && !existsSync(BENCH_DIR)) {
    console.log(`SKIP  ${suite} — ${envReason}`);
    skipped++;
    continue;
  }
  // v0.2.14 — never start a heavy suite while the host is swapping out. Wait
  // for room; if pressure persists, declare the suite unverified instead of
  // locking the machine or reporting a false green.
  if (readHostPressure().pressure) {
    const room = await waitForHostRoom();
    if (room.pressure) {
      pressureSkips++;
      skipped++;
      pressureSkipList.push(suite);
      console.log(`SKIP  ${suite} — host memory pressure (${pressureLabel(room)}) — unverified`);
      continue;
    }
    console.log(`WAIT  ${suite} — host pressure cleared after ${Math.round(room.waitedMs / 1000)}s (${pressureLabel(room)})`);
  }
  const r = spawnSync('npx', ['tsx', join(ROOT, 'scripts', suite)], {
    encoding: 'utf-8',
    cwd: ROOT,
    timeout: SUITE_TIMEOUT_MS,
  });
  try { writeFileSync(join(SUITE_LOG_DIR, `${suite}.log`), `${r.stdout || ''}\n--- stderr ---\n${r.stderr || ''}`); } catch { /* best effort */ }
  const ok = r.status === 0;
  const head = String((r.status === null ? `TIMEOUT after ${SUITE_TIMEOUT_MS / 1000}s` : r.stdout || '') || '')
    .trim().split('\n').filter((l) => /pass|PASS|assertion|violation|doctrine|passed/i.test(l)).slice(-1)[0] ?? '';
  if (ok) { pass++; console.log(`PASS  ${suite}${head ? `  —  ${head.slice(0, 90)}` : ''}`); }
  else { fail++; console.log(`FAIL  ${suite}  —  ${head || `exit ${r.status}`}`); }
}

console.log('');
const skipLabel = pressureSkips > 0 ? `${pressureSkips} pressure-unverified` : 'declared';
console.log(`battery: ${pass} PASS / ${fail} FAIL / ${skipped} SKIP (${skipLabel}) of ${suites.length}`);
if (fail > 0) { console.error('battery: FAIL — see the per-suite lines above'); process.exit(1); }
if (pressureSkips > 0) {
  console.error(`battery: PARTIAL — ${pressureSkips} suite(s) unverified under host memory pressure: ${pressureSkipList.slice(0, 8).join(', ')}${pressureSkipList.length > 8 ? '…' : ''}`);
  process.exit(2);
}
console.log('battery: green (skips declared, never silent)');
process.exit(0);
