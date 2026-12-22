#!/usr/bin/env node
/** v0.2.8 — arsenal roots, symlinked skills, MCP effective config and API-key auto-equip. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSkillFrontmatter } from '../src/lib/arsenal-skills.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');

// Skill scanner follows symlinked roots and merges project + user config.
const roots = read('src/lib/arsenal-roots.ts');
assert.match(roots, /activeProjectSkillsRoot\(\)/);
assert.match(roots, /userSkillsRoot\(\)/);
assert.match(roots, /fs\.realpathSync/);
assert.match(roots, /resources\/next-standalone/);
const skills = read('src/lib/arsenal-skills.ts');
assert.match(skills, /fs\.statSync\(p\)\.isDirectory\(\)/);
assert.match(skills, /const seen = new Set<string>\(\)/);
const skillsRoute = read('src/app/api/olympus/skills/route.ts');
assert.match(skillsRoute, /scanArsenalSkills\(\)/);
assert.match(skillsRoute, /skillWriteRoot\(\)/);
assert.match(read('src/app/api/olympus/market/skills/route.ts'), /scanArsenalSkills\(\)/);
assert.match(read('src/app/api/olympus/skill/route.ts'), /findArsenalSkillDir/);

// MCP screens resolve the writable effective config, never the read-only bundle.
const registry = read('src/lib/mcp-registry.ts');
assert.match(registry, /effectiveMcpRoot\(\)/);
for (const file of ['mcp/list/route.ts', 'mcp/sync/route.ts', 'mcp/health/route.ts', 'mcp/diagnostics/route.ts', 'mcp/add/route.ts']) {
  const src = read('src/app/api/olympus/' + file);
  assert.match(src, /effectiveMcpRoot/, file + ' must resolve the effective MCP root');
}
const add = read('src/app/api/olympus/mcp/add/route.ts');
assert.match(add, /effectiveMcpRoot\(\), 'opencode\.json'/);

// Status-bar API Keys button is back and opens the dialog.
const bar = read('src/components/olympus/status-bar.tsx');
assert.match(bar, /KeyRound/);
assert.match(bar, /data-status-api-keys/);
assert.match(bar, /ApiConfigDialog/);
assert.match(bar, /setApiKeysOpen\(true\)/);

// Saving keys auto-enables the matching MCP; keyless servers stay disabled.
const apiConfigs = read('src/app/api/olympus/api-configs/route.ts');
assert.match(apiConfigs, /MCP_API_REQUIREMENTS/);
assert.match(apiConfigs, /setMcpEnabled\(name, true\)/);
assert.match(apiConfigs, /mcpEnabled/);

// Frontmatter parser handles block scalar descriptions used by the base.
const parsed = parseSkillFrontmatter('---\nname: demo\ndescription: >\n  line one\n  line two\n---\nbody');
assert.equal(parsed.name, 'demo');
assert.equal(parsed.description, 'line one line two');

console.log('PASS arsenal roots, symlinked skills, effective MCP config and API-key auto-equip');
