#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
function check(name, condition, detail = '') {
  if (condition) console.log(`PASS  ${name}`);
  else {
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
    failures.push(name);
  }
}
function source(relative) {
  return fs.readFileSync(path.join(ROOT, relative), 'utf8');
}

const studio = source('src/components/olympus/immersive-panel.tsx');
check(
  'Pattern Studio exits with Escape and its close control is clickable',
  /event\.key === 'Escape'/.test(studio)
    && /WebkitAppRegion:\s*'no-drag'/.test(studio)
    && /aria-label="Close pattern studio"/.test(studio),
);

const supervisor = source('src/lib/hop-runtime/supervisor.ts');
check(
  'packaged detached walker prefers bundled CJS and runs tsx cli.mjs when the executable shim is absent',
  /walk-lane\.cjs/.test(supervisor)
    && /node_modules', 'tsx', 'dist', 'cli\.mjs'/.test(supervisor)
    && /prefix: \[tsxCli\]/.test(supervisor),
);

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-v0154-activity-'));
const previousVault = process.env.OLYMPUS_VAULT;
try {
  const vault = path.join(temp, 'vault');
  const lane = path.join(vault, '02_Projects', 'alpha');
  fs.mkdirSync(lane, { recursive: true });
  process.env.OLYMPUS_VAULT = vault;
  const activity = await import('../src/lib/god-activity.ts');
  fs.writeFileSync(path.join(lane, 'dispatch-plan.json'), JSON.stringify({
    hops: [{ id: 'planned-hop', god: 'apollo', artifacts: ['plan.md'], prompt: 'private prompt text' }],
  }));
  fs.writeFileSync(path.join(lane, '.olympus-hop-state.json'), JSON.stringify({
    completed: [], parked: null,
    inFlight: [{ hopId: 'active-hop', god: 'athena', startedAt: '2026-12-17T00:00:00.000Z', status: 'running' }],
  }));
  fs.writeFileSync(path.join(lane, '.olympus-hop-telemetry.jsonl'), [
    JSON.stringify({ ts: '2026-12-17T00:00:01.000Z', hop: 'done-hop', god: 'apollo', status: 'completed', tokensIn: 10, tokensOut: 20, artifacts: ['result.md'] }),
    JSON.stringify({ ts: '2026-12-17T00:00:02.000Z', hop: 'bad-hop', god: 'apollo', status: 'PRIVATE_STATUS_CANARY', tokensIn: null, tokensOut: null }),
  ].join('\n') + '\n');
  const feed = path.join(vault, '06_Activity_Feed', 'live.jsonl');
  fs.mkdirSync(path.dirname(feed), { recursive: true });
  fs.writeFileSync(feed, `${JSON.stringify({
    ts: '2026-12-17T00:00:03.000Z',
    god: 'apollo',
    action: 'response',
    project: 'alpha',
    msg: 'PRIVATE_ACTIVITY_CANARY',
  })}\n`);
  const snapshot = activity.readGodActivity({ vaultRoot: vault, project: 'alpha', now: Date.parse('2026-12-17T00:01:00Z') });
  check(
    'god activity combines planned, in-flight and measured work within the selected project',
    snapshot.projects.length === 1
      && snapshot.projects[0] === 'alpha'
      && snapshot.gods.apollo.counts.planned === 1
      && snapshot.gods.apollo.counts.completed === 1
      && snapshot.gods.apollo.tokens.total === 30
      && snapshot.gods.athena.status === 'working',
    JSON.stringify({ projects: snapshot.projects, apollo: snapshot.gods.apollo.counts, athena: snapshot.gods.athena.status }),
  );
  const serialized = JSON.stringify(snapshot);
  check(
    'god activity omits raw prompts, free-form activity messages and untrusted statuses',
    !serialized.includes('private prompt text')
      && !serialized.includes('PRIVATE_ACTIVITY_CANARY')
      && !serialized.includes('PRIVATE_STATUS_CANARY'),
  );
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
  if (previousVault === undefined) delete process.env.OLYMPUS_VAULT;
  else process.env.OLYMPUS_VAULT = previousVault;
}

const activityRoute = source('src/app/api/olympus/god-activity/route.ts');
const activityUi = source('src/components/olympus/god-live-activity.tsx');
check(
  'god activity is read-auth-only and project scope is validated',
  /export async function GET/.test(activityRoute)
    && /requireReadAuth\(req\)/.test(activityRoute)
    && /raw\.includes\('\.\.'\)/.test(activityRoute)
    && !/export async function (POST|PUT|DELETE)/.test(activityRoute)
    && /\/api\/olympus\/god-activity\?project=/.test(activityUi),
);
check(
  'god activity failures expose a generic message instead of filesystem details',
  /error:\s*'god activity unavailable'/.test(activityRoute)
    && !/e\?\.message/.test(activityRoute),
);

const browserSecurity = source('electron/browser-security.ts');
const electronMain = source('electron/main.ts');
const browserUi = source('src/components/olympus/browser-box.tsx');
const store = source('src/lib/olympus-store.ts');
const screenStage = source('src/components/olympus/screen-stage.tsx');
const surfaceStage = source('src/components/olympus/surface-stage.tsx');
const activityBar = source('src/components/olympus/activity-bar.tsx');
check(
  'BrowserBox is sandboxed in a dedicated Electron session with bounded tracker blocking',
  /BROWSER_SESSION_PARTITION/.test(browserSecurity)
    && /setPermissionRequestHandler/.test(browserSecurity)
    && /onBeforeRequest/.test(browserSecurity)
    && /webPreferences\.sandbox = true/.test(browserSecurity)
    && /session\.fromPartition\(BROWSER_SESSION_PARTITION\)/.test(electronMain)
    && /installBrowserBoxSecurity/.test(electronMain)
    && /partition:\s*'persist:olympus-browserbox-v1'/.test(browserUi)
    && /'browser'/.test(store)
    && /BrowserBox/.test(screenStage)
    && /browser:\s*Globe2/.test(activityBar)
    && /\{ kind: 'browser'/.test(activityBar)
    && /data-market-browser/.test(surfaceStage) && /<BrowserBox compact/.test(surfaceStage),
);

const craft = source('src/components/olympus/craft-apps-panel.tsx');
check(
  'Craft lets the user choose the web build or native app explicitly',
  /install\(a, 'web'\)/.test(craft)
    && /install\(a, 'native'\)/.test(craft)
    && /craft\.webBtn/.test(craft)
    && /craft\.nativeBtn/.test(craft),
);

const releaseDry = source('scripts/push-release-dry.mjs');
const version = source('VERSION').trim();
const readmeCodes = ['en', 'pt-BR', 'es', 'fr', 'de', 'ja', 'zh', 'ar'];
const referencedDiagrams = new Set();
for (const code of readmeCodes) {
  const file = code === 'en' ? 'README.md' : `README.${code}.md`;
  const readme = source(file);
  for (const match of readme.matchAll(/public\/diagrams\/((?:screens|guide|core-flow)-[A-Za-z-]+\.svg)/g)) {
    referencedDiagrams.add(match[1]);
  }
}
check(
  'push dry validates current diagrams referenced by every localized README',
  referencedDiagrams.size === 3
    && ['screens-en.svg', 'guide-en.svg', 'core-flow-en.svg'].every((name) => referencedDiagrams.has(name))
    && [...referencedDiagrams].every((name) => fs.readFileSync(path.join(ROOT, 'public/diagrams', name), 'utf8').includes(`v${version}`))
    && /referencedDiagrams/.test(releaseDry)
    && !/for \(const code of \['en', 'pt-BR'/.test(releaseDry),
);

const releaseWorkflow = source('.github/workflows/release.yml');
check(
  'release CI validates candidate branches and cannot create or overwrite a release',
  releaseWorkflow.includes('olympus/release/v*')
    && releaseWorkflow.includes('contents: read')
    && !/gh release (create|edit|upload)|--clobber/.test(releaseWorkflow)
    && releaseWorkflow.includes('latest-linux.yml'),
);
check(
  'the public installer catalogue is excluded from both packaged copies',
  source('electron-builder.yml').includes('!public/releases.json')
    && source('scripts/after-pack.cjs').includes("'public', 'releases.json'"),
);
check(
  'the standalone smoke guard runs before background modules load',
  /if \(process\.env\.OLYMPUS_VERIFY_BOOT === '1'\) return;[\s\S]*import\('\.\/instrumentation-node'\)/.test(source('src/instrumentation.ts')),
);

if (failures.length) {
  console.error(`\nv0.1.54 feature checks: ${failures.length} failure(s)`);
  process.exit(1);
}
console.log('\nv0.1.54 feature checks: all passed');
