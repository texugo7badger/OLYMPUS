#!/usr/bin/env node
/**
 * push-release-dry.mjs — v0.1.23: the push workflow, without the push.
 *
 * Verifies branch, clean tree, version coherence, docs/i18n gates, README
 * languages + SVG buttons, tag absence and the release-notes file, then
 * prints the exact push/release commands. It NEVER commits, tags, pushes or
 * creates a release, and it never force-pushes.
 *
 * Usage:
 *   npm run push:dry
 *   node scripts/push-release-dry.mjs --branch main --notes /tmp/notes.md
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const allowDirty = args.includes('--allow-dirty');
const branchWanted = flag('branch', 'main');
const notes = flag('notes', null);

const fail = [];
const warn = [];
const ok = [];
const check = (name, cond, detail = '') => {
  if (cond) ok.push(name);
  else fail.push(`${name}${detail ? ` — ${detail}` : ''}`);
};
const git = (a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf-8' }).trim();

const version = fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf-8').trim();
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8'));
const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']);
const status = git(['status', '--porcelain']);
const tag = `v${version}`;
const tagExists = git(['tag', '-l', tag]) === tag;

check('VERSION matches package.json', pkg.version === version, `VERSION=${version} package=${pkg.version}`);
check(`branch is ${branchWanted}`, branch === branchWanted, `current=${branch}`);
check('working tree is clean', !status || allowDirty, status ? `${status.split('\n').length} path(s) dirty (use --allow-dirty only for a dry run)` : '');
check(`tag ${tag} does not exist`, !tagExists, 'tag already exists — bump VERSION or delete the tag deliberately');

for (const code of ['pt-BR', 'es', 'fr', 'de', 'ja', 'zh', 'ar', 'ko']) {
  check(`README.${code}.md exists`, fs.existsSync(path.join(ROOT, `README.${code}.md`)));
  check(`lang-${code}.svg exists`, fs.existsSync(path.join(ROOT, 'public', 'diagrams', `lang-${code}.svg`)));
}
const readmeCodes = ['en', 'pt-BR', 'es', 'fr', 'de', 'ja', 'zh', 'ar', 'ko'];
const referencedDiagrams = new Set();
for (const code of readmeCodes) {
  const readmeFile = code === 'en' ? 'README.md' : `README.${code}.md`;
  const markdown = fs.readFileSync(path.join(ROOT, readmeFile), 'utf-8');
  for (const match of markdown.matchAll(/public\/diagrams\/((?:screens|guide|core-flow)-[A-Za-z-]+\.svg)/g)) {
    referencedDiagrams.add(match[1]);
  }
}
for (const name of [...referencedDiagrams].sort()) {
  const file = path.join(ROOT, 'public', 'diagrams', name);
  const body = fs.existsSync(file) ? fs.readFileSync(file, 'utf-8') : '';
  check(`${name} is stamped v${version}`, body.includes(`v${version}`), 'missing or stale referenced diagram');
}
check('economy-flow.svg exists', fs.existsSync(path.join(ROOT, 'public', 'diagrams', 'economy-flow.svg')));
if (notes) check('release notes file exists', fs.existsSync(notes), notes);

function run(name, cmd, cmdArgs) {
  try {
    execFileSync(cmd, cmdArgs, { cwd: ROOT, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120_000 });
    ok.push(name);
  } catch (e) {
    fail.push(`${name} — ${String(e.stderr || e.stdout || e.message).slice(0, 400)}`);
  }
}
run('docs:check', 'node', ['scripts/docs-check.mjs']);
run('i18n:audit', 'npm', ['run', 'i18n:audit']);

const language = (() => {
  try { return JSON.parse(fs.readFileSync(path.join(os.homedir(), '.olympus', 'language.json'), 'utf-8'))?.language ?? 'en'; }
  catch { return process.env.OLYMPUS_LANGUAGE || 'en'; }
})();
const DRY = {
  en: 'DRY RUN — nothing was committed, tagged, pushed or released.',
  'pt-BR': 'SIMULAÇÃO — nada foi commitado, etiquetado, enviado ou publicado.',
  es: 'SIMULACIÓN — no se hizo commit, etiqueta, push ni release.',
  fr: 'SIMULATION — aucun commit, tag, push ni release.',
  de: 'PROBELAUF — nichts committet, getaggt, gepusht oder veröffentlicht.',
  ja: 'ドライラン — commit・tag・push・release は行っていません。',
  zh: '试运行——没有提交、打标签、推送或发布。',
  ar: 'تشغيل تجريبي — لم يتم أي commit أو وسم أو دفع أو نشر.',
  ko: '드라이 런 — 커밋, 태그, 푸시, 릴리스는 수행되지 않았습니다.',
};

console.log(`\nOLYMPUS push dry-run — ${tag} · branch ${branch}`);
for (const o of ok) console.log(`  PASS  ${o}`);
for (const w of warn) console.log(`  WARN  ${w}`);
for (const f of fail) console.log(`  FAIL  ${f}`);
console.log('\nPlanned commands (NOT executed):');
console.log(`  git add -A && git commit -m "release: ${tag}"`);
console.log(`  git tag ${tag}`);
console.log(`  git push origin ${branchWanted}`);
console.log(`  git push origin ${tag}`);
console.log(`  gh release create ${tag} --title "OLYMPUS ${tag}"${notes ? ` --notes-file ${notes}` : ''}`);
console.log('\nRules: no force push; no push without a green dry-run; the release body is the tag notes.');
console.log(`\n${DRY[language] ?? DRY.en}\n`);

process.exit(fail.length === 0 ? 0 : 1);
