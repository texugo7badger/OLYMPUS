/**
 * appimage-links.ts — v0.1.58: keep the AppImage launcher aliases valid.
 *
 * electron-updater's AppImageUpdater replaces the running AppImage with the
 * new versioned file (`OLYMPUS-<version>-linux-x86_64.AppImage`) and removes
 * the old one. The desktop launcher (`~/.local/bin/olympus`) runs
 * `OLYMPUS-current.AppImage`, so without this repair the alias chain points
 * to the deleted file and the app never opens again.
 *
 * The helpers are idempotent, never overwrite a regular file placed by the
 * user, and only touch `OLYMPUS-*.AppImage` symlinks in the AppImage folder.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';

export interface LinkRepairResult {
  ok: boolean;
  dir: string;
  target: string;
  currentLink: string;
  versionLink: string | null;
  changed: string[];
  removed: string[];
  skipped: string[];
}

const APPIMAGE_ALIAS = /^OLYMPUS-.*\.AppImage$/i;
const VERSIONED = /^OLYMPUS-(\d+\.\d+\.\d+)(?:-verified|-linux-x86_64)?\.AppImage$/i;

export function versionFromAppImageName(name: string): string | null {
  const match = VERSIONED.exec(name);
  return match ? match[1] : null;
}

function replaceSymlink(linkPath: string, targetName: string, changed: string[], skipped: string[]): void {
  let stat: fs.Stats | null = null;
  try { stat = fs.lstatSync(linkPath); } catch { stat = null; }
  if (stat && !stat.isSymbolicLink()) {
    // Never destroy a regular file the user may have placed there.
    skipped.push(linkPath);
    return;
  }
  if (stat) {
    try {
      if (fs.readlinkSync(linkPath) === targetName) return;
    } catch { /* broken link — replace it */ }
  }
  const tmp = `${linkPath}.tmp-${process.pid}`;
  try { fs.unlinkSync(tmp); } catch { /* absent */ }
  fs.symlinkSync(targetName, tmp);
  fs.renameSync(tmp, linkPath);
  changed.push(linkPath);
}

/**
 * Point `OLYMPUS-current.AppImage` and `OLYMPUS-<version>.AppImage` at the
 * real versioned AppImage, and remove dangling OLYMPUS AppImage aliases.
 */
export function updateAppImageLinks(targetFile: string): LinkRepairResult {
  const result: LinkRepairResult = {
    ok: false, dir: '', target: '', currentLink: '', versionLink: null,
    changed: [], removed: [], skipped: [],
  };
  try {
    if (!targetFile || typeof targetFile !== 'string') return result;
    const real = fs.realpathSync(targetFile);
    if (!fs.statSync(real).isFile()) return result;
    const dir = path.dirname(real);
    const base = path.basename(real);
    result.dir = dir;
    result.target = base;
    const currentLink = path.join(dir, 'OLYMPUS-current.AppImage');
    result.currentLink = currentLink;

    // Remove dangling OLYMPUS-*.AppImage symlinks (e.g. the old version alias
    // whose target the updater deleted). Never touch the current link here.
    try {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isSymbolicLink() || !APPIMAGE_ALIAS.test(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (full === currentLink) continue;
        try {
          const linkTarget = fs.readlinkSync(full);
          const resolved = path.resolve(dir, linkTarget);
          if (!fs.existsSync(resolved)) {
            fs.unlinkSync(full);
            result.removed.push(full);
          }
        } catch { /* unreadable link — leave it */ }
      }
    } catch { /* directory listing failure is non-fatal */ }

    replaceSymlink(currentLink, base, result.changed, result.skipped);
    const version = versionFromAppImageName(base);
    if (version) {
      const versionLink = path.join(dir, `OLYMPUS-${version}.AppImage`);
      result.versionLink = versionLink;
      if (path.resolve(versionLink) !== real) {
        replaceSymlink(versionLink, base, result.changed, result.skipped);
      }
    }
    try {
      result.ok = fs.existsSync(currentLink) && fs.realpathSync(currentLink) === real;
    } catch {
      result.ok = false;
    }
    return result;
  } catch {
    return result;
  }
}

/** Repair aliases for the running AppImage (process.env.APPIMAGE). */
export function repairLinksFromEnv(appImagePath: string | undefined = process.env.APPIMAGE): LinkRepairResult | null {
  if (!appImagePath) return null;
  try {
    return updateAppImageLinks(appImagePath);
  } catch {
    return null;
  }
}
