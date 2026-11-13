# Rules

Empty on purpose. A rule file is the last thing written for each rule (plan section 3):

1. The owner writes the provenance note and the look-alike list.
2. The owner writes the coverage matrix and the anchoring convention, in `eval/guidelines/<rule>.md`.
3. The test cases are written and frozen with a signed tag.
4. Only then is `rules/<rule-id-in-lower-case>.md` written.

The order matters: the test set is fixed before any criteria are tuned against it, and git history shows it. Until a rule file exists, only configuration B0 can run. B1 and C1 refuse to start.

## Rule file layout

```
# <RULE-ID>

<one paragraph: the failure and why it matters>

## Report when
## Do not report
## Severity
## Examples              (B1 leaves this section out; C1 includes it)
## Provenance            (never sent to the model)
```
