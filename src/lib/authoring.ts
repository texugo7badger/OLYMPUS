/**
 * authoring.ts — v0.2.1: quality-gated authoring for skills and demigods.
 *
 * The user and the gods can register new skills and demigods, but every new
 * entry must be grounded in internet evidence: a source URL (provenance) and
 * at least one websearch evidence URL, plus a quality-checked body. Nothing
 * is created without evidence — that is the "maximum quality" gate.
 *
 * Pure validation + markdown builders (no I/O).
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

export const AUTHORING_SCHEMA = 'olympus.authoring/1';
export const DEMIGOD_GODS = [
  'apollo', 'atlas', 'artemis', 'athena', 'dionysus',
  'hephaestus', 'hermes', 'persephone', 'prometheus', 'callimachus',
] as const;
export type DemigodGod = (typeof DEMIGOD_GODS)[number];

const HTTPS_URL = /^https:\/\/[^\s]+$/i;
const KEBAB = /^[a-z][a-z0-9-]{1,48}$/;

export interface SkillDraft {
  name: string;
  description: string;
  body: string;
  provenance: string;
  evidence: string[];
  authoredBy?: string;
  forDemigod?: string;
}

export interface DemigodDraft {
  god: string;
  agent: string;
  title: string;
  task: string;
  prompt: string;
  provenance: string;
  evidence: string[];
  model?: string;
}

function validUrls(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  return list.map((x) => String(x || '').trim()).filter((x) => HTTPS_URL.test(x));
}

export function validateSkillDraft(input: Partial<SkillDraft>): string[] {
  const problems: string[] = [];
  const name = String(input?.name || '').trim();
  const description = String(input?.description || '').trim();
  const body = String(input?.body || '').trim();
  if (!KEBAB.test(name)) problems.push('name must be kebab-case (2-49 chars, a-z, 0-9, -)');
  if (description.length < 12) problems.push('description must be at least 12 characters');
  if (description.length > 320) problems.push('description must be at most 320 characters');
  if (body.length < 120) problems.push('skill body must be at least 120 characters');
  const headings = (body.match(/^#{1,3}\s+\S+/gm) || []).length;
  if (headings < 2) problems.push('skill body needs at least 2 markdown headings (e.g. When to use, Procedure, Quality gates)');
  if (!HTTPS_URL.test(String(input?.provenance || '').trim())) problems.push('provenance must be an https:// source URL');
  const evidence = validUrls(input?.evidence);
  if (evidence.length < 1) problems.push('at least one https:// websearch evidence URL is required');
  return problems;
}

export function buildSkillMarkdown(input: SkillDraft): string {
  const problems = validateSkillDraft(input);
  if (problems.length) throw new Error(problems.join('; '));
  const evidence = validUrls(input.evidence);
  const now = new Date().toISOString();
  const lines = [
    '---',
    `name: ${input.name}`,
    `description: ${JSON.stringify(input.description.trim())}`,
    `provenance: ${input.provenance.trim()}`,
    'evidence:',
    ...evidence.map((u) => `  - ${u}`),
    `authored_by: ${(input.authoredBy || 'user').trim().slice(0, 40)}`,
    ...(input.forDemigod ? [`for_demigod: ${input.forDemigod.trim().slice(0, 60)}`] : []),
    `created_at: ${now}`,
    '---',
    '',
    `# ${input.name}`,
    '',
    input.body.trim(),
    '',
    '## Evidence & Provenance',
    '',
    `- Source: ${input.provenance.trim()}`,
    ...evidence.map((u) => `- Websearch evidence: ${u}`),
    '',
    '## Quality Gates',
    '',
    '- Every claim is backed by the source/evidence above; no invented APIs or versions.',
    '- The skill states when to use it, the concrete procedure and how to verify the result.',
    '- If the evidence becomes stale or contradicted, update or retire this skill.',
    '',
  ];
  return lines.join('\n');
}

export function validateDemigodDraft(input: Partial<DemigodDraft>): string[] {
  const problems: string[] = [];
  const god = String(input?.god || '').trim().toLowerCase();
  const agent = String(input?.agent || '').trim();
  const title = String(input?.title || '').trim();
  const prompt = String(input?.prompt || '').trim();
  if (!(DEMIGOD_GODS as readonly string[]).includes(god)) problems.push(`god must be one of: ${DEMIGOD_GODS.join(', ')}`);
  if (!KEBAB.test(agent)) problems.push('agent name must be kebab-case (2-49 chars, a-z, 0-9, -)');
  if (title.length < 4) problems.push('title must be at least 4 characters');
  if (prompt.length < 200) problems.push('demigod prompt must be at least 200 characters');
  if (!/^##\s+Identity/im.test(prompt)) problems.push('prompt must contain an "## Identity" section');
  if (!/^##\s+Quality Gates/im.test(prompt)) problems.push('prompt must contain a "## Quality Gates" section');
  if (!HTTPS_URL.test(String(input?.provenance || '').trim())) problems.push('provenance must be an https:// source URL');
  const evidence = validUrls(input?.evidence);
  if (evidence.length < 1) problems.push('at least one https:// websearch evidence URL is required');
  return problems;
}

export function buildDemigodPrompt(input: DemigodDraft): string {
  const problems = validateDemigodDraft(input);
  if (problems.length) throw new Error(problems.join('; '));
  const evidence = validUrls(input.evidence);
  const now = new Date().toISOString();
  const header = [
    `# ${input.title.trim()} — Demigod of ${input.god} (${input.agent})`,
    '',
    `> Task: ${input.task.trim().slice(0, 240)}`,
    `> Grounded by: ${input.provenance.trim()}`,
    ...evidence.map((u) => `> Evidence: ${u}`),
    `> Authored: ${now}`,
    '',
  ];
  const prompt = input.prompt.trim();
  // Ensure the evidence is visible inside the prompt itself (for the model).
  const evidenceBlock = [
    '',
    '## Evidence (websearch-grounded)',
    '',
    `- Primary source: ${input.provenance.trim()}`,
    ...evidence.map((u) => `- Websearch source: ${u}`),
    '- Verify versions/APIs against these sources before asserting them; never invent facts.',
    '',
  ].join('\n');
  return `${header.join('\n')}\n${prompt}\n${evidenceBlock}`;
}

export function authoringConfig() {
  return {
    schema: AUTHORING_SCHEMA,
    gods: [...DEMIGOD_GODS],
    rules: {
      evidence: 'provenance + at least one https websearch evidence URL are mandatory',
      skillQuality: '>=120 chars, >=2 markdown headings, kebab-case name',
      demigodQuality: '>=200 chars with ## Identity and ## Quality Gates sections',
      safety: 'kebab-case names only; no path traversal; files stay under .opencode/',
    },
  };
}
