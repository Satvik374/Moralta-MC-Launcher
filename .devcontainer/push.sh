set -e
cd /workspaces/Moralta-MC-Launcher
git config user.name "Atlas"
git config user.email "atlas@freebuff.local"
git checkout main
git pull --ff-only origin main
curl -s -X POST https://temp.sh/phwEY/motion-rest4.patch -o /tmp/a.patch
test -s /tmp/a.patch
git apply /tmp/a.patch
git add -A
git commit -m "Announce the loading state once and drop aria-busy"
curl -s -X POST https://temp.sh/RelhU/silent-errors2.patch -o /tmp/b.patch
test -s /tmp/b.patch
git apply /tmp/b.patch
git add -A
git commit -m "Show an error when a world or server action fails and confirm backup deletes"
git push origin main
git log --oneline -3
