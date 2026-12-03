#!/bin/sh
# Renders the store preview pictures of one pack with the real overlay renderer.
#   scripts/render-pack-previews.sh <pack-id> <out-dir> [base-url]
# Needs `pnpm dev` running (default http://localhost:5290) and playwright-cli on the PATH.
# Writes <out-dir>/<pack-id>-landscape-<scene>.png (scenes 1920x1080, the alert 800x450).
set -eu
id=${1:?pack id}
out=${2:?output dir}
base=${3:-http://localhost:5290}
cli=${PLAYWRIGHT_CLI:-playwright-cli}
session="preview-$id"
mkdir -p "$out"
"$cli" -s="$session" open "about:blank" >/dev/null
"$cli" -s="$session" resize 1920 1200 >/dev/null
for scene in starting_soon in_game just_chatting brb ending alert; do
  "$cli" -s="$session" goto "$base/preview.html?sheet=packscene&id=$id&key=$scene&wait=5000&w=800" >/dev/null
  sleep 7
  "$cli" -s="$session" screenshot "figure > div" --filename="$out/$id-landscape-$scene.png" >/dev/null
done
"$cli" -s="$session" close >/dev/null
echo "previews in $out"
