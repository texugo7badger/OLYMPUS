#!/usr/bin/env node
/**
 * policy.test.mjs — v0.1.48.
 *
 * Declarative policy layer:
 *   - olympus.json + builds/*.json validate and hash reproducibly;
 *   - the hash is recorded in ~/.olympus/go-plan.json;
 *   - builds are user-editable with strict validation;
 *   - a build requiring a missing subscription is refused;
 *   - exactly three visible modes: ECO / MODERATE / BURN;
 *   - legacy aliases normalize and migrate without implicit BURN;
 *   - BURN guard: off by default, explicit confirm, ceiling, expiry,
 *     kill switch and never bypassing cost-caps/Budget Broker;
 *   - clean-install contract 10 gods / 61 demigods / 0 MCP / 0 skills.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-policy-'));
process.env.OLYMPUS_HOME = HOME;
process.env.OLYMPUS_ROOT = ROOT;

let failures = 0;
function expect(name, cond, detail) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' — ' + String(detail).slice(0, 280)}`);
  if (!cond) failures++;
}

const policy = await import('../src/lib/policy.ts');
const modes = await import('../src/lib/policy-modes.ts');
const burn = await import('../src/lib/burn-guard.ts');
const budget = await import('../src/lib/budget-guard.ts');
const strategies = await import('../src/lib/model-strategies.ts');
const strategyState = await import('../src/lib/strategy-state.ts');
const goUsage = await import('../src/lib/go-usage.ts');
const spend = await import('../src/lib/spend-guard.ts');

// ── P-1..P-2: policy file + schema + hash reproducibility ───────────────────
const filePolicy = JSON.parse(fs.readFileSync(path.join(ROOT, 'olympus.json'), 'utf-8'));
expect('P-1: olympus.json passes the versioned schema', policy.validatePolicy(filePolicy).length === 0 && filePolicy.schema === 'olympus.policy/1' && filePolicy.version === 1, JSON.stringify(policy.validatePolicy(filePolicy)));
const bundleA = policy.computePolicyBundle(ROOT);
const bundleB = policy.computePolicyBundle(ROOT);
expect('P-2: policy and builds hashes are reproducible', bundleA.hash === bundleB.hash && bundleA.policyHash === bundleB.policyHash && bundleA.buildsHash === bundleB.buildsHash && /^[0-9a-f]{64}$/.test(bundleA.hash), JSON.stringify({ a: bundleA.hash, b: bundleB.hash }));
const reordered = Object.fromEntries(Object.entries({ ...filePolicy, burn: Object.fromEntries(Object.entries(filePolicy.burn).reverse()) }).reverse());
expect('P-3: canonical JSON ignores object key order', policy.canonicalJson(reordered) === policy.canonicalJson(filePolicy) && policy.sha256Hex(policy.canonicalJson(reordered)) === bundleA.policyHash, 'canonical drift');
const badPolicy = JSON.parse(JSON.stringify(filePolicy));
badPolicy.burn.defaultEnabled = true;
badPolicy.budget.planPct = 20;
badPolicy.strategies.visible.push({ key: 'zen', id: 'zen-balanced', label: 'ZEN', aliases: ['zen'] });
const badPolicyProblems = policy.validatePolicy(badPolicy);
expect('P-4: invalid policy is rejected (BURN default on, reserve drift, >3 modes)', badPolicyProblems.some((p) => /defaultEnabled/.test(p)) && badPolicyProblems.some((p) => /100|15\/55\/30/.test(p)) && badPolicyProblems.some((p) => /exactly 3/.test(p)), badPolicyProblems.join(' | '));

// ── P-5..P-7: builds are valid policy data, strict whitelist ────────────────
const records = policy.readBuildRecords(ROOT);
const expectedBuilds = ['clean.json', 'a.json', 'b.json', 'c.json', 'd.json', 'e.json', 'f.json', 'g.json'];
expect('P-5: every shipped build validates (clean + A/B/C/D + E/F/G = 8)', records.length === 8 && expectedBuilds.every((f) => records.some((r) => r.file === f)) && records.every((r) => r.valid && r.hash), JSON.stringify(records.map((r) => ({ f: r.file, ok: r.valid, p: r.problems }))));
const buildE = records.find((r) => r.file === 'e.json')?.build;
const buildG = records.find((r) => r.file === 'g.json')?.build;
expect('P-5b: Go Plus-only (E) and Go Plus + ChatGPT Plus (G) builds carry the subscription-first wallet', buildE?.requires?.join(',') === 'go_plus' && modes.normalizeStrategyId(buildE?.strategy) === 'go-balanced' && buildE?.clean === true && ['A', 'B', 'C', 'D'].includes(buildE?.base)
  && buildG?.requires?.join(',') === 'go_plus,chatgpt_plus' && modes.normalizeStrategyId(buildG?.strategy) === 'go-balanced' && buildG?.clean === true && ['A', 'B', 'C', 'D'].includes(buildG?.base)
  && buildE?.mcp?.enabled?.length === 0 && buildG?.skills?.enabled?.length === 0
  && records.find((r) => r.file === 'f.json')?.build?.requires?.length === 0 && records.find((r) => r.file === 'f.json')?.build?.optIn?.judgmentAllowed === false, JSON.stringify({ e: buildE, g: buildG }));
const cleanRec = records.find((r) => r.file === 'clean.json');
expect('P-6: clean build is 10 gods / 61 demigods / 0 MCP / 0 skills / no subscription', cleanRec?.build?.agents?.gods === 10 && cleanRec?.build?.agents?.demigods === 61 && cleanRec.build.mcp.enabled.length === 0 && cleanRec.build.skills.enabled.length === 0 && cleanRec.build.requires.length === 0 && cleanRec.build.clean === true, JSON.stringify(cleanRec?.build));
const allBuildStrategies = records.map((r) => modes.normalizeStrategyId(r.build?.strategy));
expect('P-7: no build can install BURN implicitly', records.every((r) => r.valid) && allBuildStrategies.every((s) => s !== 'go-ultra'), allBuildStrategies.join(','));
const badBuilds = [
  { ...cleanRec.build, schema: 'olympus.build/99' },
  { ...cleanRec.build, id: 'bad', mcp: { enabled: ['github'] } },
  { ...cleanRec.build, id: 'bad', skills: { enabled: ['x'] } },
  { ...cleanRec.build, id: 'bad', strategy: 'go-ultra' },
  { ...cleanRec.build, id: 'bad', requires: ['netflix'] },
  { ...cleanRec.build, id: 'bad', code: 'process.exit(0)' },
];
expect('P-8: invalid builds are refused (schema, MCP, skills, BURN, subscription, code field)', badBuilds.every((b) => policy.validatePolicyBuild(b).length > 0), badBuilds.map((b) => policy.validatePolicyBuild(b).join(',')).join(' | '));

// ── P-9..P-11: user builds + install gate ──────────────────────────────────
const userHome = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-policy-user-'));
const badSave = policy.saveUserBuild({ ...cleanRec.build, id: 'user-bad', mcp: { enabled: ['filesystem'] } }, { home: userHome });
expect('P-9: saving an invalid user build is refused and writes nothing', badSave.ok === false && !fs.existsSync(path.join(policy.userBuildsDir(userHome), 'user-bad.json')), JSON.stringify(badSave));
const userBuild = {
  schema: 'olympus.build/1', version: 1, id: 'user-c', name: 'My C', base: 'C', strategy: 'go-balanced', requires: ['go', 'chatgpt_plus'],
  clean: true, mcp: { enabled: [] }, skills: { enabled: [] }, instincts: { seed: ['plan-first'] }, optIn: { install: 'lazy', market: 'not-in-core' }, note: 'user build',
};
const goodSave = policy.saveUserBuild(userBuild, { home: userHome });
expect('P-10: a valid user build saves with a reproducible hash and 0600 mode', goodSave.ok === true && goodSave.hash === policy.buildHash(userBuild) && (fs.statSync(path.join(policy.userBuildsDir(userHome), 'user-c.json')).mode & 0o777) === 0o600, JSON.stringify(goodSave));
const missA = policy.installPolicyBuild('a', { root: ROOT, home: userHome, available: [] });
expect('P-11: build A without GO subscription is refused', missA.ok === false && missA.code === 'MISSING_SUBSCRIPTION' && missA.missing.includes('go'), JSON.stringify(missA));
const missC = policy.installPolicyBuild('c', { root: ROOT, home: userHome, available: ['go'] });
expect('P-12: build C with GO but no ChatGPT Plus is refused', missC.ok === false && missC.code === 'MISSING_SUBSCRIPTION' && missC.missing.join(',') === 'chatgpt_plus', JSON.stringify(missC));
const missD = policy.installPolicyBuild('d', { root: ROOT, home: userHome, available: ['go', 'chatgpt_plus'] });
expect('P-13: build D without Zen is refused', missD.ok === false && missD.missing.join(',') === 'zen', JSON.stringify(missD));
const okC = policy.installPolicyBuild('c', { root: ROOT, home: userHome, available: ['go', 'chatgpt_plus'], now: 1_800_000_000_000 });
expect('P-14: build C installs only when every required subscription is present', okC.ok === true && okC.installed?.strategy === 'go-balanced' && fs.existsSync(path.join(policy.userBuildsDir(userHome), 'installed.json')), JSON.stringify(okC));
const installUser = policy.installPolicyBuild('user-c', { root: ROOT, home: userHome, available: ['go', 'chatgpt_plus'] });
expect('P-15: a user-edited build uses the same validation + subscription gate', installUser.ok === true && installUser.installed?.hash === goodSave.hash, JSON.stringify(installUser));

// ── P-16..P-17: policy hash recorded in go-plan.json ───────────────────────
const planHome = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-policy-plan-'));
fs.writeFileSync(path.join(planHome, 'go-plan.json'), JSON.stringify({ plan: 'go', startedAt: '2026-12-01T00:00:00.000Z', note: 'keep-me' }));
const record = policy.syncPolicyHashToGoPlan({ home: planHome, root: ROOT, now: 1_800_000_000_000 });
const planRaw = JSON.parse(fs.readFileSync(path.join(planHome, 'go-plan.json'), 'utf-8'));
expect('P-16: policy hash is recorded in go-plan.json preserving plan + startedAt + extras', record.hash === bundleA.hash && planRaw.plan === 'go' && planRaw.startedAt === '2026-12-01T00:00:00.000Z' && planRaw.note === 'keep-me' && planRaw.policy.hash === bundleA.hash && planRaw.policy.schema === 'olympus.policy/1', JSON.stringify(planRaw));
const prevHome = process.env.OLYMPUS_HOME;
process.env.OLYMPUS_HOME = planHome;
goUsage.writeGoPlan('go-plus', 1_800_000_000_000);
process.env.OLYMPUS_HOME = prevHome;
const afterPlan = JSON.parse(fs.readFileSync(path.join(planHome, 'go-plan.json'), 'utf-8'));
expect('P-17: writeGoPlan keeps the policy record when the plan changes', afterPlan.plan === 'go-plus' && afterPlan.policy?.hash === bundleA.hash, JSON.stringify(afterPlan));

// ── P-18..P-20: exactly three visible modes + alias normalization ──────────
const entries = strategies.strategyEntries();
expect('P-18: strategyEntries exposes exactly ECO / MODERATE / BURN', entries.length === 3 && entries.map((e) => e.id).join(',') === 'go-eco,go-balanced,go-ultra' && entries.map((e) => e.label).join(',') === 'ECO,MODERATE,BURN', JSON.stringify(entries.map((e) => ({ id: e.id, label: e.label }))));
expect('P-19: no internal lane is exposed (zen/local/free/quality/budget/custom)', entries.every((e) => ['go-eco', 'go-balanced', 'go-ultra'].includes(e.id)) && !entries.some((e) => /zen-|local|free-|quality|budget|custom/.test(e.id)), JSON.stringify(entries.map((e) => e.id)));
const aliasChecks = {
  'go-budget': 'go-eco', eco: 'go-eco', 'go-eco': 'go-eco',
  balanced: 'go-balanced', moderate: 'go-balanced', 'go-moderate': 'go-balanced', 'go-balanced': 'go-balanced',
  burn: 'go-ultra', 'go-burn': 'go-ultra', 'go-ultra': 'go-ultra', ultra: 'go-ultra',
  'go-quality': 'go-balanced', 'go-max-quality': 'go-balanced', quality: 'go-balanced',
  'zen-balanced': 'zen-balanced', local: 'local', 'custom-x': 'custom-x',
};
expect('P-20: legacy aliases normalize to the canonical ids; internal lanes stay addressable', Object.entries(aliasChecks).every(([from, to]) => modes.normalizeStrategyId(from) === to), JSON.stringify(Object.fromEntries(Object.keys(aliasChecks).map((k) => [k, modes.normalizeStrategyId(k)]))));
expect('P-21: strategyEntries marks BURN as burnGuarded and keeps its GO Plus map', entries[2].burnGuarded === true && entries[2].planAware === true && Boolean(strategies.resolveStrategyGods('go-ultra', 'go-plus')), JSON.stringify(entries[2]));

// ── P-22..P-28: BURN guard defaults, confirmation, ceilings, expiry, kill ──
const burnHome = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-policy-burn-'));
const T0 = Date.parse('2026-12-14T12:00:00.000Z');
const burnOpts = { home: burnHome, root: ROOT };
const fresh = burn.burnGuardStatus(T0, burnOpts);
expect('P-22: BURN is off by default and blocked until confirmed', fresh.active === false && fresh.allowed === false && fresh.blockedReason === 'not-confirmed' && /blocked/i.test(String(burn.burnGuardBlock('go-ultra', { ...burnOpts, now: T0 }))), JSON.stringify(fresh));
const denied = burn.activateBurn({ confirm: false }, { ...burnOpts, now: T0 });
expect('P-23: activation without explicit confirm:true is refused', denied.ok === false && !fs.existsSync(burn.burnGuardFile(burnHome)), JSON.stringify(denied));
const activated = burn.activateBurn({ confirm: true, confirmedBy: 'test' }, { ...burnOpts, now: T0 });
const activeStatus = burn.burnGuardStatus(T0, burnOpts);
expect('P-24: explicit confirm opens one session with policy ceiling + expiry', activated.ok === true && activeStatus.allowed === true && activeStatus.sessionCeilingUsd === 5 && activeStatus.minutes === 30 && activeStatus.expiresAt === new Date(T0 + 30 * 60_000).toISOString() && (fs.statSync(burn.burnGuardFile(burnHome)).mode & 0o777) === 0o600 && burn.burnGuardBlock('go-ultra', { ...burnOpts, now: T0 }) === null, JSON.stringify(activeStatus));
const clamped = burn.activateBurn({ confirm: true, minutes: 999, ceilingUsd: 999 }, { ...burnOpts, now: T0 });
expect('P-25: requested minutes/ceiling are clamped to the policy maximums (120 min / $25)', clamped.ok === true && clamped.status.sessionCeilingUsd === 25 && clamped.status.minutes === 120, JSON.stringify(clamped.status));
burn.activateBurn({ confirm: true }, { ...burnOpts, now: T0 });
const expired = burn.burnGuardStatus(T0 + 31 * 60_000, burnOpts);
expect('P-26: the session expires and blocks BURN again', expired.allowed === false && expired.blockedReason === 'expired' && /expired/.test(String(burn.burnGuardBlock('go-ultra', { ...burnOpts, now: T0 + 31 * 60_000 }))), JSON.stringify({ allowed: expired.allowed, reason: expired.blockedReason }));
const effExpired = burn.effectivePolicyStrategy('go-ultra', { ...burnOpts, now: T0 + 31 * 60_000 });
expect('P-27: an expired/unconfirmed stored go-ultra resolves to MODERATE (never implicit burn)', effExpired.strategy === 'go-balanced' && effExpired.degraded === true && effExpired.requested === 'go-ultra', JSON.stringify(effExpired));
burn.activateBurn({ confirm: true, ceilingUsd: 2 }, { ...burnOpts, now: T0 });
fs.mkdirSync(path.join(burnHome, 'metrics'), { recursive: true });
fs.writeFileSync(path.join(burnHome, 'metrics', 'cost.jsonl'), JSON.stringify({ ts: new Date(T0 + 60_000).toISOString(), model: 'opencode-go/deepseek-v4.1-flash', spend_estimated_usd: 2.5, input_tokens: 10, output_tokens: 10 }) + '\n');
const ceilingHit = burn.burnGuardStatus(T0 + 2 * 60_000, burnOpts);
expect('P-28: reaching the session USD ceiling blocks BURN before any next call', ceilingHit.allowed === false && ceilingHit.blockedReason === 'session-ceiling' && ceilingHit.spentUsd === 2.5 && ceilingHit.remainingUsd === 0 && /session ceiling/.test(String(burn.burnGuardBlock('go-ultra', { ...burnOpts, now: T0 + 2 * 60_000 }))), JSON.stringify({ allowed: ceilingHit.allowed, reason: ceilingHit.blockedReason, spent: ceilingHit.spentUsd }));
const killed = burn.killBurn({ ...burnOpts, now: T0 });
const afterKill = burn.activateBurn({ confirm: true }, { ...burnOpts, now: T0 + 3 * 60_000 });
expect('P-29: kill switch stops the session and refuses reactivation until explicitly reset', killed.killSwitch === true && killed.allowed === false && afterKill.ok === false && /kill switch/i.test(String(afterKill.error)), JSON.stringify({ killed: killed.blockedReason, afterKill }));
const reset = burn.resetBurnKillSwitch({ ...burnOpts, now: T0 + 4 * 60_000 });
const reactivated = burn.activateBurn({ confirm: true }, { ...burnOpts, now: T0 + 5 * 60_000 });
expect('P-30: resetting the kill switch allows a new explicit session only', reset.killSwitch === false && reset.allowed === false && reactivated.ok === true, JSON.stringify({ reset: reset.blockedReason, reactivated: reactivated.ok }));

// ── P-31..P-34: legacy migration + budget guard + cost caps never bypassed ─
function stateHome(strategy) {
  const h = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-policy-migrate-'));
  fs.writeFileSync(path.join(h, 'strategy.json'), JSON.stringify({ strategy, version: 1 }));
  return h;
}
const hBudget = stateHome('go-budget');
const mBudget = burn.migrateLegacyStrategyState({ home: hBudget, root: ROOT, now: T0 });
expect('P-31: legacy go-budget migrates to ECO', mBudget.migrated === true && mBudget.to === 'go-eco' && JSON.parse(fs.readFileSync(path.join(hBudget, 'strategy.json'), 'utf-8')).strategy === 'go-eco', JSON.stringify(mBudget));
const hQuality = stateHome('go-quality');
const mQuality = burn.migrateLegacyStrategyState({ home: hQuality, root: ROOT, now: T0 });
expect('P-32: legacy go-quality migrates to MODERATE, never implicit BURN', mQuality.migrated === true && mQuality.to === 'go-balanced' && JSON.parse(fs.readFileSync(path.join(hQuality, 'strategy.json'), 'utf-8')).migratedFrom === 'go-quality', JSON.stringify(mQuality));

const budgetHome = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-policy-budget-'));
const prevHome2 = process.env.OLYMPUS_HOME;
process.env.OLYMPUS_HOME = budgetHome;
burn.activateBurn({ confirm: true }, { root: ROOT, now: Date.now() });
expect('P-33: active BURN passes budgetGuardBlock; open mode alone cannot unlock it', budget.budgetGuardBlock('go-ultra') === null && budget.budgetGuardBlock('go-budget') === null && budget.budgetGuardBlock('go-quality') === null, String(budget.budgetGuardBlock('go-ultra')));
burn.killBurn({ root: ROOT });
budget.writeBudgetGuard({ mode: 'open' });
expect('P-34: budget-guard open mode + killed BURN still blocks go-ultra and its burn alias', /blocked/i.test(String(budget.budgetGuardBlock('go-ultra'))) && /blocked/i.test(String(budget.budgetGuardBlock('burn'))), String(budget.budgetGuardBlock('go-ultra')));
burn.resetBurnKillSwitch({ root: ROOT });
burn.activateBurn({ confirm: true }, { root: ROOT, now: Date.now() });
strategyState.writeStrategyState({ strategy: 'go-ultra', noOp: false });
fs.writeFileSync(path.join(budgetHome, 'cost-caps.json'), JSON.stringify({ global: { monthlyUsd: 1 } }));
fs.mkdirSync(path.join(budgetHome, 'metrics'), { recursive: true });
fs.writeFileSync(path.join(budgetHome, 'metrics', 'cost.jsonl'), JSON.stringify({ ts: new Date().toISOString(), model: 'opencode-go/deepseek-v4.1-flash', spend_estimated_usd: 0.95, input_tokens: 10, output_tokens: 10 }) + '\n');
const withBurn = spend.spendGuardBlockForProject('demo');
expect('P-35: active BURN still hits the Budget Broker / cost-caps (never bypasses)', /^budget-broker:/.test(String(withBurn)), String(withBurn));
process.env.OLYMPUS_HOME = prevHome2;

// ── P-36..P-38: clean install contract + wires ──────────────────────────────
const policyFile = JSON.parse(fs.readFileSync(path.join(ROOT, 'olympus.json'), 'utf-8'));
expect('P-36: clean install contract is 10/61/0/0 with no dev lane and lazy market', policyFile.cleanInstall.gods === 10 && policyFile.cleanInstall.demigods === 61 && policyFile.cleanInstall.mcp === 0 && policyFile.cleanInstall.skills === 0 && policyFile.cleanInstall.inheritsDevLane === false && policyFile.cleanInstall.market === 'lazy-opt-in', JSON.stringify(policyFile.cleanInstall));
const prep = fs.readFileSync(path.join(ROOT, 'scripts', 'prepare-standalone-clean.mjs'), 'utf-8');
const afterPack = fs.readFileSync(path.join(ROOT, 'scripts', 'after-pack.cjs'), 'utf-8');
const verify = fs.readFileSync(path.join(ROOT, 'scripts', 'verify-standalone.mjs'), 'utf-8');
const builder = fs.readFileSync(path.join(ROOT, 'electron-builder.yml'), 'utf-8');
expect('P-37: build chain sanitizes and gates the packaged runtime (0 MCP / 0 skills)', /mcp: \{\}/.test(prep) && /\.opencode\/skills/.test(prep) && /cleanProblems/.test(afterPack) && /clean install: standalone opencode\.json declares 0 MCP/.test(verify) && /prepare-standalone-clean\.mjs/.test(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8')) && /!opencode\.json/.test(builder) && /!\.opencode\/skills\/\*\*/.test(builder), 'clean packaging wire missing');
const settingsSrc = fs.readFileSync(path.join(ROOT, 'src/components/olympus/settings-dialog.tsx'), 'utf-8');
const routeSrc = fs.readFileSync(path.join(ROOT, 'src/app/api/olympus/policy/route.ts'), 'utf-8');
const buildsRoute = fs.readFileSync(path.join(ROOT, 'src/app/api/olympus/policy/builds/route.ts'), 'utf-8');
const applySrc = fs.readFileSync(path.join(ROOT, 'scripts/apply-strategy.js'), 'utf-8');
const policyApi = fs.readFileSync(path.join(ROOT, 'src/app/api/olympus/providers/gods/route.ts'), 'utf-8');
expect('P-38: BURN confirm wire is explicit in UI + APIs + apply-strategy', /burnConfirm: true/.test(fs.readFileSync(path.join(ROOT, 'src/components/olympus/onboarding-wizard.tsx'), 'utf-8')) && /burn-confirm/.test(routeSrc) && /BURN_CONFIRM_REQUIRED/.test(policyApi) && /burnConfirm/.test(fs.readFileSync(path.join(ROOT, 'src/app/api/olympus/strategy/route.ts'), 'utf-8')) && /burnGuardAllowsBurn/.test(applySrc) && /MISSING_SUBSCRIPTION/.test(buildsRoute), 'burn confirm wire missing');
expect('P-39: the policy check script and APIs exist', fs.existsSync(path.join(ROOT, 'scripts', 'policy-check.mjs')) && fs.existsSync(path.join(ROOT, 'src/app/api/olympus/policy/route.ts')) && fs.existsSync(path.join(ROOT, 'src/app/api/olympus/policy/builds/route.ts')), 'missing file');

console.log(failures === 0 ? '\npolicy: all checks passed' : `\npolicy: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
