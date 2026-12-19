/**
 * Construct an isolated environment for the standalone boot smoke test.
 * The temporary home is created and removed by the caller.
 * License: AGPL-3.0-or-later.
 */
import path from 'node:path';

export function buildStandaloneSmokeEnv({ parent = process.env, home, root, port }) {
  const env = {};
  // Do not forward provider credentials, app state overrides, NODE_OPTIONS,
  // or arbitrary shell variables into the test server.
  for (const key of ['PATH', 'Path', 'SystemRoot', 'WINDIR', 'ComSpec', 'PATHEXT', 'LANG', 'LC_ALL', 'TZ']) {
    if (typeof parent[key] === 'string') env[key] = parent[key];
  }
  return {
    ...env,
    NODE_ENV: 'production',
    HOME: home,
    USERPROFILE: home,
    APPDATA: path.join(home, 'AppData', 'Roaming'),
    LOCALAPPDATA: path.join(home, 'AppData', 'Local'),
    XDG_CONFIG_HOME: path.join(home, '.config'),
    XDG_DATA_HOME: path.join(home, '.local', 'share'),
    XDG_CACHE_HOME: path.join(home, '.cache'),
    XDG_STATE_HOME: path.join(home, '.local', 'state'),
    TMPDIR: home,
    TMP: home,
    TEMP: home,
    OLYMPUS_HOME: path.join(home, '.olympus'),
    OLYMPUS_VAULT: path.join(home, 'vault'),
    OLYMPUS_WORKSPACE: path.join(home, 'workspace'),
    OLYMPUS_ROOT: root,
    OLYMPUS_VERIFY_BOOT: '1',
    HOSTNAME: '127.0.0.1',
    PORT: String(port),
  };
}
