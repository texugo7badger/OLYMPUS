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
import { existsSync, readFileSync } from 'node:fs';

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
]);

const GUIDE_CONTENT_RULES = [
  [/texugo(?!7badger)/i, 'maintainer username'],
  [/OLYMPUS-VAULT/, 'private vault path'],
  [/\/home\/texugo\b/, 'maintainer host path'],
  [/api-configs\.json/, 'private API config'],
  [/\b(sk-[A-Za-z0-9_-]{12,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{12,}|AIza[0-9A-Za-z_-]{20,})\b/, 'credential-shaped string'],
  [/\b(subalchemy|mirante)\b/i, 'private project name'],
];


const files = execFileSync('git', ['ls-files'], { encoding: 'utf-8' })
  .split('\n')
  .map((f) => f.trim())
  .filter(Boolean);

const hits = [];
for (const f of files) {
  if (f.startsWith('docs/')) {
    if (!PUBLIC_DOCS.has(f)) hits.push(`${f} (only guide.html, guide.manifest.json, header.svg, vercel.json and PORTFOLIO-SECURITY.md may be public)`);
    continue;
  }
  for (const [re, label] of PRIVATE) {
    if (re.test(f)) { hits.push(`${f} (${label})`); break; }
  }
}

// The published guide carries no private corpus. Scan its bytes, not just its
// path: a pasted path, username or credential would be a release defect. The
// detector catalogue is intentionally full of illustrative patterns/examples
// (it is the scanner's own regex list), so mask `det:[...]` before scanning.
function stripDetectorBlock(html) {
  // DTA is serialized JSON-like data, so its property is `"det":[`, not
  // `det:[`. Match both forms and whitespace without scanning prose above it.
  const dataStart = html.indexOf('var DTA=');
  if (dataStart < 0) return html;
  const key = /(?:"det"|det)\s*:\s*\[/g;
  key.lastIndex = dataStart;
  const match = key.exec(html);
  if (!match) return html;
  const open = key.lastIndex - 1;
  let depth = 0;
  let quote = null;
  let escaped = false;
  for (let i = open; i < html.length; i++) {
    const ch = html[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
    if (ch === '[') depth++;
    else if (ch === ']') {
      depth--;
      if (depth === 0) return html.slice(0, open) + '[]' + html.slice(i + 1);
    }
  }
  return html;
}

if (PUBLIC_DOCS.has('docs/guide.html') && existsSync('docs/guide.html')) {
  const guide = stripDetectorBlock(readFileSync('docs/guide.html', 'utf-8'));
  for (const [re, label] of GUIDE_CONTENT_RULES) {
    if (re.test(guide)) hits.push(`docs/guide.html (content: ${label})`);
  }
}

const gitignore = readFileSync('.gitignore', 'utf-8');
const missing = ['docs/', 'reports/', 'research/'].filter((d) => {
  const re = new RegExp(`^${d.replace('/', '\\/')}`, 'm');
  return !re.test(gitignore);
});

if (hits.length) {
  console.error('repo-privacy: private paths are tracked — remove them with `git rm -r --cached <path>`:');
  for (const h of hits) console.error('  -', h);
  process.exit(1);
}
if (missing.length) {
  console.error(`repo-privacy: .gitignore is missing: ${missing.join(', ')}`);
  process.exit(1);
}
console.log(`repo-privacy: clean (${files.length} tracked files, private roots ignored)`);
