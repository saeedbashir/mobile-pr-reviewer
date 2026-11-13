# <RULE-ID>: labelling guideline

A template for the owner's milestone 0 work. Copy it to `eval/guidelines/<rule-id-in-lower-case>.md` and fill it in. Everything in angle brackets is yours to write; nothing here is pre-filled, so the judgement in it is yours.

## Provenance

<Two or three sentences, in your own words, about a time you debugged this class of failure in production. No client, product or employer detail. If you cannot write this honestly, the rule fails the selection test and is swapped.>

## Anchoring convention

<The single line a finding should point at, for example "the line that creates the subscription". Most of these bugs are something missing, so name the line that exists.>

## Report when

<The clauses, numbered, so the coverage matrix can refer to them.>

## Acceptable look-alikes

<Code that looks like the bug and is correct, numbered.>

## Coverage matrix

At least three planned cases per clause and per look-alike. Include "broken fix" positives, where the safeguard is present but does not work. Mark the composite rows: about a third of positives sit in one file of a five-to-eight-file diff.

| Row | Clause or look-alike | Kind | Set | Composite | Planned cases | Written |
|---|---|---|---|---|---|---|
| R1 | <clause 1> | positive | test | no | 3 | 0 |
| R2 | <clause 1, broken fix> | positive | test | yes | 3 | 0 |
| L1 | <look-alike 1> | lookalike | test | no | 4 | 0 |
| D1 | <clause 1> | positive | dev | no | 1 | 0 |

Development and test cases are cut from different modules of the demo app.

## Timing

<Minutes per case for the first ten, measured in milestone 0. This corrects the plan's hour estimates.>
