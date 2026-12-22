import type { RouterPhase } from './task-router';

export const ASTRA = 'openai/gpt-6.3-astra';
/** Subscription lane used for planning/review when Astra is not permitted or its quota is unavailable. */
export const SOL = 'openai/gpt-6.2-sol';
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
