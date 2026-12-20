/**
 * curation-flows.ts — v0.1.62: weekly curation, simulations and discoveries.
 *
 * Pure policy layer for the expanded Mission/Landing flow. Public pages carry
 * provenance and contribution prompts only; the private workspace stays in
 * the vault and is never part of the public view. Every contribution enters
 * quarantine and requires explicit approval — nothing is applied or executed.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
export const CURATION_SCHEMA = 'olympus.curation-flows/1';

export interface CurationProvenance {
  source: string;
  url: string;
  checkedAt: string;
  tag: string;
}

export interface CurationFlow {
  id: string;
  kind: 'curation' | 'simulation' | 'discovery';
  title: string;
  summary: string;
  inputs: string[];
  outputs: string[];
  privateWorkspace: string;
  approval: 'explicit';
  provenance: CurationProvenance;
}

export interface CurationContribution {
  id: string;
  title: string;
  prompt: string;
  schema: string;
  quarantine: boolean;
  requiresProvenance: boolean;
  requiresApproval: boolean;
}

export interface CurationDocument {
  schema: string;
  version: number;
  updatedAt: string;
  cadence: Record<string, string>;
  flows: CurationFlow[];
  contributions: CurationContribution[];
  privacy: {
    publicContainsPrivate: boolean;
    privateWorkspace: string;
    quarantine: boolean;
    publication: string;
    scanned: string[];
  };
}

export interface PublicCurationFlow {
  id: string;
  kind: CurationFlow['kind'];
  title: string;
  summary: string;
  inputs: string[];
  outputs: string[];
  approval: 'explicit';
  provenance: CurationProvenance;
  workspace: 'private';
}

const SAFE_ID = /^[a-z0-9][a-z0-9-]{1,63}$/;
const PRIVATE_PATH = /(?:^|\/)(?:home|Users)\/|~\/|\.env\b|sk-[a-z0-9]{8,}/i;
const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const isStrArr = (v: unknown): v is string[] => Array.isArray(v) && v.length > 0 && v.every(isStr);

export function validateProvenance(p: unknown): string[] {
  const errors: string[] = [];
  if (!p || typeof p !== 'object') return ['provenance missing'];
  const o = p as Record<string, unknown>;
  if (!isStr(o.source)) errors.push('provenance.source missing');
  if (!isStr(o.url) || !/^https:\/\//.test(String(o.url))) errors.push('provenance.url must be https');
  if (!isStr(o.checkedAt) || !Number.isFinite(Date.parse(String(o.checkedAt)))) errors.push('provenance.checkedAt invalid');
  if (!isStr(o.tag)) errors.push('provenance.tag missing');
  return errors;
}

export function validateContributionPrompt(c: unknown): string[] {
  const errors: string[] = [];
  if (!c || typeof c !== 'object') return ['contribution missing'];
  const o = c as Record<string, unknown>;
  if (!isStr(o.id) || !SAFE_ID.test(String(o.id))) errors.push('contribution id invalid');
  if (!isStr(o.title)) errors.push('contribution title missing');
  if (!isStr(o.prompt)) errors.push('contribution prompt missing');
  else if (PRIVATE_PATH.test(String(o.prompt))) errors.push('contribution prompt carries a private path or secret');
  if (!isStr(o.schema)) errors.push('contribution schema missing');
  if (o.quarantine !== true) errors.push('contribution must enter quarantine');
  if (o.requiresProvenance !== true) errors.push('contribution requires provenance');
  if (o.requiresApproval !== true) errors.push('contribution requires explicit approval');
  return errors;
}

export function validateCurationDocument(doc: unknown): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!doc || typeof doc !== 'object') return { ok: false, errors: ['document missing'] };
  const d = doc as Record<string, unknown>;
  if (d.schema !== CURATION_SCHEMA) errors.push('schema mismatch');
  if (d.version !== 1) errors.push('version must be 1');
  if (!isStr(d.updatedAt) || !Number.isFinite(Date.parse(String(d.updatedAt)))) errors.push('updatedAt invalid');
  if (!d.cadence || typeof d.cadence !== 'object' || !isStr((d.cadence as any).weekly)) errors.push('cadence.weekly missing');
  if (!Array.isArray(d.flows) || d.flows.length < 3) errors.push('flows must declare curation, simulations and discoveries');
  for (const [i, f] of (Array.isArray(d.flows) ? d.flows : []).entries()) {
    const flow = f as Partial<CurationFlow>;
    if (!isStr(flow.id) || !SAFE_ID.test(String(flow.id))) errors.push(`flows[${i}].id invalid`);
    if (!['curation', 'simulation', 'discovery'].includes(String(flow.kind))) errors.push(`flows[${i}].kind invalid`);
    if (!isStr(flow.title) || !isStr(flow.summary)) errors.push(`flows[${i}] title/summary missing`);
    if (!isStrArr(flow.inputs) || !isStrArr(flow.outputs)) errors.push(`flows[${i}] inputs/outputs missing`);
    if (flow.approval !== 'explicit') errors.push(`flows[${i}].approval must be explicit`);
    if (!isStr(flow.privateWorkspace)) errors.push(`flows[${i}].privateWorkspace missing`);
    for (const e of validateProvenance(flow.provenance)) errors.push(`flows[${i}].${e}`);
  }
  if (!Array.isArray(d.contributions) || d.contributions.length === 0) errors.push('contributions missing');
  for (const [i, c] of (Array.isArray(d.contributions) ? d.contributions : []).entries()) {
    for (const e of validateContributionPrompt(c)) errors.push(`contributions[${i}].${e}`);
  }
  const priv = d.privacy as Record<string, unknown> | undefined;
  if (!priv || priv.publicContainsPrivate !== false) errors.push('privacy.publicContainsPrivate must be false');
  if (!priv || priv.quarantine !== true) errors.push('privacy.quarantine must be true');
  if (!priv || priv.publication !== 'explicit-approval-only') errors.push('privacy.publication must be explicit-approval-only');
  return { ok: errors.length === 0, errors };
}

/** Public view: provenance + contribution prompts; private workspace stays hidden. */
export function publicCurationView(doc: CurationDocument) {
  return {
    schema: doc.schema,
    updatedAt: doc.updatedAt,
    cadence: doc.cadence,
    flows: doc.flows.map((f): PublicCurationFlow => ({
      id: f.id,
      kind: f.kind,
      title: f.title,
      summary: f.summary,
      inputs: [...f.inputs],
      outputs: [...f.outputs],
      approval: 'explicit',
      provenance: { ...f.provenance },
      workspace: 'private',
    })),
    contributions: doc.contributions.map((c) => ({ ...c })),
    privacy: {
      publicContainsPrivate: false,
      quarantine: true,
      publication: doc.privacy.publication,
      privateWorkspaceSeparated: true,
      scanned: [...doc.privacy.scanned],
    },
  };
}

export function curationSummary(doc: CurationDocument) {
  return {
    flows: doc.flows.length,
    contributions: doc.contributions.length,
    weekly: doc.cadence.weekly,
    kinds: [...new Set(doc.flows.map((f) => f.kind))],
  };
}
