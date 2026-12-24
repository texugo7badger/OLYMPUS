/**
 * battery-select.mjs — v0.2.14: safe suite filtering for scripts/battery.mjs.
 *
 * The full battery is the release gate; during light development the owner
 * can select a subset with --only/--suite (comma-separated, substring or exact
 * name) or list it with --list without running anything.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

export function parseBatteryArgs(argv = []) {
  const out = { list: false, only: [], help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = String(argv[i] ?? '');
    if (arg === '--list') out.list = true;
    else if (arg === '--help' || arg === '-h') out.help = true;
    else if (arg === '--only' || arg === '--suite') {
      const value = argv[i + 1];
      if (!value || String(value).startsWith('--')) throw new Error(`${arg} requires a suite name or comma-separated list`);
      i += 1;
      out.only.push(...String(value).split(',').map((s) => s.trim()).filter(Boolean));
    } else if (arg.startsWith('--only=') || arg.startsWith('--suite=')) {
      out.only.push(...arg.slice(arg.indexOf('=') + 1).split(',').map((s) => s.trim()).filter(Boolean));
    } else {
      throw new Error(`unknown battery argument: ${arg}`);
    }
  }
  out.only = [...new Set(out.only.map((s) => s.toLowerCase()))];
  return out;
}

/** Substring match on the filename, exact match on name or name.test.mjs. */
export function selectBatterySuites(suites, only = []) {
  if (!Array.isArray(suites)) return [];
  if (!only || only.length === 0) return [...suites];
  const tokens = only.map((s) => String(s).toLowerCase()).filter(Boolean);
  return suites.filter((suite) => {
    const name = String(suite).toLowerCase();
    const base = name.replace(/\.test\.mjs$/, '');
    return tokens.some((token) => name === token || base === token || name.includes(token));
  });
}
