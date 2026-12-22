/**
 * Effective user/project roots for the skills and MCP screens.
 *
 * The packaged AppImage runs from a read-only squashfs mount. Its bundled
 * opencode.json is the clean-install template (0 MCP) and it has no
 * .opencode/skills; the user's arsenal lives in the active project and in
 * ~/.config/opencode. These helpers resolve the real, writable surfaces
 * without leaking or copying private skills into the public bundle.
 *
 * License: AGPL-3.0-or-later.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findOlympusRoot } from './opencode-spawn';
import { getActiveProject } from './project-context';

export function userOpencodeDir(): string {
  return path.join(os.homedir(), '.config', 'opencode');
}

export function userOpencodeConfigPath(): string {
  return path.join(userOpencodeDir(), 'opencode.json');
}

export function userSkillsRoot(): string {
  return path.join(userOpencodeDir(), 'skills');
}

export function activeProjectPath(): string | null {
  try {
    const project = getActiveProject();
    return project?.path && fs.existsSync(project.path) ? project.path : null;
  } catch {
    return null;
  }
}

export function activeProjectSkillsRoot(): string | null {
  const project = activeProjectPath();
  return project ? path.join(project, '.opencode', 'skills') : null;
}

export type SkillRoot = { root: string; real: string; source: 'project' | 'olympus' | 'user' | 'cwd' };

/** Ordered skill roots: active project first, then OLYMPUS root, user config, cwd. */
export function arsenalSkillRoots(): SkillRoot[] {
  const out: SkillRoot[] = [];
  const add = (root: string | null | undefined, source: SkillRoot['source']) => {
    if (!root) return;
    try {
      const real = fs.realpathSync(root);
      if (!fs.statSync(real).isDirectory()) return;
      if (out.some((r) => r.real === real)) return;
      out.push({ root, real, source });
    } catch { /* absent or unreadable */ }
  };
  add(activeProjectSkillsRoot(), 'project');
  try { add(path.join(findOlympusRoot(), '.opencode', 'skills'), 'olympus'); } catch { /* no root */ }
  add(userSkillsRoot(), 'user');
  add(path.join(process.cwd(), '.opencode', 'skills'), 'cwd');
  return out;
}

/** Where a newly authored skill is written: active project, else user config. */
export function skillWriteRoot(): string {
  const projectRoot = activeProjectSkillsRoot();
  if (projectRoot) {
    try {
      fs.mkdirSync(projectRoot, { recursive: true });
      fs.accessSync(projectRoot, fs.constants.W_OK);
      return projectRoot;
    } catch { /* fall back to user config */ }
  }
  const user = userSkillsRoot();
  fs.mkdirSync(user, { recursive: true });
  return user;
}

function readMcpCount(file: string): number {
  try {
    const cfg = JSON.parse(fs.readFileSync(file, 'utf-8'));
    return cfg?.mcp && typeof cfg.mcp === 'object' ? Object.keys(cfg.mcp).length : 0;
  } catch { return 0; }
}

/**
 * The writable opencode.json that owns the MCP arsenal for this runtime.
 * - Dev/source checkout: the repository opencode.json (the existing behavior).
 * - Packaged AppImage: the bundled opencode.json is read-only; use the
 *   user's global ~/.config/opencode/opencode.json (the file OpenCode reads).
 * A root whose config has zero MCPs is skipped when the user config already
 * carries servers, so the packaged clean-install template cannot hide them.
 */
export function effectiveMcpRoot(): string {
  const userDir = userOpencodeDir();
  const userCfg = userOpencodeConfigPath();
  const userCount = readMcpCount(userCfg);
  const candidates: string[] = [];
  try { candidates.push(findOlympusRoot()); } catch { /* ignore */ }
  candidates.push(process.cwd());
  for (const dir of candidates) {
    const file = path.join(dir, 'opencode.json');
    try {
      fs.accessSync(file, fs.constants.W_OK);
      const packagedBundle = dir.includes('/resources/next-standalone') || dir.startsWith('/tmp/.mount_');
      if (packagedBundle && userCount > 0) continue;
      return dir;
    } catch { /* read-only or missing — try next */ }
  }
  if (fs.existsSync(userCfg)) return userDir;
  try { return findOlympusRoot(); } catch { return process.cwd(); }
}
