#!/usr/bin/env node
/** Apollo Global dispatch and recovery. Synthetic messages only; no providers. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { dispatchGlobal, readGlobalAnswer, GLOBAL_MAX_BYTES } from '../src/lib/global-dispatch.ts';
import { activeGlobalTurns, appendGlobalChat, readGlobalChat } from '../src/lib/global-chat-store.ts';
import { createMobileDeviceStore } from '../src/lib/mobile-device-store.ts';
import { THEME_PRESETS, normalizeThemeState, themedFaviconSvg } from '../src/lib/theme.ts';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-global-'));
process.env.OLYMPUS_HOME = home;
const event = e => `data: ${JSON.stringify(e)}\r\n\r\n`;
const stream = (...events) => {
  const bytes = new TextEncoder().encode(events.map(event).join(''));
  return new Response(new ReadableStream({ start(c) {
    for (let i = 0; i < bytes.length; i += 3) c.enqueue(bytes.slice(i, i + 3));
    c.close();
  } }));
};
const done = { type: 'action_done', code: 0 };
try {
  const text = 'planejar '.repeat(5800) + 'fim 🌍';
  assert.ok(Buffer.byteLength(text) < GLOBAL_MAX_BYTES);
  const calls = [];
  let running = 0;
  const run = async (project, conversationId) => {
    calls.push({ project, conversationId });
    assert.equal(++running, 1);
    await new Promise(resolve => setImmediate(resolve));
    running--;
    return stream({ type: 'reasoning', text: 'PRIVATE' }, { type: 'text', part: { text: 'ação 🔧' } }, done);
  };
  const first = dispatchGlobal(text, ['alpha', 'beta'], run);
  assert.equal(first.messages[0].text, text);
  assert.equal(first.messages[1].status, 'queued');
  const second = dispatchGlobal('follow-up', ['alpha'], run);
  await second.settled;
  assert.deepEqual(calls.map(c => c.project), ['alpha', 'beta', 'alpha']);
  assert.equal(calls[0].conversationId, calls[2].conversationId);
  assert.notEqual(calls[0].conversationId, calls[1].conversationId);
  assert.equal(readGlobalChat()[1].text, 'alpha · ação 🔧');
  assert.equal(readGlobalChat()[2].status, 'answered');
  assert.equal(activeGlobalTurns.size, 0);
  const file = path.join(home, 'global-chat.json');
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.ok(!fs.readFileSync(file, 'utf8').includes('PRIVATE'));
  assert.equal((await readGlobalAnswer(stream({ type: 'action_done', code: 429 }), () => {})).status, 'blocked');
  assert.equal((await readGlobalAnswer(stream({ type: 'text', part: { text: 'partial' } }), () => {})).status, 'blocked');
  assert.equal((await readGlobalAnswer(stream({ type: 'question', msg: 'confirm?' }, done), () => {})).status, 'attention');
  appendGlobalChat([{ role: 'apollo', text: 'lost', id: 'orphan', status: 'running', ts: new Date().toISOString() }]);
  assert.equal(readGlobalChat().at(-1).status, 'interrupted');
  assert.equal(calls.length, 3);
  fs.writeFileSync(file, 'broken');
  assert.throws(() => dispatchGlobal('do not dispatch', ['alpha'], run));
  assert.equal(fs.readFileSync(file, 'utf8'), 'broken');
  const devices = createMobileDeviceStore(home);
  const origin = 'https://test.example';
  const now = Date.now();
  const { code } = devices.issue({ origin, now });
  devices.revokeAllDevices(now + 1);
  assert.equal(devices.redeem({ code, origin, now: now + 2, deviceName: 'test' }).ok, false);
  for (const preset of THEME_PRESETS) {
    const svg = themedFaviconSvg(normalizeThemeState({ presetId: preset.id }));
    assert.equal(svg.match(/<ellipse/g)?.length, 2);
    assert.ok(!svg.includes('undefined'));
    assert.match(svg, /<rect width="64" height="64"/);
  }
  console.log('PASS Global long requests, isolated sessions, SSE, recovery, pairing revocation and themed orbits');
} finally {
  fs.rmSync(home, { recursive: true, force: true });
}
