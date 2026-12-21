# OLYMPUS Agents

> AGPL-3.0-or-later · GO-primary · Apollo-primary · OpenCode-based · 10 gods · 61 demigods · 71 agents

> **v0.2.2 — Landing v5 removes the slop: real English screenshots of every menu and feature (desktop app, mobile APK, webview and pairing) in every section and a full screen gallery, a real brain simulation built from the running app's graph snapshot (Pure / Medium / Wise / Addicted), button-based unfold/compact, unique 00–07 numbering, minimalist download focused on the action, mobile APK next to Download at the top, updated connect tabs (OpenCode Go, ChatGPT Plus, Cloudflare Workers AI, Local), no overlay mascot, and a roadmap to v0.3.0.**

## The pantheon

Apollo is the only god who talks to the user; the other 9 are invoked by Apollo via Symphony dispatch. **Total: 10 gods + 61 demigods = 71 agents.** The v0.0.88 archive moved the other 61 historical demigods to `_archive` with a one-command restore path (`scripts/archive-demigods.mjs --restore`, manifest in `.opencode/demigods-archive-manifest.json`).

| God | Live demigods | Count |
|-----|---------------|-------|
| **Apollo** | architect, planner, scope-gatekeeper, spec-author | 4 |
| **Atlas** | multi-agent-architect | 1 |
| **Artemis** | appsec-engineer, pentester, secrets-scanner, security-reviewer, supply-chain-auditor, threat-analyst | 6 |
| **Athena** | 2d-asset-designer, a11y-auditor, brand-guardian, frontend-reviewer, mobile-app-builder, performance-optimizer, responsive-tester, state-architect, ui-designer, ux-researcher, visual-verifier | 11 |
| **Dionysus** | e2e-runner, evidence-collector, test-automation-engineer, unit-test-author | 4 |
| **Hephaestus** | 3d-asset-engineer, api-designer, build-resolver, code-verifier, image-generator, script-reviewer, vision-describer | 7 |
| **Hermes** | api-integrator, event-stream-architect, mcp-builder, payments-billing-engineer, rag-pipeline-engineer, voice-ai-engineer, webhook-engineer | 7 |
| **Persephone** | cache-architect, dbre, etl-pipeline-architect, migration-engineer, orm-specialist, query-optimizer | 6 |
| **Prometheus** | finops-analyst, homelab-architect, incident-responder, iot-fleet-engineer, k8s-engineer, network-architect, release-engineer, sre, terraform-engineer | 9 |
| **Callimachus** | brain-backup, brain-restore, docs-verifier, instinct-curator, skill-indexer, technical-writer | 6 |

## Standing rules

- **Sessions are lanes; the disk carries the campaign.** An architectural task is a deterministic spine (`src/lib/hop-runtime/`): Apollo emits `dispatch-plan.json` (DAG of planner-sized hops, artifacts on disk), the walker dispatches one hop at a time on the god's lane, verifies deterministic-first, and PARKS on exhaustion with resume. Bursts fit BETWEEN peaks; a burst kills one hop, never a 5-minute run; the park survives and resumes from disk.
- **Probe-verified claims (#105).** No agent narrates a live process as running from captured output alone: probe first and quote the probe, or say honestly `unverified — no probe evidence`.
- **Docs and release notes move with the tag.** Update the living guide (`docs/guide.html` data block) and every touched `.md` in the same release. Release notes are the GitHub Release body for the tag, never a root `release-notes-vX.md`. The GitHub Release title is exactly `OLYMPUS vX.Y.Z`.
- **Repo minimalism.** The root keeps only the gate docs: README (+8 localized), CHANGELOG, ROADMAP, CONTRIBUTING, SECURITY, AGENTS, CREDITS, CLA. Everything explanatory lives in the living guide.
- **Kernel frozen.** `walker.ts`, deterministic gates, budget/quota policy and `cost-caps.ts` change only when the version explicitly says so. No automatic BURN or PAYG.
- **Visible modes:** ECO (default), BALANCED, BURN. BURN is explicit, session-scoped, capped and kill-switchable. Clean install ships 10 gods · 61 demigods · 0 MCP · 0 skills; tools and skills are lazy opt-in.
- **One brand mark:** `public/logo.svg` (flat gold peak, two rings, three orbital dots). Palette: `#080B12` bg, `#0D1322` panel, `#1D2740` line, `#D4A574` gold, `#E9CDA6` gold-soft, `#DDE2E9` text, `#9BA4B5` dim.
- **Issue taxonomy:** title `type(scope): title`; one type label + matching area labels at creation; closing comments link commit + test evidence.
- **60 FPS golden rule:** animate transform/opacity only; no `backdrop-blur` on large surfaces; branded loader; stable mode stays usable.
- **Assets move with the release:** README screen, `public/header.svg`, diagrams and manifests are version-stamped (`npm run shots`, `npm run docs:regen`, `npm run docs:check`, `npm run f0:check`).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
