#!/usr/bin/env node
/**
 * v0.2.12 — curated talent presets must resolve against the live install.
 *
 * A preset is a promise: its god exists, its demigods are registered with
 * prompt files, its skills exist on disk, and its MCPs are configured and
 * enabled. Archived agents or disabled MCPs must never be advertised.
 *
 * Run: npx tsx scripts/v0212-talent-wiring.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { TALENT_PRESETS } = await import('../src/lib/talent-presets.ts');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'opencode.json'), 'utf-8'));
const demigods = JSON.parse(fs.readFileSync(path.join(ROOT, 'opencode.demigods.json'), 'utf-8')).demigods ?? {};
const skills = new Set(
  fs.readdirSync(path.join(ROOT, '.opencode', 'skills'), { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name),
);

let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures += 1;
}

function demigodPromptFile(id) {
  const raw = typeof demigods[id]?.prompt === 'string' ? demigods[id].prompt : '';
  const match = raw.match(/^\{file:(.+)\}$/);
  return match ? match[1] : null;
}

check('W0: curated presets are non-empty and have unique ids',
  TALENT_PRESETS.length >= 8 && new Set(TALENT_PRESETS.map((p) => p.id)).size === TALENT_PRESETS.length,
  `${TALENT_PRESETS.length} presets`);

for (const preset of TALENT_PRESETS) {
  const god = cfg?.agent?.[preset.god];
  check(`W:${preset.id} god ${preset.god} exists`, Boolean(god?.model), `missing agent or model`);
  for (const id of preset.demigods) {
    const file = demigodPromptFile(id);
    check(`W:${preset.id} demigod ${id} is live`, Boolean(demigods[id]) && Boolean(file) && fs.existsSync(path.join(ROOT, file)),
      `missing registry entry or prompt file`);
  }
  for (const id of preset.skills) {
    check(`W:${preset.id} skill ${id} exists`, skills.has(id), `missing .opencode/skills/${id}/SKILL.md`);
  }
  for (const id of preset.mcps) {
    const mcp = cfg?.mcp?.[id];
    check(`W:${preset.id} mcp ${id} is enabled`, Boolean(mcp) && mcp.enabled !== false, `missing or disabled`);
  }
}

console.log(failures === 0
  ? `\nv0.2.12 talent wiring: all ${TALENT_PRESETS.length} presets resolve live`
  : `\nv0.2.12 talent wiring: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
