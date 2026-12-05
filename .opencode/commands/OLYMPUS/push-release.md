---
description: Dry-run and publish a release (never force-push)
agent: prometheus
---

# /push-release [version]

The release workflow is a gate, not a shortcut.

## Behavior

0. **Stamp the docs first:** after bumping `VERSION`/`package.json`, run
   `npm run docs:readmes`. It regenerates the seven localized READMEs (same
   23 sections and tables as English) and all 16 localized `screens-<lang>.svg`
   / `guide-<lang>.svg` files, each stamped with the new version. Commit them
   with the release.
1. **Dry run first:** `npm run push:dry -- --notes <notes-file>`.
   It checks the branch (`main`), a clean tree, VERSION == package.json,
   the tag is absent, the eight READMEs + SVG buttons + economy flowchart,
   complete localized READMEs and version-stamped screens/guide,
   `docs:check` (D-1…D-13) and `i18n:audit`. It prints the exact commands and
   performs **nothing**.
2. **Green only:** if any check fails, stop and fix the cause. Never bypass
   a dirty tree, a missing README language, a docs drift or an i18n gap.
3. **On explicit user approval:** commit, tag, push `main`, push the tag, and
   create the GitHub release titled exactly `OLYMPUS vX.Y.Z` with the notes
   file as the body. The release body is the tag notes; no `release-notes-*.md`
   in the repo root.
4. **Never force-push.** If the remote advanced, merge (do not rebase a
   published tag) and push again.
5. **Summary language:** answer in the language stored in
   `~/.olympus/language.json` (Settings → Language).

## Stop conditions

- Dirty tree without an explicit `--allow-dirty` dry-run.
- VERSION and package.json disagree.
- The tag already exists.
- `docs:check`, `i18n:audit`, `hygiene` or the target build is red.
- AIME (or any campaign) is mid-hop: pause it before the build, never during.
