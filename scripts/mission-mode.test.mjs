#!/usr/bin/env node
/**
 * mission-mode.test.mjs — v0.1.50 (Mission 3.0).
 *
 * The mission shell exposes two user-facing modes (Simple default, Advanced)
 * instead of the old three-level disclosure control, and the clean redesign
 * carries the same animated brand mark as the landing/app.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractBlock, readGuide } from './guide-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let failures = 0;
function expect(name, cond, detail) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' — ' + String(detail).slice(0, 240)}`);
  if (!cond) failures++;
}

const html = fs.readFileSync(path.join(ROOT, 'docs', 'guide.html'), 'utf-8');
const block = extractBlock(html);
const shell = html.replace(block, ''); // UI shell/CSS/JS, without the historical data corpus
const guide = readGuide();
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts', 'f0-menu-manifest.json'), 'utf-8'));
const audit = fs.readFileSync(path.join(ROOT, 'scripts', 'menu-audit.mjs'), 'utf-8');

// M-1: no disclosure UI remains in the shell (data corpus keeps historical decisions)
expect('M-1: no disclosure control/handler/label remains in the mission shell', !/disclosure/i.test(shell) && !/data-act="disc"/.test(shell) && !/disc-cycle|oly_disc|disc-2|disc-3/.test(shell), 'legacy disclosure remnant found');

// M-2: exactly two mode buttons, Simple default, Advanced persisted
expect('M-2: top bar carries Simple/Advanced mode switch (Simple active by default)',
  /class="modeseg"[^>]*>[\s\S]*?data-act="mode" data-m="simple"[^>]*class="on"[^>]*data-t="modeSimple"/.test(shell)
  && /data-act="mode" data-m="advanced"/.test(shell)
  && /<body class="mode-simple">/.test(shell)
  && /function setMode\(m\)/.test(shell)
  && /localStorage\.setItem\("oly_mode",m\)/.test(shell)
  && /localStorage\.getItem\("oly_mode"\)/.test(shell), 'mode switch missing');
expect('M-3: mode handler wired (click + keyboard)', /if\(a==="mode"\)\{setMode\(t\.getAttribute\("data-m"\)\);return\}/.test(shell) && /e\.key==="m"\|\|e\.key==="M"/.test(shell), 'mode handler missing');

// M-4: Simple hides advanced blocks + l2/l3; Advanced shows them (two modes, no third)
expect('M-4: CSS maps strict two modes (Simple default hides details; Advanced reveals them)',
  /\.adv-only\{display:none\}/.test(shell)
  && /body\.mode-advanced \.adv-only\{display:block\}/.test(shell)
  && /body\.mode-advanced \.simple-only\{display:none\}/.test(shell)
  && /\.l2,\.l3\{display:none\}/.test(shell)
  && /body\.mode-advanced \.l2,body\.mode-advanced \.l3\{display:block\}/.test(shell)
  && !/disc-2|disc-3|data-l="1"|data-l="2"|data-l="3"/.test(shell), 'mode CSS contract broken');

// M-5: clean launch — Simple has a compact home; Advanced holds the dense sections
const launch = shell.slice(shell.indexOf('R_.launch=function()'), shell.indexOf('R_.library=function()'));
expect('M-5: launch is a clean home with advanced-only detail blocks',
  /class="hero clean"/.test(launch) && /class="home-stats"/.test(launch) && /class="home-actions"/.test(launch)
  && /class="home-latest"/.test(launch) && /class="adv-only"/.test(launch)
  && /home_adv_hint/.test(launch) && !/prepboard|DTA\.stack|DTA\.riskl/.test(launch),
  'launch redesign markers missing');
expect('M-6: footer Corpus list is hidden in Simple and kept in Advanced', /body\.mode-simple footer h4:first-of-type/.test(shell) && /body\.mode-advanced/.test(shell), 'footer clean rule missing');

// M-7: same animated minimalist brand mark as landing/app (ring + pulsing dot + reduced-motion)
expect('M-7: hero uses the canonical animated minimalist mark (orb-a/bd + orbit keyframes + reduced-motion)',
  /class="orb-a"/.test(launch) && /class="bd"/.test(launch)
  && /hero-mark \.orb-a\{[^}]*animation:brandOrbitA/.test(shell)
  && /@keyframes brandOrbitA\{from\{transform:rotate\(-24deg\)\}to\{transform:rotate\(336deg\)\}\}/.test(shell)
  && /prefers-reduced-motion:reduce\)\{\*,\*::before,\*::after[^}]*animation:none!important/.test(shell)
  && /class="orb-b"/.test(launch) && /M256 150 L352 362 L300 362 L256 278 L212 362 L160 362 Z/.test(launch), 'brand mark/animation drift');

// M-8: i18n parity for the new mode/home keys (EN ↔ PT)
expect('M-8: EN/PT carry the mode/home keys', ['modeSimple','modeAdvanced','home_s','home_cta','home_latest','home_local','home_adv_hint'].every((k) => (shell.match(new RegExp(k + ':', 'g')) || []).length >= 2), 'missing i18n key');
const views = ['launch', 'library', 'costs', 'bench', 'share', 'roadmap', 'flows', 'sims'];
const nav = shell.slice(shell.indexOf('<nav id="nav"'), shell.indexOf('</nav>'));
expect('M-9: navigation and sections retain the eight Mission views',
  guide.data.road.length > 0
  && [...nav.matchAll(/data-act="tab" data-v="([^"]+)"/g)].map((m) => m[1]).join(',') === views.join(',')
  && [...shell.matchAll(/id="v-([a-z]+)"/g)].map((m) => m[1]).join(',') === views.join(','),
  'nav/views changed');

// M-10: menu contract now declares the two modes, no disclosure
const badItems = (manifest.items || []).filter((it) => it.defaultMode !== 'simple' || !Array.isArray(it.modes) || it.modes.join(',') !== 'simple,advanced' || 'disclosure' in it);
expect('M-10: menu manifest declares modes simple/advanced (no disclosure field)', badItems.length === 0 && !('disclosure' in manifest) && /modes simple,advanced/.test(audit) && /must open in simple mode/.test(audit), JSON.stringify(badItems.slice(0, 2)));

// M-11/M-12 (v0.1.51 audit closure): shortcut guards + invalid storage fallback
expect('M-11: keyboard shortcut ignores contenteditable and modifier combos (m)', /e\.target\.isContentEditable/.test(shell) && /if\(\(e\.key==="m"\|\|e\.key==="M"\)&&!e\.ctrlKey&&!e\.metaKey&&!e\.altKey\)/.test(shell), 'shortcut guard missing');
expect('M-12: invalid oly_mode storage falls back to Simple and setMode normalizes', /m=\(sm==="advanced"\|\|sm==="simple"\)\?sm:\(U\.mode==="advanced"\?"advanced":"simple"\)/.test(shell) && /function setMode\(m\)\{m=m==="advanced"\?"advanced":"simple"/.test(shell), 'mode fallback missing');

console.log(failures === 0 ? '\nmission-mode: all checks passed' : `\nmission-mode: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
