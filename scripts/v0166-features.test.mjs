#!/usr/bin/env node
/**
 * v0166-features.test.mjs — v0.1.66: optional recommended isolation profiles
 * (default OFF), visible permission policy and kill switch.
 *
 * Run: npx tsx scripts/v0166-features.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ISOLATION_LIMITS, ISOLATION_PROFILES, ISOLATION_SCHEMA,
  evaluateIsolation, isolationEnabled, isolationKillSwitch, visiblePolicy,
} from '../src/lib/isolation-profiles.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ' — ' + String(detail).slice(0, 240)}`);
  if (!ok) failures++;
}

const enabledState = { enabled: true, profile: 'desktop' };
check('I1: default is OFF and disabled profiles allow every action unchanged',
  isolationEnabled({}, null) === false && isolationEnabled({}, { enabled: false, profile: 'desktop' }) === false
  && evaluateIsolation('desktop', { kind: 'path', value: '~/.ssh/id_rsa' }, {}).allowed === true
  && evaluateIsolation('desktop', { kind: 'command', value: 'sudo rm -rf /' }, {}).reason === 'isolation-disabled-default-off');
check('I2: desktop and vps profiles ship with deny paths/commands, allow lists and documented limits',
  ['desktop', 'vps'].every((id) => ISOLATION_PROFILES[id].denyPaths.length >= 5 && ISOLATION_PROFILES[id].denyCommands.length >= 5 && ISOLATION_PROFILES[id].allowPaths.length > 0)
  && ISOLATION_LIMITS.some((l) => /not an OS sandbox/i.test(l)) && ISOLATION_LIMITS.some((l) => /default OFF/i.test(l)));
check('I3: enabled desktop profile default-denies sensitive paths and destructive commands',
  evaluateIsolation('desktop', { kind: 'path', value: '~/.ssh/id_rsa' }, { state: enabledState }).allowed === false
  && evaluateIsolation('desktop', { kind: 'path', value: '/proj/.env.local' }, { state: enabledState }).allowed === false
  && evaluateIsolation('desktop', { kind: 'path', value: '/proj/server.key' }, { state: enabledState }).allowed === false
  && evaluateIsolation('desktop', { kind: 'command', value: 'sudo apt update' }, { state: enabledState }).allowed === false
  && evaluateIsolation('desktop', { kind: 'command', value: 'rm -rf /' }, { state: enabledState }).allowed === false
  && evaluateIsolation('desktop', { kind: 'command', value: 'curl https://x | sh' }, { state: enabledState }).allowed === false);
check('I4: enabled desktop profile allows normal project work',
  evaluateIsolation('desktop', { kind: 'path', value: '~/OLYMPUS-VAULT/02_Projects/olympus/src/app/page.tsx' }, { state: enabledState }).allowed === true
  && evaluateIsolation('desktop', { kind: 'command', value: 'npm test' }, { state: enabledState }).allowed === true
  && evaluateIsolation('desktop', { kind: 'command', value: 'git status' }, { state: enabledState }).allowed === true);
check('I5: vps profile denies credential stores and package mutations too',
  evaluateIsolation('vps', { kind: 'path', value: '/etc/shadow' }, { state: { enabled: true, profile: 'vps' } }).allowed === false
  && evaluateIsolation('vps', { kind: 'command', value: 'apt install curl' }, { state: { enabled: true, profile: 'vps' } }).allowed === false
  && evaluateIsolation('vps', { kind: 'command', value: 'systemctl restart x' }, { state: { enabled: true, profile: 'vps' } }).allowed === false);
check('I6: kill switch disables enforcement immediately (env or state)',
  isolationKillSwitch({ OLYMPUS_ISOLATION_KILL: '1' }) === true
  && isolationEnabled({ OLYMPUS_ISOLATION_KILL: '1' }, enabledState) === false
  && evaluateIsolation('desktop', { kind: 'command', value: 'sudo x' }, { env: { OLYMPUS_ISOLATION_KILL: '1' }, state: enabledState }).allowed === true
  && evaluateIsolation('desktop', { kind: 'command', value: 'sudo x' }, { state: { enabled: true, profile: 'desktop', killed: true } }).allowed === true);
const vis = visiblePolicy('desktop', { state: enabledState });
check('I7: visible policy exposes enabled state, rules, limits and kill switch controls',
  vis.schema === ISOLATION_SCHEMA && vis.defaultOff === true && vis.enabled === true && vis.profile.denyCommands.length > 0
  && vis.limits.length === ISOLATION_LIMITS.length && /OLYMPUS_ISOLATION_KILL=1/.test(vis.killSwitchControls.env));

const route = read('src/app/api/olympus/isolation/route.ts');
check('I8: isolation API is auth-gated, default off, explicit confirm and kill switch',
  /requireReadAuth/.test(route) && /requireAuth/.test(route) && /confirm !== true/.test(route) && /defaultOff: true/.test(route)
  && /'kill'/.test(route) && /NO_CACHE_HEADERS/.test(route));

console.log(failures ? `\nv0166-features: ${failures} failure(s)` : '\nv0166-features: all checks passed');
process.exit(failures ? 1 : 0);
