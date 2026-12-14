# ADR 12: A context check, with excerpts chosen in code

> **Draft** written by Claude on 14 December 2026, as the earlier records were. The owner rewrites the argument in their own words before it is accepted.

Status: proposed. **Not adopted for the Action after its first trial** ([trial](../context-check-trial.md)): it helped retain cycles but not swallowed errors, the rule it was built for. B1X stays an evaluation configuration, and the Action refuses it.

## Context

Three checks on 300 new pull requests found that most disputed findings were settled by code the pull request did not change:

- **ERR-SWALLOWED:** a command bus that already records a failed send, so the error was not swallowed. A store that marks something done only after the server agrees.
- **SW-RETAIN-CYCLE:** a view model held by the app's root view, so the "leak" lives as long as the app anyway.

Making the rules stricter did not fix this. ERR-SWALLOWED version 2 dropped from 6 candidates to 2 in 100 pull requests, and from 2 true findings to none ([rule check](../rule-check-err-swallowed-v2.md)). The reviewer could not see the code that decides these cases, so a stricter rule only made it report less.

## Decision

- **A new configuration, B1X:** B1's review, then a context check of each finding.
- **The context check:** the verifier ([prompt](../../src/prompt.ts)) also gets excerpts from other files of the same commit.
- **Code picks the excerpts, not the model** ([src/context.ts](../../src/context.ts)):
  - definitions of the functions and Swift types that the flagged lines use;
  - places that use the type or component the finding sits in.
- **Search:** `git grep -w -F` on the head commit. Only Swift, TypeScript and JavaScript files are searched, and tests, vendored and generated code are left out.
- **Limits per finding:** at most 6 names, 2 definitions per name, 3 usages, 50 lines per excerpt and 24,000 characters in all.
- **The model still has no tools** ([ADR 3](0003-no-tools-for-the-model.md)). It cannot ask for a file. It reads only what the code chose, in tags with a fresh nonce, declared as data.
- **The check does not see the reviewer's explanation**, as with B1V, so it judges the code and not the argument.
- **A failed search gives fewer excerpts, not a failed check.**
- **In the Action**, `git grep` would join the read-only git commands. That is not done while B1X is not adopted.

## Why not the alternatives

- **Give the model read-only tools.** That is more flexible, but it reverses ADR 3. Pull request text could then steer what is read, and the cost of a review would depend on the model's choices.
- **Let the model name the symbols it needs, then answer.** That takes two calls per finding instead of one, and the excerpts would depend on the model's request. Code-chosen excerpts are reproducible, and the trial shows whether they are enough.
- **Send more of the repository with every review.** Findings are rare, so a check that runs only when there is a finding costs far less.

## How it is judged

1. **A trial on 41 findings from public projects that already have labels.** Each finding is checked by the plain verifier and by the context check. This is tuning data, so the result is only an indication ([script](../../scripts/contexttrial.ts)).
2. **A fresh check on 100 new pull requests, with its bar published first.**

## Consequences

- **More data leaves the runner.** When a finding is checked, up to about 24,000 characters from other files of the repository go to Anthropic as well. [README, security and data](../../README.md#security-and-data) and the [threat model](../threat-model.md) must say so before B1X is offered.
- **Cost:** one more call per finding, and only when there is a finding.
- **Precision may rise and recall may fall.** A check can drop a true finding. The fresh check counts both.
