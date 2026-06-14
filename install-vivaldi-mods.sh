#!/usr/bin/env bash
# install-vivaldi-mods.sh
# (Re)installs the workspace-theme-switcher into Vivaldi's app bundle.
# Run after any Vivaldi update.
#
# Source files live in $MODS_DIR (default: directory of this script).
# Target is auto-detected from the newest version inside Vivaldi.app.

set -euo pipefail

MODS_DIR="${MODS_DIR:-$(cd "$(dirname "$0")" && pwd)}"
VIVALDI_APP="/Applications/Vivaldi.app"
FRAMEWORK_VERSIONS="$VIVALDI_APP/Contents/Frameworks/Vivaldi Framework.framework/Versions"

required_files=("custom.js" "mappings.json")
for f in "${required_files[@]}"; do
  if [[ ! -f "$MODS_DIR/$f" ]]; then
    echo "Error: $MODS_DIR/$f not found." >&2
    echo "Place your custom.js and mappings.json in $MODS_DIR and rerun." >&2
    exit 1
  fi
done

if [[ ! -d "$FRAMEWORK_VERSIONS" ]]; then
  echo "Error: Vivaldi framework directory not found at:" >&2
  echo "  $FRAMEWORK_VERSIONS" >&2
  exit 1
fi

# Pick the newest version directory (skip "Current" symlink).
version=$(
  /bin/ls "$FRAMEWORK_VERSIONS" \
    | grep -E '^[0-9]+\.' \
    | sort -V \
    | tail -1
)
if [[ -z "$version" ]]; then
  echo "Error: no numeric version directory under $FRAMEWORK_VERSIONS" >&2
  exit 1
fi

DEST="$FRAMEWORK_VERSIONS/$version/Resources/vivaldi"
if [[ ! -d "$DEST" ]]; then
  echo "Error: resources dir not found: $DEST" >&2
  exit 1
fi

echo "Installing into Vivaldi $version"
echo "  Source: $MODS_DIR"
echo "  Dest:   $DEST"
echo

# 1) Copy the mod files.
for f in "${required_files[@]}"; do
  cp -v "$MODS_DIR/$f" "$DEST/$f"
done

# 2) Patch main.html to load custom.js (idempotent).
MAIN_HTML="$DEST/main.html"
if [[ ! -f "$MAIN_HTML" ]]; then
  echo "Error: $MAIN_HTML missing (unexpected Vivaldi layout change)." >&2
  exit 1
fi

if grep -q 'src="custom.js"' "$MAIN_HTML"; then
  echo "main.html: already references custom.js (skipping patch)"
else
  # Insert the script tag immediately before </body>. Use sed in-place.
  # On macOS, sed -i requires an extension argument.
  cp "$MAIN_HTML" "$MAIN_HTML.bak"
  /usr/bin/sed -i '' 's|</body>|    <script src="custom.js"></script>\
</body>|' "$MAIN_HTML"
  if grep -q 'src="custom.js"' "$MAIN_HTML"; then
    echo "main.html: patched (backup at main.html.bak)"
  else
    echo "Error: main.html patch failed; restoring backup." >&2
    mv "$MAIN_HTML.bak" "$MAIN_HTML"
    exit 1
  fi
fi

# 3) If window.html still has a leftover custom.js script tag from the
#    earlier attempt, remove it (harmless but pointless).
WINDOW_HTML="$DEST/window.html"
if [[ -f "$WINDOW_HTML" ]] && grep -q 'src="custom.js"' "$WINDOW_HTML"; then
  cp "$WINDOW_HTML" "$WINDOW_HTML.bak"
  /usr/bin/sed -i '' '/<script src="custom.js"><\/script>/d' "$WINDOW_HTML"
  echo "window.html: removed legacy custom.js tag (backup at window.html.bak)"
fi

echo
echo "Done. Restart Vivaldi to apply."
