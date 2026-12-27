#!/usr/bin/env bash
set -uo pipefail
LOG=/tmp/worker.log
exec > >(tee "$LOG") 2>&1

REPO=/workspaces/Moralta-MC-Launcher
if [ ! -d "$REPO/.git" ]; then REPO="$(ls -d /workspaces/*/ | head -1)"; fi
cd "$REPO" || exit 1
echo "repo=$REPO"
git remote -v

curl -s -X POST "https://temp.sh/phwEY/motion-rest4.patch" -o /tmp/a.patch
curl -s -X POST "https://temp.sh/RelhU/silent-errors2.patch" -o /tmp/b.patch
wc -c /tmp/a.patch /tmp/b.patch
head -2 /tmp/a.patch

rm -rf /tmp/work
git worktree prune
git worktree add -b pushtmp /tmp/work a506022
echo "worktree_exit=$?"
cd /tmp/work || exit 1
git config user.name "Moralta Bot"
git config user.email "moralta-bot@users.noreply.github.com"

git apply --index /tmp/a.patch
echo "apply_a_exit=$?"
git commit -m "Announce the loading state once and drop aria-busy"
echo "commit_a_exit=$?"

git apply --index /tmp/b.patch
echo "apply_b_exit=$?"
git commit -m "Show an error when a world or server action fails and confirm backup deletes"
echo "commit_b_exit=$?"

git log --oneline -3
git push origin pushtmp
echo "push_exit=$?"

cd "$REPO" || exit 1
git checkout -q -B worker-log
cp /tmp/worker.log worker-log.txt
git add worker-log.txt
git commit -q -m "Worker log"
git push -f origin worker-log
echo "log_push_exit=$?"
