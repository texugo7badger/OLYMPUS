/**
 * Explicit model pinning helpers for paths that can fall back between the
 * warm OpenCode API and `opencode run`.
 *
 * A rejected or unverifiable selection must never continue on the user's
 * configured default lane: that can silently bypass routing, quota policy,
 * or a project-specific model choice.
 *
 * Pure module — safe for client and server callers.
 * License: AGPL-3.0-or-later.
 */

export type ModelPinProtocol = 'v1' | 'v2';

export function isModelId(value: unknown): value is string {
  // Provider-prefixed model ids can carry an @namespace segment and multiple
  // slashes (Cloudflare Workers AI: cloudflare-workers-ai/@cf/deepseek-ai/...).
  return typeof value === 'string'
    && /^[A-Za-z0-9][A-Za-z0-9._-]*(?:\/[A-Za-z0-9@][A-Za-z0-9._:@+-]*)+(?:#[A-Za-z0-9][A-Za-z0-9._-]*)?$/.test(value);
}

/** A null result means the input is unsafe; callers must not spawn. */
export function pinnedModelArgs(model: unknown): string[] | null {
  return isModelId(model) ? ['--model', model] : null;
}

export function modelPinFailure(input: {
  model: unknown;
  protocol?: ModelPinProtocol;
  status?: number;
  transportFailed?: boolean;
}): string | null {
  if (!isModelId(input.model)) return 'explicit-model-required';
  if (input.protocol !== undefined && input.protocol !== 'v2') return 'protocol-does-not-support-model-selection';
  if (input.transportFailed) return 'model-selection-unverified';
  if (input.status !== undefined && (!Number.isInteger(input.status) || input.status < 200 || input.status >= 300)) {
    return `model-selection-rejected-http-${input.status}`;
  }
  return null;
}
