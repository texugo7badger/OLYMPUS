/**
 * Public defaults and optional local-only portfolio probe targets.
 * License: AGPL-3.0-or-later.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEFAULTS = {
  hosts: ['https://7badger.com', 'https://www.7badger.com', 'https://olympus.7badger.com'],
  subdomains: ['www', 'olympus'],
};

function validHost(value) {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch { return false; }
}

function validSubdomain(value) {
  return typeof value === 'string' && /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(value);
}

export function loadPortfolioProbeConfig(options = {}) {
  const explicit = options.configFile ?? process.env.OLYMPUS_PORTFOLIO_PROBE_CONFIG;
  const file = explicit || path.join(ROOT, '.olympus', 'sessions', 'portfolio-probe.json');
  if (!fs.existsSync(file)) {
    if (!options.configFile && process.env.OLYMPUS_PORTFOLIO_PROBE_CONFIG) {
      throw new Error('invalid portfolio probe configuration');
    }
    return { hosts: [...DEFAULTS.hosts], subdomains: [...DEFAULTS.subdomains] };
  }
  let config;
  try { config = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { throw new Error('invalid portfolio probe configuration'); }
  if (!config || !Array.isArray(config.hosts) || !config.hosts.length || config.hosts.length > 100 ||
      !config.hosts.every(validHost) || !Array.isArray(config.subdomains) || config.subdomains.length > 100 ||
      !config.subdomains.every(validSubdomain)) {
    throw new Error('invalid portfolio probe configuration');
  }
  return { hosts: config.hosts, subdomains: config.subdomains };
}
