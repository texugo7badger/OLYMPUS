#!/usr/bin/env node
/**
 * v0.2.12 — smart GPT + Free connection in the compact Global console.
 *
 * The pulse must expose the real Free eligibility (fail-closed on canary,
 * consent, quota and training) and a smart route summary: Free for eligible
 * writes, GPT Sol as fallback, Astra only with explicit permission. The UI
 * must keep the compact connection row and the Free toggle.
 *
 * Run: npx tsx scripts/v0212-smart-connection.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-smart-connection-'));
const previous = { ...process.env };
process.env.OLYMPUS_HOME = home;
process.env.HOME = home;
process.env.XDG_DATA_HOME = path.join(home, 'xdg');
process.env.OPENCODE_AUTH_CONTENT = '{}';
process.env.OLYMPUS_DECISION_LEDGER = '0';
delete process.env.OPENCODE_GO_API_KEY;
delete process.env.OPENAI_API_KEY;

let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  -- ${detail}`}`);
  if (!ok) failures++;
}

try {
  const controls = await import('../src/lib/strategy-controls.ts');
  const freeStore = await import('../src/lib/free-routing-store.ts');
  const { buildModelPulse } = await import('../src/lib/model-pulse.ts');
  const { SOL } = await import('../src/lib/phase-routing.ts');

  const off = controls.freeActivationStatus(Date.now(), home);
  check('S1: Free defaults off and is not eligible without explicit opt-in',
    off.active === false && off.reason === 'free-toggle-off', JSON.stringify(off));

  const on = controls.setFreeMode(true, home, Date.now());
  const freeState = freeStore.resolveFreeRouting({ root: ROOT, home, now: Date.now(), phase: 'write', mode: 'eco', dataClass: 'internal' });
  check('S2: real seed stays fail-closed while every canary is pending (no invented eligibility)',
    on.active === true && freeState.selection.usable.length === 0
    && freeState.selection.blockedReasons[freeState.candidates[0].model] === 'free-canary-pending'
    && freeState.candidates.length > 0,
    JSON.stringify({ active: on.active, usable: freeState.selection.usable.length, first: freeState.candidates[0]?.model, reason: freeState.selection.blockedReasons[freeState.candidates[0]?.model] }));

  fs.writeFileSync(path.join(home, 'strategy.json'), JSON.stringify({ strategy: 'go-eco', version: 1 }));
  const pulse = await buildModelPulse({ now: Date.now() });
  check('S3: Model Pulse exposes Free status, top blocking reason and smart GPT route',
    pulse.free?.active === true && pulse.free?.mode === 'eco'
    && pulse.free?.eligible === 0 && pulse.free?.total === freeState.candidates.length
    && pulse.free?.topReason === 'free-canary-pending'
    && pulse.free?.policy?.write === 'free-first' && pulse.free?.policy?.plan === 'subscription'
    && pulse.smart?.writeModel === SOL && pulse.smart?.planFallback === SOL
    && pulse.smart?.freeReady === false && /free-canary-pending/.test(pulse.smart?.summary ?? ''),
    JSON.stringify({ free: pulse.free, smart: pulse.smart }));

  check('S4: Free can never plan/review/judge and never auto-enables PAYG or Astra',
    pulse.free.policy.plan === 'subscription' && pulse.free.policy.review === 'subscription'
    && pulse.free.policy.judge === 'subscription' && pulse.smart.planModel === 'openai/gpt-6.3-astra'
    && /Astra with explicit permission/.test(pulse.smart.summary)
    && pulse.astra.permitted === false,
    JSON.stringify(pulse.smart));

  const ui = read('src/components/olympus/model-pulse.tsx');
  check('S5: compact Global connection row shows GPT + Free and keeps the Free toggle',
    /data-smart-connection/.test(ui) && /data-astra-pill/.test(ui) && /data-free-pill/.test(ui)
    && /data-free-toggle/.test(ui) && /data-free-eligible/.test(ui) && /data-free-reason/.test(ui)
    && /toggleFree/.test(ui) && /strategy-controls/.test(ui) && /notifyStrategyLive/.test(ui)
    && /data-astra-permission/.test(ui) && /data-astra-approve/.test(ui)
    && /data-sol-pill/.test(ui) && /data-executor-budget/.test(ui),
    'missing connection/Free control selector');

  const i18n = read('src/lib/i18n-global-v0211.ts');
  check('S6: connection labels are localized (no hardcoded Portuguese in the component)',
    /connectionLabel/.test(i18n) && /freeLabel/.test(i18n) && /freeToggleFailed/.test(i18n)
    && /smartRouteLabel/.test(i18n) && /Conexão/.test(i18n) && /Connection/.test(i18n),
    'i18n keys missing');

  const { parseChatGptUsageText } = await import('../src/lib/chatgpt-usage-read.ts');
  const realPage = 'ChatGPT Plus\nR$99.90 / month\nPlan limits\n5-hour limit\nResets in 5h 1m\n100% left\nWeekly limit\nResets in 5d 4h\n6% left';
  const parsedPage = parseChatGptUsageText(realPage);
  check('S7: usage parser ignores the plan price and reads both limit windows',
    parsedPage?.h5RemainingPct === 100 && parsedPage?.monthlyRemainingPct === 6
    && parsedPage?.plan === 'Plus',
    JSON.stringify(parsedPage));

  console.log(failures ? `\nv0.2.12 smart connection: ${failures} failure(s)` : '\nv0.2.12 smart connection: all checks passed');
} finally {
  for (const key of Object.keys(previous)) {
    if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
  }
  fs.rmSync(home, { recursive: true, force: true });
}
process.exit(failures ? 1 : 0);
