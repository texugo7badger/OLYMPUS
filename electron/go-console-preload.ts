/// <reference lib="dom" />
/**
 * go-console-preload.ts — v0.1.12: the isolated GO console window's bridge.
 *
 * The console runs in its own BrowserWindow and persistent session. Every 30s
 * (after a 5s first read) this preload sends the visible body text to the main
 * process; main forwards it to the local parser/anchor route. No cookie,
 * token or DOM node leaves the window — only the text the user can already
 * see. A crash in this renderer cannot take down the OLYMPUS main window.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { contextBridge, ipcRenderer } from 'electron';

function readAndSend(): void {
  try {
    const text = document.body?.innerText || '';
    if (text.trim()) ipcRenderer.send('olympus:go-console-text', text.slice(0, 500_000));
  } catch { /* page navigating or gone */ }
}

contextBridge.exposeInMainWorld('olympusGoConsole', {
  sync: (): void => readAndSend(),
});

try {
  window.addEventListener('DOMContentLoaded', () => {
    setTimeout(readAndSend, 5_000);
    setInterval(readAndSend, 30_000);
  });
} catch { /* preload without DOM (tests) */ }
