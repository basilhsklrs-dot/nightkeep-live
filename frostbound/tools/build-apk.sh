#!/usr/bin/env bash
# Χτίζει και υπογράφει το APK: bash tools/build-apk.sh <έκδοση π.χ. 0.1.0>
# Αποτέλεσμα: out/frostbound-<έκδοση>.apk. Θέλει πρώτα: bash tools/setup-android.sh
set -euo pipefail
cd "$(dirname "$0")/.."
VER="${1:?δώσε έκδοση, π.χ. 0.1.0}"
[[ "$VER" =~ ^([0-9]+)\.([0-9]+)\.([0-9]+)$ ]] || { echo "μη έγκυρη έκδοση: $VER" >&2; exit 1; }
CODE=$(( BASH_REMATCH[1] * 10000 + BASH_REMATCH[2] * 100 + BASH_REMATCH[3] ))
export ANDROID_HOME="${ANDROID_HOME:-$HOME/android-sdk}"
BT="$ANDROID_HOME/build-tools/35.0.0"
KS="$HOME/.frostbound/release.jks"
[ -f "$KS" ] || { echo "λείπει το κλειδί: τρέξε bash tools/setup-android.sh" >&2; exit 1; }

npm run build --silent
npx cap sync android >/dev/null
echo "sdk.dir=$ANDROID_HOME" > android/local.properties
(cd android && ./gradlew -q assembleRelease -PfbVersionCode="$CODE" -PfbVersionName="$VER")

mkdir -p out
UNSIGNED=android/app/build/outputs/apk/release/app-release-unsigned.apk
"$BT/zipalign" -f -p 4 "$UNSIGNED" out/aligned.apk
"$BT/apksigner" sign --ks "$KS" --ks-key-alias frostbound --ks-pass "file:$HOME/.frostbound/pass" \
  --out "out/frostbound-$VER.apk" out/aligned.apk
rm -f out/aligned.apk out/*.idsig
"$BT/apksigner" verify "out/frostbound-$VER.apk"
echo "APK=$(pwd)/out/frostbound-$VER.apk"
