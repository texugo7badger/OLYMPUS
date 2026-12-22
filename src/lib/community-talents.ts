/**
 * community-talents.ts — v0.2.10: community talent sharing (pure core).
 *
 * A talent is a named combination of skills, MCPs and demigods for a kind of
 * work. This module is the shareable envelope around one:
 *   - createTalentShare validates the slots and refuses anything that looks
 *     like a secret or private data, with named reasons;
 *   - talentShareDigest derives a stable sha256 id from the canonical identity
 *     fields (slots sorted; consent and review excluded so the id survives
 *     approval);
 *   - reviewTalentShare inspects a share BEFORE approval and returns a verdict
 *     with named reasons (schema, provenance, consent, slots, unsafe content);
 *   - approveTalentShare requires an approved review and an explicit approve
 *     flag, then stamps reviewedAt / approvedAt.
 *
 * Nothing here publishes a share. Pure module (node:crypto only) — no fs, no
 * network, no disk writes.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { createHash } from 'node:crypto';

export const COMMUNITY_TALENT_SCHEMA = 'olympus.community-talent/1';

export const TALENT_LICENSES = ['CC-BY-4.0', 'CC0-1.0', 'AGPL-3.0-or-later', 'MIT'] as const;
export type TalentLicense = (typeof TALENT_LICENSES)[number];

export const TALENT_GODS = [
  'apollo',
  'atlas',
  'hephaestus',
  'athena',
  'hermes',
  'artemis',
  'dionysus',
  'persephone',
  'prometheus',
  'callimachus',
] as const;
export type TalentGod = (typeof TALENT_GODS)[number];

export const LIMITS = {
  nameMax: 60,
  slotCountMax: 24,
  slotIdMax: 64,
  signatureMax: 160,
  noteMax: 500,
  authorMax: 80,
  maxShareBytes: 16 * 1024,
} as const;

const SLOT_ID_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;

export interface TalentProvenance {
  source: 'talent-studio';
  author: string;
  license: TalentLicense;
  createdAt: string;
}

export interface TalentConsent {
  explicit: boolean;
  scope: 'local' | 'community';
  approvedAt?: string;
}

export interface TalentReviewState {
  verdict: 'pending' | 'approved' | 'rejected';
  reasons: string[];
  reviewedAt?: string;
}

export interface CommunityTalentShare {
  schema: typeof COMMUNITY_TALENT_SCHEMA;
  id: string;
  name: string;
  god: TalentGod;
  signature: string;
  note: string;
  skills: string[];
  mcps: string[];
  demigods: string[];
  provenance: TalentProvenance;
  consent: TalentConsent;
  review: TalentReviewState;
}

export interface TalentShareInput {
  name: string;
  god: string;
  signature?: string;
  note?: string;
  skills?: string[];
  mcps?: string[];
  demigods?: string[];
  author: string;
  license: string;
  createdAt?: string;
}

export interface TalentReview {
  ok: boolean;
  verdict: 'approved' | 'rejected';
  reasons: string[];
}

export interface TalentApproval {
  approve: boolean;
  reviewer: string;
  at?: string;
}

interface UnsafePattern {
  name: string;
  re: RegExp;
}

const UNSAFE_PATTERNS: UnsafePattern[] = [
  { name: 'private key block', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: 'provider API key (sk-)', re: /\bsk-[A-Za-z0-9_-]{20,}\b/ },
  { name: 'GitHub token (ghp_/gho_)', re: /\bgh[po]_[A-Za-z0-9]{30,}\b/ },
  { name: 'bearer token', re: /\bBearer\s+[A-Za-z0-9._-]{24,}/i },
  { name: 'absolute filesystem path', re: /\/home\/|\b[A-Za-z]:[\\/]/ },
  { name: 'email address', re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/ },
  { name: 'private project name', re: /\b(?:7badger|mirante|subalchemy)\b/i },
];

/**
 * Named reasons why a text is unsafe to share: secret-like strings, absolute
 * paths, emails and private project names. Empty array means clean.
 */
export function findUnsafeTalentPatterns(text: string): string[] {
  if (typeof text !== 'string' || !text) return [];
  const hits: string[] = [];
  for (const p of UNSAFE_PATTERNS) {
    if (p.re.test(text) && !hits.includes(p.name)) hits.push(p.name);
  }
  return hits;
}

function slotProblems(value: unknown, label: string): string[] {
  if (!Array.isArray(value)) return [`${label} must be an array of identifiers`];
  const problems: string[] = [];
  if (value.length > LIMITS.slotCountMax) problems.push(`${label} exceeds ${LIMITS.slotCountMax} slots`);
  for (const raw of value) {
    if (typeof raw !== 'string' || !SLOT_ID_RE.test(raw)) problems.push(`${label} has an invalid identifier: ${String(raw)}`);
  }
  return problems;
}

function dedupe(values: string[]): string[] {
  const out: string[] = [];
  for (const v of values) if (!out.includes(v)) out.push(v);
  return out;
}

function requireSlots(value: unknown, label: string): string[] {
  const problems = slotProblems(value, label);
  if (problems.length) throw new Error(problems[0]);
  return dedupe((value as string[]).map((v) => String(v).trim()));
}

/**
 * Stable sha256 hex over the canonical identity fields of a share. Slot order
 * is normalised and mutable state (id, consent, review, createdAt) is excluded,
 * so the same talent yields the same id before and after approval.
 */
export function talentShareDigest(share: CommunityTalentShare): string {
  const identity = {
    schema: share?.schema ?? COMMUNITY_TALENT_SCHEMA,
    name: share?.name ?? '',
    god: share?.god ?? '',
    signature: share?.signature ?? '',
    note: share?.note ?? '',
    skills: [...(Array.isArray(share?.skills) ? share.skills : [])].sort(),
    mcps: [...(Array.isArray(share?.mcps) ? share.mcps : [])].sort(),
    demigods: [...(Array.isArray(share?.demigods) ? share.demigods : [])].sort(),
    author: share?.provenance?.author ?? '',
    license: share?.provenance?.license ?? '',
  };
  return createHash('sha256').update(JSON.stringify(identity)).digest('hex');
}

/**
 * Build a pending share: validated, secret-free, with explicit consent still
 * false and scope local. The caller must grant consent and pass review before
 * approval.
 */
export function createTalentShare(input: TalentShareInput): CommunityTalentShare {
  if (!input || typeof input !== 'object') throw new Error('talent share input is required');

  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (name.length < 1 || name.length > LIMITS.nameMax) throw new Error(`name must be 1..${LIMITS.nameMax} characters`);

  const god = typeof input.god === 'string' ? input.god.trim().toLowerCase() : '';
  if (!(TALENT_GODS as readonly string[]).includes(god)) throw new Error(`god must be one of: ${TALENT_GODS.join(', ')}`);

  const signature = typeof input.signature === 'string' ? input.signature.trim() : '';
  if (signature.length > LIMITS.signatureMax) throw new Error(`signature exceeds ${LIMITS.signatureMax} characters`);

  const note = typeof input.note === 'string' ? input.note.trim() : '';
  if (note.length > LIMITS.noteMax) throw new Error(`note exceeds ${LIMITS.noteMax} characters`);

  const author = typeof input.author === 'string' ? input.author.trim() : '';
  if (!author) throw new Error('author is required (pseudonym only)');
  if (author.length > LIMITS.authorMax) throw new Error(`author exceeds ${LIMITS.authorMax} characters`);

  const license = typeof input.license === 'string' ? input.license.trim() : '';
  if (!(TALENT_LICENSES as readonly string[]).includes(license)) throw new Error(`license must be one of: ${TALENT_LICENSES.join(', ')}`);

  const skills = requireSlots(input.skills ?? [], 'skills');
  const mcps = requireSlots(input.mcps ?? [], 'mcps');
  const demigods = requireSlots(input.demigods ?? [], 'demigods');

  const unsafe = findUnsafeTalentPatterns([name, signature, note, author, ...skills, ...mcps, ...demigods].join('\n'));
  if (unsafe.length) throw new Error(`talent share refused: ${unsafe.join(', ')}`);

  const createdAt = typeof input.createdAt === 'string' && input.createdAt.trim() ? input.createdAt.trim() : new Date().toISOString();

  const share: CommunityTalentShare = {
    schema: COMMUNITY_TALENT_SCHEMA,
    id: '',
    name,
    god: god as TalentGod,
    signature,
    note,
    skills,
    mcps,
    demigods,
    provenance: { source: 'talent-studio', author, license: license as TalentLicense, createdAt },
    consent: { explicit: false, scope: 'local' },
    review: { verdict: 'pending', reasons: [] },
  };
  share.id = talentShareDigest(share);
  return share;
}

/**
 * Inspect a share BEFORE approval. Returns approved only when it is safe to
 * publish: known schema, provenance, supported license, pseudonymous author,
 * explicit community consent, valid slots and no unsafe content.
 */
export function reviewTalentShare(share: CommunityTalentShare): TalentReview {
  const reasons: string[] = [];
  if (!share || typeof share !== 'object') return { ok: false, verdict: 'rejected', reasons: ['share is not an object'] };

  if (share.schema !== COMMUNITY_TALENT_SCHEMA) reasons.push(`unknown schema (expected ${COMMUNITY_TALENT_SCHEMA})`);

  const name = typeof share.name === 'string' ? share.name.trim() : '';
  if (name.length < 1 || name.length > LIMITS.nameMax) reasons.push(`name must be 1..${LIMITS.nameMax} characters`);
  if (!(TALENT_GODS as readonly string[]).includes(String(share.god))) reasons.push('unknown god');
  if (typeof share.signature !== 'string' || share.signature.length > LIMITS.signatureMax) reasons.push(`signature exceeds ${LIMITS.signatureMax} characters`);
  if (typeof share.note !== 'string' || share.note.length > LIMITS.noteMax) reasons.push(`note exceeds ${LIMITS.noteMax} characters`);

  const provenance = share.provenance as Partial<TalentProvenance> | undefined;
  if (!provenance || typeof provenance !== 'object') {
    reasons.push('missing provenance');
  } else {
    if (provenance.source !== 'talent-studio') reasons.push('provenance.source must be talent-studio');
    if (!provenance.author || !String(provenance.author).trim()) reasons.push('missing author (pseudonym required)');
    if (!(TALENT_LICENSES as readonly string[]).includes(String(provenance.license))) reasons.push('missing or unsupported license');
    if (!provenance.createdAt) reasons.push('missing provenance.createdAt');
  }

  const consent = share.consent as Partial<TalentConsent> | undefined;
  if (!consent || consent.explicit !== true) reasons.push('consent is not explicit');
  if (!consent || consent.scope !== 'community') reasons.push('consent scope must be community');

  reasons.push(...slotProblems(share.skills, 'skills'), ...slotProblems(share.mcps, 'mcps'), ...slotProblems(share.demigods, 'demigods'));

  if (share.review && share.review.verdict === 'rejected') reasons.push('share review is already rejected');

  const unsafeText = [
    name,
    typeof share.signature === 'string' ? share.signature : '',
    typeof share.note === 'string' ? share.note : '',
    provenance?.author ?? '',
    ...(Array.isArray(share.skills) ? share.skills : []),
    ...(Array.isArray(share.mcps) ? share.mcps : []),
    ...(Array.isArray(share.demigods) ? share.demigods : []),
  ].join('\n');
  for (const reason of findUnsafeTalentPatterns(unsafeText)) reasons.push(`unsafe content: ${reason}`);

  if (JSON.stringify(share).length > LIMITS.maxShareBytes) reasons.push(`share exceeds ${LIMITS.maxShareBytes} bytes`);

  return { ok: reasons.length === 0, verdict: reasons.length === 0 ? 'approved' : 'rejected', reasons };
}

/**
 * Approve a share. Requires approve === true, a reviewer pseudonym and a
 * review that returns approved (explicit community consent, safe content).
 * Returns a new share with the approval stamped on review and consent.
 */
export function approveTalentShare(share: CommunityTalentShare, options: TalentApproval): CommunityTalentShare {
  if (!options || typeof options !== 'object') throw new Error('approval options are required');
  if (options.approve !== true) throw new Error('talent approval declined: approve must be true');
  const reviewer = typeof options.reviewer === 'string' ? options.reviewer.trim() : '';
  if (!reviewer) throw new Error('reviewer is required (pseudonym only)');

  const review = reviewTalentShare(share);
  if (review.verdict !== 'approved') throw new Error(`talent share not approved: ${review.reasons.join('; ')}`);

  const at = typeof options.at === 'string' && options.at.trim() ? options.at.trim() : new Date().toISOString();
  return {
    ...share,
    consent: { ...share.consent, approvedAt: at },
    review: { verdict: 'approved', reasons: [], reviewedAt: at },
  };
}

export function communityTalentsConfig() {
  return {
    schema: COMMUNITY_TALENT_SCHEMA,
    licenses: [...TALENT_LICENSES],
    gods: [...TALENT_GODS],
    limits: { ...LIMITS },
    rules: {
      create: 'name, god and every slot identifier are validated; secret-like or private content is refused with named reasons',
      review: 'a share must declare explicit community consent, provenance, a supported license and safe slots before it can be approved',
      approval: 'approval requires an approved review and an explicit approve flag; nothing is published automatically',
      privacy: 'authors are pseudonyms; emails, absolute paths, tokens, keys and private project names are refused',
    },
  };
}
