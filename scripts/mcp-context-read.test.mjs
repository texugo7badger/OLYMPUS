#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempRoot = fs.existsSync('/tmp/opencode') ? '/tmp/opencode' : os.tmpdir();
const home = fs.mkdtempSync(path.join(tempRoot, 'olympus-context-mcp-'));
const requests = [];
const server = http.createServer((req, res) => {
  requests.push({ url: req.url, auth: req.headers.authorization });
  const slug = new URL(req.url, 'http://localhost').searchParams.get('slug');
  if (slug === 'error') {
    res.writeHead(403, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'synthetic-private-context' }));
    return;
  }
  res.writeHead(200, { 'content-type': 'application/json' });
  if (slug === 'empty') {
    res.end(JSON.stringify({ ok: true, readOnly: true, context: null }));
    return;
  }
  res.end(JSON.stringify({
    ok: true, readOnly: true,
    meta: { slug: slug === 'mismatch' ? 'different' : slug },
    context: { schema: 'olympus.project-context/1', slug, content: slug === 'large' ? 'x'.repeat(650 * 1024) : 'synthetic-private-context' },
  }));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

function call(args, enabled = false) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(root, 'scripts/mcp-craft-server.mjs')], {
      cwd: root,
      env: { ...process.env, HOME: home, OLYMPUS_APP_PORT: String(server.address().port), OLYMPUS_SESSION_TOKEN: 'fixture-token', OLYMPUS_CONTEXT_READ_ENABLED: enabled ? '1' : '0' },
    });
    let out = '', error = '';
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.stderr.on('data', (chunk) => { error += chunk; });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) return reject(new Error(error || `server exited ${code}`));
      try { resolve(JSON.parse(out.trim())); } catch { reject(new Error('invalid MCP response')); }
    });
    child.stdin.end(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'olympus_context_read', arguments: args } }) + '\n');
  });
}

try {
  const disabled = await call({ slug: 'alpha', confirmDisclosure: true });
  assert.equal(disabled.result.isError, true);
  assert.match(disabled.result.content[0].text, /disabled/i);
  assert.equal(requests.length, 0);

  const unconfirmed = await call({ slug: 'alpha' }, true);
  assert.equal(unconfirmed.result.isError, true);
  assert.equal(requests.length, 0);

  const invalid = await call({ slug: '../other', confirmDisclosure: true }, true);
  assert.equal(invalid.result.isError, true);
  assert.equal(requests.length, 0);

  const good = await call({ slug: 'alpha', confirmDisclosure: true }, true);
  assert.notEqual(good.result.isError, true);
  const result = JSON.parse(good.result.content[0].text);
  assert.equal(result.context.content, 'synthetic-private-context');
  assert.equal(requests[0].auth, 'Bearer fixture-token');
  assert.equal(requests[0].url, '/api/olympus/mission/context?slug=alpha');

  const mismatch = await call({ slug: 'mismatch', confirmDisclosure: true }, true);
  assert.equal(mismatch.result.isError, true);
  assert.doesNotMatch(mismatch.result.content[0].text, /synthetic-private-context/);
  const empty = await call({ slug: 'empty', confirmDisclosure: true }, true);
  assert.equal(JSON.parse(empty.result.content[0].text).context, null);
  const large = await call({ slug: 'large', confirmDisclosure: true }, true);
  assert.equal(large.result.isError, true);
  assert.match(large.result.content[0].text, /disclosure limit/);
  const denied = await call({ slug: 'error', confirmDisclosure: true }, true);
  assert.equal(denied.result.isError, true);
  assert.doesNotMatch(denied.result.content[0].text, /synthetic-private-context/);
} finally {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(home, { recursive: true, force: true });
}
console.log('mcp-context-read: opt-in, disclosure signal, project scope and local auth PASS');
