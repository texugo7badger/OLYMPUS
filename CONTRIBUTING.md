# Contributing to OLYMPUS

OLYMPUS is AGPL-3.0-or-later. Contributions are welcome under the [CLA](CLA.md).

## Ground rules

- One version, one theme, one PR: keep changes small and tied to the roadmap (`ROADMAP.md`).
- The living guide (`docs/guide.html`) is the manual; keep root docs minimal.
- Kernel files (`walker.ts`, deterministic gates, budget/quota policy, `cost-caps.ts`) change only when the version explicitly says so.
- No claim without a probe or a test. Docs and manifests move in the same commit as the behavior.

## Branch workflow

- `dev` is the integration branch. All development and testing happens on `dev` (or short-lived branches cut from `dev`).
- `main` is release-only. Changes reach `main` through a pull request from `dev` after CI is green; direct pushes are blocked by the `Protect Main` ruleset.
- `main` requires the `core`, `f0` and `privacy` checks, a pull request, resolved review threads, and forbids force pushes and deletion. `dev` forbids force pushes and deletion, and CI runs on every push to `dev`. The scheduled badge refresh commits to `dev`, so it follows the same path to `main`.
- Never commit secrets, private vault data, host paths or real prompts. Report security issues privately per [SECURITY.md](SECURITY.md).

## Local setup

```bash
git clone https://github.com/texugo7badger/OLYMPUS.git
cd OLYMPUS
node scripts/seed-node-headers.mjs
npm ci
npm run build:app
npm start
```

Node.js 22 LTS is required. The packaged app is Linux x86_64 AppImage; Windows uses WSL2 and macOS a Linux VM.

## Checks before opening a PR

```bash
npx tsc --noEmit
npm run i18n:audit
npm run docs:check
npm run f0:check
npm run hygiene -- --battery
```

- Add or update the test that proves the change (`scripts/*.test.*`).
- Update `CHANGELOG.md`, `ROADMAP.md`, the guide data block and localized READMEs when behavior or version changes.
- Never commit secrets, private vault data, host paths or real prompts.
- Report security issues privately per [SECURITY.md](SECURITY.md).
