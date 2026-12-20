#!/usr/bin/env node
/**
 * v0180-features.test.mjs — v0.1.80: artifact dispatch + routed previews +
 * Blender/Godot/Playwright MCP canary (opt-in, default off, kill switch).
 *
 * Run: npx tsx scripts/v0180-features.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ARTIFACT_DISPATCH_SCHEMA, artifactDispatchConfig, canaryKillSwitch, canaryMcpEnabled,
  classifyArtifact, dispatchArtifact, routeArtifact,
} from '../src/lib/artifact-dispatch.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ' — ' + String(detail).slice(0, 240)}`);
  if (!ok) failures++;
}

check('A1: schema + config pin the five lanes and three canary MCPs default-off',
  ARTIFACT_DISPATCH_SCHEMA === 'olympus.artifact-dispatch/1'
  && JSON.stringify(artifactDispatchConfig().canaryMcps) === JSON.stringify(['blender', 'godot', 'playwright'])
  && artifactDispatchConfig().canaryDefaultOff === true);
check('A2: artifact classification routes web, image, doc, 3D, game and e2e',
  classifyArtifact({ path: 'dist/index.html' }) === 'web'
  && classifyArtifact({ path: 'assets/hero.png' }) === 'image'
  && classifyArtifact({ path: 'docs/spec.md' }) === 'doc'
  && classifyArtifact({ path: 'assets/scene.glb' }) === 'model3d'
  && classifyArtifact({ path: 'game/project.godot' }) === 'game'
  && classifyArtifact({ path: 'tests/e2e/login.spec.ts' }) === 'e2e');
const web = routeArtifact({ path: 'dist/index.html', projectSlug: 'demo' });
const model = routeArtifact({ path: 'assets/scene.glb' });
const game = routeArtifact({ path: 'project.godot' });
const e2e = routeArtifact({ path: 'tests/e2e/login.spec.ts' });
const img = routeArtifact({ path: 'assets/hero.png' });
check('A3: web routes to isolated Live Preview; images/docs to inline viewer',
  web.lane === 'live-preview' && web.preview.mode === 'iframe' && web.preview.isolated && web.mcp === null
  && /lane=live-preview&project=demo/.test(web.preview.route)
  && img.lane === 'inline-viewer' && img.preview.mode === 'inline' && !img.canary);
check('A4: 3D/game/e2e route to Blender/Godot/Playwright canary lanes with isolated routed previews',
  model.lane === 'blender' && model.mcp === 'blender' && model.canary && /lane=blender/.test(model.preview.route)
  && game.lane === 'godot' && game.mcp === 'godot' && game.canary && /lane=godot/.test(game.preview.route)
  && e2e.lane === 'playwright' && e2e.mcp === 'playwright' && e2e.canary && /lane=playwright/.test(e2e.preview.route));
check('A5: canary MCPs are off by default and need explicit consent',
  !canaryMcpEnabled('blender', {}) && !canaryMcpEnabled('blender', null) && canaryMcpEnabled('blender', { blender: true })
  && !dispatchArtifact({ path: 'scene.glb' }, {}).ok && /opt-in and off by default/.test(dispatchArtifact({ path: 'scene.glb' }, {}).reason || '')
  && dispatchArtifact({ path: 'scene.glb' }, { blender: true }).ok);
check('A6: kill switch disables canary MCPs immediately even with consent',
  canaryKillSwitch({ OLYMPUS_MCP_CANARY: '0' }) && canaryKillSwitch({ OLYMPUS_MCP_CANARY_KILL: '1' })
  && !canaryMcpEnabled('godot', { godot: true }, { OLYMPUS_MCP_CANARY_KILL: '1' })
  && !dispatchArtifact({ path: 'project.godot' }, { godot: true }, { OLYMPUS_MCP_CANARY: '0' }).ok
  && dispatchArtifact({ path: 'project.godot' }, { godot: true }, {}).ok);
check('A7: non-canary web/image/doc artifacts dispatch without consent',
  dispatchArtifact({ path: 'dist/index.html' }, null).ok && dispatchArtifact({ path: 'a.png' }, null).ok && dispatchArtifact({ path: 'a.md' }, null).ok);
check('A8: empty artifact path is refused', !dispatchArtifact({ path: '' }, null).ok);
const route = read('src/app/api/olympus/artifacts/dispatch/route.ts');
check('A9: API is auth-gated, stores consent 0600, supports route/consent/dispatch and kill switch',
  /requireReadAuth/.test(route) && /requireAuth/.test(route) && /mode: 0o600/.test(route)
  && /'route'/.test(route) && /'consent'/.test(route) && /'dispatch'/.test(route) && /mcp-canary-consent\.json/.test(route));

console.log(failures ? `\nv0180-features: ${failures} failure(s)` : '\nv0180-features: all checks passed');
process.exit(failures ? 1 : 0);
