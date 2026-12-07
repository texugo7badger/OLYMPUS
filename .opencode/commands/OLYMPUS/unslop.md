---
description: Unslop a screen — audit the AI tells, set a direction from the product, then fix it pass by pass (Athena)
agent: athena
subtask: false
---

# /unslop — make the screen look designed, not generated

Load and follow `.opencode/skills/unslop/SKILL.md`, its `references/signs.md`,
`references/tokens.md` and the OLYMPUS gate in
`.opencode/skills/unslop/references/olympus.md`. Use `impeccable` afterwards
for the deeper craft on the same direction, never as a competing redesign.

Target: **$ARGUMENTS**

If no target was given, unslop the screen the user is looking at in this
project (the active route or the file they last opened); ask only when it is
genuinely ambiguous.

## Order of work

1. **See it.** Read the rendering files; if the app runs, screenshot it
   (light + dark, desktop + mobile). Judge what people see, not only code.
2. **Audit.** One line per slop sign with `file:line` (gradient chrome,
   gradient text, glows, emoji icons, badges, uppercase tracked labels,
   looping animation, uneven spacing, centered template layout, fake data).
3. **Direction.** Five lines — product, character, world, moments, signature.
   In an interactive session, present 2–6 task-specific options through
   `olympus-design-review` and wait for the pick; in a hop, decide and record.
4. **Passes** in order: spacing (4px grid), color (one tinted neutral ramp,
   one accent, no hue gradients), icons (one set, one size), copy (plain,
   specific, no hype), type (scale, 400–600, sentence case), layout,
   details, visuals (one rich moment, the OLYMPUS free image lane first),
   motion (transform/opacity, no loops).
5. **OLYMPUS gates** that override the upstream text: project tokens from
   `src/app/globals.css`; every string through `src/lib/i18n*.ts` in all
   eight languages; RTL logical properties; WCAG 2.2 AA; 60 FPS; screenshot
   evidence via the marks lane.
6. **Report** the audit, the direction, what changed per pass, and any open
   question. Never rename the product or invent features/claims/data.

Do not edit before the direction is confirmed in an interactive session.
