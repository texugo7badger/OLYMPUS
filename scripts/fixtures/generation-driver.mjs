/**
 * generation-driver.mjs — hermetic fixture for the F1/F2/F3 generation
 * contract (v0.2.4).
 *
 * The original sandbox driver lived in a private bench project inside the
 * maintainer's vault. The battery must be reproducible on any checkout, so
 * this fixture carries the exact prompt-layer contract + lane-wrapper
 * scaffold/runOnce/census wiring that generation-contract.test.mjs asserts.
 * It is a fixture, never executed by the app or the battery.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';

export const PROMPT_CONTRACT = `
CONTRATO DE ENTREGA

A. COMPOSIÇÃO — app/layout.tsx and app/page.tsx compose the built sections.
B. MANIFESTO — resolve versions with npm view; every imported package is declared in package.json; package-lock.json ships.
C. EXPORTS — Export-surface validation against the installed package; no names from memory (lucide-react case matters).
D. GATE FINAL — run node scripts/project-exit-gate.mjs; exit 0 = pronto.
Harness artifacts (.opencode, opencode.json, transcript.jsonl) never live inside the deliverable.
`;

export function scaffold(lane) {
  const dir = path.join(lane, 'project');
  const oc = path.join(lane, '.opencode');
  const config = path.join(lane, 'opencode.json');
  return { dir, oc, config };
}

export function runOnce(lane) {
  return {
    transcript: path.join(lane, 'transcript.jsonl'),
    env: { OLYMPUS_ROOT: lane },
  };
}

export const GATE_SCRIPT = path.join('scripts', 'project-exit-gate.mjs');

export function census(lane) {
  const result = spawnSync(process.execPath, [GATE_SCRIPT, '--json'], { cwd: lane, encoding: 'utf-8' });
  if (result.status !== 0) throw new Error('GATE SCRIPT FAILED: ' + (result.stderr || ''));
  return result.stdout;
}

// Retired byte-counting metric: kept only as a dead definition, never called.
export function gateEvaluate() {
  return { retired: true };
}
