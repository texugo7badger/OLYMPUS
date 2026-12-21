#!/usr/bin/env node
/**
 * v0202-features.test.mjs — v0.2.2: Apollo Global pinned in the status bar
 * (single global lane, orchestrates across projects), Global in Creativity,
 * Apollo-only creative conversation, animated center logo.
 *
 * Run: npx tsx scripts/v0202-features.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildGlobalReply, globalOrchestratorConfig, mentionsProject, routeGlobalPrompt } from '../src/lib/global-orchestrator.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ' — ' + String(detail).slice(0, 240)}`);
  if (!ok) failures++;
}

const projects = [{ slug: 'alpha-app', name: 'Alpha App' }, { slug: 'beta-docs', name: 'Beta Docs' }, { slug: 'gamma', name: 'Gamma' }];
check('R1: routing prefers explicit selection, then mentioned project, then all, then active, then workspace',
  routeGlobalPrompt({ text: 'anything', projects, selected: ['gamma'] }).targets.join(',') === 'gamma'
  && routeGlobalPrompt({ text: 'fix beta-docs tests', projects, activeSlug: 'alpha-app' }).targets.join(',') === 'beta-docs'
  && routeGlobalPrompt({ text: 'update all projects now', projects, activeSlug: 'alpha-app' }).targets.length === 3
  && routeGlobalPrompt({ text: 'do something', projects, activeSlug: 'alpha-app' }).targets.join(',') === 'alpha-app'
  && routeGlobalPrompt({ text: 'do something', projects, activeSlug: null }).targets.length === 3
  && routeGlobalPrompt({ text: 'do something', projects: [], activeSlug: null }).targets.length === 0);
check('R2: project mention matches slug or name as whole words (not partial substrings)',
  mentionsProject('fix the beta docs please', projects[1]) && mentionsProject('open alpha-app', projects[0])
  && !mentionsProject('alphabet soup', projects[0]));
const route = routeGlobalPrompt({ text: 'fix alpha-app and beta-docs', projects });
const reply = buildGlobalReply(route, 'fix alpha-app and beta-docs', ['alpha-app', 'beta-docs']);
check('R3: reply names opened project, queued count/list and intent; opens the first target',
  route.openProject === 'alpha-app' && /Opened alpha-app/.test(reply) && /Queued for 2 project\(s\): alpha-app, beta-docs/.test(reply)
  && /no projects are registered yet/.test(buildGlobalReply({ targets: [], openProject: null, reason: '', mentioned: [] }, 'x', [])));
check('R4: config documents the single global lane rules',
  globalOrchestratorConfig().mode.includes('no per-project global override') && Object.keys(globalOrchestratorConfig().rules).length === 4);

const store = read('src/lib/olympus-store.ts');
const statusBar = read('src/components/olympus/status-bar.tsx');
const consoleSrc = read('src/components/olympus/global-console.tsx');
const page = read('src/app/page.tsx');
check('G1: Global is pinned in the status bar and has a fixed dock entry opening the fullscreen Global stage',
  /globalOpen: boolean/.test(store) && /setGlobalOpen/.test(store) && /<GlobalPinnedButton \/>/.test(statusBar)
  && /data-global-pinned/.test(consoleSrc) && /surface === 'global'/.test(consoleSrc)
  && /GlobalConsole embedded/.test(read('src/components/olympus/surface-stage.tsx'))
  && /surface: 'global'/.test(read('src/components/olympus/activity-bar.tsx'))
  && /data-global-fullscreen/.test(consoleSrc) && /Apollo Global — pinned global lane/.test(consoleSrc));
check('G2: Global console shows projects (select/open), history, global unattended and sends orchestration prompts',
  /data-global-console/.test(consoleSrc) && /data-global-projects/.test(consoleSrc) && /data-global-project=/.test(consoleSrc)
  && /\/api\/olympus\/global\/chat/.test(consoleSrc) && /setUnattendedEnabled\(v\)/.test(consoleSrc) && /data-global-send/.test(consoleSrc));
const stateRoute = read('src/app/api/olympus/global/state/route.ts');
const chatRoute = read('src/app/api/olympus/global/chat/route.ts');
const resumeRoute = read('src/app/api/olympus/global/resume/route.ts');
check('G3: global APIs are auth-gated; chat opens the first target and queues one prompt per target with [Apollo Global]',
  /requireReadAuth/.test(stateRoute) && /requireAuth/.test(chatRoute) && /requireAuth/.test(resumeRoute) && /requireReadAuth/.test(resumeRoute)
  && /enqueuePrompt\(slug, `\[Apollo Global\] \$\{text\}`/.test(chatRoute) && /setActiveProject\(route\.openProject\)/.test(chatRoute)
  && /appendGlobalChat/.test(chatRoute) && /readGlobalChat/.test(stateRoute));

const studio = read('src/components/olympus/immersive-panel.tsx');
const converse = read('src/app/api/olympus/studio/converse/route.ts');
check('C1: creative studio talks only with Apollo (no god selector, no god switching, server enforced)',
  /const activeGod = 'apollo'/.test(studio) && !/setActiveGod/.test(studio) && !/introduceGod/.test(studio)
  && !/aria-label="God voice"/.test(studio) && /data-creativity-apollo-only/.test(studio) && /const god = 'apollo';/.test(converse));
check('C2: creative conversation is human/organic (prompt) and speaks as Apollo',
  /human and organic like a trusted friend/.test(converse) && /Talk to Apollo/.test(studio) && /speakAs\(text, god \|\| activeGod/.test(studio));
check('C3: center OLYMPUS logo is animated (breathing mark + rotating rings/orbits) and respects stable/reduced motion',
  /data-creativity-logo/.test(studio) && /olympus-center-mark/.test(studio) && /olympus-center-ring/.test(studio) && /olympus-center-orbit/.test(studio)
  && /@keyframes olympus-logo-breathe/.test(read('src/app/globals.css')) && /@keyframes olympus-orbit-spin/.test(read('src/app/globals.css'))
  && /\[data-motion="stable"\] \.olympus-center-mark/.test(read('src/app/globals.css')));
check('C4: Global mode in Creativity shows multi-project constellation/list and routes chat through Apollo Global',
  /data-creativity-global-toggle/.test(studio) && /data-creativity-project-list/.test(studio) && /data-creativity-global-projects/.test(studio)
  && /data-global-project-node=/.test(studio) && /\/api\/olympus\/global\/chat/.test(studio) && /Apollo Global · chat/.test(studio)
  && /setActiveProjectBySlug/.test(studio));

console.log(failures ? `\nv0202-features: ${failures} failure(s)` : '\nv0202-features: all checks passed');
process.exit(failures ? 1 : 0);
