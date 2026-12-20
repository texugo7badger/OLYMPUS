/**
 * isolation-profiles.ts — v0.1.66: optional recommended isolation profiles
 * (default OFF), inspired by ai-jail.
 *
 * A visible, user-defined permission policy for desktop and VPS: default-deny
 * sensitive paths and commands, an allow list, documented limits and a kill
 * switch. This is an advisory permission policy, not an OS sandbox. Default
 * off: with the flag/state disabled nothing changes and actions are allowed.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
export const ISOLATION_SCHEMA = 'olympus.isolation/1';
export type IsolationProfileId = 'desktop' | 'vps';

export interface IsolationProfile {
  id: IsolationProfileId;
  title: string;
  description: string;
  denyPaths: string[];
  denyCommands: string[];
  allowPaths: string[];
  allowCommands: string[];
}

export const ISOLATION_PROFILES: Record<IsolationProfileId, IsolationProfile> = {
  desktop: {
    id: 'desktop',
    title: 'Desktop — recommended',
    description: 'Default-deny sensitive home paths and destructive commands while keeping the project workspace writable.',
    denyPaths: ['~/.ssh', '~/.aws', '~/.gnupg', '~/.config/gh', '~/.olympus/session-token', '**/.env', '**/.env.*', '**/*.pem', '**/*.key'],
    denyCommands: ['rm -rf /', 'rm -rf ~', 'sudo ', 'curl ', 'wget ', 'chmod 777', 'git push --force', 'git reset --hard', 'dd if='],
    allowPaths: ['<project lane root>', '~/OLYMPUS-VAULT/02_Projects/**'],
    allowCommands: ['node ', 'npm ', 'npx ', 'git status', 'git diff', 'git log', 'ls ', 'cat ', 'rg '],
  },
  vps: {
    id: 'vps',
    title: 'VPS — recommended',
    description: 'Stricter profile for a remote host: denies credential stores, package-manager mutations and network exfiltration patterns.',
    denyPaths: ['/etc/shadow', '/etc/sudoers', '~/.ssh', '~/.aws', '~/.gnupg', '~/.olympus/session-token', '**/.env', '**/.env.*', '**/*.pem', '**/*.key'],
    denyCommands: ['rm -rf /', 'rm -rf ~', 'sudo ', 'curl ', 'wget ', 'chmod 777', 'git push --force', 'git reset --hard', 'dd if=', 'apt ', 'systemctl ', 'docker run --privileged'],
    allowPaths: ['<project lane root>', '~/OLYMPUS-VAULT/02_Projects/**'],
    allowCommands: ['node ', 'npm ', 'npx ', 'git status', 'git diff', 'git log', 'ls ', 'cat ', 'rg '],
  },
};

export const ISOLATION_LIMITS = [
  'advisory permission policy, not an OS sandbox',
  'does not isolate processes, network or filesystem syscalls',
  'default OFF: disabled profiles allow every action unchanged',
  'kill switch (OLYMPUS_ISOLATION_KILL=1 or POST kill) disables enforcement immediately',
];

export interface IsolationState {
  enabled: boolean;
  profile: IsolationProfileId;
  killed?: boolean;
  updatedAt?: string;
}

export function isolationKillSwitch(env: Record<string, string | undefined> = process.env): boolean {
  return env.OLYMPUS_ISOLATION_KILL === '1';
}

export function isolationEnabled(env: Record<string, string | undefined> = process.env, state?: IsolationState | null): boolean {
  if (isolationKillSwitch(env)) return false;
  if (env.OLYMPUS_ISOLATION === '0') return false;
  return Boolean(state?.enabled && !state?.killed);
}

export function visiblePolicy(profileId: IsolationProfileId = 'desktop', opts: { env?: Record<string, string | undefined>; state?: IsolationState | null } = {}) {
  const profile = ISOLATION_PROFILES[profileId] ?? ISOLATION_PROFILES.desktop;
  const kill = isolationKillSwitch(opts.env ?? process.env);
  return {
    schema: ISOLATION_SCHEMA,
    defaultOff: true,
    enabled: isolationEnabled(opts.env ?? process.env, opts.state),
    killSwitch: kill,
    profile,
    limits: [...ISOLATION_LIMITS],
    killSwitchControls: { env: 'OLYMPUS_ISOLATION_KILL=1', api: 'POST /api/olympus/isolation { action: "kill", confirm: true }' },
  };
}

function pathMatches(pattern: string, value: string): boolean {
  const norm = value.replace(/\\/g, '/').trim();
  const p = pattern.trim();
  if (p.startsWith('**/')) {
    const suffix = p.slice(3);
    if (suffix.startsWith('.')) return norm.split('/').some((part) => part.startsWith(suffix.replace('*', '')));
    return norm.includes(suffix.replace('*', ''));
  }
  if (p.endsWith('*')) return norm.startsWith(p.slice(0, -1));
  return norm === p || norm.startsWith(p + '/');
}

function commandMatches(pattern: string, value: string): boolean {
  const norm = value.toLowerCase().replace(/\s+/g, ' ').trim();
  const p = pattern.toLowerCase().trim();
  if (p.endsWith(' ')) return norm.startsWith(p.trim()) || norm === p.trim();
  if (p.endsWith('*')) return norm.startsWith(p.slice(0, -1));
  return norm === p || norm.startsWith(p + ' ') || norm.includes(p);
}

export function evaluateIsolation(
  profileId: IsolationProfileId,
  action: { kind: 'path' | 'command'; value: string },
  opts: { env?: Record<string, string | undefined>; state?: IsolationState | null } = {},
): { allowed: boolean; reason: string; profile: IsolationProfileId; enabled: boolean } {
  const enabled = isolationEnabled(opts.env ?? process.env, opts.state);
  const profile = ISOLATION_PROFILES[profileId] ?? ISOLATION_PROFILES.desktop;
  if (!enabled) return { allowed: true, reason: isolationKillSwitch(opts.env ?? process.env) ? 'kill-switch' : 'isolation-disabled-default-off', profile: profile.id, enabled: false };
  const value = String(action.value || '');
  if (action.kind === 'path') {
    for (const deny of profile.denyPaths) {
      if (pathMatches(deny, value)) return { allowed: false, reason: `default-deny path: ${deny}`, profile: profile.id, enabled: true };
    }
    return { allowed: true, reason: 'allowed-by-policy', profile: profile.id, enabled: true };
  }
  for (const deny of profile.denyCommands) {
    if (commandMatches(deny, value)) return { allowed: false, reason: `default-deny command: ${deny.trim()}`, profile: profile.id, enabled: true };
  }
  return { allowed: true, reason: 'allowed-by-policy', profile: profile.id, enabled: true };
}
