import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const home = mkdtempSync(join(tmpdir(), 'olympus-recovery-'));
process.env.OLYMPUS_HOME = home;
process.env.HOME = home;
process.env.OLYMPUS_VAULT = join(home, 'vault');
process.env.OLYMPUS_HOP_CONCURRENCY = '1';
process.env.OLYMPUS_DECISION_LEDGER = '0';
process.env.OLYMPUS_PHASE_ROUTING = '1';
try {
  const { taskPhase, ASTRA, SOL, EXECUTOR } = await import('../src/lib/phase-routing.ts');
  const { resolveGuardedModelRoute } = await import('../src/lib/agent-model.ts');
  const { createAstraPermissionRequest, approveAstraPermission } = await import('../src/lib/astra-permission.ts');
  const { heavyWorkBlocked } = await import('../src/lib/memory-pressure.ts');
  const { dispatchGlobal, readGlobalAnswer } = await import('../src/lib/global-dispatch.ts');
  assert.equal(taskPhase('Faça uma AUDITORIA de segurança'), 'review');
  assert.equal(taskPhase('Replanejamento de arquitetura'), 'plan');
  assert.equal(taskPhase('security-fix'), 'write');
  assert.equal(taskPhase('design-review'), 'review');
  assert.equal(taskPhase('security_review'), 'review');
  assert.equal(taskPhase('otimização de desempenho'), 'review');
  assert.equal(taskPhase('identificar melhorias de segurança'), 'review');
  assert.equal(taskPhase('implemente o painel', true), 'plan');
  const now = Date.now();
  const ok = {state:'available', reason:'fresh-live-windows-positive', checkedAt:new Date(now).toISOString()};
  const empty = {...ok, state:'exhausted', reason:'usage-window-monthly-exhausted'};
  const opts = {now, phase:'plan', goQuota:empty, chatgptQuota:ok, cloudflareQuota:ok};
  const route = (args, model='opencode-go/deepseek-v4.1-flash') =>
    resolveGuardedModelRoute('apollo', model, {...opts, ...args});
  // v0.2.11 — Astra always requires explicit, estimated permission. Without it,
  // planning/review uses Sol 6.2 on the same ChatGPT subscription quota.
  const noPermit = await route({});
  assert.equal(noPermit.chosen, SOL);
  assert.match(noPermit.reason, /^astra-permission-required:/);
  const astraReq = createAstraPermissionRequest({ task: 'recovery plan', phase: 'plan', nowMs: now });
  assert.ok(approveAstraPermission(astraReq.id, { nowMs: now, ttlMs: 60_000 }));
  assert.equal((await route({})).chosen, ASTRA);
  assert.equal((await route({phase:'review', goQuota:ok})).chosen, ASTRA);
  // MODERATE uses the weekly preset's write model (Sol).
  assert.equal((await route({phase:'write'})).chosen, SOL);
  assert.equal((await route({phase:'write', astraPermitted:false})).chosen, SOL);
  assert.equal((await route({chatgptQuota:empty})).blocked, true);
  assert.equal((await route({chatgptQuota:{...ok, state:'unknown', reason:'usage-http-401'}})).blocked, true);
  assert.equal((await route({chatgptQuota:{...ok, checkedAt:new Date(now-60000).toISOString()}})).blocked, true);
  assert.equal((await route({autoProviderFallback:false})).blocked, true);
  assert.equal((await route({}, 'local/only')).chosen, 'local/only');
  assert.equal((await route({}, 'opencode/paid-model')).blocked, true);
  assert.equal(heavyWorkBlocked({availableMB:5200, swapUsedPct:65}), false);
  assert.equal(heavyWorkBlocked({availableMB:5200, swapUsedPct:95}), true);
  assert.equal(heavyWorkBlocked({availableMB:2100, swapUsedPct:0}), true);
  assert.equal(heavyWorkBlocked({availableMB:4000, swapUsedPct:85}), true);
  assert.equal(heavyWorkBlocked({availableMB:5200, swapUsedPct:85}), false);
  const events = (...rows) => new Response(rows.map(r=>'data: '+JSON.stringify(r)+'\n').join(''));
  const summary = await readGlobalAnswer(events({type:'text',part:{text:'Plan'}},
    {type:'walk_summary',parked:{hopId:'verify'},msg:'parked verify'}, {type:'action_done',code:0}),()=>{});
  assert.equal(summary.status,'attention');
  assert.match(summary.text,/parked verify/);
  const selected = {type:'model_selected',phase:'review',model:ASTRA};
  const done = {type:'action_done',code:0};
  assert.equal((await readGlobalAnswer(events(selected,done),()=>{})).status,'attention');
  const walked = await readGlobalAnswer(events(
    {type:'hop_done',hop:'implement',actualLane:EXECUTOR,tokensIn:32,tokensOut:17},
    {type:'walk_summary',completed:1,total:1,msg:'1/1'},done),()=>{});
  assert.equal(walked.status,'answered');
  assert.ok(walked.text.includes(EXECUTOR));
  assert.equal((await readGlobalAnswer(events(selected),()=>{})).status,'blocked');
  const { setPaused } = await import('../src/lib/atlas-pause.ts');
  const { checkWalkStart } = await import('../src/lib/hop-runtime/supervisor.ts');
  const { resolveDispatchCwd } = await import('../src/lib/opencode-spawn.ts');
  assert.throws(() => resolveDispatchCwd('missing-project', { strict: true }), /Pinned project directory unavailable/);
  assert.ok(resolveDispatchCwd('missing-project').includes('vault'));
  setPaused('demo');
  assert.match(checkWalkStart({slug:'demo',laneRoot:join(home,'demo')}).reason, /^paused-by-user/);
  const { AutoTransport } = await import('../src/lib/hop-runtime/transport.ts');
  const auto = new AutoTransport();
  auto.warm = {run:async()=>({code:null,stderr:'ceiling-kill',stdout:'',transport:'warm'})};
  auto.spawn = {run:async()=>assert.fail('replayed stalled hop')};
  assert.equal((await auto.run({})).code,null);
  const routerSrc = readFileSync(new URL('../.opencode/src/olympus-router/v1.ts', import.meta.url), 'utf8');
  assert.ok(!routerSrc.includes('output.options.olympus_instinct_gate ='));
  assert.ok(!routerSrc.includes('output.options.olympus_skill_search ='));
  const adapterSrc = readFileSync(new URL('../.opencode/src/olympus-router/index.ts', import.meta.url), 'utf8');
  assert.match(adapterSrc, /olympus_instinct_gate: _gate/);
  let active = 0, max = 0;
  const projects = Array.from({length:7},(_,i)=>'demo-'+i);
  const ids = new Set();
  await dispatchGlobal('test', projects, async (project,id)=>{
    ids.add(id); max=Math.max(max,++active);
    await new Promise(r=>setTimeout(r,2));
    active--;
    return project;
  }, () => false).settled;
  assert.equal(max,1);
  assert.equal(ids.size,7);
  console.log('PASS phase selection, quota safety, memory, parked outcome and seven isolated serial turns');
} finally { rmSync(home, {recursive:true,force:true}); }
