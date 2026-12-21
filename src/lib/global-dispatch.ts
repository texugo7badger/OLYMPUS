/** Serial Apollo turns. Never replay an interrupted mutation on boot. */
import { randomUUID } from 'node:crypto';
import { activeGlobalTurns, appendGlobalChat, readGlobalChat, updateGlobalTurn, type GlobalChatRow } from './global-chat-store';

export const GLOBAL_MAX_BYTES = 96 * 1024;
type Run = (project: string, conversationId: string, signal: AbortSignal) => Promise<Response | string>;

// Only assistant text and status belong in history. Ignore tool payloads and reasoning.
export async function readGlobalAnswer(response: Response, progress: (text: string) => void) {
  if (!response.ok || !response.body) throw new Error(`Apollo HTTP ${response.status}`);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '', answer = '', error = '', question = '', activity = '';
  let doneCode: number | undefined;
  let last = 0;
  try {
    while (true) {
      const part = await reader.read();
      buffer += decoder.decode(part.value, { stream: !part.done });
      const lines = buffer.split(/\r?\n/);
      buffer = part.done ? '' : lines.pop()!;
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        let e;
        try { e = JSON.parse(line.slice(5)); } catch { continue; }
        if (e.type === 'text' && typeof e.part?.text === 'string') answer += e.part.text;
        if (e.type === 'error') error = String(e.msg || 'Apollo error').slice(0, 600);
        if (e.type === 'question' || e.type === 'permission') question = String(e.msg || 'Check the approval in the project.');
        if (e.type === 'tool.call') activity = String(e.tool?.name || 'tool').slice(0, 60);
        if (e.type === 'log' && /^Walk detached/.test(e.msg)) activity = 'Walk detached · check project activity';
        if (e.type === 'action_done' && typeof e.code === 'number') doneCode = e.code;
        if (Date.now() - last > 1200 && (answer || activity || question)) {
          progress([answer.slice(-4000), question || activity].filter(Boolean).join('\n'));
          last = Date.now();
        }
      }
      if (part.done) break;
    }
  } finally { reader.releaseLock(); }
  if (doneCode !== 0 || error) {
    return { status: 'blocked' as const, text: [answer, error || (doneCode === undefined ? 'Stream interrupted' : `Apollo exit ${doneCode}`)].filter(Boolean).join('\n') };
  }
  if (question) return { status: 'attention' as const, text: [answer, question].filter(Boolean).join('\n') };
  if (!answer.trim()) return { status: 'attention' as const, text: activity.startsWith('Walk detached') ? activity : 'Turn ended without a text response. Check project activity.' };
  return { status: 'answered' as const, text: answer.trim() };
}

const laneKey = Symbol.for('olympus.global.lane');
const lane: { tail: Promise<void> } = ((globalThis as any)[laneKey] ??= { tail: Promise.resolve() });

export function dispatchGlobal(text: string, targets: string[], run: Run) {
  const ts = new Date().toISOString();
  const history = readGlobalChat().reverse();
  const turns = targets.map(project => ({
    project, id: randomUUID(),
    conversationId: history.find(row => row.conversationId && row.targets?.[0] === project)?.conversationId || randomUUID(),
  }));
  for (const { id } of turns) activeGlobalTurns.add(id);
  let messages;
  try {
    messages = appendGlobalChat([
      { role: 'user', text, ts, targets },
      ...turns.map(({ project, id, conversationId }): GlobalChatRow => ({
        role: 'apollo', ts, id, conversationId, targets: [project], text: `${project} · queued`, status: 'queued',
      })),
    ]);
  } catch (err) {
    for (const { id } of turns) activeGlobalTurns.delete(id);
    throw err;
  }
  for (const { project, id, conversationId } of turns) {
    lane.tail = lane.tail.then(async () => {
      try {
        if (!activeGlobalTurns.has(id)) return;
        updateGlobalTurn(id, 'running', `${project} · Apollo…`);
        const response = await run(project, conversationId, AbortSignal.timeout(30 * 60_000));
        if (typeof response === 'string') {
          updateGlobalTurn(id, 'answered', `${project} · ${response}`);
          return;
        }
        const result = await readGlobalAnswer(response, (partial) => updateGlobalTurn(id, 'running', `${project} · ${partial}`));
        updateGlobalTurn(id, result.status, `${project} · ${result.text}`);
      } catch (err) {
        const reason = err instanceof Error && /^Apollo HTTP \d+$/.test(err.message) ? err.message : 'Interrupted · check the project before retrying';
        updateGlobalTurn(id, 'blocked', `${project} · ${reason}`);
      } finally {
        activeGlobalTurns.delete(id);
      }
    }).catch(() => { console.error('[global] Could not persist turn status'); });
  }
  return { messages, settled: lane.tail };
}
