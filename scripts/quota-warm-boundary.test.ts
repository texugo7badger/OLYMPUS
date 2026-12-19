#!/usr/bin/env node
/** Fake HTTP only: a warm hop may not post a prompt after the quota stop. */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const scratch = process.env.OLYMPUS_QUOTA_FIXTURE;
assert.ok(scratch && path.isAbsolute(scratch));
assert.equal(process.env.HOME, scratch);
assert.equal(process.env.OLYMPUS_HOME, path.join(scratch, 'home'));
assert.equal(process.env.OLYMPUS_ROOT, path.join(scratch, 'root'));
assert.equal(process.env.OLYMPUS_VAULT, path.join(scratch, 'vault'));
const lane = path.join(scratch, 'lane');
fs.mkdirSync(lane, { recursive: true });
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const warm = await import(pathToFileURL(path.join(repo, 'src/lib/hop-runtime/warm-server.ts')).href);
const originalRequest = http.request;

try {
  for (const scenario of ['before-prompt', 'before-dialect-retry'] as const) {
    let stopped = false;
    let prompts = 0;
    (http as any).request = (options: { path: string; method: string }, callback: (res: any) => void) => {
      const req: any = new EventEmitter();
      req.setTimeout = () => req;
      req.write = () => true;
      req.destroy = () => req;
      req.end = () => {
        if (options.path === '/api/event') return req;
        queueMicrotask(() => {
          const res: any = new EventEmitter();
          res.setEncoding = () => res;
          res.statusCode = 200;
          let body = '{}';
          if (options.path === '/api/session' && options.method === 'POST') body = JSON.stringify({ id: 'fixture' });
          if (options.path.endsWith('/model') && scenario === 'before-prompt') stopped = true;
          if (options.path.endsWith('/prompt')) {
            prompts++;
            stopped = true;
            res.statusCode = scenario === 'before-dialect-retry' && prompts === 1 ? 400 : 500;
            body = scenario === 'before-dialect-retry' ? 'Missing key at ["text"]' : 'unexpected prompt';
          }
          callback(res);
          res.emit('data', body);
          res.emit('end');
        });
        return req;
      };
      return req;
    };
    warm.__registerHopServerForTest(lane, { port: 1, password: 'fixture', protocol: 'v2', activeTurns: 0 });
    const result = await warm.runWarmHop({
      laneRoot: lane, agent: 'apollo', model: 'local/fixture', text: 'fixture',
      timeoutMs: 1_000, firstByteMs: 1_000, silenceMs: 1_000,
      shouldStopForQuota: () => stopped,
    });
    assert.equal(prompts, scenario === 'before-prompt' ? 0 : 1, `${scenario}: no prompt after the stop`);
    assert.notEqual(result.code, 0);
    warm.__clearHopServersForTest();
  }
} finally {
  (http as any).request = originalRequest;
  warm.__clearHopServersForTest();
}
console.log('quota warm boundary: no initial or dialect-retry prompt after a quota stop');
