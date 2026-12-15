---
name: olympus-guide
description: Read and safely update the OLYMPUS living guide (docs/guide.html), its private Mission workspace and encrypted capsules. Use when planning a version, recording a benchmark or daily row, triaging quarantine, sealing/expanding a category, composing/opening a capsule, or syncing README and the version chip. Private submissions stay local; nothing is published without explicit human approval.
license: AGPL-3.0
---

# OLYMPUS guide kit

## Hard rules
1. Never edit the frozen kernel (walker/gates/P1-2/cost-caps/budget). Patch public data only through `patch_data` on `docs/guide.html#olympus-data`.
2. Validate before writing. Every number carries a provenance tag: MEASURED, VERIFIED, SOURCE, DESIGN-MATH, SEED or LOCAL.
3. USD is canonical; BRL is a display conversion with its own rate and date.
4. Never discard an expanded vault copy unless the archive round-trips byte-for-byte and the user asked for it.
5. Imported capsules are quarantine candidates. Never execute, auto-apply or merge them.
6. Private projects and prompts never go to the public guide. `emit_benchmark`, `record_day`, `plan_version`, `refresh_prices`, capsules and quarantine live under `<vault>/07_Reviews/mission`.
7. Nothing is published to Mission automatically. A human button approves any publication.
8. Never store a passphrase inside a capsule or in chat output.
9. Never push, tag, merge or deploy from this kit. Those actions require the user's explicit approval.

## Tools (12)
- `read_guide(key?)` — metadata/keys or one public data key.
- `validate_data(json)` — validate candidate public data.
- `patch_data(patch, version)` — validated top-level patch + manifest refresh (public).
- `seal_category(category)` / `expand_category(category)` — OLY1 LZW round-trip verification; source kept.
- `record_day(row, price_sources)` — private curation candidate.
- `emit_benchmark(record)` — privacy-scanned private curation candidate.
- `triage_queue()` — private inbox/quarantine counts and rows.
- `seal_capsule(payload, passphrase)` — AES-256-GCM + PBKDF2-SHA256 150k; scanned payload.
- `open_capsule(capsule, passphrase)` — authenticated decrypt into quarantine only.
- `refresh_prices(urls)` — public HTTPS only, SSRF guarded, private snapshot.
- `plan_version(version, scope)` — private version plan draft.

## Install / kill switch
- Opt-in install: `npm run guide:install` (writes `~/.olympus/guide-kit.json`, the skill and the MCP entry).
- Disable: set `kit.enabled=false` in the guide data block, or remove the skill folder / MCP entry.
