#!/usr/bin/env node
/**
 * global-approval.test.mjs — v0.2.14: an explicit approval continues pending
 * Apollo Global turns instead of creating a new plan prompt.
 *
 * Covers approval parsing, pending-attention selection, serial stop-on-attention
 * and the Global console's persistent send error. Hermetic: temp OLYMPUS_HOME.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmpBase = fs.existsSync('/tmp/opencode') ? '/tmp/opencode' : os.tmpdir();
const HOME = fs.mkdtempSync(path.join(tmpBase, 'olympus-global-approval-'));
const previousHome = process.env.OLYMPUS_HOME;
const previousLedger = process.env.OLYMPUS_DECISION_LEDGER;
process.env.OLYMPUS_HOME = HOME;
process.env.OLYMPUS_DECISION_LEDGER = '0';

try {
  const {
    parseGlobalOperation, pendingAttentionProjects, selectResumeTargets,
  } = await import('../src/lib/global-operations.ts');
  const { dispatchGlobal } = await import('../src/lib/global-dispatch.ts');
  const { readGlobalChat } = await import('../src/lib/global-chat-store.ts');

  // Approval utterances that previously fell through to a normal prompt.
  for (const text of [
    'Aprovado desenvolva um de cada vez',
    'Autorizo a sessão e a execução deste plano',
    'Aprovado',
    'Plano aprovado.',
    'Pode executar',
    'Pode seguir',
    'Siga',
  ]) {
    assert.equal(parseGlobalOperation(text)?.kind, 'resume', `approval not recognized: ${text}`);
  }
  // Real tasks are never hijacked by the approval parser.
  for (const text of [
    'Implemente o painel de faturas e rode os testes',
    'Aprovado, mas antes me explique o plano',
    'Desenvolva uma landing page nova com testes',
  ]) {
    assert.equal(parseGlobalOperation(text), null, `real task hijacked: ${text}`);
  }

  // Latest Apollo turn per project decides whether approval is pending.
  const rows = [
    { role: 'user', status: undefined, targets: undefined, ts: 't1' },
    { role: 'apollo', status: 'attention', targets: ['a'], ts: 't2' },
    { role: 'apollo', status: 'attention', targets: ['b'], ts: 't3' },
    { role: 'apollo', status: 'answered', targets: ['b'], ts: 't4' },
    { role: 'apollo', status: 'attention', targets: ['c'], ts: 't5' },
    { role: 'apollo', status: 'running', targets: ['c'], ts: 't6' },
    { role: 'apollo', status: 'attention', targets: ['d'], ts: 't7' },
    { role: 'apollo', status: 'blocked', targets: ['d'], ts: 't8' },
    { role: 'apollo', status: 'attention', targets: ['e'], ts: 't9' },
    { role: 'apollo', status: undefined, targets: ['f'], ts: 't10' },
  ];
  assert.deepEqual(pendingAttentionProjects(rows), ['a', 'e']);

  assert.deepEqual(
    selectResumeTargets({ explicitTargets: ['x'], attention: ['a'], pendingCampaigns: ['c'] }),
    ['x'],
    'explicit selection wins',
  );
  assert.deepEqual(
    selectResumeTargets({ explicitTargets: null, attention: ['a', 'b', 'a'], pendingCampaigns: ['c'] }),
    ['a', 'b'],
    'pending attention turns come before campaigns on disk',
  );
  assert.deepEqual(
    selectResumeTargets({ explicitTargets: null, attention: [], pendingCampaigns: ['c', 'c'] }),
    ['c'],
    'campaigns on disk are the fallback',
  );
  assert.deepEqual(selectResumeTargets({ explicitTargets: null, attention: [], pendingCampaigns: [] }), []);

  // Serial handoff: an attention result stops the queue before the next project.
  const seen = [];
  const run = dispatchGlobal('Aprovado, execute', ['a', 'b'], async (project) => {
    seen.push(project);
    return { status: 'attention', text: `needs approval ${project}` };
  }, () => false, { stopOnAttention: true });
  await run.settled;
  assert.deepEqual(seen, ['a'], 'stopOnAttention halts before the second project');
  const history = readGlobalChat();
  const second = history.filter((row) => row.role === 'apollo' && row.targets?.[0] === 'b').at(-1);
  assert.equal(second?.status, 'interrupted', 'the queued project is marked interrupted with the halt reason');

  // The route continues a pending attention conversation with unattended:true.
  const route = fs.readFileSync(path.join(ROOT, 'src/app/api/olympus/global/chat/route.ts'), 'utf8');
  assert.match(route, /pendingAttentionProjects\(history\)/);
  assert.match(route, /attentionPending\.has\(project\)/);
  assert.match(route, /unattended: true/);
  const ui = fs.readFileSync(path.join(ROOT, 'src/components/olympus/global-console.tsx'), 'utf8');
  assert.match(ui, /data-global-send-error/, 'Global console shows a persistent send error');
  assert.match(ui, /data-global-approve/, 'attention turns expose a one-click approve action');
  assert.match(ui, /Aprovado, execute o plano agora\./, 'approve action sends the explicit approval command');
  assert.match(ui, /data-global-attention-count/, 'Global shows how many turns await approval');
  assert.match(ui, /aguardando aprovacao/, 'awaiting-approval chip is localized');
  assert.match(ui, /TURN_STATUS_LABELS/, 'turn states render human labels');
  assert.match(ui, /data-turn-status=\{m\.status\}/, 'raw turn status stays available for checks');
  assert.match(ui, /data-global-attention-hint/, 'composer shows the approval hint when turns await approval');
  assert.match(ui, /Aprovado, execute o plano agora/, 'hint names the explicit approval command');
} finally {
  if (previousHome === undefined) delete process.env.OLYMPUS_HOME;
  else process.env.OLYMPUS_HOME = previousHome;
  if (previousLedger === undefined) delete process.env.OLYMPUS_DECISION_LEDGER;
  else process.env.OLYMPUS_DECISION_LEDGER = previousLedger;
  fs.rmSync(HOME, { recursive: true, force: true });
}

console.log('global-approval: approval parsing + pending attention handoff PASS');
