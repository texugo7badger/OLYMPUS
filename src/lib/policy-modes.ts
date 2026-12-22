/**
 * policy-modes.ts — v0.1.48 (v0.2.11 MODERATE naming): the three visible modes.
 *
 * The policy surface exposes exactly three user-facing modes:
 *   - ECO      (internal id go-eco)      Sol 6.2 + eligible free endpoints
 *   - MODERATE (internal id go-balanced) Astra 6.3 / Sol 6.2 by limits
 *   - BURN     (internal id go-ultra)    Astra 6.3 for ONE explicit session;
 *                                        guarded by burn-guard.ts
 *
 * Legacy ids (go-budget, go-burn, burn, quality, ultra, ...) are aliases:
 * they normalize to one of the three canonical ids so old saved states and
 * scripts keep working, while the picker stays at three buttons. Internal
 * lanes (zen-*, local, free-*, custom-*) are never exposed by the policy
 * picker; they remain addressable by explicit internal callers only.
 *
 * Pure module — safe for client components.
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

export type PolicyModeKey = 'eco' | 'balanced' | 'burn';
export type PolicyStrategyId = 'go-eco' | 'go-balanced' | 'go-ultra';

export interface PolicyMode {
  key: PolicyModeKey;
  id: PolicyStrategyId;
  label: 'ECO' | 'MODERATE' | 'BURN';
  description: string;
  aliases: string[];
  estCostPerDay: 'low' | 'moderate' | 'extreme';
  burnGuarded: boolean;
}

export const POLICY_MODES: readonly PolicyMode[] = [
  {
    key: 'eco',
    id: 'go-eco',
    label: 'ECO',
    description: 'Default. Sol 6.2 (GPT) + best eligible free endpoints when Free is on; no PAYG.',
    aliases: ['eco', 'go-eco', 'go-budget', 'budget'],
    estCostPerDay: 'low',
    burnGuarded: false,
  },
  {
    key: 'balanced',
    id: 'go-balanced',
    label: 'MODERATE',
    description: 'Astra 6.3 / Sol 6.2 depending on limits (Astra requires explicit permission); free only for minimal tasks when Free is on; no PAYG.',
    // Legacy go-quality/go-max-quality and the old BALANCED label migrate
    // DOWN to MODERATE (go-balanced), never up to BURN.
    aliases: ['balanced', 'moderate', 'go-balanced', 'go-moderate', 'go-quality', 'go-max-quality', 'quality'],
    estCostPerDay: 'moderate',
    burnGuarded: false,
  },
  {
    key: 'burn',
    id: 'go-ultra',
    label: 'BURN',
    description: 'Astra 6.3 for the strongest subscription planning/architecture/review in one explicit session. Off by default; needs confirmation, expires, has a session USD ceiling and a kill switch — never bypasses cost-caps.',
    aliases: ['burn', 'go-burn', 'go-ultra', 'ultra'],
    estCostPerDay: 'extreme',
    burnGuarded: true,
  },
] as const;

export const POLICY_MODE_KEYS: PolicyModeKey[] = ['eco', 'balanced', 'burn'];
export const POLICY_STRATEGY_IDS: PolicyStrategyId[] = ['go-eco', 'go-balanced', 'go-ultra'];

const ALIAS_MAP: Record<string, PolicyStrategyId> = (() => {
  const map: Record<string, PolicyStrategyId> = {};
  for (const mode of POLICY_MODES) {
    map[mode.id] = mode.id;
    for (const alias of mode.aliases) map[alias] = mode.id;
  }
  return map;
})();

/** Map a legacy alias to its canonical policy id. Unknown ids pass through
 *  unchanged (zen-*, local, custom-*, free-*) so internal callers still work. */
export function normalizeStrategyId(id: string | null | undefined): string {
  const raw = String(id ?? '').trim();
  if (!raw) return '';
  return ALIAS_MAP[raw.toLowerCase()] ?? raw;
}

/** The policy mode for an id/alias, or null for internal lanes. */
export function policyModeFor(id: string | null | undefined): PolicyMode | null {
  const canonical = normalizeStrategyId(id);
  return POLICY_MODES.find((mode) => mode.id === canonical) ?? null;
}

/** True only for BURN and its legacy aliases. */
export function isBurnStrategy(id: string | null | undefined): boolean {
  return normalizeStrategyId(id) === 'go-ultra';
}

/** The visible three-button catalog, in canonical order. */
export function policyModeEntries(): PolicyMode[] {
  return POLICY_MODES.map((mode) => ({ ...mode, aliases: [...mode.aliases] }));
}

/** Human label for an id/alias: ECO / MODERATE / BURN, or the raw id. */
export function policyStrategyLabel(id: string | null | undefined): string {
  return policyModeFor(id)?.label ?? (id ? String(id) : '—');
}
