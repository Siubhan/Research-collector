#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
version=$(node -p "require('./manifest.json').version")
mkdir -p web-ext-artifacts
out="web-ext-artifacts/research-collector-$version.zip"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
zip -q "$tmp/addon.zip" manifest.json theme.css locale.js ui.js icons/*.png \
  background/*.js sidebar/*.{js,html,css} popup/*.{js,html,css} options/*.{html,css} _locales/*/messages.json
unzip -tq "$tmp/addon.zip"
mv "$tmp/addon.zip" "$out"
echo "$out"

if [[ "${1:-}" == "--opera" ]]; then
  mkdir "$tmp/opera"
  unzip -q "$out" -d "$tmp/opera"
  node scripts/opera.cjs "$tmp/opera"
  (cd "$tmp/opera" && zip -qr ../opera.zip .)
  unzip -tq "$tmp/opera.zip"
  out="web-ext-artifacts/research-collector-opera-$version.zip"
  mv "$tmp/opera.zip" "$out"
  echo "$out"
fi
