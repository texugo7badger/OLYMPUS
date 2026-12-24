#!/usr/bin/env node
/**
 * hop-runtime.test.mjs — #109 the spine and the hops (FLUENCY-1, Batch C).
 * Run: npx tsx scripts/hop-runtime.test.mjs   (exit 0 = pass)
 *
 * The doctrine: models are lanes; the cable carries context. SESSIONS ARE
 * LANES; THE DISK CARRIES THE CAMPAIGN. An architectural task stops being
 * one 150k-token god-session (the user's 2026-10-09 death at ~80%) and
 * becomes a deterministic spine (a script, zero LLM tokens) walking
 * planner-sized LLM hops — default 16k output, ceiling 64k, one god,
 * artifacts on disk, park-on-exhaustion with resume.
 *
 * The fixture INJECTS the dispatcher (no live pools in the battery): the
 * suite proves the SPINE's laws — schema validation (garbage dies loudly),
 * topological order, the concurrency cap (<= 3, the #106 law), park +
 * resume, the telemetry rows, the deterministic verify (0 tokens).
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// v0.0.85 — isolate the fixture from the LIVE app's user-activity lease.
// The walker holds NEW hops while a human is driving; a phone queue/chat from
// the running app would otherwise pause every hop in this suite (the 22:44
// battery specimen: completed=[] and no telemetry because the real
// ~/.olympus/user-activity.json was active).
const TEST_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-hop-home-'));
process.env.OLYMPUS_HOME = TEST_HOME;
// The fixture asserts the default concurrency cap; a launcher-exported
// OLYMPUS_HOP_CONCURRENCY=1 (serial host) must not leak into the suite.
delete process.env.OLYMPUS_HOP_CONCURRENCY;
// v0.1.27 — the fixture asserts the CONCURRENCY cap, not the host's RAM.
// A real 3-walk machine (or the battery's own Electron + previews) can drop
// the walker to 1 via isMemoryPressure; pin a healthy signal for the fixture.
fs.writeFileSync(path.join(TEST_HOME, 'memory-pressure.json'), JSON.stringify({ pressure: false, availableMB: 8192, swapFreeMB: 4096, swapUsedPct: 0, at: new Date().toISOString() }));
process.on('exit', () => { try { fs.rmSync(TEST_HOME, { recursive: true, force: true }); } catch { /* gone */ } });

const OLYMPUS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let failures = 0;
function expect(name, cond, detail) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' — ' + String(detail).slice(0, 220)}`);
  if (!cond) failures++;
}

function tempLane() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-hoplane-'));
  return dir;
}

function validPlan(laneRoot, hops) {
  return {
    version: 1,
    laneRoot,
    hops: hops ?? [
      { id: 'hop-1', god: 'hephaestus', prompt: 'write the landing page', artifacts: ['app/page.tsx'], verify: { review: 'deterministic', checks: ['file-exists:app/page.tsx'] }, budgetTokens: 16384 },
    ],
  };
}

async function main() {
  // ── 9. PLANO-MASTER-1 B3+B6 (#117/#120): the post-run behavior rides a
  // CHILD process — the plan-walk approval gate persists in the VAULT
  // (hitl-gates.json), so the fake vault env must bind at module import;
  // an in-process fixture would touch the real vault. The child runs all
  // four cycles: the park->resume campaign, the gate approve, the gate
  // abort, and the no-plan honest skip.
  if (process.argv[2] === 'child-post-run') {
    const vault = process.env.OLYMPUS_VAULT;
    fs.mkdirSync(path.join(vault, '05_Auto_Learning'), { recursive: true });
    // the fake OLYMPUS root config carries the god model lanes — the POOL
    // threading evidence (B6b: the narration names WHO + WHERE + THE POOL).
    // UAT-4: the fake root also carries the .opencode directory (the
    // symlink source) + the demigods registry.
    fs.writeFileSync(path.join(process.env.OLYMPUS_ROOT, 'opencode.json'), JSON.stringify({
      agent: { hephaestus: { model: 'nvidia-deepseek/deepseek-v4.1-flash' }, athena: { model: 'nvidia-kimi/moonshotai/kimi-k3' } },
    }));
    fs.mkdirSync(path.join(process.env.OLYMPUS_ROOT, '.opencode', 'prompts'), { recursive: true });
    fs.writeFileSync(path.join(process.env.OLYMPUS_ROOT, 'opencode.demigods.json'), JSON.stringify({ demigods: {} }));
    const postRun = await import(OLYMPUS + '/src/lib/hop-runtime/post-run.ts');
    const hitl = await import(OLYMPUS + '/src/lib/hitl-gates.ts');
    const out = { events: [], disp: [] };
    const send = (ev) => out.events.push({ type: ev.type, hop: ev.hop ?? null, god: ev.god ?? null, pool: ev.pool ?? null });
    const mkPlan = (lane, hops) => fs.writeFileSync(path.join(lane, 'dispatch-plan.json'), JSON.stringify(validPlan(lane, hops)));
    const gateFor = (lane) => hitl.getPendingGates().find((g) => g.targetFile === path.join(lane, 'dispatch-plan.json'));

    // CYCLE A (#117/B3): the park -> resume campaign, now behind the gate.
    const laneA = tempLane();
    mkPlan(laneA, [
      { id: 'b3-1', god: 'hephaestus', prompt: 'shell', artifacts: ['shell.txt'], verify: { review: 'deterministic', checks: ['file-exists:shell.txt'] } },
      { id: 'b3-2', god: 'athena', prompt: 'dash', artifacts: ['dash.txt'], verify: { review: 'deterministic', checks: ['file-exists:dash.txt'] }, after: ['b3-1'] },
    ]);
    // Check the lane artifacts DURING the walk (before the residue cleanup
    // removes them — the #121 bootstrap fires at walkPlan start; the D3
    // cleanup fires after ALL hops complete).
    const dying2 = async (hop) => {
      out.disp.push(`A:${hop.id}`);
      if (hop.id === 'b3-1') {
        out.laneConfigMidWalk = fs.existsSync(path.join(laneA, 'opencode.json'));
        out.laneSymlinkMidWalk = fs.existsSync(path.join(laneA, '.opencode'));
        out.laneDemigodsMidWalk = fs.existsSync(path.join(laneA, 'opencode.demigods.json'));
      }
      if (hop.id === 'b3-1') { fs.writeFileSync(path.join(laneA, 'shell.txt'), 'x'); return { ok: true, exitCode: 0, output: '', tokensIn: 10, tokensOut: 20, retriesAbsorbed: 0, exhausted: false }; }
      return { ok: false, exitCode: 1, output: '', tokensIn: null, tokensOut: null, retriesAbsorbed: 4, exhausted: true, error: 'provider overload — all lanes dead' };
    };
    const a1 = await postRun.maybeWalkThePlan({ slug: 'b3-fixture', laneRoot: laneA, send, dispatcher: dying2, sessionId: 'ses-b6' });
    out.a1 = { walked: a1.walked, awaiting: !!a1.awaitingApproval?.gate?.id };
    out.dispAfterA1 = out.disp.length;
    hitl.resolveGate(gateFor(laneA).id, 'approve');
    const a2 = await postRun.maybeWalkThePlan({ slug: 'b3-fixture', laneRoot: laneA, send, dispatcher: dying2, sessionId: 'ses-b6' });
    out.a2 = {
      walked: a2.walked, completed: a2.completed, total: a2.total,
      parked: a2.parked ? { hopId: a2.parked.hopId, reason: a2.parked.reason } : null,
      summaryLine: a2.summaryLine,
    };
    const healed = async (hop) => { out.disp.push(`R:${hop.id}`); fs.writeFileSync(path.join(laneA, hop.artifacts[0]), 'x'); return { ok: true, exitCode: 0, output: '', tokensIn: 5, tokensOut: 6, retriesAbsorbed: 0, exhausted: false }; };
    const a3 = await postRun.maybeWalkThePlan({ slug: 'b3-fixture', laneRoot: laneA, send, dispatcher: healed, sessionId: 'ses-b6' });
    out.a3 = { completed: a3.completed, total: a3.total, parked: a3.parked ? a3.parked.hopId : null, summaryLine: a3.summaryLine };

    // CYCLE B (#120/B6): the gate IS the HITL record; approve -> 2/2 walked.
    const laneB = tempLane();
    mkPlan(laneB, [
      { id: 'g-1', god: 'hephaestus', prompt: 'a', artifacts: ['a.txt'], verify: { review: 'deterministic', checks: ['file-exists:a.txt'] } },
      { id: 'g-2', god: 'athena', prompt: 'b', artifacts: ['b.txt'], verify: { review: 'deterministic', checks: ['file-exists:b.txt'] }, after: ['g-1'] },
    ]);
    const ok2 = async (hop) => { out.disp.push(`B:${hop.id}`); fs.writeFileSync(path.join(laneB, hop.artifacts[0]), 'x'); return { ok: true, exitCode: 0, output: '', tokensIn: 1, tokensOut: 1, retriesAbsorbed: 0, exhausted: false }; };
    const b1 = await postRun.maybeWalkThePlan({ slug: 'gates-proj', laneRoot: laneB, send, dispatcher: ok2, sessionId: 'ses-b6' });
    out.b1 = { awaiting: !!b1.awaitingApproval?.gate?.id, walked: b1.walked };
    out.dispAfterB1 = out.disp.filter((d) => d.startsWith('B:')).length;
    const pg = gateFor(laneB);
    out.pendingGate = pg ? { phase: pg.phase, target: pg.targetFile } : null;
    hitl.resolveGate(pg.id, 'approve');
    const b2 = await postRun.maybeWalkThePlan({ slug: 'gates-proj', laneRoot: laneB, send, dispatcher: ok2, sessionId: 'ses-b6' });
    out.b2 = { walked: b2.walked, completed: b2.completed, total: b2.total, parked: b2.parked ? b2.parked.hopId : null };

    // CYCLE C (#120): abort withholds the walk honestly.
    const laneC = tempLane();
    mkPlan(laneC, [ { id: 'a-1', god: 'hephaestus', prompt: 'x', artifacts: ['x.txt'], verify: { review: 'deterministic', checks: ['file-exists:x.txt'] } } ]);
    await postRun.maybeWalkThePlan({ slug: 'abort-proj', laneRoot: laneC, send, dispatcher: ok2, sessionId: 'ses-b6' });
    hitl.resolveGate(gateFor(laneC).id, 'abort');
    const c2 = await postRun.maybeWalkThePlan({ slug: 'abort-proj', laneRoot: laneC, send, dispatcher: ok2, sessionId: 'ses-b6' });
    out.c2 = { walked: c2.walked, reason: c2.reason ?? null, summaryHead: (c2.summaryLine || '').slice(0, 90) };

    // CYCLE D: no plan on disk -> the honest skip.
    const laneD = tempLane();
    const d1 = await postRun.maybeWalkThePlan({ slug: 'noplan', laneRoot: laneD, send, sessionId: 'ses-b6' });
    out.d1 = { walked: d1.walked, summary: d1.summaryLine };

    // ── UAT-3-FIX (A2/A4): the gate answer robustness — the regex matching
    // and the already-resolved path. Tested in-process (no vault isolation
    // needed — these call the pure resolvePlanWalkAnswer).
    const ragMod = postRun; // same import, has resolvePlanWalkAnswer

    // ── UAT-3-FIX (A2/A4) behavioral: the gate answer robustness.
    // Uses the existing gate from Cycle B (approved) + the gate from
    // Cycle C (aborted). For the behavioral we need a PENDING gate:
    const laneE = tempLane();
    mkPlan(laneE, [
      { id: 'e-1', god: 'hephaestus', prompt: 'x', artifacts: ['e.txt'], verify: { review: 'deterministic', checks: ['file-exists:e.txt'] } },
    ]);
    const e1 = await postRun.maybeWalkThePlan({ slug: 'gate-label', laneRoot: laneE, send, dispatcher: ok2, sessionId: 'ses-u3' });
    const eGate = hitl.getPendingGates().find((g) => g.targetFile === path.join(laneE, 'dispatch-plan.json'));
    out.e1 = { awaiting: !!e1.awaitingApproval?.gate?.id, gateId: eGate?.id ?? null };
    // Test A2: the regex matching on the choice label
    const labelRes = postRun.resolvePlanWalkAnswer('s — approve the walk');
    out.labelMatch = labelRes !== null && labelRes.decision === 'approve' ? true : false;
    // Test A2: the bare "s" still matches
    const sRes2 = postRun.resolvePlanWalkAnswer('s');
    out.sMatch = sRes2 !== null ? true : false;
    // Test A2: a non-approval word does NOT match
    out.noMatch = postRun.resolvePlanWalkAnswer('hello world') === null;
    // Test A2: 'n' matches abort
    // (need a new pending gate for this)
    const laneF = tempLane();
    mkPlan(laneF, [
      { id: 'f-1', god: 'athena', prompt: 'x', artifacts: ['f.txt'], verify: { review: 'deterministic', checks: ['file-exists:f.txt'] } },
    ]);
    await postRun.maybeWalkThePlan({ slug: 'gate-abort', laneRoot: laneF, send, dispatcher: ok2, sessionId: 'ses-u3' });
    const nRes = postRun.resolvePlanWalkAnswer('n');
    out.nMatch = nRes !== null && nRes.decision === 'abort' ? true : false;
    // Test A4: the already-resolved path (no pending gate, but a recent approve)
    // After the 'n' abort, there should be no pending gates for the e lane.
    // Try 's' on laneE's slug — the gate from laneE was resolved by labelMatch/sMatch.
    // So a new 's' should hit path 2 (already resolved).
    const sRes3 = postRun.resolvePlanWalkAnswer('s');
    out.sAlreadyResolved = sRes3 !== null && sRes3.decision === 'approve' ? true : false;

    // #121 (B7's live finding): the lane config bootstrap — the intake home
    // carries NO opencode.json; without the copy every hop dies ProviderModel
    // NotFound (the acceptance-test specimen, verbatim). The walk bootstraps
    // the config into the lane BEFORE any dispatch.
    out.laneConfigA = fs.existsSync(path.join(laneA, 'opencode.json'));
    out.laneConfigRoot = (() => { try { return JSON.parse(fs.readFileSync(path.join(laneA, 'opencode.json'), 'utf-8')).agent?.hephaestus?.model ?? null; } catch { return null; } })();
    // UAT-4-FIX (E1): the .opencode symlink — the {file:...} references resolve
    out.laneSymlinkA = fs.existsSync(path.join(laneA, '.opencode'));
    out.laneDemigodsA = fs.existsSync(path.join(laneA, 'opencode.demigods.json'));

    // the POOL evidence: the hop_start events carry the god model lanes
    out.pools = out.events.filter((e) => e.type === 'hop_start').map((e) => `${e.god}=${e.pool}`);
    console.log(JSON.stringify(out));
    process.exit(0);
  }

  let mod = null;
  try {
    mod = await import(OLYMPUS + '/src/lib/hop-runtime/walker.ts');
  } catch (e) {
    console.log('(module absent — the RED guard fires below)');
  }
  const schemaMod = (() => { try { return { m: null }; } catch { return null; } })(); // placeholder, real import below

  if (!mod || typeof mod.walkPlan !== 'function') {
    expect('W: the hop runtime exported (src/lib/hop-runtime/walker.ts)', false,
      'missing — the architectural task is still ONE 150k-token god-session (task-classifier.ts:247-273)');
    expect('W: plan-schema validation (garbage dies loudly)', false, 'blocked: the module is absent');
    expect('W: topological order + the concurrency cap (<= 3)', false, 'blocked');
    expect('W: park-on-exhaustion + resume (the campaign never dies)', false, 'blocked');
    expect('W: per-hop telemetry rows', false, 'blocked');
    expect('W: deterministic verify, 0 tokens', false, 'blocked');
    return;
  }

  const { walkPlan, MAX_HOP_CONCURRENCY, MAX_HOP_PER_POOL, maxHopsPerPoolFor, resolveGodModelLane, resolveHopConcurrency } = mod;
  const schema = await import(OLYMPUS + '/src/lib/hop-runtime/plan-schema.ts');
  const { validateDispatchPlan, MAX_HOP_BUDGET_TOKENS } = schema;

  // ── 1. The schema: garbage plans die loudly ─────────────────────────────
  expect('S: MAX_HOP_BUDGET_TOKENS = 65536 (the v0.1.18 quality ceiling)', MAX_HOP_BUDGET_TOKENS === 65536, String(MAX_HOP_BUDGET_TOKENS));
  const okLane = tempLane();
  const okV = validateDispatchPlan(validPlan(okLane));
  expect('S: the valid plan passes', okV.ok === true, JSON.stringify(okV).slice(0, 200));
  const badTable = [
    ['not an object', null],
    ['version != 1', { ...validPlan(okLane), version: 2 }],
    ['hops not an array', { ...validPlan(okLane), hops: 'nope' }],
    ['hops empty', { ...validPlan(okLane), hops: [] }],
    ['laneRoot missing', { version: 1, hops: validPlan(okLane).hops }],
    ['hop.id missing', { ...validPlan(okLane), hops: [{ god: 'hephaestus', prompt: 'x', artifacts: [] }] }],
    ['hop.id duplicate', { ...validPlan(okLane), hops: [
      { id: 'a', god: 'hephaestus', prompt: 'x', artifacts: [], budgetTokens: 100 },
      { id: 'a', god: 'apollo', prompt: 'y', artifacts: [], budgetTokens: 100 },
    ] }],
    ['hop.god missing', { ...validPlan(okLane), hops: [{ id: 'a', prompt: 'x', artifacts: [] }] }],
    ['hop.prompt missing', { ...validPlan(okLane), hops: [{ id: 'a', god: 'apollo', artifacts: [] }] }],
    ['artifacts not an array', { ...validPlan(okLane), hops: [{ id: 'a', god: 'apollo', prompt: 'x', artifacts: 'app/page.tsx' }] }],
    ['budgetTokens over the #76 bar', { ...validPlan(okLane), hops: [{ id: 'a', god: 'apollo', prompt: 'x', artifacts: [], budgetTokens: 150000 }] }],
    ['after references a missing hop', { ...validPlan(okLane), hops: [{ id: 'a', god: 'apollo', prompt: 'x', artifacts: [], after: ['ghost'] }] }],
    ['after cycle', { ...validPlan(okLane), hops: [
      { id: 'a', god: 'apollo', prompt: 'x', artifacts: [], after: ['b'] },
      { id: 'b', god: 'apollo', prompt: 'y', artifacts: [], after: ['a'] },
    ] }],
    ['verify.review not in the enum', { ...validPlan(okLane), hops: [{ id: 'a', god: 'apollo', prompt: 'x', artifacts: [], verify: { review: 'vibes' } }] }],
    ['resumePoint references a missing hop', { ...validPlan(okLane), resumePoint: 'ghost' }],
  ];
  for (const [name, plan] of badTable) {
    const v = validateDispatchPlan(plan);
    expect(`S: garbage dies loudly — ${name}`, v.ok === false && Array.isArray(v.errors) && v.errors.length > 0,
      JSON.stringify(v).slice(0, 160));
  }
  const vDefaults = validateDispatchPlan({ version: 1, laneRoot: okLane, hops: [{ id: 'a', god: 'apollo', prompt: 'x', artifacts: [] }] });
  expect('S: defaults honest — budget 16384, review deterministic, checks []',
    vDefaults.ok === true && vDefaults.plan.hops[0].budgetTokens === 16384 && vDefaults.plan.hops[0].verify.review === 'deterministic',
    JSON.stringify(vDefaults).slice(0, 200));

  // ── 2. The walker: topological order + the concurrency cap ─────────────
  const capLane = tempLane();
  // #POOL-CONTENTION: the roots ride THREE distinct pools (apollo → glm,
  // athena/hephaestus → step) so the global cap of 3 is reachable; the
  // same-lane saturation is asserted by its own fixture below.
  const capPlan = {
    version: 1,
    laneRoot: capLane,
    hops: [
      { id: 'r1', god: 'apollo', prompt: 'root 1', artifacts: ['a1.txt'] },
      { id: 'r2', god: 'athena', prompt: 'root 2', artifacts: ['a2.txt'] },
      { id: 'r3', god: 'hephaestus', prompt: 'root 3', artifacts: ['a3.txt'] },
      { id: 'r4', god: 'apollo', prompt: 'root 4', artifacts: ['a4.txt'] },
      { id: 'sink', god: 'apollo', prompt: 'after all roots', artifacts: ['sink.txt'], after: ['r1', 'r2', 'r3', 'r4'] },
    ],
  };
  let inFlight = 0, maxInFlight = 0;
  const order = [];
  const capDisp = async (hop) => {
    inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise(r => setTimeout(r, 400));
    fs.writeFileSync(path.join(capLane, hop.artifacts[0]), 'done');
    order.push(hop.id); inFlight--;
    return { ok: true, exitCode: 0, output: 'ok', tokensIn: 100, tokensOut: 500, retriesAbsorbed: 0, exhausted: false };
  };
  const capState = tempLane(); // telemetry/state in a scratch dir
  const walk1 = await walkPlan({ plan: capPlan, dispatcher: capDisp, stateDir: capState });
  expect('W: MAX_HOP_CONCURRENCY = 4 (v0.0.88 experiment cap; default 3)', MAX_HOP_CONCURRENCY === 4 && resolveHopConcurrency({}) === 3, `${MAX_HOP_CONCURRENCY}/${resolveHopConcurrency({})}`);
  expect('W: the default cap held (4 roots runnable, 3 in flight)', maxInFlight <= 3, 'max=' + maxInFlight);
  expect('W: the cap USED across DISTINCT pools (the roots actually ran concurrently)', maxInFlight === 3, 'max=' + maxInFlight + ' (want 3 — parallelism dead?)');
  // #POOL-CONTENTION (the 06:15-06:40 specimens): three same-lane hops
  // crawled a single free pool to a 25-minute ceiling-kill. The per-pool
  // cap: same-lane roots saturate at MAX_HOP_PER_POOL, never the global 3.
  const poolLane = tempLane();
  const poolPlan = {
    version: 1,
    laneRoot: poolLane,
    hops: [
      { id: 'p1', god: 'apollo', prompt: 'root', artifacts: ['p1.txt'] },
      { id: 'p2', god: 'apollo', prompt: 'root', artifacts: ['p2.txt'] },
      { id: 'p3', god: 'apollo', prompt: 'root', artifacts: ['p3.txt'] },
      { id: 'p4', god: 'apollo', prompt: 'root', artifacts: ['p4.txt'] },
    ],
  };
  let poolInFlight = 0, poolMax = 0;
  const poolDisp = async (hop) => {
    poolInFlight++; poolMax = Math.max(poolMax, poolInFlight);
    await new Promise(r => setTimeout(r, 400));
    fs.writeFileSync(path.join(poolLane, hop.artifacts[0]), 'done');
    poolInFlight--;
    return { ok: true, exitCode: 0, output: 'ok', tokensIn: 100, tokensOut: 500, retriesAbsorbed: 0, exhausted: false };
  };
  const prevConc = process.env.OLYMPUS_HOP_CONCURRENCY;
  const prevAimd = process.env.OLYMPUS_HOP_AIMD;
  process.env.OLYMPUS_HOP_CONCURRENCY = '4';
  process.env.OLYMPUS_HOP_AIMD = '0';
  await walkPlan({ plan: poolPlan, dispatcher: poolDisp, stateDir: tempLane() });
  if (prevConc === undefined) delete process.env.OLYMPUS_HOP_CONCURRENCY; else process.env.OLYMPUS_HOP_CONCURRENCY = prevConc;
  if (prevAimd === undefined) delete process.env.OLYMPUS_HOP_AIMD; else process.env.OLYMPUS_HOP_AIMD = prevAimd;
  // #LANE-CAP (2026-10-24): the per-pool ceiling is LANE-AWARE now — a free
  // NVIDIA pool still saturates at 2 (the #POOL-CONTENTION cure), while a
  // paid/plan lane rides the full global cap (a single-lane BYOK strategy
  // would otherwise be pinned to 2 concurrent hops for its whole life). The
  // assertion therefore compares against the cap FOR THE LANE THIS WALK USED,
  // plus the two class behaviours, instead of a constant that changes with
  // the applied strategy.
  const capForApplied = maxHopsPerPoolFor(resolveGodModelLane('apollo'));
  expect('W: the POOL cap — same-lane roots saturate at the LANE-AWARE cap (the contention cure)',
    poolMax === capForApplied, 'poolMax=' + poolMax + ' capForLane=' + capForApplied);
  expect('W: the FREE-pool class still saturates at 2 (the #POOL-CONTENTION cure)',
    MAX_HOP_PER_POOL === 2 && maxHopsPerPoolFor('nvidia-glm/z-ai/glm-5.3') === 2,
    'MAX_HOP_PER_POOL=' + MAX_HOP_PER_POOL);
  expect('W: a paid/plan lane rides the full global cap',
    maxHopsPerPoolFor('openrouter/deepseek/deepseek-v4.1-flash-1017') === MAX_HOP_CONCURRENCY,
    String(maxHopsPerPoolFor('openrouter/deepseek/deepseek-v4.1-flash-1017')));
  expect('W: topological order — the sink last, after every root',
    order.indexOf('sink') === 4 && ['r1','r2','r3','r4'].every(id => order.indexOf(id) < order.indexOf('sink')),
    JSON.stringify(order));
  expect('W: all hops completed', walk1.completed.length === 5 && !walk1.parked, JSON.stringify(walk1).slice(0, 200));

  // ── 3. Park-on-exhaustion + resume ──────────────────────────────────────
  const parkLane = tempLane();
  const parkPlan = {
    version: 1,
    laneRoot: parkLane,
    hops: [
      { id: 'h1', god: 'apollo', prompt: 'one', artifacts: ['one.txt'] },
      { id: 'h2', god: 'hephaestus', prompt: 'two', artifacts: ['two.txt'] },
      { id: 'h3', god: 'apollo', prompt: 'three', artifacts: ['three.txt'], after: ['h2'] },
    ],
  };
  let h2Attempts = 0;
  const parkDisp = async (hop) => {
    if (hop.id === 'h2') {
      h2Attempts++;
      if (h2Attempts === 1) {
        return { ok: false, exitCode: -1, output: '', tokensIn: 10, tokensOut: 0, retriesAbsorbed: 4, exhausted: true, error: 'Service temporarily overloaded' };
      }
    }
    fs.writeFileSync(path.join(parkLane, hop.artifacts[0]), 'done');
    return { ok: true, exitCode: 0, output: 'ok', tokensIn: 100, tokensOut: 500, retriesAbsorbed: 0, exhausted: false };
  };
  const parkState = tempLane();
  const walk2 = await walkPlan({ plan: parkPlan, dispatcher: parkDisp, stateDir: parkState });
  expect('P: exhaustion PARKS (h2 parked, h3 never ran, h1 completed)',
    walk2.parked?.hopId === 'h2' && walk2.completed.includes('h1') && !walk2.completed.includes('h3'),
    JSON.stringify(walk2).slice(0, 240));
  const stateFile = JSON.parse(fs.readFileSync(path.join(parkState, '.olympus-hop-state.json'), 'utf-8'));
  expect('P: the state file records the park (hop + reason)',
    stateFile.parked?.hopId === 'h2' && /exhaust/i.test(stateFile.parked?.reason || ''), JSON.stringify(stateFile).slice(0, 240));
  expect('P: h1 in the state (completed hops survive the park)', Array.isArray(stateFile.completed) && stateFile.completed.includes('h1'), JSON.stringify(stateFile));

  // resume: h1 skipped (no re-dispatch), h2 re-run + completes, h3 runs
  const calls = [];
  const resumeDisp = async (hop) => {
    calls.push(hop.id);
    fs.writeFileSync(path.join(parkLane, hop.artifacts[0]), 'done');
    return { ok: true, exitCode: 0, output: 'ok', tokensIn: 100, tokensOut: 500, retriesAbsorbed: 0, exhausted: false };
  };
  const walk3 = await walkPlan({ plan: parkPlan, dispatcher: resumeDisp, stateDir: parkState, resume: true });
  expect('P: resume skips completed hops (h1 never re-dispatched)', !calls.includes('h1'), JSON.stringify(calls));
  expect('P: resume re-runs the parked hop then its dependents',
    calls.includes('h2') && calls.includes('h3') && calls.indexOf('h2') < calls.indexOf('h3'), JSON.stringify(calls));
  expect('P: the resumed walk completes everything', walk3.completed.length === 3 && !walk3.parked, JSON.stringify(walk3).slice(0, 240));

  // ── 3b. v0.0.31 (R31-02): the park circuit breaker ──────────────────────
  // A dispatched hop that fails after both transports is QUARANTINED:
  // independent hops keep running instead of the whole campaign stopping on
  // the first park (the AIME v8-back-nav double park).
  {
    const cbLane = tempLane();
    const cbPlan = {
      version: 1,
      laneRoot: cbLane,
      hops: [
        { id: 'a', god: 'apollo', prompt: 'a', artifacts: ['a.txt'] },
        { id: 'b', god: 'apollo', prompt: 'b', artifacts: ['b.txt'] },
        { id: 'c', god: 'apollo', prompt: 'c', artifacts: ['c.txt'] },
      ],
    };
    const cbDisp = async (hop) => {
      if (hop.id === 'b') {
        return { ok: false, exitCode: null, output: '', tokensIn: null, tokensOut: null, retriesAbsorbed: 1, exhausted: false, error: 'hop-first-byte-timeout (silence)' };
      }
      fs.writeFileSync(path.join(cbLane, hop.artifacts[0]), 'done');
      return { ok: true, exitCode: 0, output: 'ok', tokensIn: 10, tokensOut: 20, retriesAbsorbed: 0, exhausted: false };
    };
    const cbState = tempLane();
    const cb = await walkPlan({ plan: cbPlan, dispatcher: cbDisp, stateDir: cbState });
    expect('CB: independent hops keep running after a park',
      cb.completed.includes('a') && cb.completed.includes('c') && cb.parked?.hopId === 'b',
      JSON.stringify(cb).slice(0, 240));
    const cbFile = JSON.parse(fs.readFileSync(path.join(cbState, '.olympus-hop-state.json'), 'utf-8'));
    expect('CB: the parked hop is quarantined on disk',
      Array.isArray(cbFile.quarantined) && cbFile.quarantined.includes('b'),
      JSON.stringify(cbFile).slice(0, 240));
  }

  // ── 3b2. v0.0.85: a park survives a machine resume ──────────────────────
  // The AIME 06:51 specimen: three hops parked on dispatch-failed, the
  // overnight auto-resume rebuilt the quarantine EMPTY and re-ran the same
  // three (34–40 min each); the initial state write also nulled `parked`, so
  // a kill before the first completion erased the reason (55/78, no park, no
  // process — a silent stop). A MACHINE resume keeps the quarantine; a HUMAN
  // resume retries; the park stays on disk until the hop passes.
  {
    const qLane = tempLane();
    const qPlan = {
      version: 1,
      laneRoot: qLane,
      hops: [
        { id: 'k1', god: 'apollo', prompt: 'k1', artifacts: ['k1.txt'] },
        { id: 'k2', god: 'apollo', prompt: 'k2', artifacts: ['k2.txt'] },
        { id: 'k3', god: 'apollo', prompt: 'k3', artifacts: ['k3.txt'], after: ['k2'] },
      ],
    };
    const qState = tempLane();
    const failK2 = async (hop) => {
      if (hop.id === 'k2') {
        return { ok: false, exitCode: null, output: '', tokensIn: null, tokensOut: null, retriesAbsorbed: 0, exhausted: true, error: 'hop-first-byte-timeout (silence)' };
      }
      fs.writeFileSync(path.join(qLane, hop.artifacts[0]), 'done');
      return { ok: true, exitCode: 0, output: 'ok', tokensIn: 10, tokensOut: 20, retriesAbsorbed: 0, exhausted: false };
    };
    const q1 = await walkPlan({ plan: qPlan, dispatcher: failK2, stateDir: qState });
    expect('Q: the first walk parks k2 and quarantines it on disk',
      q1.parked?.hopId === 'k2' && JSON.parse(fs.readFileSync(path.join(qState, '.olympus-hop-state.json'), 'utf-8')).quarantined?.includes('k2'),
      JSON.stringify(q1).slice(0, 240));

    const attempted = [];
    const okDisp = async (hop) => {
      attempted.push(hop.id);
      fs.writeFileSync(path.join(qLane, hop.artifacts[0]), 'done');
      return { ok: true, exitCode: 0, output: 'ok', tokensIn: 10, tokensOut: 20, retriesAbsorbed: 0, exhausted: false };
    };
    const q2 = await walkPlan({ plan: qPlan, dispatcher: okDisp, stateDir: qState, resume: true, keepQuarantine: true });
    const q2File = JSON.parse(fs.readFileSync(path.join(qState, '.olympus-hop-state.json'), 'utf-8'));
    expect('Q: a machine resume never re-runs a quarantined hop',
      !attempted.includes('k2') && !q2.completed.includes('k3'), JSON.stringify(attempted));
    expect('Q: the park survives the machine resume (result + state)',
      q2.parked?.hopId === 'k2' && q2File.parked?.hopId === 'k2' && q2File.quarantined?.includes('k2'),
      JSON.stringify(q2File).slice(0, 240));

    let parkAtDispatch = null;
    const probeDisp = async (hop) => {
      if (parkAtDispatch === null) {
        try {
          parkAtDispatch = JSON.parse(fs.readFileSync(path.join(qState, '.olympus-hop-state.json'), 'utf-8')).parked?.hopId ?? 'null';
        } catch { parkAtDispatch = 'unreadable'; }
      }
      fs.writeFileSync(path.join(qLane, hop.artifacts[0]), 'done');
      return { ok: true, exitCode: 0, output: 'ok', tokensIn: 10, tokensOut: 20, retriesAbsorbed: 0, exhausted: false };
    };
    const q3 = await walkPlan({ plan: qPlan, dispatcher: probeDisp, stateDir: qState, resume: true });
    // v0.0.87 — a retried hop is RUNNING, not parked: the launch clears the
    // stale park so the Parthenon never shows blocked + running at once.
    expect('Q: the initial state write clears the park for the hop it re-runs',
      parkAtDispatch === 'null', `saw ${parkAtDispatch}`);
    expect('Q: the human resume retries the hop and clears the park',
      q3.completed.includes('k2') && q3.completed.includes('k3') && !q3.parked,
      JSON.stringify(q3).slice(0, 240));
  }

  // ── 3c. Systemic park rate stops the campaign, named ─────────────────────
  {
    const sysLane = tempLane();
    const sysPlan = {
      version: 1,
      laneRoot: sysLane,
      hops: ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id, god: 'apollo', prompt: id, artifacts: [`${id}.txt`] })),
    };
    const attempted = [];
    const sysDisp = async (hop) => {
      attempted.push(hop.id);
      return { ok: false, exitCode: null, output: '', tokensIn: null, tokensOut: null, retriesAbsorbed: 0, exhausted: false, error: 'provider stall' };
    };
    const sysState = tempLane();
    const sys = await walkPlan({ plan: sysPlan, dispatcher: sysDisp, stateDir: sysState });
    // v0.0.92 — a sick lane no longer stops the whole campaign: every
    // independent hop is attempted and quarantined, and the last park is
    // named honestly instead of being rewritten as `systemic-failure`.
    expect('CB: a systemic park rate quarantines each hop and keeps trying independent hops',
      attempted.length === 6,
      JSON.stringify(attempted));
    expect('CB: the final park keeps its cause (no systemic-failure rewrite)',
      Boolean(sys.parked) && sys.parked.reason !== 'systemic-failure',
      JSON.stringify(sys.parked));
  }

  // ── 4. Telemetry rows ────────────────────────────────────────────────────
  const telemetryPath = path.join(parkState, '.olympus-hop-telemetry.jsonl');
  const rows = fs.readFileSync(telemetryPath, 'utf-8').trim().split('\n').map((l) => JSON.parse(l));
  expect('T: one row per attempted hop (h1 + h2-parked + h2 + h3)', rows.length === 4, JSON.stringify(rows.map((r) => r.hop + ':' + r.status)));
  expect('T: the row shape {ts, hop, god, lane, tokensIn/out, durationMs, retriesAbsorbed, status}',
    rows.every((r) => typeof r.ts === 'string' && typeof r.hop === 'string' && typeof r.god === 'string' && typeof r.lane === 'string' && 'tokensIn' in r && 'tokensOut' in r && typeof r.durationMs === 'number' && typeof r.retriesAbsorbed === 'number' && typeof r.status === 'string'),
    JSON.stringify(rows[0]));
  expect('T: the parked row carries the absorbed retries (the #107 ledger, per-hop)',
    rows.some((r) => r.hop === 'h2' && r.status.includes('parked') && r.retriesAbsorbed === 4), JSON.stringify(rows.find((r) => r.hop === 'h2')));

  // ── 5. Deterministic verify — 0 tokens ─────────────────────────────────
  let verifyDispCalls = 0;
  const verifyLane = tempLane();
  fs.writeFileSync(path.join(verifyLane, 'present.txt'), 'here');
  const verifyPlan = {
    version: 1,
    laneRoot: verifyLane,
    hops: [
      { id: 'v-ok', god: 'apollo', prompt: 'writes present.txt', artifacts: ['present.txt'] },
      { id: 'v-miss', god: 'apollo', prompt: 'claims missing.txt but never writes it', artifacts: ['missing.txt'] },
    ],
  };
  const verifyDisp = async (hop) => {
    verifyDispCalls++;
    return { ok: true, exitCode: 0, output: 'claimed done', tokensIn: 100, tokensOut: 500, retriesAbsorbed: 0, exhausted: false };
  };
  const verifyState = tempLane();
  const walk4 = await walkPlan({ plan: verifyPlan, dispatcher: verifyDisp, stateDir: verifyState });
  expect('V: file-exists verify passes on the real artifact (v-ok completed)',
    walk4.completed.includes('v-ok'), JSON.stringify(walk4).slice(0, 240));
  expect('V: file-exists verify FAILS the liar hop (missing artifact -> parked, not completed)',
    !walk4.completed.includes('v-miss') && /v-miss/.test(walk4.parked?.hopId || '') && /verify/i.test(walk4.parked?.reason || ''),
    JSON.stringify(walk4).slice(0, 240));
  expect('V: verify burned ZERO dispatches (deterministic-first — the dispatcher ran once per hop, verify itself 0 LLM)',
    verifyDispCalls === 2, 'calls=' + verifyDispCalls);

  // ── 6. The planner contract: the Apollo prompt surface ──────────────────
  const routeSrc = fs.readFileSync(OLYMPUS + '/src/app/api/olympus/action/route.ts', 'utf-8');
  expect('PL: needsPlanning gates the planner marker (the contract rides the classification)',
    /classification\.needsPlanning\s*\n?\s*\? `?\[?OLYMPUS-PLANNER\]/.test(routeSrc) || /classification\.needsPlanning\s*\? '\[OLYMPUS-PLANNER\]/.test(routeSrc),
    'the planner marker is not gated on needsPlanning');
  expect('PL: the marker names dispatch-plan.json + the hop runtime + the doctrine',
    /OLYMPUS-PLANNER/.test(routeSrc) && /dispatch-plan\.json/.test(routeSrc) && /hop-runtime/.test(routeSrc) && /the disk carries the campaign/.test(routeSrc),
    'the planner contract block is incomplete');
  expect('PL: the marker rides AFTER the prompt (the session marker still leads every turn type)',
    /: sessionMarker \+ classificationMarker \+ (?:addressMarker \+ )?promptText(?:Clean)? \+ \(plannerRagBlock \?/.test(routeSrc),
    'the composition broke the #65 marker-order pin');

  // ── 8. #119 (PLANO-MASTER-1 B5/F4): the contract rides INLINE — the
  // planner stops diving into source. The user's UAT: Apollo opened the
  // orchestrator source at 13:43 to learn the JSON shape the prompt should
  // have carried. RED pre-cure: the marker points at plan-schema.ts and
  // carries no canonical example.
  expect('PL/#119 (F4): the planner contract rides INLINE — a minimal canonical plan example in the marker',
    /\{"version":1,"laneRoot"/.test(routeSrc) && /file-exists:/.test(routeSrc) && /"budgetTokens":8192/.test(routeSrc),
    'the planner still has to OPEN the source to learn the JSON shape (the 13:43 source dive)');
  expect('PL/#119 (F4): the marker no longer points the planner at source files (the schema/walker path refs die)',
    !/\[OLYMPUS-PLANNER\][^']*\.ts\b/.test(routeSrc),
    'the marker still tells the planner to read the schema in source — the F4 defect verbatim');
  const agentsSrc = fs.readFileSync(OLYMPUS + '/AGENTS.md', 'utf-8');
  expect('PL: the doctrine sentence in AGENTS.md (sessions are lanes; the disk carries the campaign)',
    /Sessions are lanes; the disk carries the campaign/.test(agentsSrc), 'the standing note is missing');
  const econSrc = fs.readFileSync(OLYMPUS + '/AGENTS.md', 'utf-8');
  expect('PL: the hop-runtime economics in AGENTS.md (bursts fit BETWEEN peaks; the park survives)',
    /burst/i.test(econSrc) && /PARKS on exhaustion/.test(econSrc), 'the hop economics section is missing');

  // ── 7. SMOKE-1 rider R3: the per-hop ceiling is env-tunable ─────────────
  // FLUENCY-1's resume was killed at the hard-coded 15-min ceiling SECONDS
  // after the artifacts landed. The knob: OLYMPUS_HOP_TIMEOUT_MS, default
  // 900000, junk/negative tolerated (falls back to the default).
  expect('R3: resolveHopTimeoutMs exported (the per-hop ceiling knob)', !!mod && typeof mod.resolveHopTimeoutMs === 'function',
    'absent — walker.ts spawns every hop with a hard-coded 25 * 60_000');
  if (mod && typeof mod.resolveHopTimeoutMs === 'function') {
    expect('R3: the default ceiling is 20 min (1200000ms)', mod.resolveHopTimeoutMs({}) === 1_200_000, JSON.stringify(mod.resolveHopTimeoutMs({})));
    expect('R3: OLYMPUS_HOP_TIMEOUT_MS overrides (30000 -> 30000)', mod.resolveHopTimeoutMs({ OLYMPUS_HOP_TIMEOUT_MS: '30000' }) === 30000, JSON.stringify(mod.resolveHopTimeoutMs({ OLYMPUS_HOP_TIMEOUT_MS: '30000' })));
    expect('R3: junk env tolerated (falls back to the default)', mod.resolveHopTimeoutMs({ OLYMPUS_HOP_TIMEOUT_MS: 'abc' }) === 1_200_000, '?');
    expect('R3: zero/negative env tolerated (falls back to the default)', mod.resolveHopTimeoutMs({ OLYMPUS_HOP_TIMEOUT_MS: '0' }) === 1_200_000, '?');
  }
  const walkerSrc = fs.readFileSync(OLYMPUS + '/src/lib/hop-runtime/walker.ts', 'utf-8');
  expect('v0.0.59: a null token pair is filled from the session row',
    /readSessionTotals/.test(walkerSrc) && /tokensIn: result\.tokensIn \?\? totals\.input/.test(walkerSrc),
    'the spawn token gap is still reported as —');
  // The contract: the runSpawn CALL SITE threads the resolved knob (a named
  // DEFAULT constant elsewhere in the file is the sane-default home, not a
  // violation).
  expect('R3: the dispatcher threads the resolved ceiling into the transport (no hard-coded ceiling at the call site)',
    /resolveHopTimeoutMs\(\)/.test(walkerSrc) && /timeoutMs:[\s\S]{0,220}?resolveHopTimeoutMs\(\)/.test(walkerSrc) && !/timeoutMs:\s*\d+ \* 60_000/.test(walkerSrc),
    'the call site still hard-codes the ceiling');
  // v0.0.38 — the 60-minute project budget: default, clamp, and the hop
  // ceiling clipped to the time that remains (never another 15 min at 59').
  expect('R38: campaign budget defaults to 120 min and never exceeds it',
    typeof mod.resolveCampaignBudgetMs === 'function'
      && mod.resolveCampaignBudgetMs({}) === 120 * 60_000
      && mod.resolveCampaignBudgetMs({ OLYMPUS_CAMPAIGN_BUDGET_MS: '7200000' }) === 120 * 60_000
      && mod.resolveCampaignBudgetMs({ OLYMPUS_CAMPAIGN_BUDGET_MS: '60000' }) === 5 * 60_000,
    'the budget resolver is missing or unbounded');
  expect('R38: the timeout call site is clipped by the deadline',
    /Math\.min\(resolveHopTimeoutMs\(\), Math\.max\(60_000, ctx\.deadlineAt - Date\.now\(\)\)\)/.test(walkerSrc),
    'a hop started at minute 59 still asks for a full ceiling');

  // ── 8. PLANO-MASTER-1 B3 (#117): the PRODUCT FLOW walks the plan ────────
  // The user's UAT, verbatim: 19 planned hops -> 0 walked -> "Task completed.
  // writes 1" (the 1 write WAS the plan file). The cure: the route's post-run
  // flow walks dispatch-plan.json INSIDE the stream — hops narrated live
  // (who + where), honest parks with the resume contract printed, and the
  // completion line tells the truth (walked/parked — never "completed").
  let postRun = null;
  try { postRun = await import(OLYMPUS + '/src/lib/hop-runtime/post-run.ts'); } catch { /* RED below */ }
  expect('B3: the post-run walk module exported (src/lib/hop-runtime/post-run.ts)',
    !!postRun && typeof postRun.maybeWalkThePlan === 'function',
    "absent — the plan is still the turn's deliverable; 19 hops die on paper");

  // #120: the post-run BEHAVIORAL fixtures (the park->resume cycle, the
  // approval gate lifecycle, the abort, the no-plan skip, the pool
  // narration) moved to the child-post-run process below — the gate state
  // persists in the VAULT, and an in-process fixture would touch the real
  // one. The in-process import above stays as the export check.

  // The wiring pins (RED until the cure): the route CALLS the walk in the
  // post-run flow; the client renders the walk + suppresses the bare census.
  expect('B3: the route walks the plan post-run (await maybeWalkThePlan in the streamWarm close path)',
    /maybeWalkThePlan\(/.test(routeSrc) && /await maybeWalkThePlan/.test(routeSrc),
    "the plan is still the turn's deliverable — the UAT's 19 hops died on paper");
  const termSrc = fs.readFileSync(OLYMPUS + '/src/components/olympus/interactive-terminal.tsx', 'utf-8');
  expect('B3: the client renders the walk live (walk_summary + hop events handled)',
    /walk_summary/.test(termSrc) && /hop_start/.test(termSrc), 'the walk is invisible in the terminal');
  expect('B3: THE INVARIANT — a walked/parked plan NEVER reports the bare "Task completed" census',
    /runWalkSummary/.test(termSrc), "the census line still masks the walk's truth");

  // ── 10. PLANO-MASTER-1 B3+B6 (#117/#120): the post-run behavior — the
  // park->resume cycle behind the approval gate, the gate's HITL record,
  // the abort, the no-plan skip, the pool narration. ─────────────────────
  {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-b6-'));
    for (const d of ['vault', 'root', 'home']) fs.mkdirSync(path.join(work, d), { recursive: true });
    const env = {
      ...process.env,
      OLYMPUS_VAULT: path.join(work, 'vault'),
      OLYMPUS_ROOT: path.join(work, 'root'),
      HOME: path.join(work, 'home'),
    };
    const r = spawnSync('npx', ['tsx', OLYMPUS + '/scripts/hop-runtime.test.mjs', 'child-post-run'], {
      encoding: 'utf-8', cwd: OLYMPUS, timeout: 180_000, env,
    });
    let C = null;
    try { C = JSON.parse(String(r.stdout).trim().split('\n').filter(Boolean).pop()); } catch { C = null; }
    expect('B3+B6: the child-post-run fixture ran (the fake vault bound at module import)',
      !!C && !C.__err, `${r.status} ${String(r.stdout).slice(-160)} ${String(r.stderr).slice(-240)}`);
    if (C) {
      expect('B3/#117: a fresh plan opens the approval gate BEFORE the walk (awaitingApproval, zero dispatches)',
        C.a1?.awaiting === true && C.a1?.walked === false && C.dispAfterA1 === 0, JSON.stringify(C.a1).slice(0, 200));
      expect('B3/#117: after approval the walk runs — and parks honestly at the dead lane (1/2, retry-exhausted)',
        C.a2?.walked === true && C.a2?.completed === 1 && C.a2?.total === 2 && C.a2?.parked?.hopId === 'b3-2' && /retry-exhausted/.test(C.a2?.parked?.reason || ''),
        JSON.stringify(C.a2).slice(0, 240));
      expect('B3/#117: the parked summary line NAMES the park + PRINTS the resume contract (never "Task completed")',
        /b3-2/.test(C.a2?.summaryLine || '') && /RESUME/i.test(C.a2?.summaryLine || '') && !/Task completed/i.test(C.a2?.summaryLine || ''),
        C.a2?.summaryLine);
      expect('B3/#117: the hops narrated live in the stream (hop_start + hop_done + hop_parked + walk_summary)',
        Array.isArray(C.events) &&
        C.events.some((e) => e.type === 'hop_start' && e.hop === 'b3-1') &&
        C.events.some((e) => e.type === 'hop_done' && e.hop === 'b3-1') &&
        C.events.some((e) => e.type === 'hop_parked' && e.hop === 'b3-2') &&
        C.events.some((e) => e.type === 'walk_summary'),
        JSON.stringify((C.events || []).map((e) => e.type)));
      expect('B3/#117: the RESUME walk completes the campaign (2/2, the state carried on disk)',
        C.a3?.completed === 2 && C.a3?.total === 2 && C.a3?.parked === null && /2\/2/.test(C.a3?.summaryLine || ''),
        JSON.stringify(C.a3).slice(0, 240));
      expect('B3/#117: no plan on disk -> the honest skip (walked false, no invented narration)',
        C.d1?.walked === false && !C.d1?.summary, JSON.stringify(C.d1).slice(0, 200));
      expect('UAT3-A2: the choice button label matches (regex "s — approve the walk" -> approve)',
        C.labelMatch === true, `labelMatch=${C.labelMatch}`);
      expect('UAT3-A2: the bare "s" matches (the normal approval word)',
        C.sMatch === true, `sMatch=${C.sMatch}`);
      expect('UAT3-A2: a non-approval text does NOT match (the lean skip)',
        C.noMatch === true, `noMatch=${C.noMatch}`);
      expect('UAT3-A2: the abort word "n" matches (abort)',
        C.nMatch === true, `nMatch=${C.nMatch}`);
      expect('UAT3-A4: an already-approved gate (the Pantheon path) returns the resolution — the walk can fire',
        C.sAlreadyResolved === true, `sAlreadyResolved=${C.sAlreadyResolved}`);
      expect('B6/#120: the gate IS the HITL record (phase plan-walk, targetFile = the plan — the Pantheon toast surface)',
        C.pendingGate?.phase === 'plan-walk' && /dispatch-plan\.json$/.test(C.pendingGate?.target || ''), JSON.stringify(C.pendingGate));
      expect("B6/#120: a fresh plan's gate withholds the walk (awaiting, zero dispatches on that lane)",
        C.b1?.awaiting === true && C.b1?.walked === false && C.dispAfterB1 === 0, JSON.stringify(C.b1).slice(0, 200));
      expect('B6/#120: APPROVE resolves the SAME gate -> the walk runs (2/2 GREEN)',
        C.b2?.walked === true && C.b2?.completed === 2 && C.b2?.total === 2 && C.b2?.parked === null, JSON.stringify(C.b2));
      expect('B6/#120: ABORT withholds the walk honestly (walked false, reason plan-aborted)',
        C.c2?.walked === false && C.c2?.reason === 'plan-aborted', JSON.stringify(C.c2).slice(0, 200));
      expect('B6/#120: the hop narration carries the POOL (the god model lanes from the config)',
        Array.isArray(C.pools) && C.pools.length > 0
          && C.pools.every((p) => /^[a-z][a-z0-9-]*=[a-z0-9-]+\/[A-Za-z0-9._-]+$/.test(p))
          && C.pools.some((p) => p.startsWith('hephaestus='))
          && C.pools.some((p) => p.startsWith('athena=')),
        JSON.stringify(C.pools));
      expect('B7/#121: the walk BOOTSTRAPS the lane config (checked MID-WALK — before the D3 residue cleanup removes it)',
        C.laneConfigMidWalk === true, `laneConfigMidWalk=${C.laneConfigMidWalk}`);
      expect('UAT4-E1: the .opencode SYMLINK exists during the walk (the {file:...} references resolve)',
        C.laneSymlinkMidWalk === true, `laneSymlinkMidWalk=${C.laneSymlinkMidWalk}`);
      expect('UAT4-E1: the opencode.demigods.json exists during the walk (the dispatch registry)',
        C.laneDemigodsMidWalk === true, `laneDemigodsMidWalk=${C.laneDemigodsMidWalk}`);
    }
  }
  const postRunSrc = fs.readFileSync(OLYMPUS + '/src/lib/hop-runtime/post-run.ts', 'utf-8');
  expect('B6/#120: the POOL is threaded into the hop narration (resolveGodModelLane in post-run)',
    /resolveGodModelLane/.test(postRunSrc) && /pool/.test(postRunSrc), 'the narration names the god but not the model lane');  expect('B6/#120: the hop activity publish is OPT-IN (publishActivity -> appendActivity; the route opts in)',
    /publishActivity/.test(postRunSrc) && /appendActivity/.test(postRunSrc) && /publishActivity: true/.test(routeSrc),
    'the walk states never reach the durable feed — the Pantheon stays blind across sessions');
  expect('B6/#120: the route ASKS through the question flow + the s/n short-circuit resolves the SAME gate in-turn',
    /awaitingApproval/.test(routeSrc) && /resolvePlanWalkAnswer/.test(routeSrc),
    'the gate is created but never asked / never resolvable from the terminal');

  // ── 11. #111 part 2 (HIGIENIA-1 H1a): the ceiling-kill classification —
  // the SMOKE-1 forensics (reports/smoke-1/s2/429-forensics.md): the
  // per-hop ceiling's SIGKILL surfaced as a classless `exit null` park; a
  // provider-erroring hang must count as provider-overload WITHIN the
  // crescendo budget (absorbed, retried), and a pure hang parks NAMED —
  // never classless.
  expect('#111: classifyCeilingKill exported (the ceiling-kill classifier)',
    typeof mod?.classifyCeilingKill === 'function', 'absent — the ceiling parks classless (exit null)');
  if (typeof mod?.classifyCeilingKill === 'function') {
    const ckProv = mod.classifyCeilingKill('stderr tail: AI_APICallError: Service temporarily overloaded');
    expect('#111: a provider-erroring hang classifies provider-overload (absorbed by the crescendo, retried)',
      ckProv.kind === 'provider-overload', JSON.stringify(ckProv).slice(0, 160));
    const ckHang = mod.classifyCeilingKill('');
    expect('#111: a pure hang parks NAMED (ceiling-kill + the knob, never a bare exit null)',
      ckHang.kind === 'hang' && /ceiling-kill/.test(ckHang.error), JSON.stringify(ckHang).slice(0, 200));
    const ckBudget = mod.classifyCeilingKill('hop-tool-budget-exceeded (OLYMPUS_HOP_TOOL_BUDGET 14): the turn kept calling tools');
    expect('v0.0.58: a spawn tool-budget kill parks NAMED, not as a generic hang',
      ckBudget.kind === 'hang' && /hop-tool-budget-exceeded/.test(ckBudget.error) && !/ceiling-kill/.test(ckBudget.error),
      JSON.stringify(ckBudget).slice(0, 200));
  }
  expect('#111: the dispatcher consults the classifier on the signal-kill path (code === null)',
    /classifyCeilingKill\(/.test(walkerSrc) && /last\.code === null/.test(walkerSrc),
    'the ceiling still parks classless');

  // ── 12. UAT-2-FIX (U1): the lane-root pin + the honest no-plan —
  // the 16:29 specimen: Apollo wrote the scaffold + dispatch-plan.json to
  // the WORKSPACE (his cwd) because the marker said "the project lane
  // root" without the absolute path; the walk looked in the vault home,
  // found nothing, and skipped SILENTLY — "Task completed" printed over
  // a 25-hop plan that would never walk.
  expect('U1: the [OLYMPUS-PLANNER] marker carries the ABSOLUTE lane-root path (resolved from the intake — never the session cwd)',
    /intentLaneRoot/.test(routeSrc) && /NEVER the session cwd/.test(routeSrc) && /THIS ABSOLUTE PATH/.test(routeSrc),
    "the planner still guesses where the project home is — the 16:29 workspace write recurs");
  expect('U1: the route passes expectPlan to the walk (needsPlanning threads through)',
    /expectPlan: opts\.classification\?\.needsPlanning === true/.test(routeSrc),
    'the walk cannot know a plan was expected — the no-plan silence stays');
  expect('U1d: the honest no-plan fires when expectPlan + no plan (the walk_summary names the expected path)',
    /no-plan-expected/.test(postRunSrc) && /NOTHING will walk/.test(postRunSrc),
    'the silence-by-omission class is alive — a wrong-place plan sits invisible');
  expect('U1e: the RAG rides BOTH dispatch paths (the olympus-dispatch tool composes prior context too — not just resonate)',
    /instinctPriorContext/.test(fs.readFileSync(OLYMPUS + '/.opencode/olympus/tools/dispatch.ts', 'utf-8')) && /effectiveTask84/.test(fs.readFileSync(OLYMPUS + '/.opencode/olympus/tools/dispatch.ts', 'utf-8')),
    'half the dispatch surface is instinct-blind');
  expect('U2: the conversation-project continuity exists (a follow-up turn inherits the project — never a new-project derivation from meta-text)',
    /getConversationProject/.test(routeSrc) && /rememberConversationProject/.test(routeSrc) && /isNewTaskMarker\(text\)/.test(routeSrc),
    "the 16:59 specimen recurs — 'Perfeito, só me retorne quando finalizar' becomes a new project");
  expect('U3a: the banner effect is StrictMode-guarded (the ref — the banner prints once)',
    /bannerShownRef/.test(fs.readFileSync(OLYMPUS + '/src/components/olympus/interactive-terminal.tsx', 'utf-8')),
    'the banner prints twice in dev (the 16:28:14+16:28:15 specimen)');

  // ── 13. UAT-3-FIX: the gate short-circuit + the trivial guard + the
  // Pantheon walk trigger — the 18:12:49 specimen: the Pantheon resolved
  // the gate (approve) but NOBODY walked; the user's "s" found no PENDING
  // gate, fell through to the warm dispatch, and timed out at 120s.
  expect('UAT3-A2: the gate matching is a REGEX at the start (choice labels match)',
    /APPROVE_RE/.test(postRunSrc) && /APPROVE_RE\.test/.test(postRunSrc),
    'the exact-word Set still misses "s — approve the walk" — the choice button is broken');
  expect('UAT3-A4: the gate answer checks ALREADY-RESOLVED gates (the Pantheon path)',
    /lastResolved/.test(postRunSrc) && /FRESH_WINDOW_MS/.test(postRunSrc),
    'a Pantheon-approved gate is left dangling — the walk never fires');
  expect('UAT3-A3: the hitl-gates POST triggers the walk (the Pantheon approval walks the plan)',
    /maybeWalkThePlan/.test(fs.readFileSync(OLYMPUS + '/src/app/api/olympus/hitl/gates/route.ts', 'utf-8')),
    'the Pantheon resolves but never walks — the design gap');
  expect('UAT3-B1: the classifier trivial guard (1-3 char messages never inherit complex)',
    /rawTrim\.length > 0 && rawTrim\.length <= 3/.test(fs.readFileSync(OLYMPUS + '/src/lib/task-classifier.ts', 'utf-8')),
    '"s" inherits frontend·complex·planning=yes — a 150k-token turn for one word');
  expect('UAT3-B2: the god panel reflects the warm dispatch (action_start sets Apollo working)',
    /updateGodActivity\('apollo', 'working'/.test(fs.readFileSync(OLYMPUS + '/src/components/olympus/interactive-terminal.tsx', 'utf-8')),
    'the panel shows 0 gods while Apollo processes a prompt');

  // ── 14. UAT-4-FIX: the .opencode symlink + the execution law + the ctx cap.
  // The 19:07:13 specimen: the config copy without the .opencode symlink
  // died on the {file:...} references; the 19:16-19:26 specimen: Apollo
  // hand-built 8 component files in a 10-minute monolith turn instead of
  // letting the walker execute the plan.
  expect('UAT4-E1: ensureLaneConfig creates THE .OPENCODE SYMLINK (the {file:...} references resolve)',
    /symlinkSync/.test(walkerSrc) && /\.opencode/.test(walkerSrc),
    'the config copy without the symlink dies on {file:.opencode/...} references — the 19:07:13 specimen');
  expect('UAT4-E1: ensureLaneConfig also copies opencode.demigods.json (the dispatch registry)',
    /opencode\.demigods\.json/.test(walkerSrc),
    'the demigods registry is missing from the lane bootstrap');
  expect('UAT4-E2: the planner marker carries THE EXECUTION LAW (NEVER write code yourself)',
    /NEVER write code files yourself/.test(routeSrc) && /MUST NOT.*execute hops/.test(routeSrc),
    'Apollo still hand-builds components when the walk parks — the monolith class');
  const apolloTxtU4 = fs.readFileSync(OLYMPUS + '/.opencode/prompts/agents/gods/apollo.txt', 'utf-8');
  expect('UAT4-E2: the apollo.txt carries the same execution law (NEVER write component code)',
    /NEVER write component code/.test(apolloTxtU4) && /ONLY execution engine/.test(apolloTxtU4),
    'the god prompt still allows the monolith path');
  expect('UAT4-E4: the context-usage percentage is CAPPED at 100 (the ctx 156% specimen)',
    /Math\.min\(100,/.test(fs.readFileSync(OLYMPUS + '/src/app/api/olympus/context-usage/route.ts', 'utf-8')),
    'the ctx bar can show absurd numbers past the limit');

  // ── 15. UAT-5 (the peak-hour evolution): the variant wiring + the
  // env-tunable max-runtime + the continuation guard.
  expect('UAT5: the variant knob is wired (resolveHopVariant + the dispatcher threads --variant)',
    /resolveHopVariant/.test(walkerSrc) && /--variant/.test(walkerSrc),
    'the B5 OBS measured an ~83% thinking-token cut with --variant low — the biggest peak-hour lever is unwired');
  expect('UAT5: the hop ceiling default is 10 min (memory-safe)',
    /10 \* 60_000/.test(walkerSrc),
    'the 25-min default lets a hung hop occupy the machine');
  expect('UAT5: the max-runtime is env-tunable (OLYMPUS_MAX_RUNTIME_MS, default 30 min)',
    /OLYMPUS_MAX_RUNTIME_MS/.test(routeSrc) && /30 \* 60_000/.test(routeSrc),
    'the 15-min ceiling killed AIME c13b-sakuga-ingest mid-artifact');
  const intentSrcU5 = fs.readFileSync(OLYMPUS + '/src/lib/project-intent.ts', 'utf-8');
  expect('UAT5: the continuation guard exists (a continuation message never creates a garbage project)',
    /isContinuationMessage/.test(intentSrcU5) && /CONTINUATION_RE/.test(intentSrcU5),
    "the 09:10:09 specimen recurs — 'Continue o projeto Lumina' becomes 'continue-projeto-lumina-seguindo'");

  // ── 16. DESIGN-INTELLIGENCE (D1-D4): the anti-AI-slop evolution —
  // the design directives in the marker, the cultural context, the
  // design-score verify, the self-correction loop, the residue cleanup.
  expect('D1: the [OLYMPUS-DESIGN] marker exists in the route (the visual quality directives)',
    /OLYMPUS-DESIGN/.test(routeSrc) && /FORBIDDEN/.test(routeSrc) && /PERSONALITY/.test(routeSrc),
    'the plan carries only file lists, not design law — the output defaults to AI slop');
  expect('D1: the cultural context detection (PT-BR → Brazilian fixtures)',
    /CULTURAL CONTEXT/.test(routeSrc) && /Brazilian/.test(routeSrc),
    'a PT-BR prompt produces Norwegian names — the cultural context is blind');
  expect('D2: the design-score check exists in the verify (the review gate)',
    /design-score:/.test(fs.readFileSync(OLYMPUS + '/src/lib/hop-runtime/verify.ts', 'utf-8')),
    'the verify only checks file-exists + build — nothing gates the visual quality');
  expect('D2+: the page-styles extractor exists (the CDP-adjacent visual data for text-only models)',
    fs.existsSync(OLYMPUS + '/scripts/extract-page-styles.mjs') && /slopSignals/.test(fs.readFileSync(OLYMPUS + '/scripts/extract-page-styles.mjs', 'utf-8')),
    'the design-review god critiques source code without seeing the real page — no slop detection');
  expect('D3: the self-correction loop (the fix hops from the review)',
    /fixInstructions/.test(postRunSrc) && /design-fix-/.test(postRunSrc) && /_designIterations/.test(postRunSrc),
    'the design review parks but nobody repairs — the anti-slop gate has no teeth');
  // v0.0.29: the config is CONFIGURATION, not residue. It must survive the
  // campaign (the next run needs it, and the lane's MCP choices live there)
  // and stay out of git via .gitignore — never be deleted.
  expect('D3: the residue cleanup (runtime config is gitignored, not deleted)',
    /gitignoreEntries/.test(postRunSrc) && /\.gitignore/.test(postRunSrc) && !/runtimeArtifacts/.test(postRunSrc),
    'the cleanup must keep opencode.json/opencode.demigods.json on disk and out of git');
  expect('D1: the plan template includes exactly one design-review hop with the profile floor',
    /EXACTLY ONE design-review hop/.test(routeSrc) && /design-score:8/.test(routeSrc),
    'no design review fires — the machine never critiques its own work');
}


  // ── THE ARSENAL DIRECTIVE (the parallelism-of-parallelism night) ────────
  // The god KNOWS its demigod roster + the dispatch doctrine rides every
  // hop prompt — the nested command structure (Apollo plans, the walker
  // walks, GODS ORCHESTRATE their demigods).
  {
    const { composeHopPrompt } = await import(OLYMPUS + '/src/lib/hop-runtime/walker.ts');
    const prompt = composeHopPrompt({ id: 'probe', god: 'hephaestus', prompt: 'Build the API layer.', artifacts: [], after: [] }, '/tmp/fake-lane');
    expect('ARSENAL: the hop prompt carries the directive header',
      prompt.includes('[YOUR ARSENAL — DEMIGOD TEAM ORCHESTRATION]'), 'missing the header');
    expect('ARSENAL: the doctrine names olympus-dispatch + verification',
      /olympus-dispatch/.test(prompt) && /VERIFY, THEN SYNTHESIZE/.test(prompt), 'the doctrine must ride the prompt');
    expect('ARSENAL: the roster carries a REAL hephaestus demigod (build-resolver)',
      prompt.includes('- build_resolver'), 'the roster loader must read .opencode/prompts/agents/demigods/hephaestus/');
    expect('ARSENAL: the roster is a menu, not a biography (>= 5 one-liners)',
      (prompt.match(/^- [a-z_0-9-]+ — /gm) || []).length >= 5, 'expected >= 5 roster lines');
    const apolloPrompt = composeHopPrompt({ id: 'p', god: 'apollo', prompt: 'Plan.', artifacts: [], after: [] }, '/tmp/fake-lane');
    expect('ARSENAL: apollo carries its own roster (planner et al)',
      apolloPrompt.includes('[YOUR ARSENAL — DEMIGOD TEAM ORCHESTRATION]') && apolloPrompt.includes('- planner'), 'apollo has demigods');
  }

main().then(() => {
  if (failures > 0) { console.error(`\n${failures} assertion(s) failed`); process.exit(1); }
  console.log('\nAll #109 hop-runtime assertions passed');
  process.exit(0);
}).catch((e) => { console.error('FIXTURE CRASH:', e); process.exit(1); });

// ─── #164 RAG-AGENTIC + W-A RAG-CERT A3/A4 (v0.0.6): the retrieval that ────────
// actually reaches the god — per-hop query, the #84 instinct fusion at hop
// level, and the planner RAG wired (the dead composePlannerRag lives).
// The vault-bearing probes run in a CHILD PROCESS with a fixture vault env
// (getVaultRoot caches + MEDIAULT dirs bind at module load — the in-process
// root is already the real vault by this point in the suite).
{
  const { composeHopPromptWithRag, composeHopPrompt: syncCompose } = await import(OLYMPUS + '/src/lib/hop-runtime/walker.ts');

  // A4 pin: the walker's shared 400-char campaign mush is DEAD — each hop
  // queries with its OWN slice; the campaignQuery param is a fallback only.
  const walkerSrc = fs.readFileSync(path.join(OLYMPUS, 'src/lib/hop-runtime/walker.ts'), 'utf-8');
  expect('RAG-A4: the per-hop query contract — no shared campaign mush at the walker',
    !walkerSrc.includes('planQueryForRag') && walkerSrc.includes('composeHopPromptWithRag(next, laneRoot)'),
    'the walker still joins every hop prompt into one 400-char query shared by all hops');

  // A3 pin: the planner RAG is WIRED — composePlannerRag has a live caller
  // on the action route (the planner marker carries the vault style context).
  const routeSrc = fs.readFileSync(path.join(OLYMPUS, 'src/app/api/olympus/action/route.ts'), 'utf-8');
  expect('RAG-A3: composePlannerRag called by the action route (the dead planner RAG lives)',
    /composePlannerRag\(/.test(routeSrc) && /rag-inject/.test(routeSrc),
    'composePlannerRag (rag-inject.ts:60) still has zero callers — the planner never sees the vault style context');

  // The fixture vault: one keyword-hittable asset + one proven hephaestus
  // instinct (overlap-triggered) — never the real ~/OLYMPUS-VAULT.
  const fxVault = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-rag-fx-'));
  fs.mkdirSync(path.join(fxVault, '10_Media_Vault', 'entries'), { recursive: true });
  fs.writeFileSync(path.join(fxVault, '10_Media_Vault', 'entries', '2026-10-19T00-00-00-00-red-min.md'),
`---
mime: image/png
description: red minimalist geometric logo on cream background
tags: [red, minimalist, logo]
suggested_use: hero brand marks
created: 2026-10-19
size: 1234
---
`);
  fs.mkdirSync(path.join(fxVault, '05_Auto_Learning', 'instincts', 'hephaestus', 'seed'), { recursive: true });
  fs.writeFileSync(path.join(fxVault, '05_Auto_Learning', 'instincts', 'hephaestus', 'seed', 'red-heroes.md'),
`---
confidence: 0.9
trigger: red hero section branding
action: pair the red accent with generous cream whitespace on hero sections
source: seed
---
`);

  const probePath = path.join(fxVault, 'probe.mjs');
  fs.writeFileSync(probePath, `
const OLYMPUS = process.env.PROBE_OLYMPUS;
const { composeHopPromptWithRag, composeHopPrompt } = await import(OLYMPUS + '/src/lib/hop-runtime/walker.ts');
const hopHit = { id: 'h1', god: 'hephaestus', prompt: 'red minimalist hero section', artifacts: [], after: [] };
const outHit = await composeHopPromptWithRag(hopHit, '/tmp/fake-lane', 'zzz-no-match-xyz');
const hopMiss = { id: 'h2', god: 'hephaestus', prompt: 'zzz-no-match-xyz nothing here', artifacts: [], after: [] };
const outMiss = await composeHopPromptWithRag(hopMiss, '/tmp/fake-lane');
console.log(JSON.stringify({
  hitAssets: outHit.includes('PRIOR ASSETS') && outHit.includes('red minimalist'),
  hitInstinct: outHit.includes('[PRIOR CONTEXT') && outHit.includes('pair the red accent'),
  missLean: outMiss === composeHopPrompt(hopMiss, '/tmp/fake-lane'),
}));
`);

  const probeRun = spawnSync('npx', ['tsx', '--tsconfig', path.join(OLYMPUS, 'tsconfig.json'), probePath], {
    cwd: OLYMPUS,
    encoding: 'utf-8',
    timeout: 120_000,
    env: {
      ...process.env,
      OLYMPUS_VAULT: fxVault,
      OLYMPUS_VAULT_DIR: fxVault,
      PROBE_OLYMPUS: OLYMPUS,
      OLYMPUS_ROOT: OLYMPUS,
    },
  });
  let probe = {};
  try { probe = JSON.parse((probeRun.stdout || '').trim().split('\n').pop()); } catch { /* probe crashed */ }
  expect('RAG-A4: the hop\'s OWN slice drives the retrieval (per-hop query, not the campaign mush)',
    probe.hitAssets === true,
    `probe stdout=${(probeRun.stdout || '').slice(-200)} stderr=${(probeRun.stderr || '').slice(-200)}`);
  expect('RAG-A4: the #84 instinct fusion at HOP level (the CHANGELOG #164 claim made true)',
    probe.hitInstinct === true,
    'the hop prompt carries the vault assets but not the god\'s proven-instinct block');
  expect('RAG: no-hit/no-match stays LEAN (the plain sync contract, never padded)',
    probe.missLean === true,
    'a no-match hop must equal the sync compose form');

  // The in-process degenerate pins (real vault, no-match queries): the twin
  // stays additive to the sync contract — never crashes, never pads.
  const hop = { id: 'rag-probe', god: 'hephaestus', prompt: 'Build the hero section.', artifacts: [], after: [] };
  const withRag = await composeHopPromptWithRag(hop, '/tmp/fake-lane', 'zzz-no-match-xyz');
  const emptySlice = await composeHopPromptWithRag({ ...hop, prompt: '' }, '/tmp/fake-lane', 'zzz-no-match-xyz');
  const syncBase = syncCompose({ ...hop, prompt: '' }, '/tmp/fake-lane');
  expect('RAG: the async twin survives the degenerate shapes (strings out, never a crash)',
    typeof withRag === 'string' && typeof emptySlice === 'string' && emptySlice === syncBase,
    `withRag=${typeof withRag} emptySlice=${typeof emptySlice} — the empty-slice hop with a no-hit fallback must equal the sync form`);

  fs.rmSync(fxVault, { recursive: true, force: true });
}
