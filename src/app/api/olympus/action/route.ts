/**
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import { NextRequest, NextResponse } from 'next/server';
import { basename, dirname, join } from 'node:path';
import fs from 'node:fs';
import { requireAuth } from '@/lib/auth';
// Uses spawnOpencode() for Windows shell:true + stdin:'ignore' + local binary resolution.
import { spawnOpencode, resolveDispatchCwd } from '@/lib/opencode-spawn';
import { resolveAndRegisterIntent, stripUploadBlock, resolveKnownTurnProject } from '@/lib/project-intent';
import { maybeStartDevServer } from '@/lib/dev-server-trigger';
import { maybeWalkThePlan, resolvePlanWalkAnswer } from '@/lib/hop-runtime/post-run';
import { checkWalkStart, startDetachedWalk } from '@/lib/hop-runtime/supervisor';
import { taskPhase } from '@/lib/phase-routing';
import { ensureAstraPermissionRequest, hasAstraPermission } from '@/lib/astra-permission';
import { heavyWorkBlocked, serialHost } from '@/lib/memory-pressure';
import { effectiveProjectStrategy } from '@/lib/project-strategies';
import { markUserActivity, clearUserActivity } from '@/lib/user-activity';
import { writeHandoff } from '@/lib/context-handoff';
import { parseResumeIntent } from '@/lib/hop-runtime/resume-intent';
import { pickPlanRoot, walkRootNote } from '@/lib/hop-runtime/walk-root';
import { watchdogDecision, classifyRetry, isTurnAliveServerSide } from '@/lib/opencode-session';
import { probeLane } from '@/lib/lane-probe';
import { markLaneDead, laneChain } from '@/lib/lane-health';
import { laneRosterFor } from '@/lib/lane-roster';
import { reconcileProjectPath, PROJECTS_DIR, setActiveProject, getActiveProjectSlug, getProject } from '@/lib/project-context';
import { composePlannerRag } from '@/lib/rag-inject';
import { composeKnowledgeBlock } from '@/lib/knowledge-hints';
import { composeRetrievalBlock } from '@/lib/retrieval/bus';
import { getActiveContext } from '@/lib/learning/active-context';
import { statusBriefMarker } from '@/lib/status-brief';
import { uiReferencesMarkerBlock } from '@/lib/ui-references';
import { appendDesktopNotify, notifyText, readLanguage } from '@/lib/desktop-notify';
import { isHibernating } from '@/lib/hibernation';
import { resolveBurnModelForGod } from '@/lib/burn-state';
import { guardedModelForGodWithQuota } from '@/lib/agent-model';
import { pinnedModelArgs, isModelId } from '@/lib/model-pinning';
import { quotaParkInfo } from '@/lib/quota-stop';
import { publishVisibleStage } from '@/lib/visible-thinking-store';
import { refreshMissionBenchmarks } from '@/lib/mission-benchmarks';
import { projectModelForGod } from '@/lib/project-strategies';
import { spendGuardBlockForProject } from '@/lib/spend-guard';
// Warm OpenCode session manager — one persistent `opencode serve` per app
// run. First message cold-starts the server; every subsequent message reuses
// the running server + session (no cold start, context retained).
import {
  ensureServer,
  cleanupServer,
  getOrCreateSession,
  runWarmMessage,
  buildStrategyContextBlock,
  respondToPermission,
  markSessionError,
  forgetConversation,
} from '@/lib/opencode-session';
// Dynamic input token routing via task classifier.
import { classifyTask, classifyTurnWithInheritance, isNewTaskMarker, noQuestionsIntent, serializeClassification, addressedGodFromText, type TaskClassification } from '@/lib/task-classifier';
import { appendActivity } from '@/lib/activity-feed';
// Issue #41: persisting an "always" grant so the next ask for the same tool
// is settled by policy instead of by another card.
import { grantAlways, loadPermissions, revokeTool, SEED_TOOL_NAMES } from '@/lib/permissions';
// ChildProcess type for the streamChild() signature.
import type { ChildProcess } from 'node:child_process';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Timeout: if opencode produces no output within STARTUP_TIMEOUT_MS,
// send an error event and kill the process.
// 120s — opencode cold start + first API call. Free-tier endpoints
// (OpenRouter/Groq shared pools) can take 30-90s to return the first
// token when rate-limited; a 45s timer was killing legitimately-slow
// free-tier runs ("no output within 45s" seen in the interactive
// terminal on 2026-07-31).
const STARTUP_TIMEOUT_MS = 120_000; // 120 seconds
// Total max runtime — if opencode runs longer than this, we kill it.
// UAT-5 (the peak-hour evolution): the max-runtime ceiling is env-tunable.
// v0.0.86 — the default is 30 min, not 15: the AIME walk lost
// `c13b-sakuga-ingest` to "OpenCode exceeded the maximum runtime of 15
// minutes" while the hop runtime's own ceiling is 25 min base / 30 min hard.
// A turn that owns a real artifact takes longer than a chat reply; the
// ceiling must bound hangs, not legitimate work. OLYMPUS_MAX_RUNTIME_MS.
const MAX_RUNTIME_MS = (() => {
  const n = Number.parseInt(process.env.OLYMPUS_MAX_RUNTIME_MS ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : 30 * 60_000;
})();

// Issue #51: unattended mode. When a caller declares body.unattended on a
// prompt, the run has no human on the other end — probes, batch harnesses,
// scheduled/automated jobs. The brainstorming skill (and siblings) enforce a
// HARD-GATE of "present design → wait for user approval", which stalls such
// runs forever (12a probes T5b/T6b stalled at the Q&A phase until the
// harness deadline). This directive is prepended IN-BAND to the spawned run
// so it overrides any skill-level gate the model loads mid-run; the
// OLYMPUS_UNATTENDED=1 env (same pattern as OLYMPUS_MANAGED) additionally
// lets the plugin emit an unattended_mode telemetry event (session.created
// hook) and lets future code-side gates key off the flag. Default behavior
// is UNCHANGED when the flag is absent.
const UNATTENDED_DIRECTIVE = [
  '[OLYMPUS UNATTENDED MODE]',
  'This run is unattended: no human will read or answer anything until it finishes.',
  '- Never ask questions and never wait for a reply — not for clarifications, approvals, design review, or spec sign-off.',
  '- This explicitly overrides any skill-level HARD-GATE or "wait for the user" instruction (e.g. the brainstorming skill\'s interview and approval gates): satisfy those gates yourself and say you did.',
  '- NEVER end your turn by presenting a design, plan, or proposal and waiting. "I\'ll present a design before implementing" followed by a stop is the known failure shape — a design presented to nobody is a stall, not progress. Present the design AND build the deliverable in the SAME run.',
  '- Decide and proceed with sensible defaults. State every assumption you made explicitly in your final output.',
  '',
].join('\n');

/**
 * #64 (BATCH 13): the no-questions intent detector lives in
 * task-classifier.ts (pure-function home); see NO_QUESTIONS_RE there.
 */

/**
 * Issue #63 (BATCH 13): conversationId → the last APPLIED classification.
 * Server-lifetime, bounded to 512 entries (oldest evicted); a server
 * restart = cold session = fresh classification, by design.
 */
const classificationMemory = new Map<string, TaskClassification>();
function rememberConversationClassification(conversationId: string, c: TaskClassification): void {
  classificationMemory.delete(conversationId);
  classificationMemory.set(conversationId, c);
  if (classificationMemory.size > 512) {
    const oldest = classificationMemory.keys().next();
    if (!oldest.done) classificationMemory.delete(oldest.value);
  }
}

// #U2 (UAT-2-FIX): the conversation-project continuity — a conversation
// that created or routed a project REMEMBERS it; a follow-up turn
// inherits it (never a new-project derivation from a control message,
// the 16:59 specimen: "Perfeito, só me retorne quando finalizar" became
// the project 'perfeito-retorne-quando-finalizar'). New-project turns
// are explicit (the classifier's new-task markers), never meta-text.
const conversationProjectMemory = new Map<string, string>();
function rememberConversationProject(conversationId: string, slug: string): void {
  conversationProjectMemory.delete(conversationId);
  conversationProjectMemory.set(conversationId, slug);
  if (conversationProjectMemory.size > 512) {
    const oldestP = conversationProjectMemory.keys().next();
    if (!oldestP.done) conversationProjectMemory.delete(oldestP.value);
  }
}
function getConversationProject(conversationId: string): string | null {
  return conversationProjectMemory.get(conversationId) ?? null;
}

/**
 * v0.1.27 — explicit project routing. A multi-project tab sends the project
 * it owns; that choice is authoritative. The global `active-project.json`
 * pointer is a single-user convenience, never a cross-tab fallback: a
 * background tab must not inherit the foreground tab's project (or model).
 */
function explicitProjectFromBody(raw: unknown): string | null {
  const slug = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(slug)) return null;
  return getProject(slug) ? slug : null;
}

/**
 * POST /api/olympus/action
 *
 * Dispatches Olympus commands via the `opencode` CLI and streams JSON lines
 * back to the client as SSE. Three modes:
 *
 * 1. Prompt mode — free-form text dispatched to Apollo.
 *    Body: { action: 'prompt'|'answer'|'context', text: string, conversationId?: string }
 *    Runs on the WARM opencode session (persistent `opencode serve`): the
 *    first message per app run cold-starts the server, every following
 *    message reuses the same opencode session for the same conversationId,
 *    so context is retained with no cold start.
 *
 * 2. New-session mode — fresh opencode session (new conversationId) with
 *    the previous conversation's summary carried forward.
 *    Body: { action: 'new-session', text: string, conversationId: string }
 *
 * 3. Context-menu mode — instinct lifecycle actions on a brain-atlas node.
 *    Body: { action: 'evolve'|'archive'|'promote'|'contradiction'|'lineage'|'prune'|'stocktake',
 *            node?: { name, type, god } }
 *
 *    Mapping to real Olympus commands:
 *      - archive                       → /callimachus-heartbeat --deep (compact-brain)
 *      - evolve / promote / contradiction / prune → /callimachus-heartbeat (7-stage cleanup, includes PRUNE)
 *      - lineage / stocktake           → /instinct-status (read-only pool dump)
 *
 *    These stay on the one-shot `opencode run` path (rare button clicks,
 *    command-style invocations — not conversation messages).
 *
 * Auth is required in lan/tunnel mode; localhost origins pass in local mode.
 *
 * If the warm server cannot start, prompt/new-session modes transparently
 * fall back to one-shot `opencode run --format json [--session <id>]`
 * (context still retained via the session id when one exists).
 */
/**
 * v0.0.84 edit — a resume command starts the detached supervisor and returns
 * an SSE turn the terminal already understands. No OpenCode, no provider, no
 * 180s stall: the walker reads the disk and dispatches.
 */
function resumeWalkStream(
  slug: string,
  start: () => { ok: boolean; pid?: number; reason?: string; logFile?: string },
  inline?: { laneRoot: string; conversationId: string; global: boolean },
): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      const send = (obj: any) => {
        try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`)); } catch { /* closed */ }
      };
      const ts = new Date().toISOString();
      // v0.0.84 edit — flush the UI ACK before spawning the walker. Under a
      // live campaign the spawn + first hops can starve the event loop; the
      // phone must never wait 60s for a resume that already happened.
      send({ type: 'action_start', action: 'resume-walk', node: slug, cli: `walk-lane --slug ${slug}`, ts });
      send({ type: 'log', msg: `resume requested · ${slug}`, ts });
      setImmediate(async () => {
        let started: { ok: boolean; pid?: number; reason?: string; logFile?: string };
        try {
          started = inline?.global ? checkWalkStart({slug, laneRoot: inline.laneRoot}) : start();
          if (inline && (inline.global ? started.ok : /^(runner|tsx) not found:/.test(started.reason ?? ''))) {
            const result = await maybeWalkThePlan({ slug, laneRoot: inline.laneRoot, send,
              sessionId: inline.conversationId, publishActivity: true });
            if (result.awaitingApproval) send({ type: 'question', msg: result.awaitingApproval.gate.approvalPrompt, ts });
            send({ type: 'action_done', action: 'resume-walk', node: slug, code: 0, ts: new Date().toISOString() });
            try { controller.close(); } catch { /* client disconnected */ }
            return;
          }
        } catch (e: any) { started = { ok: false, reason: e?.message || 'spawn failed' }; }
        const already = started.reason === 'already-running';
        const okay = started.ok || already;
        const msg = okay
          ? already
            ? `walk already running (pid ${started.pid ?? '?'}) · ${slug} — no second walk started`
            : `walk resumed (detached) · pid ${started.pid ?? '?'} · ${slug}`
          : `walk not resumed — ${started.reason || 'the supervisor refused'}`;
        // walk_summary suppresses the action_done census ("no output") below.
        send({ type: 'walk_summary', msg, ts: new Date().toISOString() });
        if (!okay) send({ type: 'error', msg, ts: new Date().toISOString() });
        send({ type: 'action_done', action: 'resume-walk', node: slug, code: okay ? 0 : -1, ts: new Date().toISOString() });
        try { controller.close(); } catch { /* already closed */ }
      });
    },
  });
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}

export async function POST(req: NextRequest) {
  // v0.0.83 — any interactive action claims the user lane for 90s; the hop
  // walker holds NEW hops while the human is driving (in-flight hops finish).
  markUserActivity(90_000);
  const authError = requireAuth(req);
  if (authError) return authError;

  const body = await req.json();
  const { action, node, text } = body;

  // conversationId — client-generated per chat conversation. When absent
  // (older clients / non-terminal callers) each request gets a fresh
  // opencode session, preserving the previous one-shot behavior.
  const conversationId =
    typeof body.conversationId === 'string' && body.conversationId.trim()
      ? body.conversationId.trim()
      : `anon-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  // v0.1.27 — the tab's project, validated against the vault. Null for legacy
  // callers (the intake/conversation memory keeps its old behavior).
  const explicitProject = explicitProjectFromBody(body.project);

  // ─── #63 (BATCH 13): warm-session classification inheritance ────────────
  // conversationId → the last APPLIED TaskClassification. Server-lifetime
  // map (dev/prod process memory): a restart is a cold session → fresh
  // classification, which is exactly the intended cold-session behavior.
  // Bounded so a long-lived server can't grow it unbounded.
  const priorClassification = classificationMemory.get(conversationId) ?? null;

  // ---- Permission reply ---------------------------------------------------
  // `permission` actions answer a pending OpenCode permission ask directly
  // via the warm server's /permission/{requestID}/reply endpoint — they are
  // NOT prompts (unlike `answer`, which is fed to the LLM as chat text).
  //
  // Issue #41: `respond-permission` is the card's action. It carries a
  // `decision` (once|always|reject) and, for `always`, the tool + pattern it
  // applies to — the grant is written to ~/.olympus/permissions.json so the
  // next ask for the same tool is settled by policy instead of by a card.
  // The legacy `permission` + `reply` shape stays supported so an older
  // client cannot strand a parked run.
  if (action === 'permission' || action === 'respond-permission') {
    const requestID = typeof body.requestID === 'string' ? body.requestID : '';
    const decision = action === 'respond-permission' ? body.decision : body.reply;
    if (!requestID || (decision !== 'once' && decision !== 'always' && decision !== 'reject')) {
      return NextResponse.json(
        { error: 'permission action requires requestID + reply (once|always|reject)' },
        { status: 400 },
      );
    }
    try {
      const ok = await respondToPermission(requestID, decision);
      // Persist the grant only when OpenCode accepted it, so a failed reply
      // cannot leave a rule the user thinks they set but that never applied.
      let granted = false;
      if (ok && decision === 'always') {
        const tool = typeof body.tool === 'string' ? body.tool.trim() : '';
        if (tool) {
          const pattern = Array.isArray(body.patterns) && typeof body.patterns[0] === 'string' ? body.patterns[0] : '';
          grantAlways(tool, pattern);
          granted = true;
        }
      }
      return NextResponse.json({ ok, granted, error: ok ? undefined : 'OpenCode rejected the reply (unknown requestID or server unavailable)' }, { status: ok ? 200 : 502 });
    } catch (e: any) {
      return NextResponse.json({ ok: false, error: e?.message || 'permission reply failed' }, { status: 500 });
    }
  }

  // ---- Permission policy (issue #47) --------------------------------------
  // `permissions-list` / `permissions-revoke` back the /permissions panel.
  // Both live here, under the same local-origin/auth guard as every other
  // action, and both answer with the full refreshed list so the panel never
  // has to guess what the file now says.
  if (action === 'permissions-list') {
    const policy = loadPermissions();
    return NextResponse.json({
      tools: policy.tools,
      paths: policy.paths,
      seededTools: [...SEED_TOOL_NAMES],
    });
  }

  if (action === 'permissions-revoke') {
    const tool = typeof body.tool === 'string' ? body.tool.trim() : '';
    if (!tool) return NextResponse.json({ error: 'permissions-revoke requires tool' }, { status: 400 });
    // The list MUST be read after the revoke: revokeTool() -> commit() ->
    // resetPermissionCache() swaps in a brand-new policy object, so a snapshot
    // taken before the call still carries the row we just removed and the
    // panel would re-render the very tool it just revoked.
    const revoked = revokeTool(tool);
    const policy = loadPermissions();
    return NextResponse.json({
      ok: true,
      revoked,
      tools: policy.tools,
      paths: policy.paths,
      seededTools: [...SEED_TOOL_NAMES],
    });
  }

  // ---- Prompt mode -------------------------------------------------------
  // `answer` and `context` actions (from InteractiveTerminal) are treated as
  // follow-up prompts to Apollo, prefixed with a context marker.
  if (action === 'prompt' || action === 'answer' || action === 'context') {
    if (!text || typeof text !== 'string') {
      return NextResponse.json({ error: 'missing text' }, { status: 400 });
    }

    // #120 (PLANO-MASTER-1 B6c): the plan-walk gate answer — 's'/'n' typed
    // here resolves the SAME HITL gate the Pantheon toast shows (one state,
    // no bifurcation), and the approving turn WALKS the plan inline without
    // burning an LLM turn on the approval word.
    // A Global follow-up belongs to the pinned conversation. A bare "yes"
    // must never resolve the first workspace-wide approval of another project.
    if ((action === 'prompt' || action === 'answer') && body.source !== 'global') {
      const gateAnswer = resolvePlanWalkAnswer(text);
      if (gateAnswer) {
        return gateAnswerStream({
          resolution: gateAnswer,
          conversationId,
          action,
        });
      }
    }

    // v0.0.84 edit — the resume decoupling. Only an unambiguous command
    // ("continue o projeto aime", "resume the project aime") is intercepted;
    // a task with extra instructions still goes to Apollo. This is the path
    // that works while the provider is 429/stalled, because it never calls it.
    if (action === 'prompt') {
      const resumeSlug = parseResumeIntent(text);
      if (resumeSlug && explicitProject && resumeSlug !== explicitProject) {
        return NextResponse.json({ error: 'Resume target differs from the selected project.' }, { status: 409 });
      }
      if (resumeSlug) {
        const laneRoot = join(PROJECTS_DIR, resumeSlug);
        if (fs.existsSync(join(laneRoot, 'dispatch-plan.json'))) {
          // The action route claimed the user lane at the top; a resume is
          // the user handing the lane BACK to the walker.
          clearUserActivity();
          return resumeWalkStream(resumeSlug, () => startDetachedWalk({ slug: resumeSlug, laneRoot }),
            { laneRoot, conversationId, global: body.source === 'global' });
        }
      }
    }

    // Classify prompt before spawning opencode for dynamic-context routing.
    // Pure heuristic classifier — no LLM call, runs in microseconds.
    // #63: warm-session continuation turns inherit god/class/budget from
    // the conversation's prior classification; cold sessions, explicit
    // redirects (structured godId=/god: or free-text "com Athena") and
    // explicit new-task markers re-classify. PetLove F3 evidence: the
    // approval turn "Recomendação sua pode seguir - nome PetLove" was
    // misrouted devops·simple→prometheus by fresh classification.
    const promptText = action === 'answer'
      ? `[User answer to your question] ${text}`
      : action === 'context'
        ? `[Additional context from user] ${text}`
        : text;
    // v0.0.85 — the project pin is routing metadata, not prose. Keep it for
    // the intent stage, strip it from what the model reads.
    const promptTextClean = String(promptText || '').replace(/^\s*\[OLYMPUS-PROJECT\s+[a-z0-9][a-z0-9-]{0,63}\]\s*\n?/i, '');
    const classification = classifyTurnWithInheritance(action, text, priorClassification);
    rememberConversationClassification(conversationId, classification);
    const classificationEnv = serializeClassification(classification);
    // Issue #51: caller-declared unattended run (probes / batch harnesses /
    // scheduled jobs). The classifier still sees the RAW prompt so routing
    // semantics do not shift between attended and unattended runs of the
    // same task; the directive is prepended only to the spawned run text.
    // #51: caller-declared unattended run. #64 (BATCH 13): an explicit
    // no-questions intent in the prompt text is honored at PARITY — the
    // campaign proved the text alone is not enough; the directive is.
    // #51: caller-declared unattended run (probes / batch harnesses /
    // scheduled jobs). The classifier still sees the RAW prompt so routing
    // semantics do not shift between attended and unattended runs of the
    // same task; the directive is prepended only to the spawned run text.
    // #64 (BATCH 13): an explicit no-questions intent in the prompt text is
    // honored at PARITY — the campaign proved the text alone is not enough
    // to suppress the brainstorming gate; the directive is.
    const unattended = action === 'prompt' && (body.unattended === true || noQuestionsIntent(text) || isHibernating());
    // Issue #54: in-band classification marker. The classification event
    // (below) and the plugin-side dispatch writers share this id — the
    // agreement metric gets an exact join key instead of ts-proximity.
    // In-band because the warm opencode serve is a shared, already-running
    // process that per-request env (OLYMPUS_TASK_CLASSIFICATION) cannot
    // reach; the env payload still carries the id for one-shot spawns.
    // Issue #54: in-band classification marker. The classification event
    // (below) and the plugin-side dispatch writers share this id — the
    // agreement metric gets an exact join key instead of ts-proximity.
    // In-band because the warm opencode serve is a shared, already-running
    // process that per-request env (OLYMPUS_TASK_CLASSIFICATION) cannot
    // reach; the env payload still carries the id for one-shot spawns.
    // #65 (BATCH 13): the OLYMPUS-SESSION marker carries the conversationId —
    // the stable key for the decision-checkpoint file
    // (.olympus/sessions/<conversationId>.decisions.md). It rides ALL turn
    // types (approval decisions land on answer turns — PetLove FC-5 had six
    // successful turns and zero persisted state); the classification marker
    // stays prompt-only.
    const sessionMarker = `[OLYMPUS-SESSION ${conversationId}] `;
    const classificationMarker = action === 'prompt'
      ? `[OLYMPUS-CLASSIFICATION id=${classification.classificationId} routeTo=${classification.routeTo}] `
      : '';
    // R-C: appendActivity for prompt (not answer/context) — durable run-start audit.
    if (action === 'prompt') {
      appendActivity({
        god: 'system',
        action: 'classification',
        msg: classification.reason,
        meta: {
          classificationId: classification.classificationId,
          domain: classification.domain,
          complexity: classification.complexity,
          routeTo: classification.routeTo,
          estimatedTokens: classification.estimatedTokens,
          needsPlanning: classification.needsPlanning,
        },
      });
    }

    // #110 (FLUENCY-1): the autonomous first-prompt intake — OLYMPUS opens
    // with NO folder selected; the prompt decides: new | existing:<slug> |
    // ask. Deterministic + non-blocking: a failed intake never breaks the
    // run (the stage result rides the stream as a log event).
    let intentStage: { slug?: string; kind?: string; message: string } | undefined;
    if (explicitProject) {
      // v0.1.27 — the tab owns the turn. No intake, no global pointer, no
      // fuzzy project derivation: the client's project is authoritative.
      intentStage = { slug: explicitProject, kind: 'existing', message: `Pinned by the project tab '${explicitProject}'` };
      rememberConversationProject(conversationId, explicitProject);
    } else if (classification.complexity !== 'trivial') {
      // #U2 (UAT-2-FIX): the CONVERSATION CONTINUITY — a follow-up turn in
      // a conversation that already created/routed a project inherits it;
      // never derive a NEW project from a control/meta message (the user's
      // specimen: "Perfeito, só me retorne quando finalizar" became the
      // project 'perfeito-retorne-quando-finalizar' at the 16:59 turn).
      const convoProject = getConversationProject(conversationId);
      const knownTurn = resolveKnownTurnProject({
        text,
        conversationProject: convoProject,
        isNewTask: isNewTaskMarker(text),
      });
      if (knownTurn) {
        // v0.0.63 — an explicit name in the text wins over memory; an
        // approval/meta word never NAMES a project (it inherits the
        // conversation's lane, or falls through to intake → active project).
        intentStage = { slug: knownTurn.slug, kind: knownTurn.kind, message: knownTurn.message };
        if (knownTurn.source === 'explicit') setActiveProject(knownTurn.slug);
        rememberConversationProject(conversationId, knownTurn.slug);
      } else {
        try {
          // #178: the upload manifest is transport metadata — never let it
          // name the project ('AIME Uploaded Files AIME').
          const intent = await resolveAndRegisterIntent(stripUploadBlock(promptText), classification.stack ?? []);
          intentStage = { slug: intent.slug, kind: intent.kind, message: intent.message };
          if (intent.slug) rememberConversationProject(conversationId, intent.slug);
        } catch (e) {
          intentStage = { message: `Intake stage failed (non-fatal): ${e instanceof Error ? e.message : String(e)}` };
        }
      }
    }

    // #U1 (UAT-2-FIX): THE LANE-ROOT PIN — the planner marker carries the
    // ABSOLUTE home path resolved from the intake, so the plan lands in
    // the vault home, never the warm session's cwd (the 16:29 specimen:
    // Apollo wrote the scaffold + dispatch-plan.json to the WORKSPACE
    // because the marker said "the project lane root" and his cwd WAS
    // the workspace).
    // THE WALK-ROOT RESOLVER (the AIME 00:00 specimen): the planner writes to
    // its cwd (the workspace lane) while the note home lives in the vault —
    // pinning the marker to the note home produced a plan the walk never
    // read. The marker and the walk now use the SAME resolved root: the lane
    // carrying the plan/plan.md, else the dispatch cwd, else the note home.
    const walkRootFor = (slug: string): string => {
      // v0.0.24 — the pinned directive: a project's plan and artifacts live
      // in its vault home. This is checked FIRST; the legacy resolver is the
      // fallback for a project whose home has not been created yet.
      const vaultHome = join(PROJECTS_DIR, slug);
      if (fs.existsSync(vaultHome)) return vaultHome;
      const rec = reconcileProjectPath(slug);
      let pinned: string | null = null;
      try { pinned = resolveDispatchCwd(slug, { strict: true }); } catch { /* project home may be created by intake */ }
      const res = pickPlanRoot([pinned, vaultHome, rec?.lanePath, rec?.path]);
      return res.root;
    };
    const intentLaneRoot = intentStage?.slug ? walkRootFor(intentStage.slug) : null;
    // W-A RAG-CERT A3: the planner RAG — the campaign prompt's style words
    // retrieve the vault's prior assets BEFORE the plan ("style of my
    // previous assets" as a planning input). composePlannerRag previously
    // existed with zero callers (dead code); it now rides the planner turn.
    // Non-fatal by contract: the RAG never breaks the plan.
    const plannerRagBlock = body.source !== 'global' && action === 'prompt' && classification.needsPlanning
      ? await composePlannerRag(promptTextClean).catch(() => '')
      : '';
    // v0.1.27 — retrieval and stacks follow the TAB's project, not whatever
    // project another tab made active last.
    const activeCtx = getActiveContext(explicitProject);
    const retrievalBlock = action === 'prompt'
      ? await composeRetrievalBlock({
          query: promptTextClean,
          kinds: ['skill', 'knowledge', 'pattern'],
          god: classification.routeTo,
          project: activeCtx.slug,
          stacks: activeCtx.stacks,
          limit: 4,
          budgetChars: 1_600,
        }).catch(() => '')
      : '';
    const plannerMarker = action === 'prompt' && classification.needsPlanning
      ? `[OLYMPUS-PLANNER] This task is architectural/complex. Your deliverable for this turn is THE PLAN, not monolithic code: write dispatch-plan.json${intentLaneRoot ? ` to THIS ABSOLUTE PATH: ${intentLaneRoot}/dispatch-plan.json — at that exact path, NEVER the session cwd or any workspace lane` : ' to the project lane root'} — a DAG of coherent hops sized by you. NEVER write code files yourself — the plan IS your deliverable. The HOP RUNTIME is the ONLY execution engine: it dispatches each hop to the hop's god on the god's model lane. If the walk is parked, the user's next prompt resumes it in the post-run — you do NOT need to (and MUST NOT) execute hops, write component code, or dispatch the plan to Atlas. THE CONTRACT IS INLINE (a minimal canonical plan — do NOT open any source to learn it): {"version":1,"laneRoot":"${intentLaneRoot ?? '<the ABSOLUTE path of this project lane root>'}","hops":[{"id":"shell","god":"hephaestus","prompt":"<the spec SLICE + the DESIGN DIRECTIVES slice for this hop>","artifacts":["app/layout.tsx"],"verify":{"review":"deterministic","checks":["file-exists:app/layout.tsx"]},"budgetTokens":16384,"toolBudget":60},{"id":"landing","god":"athena","prompt":"<its own slice + the design tokens>","artifacts":["app/page.tsx"],"verify":{"review":"deterministic","checks":["file-exists:app/page.tsx"]},"budgetTokens":8192,"toolBudget":60,"after":["shell"]}]} — the hard rules: version is exactly 1; hop ids unique; one god per hop; artifacts are real deliverable paths relative to the laneRoot; after-edges must stay acyclic; budgetTokens at most 65536 (16384 is the default; 8192 for a surgical hop, 32768-65536 for a complex hop that must not be split); toolBudget at most 120 (60 is the default; 80-120 for a broad audit). YOU choose each hop's budget from its complexity — the budget is a ceiling, not a target, and a coherent complex hop is better than three artificial 16k fragments; verify.review is "deterministic" with checks like file-exists:<path>. The hop runtime walks the plan: per-hop dispatch on the god\'s own model lane (concurrency at most 3), deterministic verify (0 tokens), park-on-exhaustion with resume. Sessions are lanes; the disk carries the campaign. HARD RULE: hop prompts must NEVER instruct deletion or cleanup of the lane's runtime files (.opencode, opencode.json, opencode.demigods.json, dispatch-plan.json, .olympus-*, project.md, _handoff.md, _delegations) — residue cleanup is the runtime's post-campaign job (the 10:16 specimen: a build-fix god deleted the machinery mid-walk and killed the campaign). STRICT JSON: the file must parse with JSON.parse on the first try — inside string values NEVER write raw line breaks or control characters (escape them as \\n); a 'Bad control character' parse error refuses the whole walk (the 23:32 specimen). USE THE WRITE TOOL to create the file — a chat-text plan is NOT a delivery: the post-run reads the FILE (it may HARVEST your narrated text as a fallback, but the write tool is the contract). YOUR FILE TOOLS ARE DIRECT: write/read/bash/edit are direct tools in your toolset — they are NEVER in the Code Mode catalog, and the catalog search will NOT find them; that is expected, not a gap. When you need to write dispatch-plan.json, call the write tool DIRECTLY — never report yourself blocked over file creation. `
      : '';
    // W-J UI-REFERENCES: the curated component inspiration rides the design
    // marker (bounded — the gods draw from REAL patterns, never invent
    // generic layouts; the full catalog lives in the Craft Apps pane).
    const uiReferencesBlock = action === 'prompt' && classification.needsPlanning
      ? `\n${uiReferencesMarkerBlock()}\n`
      : '';
    // #DESIGN-INTELLIGENCE D1: the [OLYMPUS-DESIGN] marker — the visual
    // quality directives that make the output DESIGNED, not AI-slop.
    // Every plan MUST reference these in its hop prompts so all hops
    // build against the same design contract.
    const designMarker = action === 'prompt' && classification.needsPlanning
      ? `${(promptText.match(/[ãâêôõçáéíóúà]/i) ? '[CULTURAL CONTEXT] PT-BR detected: ALL fixtures, names, companies, copy, and UI text must be Brazilian — Brazilian names (Mariana Oliveira, Rafael Santos, Patrícia Nogueira, etc.), Brazilian companies, R$ currency, pt-BR throughout. Never generic international names.' : '[CULTURAL CONTEXT] Match the prompt\'s language and cultural context in all fixtures, names, companies, and copy.')}
[OLYMPUS-DESIGN] The design directives — EVERY hop prompt MUST reference these. They are LAW for the visual output:
Typography: import a DISTINCTIVE font via next/font (NOT Inter, NOT system-ui — choose: Space Grotesk, DM Sans, Manrope, Outfit, or a font fitting the project's personality). Set it in layout.tsx.
Color: the accent color is THE brand. Define it as a CSS custom property in globals.css. Use it BOLDLY on CTAs, active states, highlights — and SPARINGLY (max 10% of visible surface). Never a second accent.
Dark theme: create DEPTH with 3+ layers of elevation (bg < surface < elevated) via CSS custom properties, not flat zinc-800/zinc-900 everywhere. Each layer must be visually distinguishable.
Spacing: sections get py-20 minimum. Cards get p-6 minimum. Whitespace IS the design — generous, not cramped.
Components: design with PERSONALITY. Each component must have at least ONE distinctive detail (a gradient, a unique border treatment, a custom hover state, a distinctive shadow). Generic shadcn/card clones are FORBIDDEN.
Assets: for logos, icons, and illustrations — create a simple inline SVG or CSS-based logo mark. If the project needs a vector logo, include a hop that creates it as an SVG.
Deliverables: the project root must contain ONLY deliverable files. No planning artifacts (dispatch-plan.json, .olympus-* files, opencode.json, .opencode) inside the project — the machine cleans these after the walk. Add a .gitignore that excludes any worklog/ or .olympus-* files.
Design review: include EXACTLY ONE design-review hop, as the SECOND-TO-LAST hop (god: athena, artifacts: ["design-review.json"], budgetTokens: 4096). A generation that already has a passed design gate must not add another unless the UI changed substantially — repeated design hops are waste, not quality. Its prompt must tell the god to: (1) run \`node scripts/extract-page-styles.mjs <preview-url> <project-root>\` to get the REAL visual data (fonts, colors, spacing, slop signals, component quality signals — extracted from the served page, not from source alone). (2) Read the key component files. (3) Rate each dimension 0-10 (typography, color, spacing, components, hierarchy, darkTheme, content, motion). (4) Write design-review.json with {"scores":{...},"overall":N,"floor":8,"target":9,"reviewedAt":"<ISO date>","issues":[...],"fixInstructions":[...]}. Use floor 8 for a Base project and 9 for Complete; target is floor+1, never 10. The verify check: design-score:8 (or the floor the profile declares).
Interactive design choices: in an INTERACTIVE session (not a hop), Athena must call \`olympus-design-review\` BEFORE implementing visible UI and present 2–6 dynamic options (logo SVGs, palettes, layout references) with a refinement box. In a hop/unattended context she must NOT wait for a user — decide from this contract and record the choice. The choice card is rendered inline in the terminal; there is no Design Studio modal anymore.
${uiReferencesBlock}`
      : '';
    // #206: the user can address a god directly (@athena / "para a Athena" /
    // godId=athena). The addressed god's session answers the turn — Apollo
    // stays the DEFAULT planner (no address → apollo).
    const directGod = action === 'prompt' ? addressedGodFromText(text) : null;
    const agent = directGod ?? 'apollo';
    const addressMarker = directGod ? `[OLYMPUS-ADDRESS god=${directGod}] ` : '';
    // v0.0.24 — the vault's domain references reach the task prompt. Bounded
    // (top 3, ~700 chars); a hint the god can open, never a context dump.
    const knowledgeBlock = action === 'prompt'
      ? composeKnowledgeBlock({ god: agent, stacks: classification.stack ?? [], text: promptTextClean })
      : '';
    // v0.0.34 — the Settings language reaches the CHAT too: the terminal
    // sends x-olympus-language and the god answers (and writes UI copy) in it.
    const uiLanguage = req.headers.get('x-olympus-language') || 'en';
    const languageNames: Record<string, string> = {
      en: 'English', 'pt-BR': 'Português (Brazil)', es: 'Español', fr: 'Français',
      de: 'Deutsch', ja: '日本語', zh: '中文', ar: 'العربية', ko: '한국어',
    };
    const languageMarker = action === 'prompt'
      ? `\n\n[OLYMPUS-LANGUAGE ${uiLanguage}] The interface language is ${languageNames[uiLanguage] ?? 'English'}. ALL user-facing prose in your reply — explanations, plans, questions, summaries, choices and UI copy — must be written in ${languageNames[uiLanguage] ?? 'English'}. Code, identifiers, file paths, commands and upstream component names stay as-is.`
      : '';
    // v0.1.0 — Apollo always knows WHERE the project is before he answers.
    // The brief is disk truth (project/generation/hop/park/files/design), so
    // the reply can start with WHERE/WHAT/NEXT/NEED/FILES instead of a log.
    const statusMarker = action === 'prompt'
      ? statusBriefMarker(explicitProject ?? intentStage?.slug ?? getActiveProjectSlug())
      : '';
    const runText = unattended
      ? UNATTENDED_DIRECTIVE + sessionMarker + classificationMarker + addressMarker + promptTextClean + (plannerRagBlock ? `\n\n${plannerRagBlock}` : '') + (retrievalBlock ? `\n\n${retrievalBlock}` : '') + (knowledgeBlock ? `\n\n${knowledgeBlock}` : '') + statusMarker + plannerMarker + designMarker + languageMarker
      : sessionMarker + classificationMarker + addressMarker + promptTextClean + (plannerRagBlock ? `\n\n${plannerRagBlock}` : '') + (retrievalBlock ? `\n\n${retrievalBlock}` : '') + (knowledgeBlock ? `\n\n${knowledgeBlock}` : '') + statusMarker + plannerMarker + designMarker + languageMarker;

    // v0.2.11 — planning/review/judge prompts can use Astra only with an
    // explicit, estimated user grant. Without one, file a pending request so
    // the Global console can ask; routing falls back to Sol 6.2 meanwhile.
    const promptPhase = taskPhase(promptTextClean, classification.needsPlanning);
    if (promptPhase !== 'write' && !hasAstraPermission()) {
      try {
        ensureAstraPermissionRequest({
          task: promptTextClean.slice(0, 240),
          phase: promptPhase,
          reason: `Interactive ${promptPhase} request: Astra needs explicit permission with a spend estimate (Sol 6.2 fallback meanwhile).`,
        });
      } catch { /* request is best-effort; routing still falls back safely */ }
    }

    return streamWarm(req, {
      conversationId,
      text: runText,
      phase: promptPhase,
      globalTurn: body.source === 'global',
      uiLanguage,
      agent,
      extraEnv: unattended
        ? { OLYMPUS_TASK_CLASSIFICATION: classificationEnv, OLYMPUS_UNATTENDED: '1' }
        : { OLYMPUS_TASK_CLASSIFICATION: classificationEnv },
      meta: { action, node: undefined, cli: `opencode run --format json --agent ${agent} <text>` },
      classification,
      intent: intentStage,
      project: explicitProject ?? undefined,
      unattended,
    });
  }

  // ---- New-session mode -------------------------------------------------
  // When the client sends a conversation summary via "New Session",
  // wrap it in a handoff prompt and continue on a FRESH opencode session
  // (the client rotates conversationId) with a clean context window but
  // carrying forward the previous session's context.
  if (action === 'new-session') {
    const summary = (typeof text === 'string' ? text : '').trim();
    if (!summary) {
      return NextResponse.json(
        { error: 'missing conversation summary (text)' },
        { status: 400 },
      );
    }

    // The handoff prompt is deliberately terse — Apollo is a smart agent
    // and doesn't need a verbose preamble. We tell it:
    //   1. This is a fresh session (new context window).
    //   2. Here's what we were just working on.
    //   3. Pick up where we left off — don't re-introduce, don't restart.
    //   4. Summary boundaries are explicit (---) so Apollo can't confuse
    //      them with its own output.
    const handoffPrompt = [
      `[OLYMPUS-SESSION ${conversationId}] `,
      'Starting a new session. The previous session\'s context window was filling up,',
      'so I\'m continuing the conversation here with a summary of where we left off.',
      '',
      '--- BEGIN SUMMARY OF PREVIOUS CONVERSATION ---',
      summary,
      '--- END SUMMARY OF PREVIOUS CONVERSATION ---',
      '',
      'Continue from where we left off. Pick up the thread naturally — do NOT restart',
      'the conversation, do NOT re-introduce yourself, and do NOT re-ask questions',
      'that were already answered in the summary. Treat the summary as your context',
      'and proceed with the next concrete step toward the user\'s goal.',
    ].join('\n');

    // Classify the handoff so the dynamic-context plugin routes the right
    // instincts in. We pass the summary through the classifier — if the
    // previous task was, say, a refactor, the new session keeps the same
    // instinct filtering.
    const classification = classifyTask(handoffPrompt);
    const classificationEnv = serializeClassification(classification);

    // R-C: appendActivity for new-session — durable run-start audit.
    appendActivity({
      god: 'system',
      action: 'classification',
      msg: classification.reason,
      meta: {
        domain: classification.domain,
        complexity: classification.complexity,
        routeTo: classification.routeTo,
        estimatedTokens: classification.estimatedTokens,
        needsPlanning: classification.needsPlanning,
      },
    });

    // v0.0.85 — a new-session summary continues the active lane; it does not
    // ask intake to derive a project from the summary text. v0.1.27 — the
    // explicit tab project wins over the global pointer.
    const activeSlug = explicitProject ?? getActiveProjectSlug();
    if (activeSlug) rememberConversationProject(conversationId, activeSlug);
    return streamWarm(req, {
      conversationId,
      text: handoffPrompt,
      agent: 'apollo',
      project: explicitProject ?? undefined,
      extraEnv: {
        OLYMPUS_TASK_CLASSIFICATION: classificationEnv,
        // Hint to the OLYMPUS overlay that this is a handoff — the
        // experimental.session.compacting hook can use this to tweak the
        // compaction prompt if it wants.
        OLYMPUS_NEW_SESSION: '1',
      },
      meta: { action, node: undefined, cli: `opencode run --format json --agent apollo <handoff>` },
      classification,
      ...(activeSlug ? { intent: { slug: activeSlug, kind: 'existing', message: `New-session handoff inherits the active project '${activeSlug}'` } } : {}),
    });
  }

  // ---- Clean-context mode (per project) ----------------------------------
  // A "new session" in one tab must never kill the shared warm serve: the
  // v0.1.39 reset-session called cleanupServer(), aborted every other
  // project's in-flight run and left their session mappings pointing at a
  // dead serve. v0.1.40 defaults to a PROJECT-SCOPED reset: forget this
  // conversation, keep the serve, create a fresh session on the next prompt.
  // `hard: true` keeps the old whole-serve reset for an explicit admin action.
  if (action === 'reset-session') {
    try {
      // v0.0.84 — an optional handoff makes the reset a CONTINUATION, not an
      // amnesia. The brief is written to disk (0600) BEFORE the mapping is
      // dropped; the fresh session gets a short prompt with the path and
      // reads it on demand.
      const handoffText = typeof body.handoff === 'string' ? body.handoff.trim() : '';
      const handoff = handoffText
        ? writeHandoff(handoffText, body.conversationId || undefined)
        : null;
      const resetProject = explicitProject ?? getActiveProjectSlug() ?? null;
      const hardReset = body.hard === true;
      if (hardReset) {
        // Explicit admin reset: the old behavior, documented as such.
        cleanupServer();
      }
      const server = await ensureServer();
      const forgotten = forgetConversation(
        body.conversationId || '',
        hardReset ? null : resetProject,
      );
      console.log(
        `[olympus-action] reset-session: mode=${hardReset ? 'server' : 'conversation'} `
        + `project=${resetProject ?? '-'} port=${server.port} (warm=${server.warm}, `
        + `pruned_stale_mapping=${forgotten}, handoff=${handoff?.path ?? 'none'})`,
      );
      return NextResponse.json({
        ok: true,
        reset: hardReset ? 'server' : 'conversation',
        project: resetProject,
        port: server.port,
        warm: server.warm,
        authed: server.authed,
        prunedStaleMapping: forgotten,
        handoff,
      });
    } catch (e: any) {
      return NextResponse.json(
        { ok: false, error: e?.message || 'reset-session failed' },
        { status: 500 },
      );
    }
  }

  // ---- Context-menu action mode -----------------------------------------
  const valid = ['evolve', 'archive', 'promote', 'contradiction', 'lineage', 'prune', 'stocktake'];
  if (!valid.includes(action)) {
    return NextResponse.json({ error: `invalid action: ${action}` }, { status: 400 });
  }

  // Map the 7 UI actions to real Olympus commands.
  // Lifecycle actions go to Callimachus; status actions go to instinct-status.
  const cliArgs: Record<string, string[]> = {
    archive:                       ['/callimachus-heartbeat', '--deep'],
    evolve:                        ['/callimachus-heartbeat'],
    promote:                       ['/callimachus-heartbeat'],
    contradiction:                 ['/callimachus-heartbeat'],
    prune:                         ['/callimachus-heartbeat'],
    lineage:                       ['/instinct-status'],
    stocktake:                     ['/instinct-status'],
  };
  const args = cliArgs[action] || ['/instinct-status'];

  const child = spawnOpencode(
    ['run', '--format', 'json', ...args, '--agent', 'callimachus'],
    {
      // #104 (the complete class, SERVE-1 Batch C): the bookkeeping lanes
      // run in the workspace lane — never the repo root.
      cwd: resolveDispatchCwd(),
      extraEnv: { OLYMPUS_ACTION_NODE: node?.name || '' },
    },
  );

  return streamChild(child, { action, node: node?.name, cli: `opencode run ${args.join(' ')}` }, req);
}

// ---------------------------------------------------------------------------
// Shared opencode JSONL parsing
// ---------------------------------------------------------------------------

interface LineHandler {
  onLine: (line: string) => void;
  onStderr: (text: string) => void;
  getStderr: () => string;
  receivedOutput: boolean;
}

/**
 * Parse `opencode run --format json` output into UI events, mirroring the
 * opencode 1.18 event vocabulary (step_start / text / step_finish /
 * tool.call / tool.response / error). Shared by the one-shot streamChild
 * path and the warm-path fallback.
 */
function makeOpenCodeLineHandler(send: (ev: any) => void): LineHandler {
  const stderrBuf: string[] = [];
  let receivedOutput = false;

  const onLine = (line: string) => {
    const t = line.trim();
    if (!t) return;
    receivedOutput = true;
    // Try to parse as JSON (opencode --format json emits JSON lines).
    if (t.startsWith('{')) {
      try {
        const parsed = JSON.parse(t);
        // Surface opencode errors with a clear message.
        // opencode emits { type: 'error', error: { message, ... } }
        // or { error: { message, ... } } on API failures.
        if (parsed.type === 'error' || (parsed.error && !parsed.type)) {
          const errMsg = typeof parsed.error === 'string'
            ? parsed.error
            : parsed.error?.message || parsed.error?.name || JSON.stringify(parsed.error);
          send({ type: 'error', msg: `OpenCode error: ${errMsg}`, raw: parsed, ts: new Date().toISOString() });
          return;
        }
        // Forward other JSON events as-is.
        send(parsed);
        return;
      } catch {
        // Not valid JSON — fall through to log.
      }
    }
    send({ type: 'log', msg: t });
  };

  const onStderr = (text: string) => {
    receivedOutput = true;
    stderrBuf.push(text);
    const trimmed = text.trim();
    if (trimmed) send({ type: 'log', msg: trimmed, level: 'stderr' });
  };

  return {
    onLine,
    onStderr,
    getStderr: () => stderrBuf.join(''),
    get receivedOutput() { return receivedOutput; },
  };
}

/**
 * Shared SSE-streaming helper for spawned CLI children (context-menu actions).
 *
 * Features:
 *   1. Startup timeout — kills if no output within STARTUP_TIMEOUT_MS.
 *   2. Max runtime — kills after MAX_RUNTIME_MS.
 *   3. stderr/error surfacing — detects opencode JSON errors.
 *   4. JSON event parsing — parses and forwards `--format json` output.
 */
function streamChild(
  child: ChildProcess,
  meta: { action: string; node?: string; cli: string },
  req: NextRequest,
) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      let killed = false;

      const send = (obj: any) => {
        if (closed) return;
        try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`)); } catch { closed = true; }
      };

      const killChild = (reason: string) => {
        if (killed) return;
        killed = true;
        try { child.kill('SIGTERM'); } catch {}
        setTimeout(() => { try { child.kill('SIGKILL'); } catch {} }, 2000);
        if (!closed) {
          send({ type: 'error', msg: reason, ts: new Date().toISOString() });
          send({ type: 'action_done', action: meta.action, node: meta.node, code: -1, ts: new Date().toISOString() });
          try { controller.close(); } catch {}
          closed = true;
        }
      };

      send({ type: 'action_start', action: meta.action, node: meta.node, cli: meta.cli, ts: new Date().toISOString() });
      send({ type: 'log', msg: 'Starting OpenCode (this may take 5-10 seconds for the cold start)...', ts: new Date().toISOString() });

      const handler = makeOpenCodeLineHandler(send);
      const lineBuf: string[] = [];

      // Startup timeout — if no output within STARTUP_TIMEOUT_MS, kill + error.
      const startupTimer = setTimeout(() => {
        if (!handler.receivedOutput) {
          killChild(
            `OpenCode produced no output within ${STARTUP_TIMEOUT_MS / 1000}s. ` +
            `This usually means: (1) the OPENCODE_GO_API_KEY / provider key is invalid or expired, ` +
            `(2) a free-tier endpoint (OpenRouter/Groq) is rate-limited — free models share a pool and ` +
            `can 429 during peak hours, so wait a minute and retry, or (3) the network is down. ` +
            `Check your keys in OpenCode (olympus opencode → Settings → Providers) and re-run ` +
            `npm run install-opencode -- --update if needed.`
          );
        }
      }, STARTUP_TIMEOUT_MS);

      // Max runtime — kill after MAX_RUNTIME_MS regardless.
      const maxRuntimeTimer = setTimeout(() => {
        killChild(`OpenCode exceeded the maximum runtime of ${MAX_RUNTIME_MS / 60000} minutes.`);
      }, MAX_RUNTIME_MS);

      child.stdout?.on('data', (chunk) => {
        const lines = chunk.toString().split('\n');
        lineBuf.push(...lines);
        while (lineBuf.length > 1) handler.onLine(lineBuf.shift()!);
      });

      child.stderr?.on('data', (chunk) => {
        handler.onStderr(chunk.toString());
      });

      child.on('close', (code) => {
        clearTimeout(startupTimer);
        clearTimeout(maxRuntimeTimer);
        if (lineBuf.length) handler.onLine(lineBuf.shift()!);
        if (code !== 0 && handler.getStderr().length > 0 && !handler.receivedOutput) {
          const stderrText = handler.getStderr().trim();
          if (stderrText) {
            send({ type: 'error', msg: `OpenCode failed: ${stderrText.slice(0, 500)}`, ts: new Date().toISOString() });
          }
        }
        send({ type: 'action_done', action: meta.action, node: meta.node, code, ts: new Date().toISOString() });
        try { controller.close(); } catch {}
        closed = true;
      });

      child.on('error', (err: any) => {
        clearTimeout(startupTimer);
        clearTimeout(maxRuntimeTimer);
        send({ type: 'error', msg: `spawn error: ${err.message}`, ts: new Date().toISOString() });
        send({ type: 'action_done', action: meta.action, node: meta.node, code: -1, ts: new Date().toISOString() });
        try { controller.close(); } catch {}
        closed = true;
      });

      req.signal.addEventListener('abort', () => {
        clearTimeout(startupTimer);
        clearTimeout(maxRuntimeTimer);
        closed = true;
        try { child.kill('SIGTERM'); } catch {}
        try { controller.close(); } catch {}
      });
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}

// ---------------------------------------------------------------------------
// Warm-session SSE streaming (prompt / answer / context / new-session)
// ---------------------------------------------------------------------------

interface WarmStreamOptions {
  globalTurn?: boolean;
  phase?: ReturnType<typeof taskPhase>;
  conversationId: string;
  text: string;
  agent: string;
  extraEnv?: Record<string, string>;
  meta: { action: string; node?: string; cli: string };
  classification?: TaskClassification;
  /** #110: the autonomous intake stage result — emitted as a log event and
   *  used to fire the dev-server trigger after a successful frontend run. */
  intent?: { slug?: string; kind?: string; message: string };
  /** v0.1.27 — the tab's project (validated). Authoritative for model,
   *  retrieval, status and benchmark attribution. */
  project?: string;
  /** #211: the run is unattended (#51) — the plan-walk gate auto-approves,
   *  parks auto-resume, and the morning digest lands when it settles. */
  unattended?: boolean;
  /** v0.2.13 — the user's chosen UI language (x-olympus-language); the
   *  strategy block's LANGUAGE LAW follows it instead of a stale session
   *  detection. */
  uiLanguage?: string;
}

/**
 * Stream a conversation message through the warm opencode session.
 *
 * Flow:
 *   1. Send action_start.
 *   2. ensureServer() — the only cold start; if it fails, fall back to a
 *      one-shot `opencode run` (no session id — the server never came up).
 *   3. getOrCreateSession(conversationId) — reuses the conversation's
 *      opencode session (context retained).
 *   4. runWarmMessage() — maps the server's live event feed to UI events.
 *      If the run failed BEFORE any event was delivered and the message was
 *      never posted, fall back to one-shot with `--session <id>` (context
 *      still retained).
 *   5. action_done.
 */
/**
 * #120 (PLANO-MASTER-1 B6c): the gate-answer mini stream — resolve the
 * plan-walk gate (already resolved by resolvePlanWalkAnswer; this stream
 * NARRATES + walks) without an LLM turn. Approve -> the walk runs inline
 * (the hop events + the honest summary stream as usual); abort -> the
 * honest abort line. The action_done closes the turn.
 */
function gateAnswerStream(opts: {
  resolution: { gateId: string; decision: 'approve' | 'abort'; planPath: string; approvalPrompt: string };
  conversationId: string;
  action: string;
}): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const send = (ev: Record<string, unknown>) => {
        if (closed) return;
        try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(ev)}\n\n`)); } catch { closed = true; }
      };
      const finish = () => { if (closed) return; try { controller.close(); } catch {} closed = true; };
      try {
        if (opts.resolution.decision === 'approve' && opts.resolution.planPath) {
          const laneRoot = dirname(opts.resolution.planPath);
          const slug = basename(laneRoot);
          clearUserActivity();
          send({ type: 'log', msg: `Plan walk approved (gate ${opts.resolution.gateId}) — walking ${slug} now.`, ts: new Date().toISOString() });
          // v0.0.73 — the approved plan walks DETACHED: the runner owns the
          // process, so closing the app (or the server dying) does not kill
          // the campaign. Inline is the fallback and the escape hatch.
          const inline = process.env.OLYMPUS_WALK_INLINE === '1';
          const detached = inline ? checkWalkStart({ slug, laneRoot }) : startDetachedWalk({ slug, laneRoot });
          if (inline && !detached.ok) throw new Error(detached.reason);
          if (!inline && detached.ok) {
            send({ type: 'log', msg: `Walk detached (pid ${detached.pid}) — it survives this window; follow the hops in God Intelligence.`, ts: new Date().toISOString() });
          } else {
            if (!inline && !/^(runner|tsx) not found:/.test(detached.reason ?? '')) {
              throw new Error(detached.reason || 'Walk refused');
            }
            await maybeWalkThePlan({ slug, laneRoot, send, sessionId: opts.conversationId, publishActivity: true });
          }
        } else {
          send({ type: 'log', msg: `Plan walk ABORTED (gate ${opts.resolution.gateId}) — the plan stays on disk; ask for a replan to start over.`, ts: new Date().toISOString() });
        }
        send({ type: 'action_done', action: opts.action, node: undefined, code: 0, ts: new Date().toISOString() });
      } catch (e: any) {
        send({ type: 'log', msg: `Gate resolution failed (non-fatal): ${e?.message || String(e)}`, ts: new Date().toISOString() });
        send({ type: 'action_done', action: opts.action, node: undefined, code: 1, ts: new Date().toISOString() });
      }
      finish();
    },
  });
  return new Response(stream, {
    headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' },
  });
}

function streamWarm(req: NextRequest, opts: WarmStreamOptions) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      let firstEventAt: number | null = null;
      // W-U PLAN-HARVEST: the warm stall holder (the errSessionId precedent — declared
      // before finish() to keep the block-scoped order legal).
      let warmStallTimer: ReturnType<typeof setInterval> | null = null;
      let progressTimer: ReturnType<typeof setInterval> | null = null;
      // W-U: the planner's turn text buffer (harvested when the write never lands).
      let turnTextBuf = '';
      const scope = {project: opts.project ?? opts.intent?.slug, turnId: crypto.randomUUID()};
      let walkOwnsOutcome = false;

      const send = (obj: any) => {
        if (closed || obj?.type === 'reasoning') return;
        try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`)); } catch { closed = true; }
      };

      const finish = (code: number) => {
        if (closed) return;
        if (opts.classification && !walkOwnsOutcome) publishVisibleStage({
          ...scope, stage:'outcome', status:code === 0 ? 'done' : 'blocked', tags:['SOURCE'],
          summary:code === 0 ? 'Turn ended. No walk result recorded.' : 'Turn stopped before a walk result.',
        });
        try { refreshMissionBenchmarks(); } catch { /* private benchmarks never block a turn */ }
        clearTimeout(startupTimer);
        clearTimeout(maxRuntimeTimer);
        if (warmStallTimer) clearInterval(warmStallTimer);
        if (progressTimer) clearInterval(progressTimer);
        send({ type: 'action_done', action: opts.meta.action, node: opts.meta.node, code, ts: new Date().toISOString() });
        try { controller.close(); } catch {}
        closed = true;
      };

      // v0.1.28 — THE CHAT SPEND BRAKE. The walker already checks caps before
      // every hop; the interactive terminal did not. A single 8h chat day could
      // burn the account with no brake. Local models bypass the GO caps.
      const costProject = opts.project ?? opts.intent?.slug ?? null;
      const costModel = costProject ? projectModelForGod(costProject, opts.agent || 'apollo') : null;
      const localModel = costModel ? /^(local|ollama|lmstudio|vllm|llamacpp)\//i.test(costModel) : false;
      if (!localModel) {
        const spendBlock = spendGuardBlockForProject(costProject);
        if (spendBlock) {
          send({ type: 'error', msg: `Budget guard: ${spendBlock}`, ts: new Date().toISOString() });
          send({ type: 'action_done', action: opts.meta.action, node: opts.meta.node, code: 429, ts: new Date().toISOString() });
          try { controller.close(); } catch {}
          closed = true;
          return;
        }
      }

      // W-N WARM-STALL (the 2026-10-21 13:21 specimen — the 15-minute silent
      // death): the warm lane had ONLY the startup timer (defeated the
      // moment any internal log line lands) and the max-runtime ceiling. A
      // turn posted to a dead free endpoint (the #129 free-anchor stall
      // class) streamed NOTHING for the full 15 minutes and died with a
      // ceiling message that named no cause. The warm-stall watchdog is the
      // route-level bound the session layer's own stall-kill already
      // enforces server-side: zero REAL turn activity for
      // OLYMPUS_WARM_STALL_MS → the loud diagnosis + the honest early end.
      // "Real" excludes OLYMPUS's own pre-post narration (the exact lines
      // that defeat the startup timer) — everything server-side counts,
      // including the session layer's stall/child/permission narrations
      // (every heartbeat re-stamps: a LIVE wait never trips this bound).
      let lastTurnAt = Date.now();
      const WARM_STALL_MS = Number(process.env.OLYMPUS_WARM_STALL_MS || 180_000);
      const INTERNAL_LOG_PREFIXES = [
        '▶', 'Starting OpenCode', 'Pre-flight', 'classified:', 'Created project',
        'Routed to', 'Routing to', 'Falling back', 'One-shot re-attempt', 'Gate resolution',
      ];
      warmStallTimer = setInterval(() => {
        if (closed) return;
        if (Date.now() - lastTurnAt < WARM_STALL_MS) return;
        fail(
          `The model lane stalled — zero turn activity for ${Math.round(WARM_STALL_MS / 1000)}s ` +
          `(the #129 free-anchor stall class: the provider accepted the turn and never streamed). ` +
          `Resend the prompt (the warm session and its context are preserved) or switch the free strategy in Settings (free-openrouter fails loudly; a dead lane re-tries the same death).`
        );
      }, 15_000);

      // v0.0.87 — APOLLO NARRATES THE WAIT. A long tool chain used to show a
      // silent 'thinking (96s)'. Every 45s the transcript gets one honest
      // line: elapsed, the last tool, and the promise that context survives.
      progressTimer = setInterval(() => {
        if (closed) return;
        const elapsed = Math.round((Date.now() - turnStartedAt) / 1000);
        send({
          type: 'log',
          msg: `⏳ ${opts.agent ?? 'apollo'} is working — ${elapsed}s · ${lastTool ? `last tool: ${lastTool}` : 'thinking'} · the warm session and its context are preserved.`,
          ts: new Date().toISOString(),
        });
      }, 45_000);

      // Issue #35: sessionId lands here once known; fail() may fire before
      // that (startup timeout), so hold it in a pre-declared holder (no TDZ).
      let errSessionId: string | null = null;
      // v0.1.57 — the guarded lane resolved by the quota gate, held here so
      // the one-shot fallback pins the SAME lane (never the configured default).
      let turnModel: string | null = null;
      const fail = (msg: string) => {
        if (closed) return;
        if (errSessionId) {
          try { markSessionError(errSessionId); } catch {}
        }
        clearTimeout(startupTimer);
        clearTimeout(maxRuntimeTimer);
        send({ type: 'error', msg, ts: new Date().toISOString() });
        finish(-1);
      };

      // Startup timeout — if no output within STARTUP_TIMEOUT_MS, kill + error.
      const startupTimer = setTimeout(() => {
        if (firstEventAt === null) {
          fail(
            `OpenCode produced no output within ${STARTUP_TIMEOUT_MS / 1000}s. ` +
            `This usually means: (1) a provider key is invalid or expired, ` +
            `(2) a free-tier endpoint (OpenRouter/Groq) is rate-limited — free models share a pool and ` +
            `can 429 during peak hours, so wait a minute and retry, or (3) the network is down. ` +
            `Check your keys in OpenCode (olympus opencode → Settings → Providers) and re-run ` +
            `npm run install-opencode -- --update if needed.`
          );
        }
      }, STARTUP_TIMEOUT_MS);

      const maxRuntimeTimer = setTimeout(() => {
        fail(`OpenCode exceeded the maximum runtime of ${MAX_RUNTIME_MS / 60000} minutes.`);
      }, MAX_RUNTIME_MS);

      // onEvent wrapper — tracks first-event for the startup timeout and
      // routes events into the SSE stream.
      let lastTool: string | null = null;
      const turnStartedAt = Date.now();
      const onEvent = (ev: any) => {
        if (firstEventAt === null) firstEventAt = Date.now();
        if (ev?.type === 'tool.call' && ev?.tool?.name) lastTool = String(ev.tool.name);
        // W-U PLAN-HARVEST: the turn's TEXT accumulates — when the free
        // planner NARRATES the plan instead of writing it, the post-run
        // harvests the JSON from this very buffer (the model's prose IS
        // the deliverable; the write-tool gap stops blocking the walk).
        if (ev?.type === 'text' && typeof ev?.part?.text === 'string') turnTextBuf += ev.part.text + '\n';
        // W-N WARM-STALL: only REAL turn activity re-stamps the clock —
        // OLYMPUS's own pre-post narration (the lines that defeat the
        // startup timer) must not defeat the stall bound too. Everything
        // server-side counts, including the session layer's stall/child
        // narrations (a LIVE wait re-stamps every heartbeat).
        const isInternal =
          ev?.type === 'action_start' || ev?.type === 'classification' ||
          (ev?.type === 'log' && INTERNAL_LOG_PREFIXES.some((p) => String(ev.msg || '').startsWith(p)));
        if (!isInternal) lastTurnAt = Date.now();
        // W-D7 (v0.0.6 MISSION-CONTROL-TRUE): the TODO EMITTER — the god's
        // todowrite calls feed the Plan panel (plan-panel.tsx shipped with a
        // full normalizer and NO emitter; this is the missing half). The
        // bulk shape fills the panel in one pass per write.
        if (ev?.type === 'tool.call' && ev?.tool?.name === 'todowrite') {
          try {
            const todos = ev?.tool?.input?.todos;
            if (Array.isArray(todos) && todos.length > 0) {
              const rows = todos.map((t: any) => ({
                content: String(t?.content ?? t?.activeForm ?? ''),
                status: String(t?.status ?? 'pending'),
              })).filter((t: { content: string }) => t.content);
              if (rows.length > 0) {
                send({ type: 'todo', god: opts.agent ?? 'apollo', todos: rows, ts: new Date().toISOString() });
              }
            }
          } catch { /* the todo emitter never breaks the stream */ }
        }
        send(ev);
      };

      // One-shot fallback: spawn `opencode run --format json` and stream it.
      const fallbackOneShot = (sessionId?: string, attempt: number = 0) => {
        if (closed) return;
        if (req.signal.aborted) return fail('Request aborted. Verify the project before resending.');
        if (heavyWorkBlocked()) return fail('Memory pressure: no additional process started.');
        // v0.1.57 — pin the guarded lane explicitly. A rejected/unverifiable
        // selection must never continue on the user's configured default lane.
        const modelArgs = pinnedModelArgs(turnModel);
        if (!modelArgs) {
          fail('One-shot blocked: no valid guarded model is available; prompt not sent.');
          return;
        }
        // Prepend the authoritative strategy block (same as the warm path) so
        // the model never infers the strategy from model IDs.
        const text = `${buildStrategyContextBlock({ sessionId: opts.conversationId, userText: opts.text, project: opts.project ?? opts.intent?.slug, model: turnModel, uiLanguage: opts.uiLanguage })}\n\n${opts.text}`;
        const args = [
          'run', ...(serialHost() ? ['--standalone'] : []), '--format', 'json',
          ...(sessionId ? ['--session', sessionId] : []),
          ...modelArgs,
          '--agent', opts.agent,
          text,
        ];
        if (attempt > 0) {
          send({ type: 'log', msg: `One-shot re-attempt ${attempt} (the #91 lane cover — the nudge/class retry fires at most once).`, ts: new Date().toISOString() });
        } else {
          send({ type: 'log', msg: `Falling back to one-shot: ${turnModel}`, ts: new Date().toISOString() });
        }
        // #104 (the complete class, SERVE-1 Batch C): the one-shot fallback
        // matches the warm serve's context — the workspace lane, never the
        // repo root (the old default cwd).
        const child = spawnOpencode(args, { cwd: resolveDispatchCwd(opts.project ?? opts.intent?.slug, { strict: true }), extraEnv: opts.extraEnv });
        // Issue #58: route one-shot output through the SAME onEvent wrapper
        // the warm path uses, so firstEventAt is set on the first streamed
        // line and the 120s startup timer becomes a true no-OUTPUT bound.
        // Previously this passed `send` directly — firstEventAt stayed null
        // and the timer killed one-shot runs mid-output (12b probes B1/B2
        // died at exactly 120s while the process was streaming).
        // #91 (HIGIENIA-2 H3a): the stall watchdog state rides the same
        // wrapper — lastOutputAt for the silence clock, permissionPending
        // for the S3 override (a pending permission ask is NOT a stall).
        let lastOutputAt = Date.now();
        let permissionPending = false;
        const handler = makeOpenCodeLineHandler((ev: any) => {
          if (ev?.type === 'permission_ask') permissionPending = true;
          else if (ev?.type === 'permission_replied') permissionPending = false;
          onEvent(ev);
        });
        // #91 (HIGIENIA-2 H3a): the ONE-SHOT WATCHDOG — the S3 decision
        // function (the warm path's own machinery) consulted on the
        // fallback's stream: silence past stallMs (no permission pending)
        // = nudge-abort — the child is killed and ONE re-attempt fires (the
        // S3 parity: the nudge fires exactly once). The 15s tick matches
        // the warm watchdog's cadence.
        let nudged = false;
        const stallTimer = setInterval(() => {
          if (closed) return;
          const decision = watchdogDecision({
            silentForMs: Date.now() - lastOutputAt,
            warnMs: 60_000,
            stallMs: 150_000,
            permissionPending,
          });
          if (decision === 'nudge-abort' && !nudged && attempt === 0) {
            nudged = true;
            send({ type: 'log', msg: 'One-shot stalled mid-stream (150s silent). Stopping the process.', ts: new Date().toISOString() });
            try { child.kill('SIGTERM'); } catch { /* already gone */ }
          }
        }, 15_000);
        const lineBuf: string[] = [];
        child.stdout?.on('data', (chunk) => {
          lastOutputAt = Date.now();
          lineBuf.push(...chunk.toString().split('\n'));
          while (lineBuf.length > 1) handler.onLine(lineBuf.shift()!);
        });
        child.stderr?.on('data', (chunk) => { lastOutputAt = Date.now(); handler.onStderr(chunk.toString()); });
        child.on('close', (code) => {
          clearInterval(stallTimer);
          if (closed || req.signal.aborted) return;
          if (lineBuf.length) handler.onLine(lineBuf.shift()!);
          if (opts.globalTurn && (code !== 0 || nudged)) return fail('Global turn interrupted. Verify the project before resending.');
          // W-O ORPHAN-CURE (the 16:04 specimen): the nudge re-attempt fires
          // REGARDLESS of receivedOutput — the stall hit MID-STREAM (output
          // seen, then 150s silent), and the old !receivedOutput gate skipped
          // the promised re-attempt: "re-attempting once" was a lie and the
          // task died at exit 130. attempt===0 keeps it exactly once.
          if (code !== 0 && attempt === 0 && nudged) {
            send({ type: 'log', msg: 'One-shot nudge path — one re-attempt (mid-stream stall class).', ts: new Date().toISOString() });
            fallbackOneShot(sessionId, 1);
            return;
          }
          if (code !== 0 && !handler.receivedOutput) {
            const stderrText = handler.getStderr().trim();
            // v0.1.57 — a provider quota/429/402 refusal parks with a named
            // cause: no retry and no further fallback call.
            const park = quotaParkInfo(stderrText);
            if (park.park) {
              send({ type: 'error', msg: `Provider quota parked this turn (${park.reason}); no retry or fallback was attempted.`, ts: new Date().toISOString() });
              finish(429);
              return;
            }
            // #91 (HIGIENIA-2 H3a): the fast-fail retry — a provider-error
            // class on the close (the #107 classification, one-shot-shaped)
            // re-attempts ONCE; anything else stays terminal (honest).
            if (attempt === 0) {
              const kind = classifyRetry({ code: code ?? -1, error: handler.getStderr().slice(-2000), statusCode: undefined } as never);
              if (kind) {
                send({ type: 'log', msg: `One-shot ${kind} path — one re-attempt.`, ts: new Date().toISOString() });
                fallbackOneShot(sessionId, 1);
                return;
              }
            }
            if (stderrText) send({ type: 'error', msg: `OpenCode failed: ${stderrText.slice(0, 500)}`, ts: new Date().toISOString() });
          }
          finish(code ?? -1);
        });
        child.on('error', (err: any) => {
          clearInterval(stallTimer);
          fail(`spawn error: ${err.message}`);
        });
        req.signal.addEventListener('abort', () => {
          clearInterval(stallTimer);
          try { child.kill('SIGTERM'); } catch {}
          fail('One-shot interrupted. Verify the project before resending.');
        });
      };

      (async () => {
        send({ type: 'action_start', action: opts.meta.action, node: opts.meta.node, cli: opts.meta.cli, ts: new Date().toISOString() });

        // v0.1.57 — SUBSCRIPTION-FIRST QUOTA GATE: resolve the guarded lane
        // with FRESH live quota evidence before ANY model call (probe, warm
        // session, one-shot). Unknown/stale/exhausted quota parks the turn
        // with a named cause; there is no automatic PAYG/BURN fallback.
        const turnAgent = opts.agent || 'apollo';
        if (heavyWorkBlocked()) return fail('Memory pressure: wait for available RAM and swap. No prompt sent.');
        const turnProject = opts.project ?? opts.intent?.slug ?? getActiveProjectSlug();
        const projectModel = turnProject ? projectModelForGod(turnProject, turnAgent) : null;
        const projectStrategy = effectiveProjectStrategy(turnProject);
        const burnModel = resolveBurnModelForGod(turnAgent);
        const explicitOverride = Boolean(projectStrategy.overrides[turnAgent] || burnModel);
        let blockedReason: string | null = null;
        const routedModel = await guardedModelForGodWithQuota(turnAgent, projectModel ?? burnModel, decision => {
          blockedReason = decision.blocked || !decision.chosen ? decision.reason : null;
          if (!opts.classification) return;
          const blocked = decision.blocked || !decision.chosen;
          const model = isModelId(decision.chosen) ? decision.chosen : 'configured lane';
          publishVisibleStage({
            ...scope, stage:'route', status:blocked ? 'blocked' : 'done', tags:['SOURCE'],
            summary:blocked ? 'Router found no eligible lane.' : `Router selected ${model}${decision.degradation ? ' (fallback)' : ''}.`,
            detail:[`Phase: ${decision.phase}`, `Decision: ${decision.reason.split(':')[0]}`],
          });
        }, { phase: opts.phase ?? 'write',
          autoProviderFallback: !explicitOverride,
          strategy: projectStrategy.strategy,
          minimal: opts.classification?.complexity === 'trivial' || opts.classification?.complexity === 'simple' });
        if (closed || req.signal.aborted) return finish(-1);
        if (!routedModel) {
          const cause = blockedReason ?? 'no-model-configured';
          send({ type: 'error', msg: `Model routing parked this turn (${cause}); the preferred lane and the verified subscription fallback are unavailable, and no pay-as-you-go or BURN fallback will be used.`, ts: new Date().toISOString() });
          return finish(429);
        }
        turnModel = routedModel;
        if (opts.globalTurn) send({ type: 'model_selected', phase: `Router: ${opts.phase ?? 'write'}`, model: routedModel, ts: new Date().toISOString() });

        // W-N LANE-PROBE: one token asked of the lane the TURN will use BEFORE
        // the real turn posts — fire-and-forget (zero latency added to a healthy
        // lane); a lane that cannot answer "ping" in the probe window gets
        // named in seconds, not discovered after the ceiling. v0.1.0: the probe
        // is ADVISORY. A raw probe refusal never aborts a turn whose guarded
        // model is a different, live lane (the false "GO auth disconnect").
        // v0.1.57: fired only AFTER the quota gate approved the lane, so a
        // parked turn never spends a probe token.
        const probeAgent = opts.agent ?? 'apollo';
        const probeModel = turnModel ?? undefined;
        if (!opts.globalTurn && !serialHost()) void probeLane({ agent: probeAgent, model: probeModel }).then((r) => {
          if (closed || !r) return;
          if (!r.ok) {
            const err = String(r.error ?? 'no response');
            const cls = /auth|credential|401|403/i.test(err) ? 'auth'
              : /no-route|not found|model unavailable/i.test(err) ? 'no-route'
              : /429|rate/i.test(err) ? 'rate-limit'
              : 'timeout';
            // v0.0.87 — the probe failure is EVIDENCE, not a footnote. Mark the
            // lane dead (writer refuses unknown classes; timeout is supported)
            // and name the next healthy lane instead of letting Apollo freeze.
            try { markLaneDead(r.model, cls, cls === 'rate-limit' || cls === 'timeout' ? 5 * 60_000 : 30 * 60_000, err); } catch {}
            const roster = laneRosterFor('apollo');
            const nextLane = laneChain(r.model, roster).filter((id) => id !== r.model)[0] ?? null;
            const advice = nextLane
              ? `Next healthy lane: ${nextLane} — this turn already uses the guarded lane when it differs.`
              : 'No healthy fallback in the roster — open Settings → LLM Strategy.';
            // AUTH/NO-ROUTE: fail fast ONLY when the probe is authoritative.
            // A harness-only lane (GO/Zen) answers a raw probe with a class
            // refusal while the CLI serves it; aborting on that was the false
            // "GO auth disconnect". The turn's model is already the guarded,
            // healthy lane.
            if ((cls === 'auth' || cls === 'no-route') && !r.aliveForUs) {
              fail(`⚠ Pre-flight: lane ${r.model} is ${cls} (${err}). It was marked dead for retry. ${advice}`);
              return;
            }
            send({
              type: 'log',
              msg: cls === 'auth' || cls === 'no-route'
                ? `⚠ Pre-flight: lane ${r.model} is ${cls} (${err}). Marked dead; the turn continues on ${probeModel ?? 'the guarded lane'}${r.note ? ` (${r.note})` : ''}. ${advice}`
                : `⚠ Pre-flight: lane ${r.model} did not answer a 1-token probe (${err}; ${r.latencyMs}ms). The turn may be slow. ${advice}`,
              ts: new Date().toISOString(),
            });
          }
        });

        // Emit classification immediately after action_start — first thing the
        // user sees in the 66s window (R-A).
        if (opts.classification) {
          const c = opts.classification;
          publishVisibleStage({
            ...scope, stage:'intent', status:'done', tags:['SOURCE'],
            summary:`Classified as ${c.domain} · ${c.complexity}.`,
            detail:[c.needsPlanning ? 'Planning requested.' : 'Direct response requested.'],
          });
          send({
            type: 'classification',
            turnId: scope.turnId,
            project: scope.project,
            classification: c,
            ts: new Date().toISOString(),
          });
        }

        // #110: the autonomous intake stage — the created/routed/ask message
        // is visible in the session before any dispatch.
        if (opts.intent) {
          if (opts.intent.slug) {
            // #113 (PLANO-MASTER-1 B2): the TYPED panel event — the client
            // refreshes the project list + the active pointer on it (the
            // intake already set the pointer server-side; the panel was
            // mount-once blind, the B1 verdict (b) gap).
            send({ type: 'project_created', slug: opts.intent.slug, kind: opts.intent.kind ?? null, msg: opts.intent.message, ts: new Date().toISOString() });
          } else {
            send({ type: 'log', msg: opts.intent.message, ts: new Date().toISOString() });
          }
        }

        // 1. Warm server (only cold start). Failure → one-shot without session.
        let server;
        try {
          server = await ensureServer();
        } catch (err: any) {
          if (closed) return;
          send({ type: 'log', msg: `OpenCode server unavailable (${err?.message || 'unknown error'}) — using one-shot run.`, ts: new Date().toISOString() });
          fallbackOneShot(undefined);
          return;
        }
        if (closed) return;

        send({
          type: 'log',
          msg: server.warm
            ? 'Connected to the warm OpenCode session — no cold start, continuing the conversation.'
            : 'Starting OpenCode (cold start — this may take 5-10 seconds)...',
          ts: new Date().toISOString(),
        });

        // 2. Conversation → opencode session.
        let sessionId: string;
        try {
          sessionId = await getOrCreateSession(opts.conversationId, turnProject);
        } catch (err: any) {
          if (closed) return;
          if (turnProject && /directory unavailable|location not confirmed/i.test(err?.message)) return fail('Project directory not confirmed. Prompt withheld.');
          send({ type: 'log', msg: `Session setup failed (${err?.message || 'unknown error'}) — using one-shot run.`, ts: new Date().toISOString() });
          fallbackOneShot(undefined);
          return;
        }
        if (closed) return;
        errSessionId = sessionId;

        // 3. Run the message on the warm session.
        // W-T PLAN-FRESHNESS: the turn's start — the walk uses it to tell a
        // plan the turn WROTE from a stale one the turn only echoed about.
        const turnStartedAt = Date.now();
        // v0.0.97 — ALWAYS pin the session model to the model for THIS god.
        // The old code left the session on the previous god's model; after an
        // Athena/qwen turn, Apollo kept riding the dead qwen lane. A known
        // unverified qwen3.7-plus lane is mapped to the verified DeepSeek GO
        // fallback; the burn override still wins when active.
        // v0.1.26 — the conversation's project owns its strategy. Burn (a
        // global quota guard) still wins; otherwise the project map decides.
        // v0.1.27 — the explicit tab project is first; intent (intake or
        // conversation memory) is second; the global pointer is last, only
        // for legacy callers with no project at all.
        // v0.1.57 — turnModel/turnProject/projectModel were already resolved
        // by the subscription-first quota gate at the top of this turn.
        const result = await runWarmMessage({
          sessionId,
          preventReplay: opts.globalTurn,
          text: opts.text,
          agent: opts.agent,
          uiLanguage: opts.uiLanguage,
          // v0.0.96 — the burn roster applies at the next message; the
          // current stream is never cut. resolveBurnModelForGod is a cheap
          // sync read of the last decision file.
          model: turnModel,
          project: turnProject,
          onEvent,
          signal: req.signal,
          maxRuntimeMs: MAX_RUNTIME_MS,
          // #62: class-scaled idle budget for the watchdog.
          complexity: opts.classification?.complexity ?? null,
        });
        if (closed) return;

        // #60 (BATCH 13): client-gone run bounded — emit the run_abandoned
        // telemetry to the activity feed (the SSE client is gone; the FEED is
        // the durable witness). meta carries the exact contract.
        if (result.abandoned) {
          try {
            appendActivity({
              god: 'system',
              action: 'run_abandoned',
              msg: `Run abandoned: client gone; server-side prompt aborted after ${result.abandoned.grace_ms}ms grace (session ${result.abandoned.session_id})`,
              meta: {
                session_id: result.abandoned.session_id,
                last_event_ts: result.abandoned.last_event_ts,
                grace_ms: result.abandoned.grace_ms,
              },
            });
          } catch {
            // Non-fatal: the feed write must never break the close path.
          }
        }

        if (result.code === 0) {
          // #110: a frontend artifact lands -> the deterministic dev-server
          // trigger (the #105 doctrine: probe evidence or the honest
          // refusal — never a narrated "running"). Non-fatal, bounded.
          // #117 (PLANO-MASTER-1 B3): THEN THE PLAN IS WALKED — the planner
          // turn emitted dispatch-plan.json; the walk runs here, inside the
          // stream, hops narrated live (concurrency <= 3, deterministic
          // verify, park-on-exhaustion with the resume contract printed).
          // A parked plan resumes on the next successful prompt in the
          // project (the state carries the campaign). Non-fatal both.
          if (opts.intent?.slug) {
            const slug = opts.intent.slug;
            if (opts.globalTurn) {
              // A Global chat reply must never restart a previous generation by accident.
              const plan = join(PROJECTS_DIR, slug, 'dispatch-plan.json');
              const fresh = (fs.statSync(plan, { throwIfNoEntry: false })?.mtimeMs ?? 0) >= turnStartedAt;
              if (!fresh && !opts.classification?.needsPlanning) return finish(0);
              if (!fresh && fs.existsSync(plan)) {
                send({ type: 'walk_summary', total: 0, completed: 0, msg: 'No new plan written. Previous campaign left intact.', ts: new Date().toISOString() });
                return finish(0);
              }
            }
            // The SAME resolver as the planner marker — the plan is read
            // where it was written (the AIME 00:00 root split, cured).
            const rec = reconcileProjectPath(opts.intent.slug);
            let pinnedRoot: string | null = null;
            try { pinnedRoot = resolveDispatchCwd(slug, { strict: true }); } catch { /* handled below */ }
            const wr = pickPlanRoot([pinnedRoot, join(PROJECTS_DIR, slug), rec?.lanePath, rec?.path]);
            if (opts.globalTurn && !pinnedRoot) {
              send({ type: 'walk_summary', total: 0, completed: 0, msg: 'Project directory unavailable. No walk started.', ts: new Date().toISOString() });
              return finish(0);
            }
            const laneRoot = opts.globalTurn ? pinnedRoot! : wr.root;
            const rootNote = walkRootNote(wr);
            if (rootNote) send({ type: 'log', msg: rootNote, ts: new Date().toISOString() });
            {
              const lang = readLanguage();
              appendDesktopNotify({
                type: 'walk',
                title: notifyText(lang, 'walk.title'),
                body: notifyText(lang, 'walk.body', { slug: opts.intent.slug }),
              });
            }
            try {
              const t = opts.globalTurn || heavyWorkBlocked()
                ? { triggered: false, reason: 'automatic preview skipped', status: null }
                : await maybeStartDevServer(opts.intent.slug, laneRoot);
              send({
                type: 'log',
                msg: t.triggered
                  ? t.status?.url
                    ? `Live preview ready: ${t.status.url} — ${t.reason}`
                    : `Live preview: ${t.reason}`
                  : `Dev server: ${t.reason}`,
                ts: new Date().toISOString(),
              });
            } catch (e) {
              send({
                type: 'log',
                msg: `Dev-server trigger failed (non-fatal): ${e instanceof Error ? e.message : String(e)}`,
                ts: new Date().toISOString(),
              });
            }
            // #WALK-BUDGET (the 00:00:48 specimen): the route-level
            // max-runtime timer is the TURN's budget — it exists to catch a
            // hung turn. The walk phase is NOT a turn: it has its own bounds
            // (the per-hop ceiling OLYMPUS_HOP_TIMEOUT_MS + the first-byte
            // deadline + park-on-exhaustion with hop-state persistence from
            // second zero). Leaving the turn's timer armed through the walk
            // killed hops fixtures/ui-kit mid-flight at exactly
            // request-start + 15 min while they were GREEN-ward bound. The
            // turn is over — its timer retires; the walk bounds itself.
            clearTimeout(maxRuntimeTimer);
            clearTimeout(startupTimer);
            // W-T WALK-STALL-RETIRE (the 00:56 specimen): the warm-stall
            // timer is ALSO a turn budget — a hop running silently in its
            // spawn for >180s tripped it MID-WALK and killed the stream over
            // a healthy walk (hop-by-hop-corrections was alive, the client
            // saw "Task failed"). The walk bounds itself (per-hop ceiling +
            // first-byte deadline + park-on-exhaustion); the stall bound
            // retires with the turn.
            if (warmStallTimer) clearInterval(warmStallTimer);
            try {
              // v0.0.73 — DETACHED BY DEFAULT. The walker is a separate
              // process now: the app can restart and the campaign continues.
              // `OLYMPUS_WALK_INLINE=1` keeps the old in-process path (the
              // escape hatch while the soak proves the supervisor).
              const detached = opts.globalTurn || process.env.OLYMPUS_WALK_INLINE === '1'
                ? null
                : startDetachedWalk({ slug: opts.intent.slug, laneRoot, turnId: scope.turnId });
              if (!detached) {
                const admission = checkWalkStart({slug, laneRoot});
                if (!admission.ok) {
                  send({type:'walk_summary', total:0, completed:0, msg:admission.reason, ts:new Date().toISOString()});
                  return finish(0);
                }
              }
              if (detached?.ok) {
                walkOwnsOutcome = true;
                send({ type: 'log', msg: `Walk detached (pid ${detached.pid}) — it survives this window; follow the hops in God Intelligence.`, ts: new Date().toISOString() });
              } else if (detached && !/^(runner|tsx) not found:/.test(detached.reason ?? '')) {
                send({ type: 'walk_summary', total: 0, completed: 0, msg: detached.reason || 'Walk refused', ts: new Date().toISOString() });
                return finish(0);
              }
              // A Global request is background orchestration: its own request
              // lease must not hold every hop for 90 seconds. The approval gate
              // still applies; only the user-lane lease is released.
              if (opts.globalTurn) clearUserActivity();
              const walk = detached?.ok ? null : await maybeWalkThePlan({
                turnId: scope.turnId,
                slug: opts.intent.slug, laneRoot, send, sessionId: opts.conversationId, publishActivity: true,
                unattended: opts.unattended === true,
                expectPlan: opts.classification?.needsPlanning === true,
                // W-T PLAN-FRESHNESS: the planning turn's start — a plan on
                // disk older than this is the STALE one (the model echoed a
                // new plan but never wrote it — the 00:53 specimen walked
                // the old plan from a prior session).
                turnStartedAt,
                // W-U PLAN-HARVEST: the turn's text — when the plan never
                // lands on disk, the post-run extracts it from this buffer.
                turnText: turnTextBuf,
                // W-S TURN-SETTLE: the v2 prompt resolves a step early — the
                // walk waits for the planner's turn to finish server-side
                // before reading any plan (the 23:31 hybrid-state specimen).
                turnStillAlive: opts.conversationId ? async () => {
                  try {
                    const server = await ensureServer();
                    const ocSession = await getOrCreateSession(opts.conversationId, turnProject);
                    return (await isTurnAliveServerSide(server, ocSession)).alive;
                  } catch { return false; }
                } : undefined,
              });
              if (walk?.awaitingApproval?.gate) {
                // #120 (PLANO-MASTER-1 B6c): the SAME gate the Pantheon
                // toast polls, asked through the existing question flow —
                // approve from EITHER surface; 's'/'n' typed here resolve
                // it in-turn (resolvePlanWalkAnswer, above).
                send({ type: 'question', id: walk.awaitingApproval.gate.id, msg: walk.awaitingApproval.gate.approvalPrompt, choices: ['s — approve the walk', 'n — abort the plan'], ts: new Date().toISOString() });
              }
              // W-V POST-WALK PREVIEW: the pre-walk trigger ran before the
              // hops existed — a first-run lane has no HTMLs at that point
              // ("no package.json and no HTML entry" was TRUE then). The
              // walk just wrote the deliverables: re-trigger the static
              // preview so the panel goes green on the SAME run, never
              // only on the second prompt.
              if (walk?.walked) {
                walkOwnsOutcome = true;
                try {
                  const t2 = opts.globalTurn || heavyWorkBlocked() ? null : await maybeStartDevServer(opts.intent.slug, laneRoot);
                  if (t2?.triggered) {
                    send({ type: 'log', msg: t2.status?.url ? `Live preview ready: ${t2.status.url} — ${t2.reason}` : `Live preview: ${t2.reason}`, ts: new Date().toISOString() });
                  }
                } catch { /* the preview never breaks the turn */ }
              }
            } catch (e) {
              send({
                type: 'error',
                msg: `Plan walk failed: ${e instanceof Error ? e.message : String(e)}`,
                ts: new Date().toISOString(),
              });
            }
          }
          finish(0);
          return;
        }

        // 4. Server-level failure before anything was delivered AND the
        //    message was never posted → safe one-shot fallback (context
        //    retained via --session). API/provider errors are surfaced as-is.
        if (!result.receivedEvents && !result.postStarted) {
          if (/model selection failed/i.test(result.error ?? '')) return fail('Model selection failed. Prompt withheld.');
          // v0.1.57 — quota/429/402 refusal parks here: no one-shot fallback.
          const park = quotaParkInfo(result.error);
          if (park.park) {
            send({ type: 'error', msg: `Provider quota parked this turn (${park.reason}); no retry or fallback was attempted.`, ts: new Date().toISOString() });
            finish(429);
            return;
          }
          send({ type: 'log', msg: `Warm session interrupted (${result.error || 'error'}) — retrying once via one-shot run.`, ts: new Date().toISOString() });
          fallbackOneShot(sessionId);
          return;
        }
        if (result.error && result.error !== 'aborted') {
          const park = quotaParkInfo(result.error);
          if (park.park) {
            send({ type: 'error', msg: `Provider quota parked this turn (${park.reason}); no retry or fallback was attempted.`, ts: new Date().toISOString() });
            finish(429);
            return;
          }
          fail(`OpenCode run failed: ${result.error}`);
          return;
        }
        finish(result.code);
      })().catch((err: any) => {
        clearTimeout(startupTimer);
        clearTimeout(maxRuntimeTimer);
        fail(`Unexpected error: ${err?.message || String(err)}`);
      });
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
