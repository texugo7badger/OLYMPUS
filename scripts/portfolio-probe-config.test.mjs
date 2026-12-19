#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

let load;
try {
  ({ loadPortfolioProbeConfig: load } = await import('./lib/portfolio-probe-config.mjs'));
} catch (error) {
  assert.fail(`portfolio probe configuration module is missing: ${error.code || error.message}`);
}
const tempRoot = fs.existsSync('/tmp/opencode') ? '/tmp/opencode' : os.tmpdir();
const dir = fs.mkdtempSync(path.join(tempRoot, 'olympus-portfolio-config-'));
try {
  const file = path.join(dir, 'probe.json');
  const defaults = load({ configFile: file });
  assert.ok(defaults.hosts.includes('https://olympus.7badger.com'));
  assert.ok(defaults.subdomains.includes('olympus'));
  const config = {
    hosts: ['https://one.example.test/health', 'https://two.example.test'],
    subdomains: ['alpha', 'beta'],
  };
  fs.writeFileSync(file, JSON.stringify(config), { mode: 0o600 });
  assert.deepEqual(load({ configFile: file }), config);
  fs.writeFileSync(file, JSON.stringify({ ...config, hosts: ['https://user:pass@example.test'] }));
  assert.throws(() => load({ configFile: file }), /invalid portfolio probe configuration/);
  fs.writeFileSync(file, '{invalid-json');
  assert.throws(() => load({ configFile: file }), /invalid portfolio probe configuration/);
  fs.unlinkSync(file);
} finally {
  fs.rmdirSync(dir);
}
console.log('portfolio-probe-config: private per-user hosts and safe public defaults PASS');
