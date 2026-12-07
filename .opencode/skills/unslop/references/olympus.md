# Unslop inside OLYMPUS — Athena's design contract

The [unslop skill](https://github.com/heydamir/unslop) is vendored for OLYMPUS
under CC BY 4.0. Credit stays: **Damir Sokolovsky (@heydamir)**. This page is
the OLYMPUS overlay; the upstream audit, direction and nine passes are the
method and remain untouched.

## When this skill runs

- The user asks to unslop, polish, clean up, redesign or "make it not look AI".
- A screen shows the tells: hue gradients on chrome, gradient text, glows,
  emoji labels, "New ✨" badges, glass blobs, uppercase tracked labels,
  pulsing decoration, uneven spacing, centered everything.
- Athena, `ui-designer`, `frontend-reviewer`, `visual-verifier` or the Style
  Board are about to ship a visible surface.
- `/unslop` in the OLYMPUS command palette, or the user drags a screenshot /
  live URL into the terminal.

## The gates (they win where they differ)

1. **Direction is a user decision, not a silent one.** In an interactive
   session, call `olympus-design-review` with 2–6 options generated for THIS
   product before editing; the card renders inline. In a hop or unattended
   run, decide from the design contract and record it in
   `design-decisions.jsonl`. (Athena's prompt has the same rule.)
2. **Use the project's tokens.** `src/app/globals.css` owns the `olympus-*`
   palette, the fonts and the radii. Read them before inventing a ramp. The
   vault's `design-systems/` references are read-only material; never import a
   second design system. Keep light and dark as one deliverable.
3. **Performance is craft (60 FPS).** The OLYMPUS golden rule: animate
   transform and opacity only, never layout properties; static twins for grids; no
   `backdrop-blur` on large surfaces; long lists virtualize or cap. A screen
   that works but stutters is not done.
4. **i18n is part of the pass.** Every new user-facing string goes through
   `src/lib/i18n*.ts`, in all eight languages (en, pt-BR, es, fr, de, ja, zh,
   ar). No hardcoded copy, no string built by concatenation. Arabic is RTL:
   use logical properties (`ms/me/ps/pe`, `start/end`) and verify the
   mirrored layout, not only the English one.
5. **Accessibility is a gate, not a pass.** WCAG 2.2 AA: contrast 4.5:1 for
   text, visible keyboard focus, real labels, no emoji as the only affordance.
6. **Images go through the OLYMPUS lane.** `olympus-image` starts in the free
   lane (Pollinations) and only uses a BYOK rung with the user's explicit OK.
   Dashboards and app screens rarely need a generated image; a chart, a real
   object built in code or real content is the better moment.
7. **Verify with evidence.** Render light + dark, desktop + mobile. Capture
   the marks lane screenshot and run the browser QA before claiming a visual
   fix. Code-correct is not visually correct.
8. **Scope discipline.** One screen per run; keep the features, content and
   section order. Never rename the product or invent claims, metrics or
   features. Placeholder data becomes plausible data, never fake proof.
9. **Impeccable is the partner, not a duplicate.** Run unslop first to
   diagnose and set the direction, then `impeccable` (shape → craft → audit)
   for the deeper execution on that direction. Don't run both as competing
   redesigns; the direction is shared.
10. **Story video is opt-in.** It needs Playwright and ffmpeg; skip it unless
    the user asks. The clean result ships as normal code, without story
    classes or attributes, and the video keeps the `unslop by @heydamir`
    credit.

## Output contract (what the user sees)

1. **Audit** — one line per sign, with `file:line` where it lives.
2. **Direction** — product, character, world, moments, signature (five lines,
   concrete words; "clean/modern/premium" are banned).
3. **Passes** — spacing, color, icons, copy, type, layout, details, visuals,
   motion; exact values, one pass across the whole screen at a time.
4. **Evidence** — before/after screenshots and the checks that ran.
5. **Open questions** — unverifiable claims, missing images, anything the
   user must confirm.

## Attribution

Unslop © Damir Sokolovsky, licensed CC BY 4.0. OLYMPUS vendors it unmodified
except for this overlay and the OLYMPUS note in `SKILL.md`. See
[CREDITS.md](../../../CREDITS.md) and the local `LICENSE`.
