#!/usr/bin/env bash
# Decode ANDROID_KEYSTORE_BASE64 → file for Gradle release signing (CI only).
# Usage: decode-keystore.sh /path/to/chetmedia-release.jks
# Never commit the keystore or base64 secret value.
set -euo pipefail

OUT="${1:?usage: decode-keystore.sh <out.jks>}"
if [[ -z "${ANDROID_KEYSTORE_BASE64:-}" ]]; then
  echo "ANDROID_KEYSTORE_BASE64 is empty — cannot decode keystore." >&2
  exit 1
fi

mkdir -p "$(dirname "$OUT")"
echo "$ANDROID_KEYSTORE_BASE64" | base64 -d > "$OUT"
chmod 600 "$OUT"
echo "Wrote keystore: $OUT"
