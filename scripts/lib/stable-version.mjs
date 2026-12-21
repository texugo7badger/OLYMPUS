import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// Before promotion the existing stable evidence must stay byte-for-byte
// unchanged. A normal check (including CI and the final release check)
// always requires the current version. Never invent results to bootstrap it.
export function stableVersion(version) {
  if (process.env.OLYMPUS_PRE_PROMOTION !== '1') return version;
  const previous = execFileSync('git', ['show', 'HEAD:public/stable.json'], { encoding: 'utf8' });
  const prior = JSON.parse(previous);
  if (previous !== readFileSync('public/stable.json', 'utf8') || prior.stable !== true ||
      prior.tests?.fail !== 0 || !prior.tests.pass || prior.tag !== `v${prior.version}` ||
      prior.version.localeCompare(version, 'en', { numeric: true }) >= 0) {
    throw new Error('Pre-promotion requires the previous unmodified green release');
  }
  return prior.version;
}
