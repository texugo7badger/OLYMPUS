/**
 * mcp-control.ts — v0.1.63: controlled dispatch and resume via MCP.
 *
 * The MCP tools never execute a model call directly. They validate an explicit
 * request (confirm=true + idempotencyKey), replay a cached result for a repeated
 * key, and hand off to the existing guards:
 *   - dispatch enqueues a prompt in the shared prompt queue (no paid call);
 *   - resume checks lane/plan/pause/lock then calls startDetachedWalk, which
 *     keeps the budget, spend and quota guards untouched.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const MCP_CONTROL_SCHEMA = 'olympus.mcp-control/1';
const SLUG_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
const KEY_RE = /^[a-zA-Z0-9._:-]{8,128}$/;
const MAX_ENTRIES = 200;

export interface ControlRequest {
  action: 'dispatch' | 'resume';
  slug: string;
  prompt?: string;
  confirm: true;
  idempotencyKey: string;
}

export function validateControlRequest(input: unknown): { ok: boolean; errors: string[]; request?: ControlRequest } {
  const errors: string[] = [];
  if (!input || typeof input !== 'object') return { ok: false, errors: ['body must be an object'] };
  const b = input as Record<string, unknown>;
  const action = String(b.action ?? '');
  if (action !== 'dispatch' && action !== 'resume') errors.push("action must be 'dispatch' or 'resume'");
  const slug = String(b.slug ?? '').trim();
  if (!SLUG_RE.test(slug) || slug.includes('..')) errors.push('slug is invalid');
  if (b.confirm !== true) errors.push('confirm=true is required (explicit execution)');
  const key = String(b.idempotencyKey ?? '').trim();
  if (!KEY_RE.test(key)) errors.push('idempotencyKey must be 8-128 safe characters');
  const prompt = typeof b.prompt === 'string' ? b.prompt.trim() : '';
  if (action === 'dispatch') {
    if (!prompt) errors.push('prompt is required for dispatch');
    if (prompt.length > 4000) errors.push('prompt is too long (max 4000)');
  }
  if (action === 'resume' && prompt) errors.push('resume does not accept a prompt');
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    errors: [],
    request: { action: action as ControlRequest['action'], slug, ...(action === 'dispatch' ? { prompt } : {}), confirm: true, idempotencyKey: key },
  };
}

export function controlHome(env: Record<string, string | undefined> = process.env): string {
  return env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}

function storePath(home: string): string {
  return path.join(home, 'mcp-control-idempotency.json');
}

export function readIdempotency(home: string): Record<string, { at: string; result: unknown }> {
  try {
    const raw = JSON.parse(fs.readFileSync(storePath(home), 'utf-8'));
    return raw && typeof raw.entries === 'object' && raw.entries ? raw.entries : {};
  } catch {
    return {};
  }
}

export function checkIdempotency(home: string, key: string): unknown | null {
  const entries = readIdempotency(home);
  const hit = entries[key];
  return hit ? hit.result : null;
}

export function recordIdempotency(home: string, key: string, result: unknown, now = new Date()): void {
  try {
    const entries = readIdempotency(home);
    entries[key] = { at: now.toISOString(), result };
    const keys = Object.keys(entries).sort((a, b) => String(entries[b].at).localeCompare(String(entries[a].at)));
    const bounded: Record<string, { at: string; result: unknown }> = {};
    for (const k of keys.slice(0, MAX_ENTRIES)) bounded[k] = entries[k];
    fs.mkdirSync(home, { recursive: true });
    const file = storePath(home);
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ schema: MCP_CONTROL_SCHEMA, entries: bounded }, null, 2) + '\n', { mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch { /* idempotency cache is best-effort; never breaks a validated action */ }
}

export function guardResume(input: {
  laneExists: boolean;
  planExists: boolean;
  paused: boolean;
  lockAlive: boolean;
  supervisorAlive: boolean;
}): { ok: boolean; reason?: string } {
  if (!input.laneExists) return { ok: false, reason: 'lane-not-found' };
  if (!input.planExists) return { ok: false, reason: 'no-dispatch-plan' };
  if (input.paused) return { ok: false, reason: 'paused-by-user' };
  if (input.lockAlive || input.supervisorAlive) return { ok: false, reason: 'already-running' };
  return { ok: true };
}
