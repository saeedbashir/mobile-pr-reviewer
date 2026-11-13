# Build log

Written at the end of each working session or milestone. It records what was built, what was measured, where Claude Code features were used and why, and what changed as a result. The plan asks for it as evidence of how the work was done.

## 13 November 2026: milestone 1 engineering and milestone 0 tooling

Done in one Claude Code session (model Claude Opus 5.5, CLI 2.1.259), from the approved plan, version 7.

### Scope against the plan

- **Milestone 1, step 1:** done.
- **Milestone 1, step 2:** partly done. The subscription-mode isolation was measured and ADR 2 drafted. The bare-mode reference the plan compares against was not run, because no API key was available.
- **Milestone 1, step 5:** done.
- **Milestone 1, step 6:** the configuration machinery exists. The B0 run itself waits for cases.
- **Milestone 1, steps 3, 4 and 7:** not started. They depend on the owner's milestone 0 work.
- **Milestone 0:**
  - The tooling for the yield spike was built and run on one candidate.
  - The tooling for the identifier hook was built; the identifier list itself is the owner's.

### Built

- **Repository hygiene.** TypeScript on Node 22, ESLint, Vitest, MIT licence, `.env.example`, and a CI workflow that runs lint, typecheck and tests with no key.
- **Finding schema.** No confidence field, exported as draft-07 JSON Schema.
- **Rule registry.** Ids, one-line names and routing only. The one-line names are the only judgement-bearing text sent to the model, through B0, and the owner should approve them.
- **CLI wrapper.**
  - Explicit auth mode, an allowlisted child environment, and an empty working folder.
  - No tools and no MCP servers.
  - stream-json output, so the credential actually used is checked and recorded on every call.
  - Bare mode with an API key; settings sources off plus safe mode with a subscription.
  - UTF-8-safe output decoding.
  - Failures returned as values; failures that would repeat are not retried.
- **Cost from tokens** (`src/cost.ts`), because the CLI's cost estimate is unreliable for this model.
- **Isolation probe and contract test** against the real CLI. Their outputs are redacted of local paths and tool names, and replayed in keyless tests.
- **Parser** (tree-sitter), **change filter** and **grounding.**
- **Evaluation harness.**
  - Case format and loader, with these checks:
    - the canary in every source file;
    - no `ai-assisted` test cases;
    - composite size;
    - every expected finding sits in code the diff touches.
  - Configurations B0, B1 and C1; B1 and C1 refuse to run without rule files.
  - Resumable runs with raw outputs stored, recorded hashes of cases, rules and scorer, and a cap on input tokens per run.
  - The scorer and decision rule from plan section 7. A rescore re-applies grounding and the change filter.
- **Yield spike tooling** (`spike-fetch`, `spike-yield`) and a **pre-commit identifier check** (`npm run hooks:install`; the list lives outside the repository).
- **Documents.** ADR 2 draft, case format, rule file layout, and a guideline template for milestone 0.

Tests: 74, all passing without a key.

### Measured

- **Isolation and contract:** see ADR 2. In short:
  - Without isolation flags, a call carried about 15,900 input tokens and 33 MCP servers; with them, about 1,000 tokens and none.
  - `--max-budget-usd` marks a call over budget only after the model has done the work.
  - CLI 2.1.259 does not know the price of `claude-sonnet-5-5`.
- **Opening commits** on `openedx/openedx-app-ios`: estimated for 45 of 50 pull requests, by commit dates and force-push events. Not validated against GH Archive.
- **Yield** on the same repository: 4 SW-RETAIN-CYCLE findings (3 distinct) in 50 pull requests. This came from configuration B0, with truncation and an older prompt, so it is a rough estimate. See `eval/realworld/candidates.md` for the interval and the limits.

### Independent review

After the work above, an independent agent reviewed the code against the plan, with no access to this session's reasoning, and reported 23 findings. All were addressed in the following commit, except where noted.

Bugs:
- The change filter dropped a removed cleanup return when the listener's callback spanned several lines. It now also tests the code that owns a construct starting on the finding's line.
- One damaged line in the outcomes file lost every outcome.
- Budget failures were retried.
- Output was decoded per chunk, which corrupted characters split across chunks.
- The grounding retry could count a finding twice.

Plan conformance:
- The verifier rule was applied to pairs the plan does not name.
- Mutual wins were hidden; they are now reported as ties.
- A rescore did not re-apply the filter.
- Clean diffs outside a run's rules were paid for and diluted its rate.
- Covering the anchor line always counted as a hit.
- The credential actually used was not recorded.
- The prompt told the model to do the change filter's job. Those two sentences are removed.

Documents:
- The claim that the budget cap stops a run.
- The claim that cost was computed from tokens, before that code existed.
- Yield wording that called a rough estimate an upper bound.
- A skills argument the numbers did not support.

Gaps closed:
- Rule-file hash and dirty-tree flag in run metadata.
- Canary in source files.
- Composite-size check.
- Evidence tied to the cited lines.
- The identifier hook.
- Machine details in committed outputs.

Open for the owner:
- A tie-break rule for two configurations that beat each other. The plan has none. When the configuration that would be recommended is in a tie, the code recommends nothing and reports the tie.

### Second review pass

The same reviewer checked those fixes. 16 findings were fixed and 7 were partly fixed, and the fixes had introduced nine new problems. All nine are addressed:

- **N1.** A resume after an interrupted write turned the damaged line into a middle line and made the file unreadable. A resume now cuts the damaged tail off first, and a test damages the file, resumes, and reads it again.
- **N2.** The first filter fix widened every closure finding to its whole enclosing function, which would report old bugs as new. Now the owner of a construct counts only for pure removals (a line deleted with nothing added in its place). An edit elsewhere in the function no longer keeps the finding. This is a deliberate, narrow extension of plan section 4's "innermost construct", and decision record 8 must state it.
- **N3.** Ties were resolved by cost while the documents said they were not. Nothing is recommended now when the candidate is in a tie.
- **N4.** A call with no init event passed. It now fails. ADR 2 says the API-key and OAuth-token expected credential values are unverified.
- **N5.** Cache writes were priced at the five-minute rate, but the CLI writes one-hour entries. They are now priced separately.
- **N6.** The token cap was optional and counted input only. It now counts output too, defaults to 2 million, and its overshoot is documented.
- **N7.** The scorer and `eval:score --force` now say what a rescore cannot redo.
- **N8.** The history check ignored message bodies and tags. It now reads full messages, merges and tag messages, and a commit-msg hook checks new messages.
- **N9.** Two smaller fixes:
  - A structured-output retry failure is retried again, since it may be chance.
  - A freeze tag counts only if `git tag -v` verifies its signature.

Not done, for the owner to decide: two earlier commits hold the unredacted isolation probe and contract recordings, which include local paths and the local tool list. The repository has no remote yet, so the history can be rewritten before the first push.

### Claude Code features used

- **Subagents.** An independent general-purpose agent reviewed the plan before implementation, and another reviewed the implementation afterwards, each without access to the planning conversation.
- **Headless mode.** Every model call in the tool is `claude -p` with structured output. The PDF maps this to exam task 3.6; the task numbers are unverified until checked against the official guide.
- **Background tasks.** The 50-pull-request yield run ran in the background while the documents were written.
- **Not used:** plan mode, session resume, the Explore subagent. The plan already existed as a reviewed file.

### Left for the owner

Milestone 0:

- Provenance notes, look-alike lists, coverage matrices and anchoring conventions for each rule, in `eval/guidelines/`.
- Ten timed cases.
- The two named people.
- Ownership confirmation.
- The pilot request.
- The exam task numbers.
- The identifier list, then `npm run hooks:install`.
- The choice of tier B codebases.

Milestone 1:

- Steps 3, 4, 6 and 7.
- The bare-mode isolation reference, with an API key.

## 13 November 2026, second session: development cases, all configurations, the Action, real code

The owner delegated the open decisions (plan decisions 12 to 18) and allowed read-only testing on any local repository.

### Built

- **Decisions recorded in the plan.**
  - 12: the cheaper configuration wins a tie.
  - 13: the rule names are approved.
  - 14: the change-filter extension is approved, and ADR 8 is drafted.
  - 15: rules come before test cases.
  - 16: real-code testing is allowed.
  - 17: the identifier list.
  - 18: cut line 2.
- **Cases, guidelines and rules.** 90 AI-assisted development cases and guidelines for four rules. Rule files were written after each rule's development cases and B0 run.
- **Configurations.** C2, the per-file pass, and the independent verifier for B1V and C3.
- **The GitHub Action** (`action.yml`, `src/action.ts`, `src/github.ts`):
  - fingerprints, and the posting fallbacks;
  - sanitising, a secret scan and in-code suppression;
  - re-review of files changed since the last reviewed commit;
  - the comment cap, a dry run, and neutral checks.
- **Scripts.** `scripts/review-local.ts` reviews real commits read-only. `scripts/inject.ts` creates injected-bug cases from real files outside the repository.
- **Documents.** The threat model and the rule-writing guide.

Tests: 91, all passing without a key.

### Found and fixed by running things

- **Transcripts on disk.** Every CLI call was saving a transcript of the reviewed code under `~/.claude/projects`: 1,575 of them, from development and public-code runs only, before any private code was reviewed. `--no-session-persistence` is now passed on every call, confirmed live, and the 1,575 were removed.
- **A switch case's last line.** Removing a switch case's last statement was not seen as touching the case. Found by the B1 audit on one missed purchase case.
- **Verifier quotes.** The verifier quoted code from two places, and the contiguous-text check then rejected true findings. It now checks the quote line by line.
- **Link stripping.** Markdown links were half-replaced by the bare-link rule. Found by a test.
- **Home paths in history.** The history was rewritten before any push, so no home-directory paths remain. A backup bundle is kept outside the repository.

### Measured

- **Development set.** Every configuration reaches 100% recall on all four rules; B0's look-alike false positives disappear once the rule criteria are added. The cases are too easy to separate configurations, which the audit records.
- **Real code.** 107 commits and 950 files from five private apps, with C3. 2 findings were posted: 1 true, a subtle nested-closure retain cycle, and 1 arguable, which led to a rule refinement. The verifier rejected 2 more, rightly. See `results/realworld-summary.md`.
- **Injected bugs.** 24 of 24 found in real files, with no other findings in those files.

### Claude Code features used

- **Subagents.** An independent reviewer reviewed the work twice, then a third time at the end of this session.
- **Background tasks.** The real-code runs ran in the background while other work continued.
- **AskUserQuestion.** Used for the one decision that was the owner's alone: which employers' code may be sent through a personal subscription.

### Still the owner's

- Provenance notes for the four rules.
- The test set, in the private repository, frozen with a signed tag.
- A second human labeller for real-code findings.
- An API key, for the bare-mode isolation reference and the API-key credential value.
- A live run of the Action on a demo repository.
- The pilot.
