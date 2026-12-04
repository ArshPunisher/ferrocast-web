#!/bin/sh
# Renders the store preview pictures of one pack with the real overlay renderer.
#   scripts/render-pack-previews.sh <pack-id> <out-dir> [base-url]
# ALERT_ONLY=1 renders just the alert (for a pack with no theme scenes, such as Cinder).
# Needs `pnpm dev` running (default http://localhost:5290) and playwright-cli on the PATH.
# SCENES="in_game brb" renders only the named scenes.
# LAYOUT=vertical renders the 1080x1920 theme instead (no alert: it is the landscape one).
# Writes <out-dir>/<pack-id>-<layout>-<scene>.png (scenes 1920x1080 or 1080x1920, the alert 800x450).
set -eu
id=${1:?pack id}
out=${2:?output dir}
base=${3:-http://localhost:5290}
cli=${PLAYWRIGHT_CLI:-playwright-cli}
session="preview-$id"
mkdir -p "$out"
"$cli" -s="$session" open "about:blank" >/dev/null
layout=landscape
vh=1200
case "${LAYOUT:-}" in vertical) layout=vertical; vh=2000 ;; esac
"$cli" -s="$session" resize 1920 "$vh" >/dev/null
# An alert-only pack (no theme scenes) has just the alert picture.
scenes="starting_soon in_game just_chatting brb ending alert"
case "${ALERT_ONLY:-}" in 1|true|yes) scenes="alert" ;; esac
[ "$layout" = vertical ] && scenes="starting_soon in_game just_chatting brb ending"
# SCENES="in_game brb" renders just those (to redo a picture after a small change).
scenes=${SCENES:-$scenes}
for scene in $scenes; do
  "$cli" -s="$session" goto "$base/preview.html?sheet=packscene&id=$id&key=$scene&wait=5000&w=800&layout=$layout" >/dev/null
  sleep "${PREVIEW_WAIT:-7}"
  "$cli" -s="$session" screenshot "figure > div" --filename="$out/$id-$layout-$scene.png" >/dev/null
done
"$cli" -s="$session" close >/dev/null
echo "previews in $out"
