#!/usr/bin/env node
/**
 * audit-closure.test.mjs — v0.1.51.
 *
 * Closes the independent-audit findings on v0.1.49/v0.1.50:
 *   - LOW-01: menu-audit counts come from the deduped map (v0.1.60: 11 guide + 11 panes + 1 modal = 23);
 *   - win32 directory-fsync guard + fail-closed lock path documented;
 *   - every burn-guard mutation is locked; no direct writeFileSync there;
 *   - router preview + odometer routes use requireReadAuth; local bind is
 *     loopback (lan mode is the explicit 0.0.0.0 mode with token);
 *   - mission shortcut `m` ignores contenteditable/modifiers; invalid
 *     oly_mode falls back to simple; no residual disclosure control.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { extractBlock } from './guide-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
let failures = 0;
function expect(name, cond, detail) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' — ' + String(detail).slice(0, 280)}`);
  if (!cond) failures++;
}

// A-1: menu-audit summary counts are internally consistent (LOW-01 fixed)
const rawAudit = execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'menu-audit.mjs'), '--json'], { cwd: ROOT, encoding: 'utf-8' });
const audit = JSON.parse(rawAudit);
const c = audit.counts || {};
const manifest = JSON.parse(read('scripts/f0-menu-manifest.json'));
expect('A-1: menu-audit counts come from the deduped map: 11 guide + 13 panes + 1 modal = 25 = manifest',
  audit.ok === true && c.guide_views === 11 && c.app_panes === 13 && c.app_modals === 1 && c.manifest_items === 25
  && c.guide_views + c.app_panes + c.app_modals === c.manifest_items && (manifest.items || []).length === 25,
  JSON.stringify(c));
const menuSrc = read('scripts/menu-audit.mjs');
expect('A-2: menu-audit derives counts from actualMap and fails on sum mismatch', /countBy\('guide', 'view'\)/.test(menuSrc) && /countBy\('app', 'pane'\)/.test(menuSrc) && /countBy\('app', 'modal'\)/.test(menuSrc) && /count mismatch:/.test(menuSrc), 'count derivation missing');

// A-3: atomic-json explicit win32 guard + fail-closed timeout throw
const atomicSrc = read('src/lib/atomic-json.ts');
expect('A-3: fsyncDirectory returns early on win32; lock timeout throws LockTimeoutError', /if \(process\.platform === 'win32'\) return;/.test(atomicSrc) && /throw new LockTimeoutError/.test(atomicSrc) && /const timeoutMs = opts\.timeoutMs \?\? 5000/.test(atomicSrc), 'atomic guard/timeout missing');

// A-4: all burn-guard writers under lock, no direct writeFileSync
const burnSrc = read('src/lib/burn-guard.ts');
const burnLocks = (burnSrc.match(/withFileLock\(burnLockFile\(opts\)/g) || []).length;
const policySrc = read('src/lib/policy.ts');
const goUsageSrc = read('src/lib/go-usage.ts');
const strategySrc = read('src/lib/strategy-state.ts');
expect('A-4: every burn-guard mutation locks; burn-guard has no direct writeFileSync; policy/go-usage/strategy use lock+atomic',
  burnLocks === 4 && /withFileLock\(`\$\{file\}\.lock`/.test(burnSrc) && !/writeFileSync/.test(burnSrc) && /atomicWriteJson/.test(burnSrc)
  && /withFileLock\(`\$\{file\}\.lock`/.test(policySrc) && /atomicWriteJson/.test(policySrc)
  && /withFileLock\(`\$\{file\}\.lock`/.test(goUsageSrc) && /atomicWriteJson/.test(goUsageSrc)
  && /withFileLock\(`\$\{STRATEGY_STATE_FILE\}\.lock`/.test(strategySrc) && /atomicWriteJson/.test(strategySrc),
  JSON.stringify({ burnLocks }));

// A-5: preview + odometer + ledger routes guarded; local bind is loopback
const previewSrc = read('src/app/api/olympus/router/preview/route.ts');
const odometerSrc = read('src/app/api/olympus/odometer/route.ts');
const decisionsSrc = read('src/app/api/olympus/ledger/decisions/route.ts');
const mainSrc = read('electron/main.ts');
const authSrc = read('src/lib/auth.ts');
expect('A-5: new GET routes use requireReadAuth; local/tunnel bind loopback, only lan binds 0.0.0.0; Host/Origin guards present',
  [previewSrc, odometerSrc, decisionsSrc].every((s) => /requireReadAuth\(req\)/.test(s) && !/export async function POST|export async function PUT|export async function DELETE/.test(s))
  && /return mode === 'lan' \? '0\.0\.0\.0' : '127\.0\.0\.1';/.test(mainSrc)
  && /export function isLocalHost\(/.test(authSrc) && /export function isLocalOrigin\(/.test(authSrc),
  'guard/bind drift');

// A-6: mission shortcut guards + invalid mode fallback + no residual control
const html = read('docs/guide.html');
const block = extractBlock(html);
const shell = html.replace(block, '');
expect('A-6: m shortcut ignores contenteditable and Ctrl/Meta/Alt; invalid oly_mode falls back to simple; no disc residue',
  /e\.target\.isContentEditable/.test(shell)
  && /if\(\(e\.key==="m"\|\|e\.key==="M"\)&&!e\.ctrlKey&&!e\.metaKey&&!e\.altKey\)/.test(shell)
  && /m=\(sm==="advanced"\|\|sm==="simple"\)\?sm:\(U\.mode==="advanced"\?"advanced":"simple"\)/.test(shell)
  && !/data-act="disc"|disc-cycle|oly_disc|disc-2|disc-3/.test(shell),
  'mission shortcut/mode guard missing');

console.log(failures === 0 ? '\naudit-closure: all checks passed' : `\naudit-closure: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
