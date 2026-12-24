#!/usr/bin/env node
/**
 * project-state.mjs — v0.2.14: read-only project-state inventory.
 *
 * Usage:
 *   node scripts/project-state.mjs [--vault <dir>] [--home <dir>] [--json]
 *
 * Never writes, never kills, never starts a campaign. It reports git dirty
 * files, dispatch plan/next, hop progress, supervisor state and walk lock so
 * the owner can see which projects are clean, degraded or stale.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import path from 'node:path';
import { formatProjectStates, listProjectStates, olympusHome, vaultRoot } from './lib/project-state.mjs';

const args = process.argv.slice(2);
const valueOf = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] ? path.resolve(args[i + 1]) : null;
};
const vault = valueOf('--vault') || vaultRoot();
const home = valueOf('--home') || olympusHome();
const rows = listProjectStates({ vault, home });

if (args.includes('--json')) {
  console.log(JSON.stringify({ vault, home, projects: rows }, null, 2));
} else {
  console.log(`project-state: ${rows.length} project(s) · vault ${vault}`);
  console.log(formatProjectStates(rows));
}
