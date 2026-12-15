#!/usr/bin/env node
/**
 * mcp-guide-server.mjs — v0.1.53: the opt-in olympus-guide MCP kit.
 * Stdio JSON-RPC 2.0; exposes exactly twelve safe tools. Never shells out,
 * never pushes git, never writes the frozen kernel, never sends private data
 * to the network. Private artifacts live under <vault>/07_Reviews/mission.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import readline from 'node:readline';
import {
  emitBenchmark, expandCategory, kitEnabled, openCapsule, patchData, planVersion,
  readGuideData, recordDay, refreshPrices, sealCapsule, sealCategory, triageQueue, validateData,
} from './olympus-guide-lib.mjs';

const SERVER_INFO = { name: 'olympus-guide', version: '1.3.0' };
const PROTOCOL_VERSION = '2025-06-18';

const TOOLS = [
  ['read_guide', 'Read guide metadata and keys, or one data key.', { key: { type: 'string', maxLength: 64 } }, []],
  ['validate_data', 'Validate guide data JSON without writing.', { json: { type: 'string', maxLength: 600000 } }, ['json']],
  ['patch_data', 'Patch top-level public guide data keys with validation and manifest refresh.', { patch: { type: 'object' }, version: { type: 'string' } }, ['patch', 'version']],
  ['seal_category', 'Compress and verify a private library category into an OLY1 archive.', { category: { type: 'string' } }, ['category']],
  ['expand_category', 'Read and verify a sealed category without discarding anything.', { category: { type: 'string' } }, ['category']],
  ['record_day', 'Queue a validated daily metrics row in the private curation inbox.', { row: { type: 'object' }, price_sources: { type: 'array' } }, ['row']],
  ['emit_benchmark', 'Queue a privacy-scanned benchmark candidate; never canonical automatically.', { record: { type: 'object' } }, ['record']],
  ['triage_queue', 'List private inbox, quarantine, plans, sealed categories and capsules.', {}, []],
  ['seal_capsule', 'Encrypt a privacy-scanned payload with AES-256-GCM (PBKDF2 150k).', { payload: { type: 'object' }, passphrase: { type: 'string' } }, ['payload', 'passphrase']],
  ['open_capsule', 'Decrypt and authenticate a capsule into quarantine; never applies it.', { capsule: { type: 'object' }, passphrase: { type: 'string' } }, ['capsule', 'passphrase']],
  ['refresh_prices', 'Fetch public HTTPS price sources into a private snapshot (SSRF guarded).', { urls: { type: 'array' } }, ['urls']],
  ['plan_version', 'Write a private version plan draft into the local Mission workspace.', { version: { type: 'string' }, scope: { type: 'string' } }, ['version', 'scope']],
].map(([name, description, properties, required]) => ({
  name, description,
  inputSchema: { type: 'object', additionalProperties: false, properties, ...(required.length ? { required } : {}) },
}));

const ALLOWED = new Map(TOOLS.map((tool) => [tool.name, new Set(Object.keys(tool.inputSchema.properties))]));
function cleanArgs(name, args) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('arguments must be an object');
  const keys = ALLOWED.get(name);
  for (const key of Object.keys(args)) if (!keys?.has(key)) throw new Error(`unknown argument: ${key}`);
  return args;
}

async function callTool(name, rawArgs) {
  const args = cleanArgs(name, rawArgs ?? {});
  const gate = kitEnabled();
  if (!gate.enabled) throw new Error(`olympus-guide disabled: ${gate.reason}`);
  if (name === 'read_guide') {
    const guide = readGuideData();
    const key = typeof args.key === 'string' ? args.key : null;
    if (key) {
      if (!Object.prototype.hasOwnProperty.call(guide.data, key)) throw new Error(`unknown guide key: ${key}`);
      return JSON.stringify({ ok: true, version: guide.data.ver.a, key, value: guide.data[key], dataSha256: guide.dataSha256 });
    }
    return JSON.stringify({
      ok: true, version: guide.data.ver.a, dataSha256: guide.dataSha256, bytes: guide.bytes,
      dataBytes: guide.dataBytes, keys: Object.keys(guide.data),
    });
  }
  if (name === 'validate_data') {
    let data;
    try { data = typeof args.json === 'string' ? JSON.parse(args.json) : args.json; } catch { throw new Error('invalid JSON'); }
    return JSON.stringify({ ok: true, validation: validateData(data) });
  }
  if (name === 'patch_data') return JSON.stringify(patchData(args.patch, args.version));
  if (name === 'seal_category') return JSON.stringify(sealCategory(args.category));
  if (name === 'expand_category') return JSON.stringify(expandCategory(args.category));
  if (name === 'record_day') return JSON.stringify(recordDay(args.row, Array.isArray(args.price_sources) ? args.price_sources : []));
  if (name === 'emit_benchmark') return JSON.stringify(emitBenchmark(args.record));
  if (name === 'triage_queue') return JSON.stringify(triageQueue());
  if (name === 'seal_capsule') return JSON.stringify(sealCapsule(args.payload, args.passphrase));
  if (name === 'open_capsule') return JSON.stringify(openCapsule(args.capsule, args.passphrase));
  if (name === 'refresh_prices') return JSON.stringify(await refreshPrices(args.urls));
  if (name === 'plan_version') return JSON.stringify(planVersion(args.version, args.scope));
  throw new Error(`unknown tool: ${name}`);
}

function writeJson(obj) { process.stdout.write(`${JSON.stringify(obj)}\n`); }

const rl = readline.createInterface({ input: process.stdin, terminal: false });
rl.on('line', (line) => {
  const text = line.trim();
  if (!text) return;
  let msg;
  try { msg = JSON.parse(text); } catch { return; }
  const { id, method, params } = msg;
  if (method === 'initialize') {
    writeJson({ jsonrpc: '2.0', id, result: { protocolVersion: params?.protocolVersion || PROTOCOL_VERSION, capabilities: { tools: {} }, serverInfo: SERVER_INFO } });
    return;
  }
  if (method === 'ping') { writeJson({ jsonrpc: '2.0', id, result: {} }); return; }
  if (method === 'tools/list') { writeJson({ jsonrpc: '2.0', id, result: { tools: TOOLS } }); return; }
  if (method === 'tools/call') {
    callTool(params?.name, params?.arguments ?? {})
      .then((result) => writeJson({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: result }] } }))
      .catch((e) => writeJson({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: `error: ${e?.message || String(e)}` }], isError: true } }));
    return;
  }
  if (id !== undefined && id !== null) writeJson({ jsonrpc: '2.0', id, result: {} });
});
// drain naturally after stdin EOF so pending async fetches complete
