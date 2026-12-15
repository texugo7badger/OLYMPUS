#!/usr/bin/env node
/**
 * install-olympus-guide.mjs — v0.1.53: opt-in installer for the guide kit.
 * Installs the skill and the MCP entry into the user's OpenCode config and
 * initializes the private Mission workspace. Never edits public data, never
 * touches credentials other than the MCP entry, never deletes anything.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeWorkspace, kitMarkerFile, missionDir, ROOT } from './olympus-guide-lib.mjs';

const home = process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
const server = path.join(ROOT, 'scripts', 'mcp-guide-server.mjs');
const skillSource = path.join(ROOT, 'kits', 'olympus-guide', 'SKILL.md');
const skillText = fs.readFileSync(skillSource, 'utf8');

function installSkill(dir) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'SKILL.md'), skillText, { mode: 0o644 });
}
function atomicJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(tmp, file);
}

const workspace = initializeWorkspace();
const readme = path.join(workspace, 'README.md');
if (!fs.existsSync(readme)) {
  fs.writeFileSync(readme, [
    '# OLYMPUS Mission — private workspace',
    '',
    'Local-only curation area for the opt-in olympus-guide kit.',
    'Nothing here is committed, deployed or sent anywhere without your explicit approval.',
    '',
    '- `inbox/` — benchmark, daily and discovery candidates',
    '- `plans/` — private version plans',
    '- `library/` and `sealed/` — verified OLY1 category archives',
    '- `capsules/` and `quarantine/` — encrypted exchanges (imports are never auto-applied)',
    '- `benchmarks/` — automatic per-project and global session snapshots (encrypted locally)',
    '- `contexts/` — project contexts imported from an external CLI (encrypted locally)',
    '',
  ].join('\n'), { mode: 0o600 });
}

// The repo skill is local-only (opt-in kit, not shipped in the clean standalone).
installSkill(path.join(ROOT, '.opencode', 'skills', 'olympus-guide'));
installSkill(path.join(os.homedir(), '.config', 'opencode', 'skills', 'olympus-guide'));
try {
  const exclude = execFileSync('git', ['rev-parse', '--git-path', 'info/exclude'], { cwd: ROOT, encoding: 'utf8' }).trim();
  const excludeFile = path.isAbsolute(exclude) ? exclude : path.join(ROOT, exclude);
  fs.mkdirSync(path.dirname(excludeFile), { recursive: true });
  const current = fs.existsSync(excludeFile) ? fs.readFileSync(excludeFile, 'utf8') : '';
  if (!current.includes('.opencode/skills/olympus-guide/')) {
    fs.appendFileSync(excludeFile, '\n# local opt-in guide kit\n.opencode/skills/olympus-guide/\n');
  }
} catch { /* non-git install */ }

const configFile = path.join(os.homedir(), '.config', 'opencode', 'opencode.json');
let config = {};
try { config = JSON.parse(fs.readFileSync(configFile, 'utf8')); } catch { /* new */ }
if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('user opencode.json is not an object');
if (!config.mcp || typeof config.mcp !== 'object') config.mcp = {};
config.mcp['olympus-guide'] = { type: 'local', enabled: true, command: ['node', server] };
atomicJson(configFile, config);

fs.mkdirSync(path.dirname(kitMarkerFile()), { recursive: true });
atomicJson(kitMarkerFile(), {
  enabled: true, version: '1.3.0', installedAt: new Date().toISOString(),
  server, workspace: path.relative(os.homedir(), workspace),
});
console.log(JSON.stringify({
  ok: true, kit: 'olympus-guide', version: '1.3.0', marker: kitMarkerFile(),
  workspace: missionDir(), skill: path.join(ROOT, '.opencode', 'skills', 'olympus-guide', 'SKILL.md'),
  mcp: configFile, tools: 12,
}, null, 2));
