# Security

## Reporting a vulnerability

Please report it privately through [GitHub's private vulnerability reporting](https://github.com/saeedbashir/mobile-pr-reviewer/security/advisories/new), not in a public issue. You should get a reply within a week.

In scope: anything that lets a pull request's content make the Action run commands, read secrets, post content other than findings, or suppress or forge findings; and anything that leaks the reviewed code or credentials.

## How it is built to be safe

The [threat model](docs/threat-model.md) lists each threat, its defence and where it is in the code. In short: the model has no tools and never sees the checkout or the GitHub token, the rules ship with the Action version, findings are checked against the file before posting, and the check can never block a merge.

## Supported versions

The latest release. Fixes are released as a new patch version and the `v0` tag moves to it.
