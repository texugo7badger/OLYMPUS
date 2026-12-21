/**
 * Content-addressed Linux launcher icons.
 *
 * Desktop shells cache by the .desktop Icon path, not only by the file bytes.
 * A new path for each palette hash makes the selected theme observable without
 * leaving an unbounded history of PNGs behind.
 */
import { createHash, randomBytes } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';

const ICON_PATTERN = /^theme-icon-[a-f0-9]{16}\.png$/;

function atomicReplace(file: string, content: string, mode: number): void {
  const temporary = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  try {
    writeFileSync(temporary, content, { encoding: 'utf8', mode, flag: 'wx' });
    renameSync(temporary, file);
  } finally {
    try { unlinkSync(temporary); } catch { /* already renamed or absent */ }
  }
}

function updateDesktopEntry(desktopFile: string, iconPath: string): void {
  if (!existsSync(desktopFile)) return;
  const current = readFileSync(desktopFile, 'utf8');
  const next = /^Icon=.*$/m.test(current)
    ? current.replace(/^Icon=.*$/m, `Icon=${iconPath}`)
    : `${current.trimEnd()}\nIcon=${iconPath}\n`;
  if (next !== current) {
    let mode = 0o644;
    try { mode = statSync(desktopFile).mode & 0o777; } catch { /* default mode */ }
    atomicReplace(desktopFile, next, mode);
  }
}

function pruneOldIcons(iconDir: string, currentName: string): void {
  const candidates = readdirSync(iconDir)
    .filter((name) => ICON_PATTERN.test(name))
    .map((name) => {
      let mtimeMs = 0;
      try { mtimeMs = statSync(path.join(iconDir, name)).mtimeMs; } catch { /* skip stale entry */ }
      return { name, mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);
  const keep = new Set([currentName, ...candidates.map((row) => row.name).filter((name) => name !== currentName).slice(0, 1)]);
  for (const { name } of candidates) {
    if (keep.has(name)) continue;
    try { unlinkSync(path.join(iconDir, name)); } catch { /* best effort cleanup */ }
  }
}

function writeIfChanged(file: string, content: Buffer): void {
  try {
    if (existsSync(file) && readFileSync(file).equals(content)) return;
  } catch { /* unreadable: rewrite */ }
  mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  try {
    writeFileSync(temporary, content, { mode: 0o644, flag: 'wx' });
    renameSync(temporary, file);
  } finally {
    try { unlinkSync(temporary); } catch { /* already renamed or absent */ }
  }
}

/**
 * Keep the freedesktop hicolor app icon in step with the active theme.
 * Shells and monitors that resolve `olympus` by icon name (instead of the
 * .desktop Icon= path) read these PNGs; stale copies showed the old gold mark
 * or a transparent tile with a white launcher frame.
 */
function syncHicolorIcons(png: Buffer, home: string, largePng?: Buffer): void {
  const iconsRoot = path.join(home, '.local', 'share', 'icons', 'hicolor');
  writeIfChanged(path.join(iconsRoot, '256x256', 'apps', 'olympus.png'), png);
  writeIfChanged(path.join(iconsRoot, '512x512', 'apps', 'olympus.png'), largePng ?? png);
}

export function writeContentAddressedDesktopIcon(
  png: Buffer,
  home: string,
  desktopFile: string,
  paletteKey = '',
  largePng?: Buffer,
): string {
  // Keep the canonical PNG unchanged while giving each palette its own cache key.
  const digest = createHash('sha256').update(paletteKey).update('\0').update(png).digest('hex').slice(0, 16);
  const iconDir = path.join(home, '.olympus');
  const filename = `theme-icon-${digest}.png`;
  const iconPath = path.join(iconDir, filename);
  mkdirSync(iconDir, { recursive: true, mode: 0o700 });

  if (!existsSync(iconPath)) {
    const temporary = `${iconPath}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
    try {
      writeFileSync(temporary, png, { mode: 0o644, flag: 'wx' });
      try { renameSync(temporary, iconPath); } catch (error: any) {
        if (!existsSync(iconPath)) throw error;
      }
    } finally {
      try { unlinkSync(temporary); } catch { /* already renamed or absent */ }
    }
  }

  updateDesktopEntry(desktopFile, iconPath);
  syncHicolorIcons(png, home, largePng);
  pruneOldIcons(iconDir, filename);
  return iconPath;
}
