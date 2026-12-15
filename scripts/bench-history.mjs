#!/usr/bin/env -S npx tsx
/** Anonymous event baseline. No model calls, project names, prompts or prices. */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { getVaultRoot } from '../src/lib/vault-root.ts';
import { readLaneFile, resolveProjectLane } from '../src/lib/project-lane.ts';

const sha = value => createHash('sha256').update(value).digest('hex');
const count = n => Number.isSafeInteger(n) && n >= 0;

export function collectHistory(vault = getVaultRoot()) {
  const hashes = [], durations = [], timestamps = [];
  const totals = { events:0, completed:0, parked:0, projectHopPairs:0, withTokens:0,
    tokensIn:0, tokensOut:0, goEvents:0, openaiEvents:0, invalidRows:0 };
  const projects = fs.readdirSync(path.join(vault,'02_Projects'),{withFileTypes:true}).filter(d => d.isDirectory());
  for (const dir of projects) {
    const resolved = resolveProjectLane(vault,dir.name);
    if (!resolved.ok) continue;
    let raw;
    try { raw = readLaneFile(resolved.lane,'.olympus-hop-telemetry.jsonl'); }
    catch (e) {
      if (e.code === 'ENOENT') continue;
      throw new Error('Telemetry source unreadable or unsafe');
    }
    hashes.push(sha(raw));
    const ids = new Set();
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue;
      let r;
      try { r = JSON.parse(line); } catch { totals.invalidRows++; continue; }
      const ts = Date.parse(r?.ts);
      if (!Number.isFinite(ts) || typeof r.hop !== 'string' || typeof r.status !== 'string') {
        totals.invalidRows++;
        continue;
      }
      ids.add(r.hop);
      timestamps.push(ts);
      totals.events++;
      if (r.status === 'completed') totals.completed++;
      if (r.status.startsWith('parked')) totals.parked++;
      if (String(r.lane).startsWith('opencode-go/')) totals.goEvents++;
      if (String(r.lane).startsWith('openai/')) totals.openaiEvents++;
      if (count(r.tokensIn) && count(r.tokensOut)) {
        totals.withTokens++;
        totals.tokensIn += r.tokensIn;
        totals.tokensOut += r.tokensOut;
      }
      if (Number.isFinite(r.durationMs) && r.durationMs >= 0) durations.push(r.durationMs);
    }
    totals.projectHopPairs += ids.size;
  }
  timestamps.sort((a,b)=>a-b);
  durations.sort((a,b)=>a-b);
  const day = n => n === undefined ? null : new Date(n).toISOString().slice(0,10);
  const rank = p => durations[Math.ceil(durations.length*p)-1] ?? null;
  return {schema:'olympus.hop-history/1', sourceSha256:sha(hashes.sort().join('')),
    measured:{projects:projects.length,files:hashes.length,first:day(timestamps[0]),last:day(timestamps.at(-1))},
    ...totals, durationCount:durations.length, p50Ms:rank(.5), p95Ms:rank(.95),
    quantile:'nearest-rank', spendUsd:null, unit:'event', status:'historical-candidate'};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(collectHistory(),null,2));
}
