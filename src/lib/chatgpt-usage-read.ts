/**
 * chatgpt-usage-read.ts — v0.2.10: pure parser for the visible ChatGPT usage
 * page. No credentials or page HTML leave the webview; only two percentages
 * (5h and monthly) are extracted.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
export interface ChatGptUsageReading {
  h5UsedPct?: number;
  h5RemainingPct?: number;
  monthlyUsedPct?: number;
  monthlyRemainingPct?: number;
  plan?: string;
}

const H5 = /(?:5\s*[-\s]?\s*(?:h|horas?|hours?)|janela\s+de\s+5|5-hour|rolling\s+5)/i;
// ChatGPT's usage page now labels the second window "Weekly limit" in some
// accounts (formerly monthly). Both names feed the same second-window slot.
// Prefer explicit limit labels: a plan price line such as "R$99.90 / month"
// must never be mistaken for the second usage window.
const MONTHLY = /(?:weekly|monthly|semanal|mensal)(?:\s+limit)?|(?:week|month|semana|m[eê]s)\s+limit/i;

function clampPct(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

function parseWindow(segment: string): { used?: number; remaining?: number } {
  const out: { used?: number; remaining?: number } = {};
  const re = /(\d{1,3})\s*%\s*(usad[oa]s?|used|consumid[oa]s?|gasto?s?|restante?s?|remaining|left|dispon[ií]ve(?:l|is)|available)?/gi;
  for (const m of segment.matchAll(re)) {
    const pct = clampPct(Number(m[1]));
    if (!Number.isFinite(pct)) continue;
    const word = String(m[2] || '').toLowerCase();
    if (/restante|remaining|left|dispon|available/.test(word)) {
      if (out.remaining == null) out.remaining = pct;
    } else if (/usad|used|consum|gasto/.test(word)) {
      if (out.used == null) out.used = pct;
    } else if (out.used == null && out.remaining == null) {
      // A bare percentage on the usage page is the used value.
      out.used = pct;
    }
  }
  return out;
}

export function parseChatGptUsageText(text: string): ChatGptUsageReading | null {
  const clean = String(text || '').replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').trim();
  if (!clean) return null;
  const h5Match = H5.exec(clean);
  const monthlyMatch = MONTHLY.exec(clean);
  if (!h5Match && !monthlyMatch) return null;

  const markers: Array<{ kind: 'h5' | 'monthly'; at: number; end: number }> = [];
  if (h5Match) markers.push({ kind: 'h5', at: h5Match.index, end: h5Match.index + h5Match[0].length });
  if (monthlyMatch) markers.push({ kind: 'monthly', at: monthlyMatch.index, end: monthlyMatch.index + monthlyMatch[0].length });
  markers.sort((a, b) => a.at - b.at);

  const out: ChatGptUsageReading = {};
  for (let i = 0; i < markers.length; i++) {
    const marker = markers[i];
    const next = markers.slice(i + 1).find((m) => m.kind !== marker.kind);
    const start = marker.end;
    const end = next ? next.at : Math.min(clean.length, start + 260);
    const segment = clean.slice(start, Math.max(start, end));
    const parsed = parseWindow(segment);
    if (marker.kind === 'h5') {
      if (parsed.used != null) out.h5UsedPct = parsed.used;
      if (parsed.remaining != null) out.h5RemainingPct = parsed.remaining;
    } else {
      if (parsed.used != null) out.monthlyUsedPct = parsed.used;
      if (parsed.remaining != null) out.monthlyRemainingPct = parsed.remaining;
    }
  }
  if (out.h5UsedPct == null && out.h5RemainingPct == null && out.monthlyUsedPct == null && out.monthlyRemainingPct == null) return null;
  const plan = clean.match(/\b(Plus|Pro|Team|Business|Enterprise|Free)\b/i)?.[1];
  if (plan) out.plan = plan;
  return out;
}
