# OLYMPUS Model Strategies

> Current for **v0.1.24-hotfix.2** · OpenCode **2.4.5** · 4 plan-aware GO tiers · ZEN PAYG caps · editable custom strategies · Local by probe.

OLYMPUS is a strategy machine: the **same 10 gods + 61 demigods** run on
different model lanes, and the strategy decides the lane per god. The applied
config is written to `opencode.json`; the UI, the Cost table and the walker
read that same file.

## TL;DR

| Strategy | Plan | Burn | Apollo | Atlas | Character |
|---|---|---|---|---|---|
| `go-ultra` | GO / GO Plus | highest | DeepSeek V4.1 Flash | Hy3 | Maximum verified quality — Kimi K3.1 Pro code/frontend/security, Hy4 Preview QA, MiMo V2.6 Pro integrations, GPT-5.6 Luna data/DevOps |
| `go-quality` | GO / GO Plus | higher | DeepSeek V4.1 Flash | Hy3 | Kimi on code/security; a stronger GO Plus map (Kimi frontend, Hy4 QA, MiMo Pro, GPT-5.6 Luna) |
| `go-balanced` (default) | GO / GO Plus | moderate | DeepSeek V4.1 Flash | Hy3 | Sustainable 8h/day; GO Plus upgrades code/QA/integrations/DevOps |
| `go-budget` | GO / GO Plus | low | DeepSeek V4.1 Flash | Hy3 | Lowest sustainable GO cost; GO Plus upgrades the volume gods to MiMo Pro |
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
| Atlas | Hy3 | Hy3 | Hy3 | Hy3 |
| Hephaestus | Kimi K3.1 Pro | Kimi K3.1 Pro | DeepSeek | DeepSeek |
| Athena | Kimi K3.1 Pro | DeepSeek | DeepSeek | DeepSeek |
| Artemis | Kimi K3.1 Pro | Kimi K3.1 Pro | DeepSeek | DeepSeek |
| Dionysus | Hy4 Preview | DeepSeek | MiMo V2.6 Flash | MiMo V2.6 Flash |
| Hermes | MiMo V2.6 Pro | MiMo V2.6 Flash | MiMo V2.6 Flash | MiMo V2.6 Flash |
| Persephone | GPT-5.6 Luna | DeepSeek | DeepSeek | DeepSeek |
| Prometheus | GPT-5.6 Luna | MiMo V2.6 Flash | MiMo V2.6 Flash | MiMo V2.6 Flash |
| Callimachus | DeepSeek | DeepSeek | DeepSeek | MiMo V2.6 Flash |

### GO Plus upgrades

| God | go-ultra | go-quality | go-balanced | go-budget |
|---|---|---|---|---|
| Hephaestus | Kimi K3.1 Pro | Kimi K3.1 Pro | Kimi K3.1 Pro | DeepSeek |
| Athena | Kimi K3.1 Pro | Kimi K3.1 Pro | DeepSeek | DeepSeek |
| Artemis | Kimi K3.1 Pro | Kimi K3.1 Pro | Kimi K3.1 Pro | DeepSeek |
| Dionysus | Hy4 Preview | Hy4 Preview | Hy4 Preview | MiMo V2.6 Pro |
| Hermes | MiMo V2.6 Pro | MiMo V2.6 Pro | MiMo V2.6 Pro | MiMo V2.6 Pro |
| Persephone | GPT-5.6 Luna | GPT-5.6 Luna | DeepSeek | DeepSeek |
| Prometheus | GPT-5.6 Luna | GPT-5.6 Luna | GPT-5.6 Luna | MiMo V2.6 Pro |

`go-ultra` is the same top roster on both plans; `go-budget` stays the cheapest
tier even on GO Plus.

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
