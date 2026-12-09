# OLYMPUS Roadmap

**v0.1.40 is the current release** (2026-12-09) — Multi-project isolation:
one session map per project with merge-on-save and mismatch refusal; a
one-time duplicate-conversation audit; project-scoped reset that keeps the
shared serve alive; `multi-project.json` (manual: 4 walks / 4 previews / 8
tabs, quota advisory) replacing the hardcoded 2/1/1 ceiling; a Parthenon card
with real slots; preview mount gated on the probe and failure events that are
no longer overwritten; hop prompts carrying the project brief. Evidence: 6 of
40 conversations were cross-project before the fix; both new probes are green.
Linux x86_64 is the only shipping lane; Windows and macOS are deferred.

The full release history lives in [CHANGELOG.md](CHANGELOG.md). This page is
the forward-looking plan: the score, the ladder, the rules of the climb and
the post-v0.1.0 community work.

## Where the score stands

The independent analysis v3 (v0.0.71) scored **6.29 → 6**: product shipped,
score flat. The three chronic debts are the reason:

| Debt | State | Closed by |
|---|---|---|
| Cost | measured tokens/hop, list value, invoice unknown | v0.0.72 (this release) |
| Focus | 132 agents, +3.958 lines, no pruning | v0.0.74 |
| People | 2 stars, 0 forks, 0 external user | v0.0.78 |

The ladder alone is worth ~7.1. **8.0 requires pruning + public tests + one
external user.** 9.0 and 10.0 are community and sustainability, not versions.

## The ladder

| Version | Theme | Evidence that closes it |
|---|---|---|
| **v0.0.81** | Public core + FPS + checkpoint | 10 suites + CI; fps probe; 7.x |
| **v0.0.80** | Alignment + fast preview | meter + one-turn skeleton |
| **v0.0.79** | Secure preview share | scoped link + proxy |
| **v0.0.78** | Voice + phone + suspend | ladder + drill |
| **v0.0.77** | Creative flow | hop sheet + mic + queue + god↔god |
| **v0.0.76** | God chat | Parthenon conversation per god |
| **v0.0.75** | Live truth | dashboard = lane telemetry; hop sheet live |
| **v0.0.74** | Clean input + census + docs | paste → `[name]`; census 122/14/3; SVG on every doc |
| **v0.0.73** | Detached supervisor (#291) | one process per lane; crash drill; boot adoption; start/stop/status |
| **v0.0.72** | Cost truth + docs gate + spend caps | `cost:audit` measured; caps tested; `docs:check` green; strategy guard |
| v0.0.73 | 8-hour soak | soak report: 0 lost hops, RSS bounded, p50/p95 |
| v0.0.74 | The pruning | census 132 → ~30 dispatched; negative line delta; #317 cancelled |
| v0.0.75 | Public tests + control | a clone runs the pure core; hop detail; real ETA; per-god chats |
| v0.0.76 | Measured 60 FPS + renderer | `fps:probe` p50 ≥ 58 on four surfaces; 24h uptime; Mark + Atelier |
| v0.0.77 | AIME 79/79 | frozen plan finished; per-hop report; 0 unnamed parks |
| v0.0.78 | Distribution + first external user | one human issue; one campaign on another machine |
| v0.0.79 | Checkpoint 8 (honest) | independent review confirms 8.0 or says 7.x |
| v0.0.80 | Headless worker < 1.5 GB | RSS measured; campaign 100% headless |
| v0.0.81 | 100-hop + 7 days + external campaign | 100/100; a campaign from another machine published |

## Rules of the climb

1. **Minors only** — never `0.0.x.1`, never skip a number.
2. **No new surface before the 8** — no theme, voice, panel or screen. Extend
   what exists. v0.0.74 must shrink the product.
3. **AIME is the exam, not the workspace** — read-only until the maintainer
   asks.
4. **No claim without a probe** — tokens need a row, FPS needs the probe,
   "running" needs the health probe.
5. **Docs move with the tag** — `npm run docs:check` is part of the gate.
6. **#317 (vendor-all MCP) is cancelled** — the curated 39 tools are the asset.
7. **Evidence is public, raw campaign data is private.**

## v0.0.72 in one screen

- `npx tsx scripts/cost-audit.ts --lane <project>` — tokens, cache hit,
  p50/p95, list value, invoice, null-token gaps.
- `~/.olympus/cost-caps.json` — 5h / weekly / monthly caps on the list value;
  a cap parks the hop by name (`cost-cap-*`).
- `npm run docs:check` — VERSION, README, CHANGELOG, ROADMAP, STABILITY and
  the retired 97% claim are gated.
- Strategy switch while a walk is live → refused with the holder named.

## After v0.1.0 — updates, changelog and the community as part of OLYMPUS

- **Update flow (stable and dev channels).** When a new build is available,
  OLYMPUS asks before updating; the update runs behind the branded animated
  loader with the OLYMPUS mark and a real progress bar. A multilingual,
  simple changelog explains the new features, fixes and known bugs. Stable
  and development channels are separate: the dev channel shows what is being
  built in real time, with an explicit “possible bugs” warning, and never
  silently replaces the stable tag.
- **The community builds the base.** Users can export/import instincts,
  skills, MCPs and vault knowledge as signed build packs; a non-developer can
  publish a pack through the app (upload/push) without touching the repo.
  The OriginKit/reference catalog feeds the same pipeline. Each OLYMPUS learns
  from its own user, and the community can share what worked.
- **Free lanes are community experiments, not a promise.** The official build
  does not ship a “free strategy” that failed the benchmark; the UI makes it
  easy to find/test a community free build and warns about small contexts,
  weak tool use and rate limits. A working free recipe can be pushed back as a
  build pack.
- **The 8-hour night benchmark.** A scheduled overnight campaign produces the
  benchmark/log bundle (workflow, token spend, instincts and knowledge
  learned, per-hop truth) that becomes the evidence for the next model,
  prompt and routing decisions.

## v0.1.0 — the native OLYMPUS app and the real home-screen widget (priority)

The v0.0.85 companion is an installable **PWA**: `/m` and `/m/widget` have
their own themed manifests, icons and service worker, and the phone can add
both to the home screen with the same mark in the active palette. A PWA can
not place a live **home-screen widget** on Android/iOS — the OS only exposes
widgets to native apps. That is a platform limit, not a missing script.

- **Delivery:** a thin Capacitor/TWA wrapper reuses the same `/m` and
  `/m/widget` surfaces (one codebase, no second UI), with **Glance** for the
  Android/Samsung home-screen widget and **WidgetKit** for iOS. The wrapper
  reads the same session token, theme store and notification feed.
- **The widget:** campaign progress, the in-flight hop, the parked reason,
  the next hops and the briefing — read-only, refreshed by WorkManager, with
  one tap opening `/m/widget` (never the PC screen).
- **Notifications:** the wrapper adds true background push (Web Push
  subscription + VAPID, or FCM/APNs) so a settled hop reaches the phone even
  when the PWA process is gone. Until then the PWA notifies while it is
  running; the UI says so explicitly.
- **Acceptance:** installable APK/IPA, themed launcher icon, one widget per
  home screen, background notification on hop done/park, and the same
  briefing in the user's language. The PWA remains the zero-install lane.
