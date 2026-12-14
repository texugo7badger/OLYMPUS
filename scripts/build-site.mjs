#!/usr/bin/env node
/**
 * build-site.mjs — v0.1.41: the public static site (landing + mission).
 *
 * One host: olympus.7badger.com
 *   /          landing (landing/index.html)
 *   /mission/  the living guide (docs/guide.html)
 *
 * Vercel runs this from the repository root:
 *   installCommand: echo 'no install'
 *   buildCommand:   node scripts/build-site.mjs
 *   outputDirectory: dist-site
 *
 * The guide is copied, never rewritten: docs/guide.html stays the single
 * source and its manifest hash is verified by docs:check.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { cpSync, mkdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const out = path.join(root, 'dist-site');
const copy = (from, to) => {
  const src = path.join(root, from);
  const dst = path.join(out, to);
  mkdirSync(path.dirname(dst), { recursive: true });
  cpSync(src, dst);
  return statSync(src).size;
};

rmSync(out, { recursive: true, force: true });
const sizes = [
  copy('landing/index.html', 'index.html'),
  copy('docs/guide.html', 'mission/index.html'),
  copy('docs/header.svg', 'mission/header.svg'),
  copy('docs/guide.manifest.json', 'mission/guide.manifest.json'),
];
console.log(`build-site: dist-site ready — landing + ${Math.round(sizes[1] / 1024)} KB mission`);
