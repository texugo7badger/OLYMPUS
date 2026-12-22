/**
 * release-020.ts — v0.2.0: release verification, self-dev branch policy and
 * builds A–D tested fallback matrix (pure).
 *
 *   - verifyRelease: checks the release identity (version/tag), asset list,
 *     SHA-256 checksums, docs version and the A–D build fallback matrix before
 *     a release may be marked stable.
 *   - selfDevPolicy: work done by OLYMPUS on itself must happen on `dev`,
 *     never pushed directly to `main`; merging into `main` requires
 *     background tests and an explicit reviewed PR, and the last stable tag
 *     is the fallback. The running app stays on the stable `main` channel.
 *   - FALLBACK_MATRIX: builds A/B/C/D always fall back to a subscription-safe
 *     lane or the local model — never automatically to pay-as-you-go.
 *
 * Pure module — no I/O.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import { version } from '../../package.json';
export const RELEASE_020_SCHEMA = 'olympus.release-020/1';
export const TARGET_VERSION = version;
export const DEV_BRANCH = 'dev';
export const STABLE_BRANCH = 'main';
/** Canonical self-development branch (kept under the legacy export name). */
export const SELF_DEV_BRANCH_PREFIX = DEV_BRANCH;

export interface BuildFallback {
  build: 'A' | 'B' | 'C' | 'D';
  label: string;
  primary: string;
  fallbacks: string[];
  payAsYouGoAutomatic: false;
}

export const FALLBACK_MATRIX: BuildFallback[] = [
  { build: 'A', label: 'OpenCode Go', primary: 'opencode-go', fallbacks: ['local'], payAsYouGoAutomatic: false },
  { build: 'B', label: 'ChatGPT Plus (Codex OAuth)', primary: 'chatgpt', fallbacks: ['local'], payAsYouGoAutomatic: false },
  { build: 'C', label: 'OpenCode Go Plus only', primary: 'opencode-go-plus', fallbacks: ['local'], payAsYouGoAutomatic: false },
  { build: 'D', label: 'OpenCode Go Plus + ChatGPT Plus', primary: 'opencode-go-plus+chatgpt', fallbacks: ['opencode-go-plus', 'chatgpt', 'local'], payAsYouGoAutomatic: false },
];

export function fallbackFor(build: string, failedPrimary = true): string[] {
  const row = FALLBACK_MATRIX.find((b) => b.build === String(build).toUpperCase());
  if (!row) return [];
  return failedPrimary ? [...row.fallbacks] : [row.primary, ...row.fallbacks];
}

export interface SelfDevVerdict {
  allowed: boolean;
  reason: string;
  branch: string;
}

/**
 * Self-dev policy: development and testing happen on `dev`. `main` is only
 * updated through an explicit reviewed PR from `dev` after background tests.
 */
export function guardSelfDev(
  branch: string,
  opts: { reviewed?: boolean; target?: string; testsGreen?: boolean } = {},
): SelfDevVerdict {
  const b = String(branch || '').trim();
  if (!b) return { allowed: false, reason: 'branch name is required', branch: b };
  if (b === STABLE_BRANCH || b === 'master') {
    return { allowed: false, reason: 'self-development never pushes directly to main — open a reviewed PR from dev', branch: b };
  }
  if (b !== DEV_BRANCH) {
    return { allowed: false, reason: `self-development happens on ${DEV_BRANCH}; test there before opening a reviewed PR to ${STABLE_BRANCH}`, branch: b };
  }
  const target = opts.target == null ? null : String(opts.target);
  if (target != null && target !== STABLE_BRANCH && target !== DEV_BRANCH) {
    return { allowed: false, reason: `self-dev target must be ${DEV_BRANCH} or ${STABLE_BRANCH}`, branch: b };
  }
  if (target === STABLE_BRANCH && opts.reviewed !== true) {
    return { allowed: false, reason: 'merging dev into main requires an explicit reviewed PR', branch: b };
  }
  if (target === STABLE_BRANCH && opts.testsGreen === false) {
    return { allowed: false, reason: 'dev must pass background tests before merging into main', branch: b };
  }
  return { allowed: true, reason: 'dev branch policy satisfied', branch: b };
}

export interface ReleaseInput {
  version: string;
  tag: string;
  assets: Array<{ name: string; sha256?: string }>;
  docs: { version: string; readmes: number; guide: boolean };
  builds: string[];
}

export interface ReleaseCheck {
  ok: boolean;
  problems: string[];
  requiredAssets: string[];
}

export function verifyRelease(input: ReleaseInput): ReleaseCheck {
  const problems: string[] = [];
  const v = String(input?.version || '');
  if (v !== TARGET_VERSION) problems.push(`version must be ${TARGET_VERSION}, got "${v}"`);
  if (String(input?.tag || '') !== `v${TARGET_VERSION}`) problems.push(`tag must be v${TARGET_VERSION}`);
  const assets = Array.isArray(input?.assets) ? input.assets : [];
  const names = assets.map((a) => a.name);
  const requiredAssets = [
    `OLYMPUS-${TARGET_VERSION}-linux-x86_64.AppImage`,
    'latest-linux.yml',
    `OLYMPUS-${TARGET_VERSION}-android.apk`,
    `SHA256SUMS-v${TARGET_VERSION}.txt`,
  ];
  for (const req of requiredAssets) {
    if (!names.includes(req)) problems.push(`missing release asset: ${req}`);
  }
  for (const a of assets) {
    if (a.sha256 != null && !/^[a-f0-9]{64}$/.test(a.sha256)) problems.push(`invalid sha256 for ${a.name}`);
  }
  if (String(input?.docs?.version || '') !== TARGET_VERSION) problems.push(`docs version must be ${TARGET_VERSION}`);
  if (Number(input?.docs?.readmes) !== 9) problems.push('all 9 READMEs must be regenerated');
  if (input?.docs?.guide !== true) problems.push('guide must be regenerated');
  for (const b of ['A', 'B', 'C', 'D']) {
    if (!(input?.builds || []).includes(b)) problems.push(`build ${b} fallback not tested`);
  }
  return { ok: problems.length === 0, problems, requiredAssets };
}

export function release020Config() {
  return {
    schema: RELEASE_020_SCHEMA,
    targetVersion: TARGET_VERSION,
    fallbackMatrix: FALLBACK_MATRIX,
    selfDev: {
      branch: DEV_BRANCH,
      branchPrefix: SELF_DEV_BRANCH_PREFIX,
      stableBranch: STABLE_BRANCH,
      directMainPush: false,
      reviewRequired: true,
      backgroundTestsRequired: true,
      fallback: 'last stable tag',
    },
    rules: {
      release: `version ${TARGET_VERSION} + annotated tag v${TARGET_VERSION} + AppImage/latest-linux.yml/APK/SHA256SUMS + 9 READMEs + guide`,
      fallback: 'builds A–D fall back to a subscription-safe lane or local — never automatic pay-as-you-go',
      selfDev: 'self-development only on dev with background tests and a reviewed PR to main',
    },
  };
}
