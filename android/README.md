# OLYMPUS Android companion (v0.1.74)

A minimal, dependency-free WebView wrapper (`ai.olympus.mobile`) around the
user's own OLYMPUS host (`/m`). No Gradle, no AndroidX: the release APK is
built with the Android build-tools (`aapt2`, `d8`, `zipalign`, `apksigner`)
and `javac` only.

## Security model

- **HTTPS-optional direct pairing (v0.1.74).** The APK connects directly to the
  desktop or VPS over HTTP (LAN/local) or HTTPS (tunnel); mixed content is
  never allowed. The user scans the one-use pairing QR / pastes the link
  (`http(s)://<host>/m#pair=<code>`); the code lives in the URL fragment and
  POST body (never a query) and is redeemed natively with
  `POST /api/olympus/mobile/session` for a scoped, revocable device credential
  (`oly_device_…`). The desktop session token is never stored or handled.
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
- **Revocation.** The desktop lists and revokes paired devices via
  `GET/DELETE /api/olympus/mobile/devices`; device credentials are limited by
  an exact method/path allowlist (`src/lib/mobile-device-access.ts`).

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
  versionName `<VERSION>`, only `android.permission.INTERNET`.
- `aapt2 dump xmltree --file AndroidManifest.xml` → `allowBackup=false`,
  `usesCleartextTraffic=true` (HTTPS optional for direct LAN/VPS; tunnel stays HTTPS).

## Setup screen (v0.1.59)

`android/assets/setup.html` is the pairing surface shown when no credential is
stored. It is localized in 8 languages (en, pt-BR, es, fr, de, ja, zh, ar —
RTL for Arabic), persists the language and theme in `localStorage`, and offers
an explicit dark/light theme toggle that starts from the system preference.
It uses OLYMPUS palette tokens (gold/cyan/green on dark, warm paper on light)
and keeps the native bridge contract (`OlympusApp.redeem`, `disconnect`,
`__olympusSetupMessage`, `__olympusPairResult`).

**Crash fixed on API 34:** `WebView.setDataDirectorySuffix("olympus-mobile")`
was called from `OlympusActivity.onCreate`, which throws
`IllegalStateException: Can't set data directory suffix: WebView already
initialized` when the platform initializes WebView first. It now runs in
`OlympusApp.onCreate` (registered as `android:name=".OlympusApp"`) before any
WebView exists, with a guarded fallback so the app never crashes if the
platform got there first.

## Emulator test (v0.1.59)

v0.1.61 rebuilds the same emulator-verified setup screen with versionCode 161 and Korean added to the setup languages (9 languages). The 0.1.59 APK was installed and exercised on a headless Android 34 AVD
(`google_apis/x86_64`, KVM, `pixel_5`, AVD home on the HD):

```bash
export ANDROID_SDK_ROOT=/mnt/games/olympus-android-sdk
export ANDROID_AVD_HOME=/mnt/games/olympus-android-avd
export PATH="$ANDROID_SDK_ROOT/platform-tools:$ANDROID_SDK_ROOT/emulator:$PATH"
avdmanager create avd -n olympus-34 -k "system-images;android-34;google_apis;x86_64" -d pixel_5
emulator -avd olympus-34 -no-window -no-audio -no-boot-anim -gpu swiftshader_indirect -accel on -memory 2048 -no-snapshot &
adb wait-for-device
adb install -r dist/olympus-0.1.59-android.apk
adb shell am start -n ai.olympus.mobile/.OlympusActivity
adb exec-out screencap -p > setup.png
```

Verified on the emulator: cold start renders the setup screen (no crash),
empty-link validation message appears, language switch to Português and
العربية (RTL) re-renders and re-translates live messages, and the theme toggle
switches dark/light and persists. Captures:
`screenshots/android/setup-en-dark.png`, `setup-en-light.png`,
`setup-ar-dark.png`.

Still pending on a real device + HTTPS host: full pairing round-trip
(`/m#pair=…`), Keystore persistence across restart, revocation via
`DELETE /api/olympus/mobile/devices`, and in-place update with the same
keystore. Direct `http://` links are accepted for LAN/VPS pairing (HTTPS remains
supported and recommended for tunnels).
