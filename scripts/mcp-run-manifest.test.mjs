#!/usr/bin/env node
/**
 * mcp-run-manifest.test.mjs — v0.0.30 (#B3).
 *
 * The AIME lane spawned 16 MCP servers / 107 tools for every hop while the
 * plan declared four. This suite pins the campaign manifest: baseline +
 * declared, broken servers excluded, git only in a git lane, and the lane
 * config filtered to exactly that set.
 *
 * Run: npx tsx scripts/mcp-run-manifest.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import {
  applyRunManifestFile,
  applyRunManifestToConfig,
  buildHopMcpManifest,
  buildRoleMcpManifest,
  buildRunMcpManifest,
  isDesignHop,
  MAX_HOP_MCPS,
} from '../src/lib/mcp-run-manifest.ts';

let passed = 0;
function ok(name, fn) {
  try { fn(); console.log('PASS ', name); passed++; }
  catch (e) { console.log('FAIL ', name, '—', e?.message || e); process.exitCode = 1; }
}

const plan = { hops: [{ mcp: 'playwright' }, { mcp: 'context7' }, { mcp: null }, { mcp: 'tamp' }] };

ok('manifest = baseline + declared, broken excluded', () => {
  const m = buildRunMcpManifest(plan);
  assert.ok(m.includes('filesystem'));
  assert.ok(m.includes('playwright'));
  assert.ok(m.includes('context7'));
  assert.ok(!m.includes('tamp'));
  assert.ok(!m.includes('git'));
});

ok('campaign fallback preserves every explicitly declared MCP array entry', () => {
  const manifest = buildRunMcpManifest({
    hops: [
      { mcp: 'github', mcps: ['olympus-guide', 'postgres', 'github'] },
      { mcps: ['tamp', 'playwright'] },
    ],
  });
  assert.ok(manifest.includes('olympus-guide'));
  assert.ok(manifest.includes('postgres'));
  assert.ok(manifest.includes('playwright'));
  assert.ok(!manifest.includes('tamp'));
  assert.equal(manifest.filter((name) => name === 'github').length, 1);
});

ok('git joins only when the lane is a git repo', () => {
  const lane = mkdtempSync(join(tmpdir(), 'olympus-manifest-git-'));
  try {
    mkdirSync(join(lane, '.git'), { recursive: true });
    assert.ok(buildRunMcpManifest(plan, lane).includes('git'));
  } finally { rmSync(lane, { recursive: true, force: true }); }
});

ok('v0.0.91: a design hop gets Nakkas + Playwright even without hop.mcp', () => {
  const m = buildHopMcpManifest({ id: 'design-review-frontdoor', god: 'athena', prompt: 'review the landing' });
  assert.ok(m.includes('nakkas'));
  assert.ok(m.includes('playwright'));
  assert.ok(m.includes('filesystem'));
  assert.ok(!m.includes('tamp'));
});

ok('v0.0.91: a data hop does NOT carry the design fleet', () => {
  const m = buildHopMcpManifest({ id: 'schema-migration', god: 'persephone', prompt: 'add the clip table' });
  assert.ok(!m.includes('nakkas'));
  assert.ok(!m.includes('playwright'));
  assert.ok(m.includes('filesystem'));
});

ok('v0.0.91: a design skill also selects the design kit', () => {
  assert.equal(isDesignHop({ id: 'polish', god: 'hephaestus', skills: ['impeccable'] }), true);
  assert.equal(isDesignHop({ id: 'api-route', god: 'hephaestus', skills: ['api-design'] }), false);
});

ok('v0.1.38: the planner profile keeps GitHub and adds Brave for research', () => {
  const m = buildHopMcpManifest({ id: 'plan-release', god: 'apollo', prompt: 'plan the next release; compare the latest docs' });
  assert.ok(m.includes('github'));
  assert.ok(m.includes('brave-search'));
  assert.ok(!m.includes('playwright'));
  assert.ok(!m.includes('nakkas'));
});

ok('v0.1.38: a local planner hop does not pay for Brave', () => {
  const m = buildHopMcpManifest({ id: 'plan-local', god: 'apollo', prompt: 'plan the migration inside this repo' });
  assert.ok(m.includes('github'));
  assert.ok(!m.includes('brave-search'));
});

ok('v0.1.38: QA gets Playwright, not Nakkas', () => {
  const m = buildHopMcpManifest({ id: 'e2e-login', god: 'dionysus', prompt: 'run the e2e suite' });
  assert.ok(m.includes('playwright'));
  assert.ok(!m.includes('nakkas'));
});

ok('v0.1.38: the hop manifest never exceeds the cap', () => {
  const m = buildHopMcpManifest({
    id: 'design-everything', god: 'athena', prompt: 'design the landing',
    mcp: 'postgres', mcps: ['docker', 'kubernetes', 'grafana'],
  });
  assert.ok(m.length <= MAX_HOP_MCPS, `got ${m.length}`);
});

ok('v0.1.38: buildRoleMcpManifest is the named profile entry point', () => {
  const hop = { id: 'architect', god: 'apollo', prompt: 'architect the plan' };
  assert.deepEqual(buildRoleMcpManifest(hop), buildHopMcpManifest(hop));
});

ok('v0.0.91: the hop manifest still honors an explicit mcp', () => {
  const m = buildHopMcpManifest({ id: 'build-api', god: 'hephaestus', mcp: 'postgres' });
  assert.ok(m.includes('postgres'));
  assert.ok(!m.includes('nakkas'));
});

ok('a manifest cannot enable a server disabled by its owner', () => {
  const cfg = { mcp: {
    filesystem: { enabled: true },
    playwright: { enabled: false },
  } };
  const r = applyRunManifestToConfig(cfg, ['filesystem', 'playwright']);
  assert.deepEqual(r.enabled, ['filesystem']);
  assert.equal(cfg.mcp.playwright.enabled, false);
});

ok('a server filtered from one hop can return in the next when approved', () => {
  const policy = { mcp: {
    filesystem: { enabled: true },
    playwright: { enabled: true },
    privateServer: { enabled: false },
  } };
  const cfg = JSON.parse(JSON.stringify(policy));
  applyRunManifestToConfig(cfg, ['filesystem'], policy);
  assert.equal(cfg.mcp.playwright.enabled, false);
  applyRunManifestToConfig(cfg, ['filesystem', 'playwright', 'privateServer'], policy);
  assert.equal(cfg.mcp.playwright.enabled, true);
  assert.equal(cfg.mcp.privateServer.enabled, false);
});

ok('native OpenCode v2 server map honors disabled and retains timeout settings', () => {
  const policy = { mcp: {
    timeout: { startup: 12345 },
    servers: {
      filesystem: { type: 'local', command: ['fixture'], disabled: false },
      playwright: { type: 'local', command: ['fixture'], disabled: true },
      github: { type: 'remote', url: 'https://example.test/mcp' },
    },
  } };
  const cfg = JSON.parse(JSON.stringify(policy));
  applyRunManifestToConfig(cfg, ['filesystem'], policy);
  assert.equal(cfg.mcp.servers.github.disabled, true);
  const r = applyRunManifestToConfig(cfg, ['filesystem', 'playwright', 'github'], policy);
  assert.deepEqual(r.enabled.sort(), ['filesystem', 'github']);
  assert.equal(cfg.mcp.servers.playwright.disabled, true);
  assert.equal(cfg.mcp.servers.github.disabled, false);
  assert.equal(cfg.mcp.servers.filesystem.enabled, undefined);
  assert.deepEqual(cfg.mcp.timeout, { startup: 12345 });
});

ok('a manually supplied manifest cannot enable a known-broken server', () => {
  const cfg = { mcp: { tamp: { enabled: true }, filesystem: { enabled: true } } };
  const r = applyRunManifestToConfig(cfg, ['tamp', 'filesystem']);
  assert.equal(cfg.mcp.tamp.enabled, false);
  assert.deepEqual(r.enabled, ['filesystem']);
});

ok('special property names cannot evade manifest filtering', () => {
  const cfg = JSON.parse('{"mcp":{"__proto__":{"enabled":true},"filesystem":{"enabled":true}}}');
  applyRunManifestToConfig(cfg, ['filesystem']);
  assert.equal(cfg.mcp.__proto__.enabled, false);
});

ok('apply toggles only existing entries authorized by the owner', () => {
  const cfg = { mcp: {
    filesystem: { enabled: false },
    playwright: { enabled: false },
    tamp: { enabled: true },
    serena: { enabled: true },
    postgres: { enabled: true },
  } };
  const policy = { mcp: {
    filesystem: { enabled: true },
    playwright: { enabled: true },
    tamp: { enabled: true },
    serena: { enabled: true },
    postgres: { enabled: true },
  } };
  const r = applyRunManifestToConfig(cfg, ['filesystem', 'playwright', 'context7'], policy);
  assert.deepEqual(r.enabled.sort(), ['filesystem', 'playwright']);
  assert.equal(cfg.mcp.filesystem.enabled, true);
  assert.equal(cfg.mcp.playwright.enabled, true);
  assert.equal(cfg.mcp.tamp.enabled, false);
  assert.equal(cfg.mcp.serena.enabled, false);
  assert.equal(cfg.mcp.postgres.enabled, false);
  assert.equal(cfg.mcp.context7, undefined);
});

const lane = mkdtempSync(join(tmpdir(), 'olympus-manifest-'));
try {
  const policyPath = join(lane, 'owner-policy.json');
  writeFileSync(policyPath, JSON.stringify({ mcp: {
    filesystem: { enabled: true },
    playwright: { enabled: true },
    tamp: { enabled: true },
  } }));
  writeFileSync(join(lane, 'opencode.json'), JSON.stringify({ mcp: {
    filesystem: { enabled: true },
    playwright: { enabled: false },
    tamp: { enabled: true },
  } }, null, 2), 'utf-8');

  ok('applyRunManifestFile writes the filtered lane config', () => {
    const r = applyRunManifestFile(lane, ['filesystem', 'playwright'], { policyPath });
    assert.equal(r.ok, true);
    assert.equal(r.changed, 2);
    const after = JSON.parse(readFileSync(join(lane, 'opencode.json'), 'utf-8'));
    assert.equal(after.mcp.filesystem.enabled, true);
    assert.equal(after.mcp.playwright.enabled, true);
    assert.equal(after.mcp.tamp.enabled, false);
  });

  ok('a change in the owner policy is enforced on the next hop', () => {
    writeFileSync(policyPath, JSON.stringify({ mcp: {
      filesystem: { enabled: true },
      playwright: { enabled: false },
      tamp: { enabled: true },
    } }));
    const r = applyRunManifestFile(lane, ['filesystem', 'playwright'], { policyPath });
    assert.equal(r.ok, true);
    assert.deepEqual(r.enabled, ['filesystem']);
    assert.equal(JSON.parse(readFileSync(join(lane, 'opencode.json'), 'utf-8')).mcp.playwright.enabled, false);
  });

  ok('the owner configuration itself is never filtered as a lane', () => {
    const before = readFileSync(join(lane, 'opencode.json'), 'utf-8');
    const r = applyRunManifestFile(lane, ['playwright'], { policyPath: join(lane, 'opencode.json') });
    assert.equal(r.ok, false);
    assert.equal(readFileSync(join(lane, 'opencode.json'), 'utf-8'), before);
  });

  ok('a symlinked lane config cannot overwrite another file', () => {
    const linkDir = join(lane, 'symlink-lane');
    const target = join(lane, 'unrelated.json');
    mkdirSync(linkDir);
    const before = JSON.stringify({ mcp: { filesystem: { enabled: true } } });
    writeFileSync(target, before);
    symlinkSync(target, join(linkDir, 'opencode.json'));
    const r = applyRunManifestFile(linkDir, [], { policyPath });
    assert.equal(r.ok, false);
    assert.equal(readFileSync(target, 'utf-8'), before);
  });

  ok('missing owner policy disables the lane rather than enabling anything', () => {
    const r = applyRunManifestFile(lane, ['filesystem', 'playwright'], { policyPath: join(lane, 'missing.json') });
    assert.equal(r.ok, false);
    const after = JSON.parse(readFileSync(join(lane, 'opencode.json'), 'utf-8'));
    assert.ok(Object.values(after.mcp).every((entry) => entry.enabled === false));
  });

  ok('malformed owner policy fails closed', () => {
    writeFileSync(policyPath, '{invalid json');
    const r = applyRunManifestFile(lane, ['filesystem'], { policyPath });
    assert.equal(r.ok, false);
    assert.equal(JSON.parse(readFileSync(join(lane, 'opencode.json'), 'utf-8')).mcp.filesystem.enabled, false);
  });
} finally {
  rmSync(lane, { recursive: true, force: true });
}

console.log(`\nmcp-run-manifest: ${passed} passed${process.exitCode ? ', failures' : ', all green'}.`);
