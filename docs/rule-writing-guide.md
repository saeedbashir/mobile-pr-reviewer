# Writing, testing and switching off a rule

## Switching a rule off

Leave it out of the `rules` input:

```yaml
- uses: <owner>/mobile-pr-reviewer@v1
  with:
    rules: SW-RETAIN-CYCLE,RN-EFFECT-CLEANUP
```

To silence one finding, put `mpr-ignore RULE-ID` in a comment on the flagged line or the line above it.

## Adding a rule, in this order

The order is what makes the published numbers mean something (plan section 3, decision 15).

1. **Provenance.** Why the failure matters, the official sources the rule rests on (each with the sentence it relies on, checked against the page), and the rule's known gaps. A line from your own production experience can be added, with no client detail. If you cannot point to sources, do not add the rule.
2. **Guideline.** Copy `eval/guidelines/TEMPLATE.md`. Write the anchoring convention, the clauses, the acceptable look-alikes, and a coverage matrix with at least three planned cases each.
3. **Registry.** Add the id, a one-line name and the file types to `src/rules.ts` and `src/schema.ts`.
4. **Development cases** in `eval/cases/<rule>/dev/`. The format is in `eval/cases/README.md`. AI help is allowed here; mark such cases `ai-assisted`.
5. **B0 run and audit.** Run B0 on the development cases, with no rule text: `npm run eval:run -- --config B0 --set dev --rules <RULE>`. Read every false positive and a sample of hits.
6. **The rule file** `rules/<rule-id>.md`, laid out as in `rules/README.md`. Tune it against the development set only.
7. **Freeze the rule file** with a tag.
8. **Test cases.** Collect them from real bug fixes in public projects, after the rule is frozen and without changing it ([ADR 11](adr/0011-bug-fix-test-set.md)). AI must not write them. Freeze the list with a signed tag and post the hash.
9. **Real code.** Run on real pull requests (`scripts/review-local.ts`) and inject bugs into real files (`scripts/inject.ts`). Keep both outside this repository.
10. **The frozen run** on the test set, once (`--set test --frozen-run --freeze-tag <tag>`).
