# ADR 11: Test on real bug fixes, and move to version 2 rules

> **Draft** written from the plan and the evidence so far. The plan (section 8) says the owner writes every decision record: rewrite the argument and the rejected options in your own words before release.

Status: the owner approved the decision on 30 November 2026. The text is a draft until the owner has rewritten it.

## Context

- **The plan** was to freeze the version 1 rules, have a person write a test set by hand, and run it once. The rules were frozen at `v1-rules-frozen`. No hand-written test set was frozen or run.
- **The held-out window** ([results](../../eval/realworld/heldout-1.md)) used those frozen rules on 296 public pull requests. None of the shipped rules' 8 findings was confirmed true (1 plausible, 7 false). The labels came from an AI reviewer. The owner corrected and reviewed them after seeing the results.
- **The development cases did not predict this.** The two shipped rules with held-out findings, SW-RETAIN-CYCLE and RN-ASYNC-RACE, score 100% recall with no look-alike false positives on their AI-assisted development cases. Those cases were also used to tune the rules. They measure different things from the window, and the window is small, but the development score is not evidence of precision on real code.

## Decision

1. **Version 1 will not get a test-set run.** Its freeze tag and held-out results stay published. Work on version 2 starts after the new test protocol is frozen, and may use the 15 labelled findings as development examples. That makes the held-out window a tuning window for version 2.
2. **Real bug fixes replace hand-written test cases.** Recall will be measured on public pull requests that introduced a bug that a later merged pull request fixed. The fix, not a model, shows what the bug was. Precision will be measured on new pull requests.
3. **The order is fixed:** publish and freeze the protocol, write and freeze version 2, collect and freeze the cases, then run once. No bug fixes are collected before version 2 is frozen.

The ban on AI-written test cases stays. Scripts and AI may help find and screen real fixes under the frozen protocol, but may not invent bugs or fill gaps.

## Options rejected

- **AI-written test cases based on best practices.** The rules already come from the same guidance, and a similar model would write the tests, so both could share the same blind spots.
- **Fixing version 1 and rerunning the same window.** The fixes would be tuned to its known mistakes.
- **Keeping the hand-written set.** It would be independent of a model, but it costs the owner a lot of time, and one person's invented bugs may not look like real ones.

## Consequences

- **This changes a promise.** The project said the version 1 rules would stay frozen until their test-set run. They will not, and that run will never happen. The decision was made after seeing poor results, so the change and those results are published together.
- **Fixed bugs are not a random sample.** Someone noticed, fixed and described them, so they may be easier to find than typical bugs.
- **Some rules may have too few cases,** especially IAP-TXN-LIFECYCLE. Those are reported as counts or as not measured, and the gap is not filled with written cases.
- **People still check the evidence:** a sample of the screened fixes before the run, and the labels on new pull requests after it. The Action itself needs no person to run, but it does not replace human review.
- **Look-alike and clean-diff rates are not measured by this test.** Precision on new pull requests replaces them as the published false-alarm measure.
- **The model may have seen some of the code.** Using recent fixes lowers that risk but does not remove it.
