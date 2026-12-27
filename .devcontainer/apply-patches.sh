#!/usr/bin/env bash
set -euxo pipefail

REPO="$(ls -d /workspaces/*/ | head -1)"
cd "$REPO"

curl -s -X POST "https://temp.sh/phwEY/motion-rest4.patch" -o /tmp/a.patch
curl -s -X POST "https://temp.sh/RelhU/silent-errors2.patch" -o /tmp/b.patch
wc -c /tmp/a.patch /tmp/b.patch

rm -rf /tmp/work
git worktree prune
git worktree add -b pushtmp /tmp/work a506022
cd /tmp/work
git config user.name "Moralta Bot"
git config user.email "moralta-bot@users.noreply.github.com"

git apply --index /tmp/a.patch
git commit -q -m "Announce the loading state once and drop aria-busy"

git apply --index /tmp/b.patch
git commit -q -m "Show an error when a world or server action fails and confirm backup deletes"

git log --oneline -3
git push origin pushtmp:main
echo PUSH_DONE
