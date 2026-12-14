# Contributing to OLYMPUS

![Contributing](public/diagrams/contributing.svg)


Thanks for your interest in contributing to OLYMPUS! This guide covers the contribution workflow, code style, and how to add new demigods, skills, and MCPs.

## Assets and dead code

Screens, SVGs and flowcharts carry the current version and the current shell.
A behavior/UI change updates the affected asset in the same PR. Before
deleting an asset or export, `git grep` every reference; the same change
removes the dead file. `npm run docs:regen` and `npm run docs:check` keep the
version stamps honest.

## Brand and icons

The canonical mark is `public/logo.svg` (flat gold peak, two rings, three
dots). Reuse it for the site, mission, README header, Electron window/tray/dock
and installers; do not introduce a gradient wordmark, extra orbit dots or a
second palette. The default theme is `olympus` (`#080B12` / `#D4A574`). When
the mark changes, regenerate `public/logo.ico`, `public/favicon.ico`, the PNG
icons and the social card in the same change.

## SEO and social preview

Every page ships Open Graph + Twitter Card tags, a canonical URL, `hreflang`
for each locale, PNG favicons (32/192), a 180px `apple-touch-icon`, manifest
icons (192/512), and JSON-LD with the logo. The card is **1200×630**, an
absolute public URL, with width/height/type/alt. Validate with the Facebook
Sharing Debugger, Twitter Card Validator and LinkedIn Post Inspector, then
re-scrape. Image changes get a new URL (`og.png?v=N`) to break the cache.

## Repository minimalism (unslop)

The repository is the code and the gates, not the manual. The living guide at
[olympus.7badger.com/mission](https://olympus.7badger.com/mission/) is the
canonical explanation: flows, costs, benchmarks, roadmap and the community
exchange. Before adding a root document, ask whether the mission already
answers it; if so, link the mission instead. A new root document requires an
explicit removal of an old one. No duplicated docs, no `release-notes-vX.md`
in the root, no generated report committed without a gate needing it.

## Before You Start

1. **Read [AGENTS.md](AGENTS.md)** — understand the 10-god / 61-demigod architecture and the Symphony dispatch protocol.
2. **Accept the [CLA](CLA.md)** — every contributor must sign the Contributor License Agreement. The first time you open a PR, [CLA Assistant 2.0](https://cla-assistant.io/) posts a one-click acceptance link. Your PR cannot be merged until the CLA is signed.
3. **Open an issue first** for non-trivial changes — it's faster for everyone to align on scope before you write code.

## Development Setup

```bash
git clone https://github.com/texugo7badger/olympus.git
cd olympus
npm install
python3 scripts/seed-vault.py
node scripts/build-skill-index.js
npm run dev
```

Verify the install:

```bash
node scripts/olympus-doctor.js
# Should report 0 failures
```

## Contribution Workflow

1. **Fork + branch** — `git checkout -b feat/<short-description>`.
2. **Implement** — follow the code style below.
3. **Test locally** — `npm run dev` and exercise the feature in the app.
4. **Open a PR** against `main` — describe what changed and why. Link the issue if applicable.
5. **CLA check** — CLA Assistant posts on your PR; click the link to accept.
6. **Review** — a maintainer reviews. Address feedback in-place (don't force-push mid-review).
7. **Merge** — squash-merge by default.

---

## Adding a new demigod

1. **Research the community FIRST** (the standing rule, effective 2026-10-20):
   before authoring or editing a demigod for a tool/domain, websearch what
   the community has already built — (a) the tool's OWN agent rules
   (its `AGENTS.md` / `CLAUDE.md` / `.claude/` — the maintainers' own
   guidance), (b) skills.sh + GitHub topics for the tool (community skills
   + agents), (c) the ECC/superpowers skills already in
   `.opencode/skills/`, (d) the tool's MCP repos' usage patterns. Fold the
   best into the demigod's `## Canonical Reference Patterns` WITH the
   source named (the `*Enriched from: ...*` line). A demigod written from
   imagination alone is a defect — the arsenal must be vast AND studied.

2. Create `.opencode/prompts/agents/demigods/<god>/<name>.txt` — the name is
   a DESCRIPTION of what the demigod does (kebab-case in the registry,
   underscored filename: `build_resolver.txt` -> `build-resolver`), NEVER a
   mythic/god-style proper name (the pygmalion/argos/daedalus/apelles class
   was renamed for exactly this — the fleet is descriptive, end to end):

   ```markdown
   # <Title-Case Name> — Demigod of <Domain> (under <God>)

   ## Identity

   <1-2 sentence identity — who this demigod IS.>

   ## Cognitive Style

   <The reasoning approach in one line.>

   ## Specialty

   <What it does — the deliverable + the unique lane (no overlap with
   siblings).>

   ## Available Skills (declared, max 5 equipped per task — optimal 3)

   Skills are injected dynamically by the parent god at dispatch time (Hot/Warm/Cold tier system + clv2 instinct match). No pre-set arsenal.

   ## Quality Gates

   - <Gate 1>
   - <Gate 2>

   ## Collaboration Signatures

   Receives <X> from <God>. Sends <Y> to `<sibling demigod>`.

   ## Forbidden

   - <Anti-pattern 1>
   - <Anti-pattern 2>

   ## Output Contract

   <The deliverable — a file path / asset ids.> Report to the governing god as: Result (one sentence), Changes (files touched), Verification (what was run), Confidence (high/medium/low + why), Needs Review (what the god should double-check). Never mark your own work complete — the god approves. Escalate blockers immediately. Be token-dense; do not repeat context the god already has; do not dump raw tool output — summarise; return file paths, not contents.
   ```

3. Register the demigod in `opencode.demigods.json` under `demigods` (the
   registry — NOT hand-registered in opencode.json; the GO merge
   (scripts/apply-strategy.js) or the free-tier on-demand injection feeds
   opencode.json from the registry):

   ```json
   "<name>": {
     "parent_god": "<god>",
     "mode": "subagent",
     "model": "opencode-go/<model>",
     "prompt": "{file:.opencode/prompts/agents/demigods/<god>/<name>.txt}"
   }
   ```

   Update `_meta.gods.<god>` + `_meta.total` to the true counts, mirror the
   census in AGENTS.md, and add the seed instinct at
   `~/OLYMPUS-VAULT/05_Auto_Learning/instincts/<god>/seed/<name>.md` (the
   demigod-author pattern) + touch `~/.olympus/demigods-registry.reload`.
   WITHOUT the registry entry the demigod is visible in rosters but
   olympus-dispatch REFUSES it (the argos/pygmalion drift class).

4. The demigod appears in the God Detail panel + Cost Dashboard automatically (the dispatch-graph API reads from disk).
5. If the demigod should appear in the GOD_DISPATCH_CATALOG (for rich task descriptions), add it to `src/app/api/olympus/god/dispatch-graph/route.ts`.

---

## Adding a new skill

1. Create `.opencode/skills/<skill-name>/SKILL.md` with frontmatter:

   ```yaml
   ---
   name: <Skill Name>
   description: <One-line description>
   tags: [react, frontend, performance]
   ---

   # Skill body...
   ```

2. The skill appears in the brain atlas + vault summary once a god masters it (add it to `.opencode/vault-brain/mastered-skills/<god>.md`).
3. Rebuild the skill index: `node scripts/build-skill-index.js`

---

## Adding a new MCP

1. Add the server to `.mcp.json`:

   ```json
   {
     "mcpServers": {
       "<name>": {
         "command": "npx",
         "args": ["-y", "<package>"],
         "env": { "API_KEY": "${API_KEY}" }
       }
     }
   }
   ```

2. If the MCP requires an API key, add it to `MCP_API_REQUIREMENTS` in:
   - `.opencode/olympus/lib/mcp-gate.ts` (runtime gate)
   - `src/app/api/olympus/mcp/list/route.ts` (UI status)
   - `src/components/olympus/api-config-dialog.tsx` (UI entry form)
3. Register the MCP's tier (hot/warm/cold) in `.opencode/src/olympus-router/src/mcp-tiers.ts` — this is the single source of truth for per-god MCP tiers. The `selectMcpsForTask()` function uses this to decide which MCPs to equip for a given task.
4. Add the MCP to the appropriate god's mcps array in `src/app/api/olympus/god/dispatch-graph/route.ts` (the `GOD_DISPATCH_CATALOG`).
5. If the MCP replaces an existing one, update any god/demigod prompts that reference the old MCP. Search `.opencode/prompts/agents/` for the old MCP name.

---

## Code style

- **TypeScript**: strict mode, NodeNext module resolution, `.js` extensions in imports.
- **Comments**: concise, explain WHAT the code does (not WHY it was changed). No patch history, no version notes.
- **License header**: all OLYMPUS-original `.ts`/`.tsx`/`.js` files must include `License: AGPL-3.0-or-later (original OLYMPUS code).` in the docblock. Vendored upstream files retain their own MIT/Apache license.
- **No emojis** in prompts, rules, or vault files (OpenCode GO plan compatibility).

---

## Building

```bash
npm install
python3 scripts/seed-vault.py
node scripts/build-skill-index.js
npm run dev
```

Verify: `node scripts/olympus-doctor.js` — should report 0 failures.

---

## Reporting bugs

Open a [GitHub issue](https://github.com/texugo7badger/olympus/issues) with:

- OLYMPUS version (`cat VERSION`).
- OS + Node version.
- Steps to reproduce.
- Expected vs actual behavior.
- Relevant logs from `~/.olympus/logs/` (if any).

---

## Reporting security vulnerabilities

Do **not** open a public issue for security bugs. See [SECURITY.md](SECURITY.md) for the disclosure process.
