#!/bin/bash
# Marketim Android APK derleme betiği (Ubuntu: apt install aapt zipalign apksigner dalvik-exchange android-sdk-platform-23 openjdk-17+)
# android-all.jar: https://repo.maven.apache.org/maven2/org/robolectric/android-all/13-robolectric-9030017/android-all-13-robolectric-9030017.jar
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
ALL="${ANDROID_ALL_JAR:-/tmp/apkb/android-all.jar}"
PLATFORM=/usr/lib/android-sdk/platforms/android-23/android.jar
OUT="${1:-$HERE/../indir/Marketim.apk}"
W="$(mktemp -d)"
mkdir -p "$W/classes" "$W/assets"
cp "$HERE/../masaustu/index.html" "$W/assets/index.html"
javac --release 8 -nowarn -cp "$ALL" -d "$W/classes" $(find "$HERE/src" -name '*.java')
dalvik-exchange --dex --min-sdk-version=29 --output="$W/classes.dex" "$W/classes"
aapt package -f -M "$HERE/AndroidManifest.xml" -S "$HERE/res" -A "$W/assets" -I "$PLATFORM" \
  --min-sdk-version 29 --target-sdk-version 29 --version-code 1 --version-name 1.0 -F "$W/unsigned.apk"
(cd "$W" && aapt add unsigned.apk classes.dex >/dev/null)
zipalign -p -f 4 "$W/unsigned.apk" "$W/aligned.apk"
[ -f "$HERE/marketim.keystore" ] || keytool -genkeypair -keystore "$HERE/marketim.keystore" -alias marketim -keyalg RSA -keysize 2048 -validity 10000 -storepass marketim -keypass marketim -dname "CN=Marketim, O=Marketim, C=TR"
apksigner sign --v2-signing-enabled true --v3-signing-enabled true --ks "$HERE/marketim.keystore" --ks-pass pass:marketim --key-pass pass:marketim --out "$OUT" "$W/aligned.apk"
apksigner verify --verbose "$OUT" | head -6
rm -rf "$W"
ls -la "$OUT"
