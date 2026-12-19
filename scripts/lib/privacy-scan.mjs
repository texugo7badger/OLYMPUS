/**
 * Narrowly remove the detector catalogue from the Mission HTML before its
 * privacy scan. Only the `det` array inside the serialized `var DTA` object
 * is masked; the rest of the HTML remains subject to the content rules.
 */
import { extractBlock } from '../guide-data.mjs';

const PUBLIC_CONTENT_RULES = [
  [/\/(?:home|Users)\/[^/\s"'<>]+(?:\/[^/\s"'<>]+)*/, 'local home path'],
  [/\bself[- ]?dev\b.{0,240}\b(?:measured|\d{2,})\b/i, 'private session measurement'],
  [/\bLOCAL\s*[·:]\s*\d{4}-\d{2}-\d{2}\b/i, 'private local mission note'],
  [/\b(?:sk-proj-[A-Za-z0-9_-]{12,}|sk-[A-Za-z0-9_-]{12,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{12,}|AIza[0-9A-Za-z_-]{20,})\b/, 'credential-shaped string'],
];

export function privacyContentLabels(text, privateTerms = []) {
  const labels = PUBLIC_CONTENT_RULES
    .filter(([pattern]) => pattern.test(text))
    .map(([, label]) => label);
  const lower = text.toLowerCase();
  if (privateTerms.some((term) => typeof term === 'string' && term.length > 0 && lower.includes(term.toLowerCase()))) {
    labels.splice(labels.includes('local home path') ? 1 : 0, 0, 'private project name');
  }
  return labels;
}

export function stripDetectorBlock(html) {
  try {
    const block = extractBlock(html);
    const data = JSON.parse(block);
    if (!Array.isArray(data.det)) return html;
    const start = html.indexOf(block, html.indexOf('var DTA='));
    data.det = [];
    return `${html.slice(0, start)}${JSON.stringify(data)}${html.slice(start + block.length)}`;
  } catch {
    return html;
  }
}
