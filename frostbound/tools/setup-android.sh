#!/usr/bin/env bash
# Εγκαθιστά το Android SDK στο ~/android-sdk και δημιουργεί το κλειδί υπογραφής
# στο ~/.frostbound/ (εκτός repo). Ασφαλές να τρέξει πολλές φορές.
set -euo pipefail
SDK="${ANDROID_HOME:-$HOME/android-sdk}"
TOOLS_ZIP_URL="https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip"

if [ ! -x "$SDK/cmdline-tools/latest/bin/sdkmanager" ]; then
  mkdir -p "$SDK/cmdline-tools"
  tmp="$(mktemp -d)"
  curl -fsSL -o "$tmp/tools.zip" "$TOOLS_ZIP_URL"
  unzip -q "$tmp/tools.zip" -d "$tmp"
  rm -rf "$SDK/cmdline-tools/latest"
  mv "$tmp/cmdline-tools" "$SDK/cmdline-tools/latest"
  rm -rf "$tmp"
fi

SDKM="$SDK/cmdline-tools/latest/bin/sdkmanager"
yes | "$SDKM" --sdk_root="$SDK" --licenses >/dev/null || true
"$SDKM" --sdk_root="$SDK" "platform-tools" "platforms;android-35" "build-tools;35.0.0" "build-tools;34.0.0" >/dev/null

KEYDIR="$HOME/.frostbound"
if [ ! -f "$KEYDIR/release.jks" ]; then
  mkdir -p "$KEYDIR" && chmod 700 "$KEYDIR"
  pass="$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24)"
  keytool -genkeypair -keystore "$KEYDIR/release.jks" -alias frostbound \
    -keyalg RSA -keysize 2048 -validity 10000 -storepass "$pass" -keypass "$pass" \
    -dname "CN=Frostbound" >/dev/null 2>&1
  printf '%s' "$pass" > "$KEYDIR/pass" && chmod 600 "$KEYDIR/pass"
  echo "NEW_KEYSTORE=1"
fi
echo "ANDROID_SDK=$SDK"
