#!/usr/bin/env node
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeContentAddressedDesktopIcon } from '../electron/desktop-icon.ts';

const root = mkdtempSync(path.join(os.tmpdir(), 'olympus-desktop-icon-'));
try {
  const home = path.join(root, 'home');
  const applications = path.join(home, '.local', 'share', 'applications');
  const desktopFile = path.join(applications, 'olympus.desktop');
  mkdirSync(applications, { recursive: true });
  const original = [
    '[Desktop Entry]',
    'Type=Application',
    'Name=OLYMPUS',
    'Icon=/old/path/theme-icon.png',
    'Exec=olympus',
    '',
  ].join('\n');
  writeFileSync(desktopFile, original);

  const first = writeContentAddressedDesktopIcon(Buffer.from('theme-a'), home, desktopFile);
  const firstDesktop = readFileSync(desktopFile, 'utf8');
  assert.match(first, /theme-icon-[a-f0-9]{16}\.png$/);
  assert.equal(firstDesktop.includes(`Icon=${first}`), true);

  const same = writeContentAddressedDesktopIcon(Buffer.from('theme-a'), home, desktopFile);
  assert.equal(same, first);

  const second = writeContentAddressedDesktopIcon(Buffer.from('theme-b'), home, desktopFile);
  assert.notEqual(second, first);
  assert.equal(readFileSync(desktopFile, 'utf8').includes(`Icon=${second}`), true);
  assert.equal(readFileSync(second, 'utf8'), 'theme-b');

  const canonical = Buffer.from('unchanged canonical mark');
  const dark = writeContentAddressedDesktopIcon(canonical, home, desktopFile, 'dark-palette');
  const light = writeContentAddressedDesktopIcon(canonical, home, desktopFile, 'light-palette');
  assert.notEqual(light, dark, 'GTK must see a new icon path even when the mark is unchanged');
  assert.deepEqual(readFileSync(light), canonical);
  assert.equal(writeContentAddressedDesktopIcon(canonical, home, desktopFile, 'light-palette'), light);

  // Freedesktop hicolor surfaces that resolve the app by icon name also follow the theme.
  const hicolor = path.join(home, '.local', 'share', 'icons', 'hicolor');
  assert.deepEqual(readFileSync(path.join(hicolor, '256x256', 'apps', 'olympus.png')), canonical);
  assert.deepEqual(readFileSync(path.join(hicolor, '512x512', 'apps', 'olympus.png')), canonical);
  const large = Buffer.from('large 512 mark');
  const themed = writeContentAddressedDesktopIcon(canonical, home, desktopFile, 'light-palette', large);
  assert.equal(themed, light);
  assert.deepEqual(readFileSync(path.join(hicolor, '512x512', 'apps', 'olympus.png')), large);
  assert.deepEqual(readFileSync(path.join(hicolor, '256x256', 'apps', 'olympus.png')), canonical);

  for (let i = 0; i < 8; i += 1) {
    writeContentAddressedDesktopIcon(Buffer.from(`theme-${i}`), home, desktopFile);
  }
  const icons = readdirSync(path.join(home, '.olympus')).filter((name) => /^theme-icon-[a-f0-9]{16}\.png$/.test(name));
  assert.ok(icons.length <= 2, `theme icon cleanup kept ${icons.length} files`);
} finally {
  rmSync(root, { recursive: true, force: true });
}

console.log('desktop-icon: content identity + bounded cleanup PASS');
