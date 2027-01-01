#!/usr/bin/env bash
# Downloads the exact ThunderID and cloudflared versions CivicTrust LK uses
# into runtime/, after checking each file's SHA-256 checksum.
#
# It never overwrites an existing install, because runtime/thunderid also holds
# the signing keys and database. Nothing in runtime/ may be committed.
set -euo pipefail

THUNDERID_VERSION="1.1.2"
CLOUDFLARED_VERSION="2026.12.2"

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
RUNTIME="$ROOT/runtime"

case "$(uname -s)-$(uname -m)" in
  Darwin-arm64)
    TID_PLATFORM="macos-arm64"
    TID_SHA="9a19035ec8f78a5e636762d0b6d33e38abd79ed1a215407e83a880984905b1aa"
    CF_FILE="cloudflared-darwin-arm64.tgz"
    CF_SHA="9a01239dc2fbdb1af4b7ea7230db612069ae2e6a2ca4466ee70e18b04b7156e3" ;;
  Darwin-x86_64)
    TID_PLATFORM="macos-x64"
    TID_SHA="b2cd48c819e846f815637fd47f0c12af88a08405a23c630103e79751056525e2"
    CF_FILE="cloudflared-darwin-amd64.tgz"
    CF_SHA="f64432dc7b116f78f70853900cc2bb2fd8bc2d9b38acd704b23dcdce2cacfa97" ;;
  Linux-x86_64)
    TID_PLATFORM="linux-x64"
    TID_SHA="6f192e9e19b85864123ad70acd1c84d4d7b3b841003e1f769c1c9fa4d4a22688"
    CF_FILE="cloudflared-linux-amd64"
    CF_SHA="758796d8fdea3c095a6899865e50a7a80b99d12d63a6e0e881ac14dcb1da51c2" ;;
  Linux-aarch64)
    TID_PLATFORM="linux-arm64"
    TID_SHA="b988b44942c38c682e0e2fa6f4ed9f53f51cf99f1b820fb7243da06693cd8de8"
    CF_FILE="cloudflared-linux-arm64"
    CF_SHA="4dcab96c353485a9b7f3919c2762f2875560553469460c821a696b6f16e2d947" ;;
  *)
    echo "Unsupported system: $(uname -s) $(uname -m)" >&2; exit 1 ;;
esac

for tool in curl unzip tar; do
  command -v "$tool" >/dev/null || { echo "Please install $tool first." >&2; exit 1; }
done

sha256() {
  if command -v sha256sum >/dev/null; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d' ' -f1
}

# download URL FILE EXPECTED_SHA256
download() {
  echo "Downloading $(basename "$2")..."
  curl -fL --proto '=https' --retry 3 --progress-bar -o "$2" "$1"
  local actual; actual="$(sha256 "$2")"
  if [ "$actual" != "$3" ]; then
    echo "Checksum mismatch for $(basename "$2"). Nothing was installed." >&2
    echo "  expected $3" >&2
    echo "  got      $actual" >&2
    exit 1
  fi
  echo "Checksum OK."
}

mkdir -p "$RUNTIME/bin"
TMP="$(mktemp -d "$RUNTIME/.download.XXXXXX")"
trap 'rm -rf "$TMP"' EXIT

if [ -e "$RUNTIME/thunderid" ]; then
  echo "ThunderID is already in runtime/thunderid. Left unchanged."
else
  NAME="thunderid-$THUNDERID_VERSION-$TID_PLATFORM"
  download "https://github.com/thunder-id/thunderid/releases/download/v$THUNDERID_VERSION/$NAME.zip" \
    "$TMP/$NAME.zip" "$TID_SHA"
  unzip -q "$TMP/$NAME.zip" -d "$TMP/thunderid"
  [ -f "$TMP/thunderid/$NAME/setup.sh" ] || { echo "Unexpected layout inside $NAME.zip" >&2; exit 1; }
  mv "$TMP/thunderid/$NAME" "$RUNTIME/thunderid"
  echo "ThunderID $THUNDERID_VERSION installed."
fi

if [ -e "$RUNTIME/bin/cloudflared" ]; then
  echo "cloudflared is already in runtime/bin. Left unchanged."
else
  download "https://github.com/cloudflare/cloudflared/releases/download/$CLOUDFLARED_VERSION/$CF_FILE" \
    "$TMP/$CF_FILE" "$CF_SHA"
  case "$CF_FILE" in
    *.tgz) tar -xzf "$TMP/$CF_FILE" -C "$TMP" cloudflared ;;
    *)     mv "$TMP/$CF_FILE" "$TMP/cloudflared" ;;
  esac
  chmod +x "$TMP/cloudflared"
  mv "$TMP/cloudflared" "$RUNTIME/bin/cloudflared"
  echo "cloudflared $CLOUDFLARED_VERSION installed."
fi

echo "Done. Everything is in runtime/."
