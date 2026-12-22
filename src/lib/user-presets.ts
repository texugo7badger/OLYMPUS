/**
 * user-presets.ts — v0.1.68: editable routing presets (opt-in).
 *
 * Automatic routing stays the default (`activePresetId: 'auto'`). The user can
 * optionally create named presets that map specific gods to specific models
 * and adjust the short notes for ECO / MODERATE / BURN. The strategy engine
 * remains the source of truth; a selected preset is applied explicitly.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const USER_PRESETS_SCHEMA = 'olympus.user-presets/1';
export const GOD_IDS = ['apollo', 'atlas', 'artemis', 'athena', 'dionysus', 'hephaestus', 'hermes', 'persephone', 'prometheus', 'callimachus'] as const;
export const PRESET_MODES = ['eco', 'balanced', 'burn'] as const;
export type PresetMode = typeof PRESET_MODES[number];

export interface UserPreset {
  id: string;
  name: string;
  basedOn: PresetMode | 'custom';
  models: Record<string, string>;
  notes?: string;
  updatedAt?: string;
}

export interface UserPresetsDoc {
  schema: typeof USER_PRESETS_SCHEMA;
  activePresetId: 'auto' | string;
  modeNotes: Record<PresetMode, string>;
  presets: UserPreset[];
}

export const DEFAULT_MODE_NOTES: Record<PresetMode, string> = {
  eco: 'ECO: Sol 6.2 + best eligible free endpoints when Free is on; no PAYG.',
  balanced: 'MODERATE: Astra 6.3 / Sol 6.2 depending on limits; free for minimal tasks when Free is on.',
  burn: 'BURN: Astra 6.3 for strongest subscription planning/review; explicit session only, guarded by ceiling and kill switch.',
};

/** Accept the visible MODERATE name as an alias of the stored 'balanced' key. */
export function normalizePresetMode(value: unknown): PresetMode | 'custom' | null {
  const raw = String(value ?? '').trim().toLowerCase();
  if (raw === 'moderate') return 'balanced';
  if (raw === 'eco' || raw === 'balanced' || raw === 'burn' || raw === 'custom') return raw;
  return null;
}

export function presetsHome(env: Record<string, string | undefined> = process.env): string {
  return env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}
export function presetsFile(home = presetsHome()): string {
  return path.join(home, 'user-presets.json');
}
export function defaultUserPresets(): UserPresetsDoc {
  return { schema: USER_PRESETS_SCHEMA, activePresetId: 'auto', modeNotes: { ...DEFAULT_MODE_NOTES }, presets: [] };
}

const ID_RE = /^[a-z0-9][a-z0-9-]{1,39}$/;

export function validatePreset(input: unknown): string[] {
  const errors: string[] = [];
  if (!input || typeof input !== 'object') return ['preset must be an object'];
  const p = input as Record<string, unknown>;
  if (typeof p.id !== 'string' || !ID_RE.test(p.id)) errors.push('id must be 2-40 lowercase letters/numbers/dashes');
  if (typeof p.name !== 'string' || !p.name.trim() || p.name.length > 60) errors.push('name is required (max 60)');
  if (!['eco', 'balanced', 'burn', 'custom'].includes(String(p.basedOn)) && String(p.basedOn) !== 'moderate') errors.push('basedOn must be eco, moderate, burn or custom');
  if (!p.models || typeof p.models !== 'object' || Array.isArray(p.models)) errors.push('models must be an object');
  else {
    for (const [god, model] of Object.entries(p.models as Record<string, unknown>)) {
      if (!(GOD_IDS as readonly string[]).includes(god)) errors.push(`unknown god: ${god}`);
      if (typeof model !== 'string' || !/^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._:/-]+$/.test(model) || model.length > 140) errors.push(`invalid model for ${god}`);
    }
  }
  if (p.notes !== undefined && (typeof p.notes !== 'string' || p.notes.length > 280)) errors.push('notes max 280 chars');
  return errors;
}

export function normalizeUserPresets(input: unknown): UserPresetsDoc {
  const base = defaultUserPresets();
  if (!input || typeof input !== 'object') return base;
  const raw = input as any;
  const modeNotes = { ...base.modeNotes };
  for (const m of PRESET_MODES) {
    if (typeof raw.modeNotes?.[m] === 'string' && raw.modeNotes[m].trim()) modeNotes[m] = raw.modeNotes[m].trim().slice(0, 280);
  }
  const presets: UserPreset[] = [];
  if (Array.isArray(raw.presets)) {
    for (const p of raw.presets.slice(0, 20)) {
      if (validatePreset(p).length) continue;
      presets.push({
        id: p.id, name: String(p.name).trim().slice(0, 60), basedOn: p.basedOn,
        models: Object.fromEntries(Object.entries(p.models).map(([k, v]) => [k, String(v)])),
        ...(typeof p.notes === 'string' ? { notes: p.notes.trim().slice(0, 280) } : {}),
        ...(typeof p.updatedAt === 'string' ? { updatedAt: p.updatedAt } : {}),
      });
    }
  }
  const rawActive = raw.activePresetId === 'moderate' ? 'balanced' : raw.activePresetId;
  const active = typeof rawActive === 'string' && (rawActive === 'auto' || (PRESET_MODES as readonly string[]).includes(rawActive) || presets.some((p) => p.id === rawActive))
    ? rawActive : 'auto';
  return { schema: USER_PRESETS_SCHEMA, activePresetId: active, modeNotes, presets };
}

export function readUserPresets(home = presetsHome()): UserPresetsDoc {
  try {
    return normalizeUserPresets(JSON.parse(fs.readFileSync(presetsFile(home), 'utf-8')));
  } catch {
    return defaultUserPresets();
  }
}

export function writeUserPresets(doc: unknown, home = presetsHome()): { ok: boolean; doc: UserPresetsDoc; error?: string } {
  const normalized = normalizeUserPresets(doc);
  try {
    fs.mkdirSync(home, { recursive: true });
    const file = presetsFile(home);
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(normalized, null, 2) + '\n', { mode: 0o600 });
    fs.renameSync(tmp, file);
    return { ok: true, doc: normalized };
  } catch (e: any) {
    return { ok: false, doc: normalized, error: e?.message || 'write failed' };
  }
}

/** Models active for a preset, or null when automatic routing is selected. */
export function activePresetModels(doc: UserPresetsDoc): Record<string, string> | null {
  if (doc.activePresetId === 'auto' || (PRESET_MODES as readonly string[]).includes(doc.activePresetId)) return null;
  return doc.presets.find((p) => p.id === doc.activePresetId)?.models ?? null;
}

/** Built-in mode id ('eco' | 'balanced' | 'burn') when a mode preset is selected, else null. */
export function activePresetMode(doc: UserPresetsDoc): PresetMode | null {
  return (PRESET_MODES as readonly string[]).includes(doc.activePresetId) ? (doc.activePresetId as PresetMode) : null;
}

/** The model a user preset pins for one god, or null when automatic is active. */
export function presetModelForGod(god: string, home = presetsHome()): string | null {
  const doc = readUserPresets(home);
  const models = activePresetModels(doc);
  const model = models?.[god];
  return typeof model === 'string' && model.includes('/') ? model : null;
}
