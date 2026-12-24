#!/usr/bin/env node
/**
 * check-repo-privacy.mjs — v0.0.31 (hygiene guard).
 *
 * The maintainer's planning, research and audit notes are local-only. This
 * guard fails CI if any private path is tracked or if .gitignore stops
 * covering the three private roots. Secrets patterns are checked too.
 *
 * Run: node scripts/check-repo-privacy.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, readlinkSync } from 'node:fs';
import { privacyContentLabels, stripDetectorBlock } from './lib/privacy-scan.mjs';

const PRIVATE = [
  [/^reports\//, 'reports/'],
  [/^research\//, 'research/'],
  [/(^|\/)\.env$/, '.env'],
  [/(^|\/)\.env\.(local|production|development)$/, '.env.local'],
  [/\.(pem|key)$/, 'private key'],
  [/(^|\/)api-configs\.json$/, 'api-configs.json'],
  [/(^|\/)\.olympus\//, '.olympus/'],
  // v0.0.31 golden rule: release notes live in the GitHub Release (tag), not
  // in the repository root. Keeping them here duplicated the release body.
  [/^release-notes-.*\.md$/, 'release notes belong to the tag release'],
];

// v0.1.41 (F0): the living guide is the only public surface under docs/.
// Everything else under docs/ stays private planning material.
const PUBLIC_DOCS = new Set([
  'docs/guide.html',
  'docs/guide.manifest.json',
  'docs/header.svg',
  'docs/vercel.json',
  // v0.1.48 — the portfolio security baseline is a public gate doc (moved
  // here from the root by the merged security baseline).
  'docs/PORTFOLIO-SECURITY.md',
  'docs/HYGIENE.md',
  // v0.2.4 — the README links these quickstart translations; they were
  // previously swallowed by the docs/* ignore rule and missing from clones.
  'docs/quickstart/README.md',
  'docs/quickstart/pt-BR.md',
  'docs/quickstart/es.md',
  // v0.2.13 — owner benchmark manual referenced by the living guide data.
  'docs/OWNER-BENCHMARKS.md',
]);

const GUIDE_CONTENT_RULES = [
  [/texugo(?!7badger)/i, 'maintainer username'],
  [/OLYMPUS-VAULT/, 'private vault path'],
  [/api-configs\.json/, 'private API config'],
];

const PUBLIC_CONTENT_FILES = new Set([
  'AGENTS.md',
  'CHANGELOG.md',
  'ROADMAP.md',
  'README.md',
  'README.ar.md',
  'README.de.md',
  'README.es.md',
  'README.fr.md',
  'README.ja.md',
  'README.pt-BR.md',
  'README.zh.md',
  'public/patch-notes.json',
  'public/releases.json',
  'public/stable.json',
  'docs/quickstart/README.md',
  'docs/quickstart/pt-BR.md',
  'docs/quickstart/es.md',
  'docs/OWNER-BENCHMARKS.md',
]);

// Personal denylist terms live only in an ignored local file, never in public
// scanner source. An explicitly configured but unreadable file fails closed.
const termsFile = process.env.OLYMPUS_PRIVACY_TERMS_FILE || '.olympus/sessions/privacy-terms.json';
let privateTerms = [];
if (existsSync(termsFile)) {
  try {
    privateTerms = JSON.parse(readFileSync(termsFile, 'utf-8'));
    if (!Array.isArray(privateTerms) || privateTerms.length > 1000 ||
        privateTerms.some((term) => typeof term !== 'string' || !term.trim() || term.length > 200)) {
      throw new Error('invalid');
    }
  } catch {
    console.error('repo-privacy: invalid local private terms file');
    process.exit(1);
  }
} else if (process.env.OLYMPUS_PRIVACY_TERMS_FILE) {
  console.error('repo-privacy: configured local private terms file is unavailable');
  process.exit(1);
}

// Include untracked, non-ignored candidates: the scanner runs before staging.
const candidates = [...new Set(execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { encoding: 'utf-8' })
  .split('\0').filter(Boolean))];
const files = candidates.filter((file) => !privateTerms.some((term) => file.toLowerCase().includes(term.toLowerCase())));

const hits = [];
if (files.length !== candidates.length) hits.push('private project name in a candidate path (path omitted)');
for (const f of files) {
  if (f.startsWith('docs/')) {
    if (!PUBLIC_DOCS.has(f)) hits.push(`${f} (only the allowlisted public docs may be public)`);
    continue;
  }
  for (const [re, label] of PRIVATE) {
    if (re.test(f)) { hits.push(`${f} (${label})`); break; }
  }
}

if (PUBLIC_DOCS.has('docs/guide.html') && existsSync('docs/guide.html')) {
  const guide = stripDetectorBlock(readFileSync('docs/guide.html', 'utf-8'));
  for (const label of privacyContentLabels(guide, privateTerms)) {
    hits.push(`docs/guide.html (content: ${label})`);
  }
  for (const [re, label] of GUIDE_CONTENT_RULES) {
    if (re.test(guide)) hits.push(`docs/guide.html (content: ${label})`);
  }
}

for (const file of PUBLIC_CONTENT_FILES) {
  if (!files.includes(file) || !existsSync(file)) continue;
  const text = readFileSync(file, 'utf-8');
  for (const label of privacyContentLabels(text, privateTerms)) {
    hits.push(`${file} (content: ${label})`);
  }
}

// Scan public source as well as documentation for user-supplied private
// terms. Do not print the matched terms or scan ignored private workspaces.
if (privateTerms.length > 0) {
  const textFile = /\.(?:[cm]?js|jsx|ts|tsx|md|jsonc?|html?|svg|ya?ml|txt|sh|py|css|toml|xml)$/i;
  for (const file of files) {
    if (!textFile.test(file)) continue;
    try {
      const stat = lstatSync(file);
      if (stat.isSymbolicLink()) {
        if (privacyContentLabels(readlinkSync(file), privateTerms).includes('private project name')) {
          hits.push(`${file} (content: private project name)`);
        }
        continue;
      }
      if (!stat.isFile()) continue;
      if (stat.size > 32 * 1024 * 1024) {
        hits.push(`${file} (content: too large for private-term scan)`);
        continue;
      }
      if (privacyContentLabels(readFileSync(file, 'utf-8'), privateTerms).includes('private project name')) {
        hits.push(`${file} (content: private project name)`);
      }
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      hits.push(`${file} (content: could not scan)`);
    }
  }
}

const gitignore = readFileSync('.gitignore', 'utf-8');
const missing = ['docs/', 'reports/', 'research/'].filter((d) => {
  const re = new RegExp(`^${d.replace('/', '\\/')}`, 'm');
  return !re.test(gitignore);
});

if (hits.length) {
  console.error('repo-privacy: private paths or content were detected in public candidates:');
  for (const h of hits) console.error('  -', h);
  process.exit(1);
}
if (missing.length) {
  console.error(`repo-privacy: .gitignore is missing: ${missing.join(', ')}`);
  process.exit(1);
}
console.log(`repo-privacy: clean (${files.length} tracked or untracked candidates, private roots ignored)`);
