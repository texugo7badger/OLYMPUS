#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import ts from 'typescript';

// Execute the actual instrumentation entry point with every module import
// replaced by a throwing sentinel: verification boot must return before it
// opens a socket, starts a supervisor, or even loads those services.
const source = fs.readFileSync(new URL('../src/instrumentation-node.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
let imports = 0;
const sandbox = {
  exports: {},
  process: { env: { OLYMPUS_VERIFY_BOOT: '1' } },
  require() { imports++; throw new Error('background service import during verification'); },
};
vm.runInNewContext(compiled, sandbox);
await assert.doesNotReject(sandbox.exports.registerNode());
assert.equal(imports, 0, 'verification boot must not import or start background services');
const normal = {
  exports: {},
  process: { env: {} },
  require() { throw new Error('normal background startup reached'); },
};
vm.runInNewContext(compiled, normal);
await assert.rejects(normal.exports.registerNode(), /normal background startup reached/);

let buildEnv;
try {
  ({ buildStandaloneSmokeEnv: buildEnv } = await import('./lib/standalone-verify-env.mjs'));
} catch (error) {
  assert.fail(`isolated smoke environment helper unavailable: ${error.code || error.message}`);
}
const parent = {
  HOME: '/synthetic-real-home',
  OLYMPUS_HOME: '/synthetic-real-home/.olympus',
  OLYMPUS_VAULT: '/synthetic-real-vault',
  XDG_CONFIG_HOME: '/synthetic-real-config',
  OPENAI_API_KEY: 'synthetic-api-key',
  OPENCODE_AUTH_CONTENT: 'synthetic-auth-content',
  PATH: '/usr/bin:/bin',
  LANG: 'en_US.UTF-8',
};
const isolatedHome = '/tmp/opencode/isolated-fixture';
const env = buildEnv({ parent, home: isolatedHome, root: '/synthetic-repo', port: 41000 });
assert.equal(env.HOME, isolatedHome);
assert.equal(env.USERPROFILE, isolatedHome);
assert.equal(env.OLYMPUS_HOME, path.join(isolatedHome, '.olympus'));
assert.equal(env.OLYMPUS_VAULT, path.join(isolatedHome, 'vault'));
assert.equal(env.OLYMPUS_WORKSPACE, path.join(isolatedHome, 'workspace'));
assert.equal(env.XDG_CONFIG_HOME, path.join(isolatedHome, '.config'));
assert.equal(env.XDG_DATA_HOME, path.join(isolatedHome, '.local', 'share'));
assert.equal(env.XDG_CACHE_HOME, path.join(isolatedHome, '.cache'));
assert.equal(env.XDG_STATE_HOME, path.join(isolatedHome, '.local', 'state'));
assert.equal(env.TMPDIR, isolatedHome);
assert.equal(env.PATH, parent.PATH);
assert.equal(env.PORT, '41000');
assert.equal(env.HOSTNAME, '127.0.0.1');
assert.equal(env.OLYMPUS_VERIFY_BOOT, '1');
assert.equal(env.OPENAI_API_KEY, undefined);
assert.equal(env.OPENCODE_AUTH_CONTENT, undefined);
assert.equal(parent.HOME, '/synthetic-real-home', 'parent environment is not mutated');

const verifier = fs.readFileSync(new URL('./verify-standalone.mjs', import.meta.url), 'utf8');
assert.match(verifier, /buildStandaloneSmokeEnv\(/, 'the real verifier uses the isolated environment');
assert.doesNotMatch(verifier, /readFileSync\([^)]*session-token/, 'the verifier never reads the user session token');

// Exercise the actual verifier as a subprocess against a disposable miniature
// standalone. The fixture server refuses to boot if private environment or
// the verification flag leaks across the process boundary.
const tempRoot = fs.existsSync('/tmp/opencode') ? '/tmp/opencode' : os.tmpdir();
const fixture = fs.mkdtempSync(path.join(tempRoot, 'olympus-verify-fixture-'));
try {
  const put = (name, content) => {
    const file = path.join(fixture, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  };
  put('scripts/verify-standalone.mjs', verifier);
  put('scripts/lib/standalone-verify-env.mjs', fs.readFileSync(new URL('./lib/standalone-verify-env.mjs', import.meta.url)));
  put('.next/BUILD_ID', 'fixture-build');
  put('.next/standalone/.next/BUILD_ID', 'fixture-build');
  put('.next/standalone/package.json', '{"type":"commonjs"}');
  put('.next/standalone/node_modules/ws/index.js', 'module.exports = class WebSocket {}; module.exports.WebSocketServer = class WebSocketServer {};');
  for (const name of ['websocket.js', 'websocket-server.js', 'stream.js', 'receiver.js', 'sender.js']) {
    put(`.next/standalone/node_modules/ws/lib/${name}`, '// fixture\n');
  }
  for (let i = 0; i < 51; i++) put(`.next/standalone/.next/static/chunks/${i}.js`, '// fixture\n');
  const gods = ['apollo', 'atlas', 'artemis', 'athena', 'dionysus', 'hephaestus', 'hermes', 'persephone', 'prometheus', 'callimachus'];
  put('.next/standalone/opencode.json', JSON.stringify({ mcp: {}, agent: Object.fromEntries(gods.map((god) => [god, {}])) }));
  for (let i = 0; i < 61; i++) put(`.next/standalone/.opencode/prompts/agents/demigods/${gods[i % gods.length]}/fixture-${i}.txt`, 'fixture\n');
  put('.next/standalone/olympus.json', '{}');
  put('.next/standalone/builds/clean.json', '{}');
  for (const rel of ['scripts/mcp-guide-server.mjs', 'scripts/olympus-guide-lib.mjs', 'scripts/guide-data.mjs', 'scripts/install-olympus-guide.mjs', 'scripts/mcp-craft-server.mjs', 'kits/olympus-guide/SKILL.md']) {
    put('.next/standalone/' + rel, '// fixture\n');
  }
  put('.next/standalone/docs/guide.html', '<html>fixture</html>\n');
  put('.next/standalone/docs/guide.manifest.json', '{}');
  put('.next/standalone/VERSION', '0.0.0\n');
  put('.next/standalone/scripts/walk-lane.cjs', 'const vec = require("sqlite-vec");\n// fixture walker\n' + 'x'.repeat(100_001));
  const vecOs = process.platform === 'win32' ? 'windows' : process.platform;
  const vecExt = process.platform === 'win32' ? 'dll' : process.platform === 'darwin' ? 'dylib' : 'so';
  const vecPlatformPkg = `sqlite-vec-${vecOs}-${process.arch}`;
  const putSqliteVec = () => {
    put('.next/standalone/node_modules/sqlite-vec/package.json', '{"name":"sqlite-vec","main":"index.cjs"}');
    put('.next/standalone/node_modules/sqlite-vec/index.cjs', `module.exports={ load(){}, getLoadablePath(){ return require.resolve(${JSON.stringify(`${vecPlatformPkg}/vec0.${vecExt}`)}); } };`);
    put(`.next/standalone/node_modules/${vecPlatformPkg}/package.json`, JSON.stringify({ name: vecPlatformPkg }));
    put(`.next/standalone/node_modules/${vecPlatformPkg}/vec0.${vecExt}`, 'fixture-extension\n');
  };
  putSqliteVec();
  put('.next/standalone/data/free-lanes.json', JSON.stringify({ schema: 'free-lanes@1', lanes: [{ id: 'fixture' }] }));
  for (const rel of ['data/community-radar.json', 'data/curation-flows.json', 'prices/free-radar.json', 'prices/providers.json']) {
    put('.next/standalone/' + rel, '{}\n');
  }
  fs.mkdirSync(path.join(fixture, 'public'));
  put('.next/standalone/server.js', `
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const e = process.env;
if (e.OPENAI_API_KEY || e.OPENCODE_AUTH_CONTENT || e.OLYMPUS_VERIFY_BOOT !== '1' ||
    e.HOME !== e.USERPROFILE || e.OLYMPUS_HOME !== path.join(e.HOME, '.olympus') ||
    e.OLYMPUS_VAULT !== path.join(e.HOME, 'vault') || e.HOSTNAME !== '127.0.0.1' ||
    e.OLYMPUS_ROOT !== process.cwd()) process.exit(41);
const appHome = e.OLYMPUS_HOME;
fs.writeFileSync(path.resolve(e.OLYMPUS_ROOT, '..', '..', 'fixture-smoke.json'), JSON.stringify({ home: e.HOME }));
http.createServer((req, res) => {
  if (req.url === '/') return res.end('<script src="/_next/static/chunks/0.js"></script>');
  if (req.url === '/api/olympus/build-info' && fs.existsSync(path.join(appHome, 'network-mode'))) {
    const token = fs.readFileSync(path.join(appHome, 'session-token'), 'utf8');
    if (req.headers['x-olympus-token'] !== token) {
      res.statusCode = 401;
      return res.end('authentication required');
    }
  }
  res.end('ok');
}).listen(Number(e.PORT), e.HOSTNAME);
`);
  const runVerifier = () => spawnSync(process.execPath, [path.join(fixture, 'scripts/verify-standalone.mjs')], {
    cwd: fixture,
    encoding: 'utf8',
    timeout: 30_000,
    env: { ...process.env, ...parent },
  });
  const stale = runVerifier();
  assert.notEqual(stale.status, 0, 'a build without the verification guard must fail closed');
  assert.equal(fs.existsSync(path.join(fixture, 'fixture-smoke.json')), false, 'a stale server must never start');
  put('.next/standalone/.next/server/chunks/src_instrumentation-node_fixture.js', 'if (process.env.OLYMPUS_VERIFY_BOOT === "1") return;');
  put('.next/standalone/.next/BUILD_ID', 'stale-build');
  const mismatched = runVerifier();
  assert.notEqual(mismatched.status, 0, 'a stale build ID must fail');
  assert.equal(fs.existsSync(path.join(fixture, 'fixture-smoke.json')), false, 'static failure must prevent boot');
  put('.next/standalone/.next/BUILD_ID', 'fixture-build');
  const result = runVerifier();
  assert.equal(result.status, 0, `fixture smoke failed: ${result.stderr}`);
  assert.match(result.stdout, /PASS  standalone server\.js answers HTTP/);
  assert.match(result.stdout, /PASS  HTML chunk scripts resolve/);
  assert.match(result.stdout, /PASS  smoke process stopped/);
  assert.match(result.stdout, /PASS  lan: readiness remains public and private API requires auth/);
  assert.match(result.stdout, /PASS  tunnel: readiness remains public and private API requires auth/);
  const report = JSON.parse(fs.readFileSync(path.join(fixture, 'fixture-smoke.json'), 'utf8'));
  assert.notEqual(report.home, parent.HOME);
  assert.equal(fs.existsSync(report.home), false, 'temporary smoke home is cleaned after the child exits');

  // v0.2.14 — a standalone without sqlite-vec or its platform binary must fail
  // before boot (the v0.2.13 AppImage shipped the crash to the user).
  fs.rmSync(path.join(fixture, '.next/standalone/node_modules', vecPlatformPkg), { recursive: true, force: true });
  fs.rmSync(path.join(fixture, 'fixture-smoke.json'), { force: true });
  const missingVec = runVerifier();
  assert.notEqual(missingVec.status, 0, 'a standalone without sqlite-vec must fail closed');
  assert.match(missingVec.stdout, /FAIL  require\("sqlite-vec"\) from the standalone tree/);
  assert.equal(fs.existsSync(path.join(fixture, 'fixture-smoke.json')), false, 'static failure must prevent boot');
  putSqliteVec();

  const serverFile = path.join(fixture, '.next/standalone/server.js');
  const healthyServer = fs.readFileSync(serverFile, 'utf8');
  fs.writeFileSync(serverFile, healthyServer.replace(
    "  res.end('ok');",
    "  if (req.url === '/api/olympus/build-info') res.statusCode = 500; res.end('ok');",
  ));
  const unhealthy = runVerifier();
  assert.notEqual(unhealthy.status, 0, 'a server responding with HTTP 500 is not a healthy boot');
  assert.doesNotMatch(unhealthy.stdout, /standalone output is complete and boots/);
  fs.writeFileSync(serverFile, healthyServer.replace(
    "  if (req.url === '/') return res.end(",
    "  if (req.url === '/') { res.statusCode = 500; return res.end(",
  ).replace('0.js"></script>\');', '0.js"></script>\'); }'));
  const brokenPage = runVerifier();
  assert.notEqual(brokenPage.status, 0, 'a page responding with HTTP 500 must fail even if it contains a chunk');
} finally {
  fs.rmSync(fixture, { recursive: true, force: true });
}
console.log('standalone-verify-isolation: no background services, user profile, or credential inheritance PASS');
