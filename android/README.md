# OLYMPUS Android companion (v0.2.6)

A minimal, dependency-free WebView wrapper (`ai.olympus.mobile`) around the
user's own OLYMPUS host (`/m`). No Gradle, no AndroidX: the release APK is
built with the Android build-tools (`aapt2`, `d8`, `zipalign`, `apksigner`)
and `javac` only.

## Security model

- **HTTP(S)-optional direct pairing (v0.1.74, completed v0.2.4).** The APK
  connects directly to the desktop or VPS over HTTP (LAN/local) or HTTPS
  (tunnel); mixed content is never allowed. The user scans the one-use pairing
  QR, pastes the clipboard link or copies the link from the desktop
  (`http(s)://<host>/m#pair=<code>`); the code lives in the URL fragment and
  POST body (never a query) and is redeemed natively with
  `POST /api/olympus/mobile/session` for a scoped, revocable device credential
  (`oly_device_…`). The desktop session token is never stored or handled.
  Sessions are infinite by default or timed (24 h / 7 d / 30 d), chosen on the
  desktop Mobile companion; the device list can disconnect one or every device,
  and "Disconnect this device" revokes the credential server-side before
  clearing the local vault.
- **Android Keystore.** The device credential is encrypted with AES-256-GCM
  using a key generated in `AndroidKeyStore` (`CredentialVault`). Only the
  ciphertext, IV and paired origin (http or https) live in private SharedPreferences.
- **Profile isolation.** The WebView runs in its own data directory suffix
  (`olympus-mobile`), with file/content access disabled, third-party cookies
  off, Safe Browsing on, geolocation off and no debugging. Cleartext traffic is
  allowed in the manifest only for the user-paired direct connection.
- **Origin binding.** Navigation stays on the paired HTTPS origin; the
  credential is injected into the page's `sessionStorage` + `localStorage`
  before app scripts run (main-document interception for `/m` and `/m/widget`)
  so the webview/PWA persists across reopen without reconnecting.
  A 401/403 clears the vault and returns to the pairing screen.
- **Revocation & sessions.** The desktop lists and revokes paired devices via
  `GET/DELETE /api/olympus/mobile/devices` (`{ deviceId }` or `{ all: true }`);
  device credentials are limited by an exact method/path allowlist
  (`src/lib/mobile-device-access.ts`) and expire automatically when paired with
  a timed session.

## Build

Toolchain on the HD (not in git, not on the SSD):

```
/mnt/games/olympus-android-sdk/
  build-tools/34.0.0/{aapt2,d8,apksigner,zipalign,lib/*,lib64/libc++*}
  platforms/android-34/android.jar
  jdk-17.0.21.1+2/bin/javac
```

Signing key (outside the repository, mode 0600):

```
~/.olympus/android/olympus-release.jks
~/.olympus/android/keystore-password
```

Keep the keystore safe and backed up: Android only installs updates signed by
the same key. `versionCode` is derived from `VERSION` (`major*10000 + minor*100 + patch`).

```bash
bash android/build.sh
# -> dist/olympus-<VERSION>-android.apk (dist/ is gitignored)
# verifies with apksigner verify --verbose --print-certs and aapt2 dump badging
```

Environment overrides: `OLYMPUS_ANDROID_SDK`, `JAVAC`,
`OLYMPUS_ANDROID_KEYDIR`, `OLYMPUS_ANDROID_KEYSTORE`, `OLYMPUS_ANDROID_KEY_ALIAS`.

## Verification

- `apksigner verify --verbose --print-certs dist/olympus-<VERSION>-android.apk`
  → verified with APK Signature Scheme v2/v3, signer `CN=OLYMPUS Mobile`.
- `aapt2 dump badging` → package `ai.olympus.mobile`, minSdk 26, targetSdk 34,
  versionName `<VERSION>`, permissions `android.permission.INTERNET` and
  `android.permission.CAMERA` (camera QR scan) and `android.permission.RECORD_AUDIO`
  (requested on demand for the paired HTTPS companion origin).
- `aapt2 dump xmltree --file AndroidManifest.xml` → `allowBackup=false`,
  `usesCleartextTraffic=true` (HTTPS optional for direct LAN/VPS; tunnel stays HTTPS).

## Setup screen (v0.2.5)

`android/assets/setup.html` is the pairing surface shown when no credential is
stored. On launch it first shows the centered spinning OLYMPUS mark with no
text except the version (the initial APK screen), then reveals the pairing
screen. The mark uses two crossed orbits, a peak and three dots. The pairing screen is localized in 9 languages (en, pt-BR, es, fr, de,
ja, zh, ar — RTL for Arabic — and ko), persists the language/theme in
`localStorage`, follows the selected landing theme palette (olympus, vampire,
celestial, paper, bloom, mint) via `?theme=…&mode=…` or its own theme toggle,
and offers QR camera scanning, clipboard paste, HTTP(S) pairing links, session
guidance and disconnect. It keeps the native bridge contract
(`OlympusApp.redeem`, `disconnect`, `version`, `__olympusSetupMessage`,
`__olympusPairResult`).
