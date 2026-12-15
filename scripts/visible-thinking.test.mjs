import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import http from 'node:http';
import { NextRequest } from 'next/server.js';
import { appendDecision, readDecisionLedger } from '../src/lib/decision-ledger.ts';
import { resolveProjectLane } from '../src/lib/project-lane.ts';
import { readLapOdometer } from '../src/lib/lap-odometer.ts';
import { publishVisibleStage, readVisibleThinking } from '../src/lib/visible-thinking-store.ts';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'oly52-'));
const lane = path.join(home, '02_Projects', 'sample');
fs.mkdirSync(lane, {recursive:true});
const input = {kind:'router', reason:'ação'};
test('baseline counts events, not unique successes; missing tokens and USD remain unknown', async () => {
  const { collectHistory } = await import('./bench-history.mjs');
  const vault = fs.mkdtempSync(path.join(os.tmpdir(),'oly-history-'));
  const dir = path.join(vault,'02_Projects','private-project');
  fs.mkdirSync(dir,{recursive:true});
  const row = {ts:'2026-12-01T00:00:00Z',hop:'private-task',status:'completed',durationMs:40};
  fs.writeFileSync(path.join(dir,'.olympus-hop-telemetry.jsonl'),[row,{...row,status:'parked-verify-failed',durationMs:80,tokensIn:4,tokensOut:1}].map(r=>JSON.stringify(r)).join('\n'));
  const b = collectHistory(vault);
  assert.equal(b.events,2);
  assert.equal(b.projectHopPairs,1);
  assert.equal(b.withTokens,1);
  assert.equal(b.spendUsd,null);
  assert.equal(b.p95Ms,80);
  assert.doesNotMatch(JSON.stringify(b),/private-/);
});
test('only incomplete JSON tail is recoverable; valid final record without LF survives', () => {
  const file = path.join(home,'ledger');
  appendDecision(input,{file});
  const first = fs.readFileSync(file,'utf8');
  for (const tail of ['broken\n','{}\n','{}','broken\n{"seq":','{"seq":1}\n'+first,first.replace('ação','changed')]) {
    fs.writeFileSync(file,first+tail);
    assert.throws(()=>appendDecision(input,{file}), {code:'DECISION_LEDGER_CORRUPT'});
    assert.equal(fs.readFileSync(file,'utf8'),first+tail);
  }
  for (const raw of [first.trimEnd(),first+'{"seq":']) {
    fs.writeFileSync(file,raw);
    assert.equal(appendDecision(input,{file}).seq,2);
    assert.ok(readDecisionLedger({file,limit:1}).chainValid);
  }
  assert.throws(()=>readDecisionLedger({file:home}));
});
test('independent writers serialize after a torn write', async () => {
  const file = path.join(home,'shared');
  fs.writeFileSync(file,'{"schema":');
  await Promise.all([1,2,3].map(()=>promisify(execFile)(process.execPath,['--import','tsx','--input-type=module','-e',
    `import {appendDecision} from './src/lib/decision-ledger.ts'; for(let i=0;i<4;i++)appendDecision(${JSON.stringify(input)},{file:process.argv[1]})`, file])));
  const result = readDecisionLedger({file,limit:1});
  assert.ok(result.chainValid);
  assert.equal(result.entries[0].seq,12);
});
test('refuse root, lane and telemetry symlinks', () => {
  const alt = path.join(home,'alt');
  fs.mkdirSync(alt);
  fs.symlinkSync(path.dirname(lane),path.join(alt,'02_Projects'),'dir');
  fs.symlinkSync(lane,path.join(home,'02_Projects','alias'),'dir');
  assert.ok(resolveProjectLane(home,'sample').ok);
  for (const slug of ['alias','..','%2e%2e','a/b','../sample']) assert.ok(!resolveProjectLane(home,slug).ok);
  assert.ok(!resolveProjectLane(alt,'sample').ok);
  fs.writeFileSync(path.join(home,'outside'),JSON.stringify({ts:new Date().toISOString(),hop:'outside'}));
  fs.symlinkSync(path.join(home,'outside'),path.join(lane,'.olympus-hop-telemetry.jsonl'));
  assert.equal(readLapOdometer(lane,{home}).hops.length,0);
});
test('legacy plan does not turn stale telemetry into evidence',()=>{
  fs.writeFileSync(path.join(lane,'dispatch-plan.json'),JSON.stringify({hops:[{id:'build',god:'apollo',prompt:'PRIVATE'}]}));
  const view = readVisibleThinking(lane,{home,mode:'advanced'});
  assert.equal(view.blocks[1].status,'done');
  assert.equal(view.blocks[2].status,'pending');
  assert.equal(view.blocks[5].status,'pending');
  assert.doesNotMatch(JSON.stringify(view),/PRIVATE|outside|reserved/i);
});
test('turn and campaign isolation, privacy, simple default, park and resume',()=>{
  const emit = (stage,status,extra={})=>publishVisibleStage({stage,status,project:'sample',turnId:'new',summary:stage,detail:['detail'],prompt:'PRIVATE',reasoning:'PRIVATE',...extra},{home});
  emit('outcome','done',{turnId:'old',campaignId:'prior',summary:'STALE'});
  emit('intent','done');
  emit('route','done');
  emit('plan','done',{campaignId:'one'});
  emit('verify','done',{campaignId:'one'});
  emit('plan','done',{campaignId:'two'});
  emit('work','blocked',{campaignId:'two'});
  emit('work','done',{project:'other',campaignId:'two'});
  const simple = readVisibleThinking(lane,{home,mode:'invalid'});
  assert.equal(simple.blocks.length,7);
  assert.equal(simple.currentStage,'work');
  assert.equal(simple.blocks[5].status,'pending');
  assert.doesNotMatch(JSON.stringify(simple),/STALE|PRIVATE|"detail"/);
  assert.doesNotMatch(fs.readFileSync(path.join(home,'visible-thinking.jsonl'),'utf8'),/PRIVATE/);
  emit('work','done',{campaignId:'two'});
  emit('outcome','done',{campaignId:'two'});
  const view = readVisibleThinking(lane,{home,mode:'advanced',turnId:'new'});
  assert.equal(view.currentStage,'outcome');
  assert.ok(view.blocks[0].detailsVisible);
  assert.equal(readVisibleThinking(lane,{home,turnId:'missing'}).counts.pending,7);
  assert.equal(readVisibleThinking(lane,{home,campaignId:'missing'}).counts.pending,7);
});

test('real stdio progress call uses the read-auth API, no writes or cross-project results', async () => {
  process.env.OLYMPUS_HOME = home;
  process.env.OLYMPUS_VAULT = home;
  const { GET } = await import('../src/app/api/olympus/visible-thinking/route.ts');
  const request = (url,host)=>GET(new NextRequest(`http://127.0.0.1${url}`,{headers:{host}}));
  const endpoint = '/api/olympus/visible-thinking';
  assert.equal((await request(endpoint+'?slug=sample','external.invalid')).status,403);
  assert.equal((await request(endpoint+'?slug=..','localhost')).status,400);
  const server = http.createServer(async (req,res)=>{
    if (req.method!=='GET'||!req.url.startsWith(endpoint+'?')) return res.writeHead(400).end();
    const response = await request(req.url,req.headers.host);
    res.writeHead(response.status,{'content-type':'application/json'}).end(await response.text());
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try {
    const {spawn} = await import('node:child_process');
    const child = spawn(process.execPath,['scripts/mcp-craft-server.mjs'],{env:{...process.env,HOME:home,OLYMPUS_APP_PORT:String(server.address().port)}});
    let output = '';
    child.stdout.on('data',chunk=>output+=chunk);
    const exited = new Promise(resolve=>child.once('close',resolve));
    child.stdin.end(['sample','../sample','missing'].map((slug,id)=>JSON.stringify({jsonrpc:'2.0',id,method:'tools/call',params:{name:'olympus_progress',arguments:{slug}}})).join('\n')+'\n');
    assert.equal(await exited,0);
    const responses = output.trim().split('\n').map(s=>JSON.parse(s)).sort((a,b)=>a.id-b.id);
    assert.equal(responses[0].result.isError,undefined,responses[0].result.content[0].text);
    assert.equal(JSON.parse(responses[0].result.content[0].text).blocks.length,7);
    assert.ok(responses[1].result.isError && responses[2].result.isError);
    assert.doesNotMatch(output,/STALE|PRIVATE/);
  } finally { server.close(); }
});
