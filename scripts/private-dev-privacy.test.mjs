#!/usr/bin/env node
/**
 * private-dev-privacy.test.mjs — v0.1.59: private self-development stays private.
 *
 * The owner's private self-development workspace (vault Mission contexts,
 * plans, benchmarks, backups, machine paths) must never leak into the public
 * surfaces: landing, living guide, READMEs, root docs and public manifests.
 * Public copy may describe the roadmap in neutral product language only.
 *
 * Checks:
 *   P1  public surfaces carry no private paths, context/plan ids or backups
 *   P2  public surfaces never mention self-development / auto-desenvolvimento
 *   P3  private local artifacts stay git-ignored (project.md, docs/* private)
 *   P4  the tracked repository carries no private vault/backup absolute paths
 *
 * Run: npx tsx scripts/private-dev-privacy.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  -- ${detail}`}`);
  if (!ok) failures++;
}
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const publicFiles = [
  ...['README.md', 'README.pt-BR.md', 'README.es.md', 'README.fr.md', 'README.de.md', 'README.ja.md', 'README.zh.md', 'README.ar.md', 'README.ko.md', 'CHANGELOG.md', 'ROADMAP.md', 'AGENTS.md', 'CONTRIBUTING.md', 'SECURITY.md', 'CREDITS.md'].map((f) => path.join(ROOT, f)),
  ...walk(path.join(ROOT, 'landing')),
  ...walk(path.join(ROOT, 'public')).filter((f) => /\.(json|txt|webmanifest|svg)$/.test(f)),
  path.join(ROOT, 'docs/guide.html'),
  path.join(ROOT, 'docs/guide.manifest.json'),
  path.join(ROOT, 'docs/PORTFOLIO-SECURITY.md'),
  path.join(ROOT, 'docs/HYGIENE.md'),
  ...walk(path.join(ROOT, 'docs/quickstart')),
].filter((f) => fs.existsSync(f));

const PRIVATE_PATTERNS = [
  /OLYMPUS-BACKUP/i,
  /mission-pre-selfdev/i,
  /\/home\/texugo/,
  /ctx_\d{14}_[a-f0-9]{8}/,
  /PLAN-v\d+\.\d+\.\d+/,
  /07_Reviews\/mission\/(?:contexts|plans|benchmarks|context|capsules)/i,
];
const SELFDEV_PATTERNS = [
  /self[- ]development/i,
  /auto[- ]?desenvolvimento/i,
  /autodesenvolvimento/i,
  /\bselfdev\b/i,
  /OLYMPUS developing itself/i,
];

const privateHits = [];
const selfdevHits = [];
for (const file of publicFiles) {
  const rel = path.relative(ROOT, file);
  const text = fs.readFileSync(file, 'utf-8');
  for (const re of PRIVATE_PATTERNS) {
    if (re.test(text)) privateHits.push(`${rel} (${re.source})`);
  }
  for (const re of SELFDEV_PATTERNS) {
    if (re.test(text)) selfdevHits.push(`${rel} (${re.source})`);
  }
}
check('P1: public surfaces carry no private paths, context/plan ids or backups', privateHits.length === 0, privateHits.slice(0, 6).join(', '));
check('P2: public surfaces never mention self-development', selfdevHits.length === 0, selfdevHits.slice(0, 6).join(', '));

function gitIgnored(rel) {
  try { execFileSync('git', ['check-ignore', '-q', rel], { cwd: ROOT, stdio: 'ignore' }); return true; } catch { return false; }
}
// Only existing local artifacts matter: a clean export has none of them.
const localArtifacts = ['project.md', 'docs/plans/example.md', 'docs/registers/example.md', 'BENCH-AIME.md', 'BUILD-AND-PUBLISH.md']
  .filter((f) => fs.existsSync(path.join(ROOT, f)));
const notIgnored = localArtifacts.filter((f) => !gitIgnored(f));
check('P3: private local artifacts stay git-ignored', notIgnored.length === 0, notIgnored.join(', '));

let trackedHits = [];
try {
  const out = execFileSync('git', ['grep', '-l', '-E', 'OLYMPUS-BACKUP|mission-pre-selfdev|/home/texugo|ctx_[0-9]{14}_[a-f0-9]{8}', '--', '.', ':(exclude)scripts/private-dev-privacy.test.mjs'], { cwd: ROOT, encoding: 'utf-8' });
  trackedHits = out.split('\n').filter(Boolean);
} catch { /* git grep exits 1 when nothing matches */ }
check('P4: the tracked repository carries no private vault/backup paths or ids', trackedHits.length === 0, trackedHits.slice(0, 6).join(', '));

console.log(failures ? `\nprivate-dev-privacy: ${failures} failure(s)` : '\nprivate-dev-privacy: all checks passed');
process.exit(failures ? 1 : 0);
