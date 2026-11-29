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

- Test cases in `eval/cases/*/test/` are written by people and frozen before they are run. Do not generate them with AI, and do not tune a rule after seeing test results.
- Never commit code from a private repository, even as a case.
- Commit messages say what changed and why.
