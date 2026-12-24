#!/usr/bin/env node
/**
 * project-state.test.mjs — v0.2.14: read-only project inventory.
 * Hermetic temp vault and home; no real projects, no writes.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const tmpBase = fs.existsSync('/tmp/opencode') ? '/tmp/opencode' : os.tmpdir();
const ROOT = fs.mkdtempSync(path.join(tmpBase, 'olympus-project-state-'));
const vault = path.join(ROOT, 'vault');
const home = path.join(ROOT, 'home');
const alpha = path.join(vault, '02_Projects', 'alpha');
const beta = path.join(vault, '02_Projects', 'beta');
fs.mkdirSync(alpha, { recursive: true });
fs.mkdirSync(beta, { recursive: true });
fs.mkdirSync(path.join(home, 'supervisor'), { recursive: true });

try {
  const { listProjectStates, formatProjectStates, inspectProject, summarizeProjectStates } = await import('./lib/project-state.mjs');

  // alpha: git repo with one modified file, 2-hop plan, 1 done, next plan, stale supervisor + dead lock.
  execFileSync('git', ['init', '-q'], { cwd: alpha });
  execFileSync('git', ['config', 'user.email', 'fixture@example.invalid'], { cwd: alpha });
  execFileSync('git', ['config', 'user.name', 'Fixture'], { cwd: alpha });
  fs.writeFileSync(path.join(alpha, 'README.md'), 'one\n');
  fs.writeFileSync(path.join(alpha, 'dispatch-plan.json'), JSON.stringify({ version: 1, generation: 2, hops: [{ id: 'a' }, { id: 'b' }] }));
  fs.writeFileSync(path.join(alpha, 'dispatch-plan.next.json'), JSON.stringify({ version: 1, generation: 3, hops: [] }));
  fs.writeFileSync(path.join(alpha, '.olympus-hop-state.json'), JSON.stringify({ generation: 2, completed: ['a', 'stale-id'], parked: { hopId: 'b', reason: 'retry-exhausted' }, inFlight: [] }));
  fs.writeFileSync(path.join(alpha, '.olympus-walk.lock'), JSON.stringify({ pid: 999999, bootId: 'dead', slug: 'alpha', campaignId: 'cmp_x', startedAt: new Date().toISOString() }));
  execFileSync('git', ['add', '-A'], { cwd: alpha });
  execFileSync('git', ['commit', '-q', '-m', 'init'], { cwd: alpha });
  fs.writeFileSync(path.join(alpha, 'README.md'), 'two\n');
  fs.writeFileSync(path.join(alpha, 'scratch.txt'), 'untracked\n');
  fs.writeFileSync(path.join(home, 'supervisor', 'alpha.json'), JSON.stringify({ slug: 'alpha', status: 'running', pid: 999999, outcome: null }));

  // beta: no git, no state.
  fs.writeFileSync(path.join(beta, 'notes.md'), 'plain folder\n');

  const rows = listProjectStates({ vault, home });
  assert.deepEqual(rows.map((row) => row.slug), ['alpha', 'beta']);
  const a = rows[0];
  assert.equal(a.git.repo, true);
  assert.equal(a.git.dirty, 1);
  assert.equal(a.git.untracked, 1);
  assert.equal(a.plan.hops, 2);
  assert.equal(a.plan.next, true);
  assert.equal(a.hopState.completed, 1, 'stale hop ids outside the plan are ignored');
  assert.equal(a.hopState.total, 2);
  assert.equal(a.hopState.parked, 'b');
  assert.equal(a.supervisor.status, 'running');
  assert.equal(a.supervisor.alive, false, 'dead supervisor pid is not alive');
  assert.equal(a.lock.alive, false, 'dead lock is not alive');
  assert.equal(rows[1].git.repo, false);
  assert.equal(rows[1].hopState, null);
  assert.equal(rows[1].supervisor, null);

  const text = formatProjectStates(rows);
  assert.match(text, /alpha · git .* dirty=1 untracked=1 · hops 1\/2 gen=2 parked=b next=yes · supervisor running\/dead STALE · lock pid=999999\/dead/);
  assert.match(text, /beta · no-git · plan 0 hop\(s\) · supervisor none · lock none/);
  assert.equal(formatProjectStates([]), '(no projects)');
  assert.equal(inspectProject('missing', path.join(vault, '02_Projects', 'missing'), { home }).git.repo, false);

  assert.deepEqual(summarizeProjectStates(rows), {
    total: 2,
    dirty: 1,
    noGit: 1,
    staleSupervisors: 1,
    parked: 1,
    withNext: 1,
    withPendingHops: 1,
  });
  assert.deepEqual(summarizeProjectStates([]), { total: 0, dirty: 0, noGit: 0, staleSupervisors: 0, parked: 0, withNext: 0, withPendingHops: 0 });
  const cli = fs.readFileSync(new URL('./project-state.mjs', import.meta.url), 'utf8');
  assert.match(cli, /summarizeProjectStates\(rows\)/);
  assert.match(cli, /summary: dirty=/);
} finally {
  fs.rmSync(ROOT, { recursive: true, force: true });
}

console.log('project-state: read-only project inventory PASS');
