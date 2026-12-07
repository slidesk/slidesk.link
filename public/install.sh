#!/bin/sh
# Installs the SliDesk binary from its GitHub releases:
#
#   curl -fsSL https://slidesk.link/install.sh | sh
#
# SLIDESK_VERSION=2.26.0     a given release instead of the latest
# SLIDESK_INSTALL_DIR=~/bin  where to put it (default: ~/.local/bin)
#
# Windows: download slidesk_windows.zip from
# https://github.com/slidesk/slidesk/releases/latest

# everything runs from main, called on the last line: a download cut short
# runs nothing
set -eu

REPO="https://github.com/slidesk/slidesk/releases"

fail() {
  echo "slidesk: $*" >&2
  exit 1
}

download() {
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL -o "$2" "$1"
  elif command -v wget >/dev/null 2>&1; then
    wget -q -O "$2" "$1"
  else
    fail "curl or wget is needed"
  fi
}

main() {
  case "$(uname -s)" in
    Darwin) os=mac ;;
    Linux) os=linux ;;
    *) fail "$(uname -s) is not supported here, see $REPO/latest" ;;
  esac
  case "$(uname -m)" in
    x86_64 | amd64) arch=amd ;;
    arm64 | aarch64) arch=arm ;;
    *) fail "$(uname -m) is not supported, see $REPO/latest" ;;
  esac
  # the names of the release files
  case "$os-$arch" in
    mac-arm) suffix=mac ;;
    mac-amd) suffix=mac_intel ;;
    linux-*) suffix="linux-$arch" ;;
  esac

  if [ -n "${SLIDESK_VERSION:-}" ]; then
    url="$REPO/download/$SLIDESK_VERSION/slidesk_$suffix.tar.gz"
  else
    url="$REPO/latest/download/slidesk_$suffix.tar.gz"
  fi
  dir="${SLIDESK_INSTALL_DIR:-$HOME/.local/bin}"

  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  echo "Downloading $url"
  download "$url" "$tmp/slidesk.tar.gz" || fail "the download failed"
  tar -xzf "$tmp/slidesk.tar.gz" -C "$tmp" || fail "the archive cannot be read"
  [ -f "$tmp/slidesk_$suffix" ] || fail "slidesk_$suffix is not in the archive"

  mkdir -p "$dir"
  mv "$tmp/slidesk_$suffix" "$dir/slidesk"
  chmod +x "$dir/slidesk"
  echo "SliDesk installed in $dir/slidesk"

  case ":$PATH:" in
    *":$dir:"*) ;;
    *) echo "Add $dir to your PATH, for instance in your shell profile:
  export PATH=\"$dir:\$PATH\"" ;;
  esac
  echo
  echo "Get started:  slidesk create my-talk && cd my-talk && slidesk"
}

main "$@"
