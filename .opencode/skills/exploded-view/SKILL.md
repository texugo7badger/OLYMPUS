---
name: exploded-view
description: Turn a 2D image, screenshot, technical drawing or product card into an interactive 3D exploded view (disassembly / reassembly), with a measurement gate, staged explosion, x-ray and clip, labels and a self-contained offline HTML. Use when the user asks to disassemble a card, show how a product is built, create an exploded view, a cutaway, an assembly film, or a 3D explainer from a 2D reference. Works with React/Three.js and static HTML.
metadata:
  author: OLYMPUS
  references: mechanism, exploded-view, blueprint-3d-sheet, cutaway, gltf-exploder
---

# Exploded View — 2D reference → interactive 3D teardown

This skill is an **OLYMPUS original** that fuses the strongest parts of five
existing references. It contains no upstream code; the references are credited
in `NOTICE.md` and `CREDITS.md`, and each upstream LICENSE must be read before
any code is copied.

| Reference | What OLYMPUS takes | Why |
|---|---|---|
| `mechanism` (DiegoLopez0208) | the **measurement gate**: every dimension cites a source; no source, no render | OLYMPUS's probe-verified claims law |
| `exploded-view` (moh4696/open-3d-skills) | **staged** explosion, slider/scroll phases, x-ray, clip plane, labels that follow parts | the interaction people actually use |
| `blueprint-3d-sheet` (lubocsu) | the **self-contained offline HTML** engineering sheet: orthographic views, cuts, exploded view | reviewable artifact with no server |
| `cutaway` (Nyxera0x) | one-image → 3D reconstruction and the **60 fps film** | the story/video lane |
| `gltf-exploder` | programmatic `RADIAL` / `AXIAL` explosion for GLB/GLTF | runtime lane when meshes already exist |

## Run it

1. **Inventory the parts.** Read the 2D reference (image, screenshot, drawing,
   card). List every visible part, its role and its anchor (hinge, slot, layer,
   face). Never invent a part that the product does not have.
2. **Measurement gate.** Write a small table: part, dimension/ratio, source
   (CSS token, `file:line`, image pixel measurement, datasheet). If a number has
   no source, mark it `unknown` and keep it out of the model. **No verified
   spec, no render** — the `mechanism` rule.
3. **Direction.** One sentence for the product/world, one for the material, one
   for the single rich moment (the exploded object), one signature detail.
4. **Model lightly.** Prefer Three.js / `@react-three/fiber` with boxes,
   extrusions, card layers and textures; no million-poly scans. Each part is a
   `Group` with a pivot and an `explode` vector (`AXIAL` or `RADIAL`).
5. **Stage the explosion.** 3–6 phases, driven by a slider or scroll; parts
   move along their vectors with one easing; a **Reassemble** control returns
   to the exact original transform. Labels project to screen space and follow
   their part; a click focuses/highlights one part.
6. **See inside.** Add x-ray (opacity) and a clip plane on the shell; never
   hide the part that answers the user's question. Keep the original image as
   a side-by-side reference.
7. **Ship a self-contained artifact.** One `index.html` with the local model,
   textures and code; no CDN. Include orthographic/front/top views, a cut and
   the exploded view; the file works offline. Optionally export a GLB.
8. **Film (optional).** Capture 6–10 s at 60 fps (Remotion or Playwright +
   ffmpeg); show the teardown then reassembly; keep the credit.
9. **Verify.** Compare the built frames with the reference; screenshot
   390/1440 and reduced-motion; check 60 fps (transform/opacity only), no
   layout animation, no fake dimensions, and that every label is readable.

## AIME card teardown (the current use)

The card is already a layered object: cover, foil/rarity, score, title,
synopsis, tags, action row. Treat it as a small machine:

- **Parts:** cover plate, foil layer, score chip, title block, synopsis panel,
  tag rail, action row, back shell.
- **Anchors:** cover hinge at the top edge; tag rail slides on the bottom; the
  score chip lifts from its slot; the synopsis panel slides out of the shell.
- **Phases:** (1) cover lifts, (2) foil peels, (3) score/title lift, (4)
  synopsis + tags slide, (5) reassembly with the same offsets in reverse.
- **Payload:** the card's real data (title, score, tags, synopsis) stays
  attached to its part; never replace it with mock data.
- **Constraints:** 390 px first; reduced motion shows the exploded **static**
  diagram; the original card remains visible as the reference; no brain/3D
  brain changes.

## OLYMPUS gates (override the references)

- Project tokens from `src/app/globals.css`; never import a second design system.
- Every new string goes through `src/lib/i18n*.ts` in all eight languages; RTL
  uses logical properties.
- WCAG 2.2 AA: labels, focus, keyboard controls for every phase.
- 60 fps: transforms/opacity only; no `backdrop-blur` on large surfaces; heavy
  geometry lazy-loads.
- Evidence: screenshot the exploded and reassembled states; no "it works" from
  code alone.
- Budget: the model must fit the project's lane; no paid asset generation
  without the user's explicit OK.

## Do not

- Do not invent parts, dimensions, materials or claims.
- Do not swap the product's identity for a generic sci-fi machine.
- Do not use the reference repos' code without reading their LICENSE and
  keeping the credit; this skill is text, not a vendored library.
- Do not animate width/height/top/left or loop motion for decoration.
