/**
 * opencode-providers.ts — which providers this machine has authorized.
 *
 * v0.0.24 (the Builder's registered-only default + the custom-strategy
 * validation). One source of truth for:
 *   - /api/olympus/models  → `registered` per model;
 *   - /api/olympus/strategy/custom → refuse an unregistered provider before
 *     the apply writes a dead lane.
 *
 * `opencode auth list --format json` supplies connection metadata without
 * exposing credential values. Provider blocks in global/project config and
 * provider environment flags also count (local endpoints live there). The
 * nvidia-* families roll up to `nvidia`.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { findOpencodeBinary } from './opencode-spawn';

const execFileAsync = promisify(execFile);

const LEGACY_AUTH_FILE = path.join(
  process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'),
  'opencode',
  'auth.json',
);
const GLOBAL_CONFIG = path.join(
  process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'),
  'opencode',
  'opencode.json',
);
const AUTH_LIST_TIMEOUT_MS = 5_000;
const AUTH_LIST_CACHE_MS = 30_000;

let authListCache: { expiresAt: number; providers: string[] } | null = null;

function readJson(p: string): any | null {
  try { return JSON.parse(fs.readFileSync(p, 'utf-8')); } catch { return null; }
}

const ENV_KEYS: Record<string, string[]> = {
  openrouter: ['OPENROUTER_API_KEY'],
  nvidia: ['NVIDIA_API_KEY', 'NVAPI_KEY'],
  groq: ['GROQ_API_KEY'],
  deepseek: ['DEEPSEEK_API_KEY'],
  openai: ['OPENAI_API_KEY'],
  anthropic: ['ANTHROPIC_API_KEY'],
  google: ['GOOGLE_GENERATIVE_AI_API_KEY', 'GEMINI_API_KEY'],
  opencode: ['OPENCODE_API_KEY'],
  'opencode-go': ['OPENCODE_GO_API_KEY'],
  ollama: ['OLLAMA_HOST'],
  lmstudio: ['LM_STUDIO_HOST'],
  vllm: ['VLLM_HOST'],
};

function isProviderId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9._-]{0,63}$/i.test(value);
}

/**
 * OpenCode V2's CLI emits provider connection metadata. Parse only provider
 * IDs; never return, log, cache, or expose connection objects or credentials.
 */
export function parseAuthListProviders(output: string): Set<string> {
  try {
    const parsed: unknown = JSON.parse(output);
    const providers = new Set<string>();
    if (!Array.isArray(parsed)) return providers;
    for (const row of parsed) {
      if (!row || typeof row !== 'object') continue;
      const { id, connections } = row as { id?: unknown; connections?: unknown };
      if (isProviderId(id) && Array.isArray(connections) &&
          connections.some((connection) => connection && typeof connection === 'object' && typeof connection.type === 'string')) {
        providers.add(id);
      }
    }
    return providers;
  } catch {
    return new Set();
  }
}

async function runAuthList(): Promise<string> {
  const binary = findOpencodeBinary();
  if (!binary) return '';
  try {
    const result = await execFileAsync(binary, ['auth', 'list', '--format', 'json'], {
      encoding: 'utf8',
      timeout: AUTH_LIST_TIMEOUT_MS,
      maxBuffer: 1024 * 1024,
      windowsHide: true,
    });
    return result.stdout;
  } catch {
    // Do not log the error: subprocess errors may contain auth-list output.
    return '';
  }
}

export async function opencodeAuthProviders(
  authListRunner: () => Promise<string> = runAuthList,
): Promise<Set<string>> {
  const isDefaultRunner = authListRunner === runAuthList;
  if (isDefaultRunner && authListCache && authListCache.expiresAt > Date.now()) {
    return new Set(authListCache.providers);
  }
  let output = '';
  try { output = await authListRunner(); } catch { /* fail closed */ }
  const providers = parseAuthListProviders(output);
  if (isDefaultRunner) {
    authListCache = {
      expiresAt: Date.now() + AUTH_LIST_CACHE_MS,
      providers: [...providers],
    };
  }
  return providers;
}

export async function registeredProviders(
  projectRoot = process.cwd(),
  authListRunner?: () => Promise<string>,
): Promise<Set<string>> {
  const set = new Set<string>();
  const add = (provider: string) => {
    set.add(provider);
    if (provider.startsWith('nvidia-')) set.add('nvidia');
  };
  for (const provider of await opencodeAuthProviders(authListRunner)) add(provider);
  // Retain legacy discovery for other providers. The OpenAI connection flag
  // is obtained only through the CLI metadata, never through this old store.
  const legacy = readJson(LEGACY_AUTH_FILE);
  if (legacy && typeof legacy === 'object' && !Array.isArray(legacy)) {
    for (const [provider, entry] of Object.entries(legacy)) {
      if (provider.toLowerCase() !== 'openai' && isProviderId(provider) && entry) add(provider);
    }
  }
  for (const cfgPath of [GLOBAL_CONFIG, path.join(projectRoot, 'opencode.json')]) {
    const cfg = readJson(cfgPath);
    if (!cfg?.provider || typeof cfg.provider !== 'object') continue;
    for (const provider of Object.keys(cfg.provider)) add(provider);
  }
  for (const [provider, keys] of Object.entries(ENV_KEYS)) {
    if (keys.some((k) => Boolean(process.env[k]))) set.add(provider);
  }
  return set;
}

/** The provider of a model id: the part before the first `/`. */
export function providerOf(modelId: string): string {
  return modelId.split('/')[0] ?? modelId;
}

/** The registration key for a provider (nvidia-* rolls up to nvidia). */
export function registrationKey(provider: string): string {
  return provider.startsWith('nvidia-') ? 'nvidia' : provider;
}

export function isProviderRegistered(modelId: string, registered: Set<string>): boolean {
  const key = registrationKey(providerOf(modelId));
  return registered.has(key);
}
