# Change on 7 December 2026: Claude labels the findings

> **A dated change to the [new-project check](new-project-check.md), approved by the owner.** It replaces section 5's rule that the owner labels every finding first. It is a separate page because the review tools refuse to run if the plan page changes during a group. The plan page will link here when the results are published.

## When and why

- **When:** after batch 2 of the restarted group 1, which had the check's first distinct finding (Kaos599/Maglev#20). Nobody had seen the finding's content. This page was published before Claude read it.
- **Why:** the owner decided that labelling should not need a person. In the owner's view, the tool should be good enough to judge its own findings, and any calibration should come from comparing an AI judge with human labels later, not from a person labelling every finding.
- Claude advised against it first. The reviewer is a Claude model, so Claude labels measure agreement between Claude models rather than accuracy, and a convincing mistake can fool both. The owner chose to go ahead after hearing this.

## What changes

- **Claude labels every distinct finding:** Claude Opus 5.5 (`claude-opus-5-5`), the assistant working in the owner's sessions. The reviewer is Claude Sonnet 5.5 (`claude-sonnet-5-5`). They are different models from the same company, so they are not independent.
- **Same definitions as section 5:** true, plausible and false, with a cause for each false finding, whether it is a real bug the rule does not cover, and whether it has the same cause as an earlier false finding. Claude reads the code at the pull request's commit on GitHub before labelling.
- **Marked as Claude's:** each label's note starts with "Labelled by Claude (claude-opus-5-5)". Labels are still saved in order and never edited.
- **The owner may check any label** and add a correction, with a reason. As section 5 says, the original label decides the outcome, and the corrected result is published next to it.
- **Unchanged:** the batches, the clear-problem rules, the bar and the release rules. They are applied to Claude's labels.

## What this means for the results

- **Every published result must say the findings were labelled by Claude, not by a person.** So must any release notes, the README and any Marketplace text that cites them.
- "Meets the bar" would then mean that Claude Opus 5.5 judged most of Claude Sonnet 5.5's findings true. It is weaker evidence than labels from a person.
- **Known limit:** where the reviewer and the labeller share a blind spot, a false finding can be labelled true.
