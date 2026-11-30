# Writing and freezing the test set

> **Replaced on 30 November 2026 by [ADR 11](adr/0011-bug-fix-test-set.md).** Version 1 will not get this run, and real bug fixes replace hand-written cases for version 2. This page is kept as a record of the original plan. Do not follow the steps below. AI-written test cases are still not allowed.

For the owner, or anyone helping write the test set. The test set is what the published accuracy numbers come from, so three rules hold:

1. **A person writes every case.** The loader refuses `"author": "ai-assisted"` in `test/`. Do not ask a model to write or "improve" a case.
2. **The rules are frozen first.** No rule file changes between the rules freeze and the one run. If a case shows a rule is wrong, note it for the next version; do not fix it now.
3. **The set is run once.** After the run, the cases do not change. Fixes go into the next version's set.

## 1. Set up signing (once)

The freezes are signed tags, so anyone can check who froze what and when. With the SSH key you already use for GitHub:

```bash
git config --global gpg.format ssh
git config --global user.signingkey ~/.ssh/id_ed25519.pub
echo "$(git config user.email) $(cat ~/.ssh/id_ed25519.pub)" >> ~/.ssh/allowed_signers
git config --global gpg.ssh.allowedSignersFile ~/.ssh/allowed_signers
```

Optional: add the same key on GitHub as a **signing key** (Settings → SSH and GPG keys → New SSH key → Key type: Signing key) so tags show as Verified there.

## 2. Freeze the rules

From an up-to-date `main` with a clean working tree:

```bash
git tag -s v1-rules-frozen -m "Version 1 rule files frozen before the held-out window and the test set"
git tag -v v1-rules-frozen     # must print "Good signature"
git push origin v1-rules-frozen
```

From here, `rules/sw-retain-cycle.md`, `rules/iap-txn-lifecycle.md`, `rules/rn-effect-cleanup.md` and `rules/rn-async-race.md` do not change until the test-set run is published.

## 3. Write the cases

```bash
npm run testset:checklist      # what to cover, and what is covered so far
npm run testset:new -- --rule RN-ASYNC-RACE --kind positive --covers "clause 2" --file src/screens/Search.tsx
# write base/ and head/, set the line numbers in expected.json, delete the TODO note
npm run testset:check          # loads every case the way the evaluation does
npm run testset:backup         # copies them to the private repository and pushes
```

**How many.** One positive per report clause (29 across the four rules) and one look-alike per "Do not report" item that could really fool a reviewer. Skip items that are obviously out of scope. Add about six clean diffs (`--kind clean`, no `--rule`), half Swift and half React Native. Around 50 to 60 cases in all.

**What makes a good case.** The development cases turned out too easy: a model with only the rule names found nearly all of them. So:

- **Write the code as it would appear in a real pull request**, with surrounding code, realistic names and a plausible reason for the change. No comments that point at the bug.
- **Vary the shape.** Different types, frameworks and placements from the development cases in `eval/cases/*/dev/`. Do not copy or adapt them.
- **Make look-alikes tempting.** The safe version should look like the bug at a glance: `[weak self]` three lines down, a cleanup returned from a helper, a request id checked in a callback.
- **Some cases with two files**, where the evidence is in the second file, and a few `"composite": true` cases (five to eight changed files, the bug in one).
- **Severity is not scored**, so do not spend time on it.
- **Nothing from a private codebase**, not even reworded.

`anchor_line` follows the rule's anchoring convention (each rule file says which line), and must be inside `line_start..line_end`. Lines are numbered in the head file.

## 4. Freeze the test set

When `npm run testset:check` prints no problems and the checklist looks covered:

1. Back up the cases to the private repository with `npm run testset:backup` (do this after every writing session too). They stay out of the public repository until after the run.
2. Print the hash every run records, and publish it with a signed tag:

```bash
npm run testset:hash
# add the hash and the case count to results/test/FREEZE.md, commit, then:
git tag -s v1-testset-frozen -m "Version 1 test set frozen: <hash>"
git push origin main v1-testset-frozen
```

Publishing the hash first means anyone can later check that the run used exactly these cases.

## 5. The one run

```bash
MPR_AUTH_MODE=subscription npm run eval:run -- --config B1 --set test --frozen-run --freeze-tag v1-testset-frozen --repeats 3
npm run eval:score -- results/runs/<run-id>
```

Either sign-in mode calls the same model; the run records which one it used. It refuses to start unless the tag's signature verifies. Publish the score as it comes out, including any rule that misses its threshold, then make the cases public.
