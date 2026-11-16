# ADR 4: No linter stage

> **Draft** written from the plan and the evidence so far. The plan (section 8) says the owner writes every decision record: rewrite the argument and the rejected options in your own words before release.

Status: proposed (draft, 16 November 2026). Becomes accepted when the owner has rewritten it.

## Context

The PDF's plan ran ESLint and SwiftLint first, and told the model "already reported, do not repeat".

## Decision

There is no linter stage in version 1. Teams keep their own lint job, which needs no secrets.

## Why

- **It would run the pull request's code with the API key present.** Running a pull request's ESLint configuration executes its plugins, and the key is in the environment. That contradicts the threat model.
- **It would add little.** The linter baseline (`results/dev/linter-baseline.md`) found that strong SwiftLint and ESLint configurations caught 2 of 40 development positives, both incidentally. The bug classes in this pack are not what linters see.

## Options rejected

- **Reading the SARIF output of an existing lint job.** Possible later. It adds coupling for little gain, given the baseline.

## Consequences

- **Rerun on the test set.** The "bugs linters miss" claim rests on the baseline, which must be rerun on the test set's positives once it exists.
