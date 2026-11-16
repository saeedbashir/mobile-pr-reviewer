# ADR 7: Same-repository pull requests only

> **Draft** written from the plan and the evidence so far. The plan (section 8) says the owner writes every decision record: rewrite the argument and the rejected options in your own words before release.

Status: proposed (draft, 16 November 2026). Becomes accepted when the owner has rewritten it.

## Context

GitHub gives fork pull requests no secrets on the `pull_request` trigger, and Dependabot pull requests are treated the same way. Using `pull_request_target` with fork code checked out is a known attack path.

## Decision

- **Same-repository pull requests only.** Version 1 reviews nothing else.
- **No credential, no review.** When the credential is missing, or the pull request comes from a fork, the Action writes an explanation to the job summary and exits successfully. Such runs also have a read-only token, so they could not create a check or a comment anyway.
- **`pull_request_target` is never used.**

## Options rejected

- **`pull_request_target` without checking out the fork's code.** It gives no code to review.
- **A two-workflow artifact hand-off.** It adds complexity for version 1.

## Consequences

- **Open-source projects that take outside contributions get no review on them.** The README says so.
