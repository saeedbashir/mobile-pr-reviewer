# ADR 9: Cross-file review deferred from version 1

> **Draft** written from the plan and the evidence so far. The plan (section 8) says the owner writes every decision record: rewrite the argument and the rejected options in your own words before release.

Status: proposed (draft, 16 November 2026). Becomes accepted when the owner has rewritten it.

## Context

IAP-UNVERIFIED-UNLOCK needs the orchestrator to find the code behind an unlock in other files:

- a declaration index for Swift, where files in a module see each other without imports;
- the TypeScript compiler's module resolution.

RN-NATIVE-CAPABILITY was already out of version 1, because most of it is a lookup and Expo's dynamic config cannot be read statically.

## Decision

- **Deferred:** IAP-UNVERIFIED-UNLOCK and the integration pass are out of version 1.
- **What C2 is:** the per-file pass only.
- **What the README claims:** nothing about cross-file review.

## Why

- **No evidence was available.** No local or candidate codebase exercised a cross-file purchase unlock. Purchase code changed in 17 commits of one private app, and the public candidates were mostly SDK-based.
- **The engineering cost is large:** a declaration index, the import resolver, context selection, and multi-file cases.
- **The purchase lifecycle itself is covered per file** by IAP-TXN-LIFECYCLE.

## Consequences

- **The splitting claim is narrower.** C1 against C2 now tests per-file splitting only.
- **The judgement still stands.** ADR 6's judgement is not enforced by a rule in version 1.
