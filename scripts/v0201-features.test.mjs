#!/usr/bin/env node
/**
 * v0201-features.test.mjs — v0.2.1: themed tooltips, unique icons + pinned
 * Strategy/Skills, Skills & Demigods workspace with evidence-gated authoring,
 * single-X guide with open-book icon, clickable presets with campaign lock,
 * themed BURN confirmation, live versioned model badge.
 *
 * Run: npx tsx scripts/v0201-features.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDemigodPrompt, buildSkillMarkdown, validateDemigodDraft, validateSkillDraft } from '../src/lib/authoring.ts';
import { displayModel, versionedModelId } from '../src/lib/model-display.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ' — ' + String(detail).slice(0, 240)}`);
  if (!ok) failures++;
}

// Tooltips
const tip = read('src/components/olympus/global-tooltip.tsx');
check('T1: global tooltip is theme-driven (CSS variables), styled with accent + arrow and anchors on visible text',
  /const GAP = 8/.test(tip) && /targetRect\(/.test(tip) && /selectNodeContents/.test(tip)
  && /var\(--olympus-gold/.test(tip) && /var\(--olympus-panel/.test(tip)
  && /var\(--olympus-text/.test(tip) && /olympus-tooltip/.test(tip) && /rotate\(45deg\)/.test(tip));

// Icons + pinned
const bar = read('src/components/olympus/activity-bar.tsx');
const stage = read('src/components/olympus/surface-stage.tsx');
const store = read('src/lib/olympus-store.ts');
check('I1: Vault uses the Library (books) icon everywhere, Talents keeps the Gem (jewel) icon',
  /id: 'vault', icon: Library/.test(bar) && /vault: Library/.test(stage) && /vault, icon: Brain/.test(bar) === false
  && /Gem size=\{14\} \/> \{t\('status\.talent'/.test(read('src/components/olympus/status-bar.tsx')));
check('I2: secondary icons are unique (no repeated icon among More/dock panes)',
  (() => {
    const icons = [...stage.matchAll(/^\s{2}(\w[\w-]*): (\w+),$/gm)].map((m) => m[2]).filter((x) => x !== 'Brain');
    return new Set(icons).size === icons.length && /skills: BookOpen/.test(stage) && /strategy: Route/.test(stage);
  })());
check('I3: LLM Strategy + Skills are pinned by default in the dock',
  /DEFAULT_PINNED_PANES = \['strategy', 'skills'\]/.test(store) && /id: 'skills', icon: BookOpen/.test(bar)
  && /pinnedPanes: readPinnedPanes\(\)/.test(store));

// Skills & Demigods
const pane = read('src/components/olympus/skills-demigods-pane.tsx');
const skillsApi = read('src/app/api/olympus/skills/route.ts');
const demigodsApi = read('src/app/api/olympus/demigods/route.ts');
check('A1: Skills & Demigods pane lists both, previews, and has create forms with provenance + evidence',
  /data-skills-demigods-pane/.test(pane) && /data-skills-tab=/.test(pane)
  && /data-skill-author-form/.test(pane) && /data-demigod-author-form/.test(pane) && /provenance https:\/\/ source URL/.test(pane)
  && /websearch evidence https:\/\/ URLs/.test(pane) && /\/api\/olympus\/demigods\/sync/.test(pane));
check('A2: APIs are auth-gated, scan disk fresh and write under .opencode with path-traversal guards',
  /requireReadAuth/.test(skillsApi) && /requireAuth/.test(skillsApi) && /requireReadAuth/.test(demigodsApi) && /requireAuth/.test(demigodsApi)
  && /startsWith\(root \+ path\.sep\)/.test(skillsApi) && /startsWith\(root \+ path\.sep\)/.test(demigodsApi)
  && /buildSkillMarkdown/.test(skillsApi) && /buildDemigodPrompt/.test(demigodsApi));
const goodSkill = { name: 'websearch-verify', description: 'Verify claims with websearch evidence', body: '# When to use\nUse for claims.\n\n## Procedure\n1. Search the web.\n2. Cite the source URL and verify the version.\n3. Record evidence before applying the pattern to production code.', provenance: 'https://example.org/docs', evidence: ['https://example.org/source'] };
check('A3: skill draft requires https provenance + websearch evidence + >=2 headings + kebab name',
  validateSkillDraft(goodSkill).length === 0 && validateSkillDraft({ ...goodSkill, provenance: 'http://x' }).length > 0
  && validateSkillDraft({ ...goodSkill, evidence: [] }).length > 0 && validateSkillDraft({ ...goodSkill, body: 'short' }).length > 0
  && validateSkillDraft({ ...goodSkill, name: '../evil' }).length > 0 && /## Evidence & Provenance/.test(buildSkillMarkdown(goodSkill)));
const goodDemigod = { god: 'apollo', agent: 'web-fact-checker', title: 'Web Fact Checker', task: 'Verify claims', prompt: '# Role\n## Identity\nChecks claims against the web and cites sources.\n\n## Specialty\nFact checking with websearch.\n\n## Quality Gates\n- Every claim cites an https source.\n- No invented APIs or versions; verify against evidence.', provenance: 'https://example.org/docs', evidence: ['https://example.org/source'] };
check('A4: demigod draft requires valid god, kebab agent, Identity + Quality Gates sections, https provenance + evidence',
  validateDemigodDraft(goodDemigod).length === 0 && validateDemigodDraft({ ...goodDemigod, god: 'zeus' }).length > 0
  && validateDemigodDraft({ ...goodDemigod, evidence: [] }).length > 0 && validateDemigodDraft({ ...goodDemigod, prompt: 'no sections' }).length > 0
  && /## Evidence \(websearch-grounded\)/.test(buildDemigodPrompt(goodDemigod)));
const dTool = read('.opencode/olympus/tools/demigod-author.ts');
const sTool = read('.opencode/olympus/tools/skill-author.ts');
check('A5: AI authoring tools require websearch sources (refuse ungrounded skills/demigods)',
  /sources: tool\.schema/.test(dTool) && /Websearch grounding is required/.test(dTool) && /## Evidence \(websearch-grounded\)/.test(dTool)
  && /sources: tool\.schema/.test(sTool) && /Websearch grounding is required/.test(sTool) && /## Evidence \(websearch-grounded\)/.test(sTool));

// Guide / What's new
const wiz = read('src/components/olympus/onboarding-wizard.tsx');
check('G1: guide dialog has a single close X (no duplicate) and uses the open-book icon',
  /showCloseButton=\{false\}/.test(wiz) && /<BookOpen size=\{13\} \/>/.test(wiz) && !/window\.confirm/.test(wiz));
check('G2: BURN uses the themed interactive confirmation dialog (ack checkbox required)',
  /BurnConfirmDialog/.test(wiz) && /BurnConfirmDialog/.test(read('src/components/olympus/settings-dialog.tsx'))
  && /data-burn-confirm/.test(read('src/components/olympus/burn-confirm-dialog.tsx')) && /data-burn-ack/.test(read('src/components/olympus/burn-confirm-dialog.tsx'))
  && /disabled=\{busy \|\| !ack\}/.test(read('src/components/olympus/burn-confirm-dialog.tsx')));

// Settings
const settings = read('src/components/olympus/settings-dialog.tsx');
check('S1: Settings routing presets are clickable ECO/MODERATE/BURN cards with concise non-scrolling summary',
  /data-preset-mode=\{mode\.id\}/.test(settings) && /data-presets-summary/.test(settings) && /applyMode\(mode\.id\)/.test(settings)
  && !/<textarea/.test(settings.slice(settings.indexOf('data-presets-section'), settings.indexOf('data-brain-section'))));
check('S2: selected preset uses the current OLYMPUS theme color (gold ring) and shows a check',
  /selected\s*\?\s*'border-olympus-gold\/70 bg-olympus-gold\/10 text-olympus-gold ring-1 ring-olympus-gold\/35'/.test(settings)
  && /data-selected=\{selected \? 'true' : 'false'\}/.test(settings));
check('S3: presets lock while a campaign runs (campaign-lock hook + disabled + lock tooltip)',
  /useCampaignLock\(open\)/.test(settings) && /disabled=\{lock\.locked \|\| strategyBusy !== null\}/.test(settings)
  && /LOCKED · campaign running/.test(settings) && /Campaign running — pause the campaign/.test(read('src/lib/campaign-lock.ts'))
  && /useCampaignLock\(open && step === 2\)/.test(wiz));
check('S4: activating a mode calls the real strategy endpoint with BURN confirmation',
  /fetch\('\/api\/olympus\/strategy'/.test(settings) && /mode === 'eco' \? 'go-eco' : mode === 'balanced' \? 'go-balanced' : 'go-ultra'/.test(settings)
  && /burnConfirm: true/.test(settings));

// Live model badge with version
check('M1: model display resolves version suffixes (deepseek 1214) and keeps already-versioned ids',
  versionedModelId('opencode-go/deepseek-v4.1-flash').endsWith('deepseek-v4.1-flash-1214')
  && displayModel('opencode-go/deepseek-v4.1-flash') === 'deepseek-v4.1-flash-1214'
  && displayModel('cloudflare-workers-ai/@cf/deepseek-ai/deepseek-v4.1-flash-1017').endsWith('deepseek-v4.1-flash-1017'));
const badge = read('src/components/olympus/project-strategy-badge.tsx');
check('M2: terminal model badge is live (polls + strategy events), uses displayModels and no longer truncates the version',
  /displayModels/.test(badge) && /setInterval/.test(badge) && /olympus:strategy-changed/.test(badge)
  && /data-model-live/.test(badge) && !/max-w-\[150px\]/.test(badge) && /whitespace-nowrap/.test(badge)
  && /displayModels: displayModelMap/.test(read('src/app/api/olympus/strategy/route.ts')));
const term = read('src/components/olympus/interactive-terminal.tsx');
check('M3: terminal removed project/global autonomy controls and sends only the global unattended flag',
  !/AutonomyControls/.test(term) && !/projectSlug \? \{ project: projectSlug \}/.test(term) && /unattended: unattendedEnabled\(\)/.test(term));

console.log(failures ? `\nv0201-features: ${failures} failure(s)` : '\nv0201-features: all checks passed');
process.exit(failures ? 1 : 0);
