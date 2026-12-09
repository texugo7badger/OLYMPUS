#!/usr/bin/env node
/**
 * context-isolation.test.mjs — v0.1.40.
 *
 * The 2026-12-09 evidence: 6 of 40 chat conversations were shared by more
 * than one project; the global session map held 3 of 40 entries because every
 * serve wrote the same file. This suite proves the replacement protocol:
 *   1. one map file per project; the same conversationId never crosses;
 *   2. merge-on-save preserves a concurrent writer's entries;
 *   3. legacy records migrate only to their own project;
 *   4. a project mismatch is detected before reuse.
 *
 * Run: npx tsx scripts/context-isolation.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-context-'));
process.env.OLYMPUS_HOME = TMP;
let failures = 0;
function expect(name, cond, detail) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' — ' + String(detail).slice(0, 300)}`);
  if (!cond) failures++;
}
const now = new Date().toISOString();
const rec = (id, project) => ({ sessionId: id, createdAt: now, lastUsedAt: now, project });

async function main() {
  const {
    loadProjectSessions, saveProjectSessions, projectMapFile,
    conversationProjectMismatch, legacyMapFile,
    lookupConversation, allSessionRecords, sessionProjectIndex,
  } = await import('../src/lib/session-map.ts');

  // 1. one file per project; the same conversation id stays isolated
  saveProjectSessions('aime', { same: rec('ses_aime', 'aime') });
  saveProjectSessions('7badger', { same: rec('ses_7b', '7badger') });
  expect('AIME keeps its own session', loadProjectSessions('aime').same.sessionId === 'ses_aime', JSON.stringify(loadProjectSessions('aime')));
  expect('7badger keeps its own session', loadProjectSessions('7badger').same.sessionId === 'ses_7b', JSON.stringify(loadProjectSessions('7badger')));
  expect('the map files are different', projectMapFile('aime') !== projectMapFile('7badger'), `${projectMapFile('aime')} vs ${projectMapFile('7badger')}`);

  // 2. merge-on-save preserves a concurrent writer's entry
  const stale = loadProjectSessions('aime');
  saveProjectSessions('aime', { other: rec('ses_other', 'aime') });
  saveProjectSessions('aime', { ...stale });
  const merged = loadProjectSessions('aime');
  expect('a concurrent entry survives a stale save', Boolean(merged.other), JSON.stringify(merged));

  // 3. legacy migration only adopts the matching project
  const legacy = {
    'conv-aime': rec('ses_legacy_aime', 'aime'),
    'conv-7b': rec('ses_legacy_7b', '7badger'),
    'conv-unknown': { ...rec('ses_legacy_unknown', null), project: null },
  };
  fs.writeFileSync(legacyMapFile(), JSON.stringify(legacy, null, 2));
  fs.rmSync(projectMapFile('subalchemy'), { force: true });
  const sub = loadProjectSessions('subalchemy');
  expect('subalchemy does not adopt unowned legacy records', Object.keys(sub).length === 0, JSON.stringify(sub));

  // 4. mismatch detection
  expect('a mismatched project is refused', conversationProjectMismatch(rec('ses_aime', 'aime'), '7badger') === true);
  expect('the owning project is accepted', conversationProjectMismatch(rec('ses_aime', 'aime'), 'aime') === false);

  // 5. v0.1.40.1 — the compatibility lookup the context bar uses
  saveProjectSessions('7badger', { 'conv-7b': rec('ses_7b', '7badger') });
  expect('lookup finds the 7badger project map', lookupConversation('7badger', 'conv-7b')?.sessionId === 'ses_7b', JSON.stringify(lookupConversation('7badger', 'conv-7b')));
  expect('lookup refuses that id for another project', lookupConversation('aime', 'conv-7b') === null, JSON.stringify(lookupConversation('aime', 'conv-7b')));
  expect('lookup falls back to the matching legacy record', lookupConversation('aime', 'conv-aime')?.sessionId === 'ses_legacy_aime', JSON.stringify(lookupConversation('aime', 'conv-aime')));
  expect('lookup refuses an unowned legacy record', lookupConversation('aime', 'conv-unknown') === null, JSON.stringify(lookupConversation('aime', 'conv-unknown')));
  expect('allSessionRecords sees every project', allSessionRecords().some((r) => r.conversationId === 'conv-7b' && r.project === '7badger'), JSON.stringify(allSessionRecords()));
  expect('sessionProjectIndex maps the session id', sessionProjectIndex().get('ses_7b') === '7badger', JSON.stringify([...sessionProjectIndex()]));

  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* best effort */ }
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILURE(S)`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => { console.error(err); process.exit(1); });
