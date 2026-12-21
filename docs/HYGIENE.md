# OLYMPUS hygiene

The release gates and the local verification commands.

## Gates

- `npm run hygiene` — 13 deterministic gates: TypeScript, lint, docs, guide,
  docs regen, menu audit, lane audit, strategy sync, i18n audit, repo privacy,
  suite manifest, npm audit and the VS Code extension audit.
- `npm run battery` — the full hermetic suite sweep (`npx tsx` per suite).
  The summary must be `N PASS / 0 FAIL / 0 SKIP`.
- `node scripts/mark-stable.mjs --version X.Y.Z --battery <log>` — records the
  measured battery numbers in `public/stable.json` (refuses on any FAIL).

## UI smokes (CDP, no new dependency)

- Desktop: `npm run shots` captures the clean Apollo hero through CDP.
- Phone `/m`: `npm run smoke:phone` (`scripts/verify-phone-m.mjs`) sets a
  **390x844** viewport, injects the session token through the one-time `#t=`
  fragment, opens `/m` and asserts:
  - the Apollo ring is visible (`[data-mobile-ring]`);
  - the god row (APK full deck) or the Apollo-only web marker is present
    (`[data-mobile-god-row]` / `[data-mobile-apollo-only]`);
  - the campaign state renders with text (`[data-mobile-campaign-state]`);
  - no uncaught exception was logged.

  It reuses an existing CDP endpoint on `CDP_PORT` (default `9273`, for example
  Electron started with `--remote-debugging-port=9273`) or launches a local
  Chromium from `CHROME_BIN` / the Playwright cache. The app must be running
  (`OLYMPUS_URL`, default `http://127.0.0.1:3737`). Exit 0 = smoke green.
