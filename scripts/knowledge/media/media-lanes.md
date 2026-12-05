---
title: Media Lanes — Free, BYOK and Local
category: media
stacks: []
god: hephaestus
last_updated: 2026-12-05
sources:
  - https://github.com/storytold
  - https://image.pollinations.ai
  - https://fal.ai
---

# Media Lanes

## When to use
Whenever a design genuinely needs a generated visual (hero, icon, texture,
empty state, sprite, ad image) — never decoration the layout can carry with
type and colour.

## The ladder
- **Free first:** Pollinations FLUX is the always-on lane ($0, anonymous,
  rate-limited ~1 img/15s). It is the default for drafts and packs.
- **BYOK only when asked:** SDXL Turbo (~$0.0002), FLUX schnell (~$0.003),
  Nano Banana edit / Google Nano Banana (~$0.02). A locked rung names its
  missing key; never pretend it ran.
- **Local when the hardware can carry it:** ComfyUI `:8188`. 8 GB → SDXL /
  quantized FLUX at 1024; 12–16 GB → FLUX dev / SD3.5 Large; 24 GB+ → larger
  resolution, LoRA, video experiments. No GPU → free/BYOK, not local.

## Verification
- The asset lands in the Media Vault with its model and prompt.
- Run the vision-describer (Argus) pass when the asset must match a brief.
- For a pack, check count, lane, errors and the saved paths; a partial pack is
  reported as partial, never as complete.
- The hardware probe is read-only; it never installs ComfyUI or a model.

## Non-negotiables
- No autonomous ad spend.
- No unlicensed asset shipped; check the upstream license.
- Label early-alpha/in-development Craft apps honestly.
- A generated image is not a guarantee of originality or rights.
