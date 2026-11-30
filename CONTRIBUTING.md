# Contributing

Thanks for helping. The most useful contributions, in order:

1. **A false positive or a missed bug** on real code, through the [issue forms](https://github.com/saeedbashir/mobile-pr-reviewer/issues/new/choose). A small code excerpt is enough. These become development cases.
2. **A rule change**, following the [rule-writing guide](docs/rule-writing-guide.md): every clause needs an official source, and every change needs development cases showing it does not cost recall.
3. **A new rule**: open an issue first. A rule ships only with sources, look-alikes, a frozen test set and labelled real findings.

## Working on the code

```bash
npm ci
npm run check            # lint, types and 147 tests; no key, no model calls
npm run build:action     # rebuild dist/ after changing src/; CI fails if it is stale
```

Running the evaluation needs a Claude credential; see [Reproduce](README.md#for-contributors-and-evaluators).

## Ground rules

- Test cases come from real bug fixes in public projects and are frozen before they are run ([ADR 11](docs/adr/0011-bug-fix-test-set.md)). Do not write them with AI, and do not tune a rule on its test results and then reuse that test.
- Never commit code from a private repository, even as a case.
- Commit messages say what changed and why.
