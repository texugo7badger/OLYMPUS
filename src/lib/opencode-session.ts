/**
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 *
 * Persistent OpenCode session manager.
 *
 * OLYMPUS keeps ONE warm `opencode serve` instance per app run. The first
 * terminal message lazily spawns it (that is the only cold start); every
 * subsequent message reuses the running server through its HTTP API:
 *
 *   - POST /session              → create a session (one per chat conversation)
 *   - POST /session/{id}/message → run a message (full JSON turn result)
 *   - GET  /event                → SSE feed of ALL live events (deltas, tool
 *                                  parts, step parts, session status)
 *   - GET  /session/{id}/message → full message history of a session
 *
 * The live event feed is mapped to the same UI event shapes that
 * `opencode run --format json` emits (step_start / text / step_finish /
 * tool.call / tool.response / error), so the frontend is unchanged.
 *
 * Lifecycle:
 *   - The server is spawned detached (survives Next.js restarts), bound to
 *     127.0.0.1 with a per-instance random password (OPENCODE_SERVER_PASSWORD),
 *     and logged to ~/.olympus/opencode-server.log.
 *   - A PID file (~/.olympus/opencode-server.pid) records { pid, port, password }
 *     so a leftover server from a previous app run is REUSED (no cold start)
 *     and cleaned up on app exit.
 *   - Port: env OLYMPUS_OPENCODE_PORT || 3777, with a small scan if busy.
 *   - If the server cannot start, callers fall back to the classic one-shot
 *     `opencode run --format json [--session <id>]` path (context retained).
 *
 * Concurrency: one in-flight message per conversation (the interactive
 * terminal is single-flight already; the lock protects the shared server).
 */

import { randomBytes } from 'node:crypto';
import { execSync, spawn, type ChildProcess } from 'node:child_process';
import * as http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnOpencode, freeTierPreflight, authLaneCensus, resolveWorkspaceLane, resolveProjectHome, ensureOpencodeDbHealthy } from '@/lib/opencode-spawn';
import { reapOrphanProcesses } from '@/lib/process-group';
import { killTree, terminateTree, isAlive as isTreePidAlive } from '@/lib/process-tree';
import { reapOrphanedMcpProcesses } from '@/lib/owned-processes';
import { loadBenchmarkConfig, appendBenchmarkEntry } from '@/lib/benchmarks';
import { identityFor, rememberSessionAgent, type AgentScope, type SessionAgent } from '@/lib/benchmark-attribution';
import { LLM_STRATEGIES } from '@/lib/model-strategies';
import { markLaneDead, isLaneDeadClass, pruneStaleLanes } from '@/lib/lane-health';
import { activeModelFor } from '@/lib/lane-probe';
import { getVaultRoot } from '@/lib/vault-root';
import { campaignContextBlock } from '@/lib/campaign-context';
// Issue #41: explicit, revisable permission policy. Replaces the silent
// auto-approve branch in the event pump; the vault prefixes below now seed
// `paths.always` in ~/.olympus/permissions.json instead of living as a
// constant the user cannot see or revoke.
import { loadPermissions, decidePermission } from '@/lib/permissions';

import { suspendCovers } from './power-suspend';
import { beginActiveTurn, endActiveTurn, heartbeatActiveTurns } from './active-turn';
import { forgetProjectConversation, loadProjectSessions, saveProjectSessions, conversationProjectMismatch, type SessionRecord } from './session-map';

const OLYMPUS_HOME = process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
// Vault root — mirrors src/app/api/olympus/upload/route.ts. Used by the
// permission auto-approval allowlist below.
const VAULT_ROOT = getVaultRoot();
// Seed for `paths.always` in ~/.olympus/permissions.json (freeze-class fix
// 2026-09-29): OpenCode routes reads OUTSIDE the project root through
// `external_directory: ask`, which permanently blocks the run when no client
// answers. Vault paths are always user-owned, so asks under the vault root are
// approved without a prompt. This only SEEDS the policy file — once it exists,
// the file wins, so a user who revokes the rule keeps it revoked.
// OLYMPUS_AUTO_APPROVE_GLOBS (comma-separated absolute prefixes, empty =
// no path grants) overrides the default seed.
const DEFAULT_AUTO_APPROVE_PREFIXES = [`${VAULT_ROOT}/`];
const AUTO_APPROVE_PREFIXES: string[] = (
  process.env.OLYMPUS_AUTO_APPROVE_GLOBS !== undefined
    ? process.env.OLYMPUS_AUTO_APPROVE_GLOBS
    : DEFAULT_AUTO_APPROVE_PREFIXES.join(',')
).split(',').map(s => s.trim()).filter(Boolean);
const PID_FILE = path.join(OLYMPUS_HOME, 'opencode-server.pid');
const SERVER_LOCK_FILE = path.join(OLYMPUS_HOME, 'opencode-server.lock');
const LOG_FILE = path.join(OLYMPUS_HOME, 'opencode-server.log');
const PROVIDERS_FILE = path.join(OLYMPUS_HOME, 'llm-providers.json');

const DEFAULT_PORT = 3777;
const PORT_SCAN = 0;                        // v0.1.38 — ONE port (3777); never grow a second fleet
const SERVER_READY_TIMEOUT_MS = 60_000;     // serve boot is ~2s; 60s is generous
const SERVER_PROBE_TIMEOUT_MS = 2_500;
const REQUEST_TIMEOUT_MS = 15_000;          // default per-API-call timeout

interface ServerInfo {
  port: number;
  /** true when a live server was already running (reused, no cold start). */
  warm: boolean;
  password: string | null;
  /** true when the server requires basic auth (we spawned it with a password). */
  authed: boolean;
  /** #147 (THE V2 ACTIVATION): the serve's protocol generation — 'v2'
   *  (OpenCode 2.x: the /api/* paths) or 'v1' (1.18.x: the legacy paths).
   *  Resolved ONCE at discovery via GET /api/info (the v2-only endpoint);
   *  the path mapper below speaks both so the warm-session layer survives
   *  the CLI generation change without a fork. */
  protocol: 'v1' | 'v2';
  /** #99: the workspace lane the serve was spawned with (cold start only). */
  workspaceDir?: string;
  /** #99: true only on the cold start that CREATED the lane — the
   *  first-run ask/notice fires once, never per-run. */
  workspaceFresh?: boolean;
}

/**
 * The currently-active LLM strategy id, read from ~/.olympus/llm-providers.json
 * (persisted by the strategy routes). Falls back to active-strategy.json, then
 * to the default strategy. Custom-* ids are returned as-is.
 */
export function activeStrategyId(): string {
  for (const file of [PROVIDERS_FILE, path.join(OLYMPUS_HOME, 'active-strategy.json')]) {
    try {
      if (fs.existsSync(file)) {
        const cfg = JSON.parse(fs.readFileSync(file, 'utf-8'));
        const s = cfg?.strategy;
        if (typeof s === 'string' && /^(go-|zen-|free-|custom-)/.test(s)) return s;
      }
    } catch {}
  }
  return 'go-balanced';
}

// ─── #207: user-language adaptation ────────────────────────────────────────
// The strategy block + god prompts were English-only, and gods answered in
// English to Portuguese prompts (observed: plan.md mixed EN/PT). The language
// is derived from the user's prompt, STICKY per conversation (a short
// continuation like "s" must not reset it), and rides every strategy block as
// a one-line law. Responses never switch to English unless the user does;
// internal reasoning may stay English when the model requires it.

const LANGUAGE_NAMES: Record<string, string> = {
  pt: 'Portuguese', es: 'Spanish', fr: 'French', it: 'Italian', de: 'German',
  nl: 'Dutch', en: 'English', ru: 'Russian', uk: 'Ukrainian', el: 'Greek',
  ar: 'Arabic', he: 'Hebrew', hi: 'Hindi', th: 'Thai', zh: 'Chinese',
  ja: 'Japanese', ko: 'Korean', tr: 'Turkish', pl: 'Polish', sv: 'Swedish',
};

/** Marker words per Latin-script language (word-boundary scored). */
const LANGUAGE_MARKERS: Record<string, string[]> = {
  pt: ['não', 'nao', 'você', 'voce', 'para', 'com', 'uma', 'isso', 'fazer', 'preciso', 'quero', 'está', 'esta', 'são', 'sao', 'também', 'tambem', 'obrigado', 'obrigada', 'por favor', 'aqui', 'agora', 'depois', 'antes', 'mas', 'muito', 'bem', 'projeto', 'tela', 'mensagem', 'usuário', 'usuario', 'configuração', 'configuracao', 'arquivo', 'então', 'entao', 'porque', 'qual', 'quais', 'como', 'quando', 'onde', 'tudo', 'nada', 'sim', 'beleza', 'vamos', 'precisamos', 'funcionar', 'corrigir', 'testar', 'rodar', 'subir', 'abrir', 'fechar', 'mostrar', 'olha', 'veja', 'código', 'codigo', 'erro', 'problema', 'ajuda', 'favor'],
  es: ['el', 'la', 'los', 'las', 'una', 'pero', 'también', 'tambien', 'usted', 'ustedes', 'porque', 'cómo', 'como', 'cuando', 'dónde', 'donde', 'todo', 'nada', 'sí', 'gracias', 'por favor', 'ahora', 'después', 'despues', 'antes', 'muy', 'bien', 'proyecto', 'pantalla', 'mensaje', 'usuario', 'configuración', 'configuracion', 'archivo', 'entonces', 'qué', 'que', 'vamos', 'hacer', 'funcionar', 'corregir', 'probar', 'abrir', 'cerrar', 'mostrar', 'mira', 'código', 'codigo', 'error', 'problema', 'ayuda'],
  fr: ['les', 'une', 'des', 'vous', 'nous', 'avec', 'pour', 'pas', 'est', 'sont', 'dans', 'sur', 'mais', 'très', 'tres', 'merci', 'bonjour', 'salut', 'aussi', 'tout', 'rien', 'oui', 'non', 'maintenant', 'après', 'apres', 'avant', 'projet', 'écran', 'ecran', 'message', 'utilisateur', 'configuration', 'fichier', 'alors', 'pourquoi', 'comment', 'quand', 'faire', 'fonctionner', 'corriger', 'tester', 'ouvrir', 'fermer', 'montrer', 'voir', 'regarde', 'erreur', 'problème', 'probleme', 'aide'],
  it: ['gli', 'una', 'però', 'pero', 'anche', 'lei', 'noi', 'con', 'per', 'non', 'sono', 'nel', 'sul', 'ma', 'molto', 'grazie', 'ciao', 'salve', 'tutto', 'niente', 'sì', 'adesso', 'dopo', 'prima', 'progetto', 'schermo', 'messaggio', 'utente', 'configurazione', 'file', 'allora', 'perché', 'perche', 'come', 'quando', 'dove', 'fare', 'funzionare', 'correggere', 'testare', 'aprire', 'chiudere', 'mostrare', 'vedere', 'guarda', 'errore', 'problema', 'aiuto'],
  de: ['der', 'die', 'das', 'und', 'nicht', 'ist', 'sind', 'mit', 'für', 'fur', 'auf', 'aber', 'sehr', 'danke', 'hallo', 'auch', 'alles', 'nichts', 'ja', 'nein', 'jetzt', 'nach', 'vor', 'projekt', 'bildschirm', 'nachricht', 'benutzer', 'konfiguration', 'datei', 'dann', 'warum', 'wie', 'wann', 'wo', 'machen', 'funktionieren', 'korrigieren', 'testen', 'öffnen', 'offnen', 'schließen', 'schliessen', 'zeigen', 'sehen', 'schau', 'fehler', 'problem', 'hilfe'],
  nl: ['het', 'een', 'niet', 'zijn', 'met', 'voor', 'maar', 'zeer', 'dank', 'hallo', 'ook', 'alles', 'niets', 'ja', 'nee', 'nu', 'na', 'project', 'scherm', 'bericht', 'gebruiker', 'configuratie', 'bestand', 'dan', 'waarom', 'hoe', 'wanneer', 'waar', 'maken', 'werken', 'corrigeren', 'testen', 'openen', 'sluiten', 'tonen', 'zien', 'kijk', 'fout', 'probleem', 'hulp'],
  en: ['the', 'and', 'is', 'are', 'with', 'for', 'this', 'that', 'not', 'but', 'you', 'your', 'please', 'thanks', 'hello', 'also', 'all', 'nothing', 'yes', 'no', 'now', 'after', 'before', 'project', 'screen', 'message', 'user', 'configuration', 'file', 'then', 'why', 'how', 'when', 'where', 'make', 'work', 'fix', 'test', 'open', 'close', 'show', 'see', 'look', 'error', 'problem', 'help'],
};

/** Script detection for non-Latin prompts (answer in the user's language). */
const SCRIPT_TESTS: Array<{ re: RegExp; lang: string }> = [
  { re: /[\u3040-\u30ff]/, lang: 'ja' },       // kana
  { re: /[\uac00-\ud7af]/, lang: 'ko' },       // hangul
  { re: /[\u4e00-\u9fff]/, lang: 'zh' },       // CJK ideographs
  { re: /[\u0400-\u04ff]/, lang: 'ru' },       // cyrillic
  { re: /[\u0370-\u03ff]/, lang: 'el' },       // greek
  { re: /[\u0600-\u06ff]/, lang: 'ar' },       // arabic
  { re: /[\u0590-\u05ff]/, lang: 'he' },       // hebrew
  { re: /[\u0900-\u097f]/, lang: 'hi' },       // devanagari
  { re: /[\u0e00-\u0e7f]/, lang: 'th' },       // thai
];

/**
 * Detect the user's language from a prompt. Returns an ISO-639-1 code or null
 * when the signal is too weak (short continuation turns keep the sticky
 * conversation language instead of guessing).
 */
export function detectUserLanguage(text: string): string | null {
  const raw = String(text || '');
  if (!raw.trim()) return null;
  for (const { re, lang } of SCRIPT_TESTS) {
    if (re.test(raw)) return lang;
  }
  const lower = ` ${raw.toLowerCase().replace(/[^\p{L}\s']/gu, ' ').replace(/\s+/g, ' ')} `;
  let best: { lang: string; score: number } | null = null;
  for (const [lang, markers] of Object.entries(LANGUAGE_MARKERS)) {
    let score = 0;
    for (const m of markers) {
      if (lower.includes(` ${m} `)) score += m.includes(' ') ? 2 : 1;
    }
    // Strong diacritic hints.
    if (lang === 'pt' && /[ãõçáéíóúâêô]/i.test(raw)) score += 2;
    if (lang === 'es' && /[ñ¿¡]/i.test(raw)) score += 2;
    if (lang === 'fr' && /[àèùêâîôûœ]/i.test(raw)) score += 1;
    if (lang === 'de' && /[ßäöü]/i.test(raw)) score += 1;
    if (!best || score > best.score) best = { lang, score };
  }
  // The threshold: two marker hits (or one + a diacritic). A single shared
  // word ("para", "como") is noise — keep the sticky language.
  if (!best || best.score < 2) return null;
  return best.lang;
}

interface LanguageState { last: string | null; bySession: Record<string, string> }
let languageState: LanguageState | null = null;

function languageFile(): string {
  return path.join(process.env.OLYMPUS_HOME || OLYMPUS_HOME, 'conversation-language.json');
}

function loadLanguageState(): LanguageState {
  if (languageState) return languageState;
  try {
    const raw = JSON.parse(fs.readFileSync(languageFile(), 'utf-8'));
    languageState = {
      last: typeof raw?.last === 'string' ? raw.last : null,
      bySession: raw?.bySession && typeof raw.bySession === 'object' ? raw.bySession : {},
    };
  } catch {
    languageState = { last: null, bySession: {} };
  }
  return languageState;
}

function saveLanguageState(): void {
  try {
    const st = loadLanguageState();
    fs.mkdirSync(path.dirname(languageFile()), { recursive: true });
    fs.writeFileSync(languageFile(), JSON.stringify(st, null, 2), 'utf-8');
  } catch { /* the language hint never breaks a turn */ }
}

/**
 * Record the language of a user turn. Sticky: a detected language updates the
 * conversation's record + the global last; an undetected turn (short "s",
 * "ok", a choice click) leaves both untouched.
 */
export function recordUserLanguage(conversationKey: string | null | undefined, text: string): string | null {
  const lang = detectUserLanguage(text);
  if (!lang) return conversationLanguage(conversationKey);
  const st = loadLanguageState();
  st.last = lang;
  if (conversationKey) {
    st.bySession[conversationKey] = lang;
    // Bound the map (the session map is capped at 50 anyway).
    const keys = Object.keys(st.bySession);
    if (keys.length > 200) {
      for (const k of keys.slice(0, keys.length - 200)) delete st.bySession[k];
    }
  }
  saveLanguageState();
  return lang;
}

/** The sticky language for a conversation (falls back to the global last). */
export function conversationLanguage(conversationKey?: string | null): string | null {
  const st = loadLanguageState();
  if (conversationKey && st.bySession[conversationKey]) return st.bySession[conversationKey];
  return st.last;
}

/** The one-line LANGUAGE LAW appended to every strategy block. */
export function languageDirective(lang: string | null): string | null {
  if (!lang) return null;
  const name = LANGUAGE_NAMES[lang] || lang.toUpperCase();
  return `LANGUAGE LAW: this conversation's language is ${name} (${lang}) — ALL user-facing text (answers, summaries, questions, plan.md) must be written in ${name}; never switch to English unless the user writes English. Internal reasoning may stay English only when the model requires it.`;
}

/**
 * Compact authoritative strategy block prepended to every message sent to the
 * model. Fixes the strategy self-report: without this, the model infers the
 * strategy from model IDs + AGENTS.md and hallucinates (e.g. quoting
 * "free-nvidia-build" while on free-openrouter). Kept ≤ ~150 tokens.
 *
 * #207: opts carries the conversation + the raw user turn — the language is
 * recorded (sticky) and the LANGUAGE LAW line rides every block.
 */
export function buildStrategyContextBlock(opts?: { sessionId?: string | null; userText?: string | null; project?: string | null; model?: string | null; uiLanguage?: string | null }): string {
  const id = activeStrategyId();
  const builtin = LLM_STRATEGIES[id as keyof typeof LLM_STRATEGIES];
  let label = id;
  let plan = 'CUSTOM';
  let tier = '';
  let desc = '';
  let gods: Record<string, string> = {};
  if (builtin) {
    label = builtin.label;
    plan = builtin.plan;
    tier = builtin.tier;
    desc = builtin.description;
    gods = builtin.gods as Record<string, string>;
  } else if (id.startsWith('custom-')) {
    // Custom strategies carry their own per-god map in ~/.olympus/custom-strategies.json.
    try {
      const file = path.join(OLYMPUS_HOME, 'custom-strategies.json');
      if (fs.existsSync(file)) {
        const raw = JSON.parse(fs.readFileSync(file, 'utf-8'));
        const cfg = raw?.[id];
        if (cfg) {
          label = cfg.name || id;
          desc = cfg.description || '';
          gods = cfg.gods || {};
        }
      }
    } catch {}
  }
  const family = plan === 'GO' ? 'GO plan' : plan === 'ZEN' ? 'ZEN plan' : tier === 'free' ? 'FREE (no GO/ZEN plan)' : 'CUSTOM';
  const descShort = desc.length > 130 ? desc.slice(0, 130) + '…' : desc;
  const lines = [
    '[OLYMPUS ACTIVE STRATEGY — authoritative; do NOT infer it from model IDs]',
    `Strategy: ${id} (${label}) — ${family}${descShort ? `. ${descShort}` : ''}`,
  ];
  for (const [god, model] of Object.entries(gods)) lines.push(`  ${god}: ${model}`);
  if (opts?.model) lines.push(`This turn uses ${opts.model}, overriding the strategy default.`);
  if (opts?.project) lines.push(`Work only in project ${opts.project} at ${resolveProjectHome(opts.project)}. Do not access other projects.`);
  // Issue #32 (complaint 5: "vault path guessing"). The canonical root is
  // already resolved on the OLYMPUS side; without stating it here the model
  // guesses (observed: it tried ~/Projects/olympus/OLYMPUS-VAULT before the
  // canonical ~/OLYMPUS-VAULT) and burns probe cycles per run.
  lines.push(`Vault root: ${VAULT_ROOT} — never guess vault paths; resolve from this root.`);
  // #EXECUTION-LAW (the 2026-10-16 22:33 specimen): a planning=NO turn
  // improvised a hand-dispatch of Atlas via the task tool — while the HOP
  // RUNTIME owns DAG execution. The [OLYMPUS-PLANNER] contract carries this
  // law, but interview/continuation turns never see it. EVERY turn sees the
  // strategy block, so the law rides here: the hop runtime executes plans,
  // hand-dispatching the DAG is forbidden, and a parked walk resumes in the
  // post-run by itself.
  lines.push('EXECUTION LAW: if the active project lane carries a dispatch-plan.json, the HOP RUNTIME is the ONLY execution engine — NEVER execute hops yourself, NEVER write component code, NEVER dispatch ANY hop of the plan to ANY god via the task tool (not Atlas, not Athena, not Hephaestus — NOBODY; the 00:49 specimen dispatched hop 3 to Athena by hand and the watchdog fought the child for nine minutes). The post-run walks the plan by itself after your turn ends — you only answer, plan, or interview. If the walk is parked, the user\'s next prompt resumes it automatically.');
  // #207: the user's language — recorded sticky from this turn's raw text.
  // v0.2.13: the explicitly chosen UI language wins; a stale per-session
  // detection (e.g. "en" from an old English turn) must not contradict the
  // language marker the user picked in Settings.
  const uiRaw = String(opts?.uiLanguage || '').trim();
  const uiLang = uiRaw === 'pt-BR' ? 'pt' : uiRaw;
  const lang = (uiLang && LANGUAGE_NAMES[uiLang])
    ? uiLang
    : (opts?.userText ? recordUserLanguage(opts?.sessionId ?? null, opts.userText) : conversationLanguage(opts?.sessionId ?? null));
  // v0.0.88 — the campaign is visible in EVERY turn (generation, parks,
  // Atlas verdict, last recovery) and carries the steering law that stops a
  // follow-up from rewriting a live plan.
  try {
    const campaign = campaignContextBlock(opts?.project);
    if (campaign) lines.push('', campaign);
  } catch { /* the context never breaks a turn */ }
  const directive = languageDirective(lang);
  if (directive) lines.push(directive);
  return lines.join('\n');
}


let serverPromise: Promise<ServerInfo> | null = null;
let serverChild: ChildProcess | null = null;
let orphanReaperRan = false;
let serverLogFd: number | null = null;

// ---------------------------------------------------------------------------
// HTTP helpers
// ---------------------------------------------------------------------------

function basicAuth(password: string): string {
  return 'Basic ' + Buffer.from(`opencode:${password}`).toString('base64');
}

async function apiFetch(
  port: number,
  password: string | null,
  pathname: string,
  init: RequestInit = {},
  timeoutMs: number = REQUEST_TIMEOUT_MS,
  externalSignal?: AbortSignal,
): Promise<Response> {
  // #BODY-TIMEOUT (2026-10-17, attempt-2 forensics): Node's global fetch is
  // undici, whose DEFAULT bodyTimeout is 300s BETWEEN BODY CHUNKS. The
  // message POST — whose response body only arrives when the turn COMPLETES
  // — was TERMINATED at exactly +300s on every long planning turn: the
  // "fetch failed" transport class, the misclassified retry, the re-post
  // pileup. Raw node:http has no inter-chunk timeout; the AbortController
  // below stays the ONLY kill switch (the max-runtime owns the bound).
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }
  try {
    if (controller.signal.aborted) throw new DOMException('This operation was aborted', 'AbortError');
    const initBody = init.body == null ? undefined : String(init.body as any);
    const initHeaders: Record<string, string> = {};
    new Headers(init.headers).forEach((v, k) => { initHeaders[k] = v; });
    if (password) initHeaders['Authorization'] = basicAuth(password);
    if (initBody != null && initHeaders['Content-Type'] == null) initHeaders['Content-Type'] = 'application/json';
    const req = http.request({
      host: '127.0.0.1',
      port,
      path: pathname,
      method: (init.method as any) || 'GET',
      headers: initBody != null
        ? { ...initHeaders, 'Content-Length': String(Buffer.byteLength(initBody)) }
        : initHeaders,
    });
    const onAbort = () => { try { req.destroy(new DOMException('This operation was aborted', 'AbortError')); } catch {} };
    if (controller.signal.aborted) onAbort();
    else controller.signal.addEventListener('abort', onAbort, { once: true });
    // The body goes out BEFORE awaiting the response — a POST's headers
    // only arrive after the server reads the full request.
    if (controller.signal.aborted) {
      if (initBody != null) req.write(initBody);
      req.end();
      throw new DOMException('This operation was aborted', 'AbortError');
    }
    if (initBody != null) req.write(initBody);
    req.end();
    const res = await new Promise<http.IncomingMessage>((resolveP, rejectP) => {
      req.on('response', (r) => resolveP(r));
      req.on('error', rejectP);
    });
    // A Response-shaped shim: ok/status/json() — everything the callers use.
    const status = res.statusCode ?? 0;
    const bodyPromise = new Promise<string>((resolveP) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => resolveP(data));
      res.on('error', () => resolveP(data));
    });
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => { const raw = await bodyPromise; return JSON.parse(raw); },
    } as unknown as Response;
  } finally {
    clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
  }
}

// ---------------------------------------------------------------------------
// Session message readback (v1 bare array / v2 {data:[...]})
// ---------------------------------------------------------------------------
// #173: the v2 message list endpoint returns {data:[...], cursor} and is
// newest-FIRST; v1 returned a bare array, oldest-first. Every poll/read in
// this module goes through these helpers so the two shapes (and the two
// orderings) can never drift apart again.

interface SessionMessagesRead {
  ok: boolean;
  status: number;
  messages: any[];
}

function normalizeSessionMessages(raw: any): any[] {
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw?.data)) return raw.data;
  return [];
}

function messageInfo(m: any): any {
  return m?.info ?? m;
}

function messageRole(m: any): string {
  const info = messageInfo(m);
  return String(info?.role ?? info?.type ?? '');
}

function messageTime(m: any, key: 'created' | 'completed'): number | null {
  const info = messageInfo(m);
  const value = info?.time?.[key] ?? info?.time?.[`${key}_at`] ?? m?.time?.[key];
  if (value == null) return null;
  const n = typeof value === 'number' ? value : Date.parse(String(value));
  return Number.isFinite(n) ? n : null;
}

function messageError(m: any): any {
  return messageInfo(m)?.error ?? m?.error ?? null;
}

function messageParts(m: any): any[] {
  if (Array.isArray(m?.parts)) return m.parts;
  const content = messageInfo(m)?.content;
  return Array.isArray(content) ? content : [];
}

/** Newest assistant message in a list. v2 is newest-first; v1 oldest-first. */
function pickNewestAssistant(list: any[], newestFirst: boolean): any | null {
  const assistants = list.filter((m) => messageRole(m) === 'assistant');
  if (assistants.length === 0) return null;
  return newestFirst ? assistants[0] : assistants[assistants.length - 1];
}

function messageHasText(m: any): boolean {
  return messageParts(m).some(
    (p) => p?.type === 'text' && typeof p?.text === 'string' && p.text.trim().length > 0,
  );
}

function messageHasLiveTool(m: any): boolean {
  return messageParts(m).some((p) => {
    if (p?.type !== 'tool') return false;
    const status = p?.state?.status ?? p?.status;
    return status === 'running' || status === 'pending';
  });
}

async function readSessionMessages(server: ServerInfo, sessionId: string): Promise<SessionMessagesRead> {
  const auth = server.authed ? server.password : null;
  try {
    const res = await apiFetch(server.port, auth, v2Path(server, `/session/${sessionId}/message`), {}, 10_000);
    if (!res.ok) return { ok: false, status: res.status, messages: [] };
    const raw: any = await res.json().catch(() => null);
    return { ok: true, status: res.status, messages: normalizeSessionMessages(raw) };
  } catch {
    return { ok: false, status: 0, messages: [] };
  }
}

/** #175: drop the cached handle and re-resolve the serve (fresh password). */
async function resolveFreshServer(reason: string): Promise<ServerInfo | null> {
  try {
    console.log(`[opencode-session] re-resolving the serve handle (${reason}) — the old handle may carry a stale password`);
    invalidateServer();
    return await ensureServer();
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// #175: the active-run registry. A killed/reset warm server must abort the
// runs watching it WITH A NAMED REASON — the terminal shows the truth instead
// of polling a dead handle until the 10-minute bound.
// ---------------------------------------------------------------------------
interface ActiveRunHandle {
  id: string;
  reason: string | null;
  abort: (reason: string) => void;
}

const activeRuns = new Set<ActiveRunHandle>();
let pendingStrategyKill = false;
// v0.1.14 — the watchdog reads this marker from Electron; heartbeat it while
// any chat turn is alive so a swapped-out Next is never mistaken for dead.
const activeTurnHeartbeat = setInterval(() => {
  if (activeRuns.size > 0) heartbeatActiveTurns();
}, 15_000);
activeTurnHeartbeat.unref?.();

function abortActiveRuns(reason: string): number {
  let count = 0;
  for (const run of activeRuns) {
    try {
      run.abort(reason);
      count++;
    } catch { /* already unwinding */ }
  }
  if (count > 0) console.log(`[opencode-session] aborting ${count} active run(s): ${reason}`);
  return count;
}

/** Probe a port: does an opencode server answer? Try unauthenticated first. */
async function probeServer(
  port: number,
  password: string | null,
): Promise<{ ok: boolean; authed: boolean; status?: number; timedOut?: boolean }> {
  let timedOut = false;
  // undici wraps the real cause ("fetch failed" message, ECONNREFUSED /
  // TimeoutError in `cause`) — BOTH must be inspected, or connection-
  // refused ports get misclassified as hung serves (Phase B bug found in
  // live test: the `||` short-circuit never reached `cause`).
  const isRefused = (e: unknown) => {
    const m = `${(e as any)?.message || ''} ${(e as any)?.cause || ''}`;
    return m.includes('ECONNREFUSED') || m.includes('ENOTFOUND') || m.includes('Not Found');
  };
  const isAbort = (e: unknown) => {
    const m = `${(e as any)?.message || ''} ${(e as any)?.cause || ''} ${(e as any)?.name || ''}`;
    return m.includes('aborted') || m.includes('TimeoutError') || m.includes('timeout');
  };
  let saw401 = false;
  // #147: v2's serve answers 401 WITHOUT auth even on the right path —
  // and its config moved to /api/config. The probe tries BOTH generations:
  // v1 first (the unauthenticated /config), then the v2 pair (/api/info
  // without auth = 401 with the UnauthorizedError _tag fingerprint, then
  // /api/config WITH the password). A v2 serve discovered on any branch
  // returns ok:true so the lifecycle treats it as healthy.
  const probeOne = async (path: string, pass: string | null): Promise<Response | null> => {
    try {
      return await apiFetch(port, pass, path, {}, SERVER_PROBE_TIMEOUT_MS);
    } catch {
      return null;
    }
  };
  // #V2-PROBE (the authed=false bug): the v2 serve answers /config 200
  // WITHOUT auth (a public/legacy endpoint) — the old early-return
  // adopted the serve with password=null and every subsequent create
  // 401'd (the 'create session failed (HTTP 401)' chain). The v2
  // fingerprint lives on /api/info (auth REQUIRED there): probe it FIRST
  // when a password is in hand, and only fall to the v1 /config shapes.
  if (password) {
    const info = await probeOne('/api/info', password);
    if (info && info.ok) return { ok: true, authed: true };
  }
  try {
    const r = await apiFetch(port, null, '/config', {}, SERVER_PROBE_TIMEOUT_MS);
    if (r.ok && !password) {
      // W-O ORPHAN-CURE (the 2026-10-21 16:04 specimen): a v2 serve keeps
      // the v1-legacy /config answering 200 UNAUTHED — this early-return
      // adopted a PASSWORD-PROTECTED v2 serve as v1-unauthed (authed=false →
      // protocol v1 → POST /session → 405 → the whole warm lane dead → the
      // one-shot fallback). The v2 fingerprint: /api/info WITHOUT auth
      // answers 401 on a passworded serve (200 on an unauthed one, and
      // nothing on a v1 serve). Fingerprint FIRST — an orphan we hold no
      // password for is NEVER adoptable (the port-scan's 401 branch kills
      // it and respawns with the instance password).
      const info = await probeOne('/api/info', null);
      const infoStatus = (info as any)?.status;
      if (info && (infoStatus === 401 || infoStatus === 403)) {
        return { ok: false, authed: false, status: 401 };
      }
      return { ok: true, authed: false };
    }
    // A v2 serve with a password: /config 200 unauthed is NOT the v1
    // unauthed-serve signal — keep probing below for the authed truth.
    if (r.ok && password) {
      // The authed /config (v1 shape) or /api/config (v2 shape) confirms.
      const authed = await probeOne('/api/config', password);
      if (authed && authed.ok) return { ok: true, authed: true };
      const authedV1 = await probeOne('/config', password);
      if (authedV1 && authedV1.ok) return { ok: true, authed: true };
    }
    if (r.status === 401) saw401 = true;
    else timedOut = false;
  } catch (e: any) {
    timedOut = !isRefused(e);
  }
  // The v2 pair: /api/info with the password (v2-only endpoint — the
  // version fingerprint); fall back to /api/config with the password.
  if (password) {
    const info = await probeOne('/api/info', password);
    if (info && info.ok) return { ok: true, authed: true };
    const cfg2 = await probeOne('/api/config', password);
    if (cfg2 && cfg2.ok) return { ok: true, authed: true };
    try {
      const r = await apiFetch(port, password, '/config', {}, SERVER_PROBE_TIMEOUT_MS);
      if (r.ok) return { ok: true, authed: true };
    } catch (e: any) {
      timedOut = !isRefused(e);
    }
  } else {
    // No password yet (port-scan adoption): a v2 serve answering 401 on
    // /api/info IS an opencode serve (the UnauthorizedError fingerprint).
    const info = await probeOne('/api/info', null);
    if (info && (info as any).status === 401) return { ok: false, authed: false, status: 401 };
  }
  if (saw401) return { ok: false, authed: false, status: 401 };
  return { ok: false, authed: false, timedOut };
}

/**
 * #147: THE DUAL-PROTOCOL PATH MAPPER — one call site, both generations.
 *   v1                          v2 (the audit's kept endpoints)
 *   /config                  -> /api/config
 *   POST /session            -> POST /api/session
 *   POST /session/{id}/message -> POST /api/session/{id}/prompt
 *   GET  /session/{id}/message -> GET  /api/session/{id}/message (KEPT)
 *   POST /session/{id}/abort  -> POST /api/session/{id}/interrupt
 *   /event                   -> /api/event
 */
/** Resolve the serve's protocol generation: /api/info is the v2-only
 *  endpoint (the audit: it REPLACED health/server on v2). One probe at
 *  discovery; v1 answers 404/refused -> 'v1'. */
async function resolveProtocol(port: number, password: string | null): Promise<'v1' | 'v2'> {
  try {
    const r = await apiFetch(port, password, '/api/info', {}, 3_000);
    return r.ok ? 'v2' : 'v1';
  } catch {
    return 'v1';
  }
}

function v2Path(server: { protocol?: 'v1' | 'v2' }, v1: string): string {
  if (server.protocol !== 'v2') return v1;
  if (v1 === '/config') return '/api/config';
  if (v1 === '/event') return '/api/event';
  if (v1 === '/session') return '/api/session';
  // NOTE: v2's `/api/session/{id}/message` GET is the JSON readback (probe:
  // 200 {data:[],cursor}); the bare `/session/{id}/message` falls through to
  // the SPA (200 text/html), which silently parsed to zero messages.
  return v1
    .replace(/^\/session\/([^/]+)\/message$/, '/api/session/$1/message')
    .replace(/^\/session\/([^/]+)\/abort$/, '/api/session/$1/interrupt')
    .replace(/^\/session\//, '/api/session/');
}

// ---------------------------------------------------------------------------
// Server lifecycle
// ---------------------------------------------------------------------------

interface PidFile {
  pid: number;
  port: number;
  password: string | null;
}

function readPidFile(): PidFile | null {
  try {
    const raw = JSON.parse(fs.readFileSync(PID_FILE, 'utf8'));
    if (typeof raw?.pid === 'number' && typeof raw?.port === 'number') {
      return { pid: raw.pid, port: raw.port, password: typeof raw.password === 'string' ? raw.password : null };
    }
  } catch {}
  return null;
}

function writePidFile(port: number, password: string | null, pid: number) {
  try {
    fs.mkdirSync(OLYMPUS_HOME, { recursive: true });
    fs.writeFileSync(PID_FILE, JSON.stringify({ pid, port, password }, null, 2), { mode: 0o600 });
    fs.chmodSync(PID_FILE, 0o600);
  } catch {}
}

function removePidFile() {
  try { fs.unlinkSync(PID_FILE); } catch {}
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function sleep(ms: number) {
  return new Promise<void>((r) => setTimeout(r, ms));
}

/* ──────────────────────────────────────────────────────────────────────────
 * v0.0.31 (R31-03) — THE SINGLE-OWNER LOCK.
 *
 * serverPromise only serialises callers INSIDE one process. Two processes
 * (the Electron main's Next and a route worker, or a second app instance)
 * could both pass the pid-file check and spawn a second `opencode serve`
 * against the same SQLite DB — the 2026-11-01 duplicate (:3777 + :41741).
 *
 * The lock is an atomic create (`wx`). The owner keeps it while it starts the
 * server; a waiter reuses the owner's pid-file server when it is ready. A
 * dead owner's lock is removed on the next attempt. The lock is released on
 * spawn failure and on a clean shutdown, never on a mere cache invalidation
 * (the server is still alive and must stay reusable).
 * ────────────────────────────────────────────────────────────────────────── */

export interface ServerLockInfo {
  pid: number;
  startedAt: string;
  port?: number;
  password?: string | null;
}

export type ServerLockState = 'free' | 'self' | 'live-owner' | 'stale';

/** Pure classifier (test seam): who owns the lock, and is that owner alive? */
export function classifyServerLock(
  lock: Partial<ServerLockInfo> | null | undefined,
  alive: (pid: number) => boolean,
  selfPid: number = process.pid,
): ServerLockState {
  if (!lock || !Number.isFinite(Number(lock.pid)) || Number(lock.pid) <= 0) return 'free';
  const pid = Number(lock.pid);
  if (pid === selfPid) return 'self';
  return alive(pid) ? 'live-owner' : 'stale';
}

function readServerLock(): ServerLockInfo | null {
  try {
    const raw = JSON.parse(fs.readFileSync(SERVER_LOCK_FILE, 'utf-8'));
    if (raw && Number.isFinite(Number(raw.pid))) {
      return {
        pid: Number(raw.pid),
        startedAt: typeof raw.startedAt === 'string' ? raw.startedAt : new Date(0).toISOString(),
        port: typeof raw.port === 'number' ? raw.port : undefined,
        password: typeof raw.password === 'string' ? raw.password : null,
      };
    }
  } catch { /* absent or malformed = free */ }
  return null;
}

function writeServerLock(extra: { port?: number; password?: string | null } = {}): boolean {
  try {
    fs.mkdirSync(OLYMPUS_HOME, { recursive: true });
    const fd = fs.openSync(SERVER_LOCK_FILE, 'wx', 0o600);
    fs.writeSync(fd, JSON.stringify({
      pid: process.pid,
      startedAt: new Date().toISOString(),
      ...(extra.port ? { port: extra.port } : {}),
      ...(extra.password ? { password: extra.password } : {}),
    }, null, 2));
    fs.closeSync(fd);
    return true;
  } catch (e: any) {
    if (e?.code === 'EEXIST') return false;
    // A read-only home must not block the app; the pid file still guards.
    return true;
  }
}

function updateServerLock(port: number, password: string | null): void {
  try {
    const lock = readServerLock();
    if (!lock || lock.pid !== process.pid) return; // never touch another owner's lock
    fs.writeFileSync(SERVER_LOCK_FILE, JSON.stringify({
      pid: process.pid,
      startedAt: lock.startedAt,
      port,
      password,
    }, null, 2), { encoding: 'utf-8', mode: 0o600 });
    fs.chmodSync(SERVER_LOCK_FILE, 0o600);
  } catch { /* diagnostics only */ }
}

/** An empty or malformed lock older than the atomic-create window is debris. */
function malformedServerLockIsDebris(minAgeMs = 2_000): boolean {
  try {
    const st = fs.statSync(SERVER_LOCK_FILE);
    return Date.now() - st.mtimeMs >= minAgeMs && readServerLock() === null;
  } catch { return false; }
}

/** Remove the lock only when THIS process owns it. */
export function releaseServerLock(): void {
  try {
    const lock = readServerLock();
    if (lock && lock.pid === process.pid) fs.unlinkSync(SERVER_LOCK_FILE);
  } catch { /* already gone */ }
}

type LockAcquisition =
  | { kind: 'acquired' }
  | { kind: 'reuse'; info: ServerInfo }
  | { kind: 'timeout'; owner: number };

/**
 * Acquire the start lock, or reuse the server the current owner has ready.
 * Bounded patience (45 s): a wedged starter must not hang the first prompt
 * forever — the caller gets a named error instead of a silent second spawn.
 */
async function acquireServerLockOrReuse(): Promise<LockAcquisition> {
  const deadline = Date.now() + 45_000;
  for (;;) {
    if (writeServerLock()) return { kind: 'acquired' };

    const lock = readServerLock();
    const state = classifyServerLock(lock, isProcessAlive);
    if (state === 'self') return { kind: 'acquired' }; // serverPromise serialises us
    if (state === 'stale' || (state === 'free' && lock)) {
      const again = readServerLock();
      if (again && again.pid === lock?.pid && again.startedAt === lock?.startedAt) {
        try { fs.unlinkSync(SERVER_LOCK_FILE); } catch { /* raced */ }
        continue;
      }
    }
    if (!lock) {
      // Atomic creation precedes the short write. Never unlink a new owner's
      // empty file, but do reclaim an old empty/corrupt lock instead of
      // blocking every prompt for 45 seconds.
      if (malformedServerLockIsDebris()) {
        try { fs.unlinkSync(SERVER_LOCK_FILE); } catch { /* raced */ }
        continue;
      }
      if (Date.now() > deadline) return { kind: 'timeout', owner: 0 };
      await sleep(300);
      continue;
    }

    // A live owner is starting (or already started) the server. Reuse it as
    // soon as the pid file answers; never spawn a second one.
    const pidFile = readPidFile();
    const pidAlive = Boolean(pidFile && isProcessAlive(pidFile.pid));
    if (pidFile && pidAlive) {
      const probe = await probeServer(pidFile.port, pidFile.password);
      if (probe.ok) {
        return {
          kind: 'reuse',
          info: {
            port: pidFile.port,
            warm: true,
            password: pidFile.password,
            authed: probe.authed,
            protocol: await resolveProtocol(pidFile.port, pidFile.password),
          },
        };
      }
    }

    // Age alone never authorizes removal of a live owner's lock.
    if (Date.now() > deadline) return { kind: 'timeout', owner: lock.pid };
    await sleep(300);
  }
}

// A clean process exit must not leave the next launch waiting on a dead lock.
// A detached walker imports this module for types/helpers only: the shared
// warm server belongs to the app process, never to the walker.
if (process.env.OLYMPUS_DETACHED_WALK !== '1') {
  try { process.once('exit', () => releaseServerLock()); } catch { /* non-node host */ }
}

/**
 * Drop the cached server state so the next ensureServer() re-probes and
 * (re)spawns. Used when a run fails at the server level (before the message
 * was posted) — the server may have crashed.
 */
export function invalidateServer() {
  // The ORIGINAL semantics — RESTORED (the fixture catch): drop the cached
  // handle ONLY. This is the #61 transport-retry contract: after a
  // pre-spawn failure the next ensureServer() re-adopts the warm serve
  // THROUGH THE PIDFILE (password + all) — killing it here would break the
  // re-adopt path the retry machinery depends on. The strategy-switch KILL
  // lives in killWarmServerForStrategy() below.
  serverPromise = null;
  serverChild = null;
}

/**
 * #STRATEGY-RESPECT (the user's specimen, 2026-10-19): the strategy-switch
 * kill. invalidateServer() only dropped the cached handle — the serve
 * PROCESS kept running with the OLD strategy's models loaded at boot, and
 * the next ensureServer() DISCOVERED + re-attached to it, so every session
 * kept riding the previous strategy's lanes after a switch (the "marked
 * free but kept riding GO" class). The switch now KILLS the warm serve
 * (the config is loaded at spawn): our own child gets SIGTERM; an adopted
 * foreign serve gets the guarded stale-kill (alive + opencode + not us —
 * the fixture specimen: a pidfile carrying process.pid must never die by
 * this hand). The pidfile dies with it — the next prompt cold-starts
 * (~5s) against the fresh opencode.json. THE STRATEGY RESPECTS THE CONFIG.
 */
function performWarmServerKill(reason: string): void {
  const killServeTree = (pid: number) => {
    // v0.1.38 — the tree, not the group. OpenCode's MCP children are their
    // own process-group leaders; only the PPID walk reaches them.
    const killed = killTree(pid, 'SIGTERM');
    const timer = setTimeout(() => killTree(pid, 'SIGKILL'), 5_000);
    timer.unref?.();
    console.log(`[opencode-session] ${reason} — warm serve tree ${pid} SIGTERM (${killed.length} process(es); the next prompt cold-starts on the fresh config)`);
  };
  if (serverChild && serverChild.exitCode === null && serverChild.signalCode === null) {
    killServeTree(serverChild.pid ?? 0);
  } else {
    const pidFile = readPidFile();
    if (pidFile && pidFile.pid !== process.pid && isProcessAlive(pidFile.pid) && isOpencodeProcess(pidFile.pid)) {
      killServeTree(pidFile.pid);
    }
  }
  removePidFile();
  serverChild = null;
  serverPromise = null;
}

/**
 * #176: a strategy switch while a turn STREAMS must not cut the live turn.
 * The kill is deferred until the active run count hits zero; the next prompt
 * then cold-starts on the fresh config. Switching while idle kills now.
 */
/** v0.0.96 — the in-flight chat turns the hibernate gate must not cut. */
export function activeRunCount(): number {
  return activeRuns.size;
}

/**
 * Wait for every active warm turn to settle. Used by hibernate: a turn that
 * is streaming must finish (or be explicitly cancelled) before the chat
 * server is stopped. Returns true when idle, false on timeout.
 */
export async function waitForActiveRuns(timeoutMs = 60_000): Promise<boolean> {
  const deadline = Date.now() + Math.max(0, timeoutMs);
  while (activeRuns.size > 0) {
    if (Date.now() >= deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return true;
}

export function killWarmServerForStrategy(): { deferred: boolean } {
  if (activeRuns.size > 0) {
    pendingStrategyKill = true;
    console.log(`[opencode-session] strategy switch — warm-server kill DEFERRED until ${activeRuns.size} active run(s) finish (the live turn is not cut)`);
    return { deferred: true };
  }
  pendingStrategyKill = false;
  performWarmServerKill('strategy switch');
  return { deferred: false };
}

/** Apply a deferred strategy kill once no run is active. Returns true if it fired. */
export function applyPendingStrategyKill(): boolean {
  if (!pendingStrategyKill || activeRuns.size > 0) return false;
  pendingStrategyKill = false;
  performWarmServerKill('strategy switch (deferred)');
  return true;
}

function nextPort(start: number): number {
  return (start % 65535) + 1;
}

// ---------------------------------------------------------------------------
// Stale-serve reaping (Phase B fix a+b) — orphaned `opencode serve`
// processes contend with the active one on the shared SQLite DB
// (~/.local/share/opencode/opencode.db), which crash-loops the newer serve
// (ServeError) and surfaces "fetch failed" to the client.
// ---------------------------------------------------------------------------

/** True when /proc/<pid>/cmdline contains "opencode" (guards against killing
 *  an unrelated process that happens to own the port). */
/** Read a process command line from /proc (Linux); empty when unavailable. */
function processCmdline(pid: number): string {
  try { return fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').replace(/\0/g, ' ').trim(); } catch { return ''; }
}

function isOpencodeProcess(pid: number): boolean {
  return processCmdline(pid).includes('opencode');
}

/** Find the PID listening on a TCP port. lsof first, ss as fallback. */
function findPortOwnerPid(port: number): number | null {
  try {
    const out = execSync(`lsof -t -i :${port} -sTCP:LISTEN 2>/dev/null`, { timeout: 3000 }).toString().trim();
    const pid = parseInt(out.split('\n')[0] || '', 10);
    if (Number.isFinite(pid) && pid > 0) return pid;
  } catch {}
  try {
    const out = execSync(`ss -ltnp "sport = :${port}" 2>/dev/null`, { timeout: 3000 }).toString();
    const m = out.match(/pid=(\d+)/);
    if (m) {
      const pid = parseInt(m[1], 10);
      if (Number.isFinite(pid) && pid > 0) return pid;
    }
  } catch {}
  return null;
}

/** SIGTERM → wait ≤3s → SIGKILL a stale opencode serve. No-op when the PID
 *  is not an opencode process (safety) or is already dead. */
async function killStaleServe(pid: number, reason: string): Promise<boolean> {
  if (!isProcessAlive(pid)) return true;
  if (!isOpencodeProcess(pid)) {
    console.log(`[opencode-session] NOT killing pid ${pid} (${reason}) — not an opencode process`);
    return false;
  }
  console.log(`[opencode-session] Killing stale opencode serve process tree (pid ${pid}) — ${reason}`);
  // v0.1.38 — the PPID tree, not the process group (MCP children lead their
  // own groups). `terminateTree` also reports the measured reclaim.
  const tree = await terminateTree(pid, 4_000);
  if (!tree.gone) console.log(`[opencode-session] WARNING: tree ${pid} has survivors after SIGKILL`);
  console.log(`[opencode-session] stale serve tree ${pid}: ${tree.killed.length} process(es), ${tree.freedMb} MB freed`);
  return tree.gone;
}

/**
 * Ensure a warm `opencode serve` instance is running. Returns the server
 * info. Idempotent — concurrent callers share one in-flight start.
 *
 * Reuse order:
 *   1. A live server recorded in the PID file (leftover from a previous
 *      app run) → reuse (warm).
 *   2. Any live opencode server already answering on the port → reuse.
 *   3. Otherwise spawn a fresh server (cold start).
 */
export async function ensureServer(): Promise<ServerInfo> {
  // v0.0.98-11 — reclaim MCP children orphaned by a previous serve.
  if (!orphanReaperRan) {
    orphanReaperRan = true;
    try {
      const reaped = reapOrphanProcesses('uvx mcp-server-git', 1_800);
      if (reaped.length > 0) console.log(`[opencode-session] reaped ${reaped.length} orphaned MCP child(ren): ${reaped.map((p) => p.pid).join(', ')}`);
      // v0.1.38 — every MCP name, tree-aware, foreign-CLI-safe.
      const mcp = await reapOrphanedMcpProcesses();
      if (mcp.killed.length > 0) console.log(`[opencode-session] reaped ${mcp.killed.length} orphaned MCP process(es) (${mcp.freedMb} MB): ${mcp.killed.join(', ')}`);
    } catch { /* best effort */ }
  }

  // #176: a deferred strategy kill applies before the next cold start.
  if (pendingStrategyKill && activeRuns.size === 0) applyPendingStrategyKill();
  if (serverPromise) {
    // Cache hit — the server was already established by an earlier call.
    // Report it as warm (if it died since, the warm run fails fast and the
    // caller falls back / invalidates).
    return serverPromise.then((info) => ({ ...info, warm: true, workspaceFresh: false }));
  }
  serverPromise = (async (): Promise<ServerInfo> => {
    // v0.0.31 (R31-03) — reap orphan hop servers once per app process. A hop
    // server is detached so it can outlive a request; without this it can
    // outlive the APP (the 2026-11-01 :41741 specimen: 57 min, 8 MCPs).
    try {
      const { reapOrphanHopServers, startLaneLifecycleSweeper } = await import('./hop-runtime/warm-server');
      // v0.1.27 — the lifecycle sweeper runs from app boot, so a lane left
      // warm by a previous run sleeps even before the next walk starts.
      startLaneLifecycleSweeper();
      const reaped = reapOrphanHopServers();
      if (reaped.length) console.log(`[opencode-session] reaped ${reaped.length} orphan hop server(s): ${reaped.join(', ')}`);
    } catch { /* the registry is diagnostics; never block the chat server */ }

    // R31-03 — ONE OWNER PER SERVE. Two processes must never both spawn.
    const lock = await acquireServerLockOrReuse();
    if (lock.kind === 'reuse') {
      console.log(`[opencode-session] another OLYMPUS process owns the start lock — reusing its server on :${lock.info.port}`);
      return lock.info;
    }
    if (lock.kind === 'timeout') {
      throw new Error(
        `another OLYMPUS process (pid ${lock.owner}) is starting the OpenCode server but did not become ready in 45s. ` +
        `Close the other OLYMPUS window and retry, or remove ${SERVER_LOCK_FILE} if no OLYMPUS process is alive.`,
      );
    }

    const configured = parseInt(process.env.OLYMPUS_OPENCODE_PORT || '', 10);
    const startPort = Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_PORT;

    // 1. Leftover server from a previous run (PID file).
    //    (fix a) If the recorded process is alive but its API is gone or
    //    no longer matches the stored password, it is a stale owner — kill
    //    it so it can't hold the port or contend on the shared SQLite DB.
    //    A dead PID's file is simply removed (stale-file cleanup).
    const pidFile = readPidFile();
    if (pidFile && isProcessAlive(pidFile.pid)) {
      const probe = await probeServer(pidFile.port, pidFile.password);
      console.log(`[opencode-session] pidfile probe: pid=${pidFile.pid} port=${pidFile.port} ok=${probe.ok} authed=${probe.authed} status=${probe.status ?? '-'}`);
      if (probe.ok) {
        console.log(`[opencode-session] Reusing warm OpenCode server on port ${pidFile.port} (pid ${pidFile.pid})`);
        releaseServerLock(); // a previous owner started it; we only reuse it
        return { port: pidFile.port, warm: true, password: pidFile.password, authed: probe.authed, protocol: await resolveProtocol(pidFile.port, pidFile.password) };
      }
      await killStaleServe(pidFile.pid, `pid file stale (API unreachable on port ${pidFile.port})`);
      removePidFile();
    } else if (pidFile) {
      // (fix a) Dead PID — stale file cleanup (B.5).
      removePidFile();
    }

    // 2/3. Scan ports: reuse anything that answers, otherwise spawn.
    //    (fix b) A 401 means a password-protected ORPHANED opencode serve
    //    occupies the port — previous lifecycle left it alive with a lost
    //    password. Kill it by port owner (after verifying it IS opencode)
    //    and re-probe the same port instead of spawning a second serve
    //    that would contend on the shared SQLite DB.
    let port = startPort;
    for (let i = 0; i <= PORT_SCAN; i++) {
      const probe = await probeServer(port, null);
      if (probe.ok) {
        console.log(`[opencode-session] Found running OpenCode server on port ${port} — reusing (no cold start)`);
        releaseServerLock(); // not our server; never hold the start lock for it
        return { port, warm: true, password: null, authed: false, protocol: await resolveProtocol(port, null) };
      }
      if (probe.status === 401) {
        const ownerPid = findPortOwnerPid(port);
        if (ownerPid && pidFile?.pid === ownerPid) {
          await killStaleServe(ownerPid, `stale OLYMPUS serve on port ${port} (401)`);
          continue; // re-probe the same port — our stale owner is gone now
        }
        throw new Error(
          `port ${port} is held by a password-protected opencode serve (pid ${ownerPid ?? 'unknown'}) that is not this app's — ` +
          'close that session or set OLYMPUS_OPENCODE_PORT to a free port',
        );
      }
      if (i < PORT_SCAN) port = nextPort(port);
    }

    // No live server — spawn one (the only cold start). v0.1.38: never scan
    // to a new port. A foreign listener on 3777 is named, not bypassed.
    port = startPort;
    const occupied = findPortOwnerPid(startPort);
    if (occupied && occupied !== process.pid) {
      throw new Error(
        `port ${startPort} is held by pid ${occupied} (${processCmdline(occupied) || 'unknown command'}) — ` +
        'refusing to spawn a second serve; close the owner or set OLYMPUS_OPENCODE_PORT',
      );
    }
    let lastError: string | null = null;
    for (let attempt = 0; attempt <= PORT_SCAN; attempt++) {
      try {
        const info = await spawnServer(port);
        return info;
      } catch (err: any) {
        lastError = err?.message || String(err);
        if (attempt < PORT_SCAN) port = nextPort(port);
      }
    }
    releaseServerLock();
    throw new Error(`failed to start opencode serve: ${lastError || 'unknown error'}`);
  })();
  return serverPromise;
}

async function spawnServer(port: number): Promise<ServerInfo> {
  const password = randomBytes(16).toString('hex');

  // #DB-HEALTH: repair a partial-migration opencode DB (missing
  // session_input table) before spawning — otherwise every prompt 500s.
  try { ensureOpencodeDbHealthy(); } catch (e) { console.warn('[opencode-session] DB health check failed:', e); }
  // #V0.0.16: prune stale lane-health entries (older than 24h) so the
  // registry doesn't carry stale "alive" readings.
  try { pruneStaleLanes(); } catch (e) { console.warn('[opencode-session] lane-health prune failed:', e); }

  try {
    fs.mkdirSync(OLYMPUS_HOME, { recursive: true });
  } catch {}

  // Keep a bounded log: rotate if it exceeds 1 MB.
  try {
    const st = fs.statSync(LOG_FILE);
    if (st.size > 1024 * 1024) fs.renameSync(LOG_FILE, LOG_FILE + '.1');
  } catch {}

  const logFd = fs.openSync(LOG_FILE, 'a');
  // #99: the serve runs IN THE WORKSPACE LANE — never the repo root. The
  // 2026-10-07 UAT created exemplo-landingpage/ inside the working tree
  // because this spawn inherited findOlympusRoot() as cwd.
  const lane = resolveWorkspaceLane();
  const child = spawnOpencode(
    ['serve', '--port', String(port)],
    {
      cwd: lane.dir,
      extraEnv: {
        OPENCODE_SERVER_PASSWORD: password,
        // #147: the v2 serve AUTO-UPDATES by default — it silently restarts
        // the binary mid-flight (the tap3 specimen: the readback 401'd after
        // a 100s wait because the serve had replaced itself). The warm lane
        // pins its own binary; updates happen when OLYMPUS chooses.
        OPENCODE_DISABLE_AUTOUPDATE: '1',
        // Tell the OLYMPUS overlay where the OLYMPUS API lives (heartbeat,
        // live.jsonl capture, etc.). Electron runs Next on PORT (3737); the
        // overlay's own default (http://127.0.0.1:3000) points nowhere.
        OLYMPUS_API_BASE: process.env.OLYMPUS_API_BASE
          || (process.env.PORT ? `http://127.0.0.1:${process.env.PORT}` : 'http://127.0.0.1:3737'),
        // #95 (ROOT-LANE-ADOPT): the app-spawned serve IS the root session —
        // inject the opt-in lane so the Part-3 trio (bus + Atlas + idle)
        // registers without the user exporting anything. The KILL-SWITCH
        // (HIGIENIA-1 H1c): `~/.olympus/root-session-lane-off` — the user's
        // structural opt-out; the lane is opt-in by design, and the opt-out
        // is now structural too (touch the file, restart, the lane is off).
        ...(fs.existsSync(path.join(os.homedir(), '.olympus', 'root-session-lane-off'))
          ? {}
          : { OLYMPUS_ROOT_SESSION: '1' }),
      },
      stdio: ['ignore', logFd, logFd] as const,
      detached: true,
    },
  );
  child.unref();
  serverChild = child;
  serverLogFd = logFd;

  const deadline = Date.now() + SERVER_READY_TIMEOUT_MS;
  // Log offset at spawn start — the ServeError fast-fail reads only NEW
  // log bytes (older ServeErrors from previous spawns must not count).
  let logStartSize = 0;
  try { logStartSize = fs.statSync(LOG_FILE).size; } catch {}
  let consecutiveTimeouts = 0;

  for (;;) {
    // Child died before becoming ready — fail fast.
    if (child.exitCode !== null || child.signalCode !== null) {
      try { fs.closeSync(logFd); } catch {}
      serverChild = null;
      throw new Error(`opencode serve exited early (code ${child.exitCode ?? 'signal'})`);
    }
    const probe = await probeServer(port, password);
    if (probe.ok) {
      writePidFile(port, password, child.pid ?? process.pid);
      updateServerLock(port, password);
      console.log(`[opencode-session] OpenCode server ready on port ${port} (pid ${child.pid})`);
      return { port, warm: false, password, authed: probe.authed, workspaceDir: lane.dir, workspaceFresh: lane.fresh, protocol: await resolveProtocol(port, password) };
    }
    consecutiveTimeouts = probe.timedOut ? consecutiveTimeouts + 1 : 0;
    // (Phase B) fast-fails for dead ports — each dead port previously
    // burned the full 60s SERVER_READY_TIMEOUT, blowing the route's 120s
    // startup budget (freeze 2026-09-29). Two signatures:
    //   - crash-loop: the child logs "ServeError" repeatedly, never binds.
    //   - boot-hang: the child binds ("listening") but never ANSWERS —
    //     /config requests hang during DB-lock contention with a draining
    //     orphan. A healthy serve answers in <100ms, so 3 consecutive
    //     probe timeouts (≈7.5s) prove the hang.
    let crashLooped = false;
    try {
      const st = fs.statSync(LOG_FILE);
      if (st.size > logStartSize) {
        const len = Math.min(st.size - logStartSize, 64 * 1024);
        const chunk = Buffer.alloc(len);
        const fd = fs.openSync(LOG_FILE, 'r');
        fs.readSync(fd, chunk, 0, len, st.size - len);
        fs.closeSync(fd);
        crashLooped = chunk.toString('utf8').includes('ServeError');
      }
    } catch {}
    if (crashLooped || consecutiveTimeouts >= 3) {
      const why = crashLooped ? 'ServeError in log' : `${consecutiveTimeouts} consecutive probe timeouts (hung serve)`;
      try { child.kill('SIGKILL'); } catch {}
      try { fs.closeSync(logFd); } catch {}
      serverChild = null;
      throw new Error(`opencode serve ${why} on port ${port} — falling through to next port`);
    }
    if (Date.now() > deadline) {
      try { child.kill('SIGTERM'); } catch {}
      try { fs.closeSync(logFd); } catch {}
      serverChild = null;
      throw new Error(`opencode serve did not become ready on port ${port} within ${SERVER_READY_TIMEOUT_MS / 1000}s`);
    }
    await sleep(500);
  }
}

/** Kill the warm server (app exit). Removes the PID file. */
/**
 * Respond to a pending OpenCode permission request. `reply` is one of
 * "once" | "always" | "reject" (matches POST /permission/{requestID}/reply).
 * Returns true when the reply was accepted by the warm server.
 */
export async function respondToPermission(
  requestID: string,
  reply: 'once' | 'always' | 'reject',
): Promise<boolean> {
  const server = await ensureServer();
  const auth = server.authed ? server.password : null;
  const res = await apiFetch(
    server.port,
    auth,
    `/permission/${encodeURIComponent(requestID)}/reply`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reply }),
    },
    10_000,
  );
  return res.ok;
}

export interface CleanupResult {
  killed: number[];
  freedMb: number;
  gone: boolean;
}

/** The live serve PID this process can safely own (never a foreign CLI). */
function servePid(): number | null {
  if (serverChild && serverChild.pid && isTreePidAlive(serverChild.pid)) return serverChild.pid;
  const pidFile = readPidFile();
  if (!pidFile || pidFile.pid === process.pid || !isTreePidAlive(pidFile.pid)) return null;
  try {
    const cwd = fs.readlinkSync(`/proc/${pidFile.pid}/cwd`);
    if (cwd.startsWith(OLYMPUS_HOME) || cwd.startsWith(VAULT_ROOT)) return pidFile.pid;
  } catch { /* not Linux / gone */ }
  return null;
}

/**
 * v0.1.38 — THE REAL CLEANUP. The old function signalled the serve and left
 * its MCP children (each its own pgid) alive. This awaits the full tree death
 * and returns the measured reclaim, so hibernate can prove what it freed.
 */
export async function cleanupServerAsync(): Promise<CleanupResult> {
  pendingStrategyKill = false;
  abortActiveRuns('warm server reset');
  const pid = servePid();
  let result: CleanupResult = { killed: [], freedMb: 0, gone: true };
  if (pid) {
    result = await terminateTree(pid, 5_000);
    console.log(`[opencode-session] cleanupServerAsync: tree ${pid} — ${result.killed.length} process(es), ${result.freedMb} MB freed, gone=${result.gone}`);
  }
  removePidFile();
  releaseServerLock();
  if (serverLogFd !== null) {
    try { fs.closeSync(serverLogFd); } catch {}
    serverLogFd = null;
  }
  serverChild = null;
  serverPromise = null;
  return result;
}

export function cleanupServer() {
  // #175: a reset kills the serve under live runs — abort them with a name.
  pendingStrategyKill = false;
  abortActiveRuns('warm server reset');
  const pid = servePid();
  if (pid) {
    // v0.1.38 — the tree, not the process group: OpenCode spawns every MCP
    // child as its own group leader, so `kill(-servePid)` never reached them.
    const killed = killTree(pid, 'SIGTERM');
    const timer = setTimeout(() => killTree(pid, 'SIGKILL'), 5_000);
    timer.unref?.();
    console.log(`[opencode-session] cleanupServer: tree ${pid} signalled (${killed.length} process(es))`);
  }
  removePidFile();
  releaseServerLock();
  if (serverLogFd !== null) {
    try { fs.closeSync(serverLogFd); } catch {}
    serverLogFd = null;
  }
  serverChild = null;
  serverPromise = null;
}

// ---------------------------------------------------------------------------
// Conversation → session mapping
// ---------------------------------------------------------------------------

function sessionMap(project?: string | null): Record<string, SessionRecord> {
  return loadProjectSessions(project || null);
}

function saveSessionMap(project: string | null | undefined, map: Record<string, SessionRecord>): void {
  saveProjectSessions(project || null, map);
}

/** Does this session still exist on the serve we are about to post to? A
 *  non-404 transport failure keeps the record (never lose context on a blip);
 *  only an explicit 404 recreates the session. */
async function sessionExists(server: ServerInfo, sessionId: string): Promise<boolean> {
  try {
    const res = await apiFetch(
      server.port,
      server.authed ? server.password : null,
      v2Path(server, `/session/${sessionId}`),
      {},
      2_500,
    );
    if (res.status !== 404) return true;
    // Some v2 builds expose the session only through its message feed; a 404
    // on the bare resource is not proof of death until the feed also 404s.
    const feed = await apiFetch(
      server.port,
      server.authed ? server.password : null,
      v2Path(server, `/session/${sessionId}/message`),
      {},
      2_500,
    );
    return feed.status !== 404;
  } catch {
    return true;
  }
}

/**
 * Forget a conversation's session mapping (issue #21), scoped to its project.
 * The old global map could only forget one project's entry; with one file per
 * project a reset in one project cannot touch another.
 */
export function forgetConversation(conversationId: string, project?: string | null): boolean {
  if (!conversationId) return false;
  return forgetProjectConversation(project || null, conversationId);
}

/**
 * Get the opencode session ID for a chat conversation, creating it on the
 * warm server on first use. The mapping is PER PROJECT (v0.1.40): a
 * conversation id reused by another tab can never inherit this project's
 * session, and every project keeps its own context across app restarts.
 */
export async function getOrCreateSession(conversationId: string, project?: string | null): Promise<string> {
  const server = await ensureServer();
  const directory = server.protocol === 'v2' && project ? resolveProjectHome(project) : null;
  if (project && server.protocol === 'v2' && (!directory || !fs.existsSync(directory))) throw new Error('Project directory unavailable');
  const map = sessionMap(project);
  const existing = map[conversationId];

  if (existing?.sessionId) {
    // Defense in depth: a legacy/duplicated id must never cross projects.
    if (conversationProjectMismatch(existing, project) || (directory && existing.directory !== directory)) {
      delete map[conversationId];
      saveSessionMap(project, map);
    } else {
      // A port change (serve respawn) or a record written before v0.1.40
      // triggers ONE existence probe; the same-port fast path stays free.
      const needsProbe = !existing.serverPort || existing.serverPort !== server.port || !existing.validatedAt;
      if (!needsProbe || await sessionExists(server, existing.sessionId)) {
        existing.lastUsedAt = new Date().toISOString();
        existing.project = project ?? existing.project ?? null;
        existing.serverPort = server.port;
        existing.validatedAt = new Date().toISOString();
        map[conversationId] = existing;
        saveSessionMap(project, map);
        return existing.sessionId;
      }
      // The mapped session is gone (404) — recreate, never post into a corpse.
      delete map[conversationId];
      saveSessionMap(project, map);
    }
  }

  // A cold serve can take >10s to accept the create (plugin load + config
  // reconcile). The old default timeout aborted the setup and dropped the
  // whole turn to the one-shot lane (the AIME 23:08 specimen: "Session setup
  // failed (This operation was aborted)"). Give it 30s.
  const res = await apiFetch(
    server.port,
    server.authed ? server.password : null,
    v2Path(server, '/session'),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: `Olympus Terminal — ${new Date().toISOString()}`, ...(directory ? { location: { directory } } : {}) }),
    },
    30_000,
  );
  if (!res.ok) {
    throw new Error(`create session failed (HTTP ${res.status}) [debug: port=${server.port} authed=${server.authed} proto=${server.protocol} path=${v2Path(server, '/session')}]`);
  }
  const data: any = await res.json().catch(() => null);
  if (directory && (data?.data ?? data)?.location?.directory !== directory) throw new Error('Session project location not confirmed');
  const sessionId = typeof data?.id === 'string' ? data.id : (typeof data?.data?.id === 'string' ? data.data.id : null);
  if (!sessionId) {
    throw new Error('create session returned no id');
  }

  map[conversationId] = {
    sessionId,
    createdAt: new Date().toISOString(),
    lastUsedAt: new Date().toISOString(),
    project: project ?? null,
    ...(directory ? { directory } : {}),
    serverPort: server.port,
    validatedAt: new Date().toISOString(),
  };
  saveSessionMap(project, map);
  return sessionId;
}

// ---------------------------------------------------------------------------
// Warm message execution
// ---------------------------------------------------------------------------

export interface WarmRunResult {
  code: number;
  sessionId: string;
  /** Human-readable error (when code !== 0). */
  error?: string;
  /** True if events were delivered before the failure (prevents double-send fallback). */
  receivedEvents: boolean;
  /** True if the message POST was sent to the server. */
  postStarted: boolean;
  /** Provider/transport HTTP status when the failure carried one structurally
   *  (APIError data.statusCode, or a non-2xx POST). Absent when the failure had
   *  no status — classifyRetry then falls back to matching the error string. */
  statusCode?: number;
  /** #60 (BATCH 13): set when the client went away mid-run and the
   *  server-side prompt was aborted after the grace window. The route emits
   *  this as the run_abandoned telemetry event. */
  abandoned?: {
    session_id: string;
    last_event_ts: string;
    grace_ms: number;
  };
}

export interface WarmRunOptions {
  /** A posted Global task can have side effects even before its first SSE event. */
  preventReplay?: boolean;
  sessionId: string;
  text: string;
  /** Agent id (apollo, callimachus, ...). Defaults to the session's agent. */
  agent?: string;
  /** v0.2.13 — the user's chosen UI language; the LANGUAGE LAW follows it. */
  uiLanguage?: string | null;
  /** Receives mapped UI events (step_start / text / step_finish / tool.* / error / log). */
  onEvent: (ev: any) => void;
  /** Abort signal (client disconnect). */
  signal?: AbortSignal;
  /** Hard cap on the whole message run. */
  maxRuntimeMs?: number;
  /** #62 (BATCH 13): the run's task class — scales the watchdog's idle
   *  budget (complex/architectural get 3x). Absent = base budget. */
  complexity?: string | null;
  /** v0.0.96 — an optional per-message burn model (`provider/id`). It is
   *  selected ON THE SESSION before the prompt; the god's agent/prompt is
   *  unchanged. A failed selection stops the prompt. */
  model?: string | null;
  /** v0.1.27 — the project the turn belongs to. Used by the benchmark flush
   *  so a warm process (one fixed cwd) still attributes the row correctly. */
  project?: string | null;
}

/**
 * Per-conversation in-flight lock: the interactive terminal is single-flight,
 * but this protects the shared server from overlapping runs on the same
 * session (e.g. an answer arriving while a prompt is still streaming).
 */
const sessionLocks = new Map<string, Promise<void>>();

async function withSessionLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = sessionLocks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  const chain = prev.then(() => gate);
  sessionLocks.set(key, chain);
  await prev.catch(() => {});
  try {
    return await fn();
  } finally {
    release();
    if (sessionLocks.get(key) === chain) sessionLocks.delete(key);
  }
}

/**
 * Benchmark accumulator (issue #28).
 *
 * One window per (sessionID, agent). Sums step-finish token/cost counters and
 * wall-clock, then emits one row per agent on flush.
 *
 * R-C FINDING — why `agent` is null for now, not "multi":
 *  message.updated's AssistantMessage (SDK types.gen.d.ts:98-127) carries
 *  modelID/providerID/mode/parentID but NO agent-name field, so the join key
 *  R-A assumes does not exist. The only agent name on the wire is a `subtask`
 *  Part (types.gen.d.ts:349-352), which appears only for dispatched
 *  subagents — god turns have no counterpart, so per-agent rows would
 *  attribute demigod work while leaving god turns unattributed (asymmetric,
 *  silently wrong totals). Per R-C this module therefore keeps the per-agent
 *  sub-map SHAPE (so R-A lands as a one-line change once an agent name is
 *  available) but parks unattributed counters under the reserved key
 *  MULTI_KEY. Corroborating: `god_working` — the event the UI would use to
 *  learn agent names — was never emitted by this module (or any other); its
 *  single consumer was removed as dead code in issue #31, so it is now
 *  unreferenced rather than merely unreachable.
 *
 * The key is deliberately not the literal "multi": if real agent names ever
 * arrive, a god or demigod could legitimately be called "multi" and would
 * then collide with this bucket.
 */
const MULTI_KEY = '__multi__';

interface AgentBucket {
  agentName: string;
  tokens_input: number;
  tokens_output: number;
  tokens_reasoning: number;
  tokens_cache_read: number;
  tokens_cache_write: number;
  spend_usd: number;
  tool_call_count: number;
  had_error: boolean;
  /** messageID -> model, from message.updated (runtime beats registry config). */
  modelByMessage: Map<string, string>;
  /** messageID -> providerID, from message.updated. */
  providerByMessage: Map<string, string>;
  /** step-finish part IDs already counted — re-sent parts must not double-count. */
  countedSteps: Set<string>;
  taskSignature: string;
  firstTs: number;
  lastTs: number;
  /** v0.0.26 — the row's god (never 'multi' for an attributed bucket). */
  god: string;
  /** v0.0.26 — god turn vs demigod child turn vs unknown. */
  scope: AgentScope;
}

/** sessionID -> agentName -> bucket */
const accumulators = new Map<string, Map<string, AgentBucket>>();

/**
 * v0.1.27 — sessionID -> project slug. The warm server has ONE fixed cwd,
 * so `process.env.OLYMPUS_ACTIVE_PROJECT` cannot attribute a background
 * tab's turn. This in-memory map (set by the explicit tab project) feeds the
 * benchmark flush; the persisted conversation map feeds the cost reports.
 */
const sessionProjects = new Map<string, string>();

/**
 * v0.0.26 — session → (agent, topic god). The warm run sets its own entry;
 * child sessions are registered when the stream names their agent. Without
 * this every row bucketed as `multi` (the v1 attribution limit).
 */
const sessionAgents = new Map<string, SessionAgent>();

function getBucket(sessionID: string, fallbackGod?: string | null): AgentBucket {
  const identity = identityFor(sessionAgents, sessionID, fallbackGod);
  const agentName = identity.agentName;
  let byAgent = accumulators.get(sessionID);
  if (!byAgent) {
    byAgent = new Map();
    accumulators.set(sessionID, byAgent);
  }
  let b = byAgent.get(agentName);
  if (!b) {
    b = {
      agentName,
      god: identity.god,
      scope: identity.scope,
      tokens_input: 0,
      tokens_output: 0,
      tokens_reasoning: 0,
      tokens_cache_read: 0,
      tokens_cache_write: 0,
      spend_usd: 0,
      tool_call_count: 0,
      had_error: false,
      modelByMessage: new Map(),
      providerByMessage: new Map(),
      countedSteps: new Set(),
      taskSignature: '',
      firstTs: Date.now(),
      lastTs: Date.now(),
    };
    byAgent.set(agentName, b);
  }
  return b;
}

/** message.updated: remember the runtime model for this messageID. */
function noteMessageModel(sessionID: string, info: any): void {
  if (!info || typeof info.id !== 'string') return;
  const b = getBucket(sessionID);
  if (typeof info.modelID === 'string' && info.modelID) b.modelByMessage.set(info.id, info.modelID);
  if (typeof info.providerID === 'string' && info.providerID) b.providerByMessage.set(info.id, info.providerID);
}

/** step-finish: fold this step's tokens + cost into the bucket. */
function noteStepFinish(sessionID: string, part: any): void {
  if (!part || typeof part.id !== 'string') return;
  const b = getBucket(sessionID);
  if (b.countedSteps.has(part.id)) return; // re-sent part, already counted
  b.countedSteps.add(part.id);
  const t = part.tokens || {};
  const cache = t.cache || {};
  b.tokens_input += num(t.input);
  b.tokens_output += num(t.output);
  b.tokens_reasoning += num(t.reasoning);
  b.tokens_cache_read += num(cache.read);
  b.tokens_cache_write += num(cache.write);
  b.spend_usd += num(part.cost);
  b.lastTs = Date.now();
}

function noteToolCall(sessionID: string): void {
  const b = getBucket(sessionID);
  b.tool_call_count++;
  b.lastTs = Date.now();
}

/**
 * #V2-ERRORS: the lane the CHAT is actually riding — read from the warm
 * server's workspace config (the file opencode.json the serve loaded).
 * Returns null when the config is unreadable; the caller then records
 * nothing rather than guessing a lane name.
 */
function resolveActiveLaneForHealth(): string | null {
  try {
    return activeModelFor('apollo')?.full ?? null;
  } catch {
    return null;
  }
}

function noteSessionError(sessionID: string): void {
  getBucket(sessionID).had_error = true;
}

/**
 * Issue #35: app-side error marker for failure paths OUTSIDE the event feed
 * (route-level fail(), runWarmMessage HTTP failures). Deliberately does NOT
 * create a bucket via getBucket() — if the window already flushed, creating
 * one would re-arm a zero-activity ghost row. Marks only live buckets.
 */
export function markSessionError(sessionID: string): void {
  const byAgent = accumulators.get(sessionID);
  if (!byAgent) return;
  for (const b of byAgent.values()) b.had_error = true;
}

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

/**
 * Set the content-free task signature for this window. Only the hash of it is
 * ever persisted, so the raw string stays in memory.
 */
function setBenchmarkTaskSignature(sessionID: string, taskSignature: string): void {
  const byAgent = accumulators.get(sessionID);
  if (!byAgent) return;
  for (const b of byAgent.values()) b.taskSignature = taskSignature;
}

/**
 * Emit one row per agent for this session, then reset the window.
 *
 * Recording OFF is a strict no-op: if nothing accumulated we return before any
 * config read, so no dir or file is ever created. Failures never propagate —
 * this runs on the SSE path.
 */
function flushBenchmarkAccumulator(sessionID: string): void {
  try {
    const byAgent = accumulators.get(sessionID);
    if (!byAgent || byAgent.size === 0) return; // empty guard: dedupes double flush
    if (!loadBenchmarkConfig().recordingEnabled) {
      accumulators.delete(sessionID);
      return;
    }
    const strategy = activeStrategyId();
    const stack = Array.isArray(process.env.OLYMPUS_ACTIVE_STACK)
      ? process.env.OLYMPUS_ACTIVE_STACK
      : (process.env.OLYMPUS_ACTIVE_STACK || null);
    // v0.1.27 — the explicit tab project wins over the warm process's fixed
    // env. A spawned hop still carries its own OLYMPUS_ACTIVE_PROJECT.
    const project = sessionProjects.get(sessionID) ?? (process.env.OLYMPUS_ACTIVE_PROJECT || null);

    for (const b of byAgent.values()) {
      // Runtime model wins; fall back to the most recent message's model.
      let model: string | null = null;
      for (const m of b.modelByMessage.values()) model = m;
      if (!model) for (const m of b.providerByMessage.values()) model = m;
      // v0.0.26 — the bucket knows who it is: a god turn is (god, null), a
      // child session is (parentGod, demigod), unknown stays 'multi'.
      appendBenchmarkEntry({
        sessionID,
        taskSignature: b.taskSignature || sessionID,
        stack,
        project,
        model,
        strategy,
        tokens_input: b.tokens_input,
        tokens_output: b.tokens_output,
        tokens_reasoning: b.tokens_reasoning,
        tokens_cache_read: b.tokens_cache_read,
        tokens_cache_write: b.tokens_cache_write,
        spend_usd: b.spend_usd,
        had_error: b.had_error,
        tool_call_count: b.tool_call_count,
        duration_ms: b.lastTs - b.firstTs,
        god: b.god,
        demigod: b.scope === 'demigod' ? b.agentName : null,
      });
    }
    accumulators.delete(sessionID);
  } catch (err: any) {
    console.error('[olympus:benchmarks] flush failed:', err?.message);
  }
}

/** Best-effort flush of every open window (toggle-off, app shutdown). */
function flushAllBenchmarkAccumulators(): void {
  for (const sessionID of Array.from(accumulators.keys())) flushBenchmarkAccumulator(sessionID);
}

/**
 * Issue #40: hold reasoning that arrives before the first step-start.
 *
 * The stepStarted gate exists to keep the user's own message parts out of the
 * assistant's stream. On some models (DeepSeek R1-style, glm-5.3) the
 * reasoning part lands BEFORE step-start, so the gate threw it away — and
 * because reasoning is emitted once, final-text-only, nothing ever recovered
 * it. The terminal's own comment claimed it "can arrive before step_start",
 * which this path made unreachable.
 *
 * Buffering is capped: an unbounded reasoning prelude would be an
 * unbounded transcript for a model that thinks at length.
 */
/**
 * v0.0.86 — the default turn ceiling. It was 10 min in this module and 15 min
 * in the action route, while the hop runtime allows 25 min base / 30 min hard:
 * a long hop died at the app's shorter ceiling ("maximum runtime of 15
 * minutes", AIME c13b-sakuga-ingest). 30 min bounds real hangs without
 * killing legitimate artifact work; OLYMPUS_MAX_RUNTIME_MS overrides both
 * lanes. Keep this in sync with src/app/api/olympus/action/route.ts.
 */
export const DEFAULT_MAX_RUNTIME_MS = 30 * 60_000;

/**
 * v0.0.86 — the pre-step reasoning cap. 8 KB cut real thinking mid-sentence
 * (the user's "os pensamentos sempre são cortados" report); 48 KB keeps a
 * full prelude for long-thinking models while still bounding the transcript.
 */
const PRE_STEP_REASONING_MAX = 48 * 1024;

function bufferPreStepReasoning(state: { reasoningPre?: string }, text: string): void {
  if (!text) return;
  const held = (state.reasoningPre ?? '') + text;
  state.reasoningPre =
    held.length <= PRE_STEP_REASONING_MAX
      ? held
      : `${held.slice(0, PRE_STEP_REASONING_MAX)}\n\n[reasoning truncated at ${PRE_STEP_REASONING_MAX / 1024} KB]`;
}

/** Emit anything buffered before the step began, then clear it. */
function flushPreStepReasoning(
  state: { reasoningPre?: string },
  sessionId: string | undefined,
  onEvent: (ev: any) => void,
): void {
  const held = state.reasoningPre;
  if (!held) return;
  state.reasoningPre = '';
  onEvent({
    type: 'reasoning',
    timestamp: Date.now(),
    sessionID: sessionId,
    part: { type: 'reasoning', text: held, prelude: true },
  });
}

/** Map a server SSE event / message part into the UI event format. */
function mapEvent(
  ev: any,
  sessionId: string,
  state: {
    textBuf: Map<string, string>;
    textEmitted: Set<string>;
    toolEmitted: Set<string>;
    stepStarted: boolean;
    stepFinished: boolean;
    gotError: boolean;
    userMessageIds: Set<string>;
    lastFrameAt: number;
    /** Issue #40: reasoning that arrived BEFORE the first step-start is held
     *  here instead of being dropped, then flushed with a prelude marker. */
    reasoningPre?: string;
    /** #185: the dispatching god (the run's agent) — child-session frames
     *  carry the demigod, never the god; the pair needs both. */
    god?: string;
    /** #185: child sessionID → demigod name (discovered from
     *  session.created/updated parentID + the subtask part). */
    childSessions?: Map<string, string>;
    /** #185: per-child-part emitted text length (delta streaming). */
    childTextLen?: Map<string, number>;
    childReasoningLen?: Map<string, number>;
    /** #185: child tool parts already emitted (one frame each). */
    childToolEmitted?: Set<string>;
  },
  onEvent: (ev: any) => void,
) {
  const props = ev?.properties;
  const part = props?.part;

  // ── #185: child-session discovery ───────────────────────────────────
  // A subtask spawns a CHILD session; its parts carry the child sessionID,
  // so the main-session filter dropped the demigod's whole stream. The
  // session frame names the parent + the agent; remember the pair.
  if ((ev?.type === 'session.created' || ev?.type === 'session.updated') && props?.info) {
    const info = props.info;
    if (info.id !== sessionId && info.parentID === sessionId && typeof info.agent === 'string' && info.agent) {
      state.childSessions?.set(info.id, info.agent);
      rememberSessionAgent(sessionAgents, info.id, { agent: info.agent, god: state.god || 'apollo' });
    }
    return;
  }
  if (ev?.type === 'session.idle' && props?.sessionID && props.sessionID !== sessionId) {
    const demigod = state.childSessions?.get(props.sessionID);
    if (demigod) {
      onEvent({ type: 'demigod_done', timestamp: Date.now(), sessionID: sessionId, god: state.god || '', demigod });
      state.childSessions?.delete(props.sessionID);
      return;
    }
  }

  switch (ev?.type) {
    case 'message.updated': {
      // Track user messages so we never echo the user's own text as a
      // `text` event (the one-shot `--format json` path only emits the
      // assistant's response).
      if (props?.sessionID === sessionId && props?.info?.role === 'user' && typeof props?.info?.id === 'string') {
        state.userMessageIds.add(props.info.id);
      }
      // Benchmark: retain the runtime model for this messageID. Note there is
      // no agent name here (see R-C finding above).
      if (props?.sessionID === sessionId && props?.info?.role === 'assistant') {
        noteMessageModel(sessionId, props.info);
      }
      // #185: a child assistant message names its agent — the most reliable
      // demigod source when the session frame lacked it.
      if (props?.sessionID !== sessionId && props?.info?.role === 'assistant' && typeof props?.info?.agent === 'string' && props.info.agent) {
        state.childSessions?.set(props.sessionID, props.info.agent);
        rememberSessionAgent(sessionAgents, props.sessionID, { agent: props.info.agent, god: state.god || 'apollo' });
      }
      return;
    }
    case 'message.part.delta': {
      if (props?.field !== 'text' || typeof props?.partID !== 'string') return;
      // #185: a child's text delta streams as demigod_text (suffix-only).
      if (props?.sessionID && props.sessionID !== sessionId) {
        const demigod = state.childSessions?.get(props.sessionID);
        if (!demigod) return;
        const cur = (state.childTextLen?.get(props.partID) ?? 0) + (typeof props.delta === 'string' ? props.delta.length : 0);
        state.childTextLen?.set(props.partID, cur);
        if (typeof props.delta === 'string' && props.delta) {
          onEvent({ type: 'demigod_text', timestamp: Date.now(), sessionID: sessionId, god: state.god || '', demigod, text: props.delta, partId: props.partID });
        }
        return;
      }
      const cur = state.textBuf.get(props.partID) || '';
      state.textBuf.set(props.partID, cur + (typeof props.delta === 'string' ? props.delta : ''));
      return;
    }
    case 'message.part.updated': {
      if (!part) return;
      if (part.sessionID !== sessionId) {
        // #185: forward the child's parts as demigod_* frames.
        const demigod = state.childSessions?.get(part.sessionID);
        if (!demigod) return;
        mapChildPart(part, state.god || '', demigod, state, onEvent);
        return;
      }
      mapPart(part, state, onEvent);
      return;
    }
    case 'session.status': {
      if (props?.sessionID !== sessionId) return;
      const st = props.status;
      if (st?.type === 'error') {
        state.gotError = true;
        noteSessionError(sessionId);
        onEvent({
          type: 'error',
          msg: `OpenCode session error: ${st.message || 'unknown'}`,
          raw: props,
          ts: new Date().toISOString(),
        });
        return;
      }
      // R-D: idle is the run-end signal. Previously fell through and returned
      // silently, so nothing ever closed a benchmark window.
      if (st?.type === 'idle') flushBenchmarkAccumulator(sessionId);
      return;
    }
    case 'session.idle': {
      // SDK types.gen.d.ts:413-418 — { sessionID }. The pump's `belongs`
      // filter already admits this frame (properties.sessionID matches).
      // Both this and session.status/idle fire on run end; the accumulator's
      // empty guard makes the second one a no-op.
      if (props?.sessionID !== sessionId) return;
      flushBenchmarkAccumulator(sessionId);
      return;
    }
    case 'permission.asked': {
      // Surface OpenCode permission prompts (the run BLOCKS until one is
      // answered — an unanswered ask previously rendered as an eternal
      // "waiting for Apollo...", freeze class #3 of 2026-09-29).
      if (props?.sessionID !== sessionId) return;
      onEvent({
        type: 'permission_ask',
        requestID: props.id,
        sessionID: sessionId,
        action: props.permission || 'permission',
        patterns: Array.isArray(props.patterns) ? props.patterns : [],
        ts: new Date().toISOString(),
      });
      return;
    }
    case 'permission.replied': {
      onEvent({
        type: 'permission_replied',
        requestID: props?.id || '',
        sessionID: props?.sessionID || '',
        reply: props?.response || props?.reply || '',
        ts: new Date().toISOString(),
      });
      return;
    }
    default:
      return;
  }
}

/**
 * #82 (HIGIENIA-1 H1a): the emission-point gate — the text channel carries
 * real content or nothing. The observed specimen: a text part carrying 21
 * newlines (the madruga barbearia transcript, D11) polluted the channel —
 * readers saw a text event with zero content. Whitespace-only parts die
 * here; real content (any non-blank string) passes untouched.
 */
export function isEmittableText(text: string): boolean {
  return typeof text === 'string' && text.trim().length > 0;
}

/**
 * #185: map a CHILD-session part (a demigod's own stream) into a demigod_*
 * frame. Text/reasoning are emitted as SUFFIXES (delta-safe: the delta and
 * the full-part paths share the same length map), tool parts emit once.
 */
function mapChildPart(
  part: any,
  god: string,
  demigod: string,
  state: {
    childTextLen?: Map<string, number>;
    childReasoningLen?: Map<string, number>;
    childToolEmitted?: Set<string>;
  },
  onEvent: (ev: any) => void,
): void {
  if (part.type === 'text' && typeof part.text === 'string') {
    const seen = state.childTextLen?.get(part.id) ?? 0;
    if (part.text.length <= seen) return;
    const suffix = part.text.slice(seen);
    state.childTextLen?.set(part.id, part.text.length);
    if (suffix.trim()) {
      onEvent({ type: 'demigod_text', timestamp: Date.now(), sessionID: part.sessionID, god, demigod, text: suffix, partId: part.id });
    }
    return;
  }
  if (part.type === 'reasoning' && typeof part.text === 'string') {
    const seen = state.childReasoningLen?.get(part.id) ?? 0;
    if (part.text.length <= seen) return;
    const suffix = part.text.slice(seen);
    state.childReasoningLen?.set(part.id, part.text.length);
    if (suffix.trim()) {
      onEvent({ type: 'demigod_reasoning', timestamp: Date.now(), sessionID: part.sessionID, god, demigod, text: suffix, partId: part.id });
    }
    return;
  }
  // v0.0.26 — the demigod's tokens were NEVER counted (mapChildPart dropped
  // step-finish). Fold them into the child bucket so per_demigod_top is real.
  if (part.type === 'step-finish' && typeof part.sessionID === 'string') {
    noteStepFinish(part.sessionID, part);
    return;
  }
  if (part.type === 'tool' && typeof part.id === 'string') {
    noteToolCall(part.sessionID);
  }
  if (part.type === 'tool' && typeof part.id === 'string' && !state.childToolEmitted?.has(part.id)) {
    state.childToolEmitted?.add(part.id);
    onEvent({
      type: 'demigod_tool',
      timestamp: Date.now(),
      sessionID: part.sessionID,
      god,
      demigod,
      tool: part.tool ?? part.state?.title ?? 'tool',
      status: part.state?.status ?? part.status ?? 'running',
      partId: part.id,
    });
  }
}

function mapPart(
  part: any,
  state: {
    textBuf: Map<string, string>;
    textEmitted: Set<string>;
    toolEmitted: Set<string>;
    stepStarted: boolean;
    stepFinished: boolean;
    gotError: boolean;
    userMessageIds: Set<string>;
    lastFrameAt: number;
    /** Issue #40: reasoning that arrived BEFORE the first step-start is held
     *  here instead of being dropped, then flushed with a prelude marker. */
    reasoningPre?: string;
    /** #98: the last in-run error text — captured here so classifyRetry and
     *  the exhaustion guidance see the provider's own words. */
    lastErrorText?: string;
    /** #186: the dispatching god (delegation frames carry god + demigod). */
    god?: string;
  },
  onEvent: (ev: any) => void,
) {
  const sessionId = part.sessionID;
  const ts = new Date().toISOString();
  switch (part.type) {
    case 'step-start': {
      if (!state.stepStarted) {
        state.stepStarted = true;
        onEvent({ type: 'step_start', timestamp: Date.now(), sessionID: sessionId, part });
        // Issue #40: reasoning that preceded the step surfaces here rather
        // than being lost. Emitted after step_start so the terminal's own
        // ordering is unchanged — the prelude flag marks it as out of order.
        flushPreStepReasoning(state, sessionId, onEvent);
      }
      return;
    }
    case 'step-finish': {
      // Benchmark: fold tokens+cost in BEFORE the emit gate. The gate below is
      // a single boolean per session, so a multi-step turn would otherwise
      // only ever count its first step.
      noteStepFinish(sessionId, part);
      if (!state.stepFinished) {
        state.stepFinished = true;
        onEvent({ type: 'step_finish', timestamp: Date.now(), sessionID: sessionId, part });
      }
      return;
    }
    case 'text': {
      if (state.textEmitted.has(part.id)) return;
      // Gate on stepStarted: only the assistant's response parts are emitted
      // after the step starts. The user's own message parts always arrive
      // BEFORE the step-start part, so this filters out user echoes.
      if (!state.stepStarted) return;
      // Belt-and-braces: never echo a tracked user message as assistant text.
      if (part.messageID && state.userMessageIds.has(part.messageID)) return;
      const accumulated = state.textBuf.get(part.id);
      const text = typeof part.text === 'string' && part.text.length > 0 ? part.text : accumulated;
      if (isEmittableText(text)) {
        state.textEmitted.add(part.id);
        state.textBuf.delete(part.id);
        onEvent({ type: 'text', timestamp: Date.now(), sessionID: sessionId, part: { type: 'text', text } });
      }
      return;
    }
    case 'tool': {
      const status = part.state?.status;
      const callKey = `${part.id}:${part.callID || 'call'}`;
      const callEmitted = state.toolEmitted.has(callKey + ':call');
      // Benchmark: count each distinct call once, deduped on the same key the
      // emit gate uses so re-sent parts don't inflate the count.
      if (status !== undefined && !state.toolEmitted.has(callKey + ':bench')) {
        state.toolEmitted.add(callKey + ':bench');
        noteToolCall(sessionId);
      }
      if (status === 'running' && !callEmitted) {
        // Emit tool.call on 'running' (the `pending` update has an empty
        // input object — waiting for 'running' gives the real args).
        state.toolEmitted.add(callKey + ':call');
        onEvent({
          type: 'tool.call',
          timestamp: Date.now(),
          sessionID: sessionId,
          part,
          tool: { name: part.tool, input: part.state?.input },
        });
      } else if (status === 'completed' || status === 'error') {
        if (!callEmitted) {
          // Direct completion without a 'running' update — emit the call
          // (with input) so the UI still sees the tool invocation.
          state.toolEmitted.add(callKey + ':call');
          onEvent({
            type: 'tool.call',
            timestamp: Date.now(),
            sessionID: sessionId,
            part,
            tool: { name: part.tool, input: part.state?.input },
          });
        }
        if (!state.toolEmitted.has(callKey + ':resp')) {
          state.toolEmitted.add(callKey + ':resp');
          onEvent({
            type: 'tool.response',
            timestamp: Date.now(),
            sessionID: sessionId,
            part,
            tool: {
              name: part.tool,
              output: part.state?.output,
              error: status === 'error' ? part.state?.error : undefined,
            },
          });
        }
      }
      return;
    }
    case 'error': {
      state.gotError = true;
      // Issue #35: part-level provider errors must poison the benchmark
      // window too, not just the UI — otherwise the flush writes
      // outcome=success for a dead run (observed live on Nvidia 503s).
      noteSessionError(sessionId);
      const msg = part.error?.message || part.text || 'unknown error';
      // #98: the retry classifier must never be starved of the real text.
      state.lastErrorText = msg;
      // #V2-ERRORS (2026-10-24): record the LANE death even from the CHAT
      // path, not only from hops. The user's session died on
      // `provider.quota` (GO monthly cap) and nothing anywhere knew it — the
      // next turn posted into the same dead lane, and the failover layer had
      // no record to act on. The provider's own class + back-off are the
      // registry's input; the UI banner reads it back.
      try {
        const cls = String(part.error?.type ?? '');
        const retry = Number((part.error as { retryAfterMs?: number } | undefined)?.retryAfterMs ?? 0);
        const lane = resolveActiveLaneForHealth();
        // 402 / payment errors may surface in the message text even when the
        // error type is generic (e.g. "APIError"), so check both.
        const deadClass = isLaneDeadClass(cls) || isLaneDeadClass(msg) ? (isLaneDeadClass(cls) ? cls : msg) : null;
        if (lane && deadClass) {
          markLaneDead(lane, deadClass, retry || null, msg);
        }
      } catch { /* telemetry never breaks the stream */ }
      onEvent({ type: 'error', msg: `OpenCode error: ${msg}`, raw: part, ts });
      return;
    }
    case 'reasoning': {
      // Reasoning tokens (DeepSeek R1-style, glm-5.3, GPT o-series…).
      // Emitted for the reasoning-expansion UI (Phase 4.1.2) — dim italic
      // text below the thinking counter. Final text only: deltas for
      // reasoning arrive as message.part.delta on a reasoning part, which
      // mapEvent buffers per part id in textBuf — surface accumulated
      // text exactly like the 'text' case does.
      if (state.textEmitted.has(part.id)) return;
      if (part.messageID && state.userMessageIds.has(part.messageID)) return;
      const accumulated = state.textBuf.get(part.id);
      const text = typeof part.text === 'string' && part.text.length > 0 ? part.text : accumulated;
      if (!text) return;
      // Issue #40: hold pre-step reasoning instead of dropping it. Only a
      // user echo is discarded outright; the stepStarted gate no longer eats
      // the model's own thinking.
      if (!state.stepStarted) {
        state.textEmitted.add(part.id);
        state.textBuf.delete(part.id);
        bufferPreStepReasoning(state, text);
        return;
      }
      state.textEmitted.add(part.id);
      state.textBuf.delete(part.id);
      onEvent({ type: 'reasoning', timestamp: Date.now(), sessionID: sessionId, part: { type: 'reasoning', text } });
      return;
    }
    // Issue #36: a subtask part IS a god->demigod dispatch. It used to fall to
    // default and vanish, which is why telemetry attributed everything to
    // __multi__ — this Part is the only place the delegated agent is named.
    // Gated like the text cases so user-side echoes stay out; start frame only,
    // completion tracking is a later batch.
    case 'subtask': {
      if (!state.stepStarted) return;
      if (part.messageID && state.userMessageIds.has(part.messageID)) return;
      onEvent({
        type: 'delegation',
        timestamp: Date.now(),
        sessionID: sessionId,
        // #186: god and demigod are SEPARATE slots — the demigod used to be
        // written into the god slot, so god cards showed demigod-named gods.
        god: state.god || '',
        demigod: part.agent ?? '',
        description: part.description || part.prompt || '',
      });
      return;
    }
    default:
      return;
  }
}

/**
 * Run one message on the warm server and stream mapped UI events via
 * `onEvent`. Resolves when the turn completes.
 *
 * The /event SSE subscription is opened BEFORE the message POST so no
 * events are missed. After the POST resolves, the subscription is aborted
 * and the message's own parts are fed through the same mapper (deduped) as
 * a belt-and-braces guarantee that text/step events always arrive.
 */
/** #61 (BATCH 13): the warm-run retry plan — one source of truth for the
 * loop, the transcript lines, and the exhaustion guidance.
 * #107 (FLUENCY-1): the plan became class-aware + env-overridable — the
 * 20s hard-coded patience died with the user's 2026-10-09 UAT run (a
 * rush-hour burst outlived retry 2/2 at ~80% through, ~5.5 min lost). The
 * default crescendo buys ~7.5 min of patience — it costs $0 on free;
 * only time. Env overrides: OLYMPUS_RETRY_BACKOFF_MS (comma list, ms —
 * the overload crescendo), OLYMPUS_RETRY_RATE_LIMIT_MS (the fixed 429
 * lane), OLYMPUS_RETRY_JITTER (0–1, default 0.30). */
const DEFAULT_RETRY_BACKOFF_MS = [5_000, 30_000, 120_000, 300_000] as const;
const DEFAULT_RATE_LIMIT_BACKOFF_MS = 60_000;
const DEFAULT_RETRY_JITTER = 0.30;

export interface RetryPlan {
  /** The overload-class crescendo — pool contention recovers on minute scales, not 15s. */
  backoffMs: readonly number[];
  /** The 429 key-limit lane: fixed, cap-aware, never hammering (the free
   *  tier is ~40 requests/minute PER KEY aggregate — the honest spacing). */
  rateLimitBackoffMs: number;
  /** 1 + backoffMs.length — the initial attempt plus one per backoff entry. */
  maxAttempts: number;
  /** 0–1 fraction — the 0–30% jitter spread on overload-class delays. */
  jitterFraction: number;
}

/** Parse a comma list of non-negative ints; junk entries dropped; empty/junk-only -> the default. */
function parseBackoffList(raw: string | undefined, fallback: readonly number[]): number[] {
  if (typeof raw !== 'string' || !raw.trim()) return [...fallback];
  const parsed = raw.split(',').map((s) => Number.parseInt(s.trim(), 10))
    .filter((n) => Number.isFinite(n) && n >= 0);
  return parsed.length > 0 ? parsed : [...fallback];
}

/** #107: resolve the retry plan from the env — the single patience source. */
export function resolveRetryPlan(env: NodeJS.ProcessEnv = process.env): RetryPlan {
  const backoffMs = parseBackoffList(env.OLYMPUS_RETRY_BACKOFF_MS, DEFAULT_RETRY_BACKOFF_MS);
  const rl = Number.parseInt(env.OLYMPUS_RETRY_RATE_LIMIT_MS ?? '', 10);
  const rateLimitBackoffMs = Number.isFinite(rl) && rl >= 0 ? rl : DEFAULT_RATE_LIMIT_BACKOFF_MS;
  const j = Number.parseFloat(env.OLYMPUS_RETRY_JITTER ?? '');
  const jitterFraction = Number.isFinite(j) ? Math.min(1, Math.max(0, j)) : DEFAULT_RETRY_JITTER;
  return { backoffMs, rateLimitBackoffMs, maxAttempts: backoffMs.length + 1, jitterFraction };
}

/** #107: the 0–30% jitter spread — the burst window is wide, not exact.
 * Pure + injectable rand so the fixture asserts the exact transform. */
export function applyRetryJitter(
  ms: number,
  rand: number = Math.random(),
  fraction: number = DEFAULT_RETRY_JITTER,
): number {
  const r = Math.min(1, Math.max(0, rand));
  return Math.round(ms * (1 + fraction * r));
}

/** #107: the patience ledger — what the exhaustion card reports it absorbed. */
export interface RetryLedger {
  waitedMs: number;
  labels: string[];
}

function summarizeLedger(ledger: RetryLedger): string {
  const counts = new Map<string, number>();
  for (const l of ledger.labels) counts.set(l, (counts.get(l) ?? 0) + 1);
  const parts = [...counts.entries()].map(([label, n]) => `${label}${n > 1 ? ` x${n}` : ''}`);
  return `waited ${ledger.waitedMs}ms across ${ledger.labels.length} retries (${parts.join(', ')})`;
}

export async function runWarmMessage(opts: WarmRunOptions): Promise<WarmRunResult> {
  if (opts.project) sessionProjects.set(opts.sessionId, opts.project);
  const server = await ensureServer();

  // #99: the first-run ask seam — when THIS cold start created the workspace
  // lane, say so loudly ONCE (the terminal renders log events): where
  // projects land, how to override, and that the repo is never the default.
  if (server.workspaceFresh && server.workspaceDir) {
    opts.onEvent({
      type: 'log',
      msg: `Workspace lane ready at ${server.workspaceDir} — interactive projects land here, never inside the OLYMPUS repo. Set OLYMPUS_WORKSPACE to override.`,
      ts: new Date().toISOString(),
    });
  }

  return withSessionLock(opts.sessionId, async () => {
    // Retry loop (fix d + issue #39): a TRANSPORT failure mid-run (fetch
    // failed / ECONNREFUSED / crash loop) respawns the server; a transient
    // PROVIDER failure (429/5xx — the free-tier pools 503 constantly) must
    // NOT respawn, because the server is alive and healthy. Up to 3 attempts
    // total, 5s then 15s. The session id persists in the shared SQLite DB, so
    // a re-posted message keeps its context.
    //
    // DUPLICATE SIDE-EFFECT RISK: re-posting a turn that already began
    // executing tools can run them TWICE (a bash write, an outbound POST, a
    // file edit). A provider 503 only surfaces at the END of a failed attempt,
    // so partial execution is entirely possible and there is no transactional
    // rollback here. The backoff is long (5s/15s) so the upstream pool can
    // recover, which also widens the window for work already in flight.
    // Retries are best-effort resumption, not a safety guarantee.
    // (#61 BATCH 13: hoisted reference — the module-level constants below
    // keep one source of truth for the loop and the exhaustion guidance.)
    // #107: the plan is now class-aware + env-overridable, resolved fresh
    // per run so env changes apply without a server restart.
    const plan = resolveRetryPlan();
    // #107: the patience ledger — the exhaustion card reports what it
    // waited and which classes it absorbed (the honest card, more honest).
    const ledgerLabels: string[] = [];
    let ledgerWaitedMs = 0;
    // Issue #35/#39: snapshot the poison state BEFORE the loop. A transient
    // failure calls noteSessionError, which flags the window; if a retry then
    // succeeds we must undo that flag or the flush records outcome=error for a
    // turn that actually completed (the #35 invariant, wrongly applied).
    // Read via the raw map, never getBucket(): creating a bucket here would
    // re-arm a zero-activity ghost row (same rule as markSessionError).
    const preRunPoisoned = accumulators.get(opts.sessionId)?.get(MULTI_KEY)?.had_error === true;
    let srv = server;
    // #PILEUP: set by the transport branch below when the next attempt must
    // RESUME THE WATCH on an in-flight server-side turn instead of
    // re-posting (the 2026-10-16 specimen: retries stacked FOUR planning
    // prompts on one session while the first turn reasoned for 20 minutes).
    // #RESUME-SEED: carries the server-side liveness truth (a running child
    // tool / a pending permission) so the resumed watch never misreads a
    // silently-working child as a stall (the 00:55 nudge specimen).
    let watchResume: { childRunning: boolean; permissionPending: boolean } | false = false;
    for (let attempt = 0; ; attempt++) {
      const result = await runWarmMessageAttempt(srv, opts, attempt === 0, watchResume);
      watchResume = false;
      if (opts.preventReplay && result.postStarted && result.code !== 0) return result;
      // Issue #35/#39: the window outcome must reflect the TURN's final result,
      // and the retries themselves are already visible in the terminal log.
      // Narrowest correct clear: only the poison WE introduced (flag clean
      // before the loop). If the window was already flagged, that error came
      // from an earlier turn and is not ours to erase.
      if (attempt > 0 && result.code === 0 && !result.error) {
        const bucket = accumulators.get(opts.sessionId)?.get(MULTI_KEY);
        const cleared = !!bucket && bucket.had_error && !preRunPoisoned;
        if (cleared) bucket!.had_error = false;
        const n = `${attempt} transient ${attempt === 1 ? 'retry' : 'retries'}`;
        opts.onEvent({
          type: 'log',
          msg: cleared
            ? `Run recovered after ${n} — benchmark window recorded as success`
            : `Run recovered after ${n} — benchmark window still flagged from an earlier turn's error (the earlier error is preserved by design: recovery clears only what THIS turn poisoned)`,
          ts: new Date().toISOString(),
        });
      }
      if (attempt >= plan.maxAttempts - 1) {
        // #61 (BATCH 13): retries exhausted — fail LOUDLY with #56-style
        // explicit guidance naming the alternative free strategies whose
        // keys ARE present. NO cross-strategy auto-switch (no-silent-
        // downgrade doctrine): the guidance names alternatives; the
        // operator switches.
        // #107: the card now carries the patience ledger (what it waited,
        // which classes it absorbed) and the retry count follows the env
        // list — the honest card gets more honest.
        opts.onEvent({
          type: 'log',
          msg: retryExhaustionGuidance(result.error, result.statusCode, {
            waitedMs: ledgerWaitedMs,
            labels: [...ledgerLabels],
            // #R2: the card prints the plan THIS loop resolved (the env
            // override included) — the self-reconciling card.
          }, undefined, plan),
          ts: new Date().toISOString(),
        });
        return result;
      }
      // Aborts never retry (checked before every retry, per the contract).
      if (opts.signal?.aborted) return result;
      const kind = classifyRetry(result);
      if (!kind) return result;
      // #107: class-aware delay — the overload class rides the crescendo
      // (with the 0-30% jitter spread), the 429 class rides the fixed
      // cap-aware lane, transport takes the raw element (the respawn path).
      const base = kind === 'provider-rate-limit'
        ? plan.rateLimitBackoffMs
        : plan.backoffMs[attempt];
      const delay = kind === 'provider-overload'
        ? applyRetryJitter(base, Math.random(), plan.jitterFraction)
        : base;
      // #98: the label must name the FAILURE CLASS, not default every
      // status-less failure to "Transport failure" — an in-stream provider
      // overload (no statusCode, real text threaded) is a PROVIDER error.
      const label = typeof result.statusCode === 'number'
        ? `upstream ${result.statusCode}`
        : kind === 'provider-rate-limit' ? 'Provider rate limit'
          : kind === 'provider-overload' ? 'Provider error' : 'Transport failure';
      // #107: the patience ledger accumulates BEFORE the sleep.
      ledgerLabels.push(label);
      ledgerWaitedMs += delay;
      // Issue #39: visible in the OLYMPUS terminal, never console-only.
      // Emitting BEFORE the sleep also pins firstEventAt in the route's
      // startup timer, so STARTUP_TIMEOUT_MS (action/route.ts:503, 120s —
      // it only fires while firstEventAt === null) cannot kill a retry that is
        // deliberately waiting out a rate limit.
      // #61: transcript line format "retry N/<list-length>: <label>".
      opts.onEvent({
        type: 'log',
        msg: `retry ${attempt + 1}/${plan.backoffMs.length}: ${label} — retrying in ${Math.round(delay / 1000)}s; session context preserved${result.error ? ` [${result.error}]` : ''}`,
        ts: new Date().toISOString(),
      });
      if (kind === 'transport') {
        invalidateServer();
        srv = await ensureServer();
        // #PILEUP (the 2026-10-16 specimen): the SSE watch can idle-break
        // (~300s without frames) while the turn KEEPS RUNNING on the warm
        // server. A blind re-post stacked a second prompt onto the session
        // (the DB showed four queued planning prompts). Resume the WATCH
        // instead — only re-post when the session is truly idle server-side,
        // or the serve respawned COLD (the in-flight turn died with the old
        // process — re-posting is the only recovery there).
        const turnAlive = srv.warm === true
          ? await isTurnAliveServerSide(srv, opts.sessionId)
          : { alive: false as const };
        watchResume = turnAlive.alive
          ? { childRunning: turnAlive.childRunning, permissionPending: turnAlive.permissionPending }
          : false;
        if (watchResume) {
          opts.onEvent({
            type: 'log',
            msg: `The turn is still running server-side — resuming the watch, no re-post (no prompt pileup)${watchResume.childRunning ? '; a child tool is executing — the watch is seeded live, the nudge stays off' : ''}`,
            ts: new Date().toISOString(),
          });
        }
      }
      await sleep(delay);
    }
  });
}

/** Transport-dead signatures (undici "fetch failed", refused/hung sockets). */
const TRANSPORT_DEAD_RE = /fetch failed|ECONNREFUSED|ECONNRESET|socket hang up|other side closed|UND_ERR|network/i;
/** #61: upstream overload signals (opencode's provider_overloaded + the generic form). */
const PROVIDER_OVERLOADED_RE = /provider[ _-]?overloaded|overloaded/i;
/** #61: stream idle timeout — the watchdog class name when an idle kill fires (#62's pre-kill path). */
const STREAM_IDLE_TIMEOUT_RE = /stream[ _-]?idle[ _-]?timeout/i;

/** Provider statuses worth re-posting: rate limits + upstream/gateway faults. */
const RETRYABLE_PROVIDER_STATUS = new Set([429, 500, 502, 503, 504]);
/** Deterministic client/auth failures — a retry just burns the route budget. */
const NEVER_RETRY_STATUS = new Set([400, 401, 402, 403, 404]);
/** Display-string fallback mirroring TRANSPORT_DEAD_RE, used only when no
 *  status was threaded. Kept deliberately tight to avoid matching stray ids. */
const PROVIDER_TRANSIENT_RE = /\b(?:429|500|502|503|504)\b/;
/** Conditions that must never retry regardless of any status code. */
const NEVER_RETRY_RE = /rejected permission|permission to use|aborted|session (?:error|not found)/i;

type RetryClass = 'transport' | 'provider-overload' | 'provider-rate-limit';

/**
 * Classify a failed attempt. The structured `statusCode` wins outright: when it
 * is present and not transient we return null instead of falling through to
 * string parsing, so a 400/401/403/404 can never be rescued by a loose regex.
 *
 * #107 (FLUENCY-1): the provider class SPLIT — 429 is the key-limit lane
 * (fixed cap-aware backoff, never the crescendo); the pool-contention class
 * (503 / provider_overloaded / stream_idle_timeout / 5xx) rides the
 * crescendo. Exported so the #107 fixture asserts the classes directly.
 */
export function classifyRetry(result: WarmRunResult): RetryClass | null {
  if (result.code === 0 || !result.error) return null;
  if (NEVER_RETRY_RE.test(result.error)) return null;
  // 402 Payment Required (e.g. opencode's muse-wonder-1.0) is never retryable
  // — the lane is dead for billing reasons; failover handles it.
  if (/\b402\b/.test(result.error) || /payment required/i.test(result.error) || /muse-wonder/i.test(result.error)) return null;
  const sc = result.statusCode;
  if (typeof sc === 'number') {
    if (NEVER_RETRY_STATUS.has(sc)) return null;
    if (sc === 429) return 'provider-rate-limit';
    return RETRYABLE_PROVIDER_STATUS.has(sc) ? 'provider-overload' : null;
  }
  if (TRANSPORT_DEAD_RE.test(result.error)) return 'transport';
  // #107: an in-stream 429 (no statusCode threaded) takes the key-limit
  // lane too — the display string is the only signal.
  if (/\b429\b/.test(result.error)) return 'provider-rate-limit';
  // #61: provider_overloaded and stream_idle_timeout are transient by
  // spec — absorbed by the overload crescendo.
  if (PROVIDER_OVERLOADED_RE.test(result.error)) return 'provider-overload';
  if (STREAM_IDLE_TIMEOUT_RE.test(result.error)) return 'provider-overload';
  return PROVIDER_TRANSIENT_RE.test(result.error) ? 'provider-overload' : null;
}

/**
 * #61 (BATCH 13): the loud exhaustion message. Names the failing strategy,
 * the last error, and — reusing the #56 preflight's key-presence chain —
 * the ALTERNATIVE free strategies whose keys ARE present. Never
 * auto-switches (no-silent-downgrade): guidance only, the operator
 * decides. Exported for the deterministic fixture.
 *
 * #107 (FLUENCY-1): the retry count follows the env list, and the card
 * carries the patience ledger — what it waited, which classes it absorbed.
 *
 * #108 (FLUENCY-1): the key-sight — the card lists every REAL switch
 * available (the full auth census, free AND paid) and names the GO valve
 * explicitly when a GO-plan auth shape is present. The card's job is
 * SIGHT; the no-silent-downgrade rule stands. Optional `authDirs` lets
 * the fixture inject its own auth trees.
 */
/**
 * #111 (HIGIENIA-1 H1a): the provider window signals — the machine class
 * from the response body when it carries one (OpenRouter-class:
 * limit_source / provider_error_code / remedy_hint — surfaced VERBATIM so
 * the card never invents a window). Returns null when the body carries no
 * machine-marked fields (the bare RFC7807 class) — the caller prints the
 * honest nothing-line instead.
 */
export function providerWindowSignals(errText: string | null | undefined): string | null {
  const t = errText || '';
  if (!t) return null;
  const fields: string[] = [];
  const ls = t.match(/"limit_source"\s*:\s*"[^"]+"/);
  if (ls) fields.push(ls[0]);
  const pec = t.match(/"provider_error_code"\s*:\s*"?[A-Za-z0-9_.-]+"?/);
  if (pec) fields.push(pec[0]);
  const rh = t.match(/"remedy_hint"\s*:\s*"[^"]+"/);
  if (rh) fields.push(rh[0]);
  if (fields.length === 0) return null;
  return `  Provider window signals (machine class, verbatim): ${fields.join(' · ')}`;
}

export function retryExhaustionGuidance(
  lastError: string | null | undefined,
  lastStatusCode: number | undefined,
  ledger?: RetryLedger,
  authDirs?: string[],
  // #R2 (SMOKE-1, the auditor's rider): the plan the LOOP resolved. Default
  // re-resolves for legacy callers — but the loop passes its own, so the
  // card's printed plan can never diverge from the plan that ran (the
  // FLUENCY-1 live-proof specimen printed the DEFAULT list against an
  // env-shaped ledger: "after 4 retries … across 2 retries … [5,30,120,300]s").
  plan: RetryPlan = resolveRetryPlan(),
): string {
  const strategy = activeStrategyId();
  const errLabel = typeof lastStatusCode === 'number' ? `upstream ${lastStatusCode}` : (lastError || 'unknown error');
  // #108: the full census — every configured lane, free AND paid. The
  // card's alternatives come from the CENSUS (not the preflight harvest):
  // a pool-contention death is a REAL reason to switch providers even when
  // the dying strategy's own key is present (different pools entirely).
  const census = authLaneCensus(authDirs);
  const alternatives: string[] = [];
  if (census.hasOpenRouter) alternatives.push('a custom strategy using OpenRouter (registered)');
  if (census.hasNvidia) alternatives.push('a custom strategy using NVIDIA Build (registered)');
  alternatives.push('local (your own hardware — zero cost)');
  const altLine = `  Alternatives that can work here: ${alternatives.join('; ')}\n`;
  const lanesLine = census.providerIds.length
    ? `  Lanes with keys present: ${census.providerIds.join(', ')}\n`
    : '  No lane has a key present (per the auth census — both auth.json paths).\n';
  const goLine = census.hasGoValve
    ? '  GO key present: node scripts/apply-strategy.js --strategy go-balanced (premium valve)\n'
    : '';
  // #R2: the self-reconciling card — the headline count IS the ledger count
  // whenever a ledger exists (they describe the same run by construction),
  // and the printed plan is the plan the loop passed in.
  const retryCount = ledger && ledger.labels.length > 0 ? ledger.labels.length : plan.backoffMs.length;
  const lines = [
    `RETRY EXHAUSTED after ${retryCount} retries — strategy '${strategy}' failed with: ${errLabel}.`,
  ];
  // #111 (HIGIENIA-1 H1a): the window honesty — the SMOKE-1 forensics
  // (reports/smoke-1/s2/429-forensics.md). The machine class surfaced
  // verbatim when the provider body carries it (OpenRouter: limit_source /
  // provider_error_code / remedy_hint); the honest nothing-line for the
  // bare class (NVIDIA's RFC7807 429 carries NO Retry-After, no quota
  // fields — "respect Retry-After" stays an instrumentation note until a
  // provider ever sends one).
  lines.push(providerWindowSignals(lastError)
    ?? '  The provider body signals nothing about the window (no Retry-After, no quota/reset fields — the window length is unknowable from the response).');
  if (ledger && ledger.labels.length > 0) {
    // #R2: when any absorbed retry rode the 429 key-limit lane (the FIXED
    // rateLimitBackoffMs, not a crescendo element), the card names it — else
    // the ledger total can never be reconciled against the printed list.
    const hasRateLimited = ledger.labels.some((l) => /429|rate limit/i.test(l));
    const laneNote = hasRateLimited ? `; the 429 key-limit lane: ${plan.rateLimitBackoffMs}ms fixed per retry` : '';
    lines.push(`  Patience ledger: ${summarizeLedger(ledger)} — the plan was [${plan.backoffMs.join(', ')}] ms${laneNote}.`);
  }
  lines.push(
    `  The run stopped. NO strategy was auto-switched (no silent downgrade).`,
    lanesLine.trimEnd(),
    altLine.trimEnd(),
  );
  if (goLine) lines.push(goLine.trimEnd());
  lines.push(
    `  To switch explicitly: node scripts/apply-strategy.js --strategy <id>   (go-* | zen-* | local | custom-*)`,
    `  To absorb a rate-limited pool, simply resend — the warm session and its context are preserved.`,
  );
  return lines.join('\n');
}

/**
 * #62 (BATCH 13): class scale for the idle budget. Architectural/complex
 * long-form work gets 3x — the spec-writing step is exactly where PetLove
 * F5/F6 stalled at the default budget.
 */
export function complexityScale(complexity?: string | null): number {
  return complexity === 'complex' || complexity === 'architectural' ? 3 : 1;
}

/**
 * STALL-KILL (the 17:44 ORBITAL specimen): the pure bounded-stall
 * decision, exported for the deterministic fixture (never wall-clock).
 * Decision table:
 *   - !firstFrameSeen && msSincePost >= firstByteStallMs  → 'first-byte-kill'
 *     (the provider request hung BEFORE producing anything — un-scaled;
 *      a hung request is a hung request at any task size)
 *   - silentForMs >= stallMs + aliveStallKillMs           → 'mid-stream-kill'
 *     (frames flowed, then a step's request hung; the class-scaled stall
 *      patience + a fixed kill-bound, narrated every heartbeat)
 *   - otherwise                                            → 'wait'
 * Both kill kinds are pileup-safe in the caller: the server-side abort
 * lands BEFORE the local abort, and the attempt returns as
 * stream_idle_timeout so the #61 retry layer re-posts automatically.
 */
export function stallKillDecision(args: {
  firstFrameSeen: boolean;
  msSincePost: number;
  silentForMs: number;
  firstByteStallMs: number;
  aliveStallKillMs: number;
  stallMs: number;
}): 'wait' | 'first-byte-kill' | 'mid-stream-kill' {
  if (!args.firstFrameSeen && args.msSincePost >= args.firstByteStallMs) return 'first-byte-kill';
  if (args.silentForMs >= args.stallMs + args.aliveStallKillMs) return 'mid-stream-kill';
  return 'wait';
}

/**
 * #62 (BATCH 13): the pure watchdog decision, exported for the
 * injected-timestamp fixture (never wall-clock). Decision table:
 *   - silent < warnMs                        → 'quiet'
 *   - warnMs <= silent < stallMs             → 'warn'
 *   - silent >= stallMs, permission pending  → 'permission-pending'
 *     (legitimate human wait: DISTINCT renderer-keyed state, never nudged,
 *     never killed)
 *   - silent >= stallMs, no permission wait  → 'nudge-abort' (the auto-
 *     continue: abort with stream_idle_timeout; the #61 retry layer re-
 *     posts against the same warm session)
 */
export function watchdogDecision(args: {
  silentForMs: number;
  warnMs: number;
  stallMs: number;
  permissionPending: boolean;
  /** #CHILD-LIVENESS (the 2026-10-16 22:34 specimen): the latest visible
   * part is a tool in 'running' state — the turn is legitimately executing
   * (a subagent task, a long build), NOT stalled. A running child tool is
   * live work; the nudge must never abort it. */
  childPending?: boolean;
}): 'quiet' | 'warn' | 'permission-pending' | 'child-running' | 'nudge-abort' {
  if (args.silentForMs >= args.stallMs) {
    if (args.permissionPending) return 'permission-pending';
    if (args.childPending) return 'child-running';
    return 'nudge-abort';
  }
  if (args.silentForMs >= args.warnMs) return 'warn';
  return 'quiet';
}

/**
 * #65 (BATCH 13): decision-checkpoint census. Detects a tool call writing
 * (or appending) to a `.decisions.md` checkpoint file — any of the shapes
 * the gods use: write/edit with a filePath, or bash with an
 * append/tee/redirect mentioning the path. Pure; exported for the fixture.
 */
export function checkpointWriteTarget(toolName: string, args: any): string | null {
  const name = String(toolName || '').toLowerCase();
  const a = args && typeof args === 'object' ? args : {};
  const candidate = (s: unknown) => (typeof s === 'string' && /\.decisions\.md$/.test(s) ? s : null);
  if (name === 'write' || name === 'edit') {
    return candidate(a.filePath) ?? candidate(a.file_path) ?? candidate(a.path);
  }
  if (name === 'bash') {
    const cmd = String(a.command ?? '');
    const m = cmd.match(/([\w./-]+\.decisions\.md)/);
    if (m && /(>>|tee|-a\s|append)/.test(cmd)) return m[1];
  }
  return null;
}

/**
 * One warm-message attempt. `allowRetry` reserved for future use; the retry
 * decision lives in runWarmMessage's loop (which respawns the server before
 * re-invoking this).
 */
async function runWarmMessageAttempt(
  server: ServerInfo,
  opts: WarmRunOptions,
  _allowRetry: boolean,
  watchResume: { childRunning: boolean; permissionPending: boolean } | false = false,
): Promise<WarmRunResult> {
  // NOTE (fix d revision, 2026-09-29): the original pre-send health check
  // (2.5s probe → invalidateServer → ensureServer) was REMOVED after live
  // testing: a freshly-booted serve's first requests are slow (DB open,
  // session init), the 2.5s probe false-negatived, and ensureServer's
  // stale-owner kill terminated healthy serves — a respawn thrash that
  // burned the route's 120s budget. The mid-run transport-failure retry in
  // runWarmMessage (TRANSPORT_DEAD_RE) covers the serve-died-mid-run case:
  // the POST rejects, the loop respawns via ensureServer (whose fix-a now
  // reaps the dead owner) and re-posts once. Orphan reaping (fix a+b)
  // prevents the crash-loop that caused the original "fetch failed".

  // v0.0.26 — the run KNOWS its god; stamp it so benchmark rows are attributable.
  rememberSessionAgent(sessionAgents, opts.sessionId, { agent: opts.agent || 'apollo', god: opts.agent || 'apollo' });
  const state = {
    // #185/#186: the run's god + the child-session → demigod map.
    god: opts.agent || '',
    childSessions: new Map<string, string>(),
    childTextLen: new Map<string, number>(),
    childReasoningLen: new Map<string, number>(),
    childToolEmitted: new Set<string>(),
    textBuf: new Map<string, string>(),
    textEmitted: new Set<string>(),
    toolEmitted: new Set<string>(),
    stepStarted: false,
    stepFinished: false,
    gotError: false,
    // #98 (UAT-BUILD-1 Batch B): the LAST in-run error text, captured at
    // every ingestion path (in-stream error parts + message-level
    // info.error + non-2xx POSTs). Threaded into the attempt's return so
    // classifyRetry sees the REAL provider message — the 2026-10-07 UAT
    // death was an UnknownError "Service temporarily overloaded" collapsed
    // to the generic 'OpenCode reported an error during the run', which
    // matches no retry regex: no retry, no backoff, no guidance, bare
    // exit -1.
    lastErrorText: '',
    userMessageIds: new Set<string>(),
    reasoningPre: '',
    // Liveness: the /event pump stamps every received frame here (BEFORE
    // session filtering — any frame proves the feed is alive). Drives the
    // silence watchdog.
    lastFrameAt: Date.now(),
    // STALL-KILL (the 17:44 ORBITAL specimen): set on the FIRST mapped
    // event — distinguishes a FIRST-BYTE hang (the provider request never
    // produced anything; kill fast, un-scaled) from a MID-STREAM stall
    // (frames flowed, then a step's request hung; the class-scaled stall
    // patience + a bounded kill applies).
    firstFrameSeen: false,
    // #62: starts false; the pump sets it when the latest visible part is a
    // tool awaiting permission approval, clears it on any other event.
    permissionPending: false,
    childPending: false,
    // #RESUME-SEED (the 00:55 specimen): a resumed watch inherits the
    // server-side liveness truth — a child tool running silently (no
    // frames while it works) is LIVE work, and without the seed the
    // watchdog saw 150s of silence over a working child and nudged.
    ...(watchResume ? {
      childPending: watchResume.childRunning,
      permissionPending: watchResume.permissionPending,
    } : {}),
  };
    let receivedEvents = false;
    let postStarted = false;
    // STALL-KILL: when the POST actually went out (the first-byte clock).
    let postStartedAt = 0;
    let maxTimedOut = false;
    // Issue #39: the provider HTTP status behind this attempt's failure, so
    // classifyRetry can prefer a structured code over display-string parsing.
    let providerStatus: number | undefined;

    const eventCtrl = new AbortController();
    const postCtrl = new AbortController();
    const outerSignal = opts.signal;

    // #175: register this attempt so a warm-server kill/reset can abort it
    // WITH A NAME (the catch surfaces 'aborted: <reason>' instead of hanging).
    const runHandle: ActiveRunHandle = {
      id: randomBytes(8).toString('hex'),
      reason: null,
      abort: (reason: string) => {
        runHandle.reason = reason;
        try { eventCtrl.abort(); } catch { /* already unwinding */ }
        try { postCtrl.abort(); } catch { /* already unwinding */ }
      },
    };
    activeRuns.add(runHandle);
    beginActiveTurn({ id: runHandle.id, sessionId: opts.sessionId, startedAt: new Date().toISOString() });

    // #60 (BATCH 13): bound the server-side run after the SSE client is
    // gone. Client abort no longer only stops WATCHING — after a grace
    // window it POSTs /session/<id>/abort so the opencode serve cancels the
    // in-flight prompt (probe B5 kept executing 25+ min past its deadline:
    // self-approved design doc, built artifacts, two review dispatches, all
    // unobserved). Attended runs get the ~10s deliberate-detachment grace
    // (OLYMPUS_ABORT_GRACE_MS); unattended_mode runs (the [OLYMPUS
    // UNATTENDED MODE] marker in the run text) abort immediately — no human
    // is coming back. STOP agency is untouched for CONNECTED clients: only
    // client-gone runs become killable.
    const ABORT_GRACE_MS = (opts.text || '').includes('[OLYMPUS UNATTENDED MODE]')
      ? 0
      : Number(process.env.OLYMPUS_ABORT_GRACE_MS || 60_000);
    let clientGoneAt: number | null = null;
    let serverAbortSent = false;
    const sendServerAbort = async () => {
      if (serverAbortSent) return;
      serverAbortSent = true;
      try {
        const auth = server.authed ? server.password : null;
        await apiFetch(server.port, auth, v2Path(server, `/session/${opts.sessionId}/abort`), { method: 'POST' }, 5_000);
      } catch {
        // Best-effort: if the serve is already gone, there is nothing to kill.
      }
    };
    let graceTimer: ReturnType<typeof setTimeout> | null = null;
    // Kill order is load-bearing (#60 fixture): AWAIT the server-side abort
    // BEFORE aborting the local controllers, so the /session/<id>/abort has
    // provably landed (and been counted by any watcher) before the attempt
    // returns — no fire-and-forget race.
    const killServerSide = async () => {
      await sendServerAbort();
      eventCtrl.abort();
      postCtrl.abort();
    };
    const onAbort = () => {
      if (clientGoneAt === null && outerSignal?.aborted) {
        // Client-gone: grace first, then kill the server-side run.
        clientGoneAt = Date.now();
        if (ABORT_GRACE_MS <= 0) {
          void killServerSide();
          return;
        }
        graceTimer = setTimeout(() => { void killServerSide(); }, ABORT_GRACE_MS);
        return;
      }
      // Watchdog / max-runtime aborts (client still connected or already gone):
      // stop watching immediately; the server-side kill only matters for
      // client-gone runs (the connected client still owns its session).
      eventCtrl.abort();
      postCtrl.abort();
    };
    if (outerSignal) {
      if (outerSignal.aborted) onAbort();
      else outerSignal.addEventListener('abort', onAbort, { once: true });
    }

    const maxTimer = setTimeout(() => {
      maxTimedOut = true;
      // #MAX-RUNTIME-SERVER-ABORT (the 04:31 specimen): the watch dies at
      // the bound, but the SERVER-SIDE turn may be hung on a stalled
      // provider request (the step-2 hang). Leaving it alive means the next
      // prompt on this session queues behind a zombie. Kill it server-side
      // too (best-effort — the same #60 kill the client-gone path uses).
      void sendServerAbort();
      onAbort();
    }, opts.maxRuntimeMs ?? DEFAULT_MAX_RUNTIME_MS);

    // Silence watchdog (#62, BATCH 13): if NO frame of any kind arrives from
    // the /event feed for SILENCE_WARN_MS, warn visibly; if it stays silent
    // for SILENCE_STALL_MS, inject the auto-continue nudge — the abort with
    // a stream_idle_timeout error that the #61 retry layer turns into an
    // automated same-session re-post (PetLove F5/F6: manual "Continue!"
    // always recovered; this automates it). If the latest visible part is a
    // tool awaiting PERMISSION, the run is in a legitimate human wait: emit a
    // DISTINCT permission_pending event (renderer-keyed), never nudge, never
    // kill — the MAX_RUNTIME timer remains the only bound. The idle budget is
    // CLASS-SCALED: architectural/complex long-form work gets ~3x (the
    // spec-writing step is exactly where F5/F6 stalled).
    const SILENCE_SCALE = complexityScale(opts.complexity);
    const SILENCE_WARN_MS = Number(process.env.OLYMPUS_SILENCE_WARN_MS || 60_000) * SILENCE_SCALE;
    const SILENCE_STALL_MS = Number(process.env.OLYMPUS_SILENCE_STALL_MS || 150_000) * SILENCE_SCALE;
    // STALL-KILL (the 17:44 ORBITAL specimen, the v0.0.3 first-prompt bar):
    // the alive-but-silent wait is BOUNDED and DECISIVE now. The 17:44
    // shape — a step's provider request hung mid-stream (the free glm-5.3
    // pool at cap pressure), the turn ALIVE server-side, the old doctrine
    // "extend the wait, the max runtime bounds it" — meant a 10-minute
    // hostage hold ending in a max-runtime death the retry layer
    // classifies as NO-RETRY. The user could not tell frozen from building
    // and had to STOP by hand. Both halves cured:
    //   - FIRST-BYTE hang: ZERO mapped frames since the POST for
    //     FIRST_BYTE_STALL_MS (UN-scaled — a hung request is a hung request
    //     at any task size; the class scale exists for thinking gaps, not
    //     never-started requests) → kill server-side (pileup-safe: the #60
    //     abort lands BEFORE the local abort) → stream_idle_timeout → the
    //     #61 layer re-posts automatically.
    //   - MID-STREAM stall: the class-scaled stallMs patience (thinking
    //     models legitimately go frame-silent mid-essay) + ALIVE_STALL_KILL_MS
    //     of further patience, narrated every STALL_HEARTBEAT_MS with the
    //     live countdown and the kill bound — then the same decisive
    //     server-side kill + auto-retry. The max-runtime no-retry death
    //     becomes unreachable for stalls: every stall ends in a RETRY.
    const FIRST_BYTE_STALL_MS = Number(process.env.OLYMPUS_FIRST_BYTE_STALL_MS || 60_000);
    const ALIVE_STALL_KILL_MS = Number(process.env.OLYMPUS_ALIVE_STALL_KILL_MS || 120_000);
    const STALL_HEARTBEAT_MS = Number(process.env.OLYMPUS_STALL_HEARTBEAT_MS || 30_000);
    let warnedSilence = false;
    let stalledNotified = false;
    let idleNudged = false;
    let idleTimedOut = false;
    let stallKillKind: 'first-byte' | 'mid-stream' | null = null;
    let aliveNarrationAt = 0;
    const silenceTimer = setInterval(() => {
      if (postStarted === false || eventCtrl.signal.aborted) return;
      // Epic N: an OS suspend freezes the frame pump; it is not a stall.
      if (suspendCovers(state.lastFrameAt, Date.now())) { state.lastFrameAt = Date.now(); return; }
      const decision = watchdogDecision({
        silentForMs: Date.now() - state.lastFrameAt,
        warnMs: SILENCE_WARN_MS,
        stallMs: SILENCE_STALL_MS,
        permissionPending: state.permissionPending,
        childPending: state.childPending,
      });
      if (decision === 'permission-pending') {
        if (!stalledNotified) {
          stalledNotified = true;
          deliver({
            type: 'permission_pending',
            msg: `⏸ Awaiting your permission approval (${Math.round((Date.now() - state.lastFrameAt) / 1000)}s) — the run is paused on a permission ask, not stalled. Approve or reject in the terminal; this wait is never auto-killed.`,
            ts: new Date().toISOString(),
          });
        }
        return;
      }
      if (decision === 'child-running') {
        // #CHILD-LIVENESS (the 22:34 specimen): a RUNNING tool is live work —
        // the parent is blocked on a child (a subagent task, a long build),
        // not stalled. Never nudge; the max-runtime timer stays the only
        // bound. The card says WHY it is quiet, once.
        if (!stalledNotified) {
          stalledNotified = true;
          deliver({
            type: 'log',
            msg: `⚙ A tool is running (${Math.round((Date.now() - state.lastFrameAt) / 1000)}s quiet — a subagent or a long command executing, not a stall). Watching; never auto-nudged while the child works.`,
            ts: new Date().toISOString(),
          });
        }
        return;
      }
      // STALL-KILL / FIRST-BYTE (the never-started request): zero mapped
      // frames since the POST for FIRST_BYTE_STALL_MS — the provider
      // request hung before producing ANYTHING. This is not thinking, not
      // a child, not a permission: it is dead weight, and waiting longer
      // (the old doctrine held it to the 10-min max-runtime, a NO-RETRY
      // death) only hostage-holds the session. Kill server-side FIRST
      // (pileup-safe — the #60 abort lands before the local abort, so the
      // re-post can never stack behind a zombie) and hand the attempt to
      // the #61 retry layer as stream_idle_timeout.
      const stallKill = stallKillDecision({
        firstFrameSeen: state.firstFrameSeen,
        msSincePost: postStartedAt > 0 ? Date.now() - postStartedAt : 0,
        silentForMs: Date.now() - state.lastFrameAt,
        firstByteStallMs: FIRST_BYTE_STALL_MS,
        aliveStallKillMs: ALIVE_STALL_KILL_MS,
        stallMs: SILENCE_STALL_MS,
      });
      if (!idleNudged && stallKill === 'first-byte-kill') {
        idleNudged = true;
        idleTimedOut = true;
        stallKillKind = 'first-byte';
        deliver({
          type: 'log',
          msg: `⚠ FIRST-BYTE STALL — ${Math.round((Date.now() - postStartedAt) / 1000)}s with ZERO stream bytes since the post (the provider request hung; this is not thinking, not a child, not a permission) — killing the stalled attempt server-side (pileup-safe) and re-posting automatically (the retry layer carries it).`,
          ts: new Date().toISOString(),
        });
        void sendServerAbort().then(() => onAbort());
        return;
      }
      if (decision === 'nudge-abort' && !idleNudged) {
        // #NUDGE-ALIVE-CHECK (the 04:31 specimen): the silence is REAL, but
        // WHY matters. A turn that FINISHED silently (the F5/F6 shape the
        // nudge was built for) must be re-posted — that recovers it. A turn
        // that is ALIVE server-side (a provider request stalled mid-step,
        // the step-2 hang of attempt 2) must NOT be re-posted: that stacks a
        // second prompt on a running turn — the pileup class. Ask the
        // server; alive means wait — but BOUNDED now (the 17:44 ORBITAL
        // specimen: the old unbounded alive-wait held the user hostage for
        // 453s+ with no narration and ended in a no-retry max-runtime death).
        // The wait narrates every STALL_HEARTBEAT_MS with the countdown and
        // the kill bound; past SILENCE_STALL_MS + ALIVE_STALL_KILL_MS it
        // kills server-side (pileup-safe) and retries — a stall can never
        // end in the no-retry death anymore.
        void (async () => {
          const alive = await isTurnAliveServerSide(server, opts.sessionId);
          if (alive.alive && !eventCtrl.signal.aborted && !maxTimedOut) {
            const silentMs = Date.now() - state.lastFrameAt;
            const killInMs = SILENCE_STALL_MS + ALIVE_STALL_KILL_MS - silentMs;
            // The bounded decision: patience exhausted → the decisive kill.
            if (stallKillDecision({
              firstFrameSeen: state.firstFrameSeen,
              msSincePost: postStartedAt > 0 ? Date.now() - postStartedAt : 0,
              silentForMs: silentMs,
              firstByteStallMs: FIRST_BYTE_STALL_MS,
              aliveStallKillMs: ALIVE_STALL_KILL_MS,
              stallMs: SILENCE_STALL_MS,
            }) === 'mid-stream-kill') {
              idleNudged = true;
              idleTimedOut = true;
              stallKillKind = 'mid-stream';
              deliver({
                type: 'log',
                msg: `⚠ MID-STREAM STALL-KILL — ${Math.round(silentMs / 1000)}s silent while ALIVE server-side (a step's provider request hung mid-generation) — patience exhausted (stall ${Math.round(SILENCE_STALL_MS / 1000)}s + kill-bound ${Math.round(ALIVE_STALL_KILL_MS / 1000)}s): killing the stalled attempt server-side (pileup-safe) and re-posting automatically (the retry layer carries it).`,
                ts: new Date().toISOString(),
              });
              void sendServerAbort().then(() => onAbort());
              return;
            }
            // The visible wait: narrate EVERY heartbeat — the user always
            // knows frozen-vs-building AND what happens next, when.
            if (Date.now() - aliveNarrationAt >= STALL_HEARTBEAT_MS) {
              aliveNarrationAt = Date.now();
              deliver({
                type: 'log',
                msg: `No stream activity for ${Math.round(silentMs / 1000)}s, but the turn is ALIVE server-side (a step's provider request is stalled, not the session) — waiting, NO re-post (no prompt pileup); kill + auto-retry in ${Math.round(killInMs / 1000)}s, max runtime in ${Math.round((((opts.maxRuntimeMs ?? DEFAULT_MAX_RUNTIME_MS) - (Date.now() - (postStartedAt || state.lastFrameAt))) / 1000))}s.`,
                ts: new Date().toISOString(),
              });
            }
            return;
          }
          if (eventCtrl.signal.aborted || maxTimedOut || idleNudged) return;
          idleNudged = true;
          idleTimedOut = true;
          deliver({
            type: 'log',
            msg: `⚠ No stream activity for ${Math.round((Date.now() - state.lastFrameAt) / 1000)}s and the turn is NOT running server-side — sending the auto-continue nudge (#62): aborting this attempt with stream_idle_timeout; the retry layer re-posts against the same warm session automatically.`,
            ts: new Date().toISOString(),
          });
          onAbort();
        })();
        return;
      }
      if (decision === 'warn' && !warnedSilence) {
        warnedSilence = true;
        deliver({
          type: 'log',
          msg: `No stream activity for ${Math.round((Date.now() - state.lastFrameAt) / 1000)}s — Apollo may be thinking, waiting on a permission, or the provider may be stalled. Watching…`,
          ts: new Date().toISOString(),
        });
      }
      if (decision === 'quiet') { warnedSilence = false; stalledNotified = false; }
    }, 5_000);

    // The wrapped onEvent also marks that we delivered at least one event.
    // Fix A: every mapped event in the run funnels through here, so this is
    // the one place that can census the run without threading counters
    // through mapPart/openEventFeed. readCount is tracked separately because
    // "read one file then went quiet" is the exact stall signature we care
    // about — it is what the old "Task completed (no output)" masked.
    let toolCount = 0;
    let readCount = 0;
    // #65: decision-checkpoint writes this run (census surface).
    let checkpointWrites = 0;
    // Prime the policy store with the legacy path allowlist so the first
    // permission ask of a cold process seeds the file with the vault rule.
    loadPermissions({ pathAlwaysPrefixes: AUTO_APPROVE_PREFIXES });
    const deliver = (ev: any) => {
      // Settle asks the policy store already answers so the run is never
      // parked on a decision the user made by policy. Fix C: the
      // client used to render the card anyway AND send its own reply, so the
      // second reply 502'd ("Permission reply failed") for a permission that
      // had in fact been granted (issue #17).
      //
      // The reply is only reported as auto-approved once the POST has actually
      // succeeded. respondToPermission resolves false on a non-2xx and rejects
      // on timeout, so if it fails we fall through to the normal path and the
      // user gets the real card plus the real error — the same honesty Fix A
      // established for empty runs. Never delivered in its own right, so it
      // never sets receivedEvents on its own.
      if (ev.type === 'permission_ask') {
        // Issue #41: the policy store owns the ruling. `always` and `denied`
        // are decided on the server so the client never renders a card for a
        // decision the user already made — and `ask` falls through to the
        // normal path untouched.
        const verdict = decidePermission(ev.action, ev.patterns || []);
        if (verdict !== 'ask') {
          const reply = verdict === 'always' ? 'once' : 'reject';
          respondToPermission(ev.requestID, reply)
            .then(ok => {
              if (eventCtrl.signal.aborted) return;
              if (ok) {
                // Stamp only now: the client suppresses the card and sends no
                // reply of its own when it sees this flag.
                ev.autoApproved = true;
                ev.policyVerdict = verdict;
                opts.onEvent(ev);
                // Issue #32 (complaint 4): the forwarded event above is the ONE
                // line for this ruling — the client renders it from
                // ev.autoApproved. A parallel `log` event here used to produce a
                // second line in the same stream. Do not re-add it.
              } else {
                // The ruling failed — surface the ask so the user can decide.
                opts.onEvent(ev);
                opts.onEvent({ type: 'error', msg: `[permission] policy (${verdict}) failed for ${ev.action} — please reply below`, ts: new Date().toISOString() });
              }
            })
            .catch(() => {
              if (eventCtrl.signal.aborted) return;
              opts.onEvent(ev);
              opts.onEvent({ type: 'error', msg: `[permission] policy (${verdict}) failed for ${ev.action} — please reply below`, ts: new Date().toISOString() });
            });
          return;
        }
      }
      if (!eventCtrl.signal.aborted || ev.type === 'error') {
        if (ev.type === 'tool.call') {
          toolCount++;
          const name = String(ev.tool?.name || ev.name || '').toLowerCase();
          if (name === 'read' || name === 'readfile' || name === 'read_file') readCount++;
          // #65: census counts decision-checkpoint writes — the durable state
          // the resume path replays from (PetLove FC-5: 6 turns, 0 files).
          const ckpt = checkpointWriteTarget(name, ev.tool?.input ?? ev.tool?.args ?? ev.args);
          if (ckpt) {
            checkpointWrites++;
            opts.onEvent({
              type: 'log',
              msg: `[olympus-run] checkpoint_write #${checkpointWrites}: ${ckpt}`,
              ts: new Date().toISOString(),
            });
          }
        }
        receivedEvents = true;
        opts.onEvent(ev);
      }
    };

    try {
      // 1. Subscribe to the global event feed BEFORE posting the message.
      //    openEventFeed resolves once the SSE connection is established
      //    (fetch resolved) — the message POST is only sent afterwards, so
      //    no events can be missed (the server starts emitting for a message
      //    only once it receives the POST).
      const closeFeed = await openEventFeed(server, opts.sessionId, state, deliver, eventCtrl.signal);

      // 2. Post the message (waits for the full turn).
      const auth = server.authed ? server.password : null;
      // v0.0.96 — the burn model is a session-level selection (v2 API). Do
      // NOT change it on a watch-resume: that turn is already in flight on
      // its old model, and re-posting/altering it would corrupt the run.
      if (!watchResume && server.protocol === 'v2' && opts.model && opts.model.includes('/')) {
        try {
          const cut = opts.model.indexOf('/');
          const modelRes = await apiFetch(
            server.port,
            auth,
            `/api/session/${opts.sessionId}/model`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ model: { providerID: opts.model.slice(0, cut), id: opts.model.slice(cut + 1) } }),
            },
            10_000,
            postCtrl.signal,
          );
          if (!modelRes.ok) throw new Error(`HTTP ${modelRes.status}`);
          opts.onEvent({
            type: 'log',
            msg: `▶ Model selected: ${opts.model}`,
            ts: new Date().toISOString(),
          });
        } catch (e: any) {
          throw new Error(`Model selection failed before prompt: ${e?.message || e}`);
        }
      }
      postStarted = true;
      postStartedAt = Date.now();
      // Issue #32 (complaint 1: 66s of silence between "Routing to Apollo..."
      // and opencode actually starting). Emitted at the moment the POST goes
      // out, so the gap is explained rather than blank. Agent stands in for
      // the model here: the model id only arrives later on message.updated,
      // long after this line is the only thing the user can see.
      opts.onEvent({
        type: 'log',
        msg: watchResume
          ? `▶ resuming the watch on the in-flight turn (warm session ${String(opts.sessionId).slice(-8)}) — no re-post, no prompt pileup`
          : `▶ dispatching to warm session ${String(opts.sessionId).slice(-8)} (${opts.agent || 'apollo'})`,
        ts: new Date().toISOString(),
      });
      // Benchmark: remember this turn's task signature (raw text stays in
      // memory; only its sha256 prefix is ever written to the log). Recorded
      // before the post so an immediate crash still leaves a flushable row.
      setBenchmarkTaskSignature(opts.sessionId, opts.text);
      let res: any;
      if (watchResume) {
        // #PILEUP (the 2026-10-16 specimen): the transport broke while the
        // turn KEEPS RUNNING on the warm server. NO re-post — a blind retry
        // stacked a second prompt onto the session (the DB showed FOUR
        // queued planning prompts while the first turn reasoned for 20
        // minutes). Watch-resume: the feed above is already re-opened; poll
        // the in-flight turn's completion server-side. The maxTimer/idle
        // nudge aborts surface through the throw below and keep their
        // existing catch classification.
        const watched = await pollInFlightTurn(server, opts.sessionId, postCtrl.signal, opts.onEvent);
        res = {
          ok: true,
          json: async () => ({ info: watched.info, parts: watched.parts }),
        };
      } else {
        // v0.0.27 — THE PROMPT DIALECT IS PROBED, NOT ASSUMED. opencode
        // 2.2.2 has shipped BOTH v2 bodies: `{ prompt: { text } }` and the
        // bare `{ text }`. The wrong one returns 400 "Missing key at
        // [\"prompt\"]" / "[\"text\"]" — the user's 21:51 dispatch died
        // there. Try `{ text }` first, flip once on that exact 400, and keep
        // the response usable when the error is something else.
        const promptText = `${buildStrategyContextBlock({ sessionId: opts.sessionId, userText: opts.text, project: opts.project, model: opts.model, uiLanguage: opts.uiLanguage })}\n\n${opts.text}`;
        const promptPath = server.protocol === 'v2'
          ? `/api/session/${opts.sessionId}/prompt`
          : `/session/${opts.sessionId}/message`;
        const postBody = (dialect: 'text' | 'wrapped'): string => {
          if (server.protocol !== 'v2') {
            return JSON.stringify({ parts: [{ type: 'text', text: promptText }], ...(opts.agent ? { agent: opts.agent } : {}) });
          }
          return dialect === 'text'
            ? JSON.stringify({ text: promptText, ...(opts.agent ? { agent: opts.agent } : {}) })
            : JSON.stringify({ prompt: { text: promptText }, ...(opts.agent ? { agent: opts.agent } : {}) });
        };
        let dialect: 'text' | 'wrapped' = 'text';
        const postPrompt = () => apiFetch(
          server.port,
          auth,
          promptPath,
          { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: postBody(dialect) },
          (opts.maxRuntimeMs ?? DEFAULT_MAX_RUNTIME_MS) + 15_000,
          postCtrl.signal,
        );
        res = await postPrompt();
        if (server.protocol === 'v2' && res.status === 400) {
          const errText = await res.text();
          if (/Missing key[\s\S]{0,80}\["(prompt|text)"\]/.test(errText)) {
            dialect = dialect === 'text' ? 'wrapped' : 'text';
            res = await postPrompt();
          } else {
            res = new Response(errText, { status: res.status, headers: res.headers });
          }
        }
      }

      let info: any = null;
      let parts: any[] = [];
      if (res.ok && server.protocol === 'v2') {
        // #V2-ASYNC-PROMPT (the no_output root cause): the v2 prompt POST is
        // FIRE-AND-FORGET — it returns the inbox admission (the QUEUED user
        // message), NOT the assistant's turn. The v1 POST was synchronous
        // (its response WAS the completed turn). The entire downstream
        // machinery reads this block as "the turn completed with these
        // parts" — on v2 that was ALWAYS empty. THE CURE: poll the session
        // until it goes truly IDLE (the turn completes server-side), then
        // read the newest TEXT-BEARING wave and feed it through the mapper.
        //
        // #172 (the multi-wave specimen): the first assistant wave gaining
        // time.completed is NOT the turn's end — a tool wave (glob/read)
        // completes seconds before the final answer, and the old poll
        // returned right there, mapping wave 1 (reasoning+tool, no text) as
        // a successful empty turn. The turn is idle only when the newest
        // assistant wave is complete AND carries no running/pending tool,
        // confirmed by TWO consecutive readings >=1s apart (the ~70ms
        // inter-wave gap must not be mistaken for the end).
        const turnDeadline = Date.now() + (opts.maxRuntimeMs ?? DEFAULT_MAX_RUNTIME_MS);
        const postAt = postStartedAt || Date.now();
        let pollServer = server;
        let authStreak = 0;
        let authWarned = false;
        let messages: any[] = [];
        let turnStarted = false;
        let lastIdleAt = 0;
        let idleConfirmed = false;
        while (Date.now() < turnDeadline && !eventCtrl.signal.aborted) {
          await sleep(1000);
          if (eventCtrl.signal.aborted) break;
          const read = await readSessionMessages(pollServer, opts.sessionId);
          if (!read.ok && (read.status === 401 || read.status === 403)) {
            // #175: the serve restarted with a NEW password — the stale
            // handle polls blind forever. Re-resolve once per streak; warn
            // loudly if the rejection persists (the #105 honesty pattern).
            authStreak++;
            if (authStreak >= 3 && !authWarned) {
              authWarned = true;
              opts.onEvent({
                type: 'log',
                msg: `⚠ the server keeps rejecting the session read (HTTP ${read.status}) after re-resolving — the run is NOT polling blind; it will fail with the real reason instead of hanging`,
                ts: new Date().toISOString(),
              });
            }
            const fresh = await resolveFreshServer(`session read HTTP ${read.status}`);
            if (fresh) {
              pollServer = fresh;
              authStreak = 0;
            }
            continue;
          }
          if (!read.ok) continue;
          authStreak = 0;
          messages = read.messages;
          if (messages.length === 0) continue;
          const newest = pickNewestAssistant(messages, true);
          if (!newest) continue;
          // The wave must belong to THIS turn — a prior turn's completed
          // assistant must never satisfy the idle check (clock-skew grace).
          const created = messageTime(newest, 'created');
          if (created !== null && created < postAt - 5_000) continue;
          turnStarted = true;
          const newestMessage = messages[0];
          const newestInFlight = messageRole(newestMessage) === 'assistant'
            && messageTime(newestMessage, 'completed') === null
            && !messageError(newestMessage);
          // #177 (the AIME 21:55 specimen): a wave that completed with
          // finish=tool-calls is the tool LOOP, not the turn's answer — the
          // runtime executes the tools and re-prompts the model for another
          // wave. Treating it as idle ended the run ~1s after the last tool
          // output with "the turn ended without assistant text
          // (finish=tool-calls)" while the turn was still alive. Only a
          // TERMINAL finish can satisfy the idle check.
          const finish = String(messageInfo(newest)?.finish ?? '').toLowerCase();
          const nonTerminalFinish = finish === 'tool-calls' || finish === 'tool_call' || finish === 'tool';
          const idle = messageTime(newest, 'completed') !== null
            && !messageError(newest)
            && !messageHasLiveTool(newest)
            && !newestInFlight
            && !nonTerminalFinish;
          if (idle) {
            const now = Date.now();
            if (lastIdleAt > 0 && now - lastIdleAt >= 1000) {
              idleConfirmed = true;
              break;
            }
            lastIdleAt = now;
          } else {
            lastIdleAt = 0;
          }
        }
        if (eventCtrl.signal.aborted) {
          // Let the existing catch classify (maxTimer / idle nudge / client).
          throw new Error('turn aborted before the session reached idle');
        }
        if (!idleConfirmed) {
          return {
            code: 1,
            sessionId: opts.sessionId,
            receivedEvents: true,
            postStarted,
            error: turnStarted
              ? `the v2 turn did not reach idle within ${Math.round((opts.maxRuntimeMs ?? DEFAULT_MAX_RUNTIME_MS) / 1000)}s — the last wave never completed`
              : `the v2 turn never started within ${Math.round((opts.maxRuntimeMs ?? DEFAULT_MAX_RUNTIME_MS) / 1000)}s (no assistant message appeared after the prompt)`,
          };
        }
        // The final readback: the newest wave WITH TEXT is the turn's answer.
        // #174: a reasoning-only (cut) wave is a FAILURE with a named cause —
        // never a silent code 0.
        if (messages.length === 0) {
          const finalRead = await readSessionMessages(pollServer, opts.sessionId);
          if (finalRead.ok) messages = finalRead.messages;
        }
        const thisTurn = (m: any) => {
          const created = messageTime(m, 'created');
          return created === null || created >= postAt - 5_000;
        };
        const textWave = messages.find((m) => messageRole(m) === 'assistant' && thisTurn(m) && messageHasText(m));
        if (textWave) {
          const assistantInfo = messageInfo(textWave);
          info = { finish: assistantInfo?.finish, error: assistantInfo?.finish === 'error' ? messageError(textWave) : null };
          // Mark the step so text isn't suppressed; the pump already
          // streamed what it caught.
          state.stepStarted = true;
          state.stepFinished = true;
          const assistantId = String(assistantInfo?.id ?? 'unknown');
          let textIndex = 0;
          for (const blk of messageParts(textWave)) {
            if (blk?.type === 'text' && typeof blk.text === 'string') {
              const id = textIndex++ === 0 ? `t-${assistantId}` : `t-${assistantId}-${textIndex}`;
              mapPart({ type: 'text', id, sessionID: opts.sessionId, messageID: assistantId, text: blk.text }, state, deliver);
            } else if (blk?.type === 'reasoning' && typeof blk.text === 'string') {
              // The final reasoning (if the pump missed the deltas).
              mapPart({ type: 'reasoning', id: `v2r-${assistantId}`, sessionID: opts.sessionId, messageID: assistantId, text: blk.text }, state, deliver);
            }
          }
          // The step-finish (the cost capture): the v2 assistant message
          // carries cost + tokens directly.
          if (typeof assistantInfo?.cost === 'number' || assistantInfo?.tokens) {
            mapPart({ type: 'step-finish', id: `v2sf-${assistantId}`, sessionID: opts.sessionId, tokens: assistantInfo.tokens, cost: assistantInfo.cost }, state, deliver);
          }
          return { code: 0, sessionId: opts.sessionId, receivedEvents: true, postStarted };
        }
        // No wave carries text — classify the finish and fail honestly.
        const newestAssistant = pickNewestAssistant(messages.filter(thisTurn), true);
        const newestInfo = newestAssistant ? messageInfo(newestAssistant) : null;
        const finish = String(newestInfo?.finish ?? '').toLowerCase();
        const errorText = messageError(newestAssistant);
        const errorMessage = errorText?.data?.message || errorText?.message || (typeof errorText === 'string' ? errorText : '');
        const cause = finish === 'error'
          ? (errorMessage || 'the turn ended with finish=error')
          : finish === 'aborted' || finish === 'length' || finish === 'content_filter'
            ? `turn cut server-side mid-reasoning (finish=${finish})`
            : finish === 'tool-calls' || finish === 'tool_call' || finish === 'tool'
              ? 'the turn ended right after a tool call, before the model produced its answer — resend to continue (the warm session keeps the context)'
              : `the turn ended without assistant text${finish ? ` (finish=${finish})` : ''} — the model produced no answer`;
        return { code: 1, sessionId: opts.sessionId, receivedEvents: true, postStarted: true, error: errorMessage || cause };
      }
      if (res.ok) {
        const data: any = await res.json().catch(() => null);
        info = data?.info ?? null;
        parts = Array.isArray(data?.parts) ? data.parts : [];
        // Belt and braces: feed the message's own parts through the mapper.
        // The response is the ASSISTANT message by construction — mark the
        // step as started so text parts aren't suppressed by the gate.
        state.stepStarted = true;
        for (const p of parts) mapPart(p, state, deliver);
        if (info?.finish === 'error') {
          state.gotError = true;
          noteSessionError(opts.sessionId);
        }
        // Surface provider-level APIErrors stored on the assistant message
        // (e.g. the fireworks upstream rejecting cache params with HTTP 400).
        // opencode records these on message.error and completes the run with
        // zero parts — previously invisible (terminal showed "Task completed.").
        const infoErr = info?.error;
        if (infoErr) {
          const d = infoErr?.data ?? {};
          const message = d?.message || infoErr?.message || infoErr?.name || 'unknown API error';
          // #98: capture the REAL text ALWAYS — even when the UI deliver below
          // is deduped away (a finish==='error' message already flagged
          // gotError at :1804 and would otherwise skip this block entirely,
          // starving the retry classifier a second way).
          state.lastErrorText = message;
          // Issue #39: keep the structured status; the display string below is
          // lossy (it drops the code when a message is present).
          if (typeof d?.statusCode === 'number') providerStatus = d.statusCode;
          if (!state.gotError) {
            state.gotError = true;
            noteSessionError(opts.sessionId);
            const status = d?.statusCode != null ? `[${d.statusCode}] ` : '';
            deliver({ type: 'error', msg: `OpenCode error: ${status}${message}`, raw: info, ts: new Date().toISOString() });
          }
        }
      } else {
        // Non-2xx — surface a clear error.
        let msg = `OpenCode request failed (HTTP ${res.status})`;
        providerStatus = res.status; // Issue #39: structured, captured before the
        // body overwrite below discards the code from the display string.
        try {
          const body: any = await res.json();
          msg = body?.data?.message || body?.message || body?.error?.message || msg;
        } catch {}
        state.gotError = true;
        state.lastErrorText = msg; // #98: the classifier + guidance get the real text.
        noteSessionError(opts.sessionId);
        deliver({ type: 'error', msg: `OpenCode error: ${msg}`, raw: null, ts: new Date().toISOString() });
      }

      // 3. Final safety net: if the event feed missed everything (e.g. a
      //    very fast turn) and no text arrived, pull the session history
      //    and synthesize from the newest assistant message.
      if (state.textEmitted.size === 0 && !state.gotError) {
        await synthesizeFromHistory(server, opts.sessionId, state, deliver);
      }

      // Fix A: no_output telemetry. A code-0 run that produced no text and no
      // error is a silent failure — the model stalled. Emit it as a log line
      // so the transcript carries the stall's shape instead of the UI merely
      // not saying "Task completed".
      //
      // MUST run before the eventCtrl.abort() below: deliver() is a no-op
      // once the feed is aborted (except for errors), so a log emitted after
      // that point would be silently dropped.
      if (!state.gotError && state.textEmitted.size === 0) {
        deliver({
          type: 'log',
          msg: `[olympus-run] no_output: read_count=${readCount} tool_count=${toolCount} text_count=${state.textEmitted.size} checkpoint_writes=${checkpointWrites}`,
          ts: new Date().toISOString(),
        });
      }

      // Issue #40: if the turn ended with no step-start (fast model, or a
      // feed that dropped it), the held reasoning would never flush. Emit it
      // now, before the feed closes — after eventCtrl.abort() deliver() is a
      // no-op and the thought would be lost for good.
      flushPreStepReasoning(state, opts.sessionId, deliver);

      // 4. Close the feed subscription.
      await sleep(300);
      eventCtrl.abort();
      try { await closeFeed(); } catch {}

      if (state.gotError) {
        // #98: the REAL in-run error text wins; the generic string stays only
        // as the last-resort fallback. classifyRetry sees the provider's own
        // words ("Service temporarily overloaded" → PROVIDER_OVERLOADED_RE)
        // and the existing #61 engine takes over — retries with backoff, then
        // the loud exhaustion guidance. The code:1 + statusCode contracts are
        // unchanged.
        return { code: 1, sessionId: opts.sessionId, receivedEvents, postStarted, error: state.lastErrorText || 'OpenCode reported an error during the run', statusCode: providerStatus };
      }
      return { code: 0, sessionId: opts.sessionId, receivedEvents, postStarted };
    } catch (err: any) {
      eventCtrl.abort();
      // Server-level failure (before the message was posted) — the serve
      // may have crashed. Drop the cached state so the next request
      // re-probes and respawns if needed.
      if (!postStarted) invalidateServer();
      if (runHandle.reason) {
        // #175: a named kill/reset aborted this run — surface the reason.
        return { code: -1, sessionId: opts.sessionId, receivedEvents, postStarted, error: `aborted: ${runHandle.reason}` };
      }
      if (outerSignal?.aborted) {
        // #60: client-gone — the server-side prompt was (or is being) killed
        // after the grace window; carry the run_abandoned telemetry payload.
        if (clientGoneAt !== null) {
          return {
            code: -1,
            sessionId: opts.sessionId,
            receivedEvents,
            postStarted,
            error: 'aborted',
            abandoned: {
              session_id: opts.sessionId,
              last_event_ts: new Date(state.lastFrameAt).toISOString(),
              grace_ms: ABORT_GRACE_MS,
            },
          };
        }
        return { code: -1, sessionId: opts.sessionId, receivedEvents, postStarted, error: 'aborted' };
      }
      if (idleTimedOut) {
        // #62: the auto-continue nudge's abort — a retryable class (#61's
        // classifyRetry matches stream_idle_timeout), so the retry layer
        // re-posts against the same warm session automatically.
        return {
          code: 1,
          sessionId: opts.sessionId,
          receivedEvents,
          postStarted,
          error: `stream_idle_timeout${stallKillKind ? ` (${stallKillKind} stall-kill)` : ''}: no visible stream activity for ${stallKillKind === 'first-byte' ? Math.round((Date.now() - postStartedAt) / 1000) : Math.round(SILENCE_STALL_MS / 1000)}s${opts.complexity ? ` (class '${opts.complexity}', budget scaled ${SILENCE_SCALE}x)` : ''} — auto-continue nudge fired; the retry layer re-posts this run`,
        };
      }
      if (maxTimedOut) {
        return {
          code: 1,
          sessionId: opts.sessionId,
          receivedEvents,
          postStarted,
          error: `OpenCode exceeded the maximum runtime of ${((opts.maxRuntimeMs ?? DEFAULT_MAX_RUNTIME_MS) / 60000).toFixed(0)} minutes`,
        };
      }
      return {
        code: 1,
        sessionId: opts.sessionId,
        receivedEvents,
        postStarted,
        error: err?.message || String(err),
        // Issue #39: fetch/APIError surfaces often carry a numeric status.
        statusCode: typeof err?.statusCode === 'number' ? err.statusCode : typeof err?.status === 'number' ? err.status : undefined,
      };
    } finally {
      clearTimeout(maxTimer);
      clearInterval(silenceTimer);
      if (graceTimer) clearTimeout(graceTimer);
      if (outerSignal) outerSignal.removeEventListener('abort', onAbort);
      activeRuns.delete(runHandle);
      endActiveTurn(runHandle.id);
      // #176: the deferred strategy kill applies the moment the last live
      // run ends; the terminal names it before the stream closes.
      if (applyPendingStrategyKill()) {
        opts.onEvent({
          type: 'log',
          msg: 'Warm server killed after the turn ended (strategy switch deferred until idle) — the next prompt cold-starts on the fresh config',
          ts: new Date().toISOString(),
        });
      }
    }
}

/**
 * #146 — MAP-EVENT-V2: THE V2 EVENT TRANSLATOR (the v1 replacement's last
 * mile). OpenCode 2.x serves a NEW event vocabulary on /api/event —
 *   session.step.started   {agent, model, assistantMessageID}
 *   session.reasoning.delta {delta} / session.reasoning.ended {text}
 *   session.text.delta     {delta} / session.text.ended {text}
 *   session.tool.input.started {id, name} / session.tool.called {id, input}
 *   session.tool.success    {id, content[{text}], metadata} / session.tool.error
 *   session.step.ended     {finish, cost, tokens{input,output,reasoning,cache{read,write}}}
 *   session.usage.updated  {cost, tokens} (cumulative — skipped; step.ended is per-step)
 * — while the app's pump + mapEvent speak the v1 shapes (message.part.updated
 * with text/reasoning/tool/step-start/step-finish parts). This translator
 * synthesizes the v1 wire shapes from the v2 events so EVERYTHING downstream
 * (the liveness stamping, mapPart, the terminal feed, the god cards, the
 * step-finish cost capture) works on the v2 runtime VERBATIM — zero changes
 * below the pump. The step context (agent/model/assistantMessageID) rides
 * v2ctx; the tool names ride the callID map.
 */
interface V2StepCtx {
  agent: string;
  model?: any;
  assistantMessageID?: string;
  toolNames: Map<string, string>;
}
function newV2StepCtx(): V2StepCtx {
  return { agent: 'apollo', toolNames: new Map() };
}
function translateV2Event(
  ev: any,
  sessionId: string,
  ctx: V2StepCtx,
  emitV1: (v1ev: any) => void,
): void {
  const d = ev?.data ?? {};
  const sid = typeof d.sessionID === 'string' ? d.sessionID : sessionId;
  const amid = typeof d.assistantMessageID === 'string' ? d.assistantMessageID : ctx.assistantMessageID;
  const wrap = (part: any) => emitV1({
    type: 'message.part.updated',
    properties: {
      sessionID: sessionId,
      info: { agent: ctx.agent, sessionID: sid, messageID: amid },
      part: { sessionID: sessionId, messageID: amid, ...part },
    },
  });
  switch (ev?.type) {
    case 'session.step.started': {
      if (typeof d.agent === 'string' && d.agent) ctx.agent = d.agent;
      if (d.model) ctx.model = d.model;
      ctx.assistantMessageID = amid;
      wrap({ type: 'step-start', id: amid ?? 'step' });
      return;
    }
    case 'session.reasoning.delta': {
      // Each delta is a reasoning frame — the #THINKING-LIVENESS stamping
      // (the pump reads part.type === 'reasoning') feeds on these.
      wrap({ type: 'reasoning', id: `r-${amid ?? 'x'}-${d.ordinal ?? 0}`, text: d.delta ?? '' });
      return;
    }
    case 'session.text.delta': {
      // The v1 two-phase text flow: deltas buffer via message.part.delta.
      emitV1({
        type: 'message.part.delta',
        properties: { sessionID: sessionId, field: 'text', partID: `t-${amid ?? 'x'}`, delta: d.delta ?? '' },
      });
      return;
    }
    case 'session.text.ended': {
      wrap({ type: 'text', id: `t-${amid ?? 'x'}`, messageID: amid, text: d.text ?? '' });
      return;
    }
    case 'session.tool.input.started': {
      if (typeof d.id === 'string' && typeof d.name === 'string') ctx.toolNames.set(d.id, d.name);
      return;
    }
    case 'session.tool.called': {
      const name = ctx.toolNames.get(d.id) ?? 'tool';
      wrap({ type: 'tool', id: d.id, callID: d.id, tool: name, state: { status: 'running', input: d.input } });
      return;
    }
    case 'session.tool.success': {
      const name = ctx.toolNames.get(d.id) ?? 'tool';
      const out = Array.isArray(d.content)
        ? d.content.map((c: any) => (typeof c?.text === 'string' ? c.text : '')).join('')
        : '';
      wrap({ type: 'tool', id: d.id, callID: d.id, tool: name, state: { status: 'completed', output: out, metadata: d.metadata } });
      return;
    }
    case 'session.tool.error': {
      const name = ctx.toolNames.get(d.id) ?? 'tool';
      wrap({ type: 'tool', id: d.id, callID: d.id, tool: name, state: { status: 'error', error: d.error } });
      return;
    }
    case 'session.step.ended': {
      // THE CRITICAL ONE: the v1 step-finish part — the overlay's cost
      // capture + the benchmark window + the stepFinished gate all key on
      // it. v2 carries REAL cost + the full token breakdown (incl. cache).
      wrap({ type: 'step-finish', id: amid ?? 'step', tokens: d.tokens, cost: d.cost });
      return;
    }
    case 'session.idle': {
      emitV1({ type: 'session.idle', properties: { sessionID: sessionId } });
      return;
    }
    default:
      // The rest of the v2 vocabulary (session.usage.updated, inbox,
      // execution lifecycle, catalog churn) maps to nothing the v1 pump
      // consumed — intentionally skipped.
      return;
  }
}

/**
 * Open GET /event and pump mapped events for `sessionId` into `onEvent`.
 * Resolves once the SSE connection is ESTABLISHED (fetch resolved) with a
 * close() function that stops the pump and waits for it to wind down.
 */
async function openEventFeed(
  server: ServerInfo,
  sessionId: string,
  state: {
    textBuf: Map<string, string>;
    textEmitted: Set<string>;
    toolEmitted: Set<string>;
    stepStarted: boolean;
    stepFinished: boolean;
    gotError: boolean;
    userMessageIds: Set<string>;
    lastFrameAt: number;
    /** STALL-KILL: set on the first MAPPED event — distinguishes the
     *  first-byte hang (kill un-scaled) from the mid-stream stall. */
    firstFrameSeen?: boolean;
    /** #62: the latest visible part is a tool awaiting permission approval. */
    permissionPending: boolean;
    /** #CHILD-LIVENESS: the latest visible part is a tool in 'running'
     * state — a live child (subagent task, long build), never a stall. */
    childPending?: boolean;
    /** Issue #40: reasoning that arrived BEFORE the first step-start is held
     *  here instead of being dropped, then flushed with a prelude marker. */
    reasoningPre?: string;
  },
  onEvent: (ev: any) => void,
  signal: AbortSignal,
): Promise<() => Promise<void>> {
  const auth = server.authed ? server.password : null;
  // #BODY-TIMEOUT (the 300s transport-break root cause, 2026-10-17): Node's
  // global fetch is undici under the hood, and undici's DEFAULT bodyTimeout
  // is 300s BETWEEN BODY CHUNKS. An SSE feed that goes silent while a turn
  // thinks or a child tool runs (minutes at peak) got TERMINATED
  // client-side — the exact "fetch failed" transport class every campaign
  // fought (and the exact 300s my self-test driver died at). Raw node:http
  // carries no inter-chunk timeout; the AbortSignal stays the only kill
  // switch.
  const req = http.get({
    host: '127.0.0.1',
    port: server.port,
    path: v2Path(server, '/event'),
    headers: auth ? { Authorization: basicAuth(auth) } : {},
  });
  if (signal.aborted) req.destroy();
  else signal.addEventListener('abort', () => req.destroy(), { once: true });
  const res = await new Promise<http.IncomingMessage>((resolveP, rejectP) => {
    req.on('response', (r) => resolveP(r));
    req.on('error', rejectP);
  });
  if (!res.statusCode || res.statusCode >= 300) {
    req.destroy();
    throw new Error(`event feed failed (HTTP ${res.statusCode})`);
  }

  // An async-iterator shim over the http chunk stream — the pump below is
  // byte-identical to the old fetch-body reader loop.
  async function* httpChunks(): AsyncGenerator<Buffer> {
    for await (const c of res) yield typeof c === 'string' ? Buffer.from(c) : (c as Buffer);
  }
  const chunkIter = httpChunks();
  const decoder = new TextDecoder();
  let buf = '';
  let closing = false;
  let closeResolve!: () => void;
  const closedPromise = new Promise<void>((r) => { closeResolve = r; });

  // #146 MAP-EVENT-V2: the v2 step context + the ONE downstream path. Every
  // event — v1 native OR v2-translated — flows processSynthetic: the
  // reasoning liveness stamping, mapEvent, the permission/child state, and
  // onEvent. Zero behavioral drift between the protocols below this line.
  const v2ctx = newV2StepCtx();
  const processSynthetic = (ev: any) => {
    // #THINKING-LIVENESS (the 04:31 specimen): a REASONING part
    // updating is the model WORKING — the very definition of
    // alive. The B2 visibility rule below still governs visible
    // frames, but reasoning frames must ALSO stamp the silence
    // clock, or a thinking turn (reasoning streaming for minutes
    // before any visible output) reads as a stall and the nudge
    // aborts live work.
    if (ev?.type === 'message.part.updated' && ev?.properties?.part?.type === 'reasoning') {
      state.lastFrameAt = Date.now();
    }
    // B2: liveness means VISIBILITY, not frame arrival — stamp only when a
    // mapped event actually reaches the client (see the original note).
    mapEvent(ev, sessionId, state, (mapped) => {
      state.lastFrameAt = Date.now();
      state.firstFrameSeen = true;
      // #62 (BATCH 13): permission-pending detection — the LATEST
      // visible part being a tool in 'pending' state means the run
      // is waiting for the HUMAN's permission approval: a legitimate
      // wait, not a stall. Any other event clears the flag.
      if (mapped?.type === 'tool_use' || mapped?.type === 'tool_call' || mapped?.part?.type === 'tool') {
        const st = mapped.part?.state?.status ?? mapped.part?.status;
        state.permissionPending = st === 'pending';
        // #CHILD-LIVENESS: a RUNNING tool is live work — the turn
        // is executing a child. Running = live; completed/error = done.
        state.childPending = st === 'running';
      } else {
        state.permissionPending = false;
        state.childPending = false;
      }
      onEvent(mapped);
    });
  };

  const pump = (async () => {
    try {
      for (;;) {
        const nxt = await chunkIter.next();
        const done = nxt.done === true;
        const value = done ? undefined : nxt.value;
        if (done || !value) break;
        buf += decoder.decode(value, { stream: true });
        let idx: number;
        while ((idx = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, idx).trim();
          buf = buf.slice(idx + 1);
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload) continue;
          try {
            const ev = JSON.parse(payload);
            // #146 MAP-EVENT-V2: the dual-protocol dispatch. On a v2 serve
            // the event goes through the TRANSLATOR (synthesizing the v1
            // wire shapes); on v1 the belongs filter runs as it always did.
            // Both paths converge on processSynthetic — the ONE downstream
            // lane (the liveness stamping + mapEvent + the state machinery).
            // Liveness note: only SESSION-OWNED frames count — the feed is
            // process-global; other sessions' traffic must never mask a dead
            // run. The v2 translator only emits events for THIS session.
            if (server.protocol === 'v2') {
              if (process.env.OLYMPUS_V2_DEBUG === '1') console.log('[v2-pump]', ev?.type, 'sid:', ev?.data?.sessionID, 'want:', sessionId);
              if (ev?.data?.sessionID === sessionId || ev?.data?.sessionID === undefined) {
                translateV2Event(ev, sessionId, v2ctx, processSynthetic);
              }
            } else if (
              ev?.properties?.sessionID === sessionId ||
              (ev?.type === 'message.part.updated' && ev?.properties?.part?.sessionID === sessionId)
            ) {
              processSynthetic(ev);
            }
          } catch {
            // Non-JSON data line — ignore.
          }
        }
      }
    } catch {
      // Aborted or connection error — the caller is responsible for
      // deciding whether that matters.
    } finally {
      try { req.destroy(); } catch {}
      closeResolve();
    }
  })();

  return async () => {
    if (closing) { await closedPromise; return; }
    closing = true;
    try { req.destroy(); } catch {}
    await closedPromise;
  };
}

/**
 * Last-resort synthesis: pull the session's message history and feed the
 * newest assistant message's parts through the mapper. Covers the rare case
 * where the event feed delivered nothing for a very fast turn.
 */
/**
 * #PILEUP: is the session's turn still running server-side? The last
 * message being an in-flight assistant turn (no time.completed, no error)
 * on a WARM server means the transport broke while the turn kept
 * executing — the watch must resume, because a blind re-post would pile a
 * second prompt onto the session (the 2026-10-16 specimen: FOUR planning
 * prompts stacked while the first turn reasoned for 20 minutes).
 *
 * #RESUME-SEED (the 00:55 specimen): the resumed watch must ALSO inherit
 * the turn's LIVENESS TRUTH — a tool part in 'running' state means the
 * turn is executing a child (the 00:49 Athena task ran silently for nine
 * minutes; the unseeded resumed state saw 150s of silence, decided the
 * turn stalled, and the nudge aborted around a live child). The seed
 * stamps childPending/permissionPending BEFORE the first frame arrives,
 * so a silently-working child is never misread as a stall.
 */
export async function isTurnAliveServerSide(server: ServerInfo, sessionId: string): Promise<
  { alive: true; childRunning: boolean; permissionPending: boolean } | { alive: false }
> {
  try {
    const auth = server.authed ? server.password : null;
    const res = await apiFetch(server.port, auth, v2Path(server, `/session/${sessionId}/message`), {}, 10_000);
    if (!res.ok) return { alive: false };
    const raw: any = await res.json().catch(() => []);
    const messages = normalizeSessionMessages(raw);
    if (messages.length === 0) return { alive: false };
    const last = pickNewestAssistant(messages, server.protocol === 'v2');
    if (!last) return { alive: false };
    const alive = messageRole(last) === 'assistant'
      && messageTime(last, 'completed') === null
      && !messageError(last);
    if (!alive) return { alive: false };
    // The seed: the newest tool part's state decides the liveness class.
    let childRunning = false;
    let permissionPending = false;
    const parts = messageParts(last);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      if (p?.type !== 'tool') continue;
      const st = p?.state?.status ?? p?.status;
      if (st === 'running') childRunning = true;
      if (st === 'pending') permissionPending = true;
      break;
    }
    return { alive: true, childRunning, permissionPending };
  } catch {
    return { alive: false };
  }
}

/**
 * #PILEUP (watch-resume): poll the in-flight turn until it completes (or
 * errors) server-side. Resolves with { info, parts } of the LAST message —
 * the in-flight turn by construction. Transient fetch failures keep
 * polling (the pool stalls mid-reasoning for minutes at peak). The ONLY
 * exits are completion/error (resolve) and signal abort (throw — the
 * catch keeps the maxTimedOut / idleTimedOut / aborted classification
 * untouched). The maxTimer owns the bound; no independent deadline.
 */
async function pollInFlightTurn(
  server: ServerInfo,
  sessionId: string,
  signal: AbortSignal,
  onEvent?: (ev: any) => void,
): Promise<{ info: any; parts: any[] }> {
  // #173: normalize the v2 {data:[...]} envelope AND the newest-first
  // ordering; #175: a 401/403 means the serve restarted with a new password —
  // re-resolve the handle instead of polling blind.
  let srv = server;
  let authStreak = 0;
  let authWarned = false;
  while (!signal.aborted) {
    await sleep(5_000);
    if (signal.aborted) break;
    const read = await readSessionMessages(srv, sessionId);
    if (!read.ok && (read.status === 401 || read.status === 403)) {
      authStreak++;
      if (authStreak >= 3 && !authWarned) {
        authWarned = true;
        onEvent?.({
          type: 'log',
          msg: `⚠ watch-resume: the server keeps rejecting the session read (HTTP ${read.status}) — re-resolving the serve handle; the watch is NOT polling blind`,
          ts: new Date().toISOString(),
        });
      }
      const fresh = await resolveFreshServer(`watch-resume HTTP ${read.status}`);
      if (fresh) {
        srv = fresh;
        authStreak = 0;
      }
      continue;
    }
    if (!read.ok) continue;
    authStreak = 0;
    if (read.messages.length === 0) continue;
    const newest = pickNewestAssistant(read.messages, srv.protocol === 'v2');
    if (!newest) continue;
    if (messageTime(newest, 'completed') !== null || messageError(newest)) {
      return { info: messageInfo(newest), parts: messageParts(newest) };
    }
  }
  // Aborted (maxTimer / idle nudge / client-gone) without completion —
  // surface through the throw so the existing catch classification applies.
  throw new Error('stream_idle_timeout: watch-resume aborted before the in-flight turn completed');
}

async function synthesizeFromHistory(
  server: ServerInfo,
  sessionId: string,
  state: {
    textBuf: Map<string, string>;
    textEmitted: Set<string>;
    toolEmitted: Set<string>;
    stepStarted: boolean;
    stepFinished: boolean;
    gotError: boolean;
    userMessageIds: Set<string>;
    lastFrameAt: number;
    /** Issue #40: reasoning that arrived BEFORE the first step-start is held
     *  here instead of being dropped, then flushed with a prelude marker. */
    reasoningPre?: string;
  },
  onEvent: (ev: any) => void,
) {
  try {
    const auth = server.authed ? server.password : null;
    const res = await apiFetch(server.port, auth, v2Path(server, `/session/${sessionId}/message`), {}, 10_000);
    if (!res.ok) return;
    const messages: any[] = await res.json().catch(() => []);
    if (!Array.isArray(messages)) return;
    // Newest assistant message (the one we just generated).
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m?.info?.role !== 'assistant') continue;
      const parts = Array.isArray(m?.parts) ? m.parts : [];
      state.stepStarted = true;
      for (const p of parts) mapPart(p, state, onEvent);
      return;
    }
  } catch {}
}

// ---------------------------------------------------------------------------
// App-exit cleanup
// ---------------------------------------------------------------------------

let cleanupRegistered = false;

function registerExitCleanup() {
  if (cleanupRegistered) return;
  cleanupRegistered = true;
  // v0.2.10 — the detached walker must not tear down the app's warm server
  // (or its MCP children) when the walker exits.
  if (process.env.OLYMPUS_DETACHED_WALK === '1') return;
  process.on('exit', () => {
    cleanupServer();
  });
}

registerExitCleanup();

/**
 * Best-effort flush on process exit (R-D). Registered at module load so it
 * covers any exit path — including one the explicit cleanup path misses.
 * `once` + a synchronous writer keep this from racing the exit itself.
 */
let exitFlushRegistered = false;
function registerBenchmarkExitFlush(): void {
  if (exitFlushRegistered) return;
  exitFlushRegistered = true;
  const flush = () => {
    try {
      flushAllBenchmarkAccumulators();
    } catch {}
  };
  process.once('exit', flush);
  process.once('SIGINT', flush);
  process.once('SIGTERM', flush);
  process.once('beforeExit', flush);
}
registerBenchmarkExitFlush();

/**
 * Flush any open benchmark windows. Called when benchmark recording is
 * toggled off so the in-flight conversation's counters are not lost — without
 * this, disabling recording silently discards everything accumulated so far.
 */
export function flushBenchmarkWindows(): void {
  flushAllBenchmarkAccumulators();
}
