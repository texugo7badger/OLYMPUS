#!/usr/bin/env node
/**
 * design-slop.test.mjs — v0.1.30 Unslop.
 *
 * Pins the design-quality lane:
 *   - the unslop skill is vendored WITH its CC BY 4.0 credit and the OLYMPUS
 *     overlay (direction gate, tokens, i18n, 60 FPS, evidence);
 *   - Athena, the rulebook and the /unslop command actually point at it;
 *   - the dead OpenDesign MCP (it needs an external OD_DAEMON_URL) is gone
 *     from every live config while the static design references stay.
 *
 * Run: npx tsx scripts/design-slop.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
let failures = 0;
const run = (name, fn) => {
  try {
    fn();
    console.log(`PASS  ${name}`);
  } catch (err) {
    failures += 1;
    console.log(`FAIL  ${name} — ${err?.message || err}`);
  }
};
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

// ── The vendored skill ─────────────────────────────────────────────────────
run('D-30-01 the unslop skill is vendored with its upstream files', () => {
  for (const rel of [
    '.opencode/skills/unslop/SKILL.md',
    '.opencode/skills/unslop/LICENSE',
    '.opencode/skills/unslop/NOTICE.md',
    '.opencode/skills/unslop/references/signs.md',
    '.opencode/skills/unslop/references/tokens.md',
    '.opencode/skills/unslop/references/olympus.md',
    '.opencode/skills/unslop/scripts/snapshot.mjs',
  ]) {
    assert.ok(exists(rel), `missing ${rel}`);
  }
});

run('D-30-02 the CC BY 4.0 credit survives in the copy', () => {
  const skill = read('.opencode/skills/unslop/SKILL.md');
  assert.match(skill, /name: unslop/);
  assert.match(skill, /license: CC-BY-4.0/);
  assert.match(skill, /Damir Sokolovsky/);
  assert.match(skill, /heydamir/);
  const notice = read('.opencode/skills/unslop/NOTICE.md');
  assert.match(notice, /CC BY 4\.0/);
  assert.match(read('CREDITS.md'), /Unslop skill[\s\S]{0,80}CC BY 4\.0/);
});

run('D-30-03 the OLYMPUS overlay keeps the gates', () => {
  const overlay = read('.opencode/skills/unslop/references/olympus.md');
  for (const gate of ['olympus-design-review', 'globals.css', 'i18n', 'WCAG 2.2 AA', '60 FPS', 'olympus-image', 'impeccable']) {
    assert.ok(overlay.includes(gate), `overlay misses ${gate}`);
  }
});

// ── The lane that uses it ──────────────────────────────────────────────────
run('D-30-04 Athena declares unslop + the anti-slop gate', () => {
  const athena = read('.opencode/prompts/agents/gods/athena.txt');
  assert.match(athena, /`unslop`/);
  assert.match(athena, /Anti-slop gate/);
  assert.match(read('.opencode/vault-brain/mastered-skills/athena.md'), /`unslop`/);
});

run('D-30-05 the rulebook makes anti-slop standing law', () => {
  const rules = read('.opencode/rules/common/operating-principles.md');
  assert.match(rules, /## 10b\. Design Quality \(unslop\)/);
  assert.match(rules, /no hue\s+gradients on surfaces/i);
  assert.match(rules, /transform\/opacity only/);
  assert.doesNotMatch(rules, /`opendesign` — 71\+/);
});

run('D-30-06 /unslop is a real command routed to Athena', () => {
  const cmd = read('.opencode/commands/OLYMPUS/unslop.md');
  assert.match(cmd, /agent: athena/);
  assert.match(cmd, /skills\/unslop\/SKILL\.md/);
  assert.match(cmd, /olympus-design-review/);
  assert.match(cmd, /references\/olympus\.md/);
  assert.match(cmd, /\$ARGUMENTS/);
});

// ── The dead MCP is retired ────────────────────────────────────────────────
run('D-30-07 OpenDesign is absent from every live MCP config', () => {
  for (const rel of ['opencode.json', '.mcp.json']) {
    const parsed = JSON.parse(read(rel));
    const container = parsed.mcp ?? parsed.mcpServers ?? {};
    assert.ok(!('opendesign' in container), `${rel} still registers opendesign`);
  }
  for (const rel of [
    'src/lib/mcp-api-requirements.ts',
    'src/components/olympus/mcp-config-panel.tsx',
    '.opencode/src/olympus-router/src/mcp-tiers.ts',
    '.opencode/plugin-dist/olympus-router/src/mcp-tiers.js',
  ]) {
    assert.doesNotMatch(read(rel), /opendesign/, `${rel} still mentions opendesign`);
  }
});

run('D-30-08 the retirement is documented with the reason', () => {
  const credits = read('CREDITS.md');
  const notes = read('public/patch-notes.json');
  assert.match(credits, /retired in v0\.1\.30/);
  assert.match(notes, /OD_DAEMON_URL/);
  assert.doesNotMatch(notes, /`nakkas`, `shadcn`, `opendesign`/);
});

run('D-30-09 the static design references were not thrown away', () => {
  const wisdom = read('src/lib/design-wisdom.ts');
  assert.match(wisdom, /DESIGN_PRINCIPLES/);
  assert.match(wisdom, /opendesign` MCP is retired/);
});

console.log(failures === 0 ? '\ndesign-slop: all checks passed' : `\ndesign-slop: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
