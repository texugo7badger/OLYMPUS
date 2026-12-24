# Owner benchmarks — manual guide (v0.2.13)

This is the manual for measuring the owner's own OLYMPUS runs and publishing only tagged, sanitized numbers. Nothing here is published automatically; the public Mission/guide keeps the aggregate and the local vault keeps the raw evidence.

## 1. Record a run in OLYMPUS

1. Open **Benchmarks** in the app (More → Benchmarks, or the Benchmarks pane).
2. Turn **Recording** on and set a session label (for example `owner-v0.2.13`).
3. Run the fixed task set or a real campaign on the active project; the app flushes one row per `(session, agent)` when the turn goes idle, when recording is toggled off, and best-effort on shutdown.
4. Read the aggregate KPIs (dispatches, tokens, success rate, short-circuit rate, p50/p95 duration) and the per-god and per-demigod breakdowns. Project scope and Global scope are separate.

Raw rows live under `~/OLYMPUS-VAULT/07_Reviews/benchmarks/dispatches.jsonl`. The Mission snapshots live encrypted under `<vault>/07_Reviews/mission` (AES-256-GCM with `~/.olympus/mission.key`, 0600).

## 2. Measure the voice lane

The free neural voice lane is `edge-tts` (TTS) and local `faster-whisper` (STT). Measure from a terminal while the app is running:

```bash
TOKEN=$(cat ~/.olympus/session-token)
# TTS latency + audio bytes per language
curl -s -o /dev/null -w '%{http_code} %{time_total} %{size_download} %header{x-olympus-voice}\n' \
  -X POST -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"text":"Hello, I am Apollo. The plan is ready.","god":"apollo","language":"en"}' \
  http://localhost:3737/api/olympus/voice/speak

# STT round-trip (save the TTS output to a file first)
curl -s -X POST -H "Authorization: Bearer $TOKEN" \
  -F 'audio=@/tmp/voice-en.mp3;filename=voice-en.mp3' -F 'language=en' \
  http://localhost:3737/api/olympus/voice/listen
```

`GET /api/olympus/voice/status` reports `neural`, `stt`, `languages: 9` and the preferred engine. The first STT call loads the Whisper model (cold start); later calls are the warm latency.

## 3. Owner baseline measured for v0.2.13 (2026-12-24)

Tag: **MEASURED** (local host, Linux, 16 GB RAM class, app running on `:3737`). Times are wall-clock seconds from the local API; audio sizes are MP3 bytes.

| Language | TTS status | TTS ms | TTS bytes | Voice |
|---|---|---|---|---|
| pt-BR | 200 | 1714 | 38736 | pt-BR-AntonioNeural |
| en | 200 | 5177 | 19584 | en-US-BrianNeural (Andrew failed → pool fallback) |
| ar | 200 | 2305 | 32544 | ar-SA-HamedNeural |
| ko | 200 | 1480 | 25920 | ko-KR-InJoonNeural |

STT round-trip (`faster-whisper` base, local): pt-BR 13.64 s cold / warm ~4.4–7 s, en 4.54 s, ar 4.39 s, ko 6.96 s; language probability 1.0 on all four; transcripts matched the spoken sentences (minor gender/name variants only).

App/regression evidence for the same cut:

- Focused suites: `v0213-owner-fixes` O1–O21, `voice-lane`, `mobile-companion`, `v0174-features`, `parthenon-live`, `i18n-strict`, `v0212-smart-connection`, `v0211-astra-permission`, `v0210-global-ops`, `v0207-provider-fallback`, `policy`, `go-lane-fallback`, `task-router`, `landing.test.ts`, `v0204-release` — all green.
- Full battery: 288/288 PASS measured on `00cbb501`; the final full run on the release cut was blocked by host swap pressure (97% swap used) in walker tests that wait for RAM by design; the delta after `00cbb501` is covered by the focused suites above.
- AppImage/APK/standalone build evidence is recorded in `public/stable.json` and the GitHub release assets.

## 4. Publish a benchmark (explicit approval only)

1. Copy the sanitized row (numbers only, no project/product names, prompts, paths, credentials or emails).
2. Open the living guide → **Benchmarks** → **Submit benchmark**; the live privacy scanner blocks sensitive findings and the row enters quarantine.
3. Only after the six gates pass does it reach the canonical aggregate. Rejections are documented; duplicates are rejected by fingerprint.
4. Owner rows measured through OLYMPUS carry the `M` (MEASURED) tag; seed/community rows keep their own tags.

## 5. Publish the Mission update

The public guide data is the single source: update `docs/guide.html` (`DTA.v0213`, `DTA.road`, `DTA.bench`), then run:

```bash
node scripts/guide-data.mjs --write-manifest
node scripts/docs-regen.mjs --write
npm run docs:check
npm run guide:check
npm run hygiene
```

Nothing is published without the release commit and the owner's explicit approval.
