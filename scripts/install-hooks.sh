#!/bin/sh
# Installs the pre-commit hook that blocks client and employer identifiers.
# The identifier list stays outside the repository; see scripts/check-identifiers.mjs.
set -e
hook="$(git rev-parse --git-path hooks)/pre-commit"
printf '#!/bin/sh\nexec node "$(git rev-parse --show-toplevel)/scripts/check-identifiers.mjs"\n' > "$hook"
chmod +x "$hook"
echo "installed $hook"
