#!/usr/bin/env node
/** olympus-guide.test.mjs — v0.1.53. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let failures = 0;
function expect(name, cond, detail) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' — ' + String(detail).slice(0, 260)}`);
  if (!cond) failures++;
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-guide-'));
const isolatedHome = path.join(tmp, 'home');
fs.mkdirSync(isolatedHome, { recursive: true });
process.env.HOME = isolatedHome;
process.env.OLYMPUS_HOME = path.join(isolatedHome, '.olympus');
fs.mkdirSync(process.env.OLYMPUS_HOME, { recursive: true });
const workspace = path.join(tmp, 'vault', '07_Reviews', 'mission');
const guide = path.join(tmp, 'docs', 'guide.html');
const manifest = path.join(tmp, 'docs', 'guide.manifest.json');
const versionFile = path.join(tmp, 'VERSION');
fs.mkdirSync(path.dirname(guide), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'docs', 'guide.html'), guide);
fs.copyFileSync(path.join(ROOT, 'docs', 'guide.manifest.json'), manifest);
const CURRENT = fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf8').trim();
fs.writeFileSync(versionFile, `${CURRENT}\n`);
const marker = path.join(tmp, 'guide-kit.json');
fs.writeFileSync(marker, JSON.stringify({ enabled: true }));
process.env.OLYMPUS_MISSION_DIR = workspace;
process.env.OLYMPUS_GUIDE_PATH = guide;
process.env.OLYMPUS_VERSION_FILE = versionFile;
process.env.OLYMPUS_GUIDE_KIT_FILE = marker;
process.env.OLYMPUS_VAULT = path.join(tmp, 'vault');

const lib = await import('../scripts/olympus-guide-lib.mjs');

const read = lib.readGuideData(guide);
expect('G-1: read_guide data and key are structured', read.data.ver.a === `v${CURRENT}` && Array.isArray(read.data.road) && read.data.mcp.name === 'olympus-guide', read.data.ver.a);
expect('G-2: validate_data accepts the live guide and rejects malformed data', lib.validateData(read.data).ok === true && !lib.validateData({ ver: {} }).ok, JSON.stringify(lib.validateData({ ver: {} }).errors));

const before = read.data.ver.a;
const patch = lib.patchData({ road: read.data.road }, CURRENT);
const after = lib.readGuideData(guide);
const man = JSON.parse(fs.readFileSync(manifest, 'utf8'));
expect('G-3: patch_data changes only data block and refreshes manifest hashes', patch.ok && after.data.ver.a === before && man.version === `v${CURRENT}` && man.data_sha256 === after.dataSha256 && man.file_sha256 === after.fileSha256, JSON.stringify({ patch, man: man.data_sha256 }));
for (const [label, fn, re] of [
  ['secret', () => lib.patchData({ hon: 'sk-abcdefghijklmnop' }, CURRENT), /refused/],
  ['version', () => lib.patchData({ road: [] }, '9.9.9'), /mismatch/],
  ['unknown key', () => lib.patchData({ nope: 1 }, CURRENT), /unknown data key/],
  ['private host path', () => lib.patchData({ hon: '/home/fixture-user/private' }, CURRENT), /refused/],
]) {
  let threw = null;
  try { fn(); } catch (e) { threw = e; }
  expect(`G-4: patch_data refuses ${label}`, Boolean(threw && re.test(threw.message)), threw?.message);
}
expect('G-5: failed patches did not mutate the guide', lib.readGuideData(guide).dataSha256 === after.dataSha256, 'hash changed');

lib.initializeWorkspace();
const libraryText = JSON.stringify([{ id: 'T-1', title: 'Notes', body: 'local private body' }]);
fs.writeFileSync(path.join(workspace, 'library', 'docs.json'), libraryText);
const sealed = lib.sealCategory('docs');
const expanded = lib.expandCategory('docs');
expect('G-6: seal_category round-trips and source remains expanded', sealed.verified && sealed.sha256 === expanded.sha256 && JSON.stringify(expanded.data) === libraryText && fs.existsSync(path.join(workspace, 'library', 'docs.json')) && fs.readFileSync(path.join(workspace, 'sealed', 'docs.olyvault'), 'utf8').startsWith('OLY1.'), JSON.stringify({ sealed, expanded: expanded.sha256 }));
fs.appendFileSync(path.join(workspace, 'sealed', 'docs.olyvault'), 'corrupt');
let corrupt = null;
try { lib.expandCategory('docs'); } catch (e) { corrupt = e; }
expect('G-7: corrupted archive fails loudly', Boolean(corrupt), corrupt?.message);

const payload = { schema: 'olympus.benchmark/1', build: 'C', dispatchCount: 3, successRate: 0.67, tokens: 1200 };
const capsule = lib.sealCapsule(payload, 'correct horse battery');
const opened = lib.openCapsule(capsule.capsule, 'correct horse battery');
// re-seal a fresh docs archive so later checks don't touch corrupt data
fs.rmSync(path.join(workspace, 'sealed', 'docs.olyvault'));
lib.sealCategory('docs');
expect('G-8: capsule round-trips through quarantine and never touches guide data', opened.ok && opened.status === 'quarantine' && opened.payload.build === 'C' && fs.existsSync(path.join(workspace, 'quarantine', `${opened.id}.json`)) && lib.readGuideData(guide).dataSha256 === after.dataSha256, JSON.stringify({ id: opened.id }));
let wrong = null;
try { lib.openCapsule(capsule.capsule, 'wrong passphrase!'); } catch (e) { wrong = e; }
const tampered = { ...capsule.capsule, ciphertext: Buffer.from('tampered').toString('base64') };
let tamper = null;
try { lib.openCapsule(tampered, 'correct horse battery'); } catch (e) { tamper = e; }
expect('G-9: wrong passphrase and tampering fail authentication', Boolean(wrong && tamper), `${wrong?.message} / ${tamper?.message}`);
for (const [label, bad] of [['email', { note: 'dev@example.com' }], ['path', { note: '/home/fixture-user/project' }], ['url', { note: 'https://example.com/x' }], ['prompt', { note: 'system: you are' }]]) {
  let blocked = null;
  try { lib.sealCapsule(bad, 'correct horse battery'); } catch (e) { blocked = e; }
  expect(`G-10: capsule scan blocks ${label}`, Boolean(blocked && /privacy scan/.test(blocked.message)), blocked?.message);
}
expect('G-11: passphrase is never stored in capsule files', !fs.readFileSync(path.join(workspace, 'capsules', `${capsule.id}.olycap`), 'utf8').includes('correct horse battery') && !JSON.stringify(capsule).includes('correct horse battery'), 'passphrase leaked');

const bench = lib.emitBenchmark({ ts: '2026-12-15', build: 'C', cat: 'code', n: 4, cost: 1.2, method: 'fixed task set' });
const day = lib.recordDay({ date: '2026-12-15', build: 'C', walks: 1, hops: 3, tin: 100, tout: 50, cache: 80, gates: 95, ram: 1200, ttfv: 12, deliver: 20, intr: 1, ledger: 0.2 }, [{ source: 'public-sample', asOf: '2026-12-15' }]);
const plan = lib.planVersion('0.1.54', 'GPT-first Build B + quota recovery');
const queue = lib.triageQueue();
expect('G-12: benchmark, daily and plan candidates go to the private workspace', bench.status === 'candidate' && day.status === 'candidate' && plan.id === 'PLAN-v0.1.54' && queue.ok && queue.counts.inbox === 2 && queue.counts.plans === 1 && !fs.existsSync(path.join(ROOT, '07_Reviews')), JSON.stringify(queue.counts));
let badPrivate = null;
try { lib.emitBenchmark({ note: 'client codename' }); } catch (e) { badPrivate = e; }
expect('G-13: private identifiers are refused from benchmark candidates', Boolean(badPrivate && /privacy scan/.test(badPrivate.message)), badPrivate?.message);

const refresh = await lib.refreshPrices(['http://127.0.0.1:3737/x', 'https://localhost/x', 'http://example.com/x']);
expect('G-14: refresh_prices refuses non-HTTPS and local hosts (SSRF guard)', refresh.ok === false && refresh.results.every((r) => !r.ok && /https|private|invalid/i.test(r.error || '')), JSON.stringify(refresh.results));

const serverSrc = fs.readFileSync(path.join(ROOT, 'scripts', 'mcp-guide-server.mjs'), 'utf8');
expect('G-15: MCP server exposes exactly 12 tools, stdio and no shell/git execution', (serverSrc.match(/^\s*\['[a-z_]+',/gm) || []).length === 12 && /tools\/list/.test(serverSrc) && !/child_process|exec\(|spawn\(|git push/.test(serverSrc), 'tool count/exec guard');

function rpc(messages, env) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'scripts', 'mcp-guide-server.mjs')], {
      cwd: ROOT, env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'],
    });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.on('close', () => resolve(out));
    child.stdin.end(messages.map((m) => JSON.stringify(m)).join('\n') + '\n');
  });
}
const init = await rpc([{ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }, { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }], {});
const lines = init.trim().split('\n').map((l) => JSON.parse(l));
expect('G-16: real stdio handshake lists the twelve tools', lines[0].result.serverInfo.name === 'olympus-guide' && lines[1].result.tools.length === 12 && lines[1].result.tools.some((t) => t.name === 'seal_capsule'), JSON.stringify(lines.map((l) => l.id)));
const call = await rpc([{ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'plan_version', arguments: { version: '0.1.55', scope: 'next step' } } }], {});
const callResult = JSON.parse(call.trim());
expect('G-17: real stdio plan_version writes a private draft and returns safe JSON', callResult.result.content[0].text.includes('PLAN-v0.1.55') && fs.existsSync(path.join(workspace, 'plans', 'PLAN-v0.1.55.json')), callResult.result.content[0].text.slice(0, 120));
fs.writeFileSync(marker, JSON.stringify({ enabled: false }));
const blocked = await rpc([{ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'triage_queue', arguments: {} } }], {});
expect('G-18: removing the opt-in marker disables the kit', blocked.includes('isError') && blocked.includes('opt-in required'), blocked.slice(0, 160));

console.log(failures === 0 ? '\nolympus-guide: all checks passed' : `\nolympus-guide: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
