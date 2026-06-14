#!/usr/bin/env bash
# list-vivaldi-ids.sh
# Lists Vivaldi workspaces and user themes (with IDs) for every profile.
# Use to build mappings.json for the workspace-theme-switcher (WTS).

set -euo pipefail

VIVALDI_DIR="$HOME/Library/Application Support/Vivaldi"
if [[ ! -d "$VIVALDI_DIR" ]]; then
  echo "Error: Vivaldi support directory not found: $VIVALDI_DIR" >&2
  exit 1
fi

if ! command -v jq >/dev/null 2>&1; then
  echo "Error: jq is required. Install with: brew install jq" >&2
  exit 1
fi

# Iterate every profile directory that contains a Preferences file.
shopt -s nullglob
profiles=()
for d in "$VIVALDI_DIR"/Default "$VIVALDI_DIR"/Profile*; do
  [[ -f "$d/Preferences" ]] && profiles+=("$d")
done

if [[ ${#profiles[@]} -eq 0 ]]; then
  echo "No Vivaldi profiles with Preferences found in $VIVALDI_DIR" >&2
  exit 1
fi

for profile_dir in "${profiles[@]}"; do
  profile_name="$(basename "$profile_dir")"
  prefs="$profile_dir/Preferences"

  # Skip profiles with no workspaces AND no user themes (e.g. Guest Profile).
  ws_count=$(jq '(.vivaldi.workspaces.list // []) | length' "$prefs")
  th_count=$(jq '(.vivaldi.themes.user // []) | length' "$prefs")
  if [[ "$ws_count" == "0" && "$th_count" == "0" ]]; then
    continue
  fi

  echo
  echo "================================================================"
  echo "  Profile: $profile_name"
  echo "  Path:    $profile_dir"
  echo "================================================================"

  echo
  echo "Workspaces:"
  if [[ "$ws_count" == "0" ]]; then
    echo "  (none)"
  else
    jq -r '
      .vivaldi.workspaces.list[]?
      | "  \(.id)\t\(.name // "(unnamed)")"
    ' "$prefs" | column -t -s $'\t'
  fi

  echo
  echo "User themes:"
  if [[ "$th_count" == "0" ]]; then
    echo "  (none)"
  else
    jq -r '
      .vivaldi.themes.user[]?
      | "  \(.id)\t\(.name // "(unnamed)")"
    ' "$prefs" | column -t -s $'\t'
  fi

  # Emit a starter mappings.json snippet for this profile.
  echo
  echo "Starter mappings.json (edit themeIds to taste):"
  echo "---8<---"
  jq -r '
    .vivaldi.workspaces.list as $ws
    | (.vivaldi.themes.user[0].id // "REPLACE_WITH_THEME_ID") as $default
    | "{\n"
      + (
          [$ws[]? | "  \"\(.id|tostring)\": { \"themeId\": \"\($default)\" }"]
          | join(",\n")
        )
      + "\n}"
  ' "$prefs"
  echo "--->8---"
done

echo
echo "Done."
