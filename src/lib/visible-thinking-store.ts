/** Best-effort operational evidence. No provider payloads, prompts or paths. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { withFileLock } from './atomic-json';
import { readLaneFile } from './project-lane';
import {
  buildVisibleThinking, normalizeVisibleEvent, type VisibleEvent, type VisibleEventInput,
  type VisibleThinkingOptions,
} from './visible-thinking';
export { VISIBLE_THINKING_SCHEMA } from './visible-thinking';

function visibleThinkingFile(home?: string) {
  return path.join(home || process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus'), 'visible-thinking.jsonl');
}

export function publishVisibleStage(input: VisibleEventInput, opts: { home?: string; now?: number } = {}) {
  try {
    const event = normalizeVisibleEvent(input, opts.now ?? Date.now());
    if (!event?.project || (!event.campaignId && !event.turnId)) return null;
    const file = visibleThinkingFile(opts.home);
    fs.mkdirSync(path.dirname(file), {recursive:true});
    withFileLock(`${file}.lock`, () => {
      if (fs.existsSync(file)) {
        const stat = fs.lstatSync(file);
        if (!stat.isFile()) return;
        if (stat.size >= 1024 * 1024) fs.renameSync(file, `${file}.1`);
      }
      fs.appendFileSync(file, `${JSON.stringify(event)}\n`, {mode:0o600});
    }, {timeoutMs: 20});
    return event;
  } catch { return null; }
}

function eventsForProject(project: string, home?: string) {
  const events: VisibleEvent[] = [];
  const file = visibleThinkingFile(home);
  for (const name of [`${file}.1`, file]) {
    try {
      if (!fs.lstatSync(name).isFile()) continue;
      for (const line of fs.readFileSync(name, 'utf8').split('\n')) {
        if (!line) continue;
        try {
          const raw = JSON.parse(line);
          if (raw.project !== project || !Number.isFinite(Date.parse(raw.ts))) continue;
          const event = normalizeVisibleEvent(raw);
          if (event && (event.turnId || event.campaignId)) events.push(event);
        } catch { /* incomplete line */ }
      }
    } catch { /* absent or rotated */ }
  }
  return events;
}

/** Only inspect numeric fields and counts, even on user-edited plans. */
export function planStages(plan: unknown): VisibleEventInput[] {
  const hops = (plan as {hops?: {budgetTokens?: number; artifacts?: unknown[]}[]})?.hops;
  if (!Array.isArray(hops) || !hops.length) return [];
  let ceiling = 0, known = 0, artifacts = 0;
  for (const hop of hops) {
    if (Array.isArray(hop?.artifacts)) artifacts += hop.artifacts.length;
    if (typeof hop?.budgetTokens === 'number' && Number.isSafeInteger(hop.budgetTokens) && hop.budgetTokens > 0) {
      ceiling += hop.budgetTokens;
      known++;
    }
  }
  return [
    {stage:'plan', status:'done', summary:`Plan: ${hops.length} hops, ${artifacts} declared artifacts.`, tags:['SOURCE']},
    {stage:'budget', status:known ? 'done' : 'pending', tags:['SOURCE'],
      summary:known ? `${known}/${hops.length} hops declare a combined ceiling of ${ceiling} output tokens.` : 'No explicit hop token ceiling.',
      detail:['Declared limits do not establish a reservation or actual spend.']},
  ];
}

function legacyPlan(lane: string): VisibleEventInput[] {
  // Old telemetry has no campaign key. Reused hop IDs are not evidence.
  try {
    const plan = JSON.parse(readLaneFile(lane, 'dispatch-plan.json'));
    const ts = fs.statSync(path.join(lane,'dispatch-plan.json')).mtime.toISOString();
    return planStages(plan).map(event => ({...event, ts}));
  } catch { return []; }
}

export function readVisibleThinking(lane: string, opts: VisibleThinkingOptions & { home?: string; turnId?: string | null } = {}) {
  const project = path.basename(lane);
  const all = eventsForProject(project, opts.home);
  const options = {mode:opts.mode, now:opts.now ?? Date.now()};
  if (!all.length && !opts.turnId && !opts.campaignId) return buildVisibleThinking(legacyPlan(lane), options);
  const candidates = all.filter(e => (!opts.turnId || e.turnId === opts.turnId) && (!opts.campaignId || e.campaignId === opts.campaignId));
  const latest = candidates.at(-1);
  if (!latest) return buildVisibleThinking([], options);
  const turn = latest.turnId;
  const campaign = latest.campaignId ?? candidates.filter(e => e.turnId === turn && e.campaignId).at(-1)?.campaignId;
  const scoped = all.filter(e => e.turnId === turn && (e.campaignId === campaign || (!e.campaignId && turn)));
  return buildVisibleThinking(scoped, options);
}
