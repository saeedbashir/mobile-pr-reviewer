#!/bin/sh
# Copies the git-ignored test cases (eval/cases/*/test/) into the private
# companion repository and pushes. MPR_TESTSET_DIR overrides its location.
set -eu
DEST="${MPR_TESTSET_DIR:-../mobile-pr-reviewer-testset}"
[ -d "$DEST/.git" ] || { echo "No clone of the private test-set repository at $DEST"; exit 1; }
for d in eval/cases/*/test; do
  [ -d "$d" ] || continue
  g=$(basename "$(dirname "$d")")
  mkdir -p "$DEST/$g/test"
  rsync -a --delete "$d/" "$DEST/$g/test/"
done
cd "$DEST"
git add -A
if git diff --cached --quiet; then echo "Nothing new to back up."; exit 0; fi
git commit -qm "Test-set backup $(date -u +%Y-%m-%dT%H:%MZ)"
git push -q
echo "Backed up to $(git remote get-url origin)"
