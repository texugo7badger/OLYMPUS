/**
 * Opt-in metadata-only diagnostics for OpenCode's active connections.
 * This is not a quota source and cannot authorize model requests.
 */
type ProviderId = 'opencode-go' | 'openai';
type Method = 'oauth' | 'key' | 'external' | 'env';
type Connection = 'present' | 'absent' | 'unknown';

export interface ActiveConnectionSource {
  active(provider: ProviderId): Promise<unknown>;
}

export interface ConnectionDiagnostics {
  state: 'enabled' | 'disabled';
  providers: Array<{ id: ProviderId; connection: Connection; method: Method | null; quota: 'unknown' }>;
}

export async function readConnectionDiagnostics(
  enabled: boolean,
  source: ActiveConnectionSource,
): Promise<ConnectionDiagnostics> {
  if (enabled !== true) return { state: 'disabled', providers: [] };
  const ids: ProviderId[] = ['opencode-go', 'openai'];
  const providers = await Promise.all(ids.map(async (id) => {
    let connection: Connection = 'unknown';
    let method: Method | null = null;
    try {
      const value = await source.active(id);
      if (value === undefined) connection = 'absent';
      else if (value && typeof value === 'object') {
        const item = value as { type?: unknown; method?: unknown };
        if (item.type === 'env') {
          connection = 'present';
          method = 'env';
        } else if (item.type === 'credential' &&
          (item.method === 'oauth' || item.method === 'key' || item.method === 'external')) {
          connection = 'present';
          method = item.method;
        }
      }
    } catch { /* fail closed; never expose error details */ }
    return { id, connection, method, quota: 'unknown' as const };
  }));
  return { state: 'enabled', providers };
}
