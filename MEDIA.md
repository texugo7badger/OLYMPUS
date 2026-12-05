# OLYMPUS — Media & Growth

![OLYMPUS](public/header.svg)

The honest matrix: what is **real today**, what is **alpha**, what is
**partial**, and what is **not yet**. OLYMPUS does not pretend a
development-stage app is a finished Adobe or a full game pipeline.

## The matrix

| Modality | Status | How it works today | Honest limit |
|---|---|---|---|
| Image generation & editing | **real** | Atelier: free Pollinations FLUX by default; BYOK fal (SDXL Turbo, FLUX schnell, Nano Banana edit) and Google Nano Banana when keys exist; local ComfyUI when detected | Free lane rate-limited (~1 img/15s); BYOK opt-in and priced per image; the edit lane needs a BYOK key |
| Photo editing | **alpha** | PhotoCraft (early alpha) embedded in Craft Apps; LightCraft in development | Not a full Lightroom/Adobe; raw workflow incomplete |
| PDF | **alpha** | PdfCraft (early alpha) for merge/split/convert; local CLI for simple cases | No OCR/signing pipeline claimed; verify output |
| Word / documents | **partial** | WordCraft in development; the docx skill can produce/edit documents through agents | Not a finished word processor |
| Video | **partial** | FilmCraft in development; ffmpeg + Remotion skills cut, caption and render | No NLE timeline; render pipeline only |
| Audio & voice | **partial** | SoundCraft in development; studio voice/TTS lanes exist | Music production not claimed |
| CAD & drafting | **not-yet** | CADCraft in development | Not production CAD |
| 3D assets | **partial** | Forge3D views GLB/GLTF; the vault stores models | Image-to-3D is not a guaranteed lane |
| Games | **pilot** | Media pack generates sprites/icons/textures; asset-inject wires them into the project | Not a full game pipeline: gameplay, balance and store build still need agents |
| Marketing | **pilot** | Generate ad images/copy, plan with Apollo, keep assets in the vault | No autonomous ad spend, no platform automation, no guaranteed originality |

## Hardware tiers (local image models)

`GET /api/olympus/media` probes the real machine (`nvidia-smi`, `lspci`,
AMD sysfs VRAM, `/proc` memory, ComfyUI `:8188/system_stats`) and recommends:

| VRAM | Local recommendation |
|---|---|
| ≥ 24 GB | FLUX dev / SD3.5 Large at 1024–1536, LoRA, video experiments |
| 12–16 GB | FLUX dev / SD3.5 Large at 1024, LoRA |
| 8 GB | SDXL / FLUX quantized at 1024 |
| < 8 GB or no GPU | SDXL at 768–1024, or the free/BYOK lane |

No ComfyUI = **free Pollinations** is the default; a BYOK key moves the
recommendation to the BYOK ladder. The probe never installs anything.

## The image ladder

| Lane | Model | Price | Key |
|---|---|---|---|
| free | Pollinations FLUX | $0 | none |
| draft | SDXL Turbo (fal) | ~$0.0002/img | `FAL_KEY` |
| draft | FLUX schnell (fal) | ~$0.003/img | `FAL_KEY` |
| final | Nano Banana edit (fal) | ~$0.02/img | `FAL_KEY` |
| final | Nano Banana (Google) | ~$0.02/img | `GOOGLE_AI_KEY` |

The catalog and availability come from `src/lib/image-providers.ts`; the
generation route is `POST /api/olympus/atelier/generate`; the pack pilot is
`POST /api/olympus/media/pack` (1–4 prompts, same ladder, saves to the Media
Vault). A locked rung names its missing key — it never pretends the premium
lane ran.

## The games/marketing pilot

1. Write one prompt per line (max 4) in **Atelier → Media & Growth → asset pack**.
2. The pack uses the selected ladder lane and saves every result in the Media
   Vault, with the model and prompt attached.
3. Inject the assets into the project with the existing `asset-inject` skill or
   the Atelier's use action.

This is a **pilot**: it produces real assets, but it is not a closed game
pipeline and it never buys ads.

## Guardrails

- **No autonomous ad spend.** OLYMPUS never buys impressions or boosts a post.
- **BYOK is opt-in.** The free lane is the default; paid generation requires the
  user's key and an explicit model choice.
- **Early alpha is labelled.** PhotoCraft/PdfCraft say *Early alpha*; the
  in-development apps say *In development*.
- **License check.** Verify the upstream license before shipping an asset;
  generated images do not guarantee originality or rights.
- **No fake pipeline.** CAD, a full video editor and a complete game pipeline
  are not claimed.

## Endpoints

- `GET /api/olympus/media` — hardware + lanes + modalities + guardrails.
- `POST /api/olympus/media/pack` — 1–4 prompts through the ladder, vault assets.
- `POST /api/olympus/atelier/generate` — one image.
- `POST /api/olympus/atelier/edit` — img2img (BYOK).
- `GET /api/olympus/craft-apps` — the 13 Craft apps with vendor/probe truth.

License: AGPL-3.0-or-later.
