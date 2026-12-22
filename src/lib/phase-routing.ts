import { execFile } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { RouterPhase } from './task-router';
import { getOpencodeSpawnOptions } from './opencode-spawn';
import { resolveSubscriptionAuth } from './subscriptions';
import { heavyWorkBlocked } from './memory-pressure';

export const ASTRA = 'openai/gpt-6.3-astra';
export const EXECUTOR = 'cloudflare-workers-ai/@cf/deepseek-ai/deepseek-v4.1-flash-1214';

/** Classify the original request, before injecting the long system directives. */
export function taskPhase(text: string, needsPlanning = false): RouterPhase {
  const task = text.normalize('NFD').replace(/\p{M}/gu, '').replace(/_/g, ' ').toLowerCase();
  if (needsPlanning || /\b(?:re)?plan(?:o|os|ning|ner|ej\w*)?\b|\barquitet\w*|\barchitect\w*/.test(task)) return 'plan';
  if (/\b(?:judge|judgment|julgamento)\b/.test(task)) return 'judge';
  if (/\b(?:audit\w*|review\w*|revis\w*|rev[ei]ja|rev[ei]r)\b/.test(task)) return 'review';
  if (/\b(?:otimiz\w*|optim[izs]\w*|security improvements?|melhorias? (?:de|na) seguranca)\b/.test(task)) return 'review';
  return 'write';
}

export function probeResult(stdout: string) {
  try {
    const events = stdout.trim().split(/\r?\n/).map(line => JSON.parse(line));
    return events.every(e => ['step_start','step_finish','text'].includes(e.type)) &&
      events.filter(e => e.type === 'text').map(e => e.part?.text).join('').trim() === 'ASTRA_OK';
  } catch { return false; }
}

let checking: Promise<boolean> | undefined;
let readyUntil = 0;
let retryAfter = 0;

/** Only for OpenCode OAuth without a metering scope. No user or project input. */
export async function confirmAstraReady(): Promise<boolean> {
  if (checking) return checking;
  if (Date.now() < readyUntil) return true;
  if (Date.now() < retryAfter || heavyWorkBlocked()) return false;
  checking = (async () => {
    const auth = resolveSubscriptionAuth().chatgpt;
    if (auth.source !== 'opencode db' || !auth.token || auth.apiKey || auth.accountId) return false;
    const { executable, env } = getOpencodeSpawnOptions();
    if (env.OPENAI_API_KEY || env.OPENAI_BASE_URL) return false;
    const cwd = join(process.env.OLYMPUS_HOME || join(homedir(), '.olympus'), 'subscription-probe');
    mkdirSync(cwd, { recursive: true, mode: 0o700 });
    const { stdout } = await promisify(execFile)(executable, [
      'run', '--standalone', '--archived', '--model', ASTRA, '--format', 'json',
      'Without tools, reply exactly: ASTRA_OK',
    ], { cwd, env: { ...env, PWD: cwd }, timeout: 25_000, maxBuffer: 65536, encoding: 'utf8' });
    return probeResult(stdout);
  })().catch(() => false).then(ok => {
    if (ok) readyUntil = Date.now() + 5 * 60_000;
    else retryAfter = Date.now() + 5 * 60_000;
    return ok;
  }).finally(() => { checking = undefined; });
  return checking;
}
