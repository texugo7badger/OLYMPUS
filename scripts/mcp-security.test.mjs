#!/usr/bin/env node
/**
 * mcp-security.test.mjs — v0.1.46.
 * GitHub MCP and filesystem MCP are pinned, env-token-only and sandboxed;
 * clean install remains 0 MCP while filesystem is baseline and GitHub is
 * planner-scoped.
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASELINE_MCPS, PLANNER_MCPS } from '../src/lib/mcp-run-manifest.ts';
import { CURATED_MCP_SERVERS } from '../src/lib/mcp-registry.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let failures = 0;
const expect = (name, cond, detail) => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' — ' + String(detail).slice(0, 240)}`);
  if (!cond) failures++;
};
const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, '.mcp.json'), 'utf8'));
const runtime = JSON.parse(fs.readFileSync(path.join(ROOT, 'opencode.json'), 'utf8'));
const clean = JSON.parse(fs.readFileSync(path.join(ROOT, 'builds', 'clean.json'), 'utf8'));
const gh = catalog.mcpServers?.github || catalog.github;
const fsCatalog = catalog.mcpServers?.filesystem || catalog.filesystem;
const ghRuntime = runtime.mcp?.github;
const fsRuntime = runtime.mcp?.filesystem;
const secretRe = /(ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{12,})/;

expect('M-1: GitHub MCP catalog entry exists and is pinned to a version',
  Boolean(gh) && gh.args.some((a) => /@modelcontextprotocol\/server-github@\d/.test(a)), JSON.stringify(gh));
expect('M-2: GitHub token is an env placeholder only, never a literal secret',
  gh?.env?.GITHUB_PERSONAL_ACCESS_TOKEN === '${GITHUB_PERSONAL_ACCESS_TOKEN}'
  && !secretRe.test(fs.readFileSync(path.join(ROOT, '.mcp.json'), 'utf8')), JSON.stringify(gh?.env));
expect('M-3: GitHub runtime uses the OpenCode v2 shape and env reference',
  Array.isArray(ghRuntime?.command) && ghRuntime?.environment?.GITHUB_PERSONAL_ACCESS_TOKEN === '{env:GITHUB_PERSONAL_ACCESS_TOKEN}',
  JSON.stringify(ghRuntime));
expect('M-4: filesystem MCP is rooted at the project sandbox (.), not HOME or /',
  Boolean(fsCatalog) && fsCatalog.args[fsCatalog.args.length - 1] === '.'
  && fsRuntime?.command?.[fsRuntime.command.length - 1] === '.', JSON.stringify(fsCatalog?.args));
expect('M-5: filesystem is baseline + curated; GitHub is planner-scoped',
  BASELINE_MCPS.includes('filesystem') && CURATED_MCP_SERVERS.includes('filesystem')
  && PLANNER_MCPS.includes('github') && !BASELINE_MCPS.includes('github'), JSON.stringify({ BASELINE_MCPS, PLANNER_MCPS }));
expect('M-6: clean install keeps zero MCP (catalog-only opt-in)', Array.isArray(clean.mcp?.enabled) && clean.mcp.enabled.length === 0, JSON.stringify(clean.mcp));
expect('M-7: no literal secret in opencode.json MCP blocks',
  !secretRe.test(JSON.stringify({ github: ghRuntime, filesystem: fsRuntime })), 'secret-like literal found');

if (failures > 0) { console.error(`\nmcp-security: ${failures} FAIL`); process.exit(1); }
console.log('\nmcp-security: all assertions passed');
