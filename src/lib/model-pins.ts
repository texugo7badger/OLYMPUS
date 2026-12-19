/**
 * model-pins.ts — per-god pins in ~/.olympus/model-pins.json.
 *
 * Precedence: explicit request > project strategy override > per-god pin >
 * active strategy map / opencode.json. Pins only name a model; they never
 * bypass the quota gate or subscription checks.
 *
 * Server-only (filesystem). Pure validation/resolution helpers are exported.
 * License: AGPL-3.0-or-later.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { atomicWriteJson } from './atomic-json';
import { isModelId } from './model-pinning';

export const MODEL_PINS_SCHEMA = 'olympus.model-pins/1';
export const MODEL_PINS_VERSION = 1;

export interface ModelPinsState {
  schema: typeof MODEL_PINS_SCHEMA;
  version: typeof MODEL_PINS_VERSION;
  pins: Record<string, string>;
  updatedAt: string;
}

export function modelPinsFile(home?: string): string {
  const dir = home || process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
  return path.join(dir, 'model-pins.json');
}

export function validateModelPins(input: unknown): string[] {
  const problems: string[] = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) return ['model pins must be a JSON object'];
  const state = input as Partial<ModelPinsState>;
  if (state.schema !== MODEL_PINS_SCHEMA) problems.push(`schema must be ${MODEL_PINS_SCHEMA}`);
  if (state.version !== MODEL_PINS_VERSION) problems.push(`version must be ${MODEL_PINS_VERSION}`);
  if (!state.pins || typeof state.pins !== 'object' || Array.isArray(state.pins)) {
    problems.push('pins must be an object keyed by god');
  } else {
    const entries = Object.entries(state.pins);
    if (entries.length > 128) problems.push('pins must carry at most 128 gods');
    for (const [god, model] of entries) {
      if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(god)) problems.push(`invalid god id: ${god}`);
      if (!isModelId(model)) problems.push(`invalid model pin for ${god}`);
    }
  }
  if (typeof state.updatedAt !== 'string' || !Number.isFinite(Date.parse(state.updatedAt))) {
    problems.push('updatedAt must be an ISO timestamp');
  }
  return problems;
}

/** Read pins; malformed state fails closed (returns no pins + error). */
export function readModelPins(home?: string): { pins: Record<string, string>; error: string | null } {
  const file = modelPinsFile(home);
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch (e: any) {
    if (e?.code === 'ENOENT') return { pins: {}, error: null };
    return { pins: {}, error: 'model-pins-unreadable' };
  }
  const problems = validateModelPins(raw);
  if (problems.length) return { pins: {}, error: 'model-pins-invalid' };
  return { pins: { ...(raw as ModelPinsState).pins }, error: null };
}

export function pinnedModelForGod(god: string, home?: string): string | null {
  const key = String(god || '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(key)) return null;
  const { pins } = readModelPins(home);
  return Object.prototype.hasOwnProperty.call(pins, key) ? pins[key] : null;
}

export function writeModelPins(pins: Record<string, string>, opts: { home?: string; now?: number } = {}): { ok: boolean; error?: string; state?: ModelPinsState } {
  const now = opts.now ?? Date.now();
  const state: ModelPinsState = {
    schema: MODEL_PINS_SCHEMA,
    version: MODEL_PINS_VERSION,
    pins: { ...pins },
    updatedAt: new Date(now).toISOString(),
  };
  const problems = validateModelPins(state);
  if (problems.length) return { ok: false, error: problems.join('; ') };
  try {
    atomicWriteJson(modelPinsFile(opts.home), state, { mode: 0o600 });
    return { ok: true, state };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'write failed' };
  }
}

/**
 * Pure resolution order for tests and callers that already hold the values.
 * Returns the first non-empty valid model id, or null.
 */
export function resolvePinnedModelPrecedence(input: {
  explicit?: string | null;
  projectOverride?: string | null;
  pin?: string | null;
  strategy?: string | null;
}): { model: string | null; source: 'explicit' | 'project' | 'pin' | 'strategy' | null } {
  const ordered: Array<['explicit' | 'project' | 'pin' | 'strategy', string | null | undefined]> = [
    ['explicit', input.explicit],
    ['project', input.projectOverride],
    ['pin', input.pin],
    ['strategy', input.strategy],
  ];
  for (const [source, value] of ordered) {
    if (typeof value === 'string' && value.trim() && isModelId(value.trim())) {
      return { model: value.trim(), source };
    }
  }
  return { model: null, source: null };
}
