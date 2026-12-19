#!/usr/bin/env bash
# OLYMPUS Android APK build — v0.1.57.
#
# Builds the signed release APK without Gradle, using only the minimal SDK
# toolchain kept on the HD (/mnt/games):
#   $OLYMPUS_ANDROID_SDK/build-tools/34.0.0/{aapt2,d8,apksigner,zipalign}
#   $OLYMPUS_ANDROID_SDK/platforms/android-34/android.jar
#
# Signing keystore lives OUTSIDE the repository (default
# ~/.olympus/android/olympus-release.jks, mode 0600, password file 0600).
# Output: dist/olympus-<VERSION>-android.apk (dist/ is gitignored).
#
# Usage: bash android/build.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SDK="${OLYMPUS_ANDROID_SDK:-/mnt/games/olympus-android-sdk}"
BT="$SDK/build-tools/34.0.0"
ANDROID_JAR="$SDK/platforms/android-34/android.jar"
for bin in "$BT/aapt2" "$BT/d8" "$BT/apksigner" "$BT/zipalign" "$ANDROID_JAR"; do
  if [ ! -e "$bin" ]; then
    echo "android/build: missing toolchain file $bin (set OLYMPUS_ANDROID_SDK)" >&2
    exit 1
  fi
done
JAVAC="${JAVAC:-}"
if [ -z "$JAVAC" ]; then
  if command -v javac >/dev/null 2>&1; then
    JAVAC="$(command -v javac)"
  else
    JAVAC="$(ls -d "$SDK"/jdk-17*/bin/javac 2>/dev/null | head -1 || true)"
  fi
fi
if [ -z "$JAVAC" ] || [ ! -x "$JAVAC" ]; then
  echo "android/build: javac not found (set JAVAC or install a JDK under $SDK/jdk-17*)" >&2
  exit 1
fi

export LD_LIBRARY_PATH="$BT/lib64${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"

VERSION="$(tr -d '[:space:]' < "$ROOT/VERSION" | sed 's/^v//')"
IFS=. read -r MAJOR MINOR PATCH <<< "$VERSION"
VERSION_CODE=$((10#${MAJOR:-0} * 10000 + 10#${MINOR:-0} * 100 + 10#${PATCH:-0}))
OUT_DIR="$ROOT/dist"
OUT_APK="$OUT_DIR/olympus-$VERSION-android.apk"

KEYDIR="${OLYMPUS_ANDROID_KEYDIR:-$HOME/.olympus/android}"
KEYSTORE="${OLYMPUS_ANDROID_KEYSTORE:-$KEYDIR/olympus-release.jks}"
PASSFILE="$KEYDIR/keystore-password"
ALIAS="${OLYMPUS_ANDROID_KEY_ALIAS:-olympus}"

umask 077
mkdir -p "$KEYDIR" "$OUT_DIR"
if [ ! -f "$KEYSTORE" ]; then
  echo "android/build: creating release keystore at $KEYSTORE (keep it safe; updates require the same key)"
  PASS="$(node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))")"
  printf '%s\n' "$PASS" > "$PASSFILE"
  chmod 600 "$PASSFILE"
  keytool -genkeypair -v \
    -keystore "$KEYSTORE" -storetype PKCS12 \
    -alias "$ALIAS" -keyalg RSA -keysize 4096 -validity 10000 \
    -dname "CN=OLYMPUS Mobile, OU=OLYMPUS, O=OLYMPUS, C=BR" \
    -storepass "$PASS" -keypass "$PASS" >/dev/null 2>&1
  chmod 600 "$KEYSTORE"
fi
if [ ! -f "$PASSFILE" ]; then
  echo "android/build: missing keystore password file $PASSFILE" >&2
  exit 1
fi

WORK="${TMPDIR:-/tmp/opencode}/olympus-android-build-$$"
mkdir -p "$WORK/gen" "$WORK/classes" "$WORK/dex"
trap 'rm -rf "$WORK"' EXIT

echo "android/build: v$VERSION (versionCode $VERSION_CODE)"
"$BT/aapt2" compile --dir "$ROOT/android/res" -o "$WORK/res.zip"
"$BT/aapt2" link \
  -o "$WORK/base.apk" \
  -I "$ANDROID_JAR" \
  --manifest "$ROOT/android/AndroidManifest.xml" \
  -A "$ROOT/android/assets" \
  --java "$WORK/gen" \
  --min-sdk-version 26 \
  --target-sdk-version 34 \
  --version-code "$VERSION_CODE" \
  --version-name "$VERSION" \
  "$WORK/res.zip"

find "$ROOT/android/java" "$WORK/gen" -name '*.java' > "$WORK/sources.txt"
"$JAVAC" -encoding UTF-8 -source 8 -target 8 -Xlint:-options \
  -bootclasspath "$ANDROID_JAR" -classpath "$ANDROID_JAR" \
  -d "$WORK/classes" @"$WORK/sources.txt"

find "$WORK/classes" -name '*.class' > "$WORK/classes.txt"
"$BT/d8" --release --lib "$ANDROID_JAR" --output "$WORK/dex" @"$WORK/classes.txt"

(cd "$WORK/dex" && zip -q -X "$WORK/base.apk" classes.dex)
"$BT/zipalign" -f 4 "$WORK/base.apk" "$WORK/aligned.apk"
"$BT/apksigner" sign \
  --ks "$KEYSTORE" --ks-key-alias "$ALIAS" \
  --ks-pass "file:$PASSFILE" \
  --out "$OUT_APK" "$WORK/aligned.apk"
"$BT/apksigner" verify --verbose --print-certs "$OUT_APK" | sed -n '1,12p'
"$BT/aapt2" dump badging "$OUT_APK" | sed -n '1,4p'
sha256sum "$OUT_APK"
echo "android/build: wrote $OUT_APK"
