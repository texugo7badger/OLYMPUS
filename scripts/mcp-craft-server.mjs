#!/usr/bin/env node
/**
 * mcp-craft-server.mjs — W-M CRAFT-VENDOR (v0.0.8): the olympus-craft MCP —
 * the vendored Craft Apps lane for the gods. Upstream ships NO MCP server
 * (the org census 2026-10-21: 66 repos, none MCP; craft-ai-integrations is
 * the AI-provider layer) — per the user's directive we CREATE it. The apps
 * are agent-ready by upstream design (a CLI + a JSON control channel); this
 * server drives the VENDORED installs through the OLYMPUS route (one source
 * of truth — the manager lib + manifest behind /api/olympus/craft-apps).
 *
 *   Tools: craft_catalog, craft_status, craft_install, craft_update,
 *          craft_launch, craft_exec, olympus_progress (read only),
 *          olympus_context (private local context import),
 *          olympus_context_read (opt-in disclosure to the requesting CLI)
 *
 *   Transport: stdio JSON-RPC 2.0 (newline-delimited — the MCP stdio shape).
 *   The app port: OLYMPUS_APP_PORT (default 3737 — the canonical OLYMPUS
 *   app server port; electron/main.ts).
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import readline from 'node:readline';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = Number(process.env.OLYMPUS_APP_PORT || 3737);
const BASE = `http://localhost:${PORT}/api/olympus/craft-apps`;
const SERVER_INFO = { name: 'olympus-craft', version: '0.1.52' };
const PROTOCOL_VERSION = '2025-06-18';

/**
 * #240/#248 (v0.0.23) — THE STORM CAP.
 *
 * This is a stdio MCP: each OpenCode client spawns its own process, so a
 * strict singleton would break parallel sessions. What must NOT happen is a
 * spawn storm (the P1-7 specimen: dozens of instances looping). The cap
 * keeps at most MAX_INSTANCES live processes: on start we prune dead pids
 * and, above the cap, exit cleanly with a stderr note — the storm is stopped
 * without starving legitimate parallel work (the curated config normally
 * runs 1–2).
 */
const MAX_INSTANCES = Number(process.env.OLYMPUS_CRAFT_MAX_INSTANCES || 3);
const OLYMPUS_HOME = process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
const LOCK_DIR = path.join(OLYMPUS_HOME, 'craft-mcp');

function stormGuard() {
  try {
    fs.mkdirSync(LOCK_DIR, { recursive: true });
    const files = fs.readdirSync(LOCK_DIR).filter((f) => f.endsWith('.pid'));
    let live = 0;
    for (const f of files) {
      const full = path.join(LOCK_DIR, f);
      const pid = Number(fs.readFileSync(full, 'utf-8').trim());
      let alive = false;
      if (Number.isFinite(pid) && pid > 0) {
        try { process.kill(pid, 0); alive = true; } catch { alive = false; }
      }
      if (alive) live++;
      else { try { fs.unlinkSync(full); } catch { /* gone */ } }
    }
    if (live >= MAX_INSTANCES) {
      fs.writeSync(2, `[olympus-craft] storm cap reached (${live}/${MAX_INSTANCES} live instances) — refusing to spawn another\n`);
      return false;
    }
    const mine = path.join(LOCK_DIR, `${process.pid}.pid`);
    fs.writeFileSync(mine, String(process.pid));
    const release = () => { try { fs.unlinkSync(mine); } catch { /* gone */ } };
    process.on('exit', release);
    process.on('SIGINT', () => { release(); process.exit(0); });
    process.on('SIGTERM', () => { release(); process.exit(0); });
    return true;
  } catch {
    return true; // the guard never blocks a legitimate start
  }
}

if (!stormGuard()) process.exit(0);

async function api(path, init) {
  const r = await fetch(`${BASE}${path}`, { signal: AbortSignal.timeout(600000), ...init });
  return r.json().catch(() => ({}));
}

const getCatalog = () => api('');
const postAction = (body) => api('', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** Poll an install job to completion (the honest progress, bounded). */
async function awaitJob(jobId, maxMs = 300000) {
  const start = Date.now();
  for (;;) {
    const d = await api(`?action=job&id=${encodeURIComponent(jobId)}`);
    const job = d?.job;
    if (!job) return { phase: 'error', error: 'job lost' };
    if (job.phase === 'done') return job;
    if (job.phase === 'error') return job;
    if (Date.now() - start > maxMs) return { phase: 'timeout', error: `still ${job.phase} after ${Math.round(maxMs / 1000)}s — check the pane` };
    await new Promise((resolve) => setTimeout(resolve, 1200));
  }
}

const TOOLS = [
  {
    name: 'olympus_context_read',
    description: 'Read the latest private Mission context for one project from local OLYMPUS. Disabled unless OLYMPUS_CONTEXT_READ_ENABLED=1. The returned plaintext is disclosed to the requesting CLI and may be sent to its model provider; call only with the owner’s permission.',
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['slug', 'confirmDisclosure'],
      properties: {
        slug: { type: 'string', maxLength: 128, pattern: '^[a-zA-Z0-9._-]+$' },
        confirmDisclosure: { type: 'boolean', const: true, description: 'Caller confirms that disclosure to its CLI/model has been authorized.' },
      },
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'olympus_context',
    description: 'Send a project context from an external CLI to the local OLYMPUS Mission inbox. Encrypted at rest; never published or sent over the network.',
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['slug', 'content'],
      properties: {
        slug: {type:'string', maxLength:128, pattern:'^[a-zA-Z0-9._-]+$'},
        title: {type:'string', maxLength:200},
        content: {},
        files: {type:'array', maxItems:200},
        source: {type:'string', maxLength:80},
      },
    },
    annotations: {readOnlyHint:false, openWorldHint:false},
  },
  {
    name: 'olympus_progress',
    description: 'Read the seven operational stages for one local OLYMPUS project. Does not start a walk or contact a model.',
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['slug'],
      properties: {
        slug: {type:'string', maxLength:128, pattern:'^[a-zA-Z0-9._-]+$'},
        mode: {type:'string', enum:['simple','advanced']},
      },
    },
    annotations: {readOnlyHint:true, openWorldHint:false},
  },
  {
    name: 'olympus_dispatch',
    description: 'Queue a prompt for one local OLYMPUS project (source mcp). Requires explicit confirm=true and an idempotencyKey; enqueues only — never calls a model or bypasses budget/quota guards.',
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['slug', 'prompt', 'confirm', 'idempotencyKey'],
      properties: {
        slug: { type: 'string', maxLength: 128, pattern: '^[a-zA-Z0-9][a-zA-Z0-9._-]*$' },
        prompt: { type: 'string', maxLength: 4000 },
        confirm: { type: 'boolean', const: true, description: 'Caller confirms explicit execution of this dispatch.' },
        idempotencyKey: { type: 'string', minLength: 8, maxLength: 128 },
      },
    },
    annotations: { readOnlyHint: false, openWorldHint: false },
  },
  {
    name: 'olympus_resume',
    description: 'Resume a parked local OLYMPUS walk through the existing guards (lane, dispatch-plan, pause, lock, budget, spend, quota). Requires explicit confirm=true and an idempotencyKey.',
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['slug', 'confirm', 'idempotencyKey'],
      properties: {
        slug: { type: 'string', maxLength: 128, pattern: '^[a-zA-Z0-9][a-zA-Z0-9._-]*$' },
        confirm: { type: 'boolean', const: true, description: 'Caller confirms explicit execution of this resume.' },
        idempotencyKey: { type: 'string', minLength: 8, maxLength: 128 },
      },
    },
    annotations: { readOnlyHint: false, openWorldHint: false },
  },
  {
    name: 'craft_catalog',
    description: 'The 13 vendored Craft Apps (ArtCraft suite — image/video/vector/PDF/word/audio/CAD/spreadsheets). Lists what is vendored, the installed + latest versions, the native lane state, and the serve URL each embedded app runs on. No login anywhere — the web builds are self-hosted inside OLYMPUS.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'craft_status',
    description: 'The vendored truth per app: installed version, latest release, update availability, native install/running state. Lighter than craft_catalog when you only need versions.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'craft_install',
    description: 'Download + SHA-256-verify + vendor one app INSIDE OLYMPUS. lane "web" (default): the self-hosted WebAssembly build (7-14 MB) — embedded in the Craft apps pane, no login. lane "native": the per-OS portable build (~80 MB) — its own OS window + the agent CLI. Auto-update keeps both on the latest release.',
    inputSchema: {
      type: 'object',
      properties: {
        app: { type: 'string', description: 'The app id — e.g. photocraft, vectorcraft, filmcraft' },
        lane: { type: 'string', enum: ['web', 'native'], description: 'web (embedded pane) or native (OS window + CLI). Default web.' },
      },
      required: ['app'],
    },
  },
  {
    name: 'craft_update',
    description: 'Run the update sweep: every vendored app with a newer GitHub release re-downloads (a running native app is never replaced). No args = all apps; app = one app.',
    inputSchema: { type: 'object', properties: { app: { type: 'string', description: 'Optional — sweep just this app' } } },
  },
  {
    name: 'craft_launch',
    description: 'Launch one vendored native app (its own OS window). Requires the native lane installed (craft_install lane=native). file: optional — a vault asset path the app opens directly.',
    inputSchema: {
      type: 'object',
      properties: {
        app: { type: 'string' },
        file: { type: 'string', description: 'Optional file path to open in the app' },
      },
      required: ['app'],
    },
  },
  {
    name: 'craft_exec',
    description: 'Run one vendored native app headless on its agent-ready CLI (the upstream JSON control channel — e.g. conversion, export, headless ops). Requires the native lane installed. Returns stdout/stderr.',
    inputSchema: {
      type: 'object',
      properties: {
        app: { type: 'string' },
        args: { type: 'array', items: { type: 'string' }, description: 'The CLI arguments (start with --help to discover the surface)' },
      },
      required: ['app', 'args'],
    },
  },
];

function fmtCatalog(d) {
  const lines = [];
  for (const v of d.vendor || []) {
    const lanes = [];
    if (v.vendored) lanes.push(`web v${v.version}${v.updateAvailable ? ` (→ v${v.latestVersion} AVAILABLE)` : ' (up to date)'}`);
    else lanes.push(`web: not vendored${v.latestVersion ? ` (latest v${v.latestVersion})` : ''}`);
    if (v.nativeInstalled) lanes.push(`native v${v.nativeVersion}${v.nativeRunning ? ' RUNNING' : ''}${v.nativeUpdateAvailable ? ` (→ v${v.latestVersion})` : ''}`);
    lines.push(`- ${v.id}: ${lanes.join(' · ')}${v.serveUrl ? ` — embedded at ${v.serveUrl}` : ''}`);
  }
  lines.push(`(studio: the hosted ArtCraft Studio rides the pane's live lane — ${d.studio?.url ?? 'app.getartcraft.com/create-image'})`);
  return lines.join('\n');
}

async function callTool(name, args) {
  if (name === 'olympus_context_read') {
    if (process.env.OLYMPUS_CONTEXT_READ_ENABLED !== '1') throw new Error('private context reading is disabled');
    const { slug, confirmDisclosure } = args ?? {};
    if (typeof slug !== 'string' || !/^[a-zA-Z0-9._-]{1,128}$/.test(slug) || slug === '.' || slug.includes('..')
        || confirmDisclosure !== true || Object.keys(args ?? {}).some((key) => !['slug', 'confirmDisclosure'].includes(key))) {
      throw new Error('invalid context read request or disclosure not confirmed');
    }
    let token = process.env.OLYMPUS_SESSION_TOKEN;
    if (!token) {
      try { token = fs.readFileSync(path.join(process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus'), 'session-token'), 'utf8').trim(); } catch { /* local mode */ }
    }
    const query = new URLSearchParams({ slug });
    const response = await fetch(`http://127.0.0.1:${PORT}/api/olympus/mission/context?${query}`, {
      redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!response.ok || !response.body) throw new Error(`context read unavailable (HTTP ${response.status})`);
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 600 * 1024) {
        await reader.cancel();
        throw new Error('context response exceeds the disclosure limit');
      }
      chunks.push(Buffer.from(value));
    }
    let data;
    try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new Error('invalid context response'); }
    if (!data?.ok || data.readOnly !== true ||
        (data.context !== null && (data.meta?.slug !== slug || data.context?.slug !== slug || data.context?.schema !== 'olympus.project-context/1'))) {
      throw new Error('unexpected or cross-project context response');
    }
    return JSON.stringify({ ok: true, context: data.context });
  }
  if (name === 'olympus_context') {
    const {slug, title, content, files, source} = args ?? {};
    if (typeof slug !== 'string' || !/^[a-zA-Z0-9._-]{1,128}$/.test(slug) || slug.includes('..')
        || content === undefined || content === null
        || (title !== undefined && (typeof title !== 'string' || title.length > 200))
        || (source !== undefined && (typeof source !== 'string' || source.length > 80))
        || (files !== undefined && (!Array.isArray(files) || files.length > 200))
        || Object.keys(args ?? {}).some(k => !['slug','title','content','files','source'].includes(k))) {
      throw new Error('invalid context request');
    }
    let token = process.env.OLYMPUS_SESSION_TOKEN;
    if (!token) {
      try { token = fs.readFileSync(path.join(OLYMPUS_HOME, 'session-token'), 'utf8').trim(); } catch { /* local mode */ }
    }
    const response = await fetch(`http://127.0.0.1:${PORT}/api/olympus/mission/context`, {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(15000),
      headers:{'Content-Type':'application/json', ...(token ? {Authorization:`Bearer ${token}`} : {})},
      body:JSON.stringify({slug, title, content, files, source: source || 'external-cli'}),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok || data.private !== true) throw new Error(data.error || `context import failed (HTTP ${response.status})`);
    return JSON.stringify(data);
  }
  if (name === 'olympus_progress') {
    const {slug,mode='simple'} = args;
    if (typeof slug !== 'string' || !/^[a-zA-Z0-9._-]{1,128}$/.test(slug) || slug === '.' || slug.includes('..')
        || !['simple','advanced'].includes(mode) || Object.keys(args).some(k=>!['slug','mode'].includes(k))) {
      throw new Error('invalid project or mode');
    }
    const query = new URLSearchParams({slug,mode});
    const token = process.env.OLYMPUS_SESSION_TOKEN;
    const response = await fetch(`http://127.0.0.1:${PORT}/api/olympus/visible-thinking?${query}`, {
      redirect:'error', signal:AbortSignal.timeout(5000),
      headers: token ? {Authorization:`Bearer ${token}`} : {},
    });
    if (!response.ok) throw new Error(`progress unavailable (HTTP ${response.status})`);
    const data = await response.json();
    if (!data.ok || !data.readOnly || data.schema !== 'olympus.visible-thinking/1' || data.blocks?.length !== 7) {
      throw new Error('unexpected progress response');
    }
    return JSON.stringify(data);
  }
  if (name === 'olympus_dispatch' || name === 'olympus_resume') {
    const a = args ?? {};
    if (a.confirm !== true) throw new Error('confirm=true is required (explicit execution)');
    const action = name === 'olympus_dispatch' ? 'dispatch' : 'resume';
    if (typeof a.slug !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(a.slug) || a.slug.includes('..')) throw new Error('invalid slug');
    if (typeof a.idempotencyKey !== 'string' || !/^[a-zA-Z0-9._:-]{8,128}$/.test(a.idempotencyKey)) throw new Error('idempotencyKey must be 8-128 safe characters');
    if (action === 'dispatch' && (typeof a.prompt !== 'string' || !a.prompt.trim() || a.prompt.length > 4000)) throw new Error('prompt is required for dispatch (max 4000)');
    let token = process.env.OLYMPUS_SESSION_TOKEN;
    if (!token) {
      try { token = fs.readFileSync(path.join(OLYMPUS_HOME, 'session-token'), 'utf8').trim(); } catch { /* local mode */ }
    }
    const payload = { action, slug: a.slug, confirm: true, idempotencyKey: a.idempotencyKey, ...(action === 'dispatch' ? { prompt: a.prompt } : {}) };
    const response = await fetch(`http://127.0.0.1:${PORT}/api/olympus/mcp/control`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok) throw new Error(data.error || `control request failed (HTTP ${response.status})`);
    return JSON.stringify(data);
  }
  if (name === 'craft_catalog') {
    const d = await getCatalog();
    return `The Craft Apps inside OLYMPUS (vendored = downloaded, served from our origin, no login):\n${fmtCatalog(d)}`;
  }
  if (name === 'craft_status') {
    const d = await getCatalog();
    return (d.vendor || []).map((v) => `${v.id}: web=${v.vendored ? `v${v.version}` : '—'} latest=${v.latestVersion ?? '?'} native=${v.nativeInstalled ? `v${v.nativeVersion}${v.nativeRunning ? ' (running)' : ''}` : '—'}`).join('\n');
  }
  if (name === 'craft_install') {
    const app = String(args?.app || '');
    const lane = args?.lane === 'native' ? 'native' : 'web';
    const started = await postAction({ action: 'install', app, lane });
    if (!started?.ok) return `install failed: ${started?.error || 'unknown app — see craft_catalog'}`;
    const job = await awaitJob(started.jobId);
    if (job.phase === 'done') return `${app} ${lane} lane vendored v${job.version} — ${lane === 'web' ? 'embedded in the Craft apps pane (no login)' : 'native build ready (craft_launch / craft_exec)'}`;
    return `${app} ${lane} install: ${job.phase}${job.error ? ` — ${job.error}` : ''}`;
  }
  if (name === 'craft_update') {
    if (args?.app) {
      const started = await postAction({ action: 'install', app: String(args.app), lane: 'web' });
      if (!started?.ok) return `update failed: ${started?.error || 'unknown app'}`;
      const job = await awaitJob(started.jobId);
      return job.phase === 'done' ? `${args.app} updated to v${job.version}` : `${args.app}: ${job.phase}${job.error ? ` — ${job.error}` : ''}`;
    }
    await postAction({ action: 'update-all' });
    return 'Update sweep started — the vendored apps with newer releases re-download (running native apps are skipped; craft_status shows the result).';
  }
  if (name === 'craft_launch') {
    const r = await postAction({ action: 'launch', app: String(args?.app || ''), file: args?.file ? String(args.file) : undefined });
    return r?.ok ? `${args.app} launched (pid ${r.pid})` : `launch failed: ${r?.error || 'no vendored native build — craft_install lane=native first'}`;
  }
  if (name === 'craft_exec') {
    const app = String(args?.app || '');
    const execArgs = Array.isArray(args?.args) ? args.args.map(String) : [];
    const r = await postAction({ action: 'exec', app, args: execArgs });
    if (!r?.ok && !r?.stdout && r?.stderr) return `exec failed: ${r.stderr}`;
    return `stdout:\n${r.stdout || '(empty)'}\n${r.stderr ? `stderr:\n${r.stderr}` : ''}`.trim();
  }
  throw new Error(`unknown tool '${name}'`);
}

const rl = readline.createInterface({ input: process.stdin, terminal: false });

rl.on('line', (line) => {
  const text = line.trim();
  if (!text) return;
  let msg = null;
  try { msg = JSON.parse(text); } catch { return; }
  const { id, method, params } = msg;
  if (method === 'initialize') {
    writeJson({ jsonrpc: '2.0', id, result: { protocolVersion: params?.protocolVersion || PROTOCOL_VERSION, capabilities: { tools: {} }, serverInfo: SERVER_INFO } });
    return;
  }
  if (method === 'ping') { writeJson({ jsonrpc: '2.0', id, result: {} }); return; }
  if (method === 'tools/list') {
    writeJson({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
    return;
  }
  if (method === 'tools/call') {
    const name = params?.name;
    const args = params?.arguments ?? {};
    callTool(name, args)
      .then((text) => writeJson({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text }] } }))
      .catch((e) => writeJson({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: `error: ${e?.message || String(e)}` }], isError: true } }));
    return;
  }
  // notifications + unknowns with an id get the honest empty; pure
  // notifications (no id) stay silent per the JSON-RPC law.
  if (id !== undefined && id !== null) writeJson({ jsonrpc: '2.0', id, result: {} });
});

function writeJson(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

// Let pending HTTP calls and stdout drain naturally after stdin EOF.
