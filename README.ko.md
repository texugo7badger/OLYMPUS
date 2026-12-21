# OLYMPUS — 열 명의 신, 하나의 살아 있는 기계

<img src="public/header.svg" alt="OLYMPUS" width="100%">

<p align="center">
  <a href="README.md"><img src="public/diagrams/lang-en.svg" alt="English" height="26"></a>
  <a href="README.pt-BR.md"><img src="public/diagrams/lang-pt-BR.svg" alt="Português" height="26"></a>
  <a href="README.es.md"><img src="public/diagrams/lang-es.svg" alt="Español" height="26"></a>
  <a href="README.fr.md"><img src="public/diagrams/lang-fr.svg" alt="Français" height="26"></a>
  <a href="README.de.md"><img src="public/diagrams/lang-de.svg" alt="Deutsch" height="26"></a>
  <a href="README.ja.md"><img src="public/diagrams/lang-ja.svg" alt="日本語" height="26"></a>
  <a href="README.zh.md"><img src="public/diagrams/lang-zh.svg" alt="中文" height="26"></a>
  <a href="README.ar.md"><img src="public/diagrams/lang-ar.svg" alt="العربية" height="26"></a>
  <a href="README.ko.md"><img src="public/diagrams/lang-ko.svg" alt="한국어" height="26"></a>
</p>

<sub>OLYMPUS v0.2.4 · README.ko.md</sub>

> **v0.2.4 — Mobile overhaul (Apollo-Global-first /m, Apollo-only web/APK), theme-aware APK setup with splash + QR/paste, infinite/timed sessions, device/session management and repo privacy audit**
>
> [살아 있는 가이드 열기 →](https://olympus.7badger.com/mission/) · [Releases](https://github.com/texugo7badger/OLYMPUS/releases/latest) · [Issues](https://github.com/texugo7badger/OLYMPUS/issues)

## 설치

Linux x86_64 AppImage, Node.js 불필요. Windows는 WSL2로, macOS는 Linux VM 안에서 실행합니다 — 둘 다 가이드에 설명되어 있습니다.

```bash
chmod +x OLYMPUS-*.AppImage
./OLYMPUS-*.AppImage
```

Or run from source with Node.js 22 LTS:

```bash
git clone https://github.com/texugo7badger/OLYMPUS.git
cd OLYMPUS
node scripts/seed-node-headers.mjs
npm ci
npm run build:app
npm start
```

Quick Start translations: [Português (Brasil)](docs/quickstart/pt-BR.md) · [Español](docs/quickstart/es.md)

### Troubleshooting

- **Wayland/X11 launch flags and the chrome-sandbox warning.** If the AppImage does not start on Wayland, try `./OLYMPUS-*.AppImage --ozone-platform=wayland` (or `--ozone-platform=x11`). If Chromium reports a `chrome-sandbox` SUID error, launch that run with `--no-sandbox`; if FUSE is unavailable, use `./OLYMPUS-*.AppImage --appimage-extract-and-run`.
- **A project that sets `frame-ancestors 'none'` (AIME is one) cannot be embedded in the preview iframe.** Open it in your browser instead: start the project's dev server and use the preview's open-externally link (or browse `http://127.0.0.1:<port>` directly). OLYMPUS does not bypass the site's framing policy.
- **Where provider keys live.** OpenCode keeps provider keys locally in `~/.local/share/opencode/auth.json`; OLYMPUS never receives or stores them. Connect with the exact flow: run `olympus opencode`, run `/connect` inside OpenCode, close OpenCode, then open OLYMPUS.

<p align="center"><img src="public/diagrams/guide-en.svg" alt="OLYMPUS quick start" width="100%"></p>

## 개요

OLYMPUS는 인간의 의도를 검증된 실행으로 바꿉니다. 열 명의 신이 계획하고 위임하며 작업을 증명하고, 결정론적 척추가 플래너 크기의 홉을 걸으며 산출물을 디스크에 기록합니다. 결정하는 것은 검증이지 서술된 주장이 아닙니다.

## 화면

<a href="screenshots/olympus.png"><img src="screenshots/olympus.png" width="100%" alt="OLYMPUS — the fullscreen Apollo stage, the quiet dock and the brain box" /></a>

<sub>Shell 2.0: 하나의 전체 화면 무대, 조용한 독, 그리고 상자 속의 브레인.</sub>

<p align="center"><img src="public/diagrams/screens-en.svg" alt="OLYMPUS screens" width="100%"></p>

All themes: [screenshots/THEMES.md](screenshots/THEMES.md).

## walk 실행 방식

먼저 계약, 그다음 올바른 레인에서 작은 홉을 걷는 결정론적 척추. 모든 홉은 디스크에 기록하고, 게이트는 판단 전에 실행되며, 정지는 디스크에서 재개됩니다. 표면마다 작성자는 하나.

<p align="center"><img src="public/diagrams/core-flow-en.svg" alt="OLYMPUS core flow" width="100%"></p>

## 비용

<p align="center"><img src="public/diagrams/economy-flow.svg" alt="OLYMPUS token economy" width="100%"></p>

USD가 기준이며 모든 숫자에는 태그가 붙습니다. 가이드에 측정된 원장, 가격 스냅샷, 예산 계산이 있고 앱이 상한을 강제합니다.

## 최신 버전

**v0.2.4 — Mobile overhaul (Apollo-Global-first /m, Apollo-only web/APK), theme-aware APK setup with splash + QR/paste, infinite/timed sessions, device/session management and repo privacy audit**

**모드:** ECO(기본) · BALANCED · BURN. BURN은 명시적이며 세션 범위이고 `olympus.json`이 보호하며 지출 상한을 절대 우회하지 않습니다. 클린 설치는 MCP 0개와 스킬 0개를 포함하며, 도구는 Market에서 지연 선택 설치합니다.

전체 기록: [CHANGELOG.md](CHANGELOG.md). 측정 세부 정보는 미션에 있습니다.

## 테스트 및 증거

**271 PASS / 0 FAIL / 0 declared skip across 271 suites**

The public core runs in CI; tracked-local suites need the live app/vault and declare their reason in the suite manifest. `npm run hygiene -- --battery` runs the fourteen gates. The 100-hop certification passed (100/100); the 8-hour soak is **not claimed**. Read the [living guide](https://olympus.7badger.com/mission/).

## 문서

저장소에는 게이트 문서만 남습니다. 살아 있는 가이드가 매뉴얼입니다: 흐름, 비용, 벤치마크, 로드맵, 커뮤니티 교환.

| Document | Description |
|---|---|
| [AGENTS.md](AGENTS.md) | The 10 gods, the 61 demigods and the agent rules |
| [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md) | How to contribute and how to report a vulnerability |
| [ROADMAP.md](ROADMAP.md) · [CHANGELOG.md](CHANGELOG.md) | Forward plan and full release history |
| [CREDITS.md](CREDITS.md) · [CLA.md](CLA.md) | Upstream projects and the Contributor License Agreement |
| [the living guide](https://olympus.7badger.com/mission/) | Flows, costs, benchmarks, roadmap, community exchange |
| [Open data](https://olympus.7badger.com/data/olympus.json) | The guide data block as JSON, gzip and Brotli, with SHA-256 |

## 후원

OLYMPUS가 시간을 아껴 준다면 프로젝트를 후원해 주세요: [Ko-fi](https://ko-fi.com/G4H521S5GK) · [Livepix](https://livepix.gg/texugo7badger).

## 라이선스

AGPL-3.0-or-later. OLYMPUS is free to use, modify, distribute and host; network use triggers the AGPL source obligation. The future open-core edition is a separate MIT repository, private while in development.
