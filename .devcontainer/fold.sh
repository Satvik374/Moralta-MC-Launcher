#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
curl -sSf "https://paste.rs/rwXVV" -o /tmp/fold.patch
wc -c /tmp/fold.patch
git apply /tmp/fold.patch
bytes=$(wc -c < src/renderer/styles/global.css | tr -d ' ')
lines=$(wc -l < src/renderer/styles/global.css | tr -d ' ')
echo "RESULT $bytes $lines"
[ "$bytes" = "126173" ] || exit 2
[ "$lines" = "9859" ] || exit 3
git config user.name "Moralta Bot"
git config user.email "moralta-bot@users.noreply.github.com"
git add src/renderer/styles/global.css
git commit -m "css: fold repeated home layout rules; 128343 to 126173 bytes, 9859 lines; duplicate gate 232/312 to 222/296"
git push origin HEAD:main
echo PUSH_DONE
