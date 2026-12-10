#!/usr/bin/env node
/**
 * preview-contract.test.mjs — v0.1.40 fix.
 *
 * Proves the runtime resolver that replaced the always-`npm run dev` path:
 *   1. a project with `scripts.preview` (7badger) uses the preview, NOT static,
 *      and is marked rebuild;
 *   2. a Bun project (subalchemy) resolves the actual bun binary;
 *   3. a Cargo project (the 7badger Rust target) resolves cargo;
 *   4. a plain HTML lane stays static;
 *   5. an explicit project-note previewCommand wins.
 *
 * Run: npx tsx scripts/preview-contract.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-preview-'));
let failures = 0;
function expect(name, cond, detail) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' — ' + String(detail).slice(0, 300)}`);
  if (!cond) failures++;
}
function project(name, files) {
  const dir = path.join(TMP, name);
  fs.mkdirSync(dir, { recursive: true });
  for (const [file, body] of Object.entries(files)) fs.writeFileSync(path.join(dir, file), body);
  return dir;
}

async function main() {
  const { resolvePreviewContract } = await import('../src/lib/dev-server-manager.ts');

  const eleventy = project('eleventy', {
    'package.json': JSON.stringify({ scripts: { preview: 'bash scripts/preview.sh', dev: 'eleventy --serve' }, devDependencies: { '@11ty/eleventy': '^3' } }),
    'index.html': '<!doctype html>',
  });
  const e = resolvePreviewContract(eleventy);
  expect('scripts.preview wins over the static index.html', e.kind === 'command' && e.mode === 'npm-preview', JSON.stringify(e));
  expect('the preview contract is a rebuild lane', e.rebuild === true, JSON.stringify(e));
  expect('the command is npm run preview', e.args.join(' ') === 'run preview', JSON.stringify(e));

  const bun = project('bun', {
    'package.json': JSON.stringify({ packageManager: 'bun@1.4.5', scripts: { dev: 'bun --watch src/index.ts' } }),
    'bun.lock': '',
  });
  const b = resolvePreviewContract(bun);
  expect('a Bun project resolves bun run dev', b.mode === 'bun-dev' && /bun$/.test(b.bin), JSON.stringify(b));

  const cargo = project('cargo', { 'Cargo.toml': '[package]\nname="x"\nversion="0.1.0"\n' });
  const c = resolvePreviewContract(cargo);
  expect('a Cargo project resolves cargo run', c.mode === 'cargo' && /cargo$/.test(c.bin), JSON.stringify(c));

  const staticLane = project('static', { 'index.html': '<!doctype html>' });
  const s = resolvePreviewContract(staticLane);
  expect('a plain HTML lane stays static', s.kind === 'static' && s.mode === 'static', JSON.stringify(s));

  const note = resolvePreviewContract(eleventy, { previewCommand: 'node custom.mjs', previewRebuild: false });
  expect('an explicit note previewCommand wins', note.mode === 'shell' && note.command === 'node custom.mjs', JSON.stringify(note));
  expect('note previewRebuild=false is honored', note.rebuild === false, JSON.stringify(note));

  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* best effort */ }
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILURE(S)`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => { console.error(err); process.exit(1); });
