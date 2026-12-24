#!/usr/bin/env node
/**
 * v0.2.13 — owner-authorized execution fixes:
 *   - read-only AppImage strategy switch persists state without rewriting mount;
 *   - Workers AI PAYG works only with explicit owner consent;
 *   - connected free lanes + OpenCode DeepSeek free become eligible only with
 *     the explicit local owner override; default remains fail-closed.
 *
 * Run: npx tsx scripts/v0213-owner-fixes.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures += 1;
}

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-owner-fixes-'));
const home = path.join(tmp, 'home');
fs.mkdirSync(home, { recursive: true });
const now = Date.parse('2026-12-23T19:20:00Z');
const prev = { ...process.env };
try {
  process.env.OLYMPUS_HOME = home;
  process.env.HOME = tmp;
  process.env.OPENCODE_AUTH_CONTENT = JSON.stringify({ opencode: { key: 'test-opencode-key' } });
  process.env.OPENCODE_DATA_DIR = path.join(tmp, 'no-db');
  delete process.env.OLYMPUS_CLOUDFLARE_PAYG;
  delete process.env.OLYMPUS_FREE_OWNER_OVERRIDE;
  delete process.env.GROQ_API_KEY;

  const consents = await import('../src/lib/owner-consents.ts');
  const freeStore = await import('../src/lib/free-routing-store.ts');
  const { resolveGuardedModelRoute } = await import('../src/lib/agent-model.ts');
  const { EXECUTOR } = await import('../src/lib/phase-routing.ts');
  const controls = await import('../src/lib/strategy-controls.ts');

  const beforeFree = freeStore.resolveFreeRouting({ root: ROOT, home, now, phase: 'write', mode: 'eco', dataClass: 'internal' });
  check('O1: default without override stays fail-closed (0 free eligible, no DeepSeek free)',
    beforeFree.selection.usable.length === 0 && !beforeFree.candidates.some((c) => c.model === 'opencode/deepseek-v4.1-flash-free'),
    JSON.stringify({ usable: beforeFree.selection.usable.length, total: beforeFree.candidates.length }));

  const baseRoute = await resolveGuardedModelRoute('apollo', 'opencode-go/deepseek-v4.1-flash', {
    now, home, phase: 'plan', strategy: 'go-eco',
    goQuota: { state: 'exhausted', reason: 'test', checkedAt: new Date(now).toISOString() },
    chatgptQuota: { state: 'unknown', reason: 'test', checkedAt: new Date(now).toISOString() },
  });
  check('O2: without consent, exhausted GO + unknown ChatGPT does not fall back to Workers',
    Boolean(baseRoute?.blocked) || baseRoute?.chosen !== EXECUTOR, JSON.stringify({ chosen: baseRoute?.chosen, reason: baseRoute?.reason }));

  fs.writeFileSync(path.join(home, 'cloudflare-payg-consent.json'), JSON.stringify({
    schema: consents.CLOUDFLARE_PAYG_CONSENT_SCHEMA, granted: true, grantedAt: new Date(now).toISOString(), scope: 'cloudflare-workers-ai-payg', approvedBy: 'owner',
  }));
  fs.writeFileSync(path.join(home, 'free-lanes-owner-override.json'), JSON.stringify({
    schema: consents.FREE_LANES_OWNER_OVERRIDE_SCHEMA, granted: true, grantedAt: new Date(now).toISOString(), allowPendingCanary: true, allowUnknownQuota: true, allowUnknownTraining: true, approvedBy: 'owner',
  }));
  check('O3: explicit consent files are read as granted',
    consents.cloudflarePaygApproved(now, home) === true && consents.readFreeLanesOwnerOverride(now, home).granted === true);

  controls.setFreeMode(true, home, now);
  const afterFree = freeStore.resolveFreeRouting({ root: ROOT, home, now, phase: 'write', mode: 'eco', dataClass: 'internal' });
  check('O4: owner override makes connected free lanes eligible and selects OpenCode DeepSeek free',
    afterFree.selection.usable.length > 0 && afterFree.selection.chosen?.candidate.model === 'opencode/deepseek-v4.1-flash-free',
    JSON.stringify({ usable: afterFree.selection.usable.length, chosen: afterFree.selection.chosen?.candidate.model }));

  const writeRoute = await resolveGuardedModelRoute('apollo', 'opencode-go/deepseek-v4.1-flash', {
    now, home, phase: 'write', strategy: 'go-eco', dataClass: 'internal',
    goQuota: { state: 'exhausted', reason: 'test', checkedAt: new Date(now).toISOString() },
    chatgptQuota: { state: 'unknown', reason: 'test', checkedAt: new Date(now).toISOString() },
  });
  check('O5: write route uses free DeepSeek instead of parking',
    writeRoute?.chosen === 'opencode/deepseek-v4.1-flash-free' && !writeRoute?.blocked,
    JSON.stringify({ chosen: writeRoute?.chosen, reason: writeRoute?.reason }));

  const planRoute = await resolveGuardedModelRoute('apollo', 'openai/gpt-6.2-sol', {
    now, home, phase: 'plan', strategy: 'go-eco',
    goQuota: { state: 'exhausted', reason: 'test', checkedAt: new Date(now).toISOString() },
    chatgptQuota: { state: 'unknown', reason: 'test', checkedAt: new Date(now).toISOString() },
  });
  check('O6: a blocked subscription lane still falls back to owner-approved Workers PAYG',
    planRoute?.chosen === EXECUTOR && !planRoute?.blocked
    && (planRoute?.prechecks || []).includes('cloudflare-payg'),
    JSON.stringify({ chosen: planRoute?.chosen, reason: planRoute?.reason, prechecks: planRoute?.prechecks }));

  const browserUsage = await import('../src/lib/chatgpt-browser-usage.ts');
  browserUsage.writeChatGptBrowserUsage({ h5RemainingPct: 98, monthlyRemainingPct: 5, plan: 'Plus' }, now - 120_000);
  const { readChatGptQuotaAssessment } = await import('../src/lib/chatgpt-quota.ts');
  const fresh = await readChatGptQuotaAssessment(async () => ({ ok: false, status: 401, json: async () => ({}) }), now);
  check('O10: a 2-minute-old browser anchor is fresh evidence now (checkedAt = probe time, not anchor time)',
    fresh.state === 'available' && fresh.checkedAt === new Date(now).toISOString(),
    JSON.stringify(fresh));
  const solPlan = await resolveGuardedModelRoute('apollo', 'opencode-go/deepseek-v4.1-flash', {
    now, home, phase: 'plan', strategy: 'go-eco',
    fetchImpl: async () => ({ ok: false, status: 401, json: async () => ({}) }),
    goQuota: { state: 'exhausted', reason: 'test', checkedAt: new Date(now).toISOString() },
  });
  check('O11: ECO planning chooses SOL 6.2 (not Workers) when the browser anchor is fresh',
    solPlan?.chosen === 'openai/gpt-6.2-sol' && !solPlan?.blocked,
    JSON.stringify({ chosen: solPlan?.chosen, reason: solPlan?.reason }));

  const strategySrc = fs.readFileSync(path.join(ROOT, 'src/app/api/olympus/strategy/route.ts'), 'utf-8');
  check('O7: strategy route skips apply-strategy on a read-only AppImage root but persists state',
    /rootWritable/.test(strategySrc) && /read-only runtime root/.test(strategySrc) && /writeStrategyState\(/.test(strategySrc),
    'read-only branch missing');

  const buildUi = fs.readFileSync(path.join(ROOT, 'src/components/olympus/model-build-dialog.tsx'), 'utf-8');
  const parthenon = fs.readFileSync(path.join(ROOT, 'src/components/olympus/global-parthenon.tsx'), 'utf-8');
  check('O8: model-build box + collapsible Global Parthenon rail are wired',
    /data-model-build-dialog/.test(buildUi) && /set-active/.test(buildUi) && /rail\?: boolean/.test(parthenon) && /data-global-parthenon-collapsed/.test(parthenon) && /data-global-layout/.test(fs.readFileSync(path.join(ROOT, 'src/components/olympus/global-console.tsx'), 'utf-8')),
    'UI wiring missing');
  check('O9: model-build fetch effect does not depend on the unstable onClose prop (no render/fetch loop)',
    /onCloseRef\.current = onClose/.test(buildUi) && /\}, \[open, load\]\);/.test(buildUi) && !/\}, \[open, load, onClose\]\);/.test(buildUi),
    'unstable onClose dependency would restart load every render');

  const terminalUi = fs.readFileSync(path.join(ROOT, 'src/components/olympus/interactive-terminal.tsx'), 'utf-8');
  const commandUi = fs.readFileSync(path.join(ROOT, 'src/components/olympus/parthenon-command.tsx'), 'utf-8');
  const modeSwitch = fs.readFileSync(path.join(ROOT, 'src/components/olympus/routing-mode-switch.tsx'), 'utf-8');
  const globalUi = fs.readFileSync(path.join(ROOT, 'src/components/olympus/global-console.tsx'), 'utf-8');
  check('O12: single terminal adopts the Global pattern (shared mode switch, Model Pulse, build box, singular project strip)',
    /import RoutingModeSwitch/.test(terminalUi) && /<RoutingModeSwitch active=\{active\}/.test(terminalUi)
    && /<ModelPulse project=\{projectSlug\}/.test(terminalUi) && /<ModelBuildDialog open=\{buildOpen\}/.test(terminalUi)
    && /data-project-strip/.test(terminalUi) && /data-project-layout/.test(terminalUi) && /data-project-parthenon-rail/.test(terminalUi)
    && /hidden md:flex/.test(terminalUi) && /data-project-terminal-compact/.test(terminalUi),
    'single terminal is missing the Global pattern');
  check('O13: project Parthenon uses the compact Global deck (no Nakkas backdrop) for one project',
    /data-project-parthenon-deck/.test(commandUi) && /data-project-parthenon-apollo/.test(commandUi) && /data-project-parthenon-atlas/.test(commandUi)
    && !/parthenon-nakkas/.test(commandUi) && /<ParthenonCommand/.test(fs.readFileSync(path.join(ROOT, 'src/components/olympus/god-panel.tsx'), 'utf-8')),
    'project Parthenon still uses the old deck');
  check('O14: Global and single terminals share the same ECO/MODERATE/BURN switch with BURN confirm',
    /import RoutingModeSwitch/.test(globalUi) && /<RoutingModeSwitch active=\{open\}/.test(globalUi)
    && /data-routing-mode-option/.test(modeSwitch) && /BurnConfirmDialog/.test(modeSwitch)
    && /notifyStrategyLive/.test(modeSwitch) && /set-active/.test(modeSwitch),
    'routing mode switch is not shared');
  check('O15: every terminal instance uses the updated InteractiveTerminal (project tabs, compact Apollo surface, screens)',
    /<InteractiveTerminal project=\{tab\.project\} active=\{visible\} compact=\{compact\} \/>/.test(fs.readFileSync(path.join(ROOT, 'src/app/page.tsx'), 'utf-8'))
    && /<InteractiveTerminal project=\{activeProject \?\? undefined\} active compact=\{false\} \/>/.test(fs.readFileSync(path.join(ROOT, 'src/components/olympus/screen-stage.tsx'), 'utf-8')),
    'a terminal surface still bypasses the shared terminal');

  const { parseGlobalOperation } = await import('../src/lib/global-operations.ts');
  const masterPrompt = `[PROMPT MESTRE — GLOBAL / APOLLO OLYMPUS]\n\nVocê é o Apollo/Global. ${'regra '.repeat(40)}\nCOMO fallback (respeitando o orçamento local); BURN nunca automático; Astra nunca em execução; os projetos 7badger, mirante e texugo estão em execução conforme o plano. ${'detalhe '.repeat(200)}`;
  check('O16: a long master prompt containing status-like words is a real task, never a local status/resume command',
    masterPrompt.length > 240 && parseGlobalOperation(masterPrompt) === null,
    JSON.stringify(parseGlobalOperation(masterPrompt)));
  check('O17: short operational commands still classify as status/resume',
    parseGlobalOperation('status')?.kind === 'status'
    && parseGlobalOperation('quais projetos estão rodando?')?.kind === 'status'
    && parseGlobalOperation('execute todos os projetos')?.kind === 'resume'
    && parseGlobalOperation('plano aprovado, pode executar')?.kind === 'resume',
    'operational command classification regressed');

  const { routeGodModel } = await import('../src/lib/agent-model.ts');
  const paygModel = 'opencode/gpt-6.1-sol';
  consents.writeOwnerPaygConsent(false, now, home);
  const paygOff = routeGodModel('apollo', paygModel, { now, home, phase: 'write' });
  const goOff = routeGodModel('apollo', 'opencode-go/deepseek-v4.1-flash', {
    now, home, phase: 'plan', strategy: 'go-eco',
    goQuota: { state: 'exhausted', reason: 'test', checkedAt: new Date(now).toISOString() },
  });
  consents.writeOwnerPaygConsent(true, now, home);
  const paygOn = routeGodModel('apollo', paygModel, { now, home, phase: 'write' });
  const goOn = routeGodModel('apollo', 'opencode-go/deepseek-v4.1-flash', {
    now, home, phase: 'plan', strategy: 'go-eco',
    goQuota: { state: 'exhausted', reason: 'test', checkedAt: new Date(now).toISOString() },
  });
  const workersOn = routeGodModel('apollo', EXECUTOR, { now, home, phase: 'write' });
  check('O18: one shared PAYG toggle enables Workers AI overage + OpenCode credits (Go Extra Usage + opencode/ lanes) in ECO/MODERATE/BURN',
    Boolean(paygOff?.blocked) && /payg-not-authorized/.test(String(paygOff?.reason))
    && Boolean(goOff?.blocked) && /quota-exhausted/.test(String(goOff?.reason))
    && paygOn?.chosen === paygModel && !paygOn?.blocked && /explicit-payg-approved/.test(String(paygOn?.reason))
    && goOn?.chosen === 'opencode-go/deepseek-v4.1-flash' && !goOn?.blocked && /explicit-payg-approved-opencode-go/.test(String(goOn?.reason))
    && workersOn?.chosen === EXECUTOR && !workersOn?.blocked && (workersOn?.prechecks || []).includes('cloudflare-payg')
    && consents.readCloudflarePaygConsent(now, home).granted === true
    && consents.readOpenCodePaygConsent(now, home).granted === true
    && consents.ownerPaygApproved(now, home) === true,
    JSON.stringify({ paygOff: paygOff?.reason, goOff: goOff?.reason, paygOn: paygOn?.reason, goOn: goOn?.reason, workersOn: workersOn?.reason }));

  const controlsSrc = fs.readFileSync(path.join(ROOT, 'src/app/api/olympus/strategy-controls/route.ts'), 'utf-8');
  const pulseUi = fs.readFileSync(path.join(ROOT, 'src/components/olympus/model-pulse.tsx'), 'utf-8');
  const buildUi2 = fs.readFileSync(path.join(ROOT, 'src/components/olympus/model-build-dialog.tsx'), 'utf-8');
  check('O19: the UI exposes the PAYG toggle in Model Pulse and the build box (shared Workers + OpenCode)',
    /set-payg/.test(controlsSrc) && /writeOwnerPaygConsent/.test(controlsSrc)
    && /data-payg-toggle/.test(pulseUi) && /set-payg/.test(pulseUi) && /Workers \+ OpenCode/.test(pulseUi)
    && /data-build-payg-toggle/.test(buildUi2) && /PAYG Workers \+ OpenCode/.test(buildUi2),
    'PAYG toggle missing');

  const mobileAccess = fs.readFileSync(path.join(ROOT, 'src/lib/mobile-device-access.ts'), 'utf-8');
  const mobilePage = fs.readFileSync(path.join(ROOT, 'src/app/m/page.tsx'), 'utf-8');
  const mobileParthenon = fs.readFileSync(path.join(ROOT, 'src/components/olympus/mobile-parthenon.tsx'), 'utf-8');
  const authSrc = fs.readFileSync(path.join(ROOT, 'src/lib/auth.ts'), 'utf-8');
  const sessionSrc = fs.readFileSync(path.join(ROOT, 'src/app/api/olympus/mobile/session/route.ts'), 'utf-8');
  check('O20: mobile/webview auth + full shell are fixed (allowlist, device-credential exchange, theme/Parthenon headers)',
    /'\/api\/olympus\/language'/.test(mobileAccess) && /'\/api\/olympus\/model-pulse'/.test(mobileAccess)
    && /'\/api\/olympus\/atlas\/warden'/.test(mobileAccess) && /'\/api\/olympus\/mobile\/tunnel'/.test(mobileAccess)
    && /mobileFetch\('\/api\/olympus\/theme', \{ cache: 'no-store', headers \}\)/.test(mobilePage)
    && /<ModelPulse project=\{active\} token=\{token\}/.test(mobilePage)
    && /headers = \{\}/.test(mobileParthenon) && /headers \}/.test(mobileParthenon)
    && /olympus_shell/.test(authSrc) && /olympus_shell/.test(sessionSrc)
    && /provided\.startsWith\('oly_device_'\)/.test(sessionSrc)
    && /window\.location\.replace\(window\.location\.pathname \+ window\.location\.search\)/.test(fs.readFileSync(path.join(ROOT, 'src/app/page.tsx'), 'utf-8')),
    'mobile/webview fix missing');

  const voiceSpeak = fs.readFileSync(path.join(ROOT, 'src/app/api/olympus/voice/speak/route.ts'), 'utf-8');
  const voiceStatus = fs.readFileSync(path.join(ROOT, 'src/app/api/olympus/voice/status/route.ts'), 'utf-8');
  const sttSrc = fs.readFileSync(path.join(ROOT, 'scripts/stt-whisper.py'), 'utf-8');
  const actionSrc = fs.readFileSync(path.join(ROOT, 'src/app/api/olympus/action/route.ts'), 'utf-8');
  const sessionLib = fs.readFileSync(path.join(ROOT, 'src/lib/opencode-session.ts'), 'utf-8');
  check('O21: voice + language cover all 9 languages and the UI language overrides stale session detection',
    /ar: \{/.test(voiceSpeak) && /ko: \{/.test(voiceSpeak) && /for \(const voice of candidates\)/.test(voiceSpeak)
    && /languages: 9/.test(voiceStatus) && /"ar", "ko"/.test(sttSrc)
    && /ar: 'العربية', ko: '한국어'/.test(actionSrc) && /uiLanguage/.test(actionSrc) && /uiLanguage/.test(sessionLib)
    && /const uiLang = uiRaw === 'pt-BR' \? 'pt' : uiRaw/.test(sessionLib),
    'voice/language coverage incomplete');
} finally {
  for (const key of Object.keys(process.env)) if (!(key in prev)) delete process.env[key];
  for (const [key, value] of Object.entries(prev)) if (value !== undefined) process.env[key] = value;
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(failures === 0 ? '\nv0.2.13 owner fixes: all checks passed' : `\nv0.2.13 owner fixes: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
