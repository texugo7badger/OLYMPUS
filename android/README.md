# OLYMPUS Android companion (v0.1.57)

A minimal, dependency-free WebView wrapper (`ai.olympus.mobile`) around the
user's own OLYMPUS host (`/m`). No Gradle, no AndroidX: the release APK is
built with the Android build-tools (`aapt2`, `d8`, `zipalign`, `apksigner`)
and `javac` only.

## Security model

- **HTTPS-only pairing.** Cleartext traffic is disabled in the manifest
  (`usesCleartextTraffic="false"`) and mixed content is never allowed. The
  user pastes the one-use pairing link (`https://<host>/m#pair=<code>`) from
  the desktop's HTTPS tunnel; the app redeems it natively with
  `POST /api/olympus/mobile/session` and receives a scoped device credential
  (`oly_device_…`). The desktop session token is never stored or handled.
- **Android Keystore.** The device credential is encrypted with AES-256-GCM
  using a key generated in `AndroidKeyStore` (`CredentialVault`). Only the
  ciphertext, IV and paired HTTPS origin live in private SharedPreferences.
- **Profile isolation.** The WebView runs in its own data directory suffix
  (`olympus-mobile`), with file/content access disabled, third-party cookies
  off, Safe Browsing on, geolocation off and no debugging.
- **Origin binding.** Navigation stays on the paired HTTPS origin; the
  credential is injected into the page's tab-scoped `sessionStorage` before
  app scripts run (main-document interception for `/m` and `/m/widget`).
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
  `usesCleartextTraffic=false`.

## Device test (pending)

No Android device/emulator or `adb` is available on this host, so the APK has
not been installed on a physical device. Manual acceptance once a device is
available:

1. Install `dist/olympus-0.1.57-android.apk` (`adb install` or sideload).
2. On the desktop: OLYMPUS → Mobile companion → start the HTTPS tunnel → copy
   the HTTPS pairing link.
3. In the app: paste the link → Pair device → the companion opens `/m` on the
   paired origin without asking for a token.
4. Verify the credential survives an app restart (Keystore decrypt), that a
   revoked device is rejected (desktop `DELETE /api/olympus/mobile/devices`),
   and that reinstalling/updating with the same keystore keeps the pairing.
5. Verify an `http://` link is refused and that no desktop session token is
   stored on the device.
