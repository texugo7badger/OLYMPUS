/**
 * cost-forecast.ts — v0.1.22: predicted vs actual, honestly labelled.
 *
 * The forecast prices the PLAN, not a feeling: each hop's output ceiling is
 * multiplied by an explicit input ratio (35%, minimum 2k) and priced with the
 * same live catalogue the GO panel uses. The actual side prices the telemetry
 * rows' real tokens. Every result carries its assumptions; the invoice is
 * always unknown.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { loadCatalog, priceTurn, type CatalogModel } from '../go-usage';

export interface ForecastHop {
  id: string;
  god: string;
  model: string;
  outputTokens: number;
  inputTokens: number;
  usd: number;
}

export interface CostForecast {
  hops: ForecastHop[];
  tokens: number;
  usd: number;
  assumptions: string;
}

export interface ActualCost {
  rows: number;
  tokensIn: number;
  tokensOut: number;
  usd: number;
  unpricedRows: number;
}

const INPUT_RATIO = 0.35;
const MIN_INPUT_TOKENS = 2_000;

/** NaN/Infinity must never reach JSON: it serializes to null and a later
 *  `.toFixed()` on that null takes the whole terminal down (v0.1.22 AIME
 *  campaign report). Unknown prices become 0 and are counted separately. */
function finiteCost(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function modelEntry(models: Map<string, CatalogModel>, model: string): CatalogModel | undefined {
  return models.get(model)
    ?? models.get(model.replace(/^opencode-go\//, ''))
    ?? models.get(model.replace(/^opencode\//, ''));
}

/**
 * Forecast a walk from its hop budgets and the strategy's per-god map.
 * `hops` is the plan DAG (id, god, budgetTokens); the model is resolved from
 * the map, so a GO Plus apply and a GO apply produce different numbers.
 */
export async function forecastWalk(
  hops: ReadonlyArray<{ id?: string; god?: string; budgetTokens?: number }>,
  modelByGod: Record<string, string> | null,
  opts?: { inputRatio?: number; minInputTokens?: number; now?: number },
): Promise<CostForecast> {
  const { models } = await loadCatalog();
  const now = opts?.now ?? Date.now();
  const ratio = opts?.inputRatio ?? INPUT_RATIO;
  const minInput = opts?.minInputTokens ?? MIN_INPUT_TOKENS;
  const out: ForecastHop[] = [];
  for (const hop of hops) {
    const god = String(hop.god ?? 'apollo');
    const model = modelByGod?.[god] ?? modelByGod?.apollo ?? 'opencode-go/deepseek-v4.1-flash';
    const outputTokens = Math.max(0, Number(hop.budgetTokens) || 16_384);
    const inputTokens = Math.max(minInput, Math.round(outputTokens * ratio));
    const usd = finiteCost(priceTurn(modelEntry(models, model), { input: inputTokens, output: outputTokens }, now));
    out.push({ id: String(hop.id ?? `hop-${out.length + 1}`), god, model, outputTokens, inputTokens, usd });
  }
  const tokens = out.reduce((n, h) => n + h.inputTokens + h.outputTokens, 0);
  const usd = finiteCost(out.reduce((n, h) => n + h.usd, 0));
  return {
    hops: out,
    tokens,
    usd,
    assumptions: `${out.length} hop(s) · output ceilings from the plan · input = max(${minInput.toLocaleString('en-US')}, ${Math.round(ratio * 100)}% of output) · list prices, invoice unknown`,
  };
}

/** Price the telemetry rows that actually ran; unknown models are counted, not invented. */
export async function actualWalkCost(
  rows: Array<{ lane?: string; model?: string; tokensIn?: number | null; tokensOut?: number | null; ts?: string }>,
): Promise<ActualCost> {
  const { models } = await loadCatalog();
  let tokensIn = 0;
  let tokensOut = 0;
  let usd = 0;
  let unpriced = 0;
  let priced = 0;
  for (const row of rows) {
    const model = String(row.lane ?? row.model ?? '');
    const input = Number(row.tokensIn) || 0;
    const output = Number(row.tokensOut) || 0;
    if (input === 0 && output === 0) continue;
    tokensIn += input;
    tokensOut += output;
    const entry = modelEntry(models, model);
    if (!entry) { unpriced += 1; continue; }
    const ts = Date.parse(String(row.ts ?? '')) || Date.now();
    const pricedUsd = priceTurn(entry, { input, output }, ts);
    if (!Number.isFinite(pricedUsd) || pricedUsd < 0) { unpriced += 1; continue; }
    usd += pricedUsd;
    priced += 1;
  }
  return { rows: priced + unpriced, tokensIn, tokensOut, usd: finiteCost(usd), unpricedRows: unpriced };
}

/** A six-hop pre-plan shape; the real DAG replaces it once Apollo writes one. */
export const INTERVIEW_HOP_SHAPE = [
  { id: 'shell', god: 'hephaestus', budgetTokens: 16_384 },
  { id: 'landing', god: 'athena', budgetTokens: 16_384 },
  { id: 'feature', god: 'hephaestus', budgetTokens: 24_576 },
  { id: 'security', god: 'artemis', budgetTokens: 8_192 },
  { id: 'qa', god: 'dionysus', budgetTokens: 8_192 },
  { id: 'review', god: 'athena', budgetTokens: 16_384 },
] as const;
