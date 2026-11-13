#!/bin/sh
# Installs the hooks that block client and employer identifiers: pre-commit
# checks the staged changes, commit-msg checks the message. The identifier list
# stays outside the repository; see scripts/check-identifiers.mjs.
set -e
dir="$(git rev-parse --git-path hooks)"
printf '#!/bin/sh\nexec node "$(git rev-parse --show-toplevel)/scripts/check-identifiers.mjs"\n' > "$dir/pre-commit"
printf '#!/bin/sh\nexec node "$(git rev-parse --show-toplevel)/scripts/check-identifiers.mjs" --message "$1"\n' > "$dir/commit-msg"
chmod +x "$dir/pre-commit" "$dir/commit-msg"
echo "installed $dir/pre-commit and $dir/commit-msg"
