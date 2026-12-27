#!/usr/bin/env bash
# Temporary helper: converts global.css to LF, pins it with .gitattributes and
# pushes the result to main. This file is removed again after the push.
set -euo pipefail

cd "$(dirname "$0")/.."

git config user.name "Moralta Bot"
git config user.email "moralta-bot@users.noreply.github.com"

perl -0pi -e 's/\r\n/\n/g; s/\r/\n/g' src/renderer/styles/global.css
printf '*.css text eol=lf\n' > .gitattributes

bytes=$(wc -c < src/renderer/styles/global.css | tr -d ' ')
lines=$(wc -l < src/renderer/styles/global.css | tr -d ' ')
echo "RESULT bytes=$bytes lines=$lines"

if [ "$bytes" != "128343" ]; then
  echo "byte count is wrong"
  exit 2
fi
if [ "$lines" != "9821" ]; then
  echo "line count is wrong"
  exit 3
fi

git add .gitattributes src/renderer/styles/global.css
git diff --cached --name-only
git commit -m "Normalise CSS line endings and pin them with .gitattributes"
git push origin HEAD:main
echo "PUSH_DONE"
