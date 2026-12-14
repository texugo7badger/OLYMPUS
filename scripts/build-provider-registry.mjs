#!/usr/bin/env node
/**
 * build-provider-registry.mjs — v0.1.46.
 *
 * Builds `prices/providers.json` from the canonical guide data block
 * (`DTA.subs`) plus the verified GO model-limit table. The output is weekly
 * versioned DATA with a content hash; no provider quota is invented.
 *
 * Usage: npx tsx scripts/build-provider-registry.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGuide } from './guide-data.mjs';
import { buildProviderRegistry } from '../src/lib/provider-registry.ts';
import { GO_LIMITS } from '../src/lib/go-usage.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'prices', 'providers.json');
const guide = readGuide();
const generatedAt = String(guide.data.f0?.generated_at || `${guide.data.launch}T00:00:00Z`);
const rows = Array.isArray(guide.data.subs) ? guide.data.subs : [];

const providers = rows.map((row) => {
  const id = String(row[0] || '').trim();
  const label = String(row[1] || id);
  const providerLabel = String(row[2] || '');
  const priceUsd = Number.isFinite(Number(row[3])) ? Number(row[3]) : null;
  const period = String(row[5] || 'month');
  const docs = String(row[6] || '');
  const kind = id === 'local' ? 'local' : id === 'zen' ? 'api' : 'subscription';
  const limits = id === 'go' ? GO_LIMITS.go
    : id === 'go_plus' ? GO_LIMITS['go-plus']
    : id === 'go_teams' ? GO_LIMITS['go-teams']
    : null;
  return {
    id,
    label: providerLabel ? `${label} (${providerLabel})` : label,
    kind,
    plans: [{
      id,
      label,
      priceUsd,
      billingPeriod: period,
      state: 'estimated',
      source: docs ? { url: docs, fetchedAt: generatedAt, tag: 'SOURCE' } : null,
      windows: {},
      ...(limits ? { limits } : {}),
    }],
  };
});

if (providers.length === 0) throw new Error('DTA.subs is empty — refusing to write an empty registry');
const registry = buildProviderRegistry(providers, generatedAt);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `${JSON.stringify(registry, null, 2)}\n`);
console.log(`provider registry written — ${providers.length} providers · ${registry.hash.slice(0, 21)}…`);
