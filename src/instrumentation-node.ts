/**
 * Olympus Instrumentation — Node.js-only module.
 *
 * Starts a WebSocket bridge on 127.0.0.1:3738 that the browser interactive
 * terminal connects to. The first inbound WS message is the user's prompt
 * and is dispatched to Apollo via `opencode run --agent apollo`.
 * Subsequent messages are forwarded to the OpenCode child's stdin so the
 * user can answer Apollo's clarifying questions inline.
 *
 * `eval()` is used for the built-in `require(...)` calls so Turbopack cannot
 * statically trace the dynamic CLI path (which would cause "Module not found"
 * build errors during `next build`).
 *
 * `ws` is a REAL top-level import (v0.0.25): the eval dodge hid it from the
 * tracer and the standalone build shipped an incomplete ws package
 * ("Cannot find module './websocket'" at boot). It is listed in
 * `serverExternalPackages` + `outputFileTracingIncludes`, and
 * scripts/verify-standalone.mjs fails the build if the package is incomplete.
 */

export async function registerNode() {
  // Return before importing any service that can touch the active profile.
  if (process.env.OLYMPUS_VERIFY_BOOT === '1') return;

  // A literal dynamic import is TRACEABLE (unlike the old eval) and only
  // runs in the Node runtime — the Edge pass never loads it.
  const { isLocalBridgeRequest } = await import('./lib/auth');
  const { WebSocketServer } = await import('ws');
  const http = eval('require("http")');
  const path = eval('require("path")');
  const fs = eval('require("fs")');
  const os = eval('require("os")');

  // v0.0.22 — Global crash protection.
  //   The ttyd/vscodium launchers create child processes with logStreams.
  //   If a logStream emits an 'error' event without a listener (e.g. disk
  //   full, file locked), Node.js throws an uncaughtException that CRASHES
  //   the dev server. The per-stream fixes (logStream.on('error', () => {}))
  //   handle the direct cause, but this global handler is a safety net for
  //   any OTHER unhandled errors that might slip through.
  process.on('uncaughtException', (err: any) => {
    console.error('[olympus] uncaughtException (suppressed):', err.message);
  });
  process.on('unhandledRejection', (reason) => {
    console.error('[olympus] unhandledRejection (suppressed):', reason);
  });

  const WS_BRIDGE_HOST = '127.0.0.1';
  const WS_BRIDGE_PORT = 3738;

  if ((globalThis as any).__olympusWsBridge?.ready) return;

  function getNetworkMode(): string {
    try {
      return fs.readFileSync(path.join(os.homedir(), '.olympus', 'network-mode'), 'utf-8').trim() || 'local';
    } catch { return 'local'; }
  }

  function getSessionToken(): string | null {
    try {
      return fs.readFileSync(path.join(os.homedir(), '.olympus', 'session-token'), 'utf-8').trim() || null;
    } catch { return null; }
  }

  function handleConnection(ws: any, req: any) {
    const url = new URL(req.url || '/ws', `http://${WS_BRIDGE_HOST}:${WS_BRIDGE_PORT}`);
    const token = url.searchParams.get('token') || req.headers['x-olympus-token'] || '';
    const mode = getNetworkMode();
    if (mode !== 'local') {
      const expected = getSessionToken();
      if (!expected || token !== expected) {
        ws.send(JSON.stringify({ type: 'error', msg: 'Unauthorized', ts: new Date().toISOString() }));
        ws.close(4001, 'unauthorized');
        return;
      }
    }

    let child: any = null;
    let stdoutBuf = '';
    let stderrBuf = '';
    let closed = false;

    function sendToClient(obj: any) {
      if (closed || ws.readyState !== ws.OPEN) return;
      try { ws.send(JSON.stringify(obj)); } catch {}
    }

    function cleanup() {
      if (closed) return;
      closed = true;
      if (child && !child.killed) {
        try { child.kill('SIGTERM'); } catch {}
        setTimeout(() => { try { if (child && !child.killed) child.kill('SIGKILL'); } catch {} }, 2000);
      }
    }

    ws.on('message', (data: any) => {
      const text = data.toString();
      if (!child) {
        try {
          const root = process.env.OLYMPUS_ROOT || process.cwd();
          // Session 3g/#25 — this spawn bypasses buildOpencodeEnv, so without the
          // flag the plugin gate would silence it (spend un-tracked). Marking it
          // OLYMPUS-managed keeps the run tracked if the WS bridge revives.
          const env = { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1', OLYMPUS_JSON: '1', OLYMPUS_MANAGED: '1' };
          const _spawn = eval('require("child_process").spawn');
          // Spawn the global `opencode` binary directly with shell:false so
          // the user's prompt text is passed VERBATIM as a single argv
          // element (no cmd.exe re-parse, no shell-metacharacter injection).
          child = _spawn('opencode', ['run', '--agent', 'apollo', text], {
            cwd: root, env, stdio: ['pipe', 'pipe', 'pipe'], shell: false,
          });

          child.stdout?.on('data', (chunk: any) => {
            stdoutBuf += chunk.toString();
            const lines = stdoutBuf.split('\n'); stdoutBuf = lines.pop() || '';
            for (const line of lines) {
              const t = line.trim(); if (!t) continue;
              if (t.startsWith('{')) { try { sendToClient(JSON.parse(t)); } catch { sendToClient({ type: 'log', msg: t, ts: new Date().toISOString() }); } }
              else sendToClient({ type: 'log', msg: t, ts: new Date().toISOString() });
            }
          });

          child.stderr?.on('data', (chunk: any) => {
            stderrBuf += chunk.toString();
            const lines = stderrBuf.split('\n'); stderrBuf = lines.pop() || '';
            for (const line of lines) {
              const t = line.trim(); if (!t) continue;
              sendToClient({ type: 'log', msg: t, level: 'stderr', ts: new Date().toISOString() });
            }
          });

          child.on('close', (code: any) => {
            if (stdoutBuf.trim()) {
              const t = stdoutBuf.trim();
              if (t.startsWith('{')) { try { sendToClient(JSON.parse(t)); } catch { sendToClient({ type: 'log', msg: t, ts: new Date().toISOString() }); } }
            }
            sendToClient({ type: 'action_done', action: 'prompt', code: code ?? 0, ts: new Date().toISOString() });
            cleanup();
            try { ws.close(1000); } catch {}
          });

          child.on('error', (err: any) => {
            sendToClient({ type: 'error', msg: `Failed to start opencode: ${err.message}`, ts: new Date().toISOString() });
            sendToClient({ type: 'action_done', action: 'prompt', code: -1, ts: new Date().toISOString() });
            cleanup();
            try { ws.close(1011); } catch {}
          });
        } catch (e: any) {
          sendToClient({ type: 'error', msg: `Spawn failure: ${e.message}`, ts: new Date().toISOString() });
          try { ws.close(1011); } catch {}
          return;
        }
        return;
      }
      const stdin = child.stdin;
      if (stdin && !child.killed) {
        try { stdin.write(text.replace(/\r?\n$/, '') + '\n'); } catch {}
      }
    });

    ws.on('close', () => { cleanup(); });
    ws.on('error', () => { cleanup(); });
    sendToClient({ type: 'ws_connected', ts: new Date().toISOString() });
  }

  // Pre-check: if something is already listening on 3738, reuse it instead of
  // trying to bind (avoids the noisy EADDRINUSE / uncaughtException log when
  // a previous instance's bridge is still alive).
  const net = eval('require("net")');
  const probe = net.createConnection({ host: WS_BRIDGE_HOST, port: WS_BRIDGE_PORT });
  probe.on('connect', () => {
    probe.destroy();
    (globalThis as any).__olympusWsBridge = { server: null, httpServer: null, ready: true, sessions: new Map(), host: WS_BRIDGE_HOST, port: WS_BRIDGE_PORT };
    console.log(`[olympus-ws] Port ${WS_BRIDGE_PORT} already in use — reusing existing bridge.`);
  });
  probe.on('error', () => {
    probe.destroy();
    // Port is free — bind normally.
    try {
      const httpServer = http.createServer((_req: any, res: any) => {
        res.writeHead(426, { 'Content-Type': 'text/plain' });
        res.end('WebSocket connection required.');
      });
      const appPort = process.env.PORT || process.env.OLYMPUS_PORT || '3737';
      const wss = new WebSocketServer({
        server: httpServer,
        path: '/ws',
        verifyClient: ({ req }) => isLocalBridgeRequest(req.headers.host, req.headers.origin, appPort),
      });
      wss.on('connection', handleConnection);
      (globalThis as any).__olympusWsBridge = { server: wss, httpServer, ready: false, sessions: new Map(), host: WS_BRIDGE_HOST, port: WS_BRIDGE_PORT };
      httpServer.listen(WS_BRIDGE_PORT, WS_BRIDGE_HOST, () => {
        (globalThis as any).__olympusWsBridge.ready = true;
        console.log(`[olympus-ws] WebSocket bridge listening on ws://${WS_BRIDGE_HOST}:${WS_BRIDGE_PORT}/ws`);
      });
      httpServer.on('error', (err: any) => {
        if (err.code === 'EADDRINUSE') {
          (globalThis as any).__olympusWsBridge.ready = true;
          console.log(`[olympus-ws] Port ${WS_BRIDGE_PORT} in use — another worker is serving.`);
        } else { console.error('[olympus-ws] error:', err.message); }
      });
    } catch (e: any) { console.error('[olympus-ws] Failed to start:', e.message); }
  });

  // v0.1.39 — HOST FLIGHT RECORDER. The 2026-12-08 freeze left no local
  // evidence of what grew (the kernel log only said "Free swap = 172 kB").
  // One JSON line every 15s with memory/swap/load, this app's cgroup usage
  // and the top RSS processes -> ~/.olympus/perf/host.jsonl (8 MB, rotates).
  {
    const g = globalThis as any;
    if (!g.__olympusHostGuard) {
      g.__olympusHostGuard = true;
      void import('./lib/host-guard')
        .then(({ startHostGuard }) => {
          const r = startHostGuard();
          if (r.started) console.log(`[olympus:host-guard] recording to ${r.file}`);
        })
        .catch(() => { /* diagnostics only */ });
    }
  }

  // v0.1.38 — MCP ORPHAN SWEEP. The previous serve's children are detached
  // group leaders; the group-only cleanup left them alive across restarts.
  // The sweep runs once after boot and then once a minute; it skips every
  // live foreign OpenCode CLI and every live lane serve.
  {
    const g = globalThis as any;
    if (!g.__olympusMcpSweep) {
      g.__olympusMcpSweep = true;
      let busy = false;
      const sweep = () => {
        if (busy) return;
        busy = true;
        void import('./lib/owned-processes')
          .then(async ({ reapOrphanedMcpProcesses }) => {
            const r = await reapOrphanedMcpProcesses();
            if (r.killed.length > 0) {
              console.log(`[olympus:mcp-sweep] reaped ${r.killed.length} orphaned MCP process(es), ${r.freedMb} MB`);
            }
          })
          .catch(() => { /* diagnostics only */ })
          .finally(() => { busy = false; });
        // Warm the async resource census so the first dashboard read is fast.
        void import('./lib/resource-governor')
          .then(({ refreshResourceCache }) => refreshResourceCache())
          .catch(() => { /* the card loads on demand */ });
      };
      setTimeout(sweep, 3_000).unref?.();
      setInterval(sweep, 60_000).unref?.();
    }
  }

  // v0.0.73 — ADOPT ORPHANED DETACHED WALKS. A campaign that outlived the
  // server (the whole point of the supervisor) is resumed once, bounded, only
  // for lanes that opted into autoResume. The delay lets the app finish
  // booting before a walker starts spending tokens.
  setTimeout(() => {
    void import('./lib/hop-runtime/supervisor')
      .then(({ resumeOrphanedSupervisors }) => {
        for (const r of resumeOrphanedSupervisors()) {
          console.log(`[supervisor] ${r.slug}: ${r.resumed ? 'resumed' : 'not resumed'} — ${r.reason}`);
        }
      })
      .catch(() => { /* the supervisor is additive; boot never blocks on it */ });
  }, 20_000).unref?.();

  // v0.1.2 — CALLIMACHUS HEARTBEAT. A deterministic curation pass every
  // 15 minutes (zero model tokens); the heartbeat route spends a model pass
  // at most once per hour and only for cross-project evidence. The loop
  // never spawns a model itself — it calls the route, which owns the lock
  // and the budget.
  setTimeout(() => {
    void import('./lib/callimachus-loop')
      .then(({ startCallimachusLoop }) => {
        const r = startCallimachusLoop();
        if (!r.started) console.log(`[callimachus-loop] ${r.reason}`);
      })
      .catch(() => { /* the loop is additive; boot never blocks on it */ });
  }, 25_000).unref?.();

  // v0.0.99 — THE MOBILE DOOR STAYS ON. The user asked for the link to
  // survive: when a tunnel is `desired` (started once from the pairing card
  // or the phone), a supervised tick restarts cloudflared after a crash or a
  // laptop wake instead of leaving the phone on a dead URL until someone
  // opens the dialog. No desired tunnel = an immediate no-op.
  {
    const g = globalThis as any;
    if (!g.__olympusTunnelSupervisor) {
      g.__olympusTunnelSupervisor = true;
      let busy = false;
      const tick = async () => {
        if (busy) return;
        busy = true;
        try {
          const { ensureTunnel } = await import('./lib/mobile-tunnel');
          await ensureTunnel(20_000);
        } catch { /* the tunnel status route surfaces the real reason */ }
        finally { busy = false; }
      };
      setTimeout(() => void tick(), 8_000).unref?.();
      setInterval(() => void tick(), 60_000).unref?.();
    }
  }

  // v0.2.11 — OLYMPUS DEV STAYS ON (owner installs only). Starts the private
  // background dev loop on `dev`; it is a no-op without the owner marker.
  setTimeout(() => {
    void import('./lib/olympus-dev-store')
      .then(({ ensureDevLoopRunning }) => {
        const r = ensureDevLoopRunning();
        if (r.started) console.log(`[olympus-dev] background dev loop started (pid ${r.pid})`);
      })
      .catch(() => { /* private dev workflow is additive; boot never blocks */ });
  }, 30_000).unref?.();

  // v0.0.89 — ATLAS STAYS ON. The warden is deterministic (no model, no
  // Apollo prompt): it patrols every lane, keeps opted-in campaigns walking,
  // pins Atlas to HY3 in a drifted lane config and writes ONE decision box
  // when the user must choose between continuing and starting another project.
  void import('./lib/atlas-warden')
    .then(({ startAtlasWarden }) => startAtlasWarden())
    .catch((e: any) => console.error('[atlas-warden] failed to start:', e?.message || e));
}

