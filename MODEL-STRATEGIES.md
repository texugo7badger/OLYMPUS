# OLYMPUS Model Strategies

> Current for **v0.1.28** · OpenCode **2.4.5** · 5 GO tiers (Eco default) · per-project strategies · Spend Guard + time-boxed trials · ZEN PAYG caps · editable custom strategies · Local by probe.

OLYMPUS is a strategy machine: the **same 10 gods + 61 demigods** run on
different model lanes, and the strategy decides the lane per god. The global config is written to `opencode.json`; a project may override its
god map in `~/.olympus/project-strategies.json`. The walker, the chat turn
and the Settings view read the project map first, then the global config.

**Budget-only (v0.1.27).** The default guard allows `local`, `go-budget` and
`go-balanced`; `go-quality`, `go-ultra`, the hidden alias and every `zen-*`
tier require an explicit unlock (`~/.olympus/budget-guard.json`, Settings or
`apply-strategy --force`). The guard is one server-side file, so a project
strategy cannot opt itself into an expensive tier behind the user's back. The
concurrent-project ceiling is separate and honest: MIN(hardware, GO quota);
it refuses a new campaign only, never a running one.

## TL;DR

| Strategy | Plan | Burn | Apollo | Atlas | Character |
|---|---|---|---|---|---|
| `go-ultra` | GO / GO Plus | highest | DeepSeek V4.1 Flash | Hy3 | Maximum verified quality — Kimi K3.1 Pro code/frontend/security, Hy4 Preview QA, MiMo V2.6 Pro integrations, GPT-5.6 Luna data/DevOps |
| `go-quality` | GO / GO Plus | higher | DeepSeek V4.1 Flash | Hy3 | Kimi on code/security; a stronger GO Plus map (Kimi frontend, Hy4 QA, MiMo Pro, GPT-5.6 Luna) |
| `go-balanced` (default) | GO / GO Plus | moderate | DeepSeek V4.1 Flash | Hy3 | Sustainable 8h/day; GO Plus upgrades code/QA/integrations/DevOps |
| `go-eco` (default) | GO / GO Plus | lowest | DeepSeek V4.1 Flash | Hy4 Flash | Maximum economy; Hy4/GLM/MiMo volume; hard $2/5h · $10/week · $40/month caps; no Kimi/Hy3/Hy4 Preview |
| `go-budget` | GO / GO Plus | low | DeepSeek V4.1 Flash | Hy4 Flash | Lowest sustainable GO cost; GO Plus upgrades the volume gods to MiMo Pro |
| `zen-max-quality` | ZEN | higher | GPT 6.1 Sol | GPT 6.1 Sol | Frontier private models + explicit caps |
| `zen-balanced` | ZEN | moderate | GPT 6.1 Sol | GPT 6 Luna | Private models without runaway cost + caps |
| `zen-budget` | ZEN | low | GPT 6 Luna | GPT 6 Luna | Cheapest private lane + caps |
| `local` | LOCAL | free | your harness model | same | Your hardware; the apply probes and refuses when nothing answers |

`go-max-quality` is a **hidden legacy alias** of `go-quality`; the Settings
picker shows the canonical four GO tiers only. The free tier is retired; the
zero-cost path is `local`.

## Plan-aware GO: one tier, two maps

`go-plan.json` (written by the GO console sync) says `go`, `go-plus` or
`go-teams`. `apply-strategy.js` reads it and resolves:

```text
GO          → strategy.gods
GO Plus     → strategy.godsGoPlus (when declared)
GO Teams    → strategy.godsGoPlus
```

The Settings card shows the active plan and the map that will run. The Cost
table reads the model **actually applied** in `opencode.json` — the v0.1.21
Cost/Settings mismatch is fixed and regression-tested.

## GO tiers — the per-god maps

### GO plan

| God | go-ultra | go-quality | go-balanced | go-budget |
|---|---|---|---|---|
| Apollo | DeepSeek V4.1 Flash | DeepSeek | DeepSeek | DeepSeek |
| Atlas | Hy3 | Hy4 | Hy4 Flash | Hy4 Flash |
| Hephaestus | Kimi K3.1 Pro | DeepSeek | DeepSeek | DeepSeek |
| Athena | Kimi K3.1 Pro | GLM-5.3-Flash | GLM-5.3-Flash | GLM-5.3-Flash |
| Artemis | Kimi K3.1 Pro | DeepSeek | DeepSeek | DeepSeek |
| Dionysus | Hy4 Preview | Hy4 Preview | Hy4 Flash | MiMo V2.6 Flash |
| Hermes | MiMo V2.6 Pro | MiMo V2.6 Pro | MiMo V2.6 Flash | MiMo V2.6 Flash |
| Persephone | GPT-5.6 Luna | GPT-6 Luna | DeepSeek | DeepSeek |
| Prometheus | GPT-5.6 Luna | GPT-6 Luna | MiMo V2.6 Flash | MiMo V2.6 Flash |
| Callimachus | DeepSeek | GLM-5.3-Flash | GLM-5.3-Flash | GLM-5.3-Flash |

### GO Plus upgrades

| God | go-ultra | go-quality | go-balanced | go-budget |
|---|---|---|---|---|
| Atlas | Hy3 | Hy4 | Hy4 Flash | Hy4 Flash |
| Hephaestus | Kimi K3.1 Pro | DeepSeek | DeepSeek | DeepSeek |
| Athena | Kimi K3.1 Pro | GLM-5.3-Flash | GLM-5.3-Flash | GLM-5.3-Flash |
| Artemis | Kimi K3.1 Pro | DeepSeek | DeepSeek | DeepSeek |
| Dionysus | Hy4 Preview | Hy4 Preview | Hy4 Flash | MiMo V2.6 Flash |
| Hermes | MiMo V2.6 Pro | MiMo V2.6 Pro | MiMo V2.6 Flash | MiMo V2.6 Flash |
| Persephone | GPT-5.6 Luna | GPT-6 Luna | GPT-6 Luna | DeepSeek |
| Prometheus | GPT-5.6 Luna | GPT-6 Luna | GPT-6 Luna | MiMo V2.6 Flash |

`go-ultra` is the same top roster on both plans; `go-budget` stays the cheapest
tier even on GO Plus.

## Qwen3.8 Flash and DeepSeek V4 (v0.1.26 verification)

**Qwen3.8 Flash** is the strongest frontend/TypeScript lane on the public
benchmarks (Arena WebDev / Agentic TypeScript), and it is included in Go at
5,400 requests/5h and $30/$90. But OpenCode **2.4.5** routes it through the
OpenAI-compatible provider while the model uses the Anthropic Messages API;
the CLI returns `401 OpenCode Go requires an API key` even though a direct
probe with the same key succeeds. `opencode-go@messages`, Zen
(`opencode/qwen3.8-flash`) and OpenRouter were also tested and failed
(`no-route` / cookie-auth). Until OpenCode fixes the Anthropic auth route,
OLYMPUS does **not** assign Qwen: Athena runs on **GLM-5.3-Flash**, which is
the best working frontend lane at 6,320 req/5h.

**DeepSeek V4 Pro** exists in the Go catalog (1,040 req/5h, $15), but it is
older and has a much lower request budget. **DeepSeek V4.1 Flash 1017**
(43,300 req/5h, $100, 1M ctx / 384k out) is the current planner/backend value;
there is no V4.1 Pro in the catalog. Flash stays the default for Apollo,
Hephaestus, Artemis and Persephone.

## Request-aware lane budget (v0.1.26)

The GO console's measured 5-hour request budget is the second constraint after
quality. The sustainable tiers stay at or above **~4,000 requests/5h**:

| Lane | Requests/5h | Monthly usage |
|---|---:|---:|
| Hy4 Flash | 60,700 | $100 / $200 |
| DeepSeek V4.1 Flash 1017 | 43,300 | $100 / $200 |
| MiMo-V2.6-Flash | 30,100 | $60 / $120 |
| GLM-5.3-Flash | 6,320 | $60 / $180 |
| Qwen3.8 Flash | 5,400 | $30 / $90 |
| GPT-6 Luna | 4,230 | $15 / $60 |

Below that line are **specific-task** lanes, not defaults: Kimi K3.1 Pro
(588/5h), MiniMax M4 (790), Step 5 (426), GLM-5.4 (198) and Gemini 4 Argon
(142). Kimi is no longer assigned in Quality; it caused the 26%-of-month
5-hour burn. Ultra may still name these lanes for a single specific task.

The Apollo interview recommends **Budget or Balanced by default**, shows the
request-aware per-hop and per-walk forecast, and only switches to Quality when
the user explicitly picks it. A project's choice is stored in
`project-strategies.json`; changing 7badger no longer changes AIME.

## ZEN — PAYG with explicit ceilings

ZEN runs proprietary models (`opencode/<id>`) and charges per request. The
tier declares **5h / weekly / monthly USD and token caps**; `cost-caps.ts`
merges the strategy ceiling with `cost-caps.json` and the env caps, and the
**stricter value wins**. Caps are ceilings, not invoices.

| Tier | Apollo | Atlas | 5h / week / month USD | 5h / week / month tokens |
|---|---|---|---|---|
| `zen-max-quality` | GPT 6.1 Sol | GPT 6.1 Sol | $20 / $100 / $400 | 20M / 100M / 400M |
| `zen-balanced` | GPT 6.1 Sol | GPT 6 Luna | $8 / $40 / $150 | 8M / 40M / 150M |
| `zen-budget` | GPT 6 Luna | GPT 6 Luna | $3 / $12 / $50 | 3M / 15M / 60M |

The full per-god maps live in `src/lib/model-strategies.ts` and are mirrored by
`scripts/apply-strategy.js` (`check-strategy-sync` is a release gate).

## Custom strategies

- Create, edit, duplicate and delete from **Settings → LLM Strategy → Build**.
- No fixed count limit; every model must be registered in OpenCode.
- Optional monthly USD/token caps; they ride the same spend brake.
- The Builder defaults to the current strategy; editing a parked strategy does
  not switch the live one, editing the active one re-applies it.
- The `custom-*` id is `custom-<slug>`; `PUT`/`DELETE` are real routes.

## Local

`olympus apply-strategy local` probes Ollama `:11434`, LM Studio `:1234`,
vLLM `:8000`, llama.cpp `:8080` and any OpenAI-compatible endpoint. It
refuses with the probe table when nothing answers. Requirements: tool calling
and ≥32k context; see [LOCAL-LLM.md](LOCAL-LLM.md).

## Lane truth (v0.1.24, measured)

OpenCode **2.4.5** passed the isolated gate (serve boot, suspend recovery, v2
session/agent/model/prompt, SSE, tokens, schema, abort, clean exit).

A real one-token probe verified:

- **Alive:** DeepSeek V4.1 Flash, MiMo V2.6 Flash, MiMo V2.6 Pro, Hy3,
  Kimi K3.1 Pro, Kimi K3, GLM-5.3-Flash, GPT-6 Luna, GPT-5.6 Luna,
  Hy4 Preview.
- **Dead:** Gemini 4 Argon — the provider route returns **HTTP 404**.
- **Needs a key:** qwen3.8-flash, qwen3.8-max, qwen3.7-plus, minimax-m3.

No dead lane is assigned a role. L4 validates every id against the live
`opencode models` catalogue at apply time and refuses dead ids without
`--force`.

## Commands

```bash
olympus apply-strategy go-balanced     # four GO tiers: ultra/quality/balanced/budget
olympus apply-strategy zen-balanced    # zen-max-quality/zen-balanced/zen-budget
olympus apply-strategy local           # probe + apply your hardware
node scripts/probe-go-lanes.ts --apply # one-token probe → lane-health.json
node scripts/check-strategy-sync.js    # canonical ↔ apply mirrors
```

## Cost truth

The GO plan's limits are **per model**: 5h is 20% of the model's monthly
allowance, the week is 50%, the month is 100%. The console is authoritative
for the account percentage; the local ledger prices tokens against the public
catalogue. Labels are strict: **step cost**, **list value**, **invoice
unknown** — never a silent sum. ZEN uses the explicit strategy caps above.
