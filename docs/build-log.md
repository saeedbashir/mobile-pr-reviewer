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

- **Development set.** Every configuration that was run found every planted bug: all six on the two Swift and purchase rules, and B0, B1 and C3 on the two React Native rules. C1, B1V and C2 were not run on the React Native rules. B0's look-alike false positives disappear once the rule criteria are added. The cases are too easy to separate configurations, which the audit records. Two earlier verifier runs, at about 90% recall, were superseded after an evidence-check bug; `results/dev/README.md` lists every run.
- **Real code.** 107 commits and 950 files from five private apps, with C3, some commits truncated.
  - 2 findings were posted. The true one is an old retain cycle in a construct the commit touched, the change filter's stated cost, not a bug caught as it was introduced. The other was arguable, and led to a rule refinement.
  - The verifier rejected 2 more, rightly.
  - See `results/realworld-summary.md`.
- **Injected bugs.** 24 of 24 found in real files, with no other findings in those files. They are blatant and templated; B0 found all 12 Swift ones too (it was not run on the React Native ones).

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

## 13 November 2026, third review and fixes

A fresh independent reviewer checked the second session's work. Its main findings, and the fixes:

- **The Action could not start on a runner.** `node --import tsx` resolved from the workspace, where `tsx` is not installed. The step now runs from the Action's folder, and a test starts the entry point exactly that way.
- **Anyone who can comment could switch review off or suppress findings** by planting marker comments. Markers are now read only from the Action's own login.
- **A failed or partial run could end with a green check.** That covered a spent budget, a credential mismatch and a verifier outage. All now end neutral; partial reviews say what was missed and do not move the last-reviewed commit.
- **The summary acted as deduplication state.** Findings folded into it by the comment cap disappeared on the next run. The summary now holds no fingerprints.
- **A run with nothing new overwrote the summary and turned the check green.** It now leaves the summary alone and stays neutral.
- **Deduplication ran after verification,** paying to re-verify posted findings. It now runs before, through a hook in the pipeline.
- **My switch-case fix counted removing a whole neighbouring case,** and the Swift grammar's case boundaries overlapped. Cases are now clamped to their own lines, and a boundary removal counts only if it is not a whole case.
- **The verifier's evidence check accepted quotes from anywhere in the file,** and rejected quotes of part of a line. It now accepts partial lines and requires a quote at the finding.
- **The sanitiser let through some links and one-click changes:** `~~~suggestion` fences, `www.` links and HTML. Fixed.
- **The Action had no spend cap.** It now has a token budget per review.
- **Defaults contradicted the plan.** Rules are now off by default, because none has 20 labelled real findings (section 2), and the default configuration is B1, the development-set recommendation (section 7).
- **The scripts could write into the reviewed repository** through `--out`. Both now refuse that and use read-only git only.
- **Documents overclaimed** in three places, all corrected:
  - the true real-code finding is an old bug in a touched construct;
  - most development numbers were not committed;
  - the injected bugs are blatant, and B0 found the 12 Swift ones too.
- **A commit message described a client app's implementation.** It was reworded before any push.

Tests: 107, all passing without a key.

Not done, and stated in the plan's status:
- Listing earlier findings that are no longer detected.
- Rules read from the base branch of the reviewed repository. They ship with the Action instead, which is the stronger protection.
- A bundled Action. Its dependencies are installed from the lockfile at run time.
- The live run on a demo repository.

## 13 November 2026, the remaining build items

- **Linter baseline** (`scripts/linter-baseline.ts`, `results/dev/linter-baseline.md`).
  - SwiftLint, limited to its capture, delegate, observer and timer rules, and ESLint with `@react-native/eslint-config`, run over the development positives and look-alikes and counted generously.
  - They caught 2 of 40 positives, both through `no-unused-vars` on an unused listener handle, and flagged 1 look-alike.
  - The first run hid a silent ESLint configuration failure, which read as "nothing caught". The script now stops whenever a linter fails to run.
- **Bundled Action.** `dist/action.mjs` is built with esbuild, with the parser's WebAssembly files in `dist/wasm`. Only Claude Code 2.1.259 is installed at run time, from `dist/package-lock.json`. A test and CI check that the committed bundle matches the source and runs from a foreign folder with a working parser. Installing from the lockfile in a clean folder gave the pinned CLI.
- **Earlier findings no longer detected.** These are now listed in the summary, for files the run reviewed in full. Their comments are left open for a person.

Tests: 110, all passing without a key.

## 13 November 2026, fourth review and fixes

A fourth independent review confirmed most earlier fixes and found the following, now fixed:

- **A review that never ran listed every earlier finding as "no longer detected".** The list is now computed only from files reviewed in full.
- **The check turned green while our earlier findings still stood.** It is green now only when nothing new was found, nothing is pending, and no earlier comment of ours may still stand.
- **A finding held back by the comment cap could vanish on an incremental push.** It also cost a full review of the top 40 files on every push over the file cap. Files over the cap, files whose review failed, and files with held-back findings are now carried in the summary as pending (encoded, so a path cannot break out), and reviewed again on the next push. The last-reviewed commit moves to the head unless the whole review failed.
- **The evaluation scored partial outcomes as complete and never retried them,** which would have biased the frozen run against C2 and C3. A partial outcome is now a failed, retryable attempt, unless the caller (the Action) asks to keep it.
- **A credential mismatch in any one call** now fails the whole run.
- **Two findings of one rule in one construct were both posted.** Deduplication now also applies within a run.
- **Invalid inputs** (a non-numeric cap, budget or file limit, or a severity in the wrong case) silently removed limits or dropped findings. They now end neutral with a message.
- **Rate limits.** `Retry-After` and `x-ratelimit-reset` are honoured, with a 60-second cap. A POST that failed with 5xx is not repeated. A refused check is reported.
- **Suggestion fences** nested in quotes or lists are rewritten. Paths in the summary are escaped, and markers count only directly after the summary marker.
- **Switch cases.** A case is clamped before a comment or blank line that precedes the next case, and a removed whole case starting with a comment no longer counts as an edit to the case above.
- **`bot_login`.** When GitHub records a different author for the summary, the job summary says what to set it to.
- **Build.** `esbuild` is pinned as a dev dependency, and `tsx` is no longer a runtime dependency.
- **Documents.** B0 was run only on the 12 Swift injections; there are four bug classes, not five; the truncation counts are now precise; the plan's sections 1, 3, 4, 5, 7 and 14 are reconciled with decisions 14, 15 and 18.

Tests: 119, all passing without a key.

## 15 and 16 November 2026: the remaining items I could do

- **Decision records.** ADRs 1, 3, 4, 5, 6, 7, 9 and 10 are drafted for the owner to rewrite. ADR 1 carries the measured CLI overhead: a median of 38 ms per call, under 2% of a call.
- **Yield spike on Bluesky.** 0 findings in 27 recent pull requests. A first attempt failed on a GitHub network reset, so the helper now retries dropped connections.
- **Purchase codebase.** None suitable found; the network cut off four of the six candidate clones. The purchase rules stay off by default, as plan section 7 prescribes for this case.
- **Public-code tuning window.** B1 and C3 on Open edX and Bluesky pull requests merged before 1 May 2026: one distinct true finding and no false positives. Network failures left C3 at 18 of 33 Open edX pull requests. See `eval/realworld/tune-window-1.md`.
  - Cloning the public codebases failed repeatedly (GitHub disconnects mid-transfer), so these runs went through the API spike tooling instead. It gained `--config` and `--before`.
- **A slip, caught by the staleness test.** A commit went in with the Action bundle stale. The test caught it and the next commit rebuilt the bundle; but the commit command did not stop on the failing test, which is a habit to fix.

## 16 November 2026, fifth review and fixes

A fifth independent review confirmed most of the fourth round's fixes and found these, now fixed:

- **Lost "gone" list.** A finding listed as no longer detected disappeared from the summary on the next push, and the check flipped back to neutral. Known-gone findings are now carried in the summary header, stay listed, and do not count as standing.
- **Wrong `bot_login`.** It duplicated comments with only a job-summary warning. The warning now goes into the pull request summary itself, the check title, and the log.
- **Double check write.** A failed check write after posting re-ran the failure path and wrote the check twice. It is now logged and the review's result is kept.
- **Slow 5xx retries.** A 5xx retry waited for the hourly rate-limit reset. The reset is used only when GitHub reports the limit spent.
- **Masked credential mismatch.** It was hidden when every per-file call failed, and the harness kept running. It is now checked first, and it stops the harness.
- **Misread inputs.** `dry_run`, rule ids (including the deferred rule), `auth_mode` and `timeout_ms` are now validated.
- **Summary limits.** Pending files stayed pending forever once out of scope, and the summary could exceed GitHub's limit on huge pull requests. Pending now holds only reviewable files. Lists are capped at 50, and the carried lists are compressed.
- **Spike output.** The tuning JSON files described themselves as B0, and left out verifier rejections and failed rows' tokens.
- **Documents.**
  - "63 reviewed" is 59 of 63.
  - The pull requests the yield spikes read are seen, and must leave the report window.
  - ADR 10's percentile claim, and the decision records' status, now "proposed" until the owner rewrites them.
  - ADR 1 now has the measured start-up cost: about 230 ms warm, 870 ms cold.
  - Plan sections 3, 8 and 14.
- **The owner's own app** is on the identifier list.

Tests: 129, all passing without a key.

## 17 November 2026: rules researched, corrected and extended

- **Action fixes from an end-to-end run with all rules on.** The comment footer was posted as escaped text, and the $1 per-call CLI budget default discarded normal B1 reviews, because the CLI prices calls at several times list price. Both fixed; the backstop defaults to $10.
- **Rule-set research** (deep research across Apple, Google, react.dev, React Navigation, library and tool documentation, plus an exposure count over private commits; the report is kept outside the repository). Every version 1 rule was right in substance and needed specific corrections, now made: see the commit "Correct the four rules against current documentation".
- **Development cases:** 22 new for the corrected clauses, 66 for four candidate rules. All AI-assisted.
- **Development runs** (`results/dev/README.md`): the old rule text misses 9 of the 11 new bug shapes and reports 2 new look-alikes; the corrected text reaches 100% recall with no false positives under B1 and C3. The candidates reach 96 to 100% under B1. C3 misses two-file cases by design.
- **Real code, round 2** (`results/realworld-summary.md`): 27 distinct findings in 119 private commits, against 2 in 107 before, with no false ones by the AI labeller. ERR-SWALLOWED gives most of them. Not a controlled comparison: round 2 also switched from C3 to B1.
- **For the owner:** provenance notes for the four candidate rules; the draft calls marked in their guidelines; confirming the round-2 labels; whether to group repeated ERR-SWALLOWED findings before it ships; a freeze tag and test sets for any rule that ships.

Tests: 130, all passing without a key.

## 18 November 2026: a fifth candidate rule, grouping, public evidence, sixth review

- **RN-SECRET-STORAGE**, the next rule the research ranked: guideline, 20 development cases, B0 audit, rule file.
- **Change filter.** The B0 audit found a true finding discarded in every repeat: it covered a changed line but started one line early, inside an unchanged callback. A finding now also counts when one of its own lines is changed code.
- **Grouping** (`group_threshold`, default 3): a rule that fires that often in one run gets one comment listing the rest, carrying every grouped fingerprint so none is posted again. Real code had produced a dozen comments for one pattern.
- **Public tuning window with the candidate rules** (`eval/realworld/tune-window-2.md`): 5 findings in 63 pull requests, 1 true, 3 plausible, 1 false. SW-SWIFTUI-OWNERSHIP gained clause 5 and a narrower clause 4 from them.
- **Sixth independent review**, of 7a57d57..61edac6: a wrong look-alike in SW-MAIN-THREAD, contradictions between and within rule files, an unlabelled bug in one case, untested refusal of the development rules, a credential-mismatch stop that a resume would skip, and two misleading claims in the docs. All fixed in 8765453.
- **All nine rules on 200 development cases**: B1 100% recall and no false positives for every rule; C3 76 to 100%, missing two-file cases. B1 stays the default.

Tests: 136, all passing without a key.

## 19 November 2026: seventh review and fixes

A seventh independent review covered 61edac6..1e52b74 (grouping, the range filter, RN-SECRET-STORAGE) and made a fresh security pass. Fixed, each with a regression test:

- **A grouped comment could turn the check green while one of its findings still stood.** A push that fixed only the lead's file marked the whole comment gone. A grouped comment now records its other files; when a push touches any of them, all are reviewed again, and the comment is gone only when every file was reviewed in full. The test reproduces the two-file case and fails on the old code.
- **Non-ASCII file names were skipped silently**: git quoted them (`"Caf\303\251.tsx"`), so the extension did not match. The Action and `review-local.ts` now read `git diff -z`, which also fixes tabs in names and copies.
- **Real source files skipped as tests**: `contests/`, `Latest.swift`, `Hammock.swift`. Test folders and Swift test files now match by Xcode naming (capital `Tests`, `Mock`).
- **Script safeguards for the private repositories**: the `--out` check compares paths as macOS does (letter case ignored); the read-only git wrapper refuses `--output`, `--ext-diff` and `--textconv`; `--commits` takes only hashes and `--rev` only revision names; `--repo` is resolved to its repository root and, for a linked worktree, the main repository; the spike scripts refuse a private repository before writing anything under `eval/realworld/`.
- **Script numbers are validated**: a missing or mistyped `--count` (`3O`) stopped the limit from limiting. Every numeric option in the scripts and the evaluation runner is now checked.
- **Smaller**: code in comments keeps `<` (generics showed as `Task&lt;Void, Never>`) and `@` (attributes gained an invisible space); an open `~~~` or four-backtick fence is closed with its own marker; network errors on GitHub calls are retried (a POST only when it cannot have been sent), and a comment that cannot be posted goes to the summary instead of discarding the review; `max_files: 0` is refused; an unreadable event file ends with a summary.
- **Rule text**: SW-SWIFTUI-OWNERSHIP clause 4 gave `@ObservedObject` as the fix for an `@Observable` model too (it is a plain property or `@Bindable`); SW-RETAIN-CYCLE now treats a `stop()` whose callers are not in the diff as SW-TASK-LIFETIME does. The development runs of 18 November used the earlier text and have not been rerun.

Not changed: `build/` stays skipped (documented). A `useFocusEffect` callback without `useCallback`, guarded by an `active` flag, refetches in a loop and neither React Native rule reports it; it is noted as a candidate rule. RN-SECRET-STORAGE's problems (comments taken as proof, any MMKV key counted as secure, matching by name) are listed in the README; the rule needs rewriting before it can graduate.

Tests: 147, all passing without a key.

## 28 November 2026: README for adopters, demo pull request, v0.1.1

- **README rewritten for someone deciding whether to use it**: examples of each version 1 rule, a quick start with measured cost (about 0.16 USD per commit), what is sent to Anthropic, and results with what is not yet measured. Configurations, development numbers and maintainer notes moved to `docs/project-status.md`.
- **First run on a live repository**: [the demo pull request](https://github.com/saeedbashir/mobile-pr-reviewer-demo/pull/1) plants three bugs next to one look-alike. v0.1.0 found all three, plus a fourth real one not planted (the order-status fetch in an effect can resolve after `orderId` changes), and flagged the look-alike: a `[weak self]` timer, reported because the observer cycle stops `deinit`. 0.05 USD.
- **Fix (v0.1.1)**: SW-RETAIN-CYCLE clause 5 now requires a block timer to use `self` strongly, as the evaluation guideline already said; a "Do not report" item stops consequences of one cycle being reported on other lines. A development case reproduces the demo file. SW-RETAIN-CYCLE development cases after the fix: 100% recall, no false positives (`results/dev/dev-retain-B1-demo-fix.md`). My first expected anchor for the new case was wrong (the opening of the call, not of the block, as the other observer case has it), which the first run showed as a miss.

## 30 November 2026: held-out window labelled

- **Result:** none of the shipped rules' 8 findings was confirmed true (1 plausible, 7 false). ERR-SWALLOWED, which is not shipped, had 3 true and 4 false. The [write-up](../eval/realworld/heldout-1.md) has the details.
- **The labelling plan changed.** The owner was going to label the findings, but chose to have Claude label them first and then review the labels. The owner corrected them in two rounds after seeing the results: five labels changed, three of them twice. The results are published as AI-labelled and owner-reviewed, not human-labelled. The recorded labelling times were left as they were.
- **Claude's first labels had mistakes.** Some notes stated things Claude had not checked: that a Rocket.Chat database error would leave the app stuck on its loading screen, that a database read takes milliseconds, and that Firefox's middleware is created once. The first two were wrong or unmeasured; the third was confirmed later. Claude had also recorded the labels as "reviewed by the owner" before that review had happened, and corrected it before anything was committed.
- **No rule changes.** The write-up lists the problems as version 2 candidates. If they are used to change the rules, this window becomes a tuning window and version 2 needs a new one.

## 30 November 2026: new test plan

- **Version 1 will not get a test-set run**, and real bug fixes replace hand-written cases for version 2 ([ADR 11](adr/0011-bug-fix-test-set.md)). The owner approved this after seeing the poor held-out results, and the record says so. The entry above, which says the rules stay frozen until that run, describes the earlier plan.
- **The owner approved the [protocol](bug-fix-test-protocol.md)** before any rule changes or searches for bug fixes. It is frozen by the signed tag `v2-protocol-frozen`. Anthropic's model page listed June 2026 as the training cutoff for `claude-sonnet-5-5` on this date. Only the month is given, so the fix window would start on 1 July 2026. The cutoff is checked and recorded again at `v2-rules-frozen`.

## 30 November 2026: first part of the bug-fix test tooling

- **Built:** the protocol's rules for choosing, ordering, sampling and reporting cases (`eval/bugfix.ts`), the repository and fix searches (`scripts/bugfix.ts`), and the first blame step of tracing a bug. The 17 new tests use only made-up data and throwaway git repositories. The searches have not been run against GitHub.
- **The searches cannot run early.** They stop unless both freeze tags are signed and in order, and nothing on the frozen list in `scripts/bugfix-git.ts` has changed. That list includes the protocol, rules, `src/`, scorer and collection scripts. They also refused to run in this repository, because `v2-rules-frozen` does not exist yet.
- **One detail the protocol leaves open:** it asks for "an open-source licence" without saying how to check. The script accepts licences GitHub recognises that the Open Source Initiative has approved. Repositories whose licence GitHub cannot recognise are left out, even if it is open source.
- **Not built yet:** screening records, the rest of the tracing checks, the owner's check sheet, and the two test runs with their scoring. These come before version 2 rule work, as the protocol requires.

## 30 November 2026: bug-fix test tooling, part 2 (missed bugs)

- **One file selection for the Action and the test.** The code that picks which files a review reads moved from `src/action.ts` to `src/select.ts`, and both now use it. It is meant to behave exactly as before: the existing Action tests pass unchanged, and `dist/` is rebuilt.
- **Screening and the owner's check** (`npm run bugfix:cases`): candidates must be decided in order. Each case is checked against GitHub and its git history. The owner's sample is drawn once, and each verdict applies only to the exact version that was checked. A mistake still counts after it is corrected. Whether the bug was really absent before the original pull request is still a person's judgement.
- **The run and score** (`npm run bugfix:recall`): it uses the Action's defaults, and a test compares them with `action.yml`. A usage limit, sign-in problem or failure to start Claude pauses the run and counts nothing, even if it hits only the grounding retry. Service errors are retried up to twice. Timeouts, spending limits and invalid output count as misses.
- **Two details the protocol leaves open:** a case whose code has disappeared is listed as `not run` and counts as a miss, and a timeout is not treated as a network failure. Both choices can only lower the score.
- **Live check on Open edX only**, which the protocol excludes, with no model calls. It covered the pull request search, recognising an app, copying a repository with nothing checked out, file selection, blame, linking a commit to its pull request, and a missing commit. The first phrase tried, "snapshot", found nothing, so the search was compared with the full text of the pull requests. "snapshot" was in none of them. Three neutral phrases found every pull request that contained them, plus a few that did not, which screening would reject. The repository-list search has not been run live, because that would build the list early.
- **Not built yet:** the false-alarm test on new pull requests, with its labelling and score.

## 30 November 2026: bug-fix test tooling, part 3 (false alarms)

- **Built** (`npm run bugfix:fresh`): choosing new pull requests, running the reviews, labelling and scoring. Both tests now share one review function (`scripts/bugfix-review.ts`). This completes the tooling the protocol asks for before version 2 work. No rule had changed when it was committed.
- **Choosing:** only pull requests merged in the four weeks after `v2-rules-frozen`, to the second, and the command refuses to run before those four weeks are over. It checks whether each one can be reviewed only as far as it needs to. A test confirms this picks the same ones as the protocol's order.
- **Labelling:** labels come from a person, in their own terminal. The tool holds no AI labels, and neither labeller is shown the other's. A correction is a separate line, so the original label stays, and both scores are published. Scoring refuses until the labels are complete and committed.
- **Two details the protocol leaves open:** "findings per 100 pull requests" is given for all findings and for distinct ones. Distinct means the same repository, rule, file and quoted code, ignoring spacing, as in the first held-out window.
- **Not run from start to finish:** every command needs `v2-rules-frozen`, which does not exist yet. The tests use made-up data.

## 30 November 2026: version 2 starts, with the retain-cycle rule

- **Change:** SW-RETAIN-CYCLE no longer reports an object that the code shows lives as long as the app. That means the app delegate, the instance held in a static or global constant (with no other instance created), or a middleware or reducer of the app's single store. A name, an explicit `[self]` or a scene delegate is not enough. A timer, observer or subscription that is added again without removing the earlier one is still reported.
- **Cases came first.** Seven development cases were written before the rule changed, and the version 1 rule was run on them. It caught all 19 bugs but flagged all three new look-alikes. With the change, it still catches all 19, including the four bugs the exemption must not hide, and flags none of the 16 look-alikes ([results](../results/dev/README.md)).
- **On the two pull requests that prompted it,** version 1 reported all five false positives in each of three runs, and version 2 reported none. This is tuning data, not evidence about new code.
- **Known gaps:** the rule still reports an object when the only sign that it lives as long as the app is in a file outside the change. A type that provides a `Middleware<AppState>` is assumed to belong to the app's single store, which could hide a real leak if an app creates one for each screen.
- **Nothing is released.** v0.1.2 still has the version 1 rules.

## 30 November 2026: version 2, local reads and evidence from other changed files

The owner approved both changes before any work on them. The cases came first, and the old rules were run on them ([results](../results/dev/README.md)).

- **RN-ASYNC-RACE:** a request now includes any asynchronous call whose result can arrive late, including local reads that wait. A local read is left out only when the code shows that every path is synchronous. A name that sounds local or cached is not enough. This fixed the new look-alike and lost none of the 17 bugs. **It did not fix the Rocket.Chat false positive that prompted it.** The setting that makes that read immediate is in a file outside the change. Trusting names would hide that finding, but real bugs too, so the rule stays strict.
- **SW-RETAIN-CYCLE:** the code that stores a closure may now be in another changed file, if the changed files show that it is kept and that `self` keeps the object that stores it. **No result changed.** The model already reported such cycles, although the old text excluded them. That is why the Kickstarter leak, a real bug, was labelled false. The text and the reviewer now agree. The held-out label stays as it is, because it judges the version 1 rules.
- **Known limits:** C2 and C3 review one file at a time, so they cannot see a second file. The default, B1, can.

## 30 November 2026: the test runner could pick up other projects' tests

- **What happened:** a temporary script that compared the rules on real pull requests also downloaded 29 of Rocket.Chat's test files into the git-ignored cache. Vitest had no include setting, so the next `npm run check` tried to run them. All 29 failed, and none of their tests were counted. Some of their code may still have run before they failed, and this cannot be ruled out, because the error details were not kept. TypeScript and ESLint already skipped the cache, but Vitest did not.
- **The failure was missed:** the check's output was piped through a filter, which hid that it had failed, so `9fb8c57` was pushed anyway. This project's 193 tests had passed, and so did CI, which has no cache.
- **Fix:** `vitest.config.ts` limits Vitest to `test/`. With the 29 files still in place, Vitest listed only this project's tests. The files were then deleted. The copies made for the bug-fix test are never checked out, so they leave no files for Vitest to find.

## 30 November 2026: version 2 checked before its freeze

- **All four shipped rules were rerun together** at `2c7b666`: 130 development cases × 3, all right in every run, with no failed reviews ([results](../results/dev/README.md)). That meets the bar set before any result was seen. It means version 2 is ready to be tested, not that it is accurate.
- **Training cutoff:** on 30 November 2026, Anthropic's model page still gave June 2026 for `claude-sonnet-5-5`, with no day. Under the protocol, the fix window starts on 1 July 2026 (`eval/bugfix/cutoff.json`). The page will be checked again just before the freeze.
- **Known false alarm:** version 2 still reports Rocket.Chat #7903.
- **Version 2 is not frozen.** That needs the owner's approval.

## 30 November 2026: version 2 tuning round on real pull requests

- **Why:** the owner chose to keep improving version 2 before freezing it. Perfect scores on the development cases could not show what was missing, so version 2 was run on 290 older public pull requests from repositories the final tests leave out ([write-up](../eval/realworld/tune-window-3.md)).
- **Result:** 11 distinct findings, which an AI reviewer labelled 7 true, 3 plausible and 1 false. The owner has not reviewed the labels. **The 7 true ones are only 3 separate bugs, and only one was introduced by a pull request it was reported on.** These are tuning numbers. They do not show that version 2 is accurate, or better than version 1.
- **It found a problem in version 2:** the wider RN-ASYNC-RACE wording probably made a false alarm on a WatermelonDB read more likely (Mattermost #10125). It also found an unstable false alarm, which version 1 has too, on `UIHostingConfiguration`'s content closure. Neither is fixed yet.
- **Interrupted once:** a usage limit stopped 42 reviews. They were set aside and run again, not counted as clean.

## 1 December 2026: back to the version 1 rules

- **Version 2's rule changes were taken out before any release**, and the rules are version 1's again. The details are in the [results](../results/dev/README.md). Version 2 had no app-lifetime false alarms on the pull requests checked, but it added a Mattermost false alarm. In a side-by-side test, it also caught a real Kickstarter leak in 5 of 10 runs, against 9 of 10 for version 1.
- **Claude blamed the wrong text.** It was sure one RN-ASYNC-RACE sentence caused the Mattermost false alarm, but removing it made no difference. It had also assumed that the reviewer does not see "Known gaps", when it does. No cause was found.
- **Near-perfect scores on the development cases hid both problems.** They showed up only on real pull requests, and with more than three runs of each.
- **Two much shorter fixes were then tested on version 1, one at a time.** The app-lifetime fix failed. The `UIHostingConfiguration` fix looks good so far, but a usage limit stopped its test. Neither was added.
- **Smaller runs from now on.** A few large runs used up the owner's Claude plan more than once. Runs will be small and agreed in advance, and will stop early once a fix has clearly failed.

## 1 December 2026: v0.1.2 never worked

- **What happened:** the v0.1.2 commit (`f99f6b1`) changed the description in `action.yml` to one with a colon and no quotes, which is not valid YAML. GitHub could not load the Action, so every workflow run using v0.1.2 failed before the review. `@v0` moved to v0.1.2, so it failed too. v0.1.0 and v0.1.1 are not affected.
- **Why nothing caught it:** the demo repository still used v0.1.1. The tests ran the code and the bundle but never parsed `action.yml`, and CI never loaded the Action. Claude made the change and released it without running that version. It also told the owner, before this was found, that people on v0.1.2 and `@v0` already had the version 1 rules.
- **How it was found:** a pre-release run of the next version on the demo repository failed before any review started, so it made no model calls.
- **Fix:** the description is now quoted. A test parses `action.yml` and the example workflow with a YAML parser, and it fails on v0.1.2's line. A CI job has GitHub load the Action and run its self-test, with no key and no review. Every release will also be run on the demo repository before it is tagged.

## 1 December 2026: correction about version 2 and Kickstarter #2934

- **Version 1 also misses this leak often.** In a new test, it caught #2934 in 7 of 12 runs. The earlier 9 of 10 was partly luck. Over both tests it caught it in 16 of 22, and the final version 2 rules in 6 of 13. The difference could be chance ([results](../results/dev/README.md)).
- **What this changes:** Claude gave too much weight to one 10-run comparison. That comparison was the main reason for taking out version 2's SW-RETAIN-CYCLE changes, so that reason is now weak. The Mattermost false alarm came from the other rule, RN-ASYNC-RACE, and is not affected. No rule has changed because of this.
- **The v0.1.3 changelog** says one real leak "was caught less often". That is what the first comparison showed, but the evidence is weaker now. v0.1.3's tag cannot be changed. The changelog on `main` now links to this correction.

## 1 December 2026: plan and first tool for the new-project check

- **The owner approved a small check on projects never used here**, to help decide whether the next release is v1.0.0 ([plan](new-project-check.md), published in `f89620f`). It does not wait for the four-week test, which is still planned for later. The plan's bar for v1.0.0 is lower than the one Claude first suggested, and the plan says so. It also says that an unclear result is likely.
- **Built before any search:** the code that chooses projects and pull requests (`npm run newcheck`), and the rules for batches, stopping early, running group 2 and reading the result (`eval/newcheck.ts`). The tests use made-up data, and compare the numbers with the published plan. The command refuses to search if the plan, candidate rule or shipped rules have changed, or if its code is not committed.
- **Shared code:** finding repositories and checking that they are apps moved from `scripts/bugfix.ts` to `scripts/bugfix-repos.ts`, so the bug-fix test and this check use the same code. The bug-fix commands still refuse to run before their freeze.
- **Not done yet:** the search has not been run, so it has not been tried on GitHub. Running the reviews, labelling the findings and writing up the results still need tools.

## 1 December 2026: the project search stopped, and its downloads were changed

- **What happened:** the first search on GitHub ran at `4ef95e3`. It stopped after 44 minutes, when a connection to GitHub failed during a download. It was restarted with the same code, then stopped a few minutes later, at the owner's request, to make this fix. No pull request was ruled out because of either stop.
- **Cause:** the script downloaded each file over its own connection, at about 34 files a minute, and did not retry a failed download. A large pull request could take more than 10 minutes. The tests used made-up data, so they did not show this.
- **What had been seen:** GitHub gave 1,364 Swift repositories to check. 15 had been ruled out, and the 16th was still being checked: 8 of its first 9 pull requests could be used, and it needs 20. No project had qualified, React Native had not been started, no project list existed, and no reviews had been run.
- **Fix:** `scripts/prefetch.ts` downloads all the files for a pull request in one request, before they are checked. A failed copy or download is retried up to three times. If it still fails, the search stops, as before. **The plan, the rules and orders for choosing projects and pull requests, and the code that decides whether a pull request can be used (`selectAt`) have not changed.** The bug-fix test's scripts have not changed either.
- **Check:** a test on a made-up repository gives the same result as a full copy, with nothing left to download. The 9 finished pull requests were also checked again, using a new copy of the project and the new download step, with other downloads switched off during each check. **All 9 gave the same result.** The first 5 took about a minute and a half instead of about 16 minutes, both including copying the project.
- **The search continues from its saved answers,** so it uses the same GitHub results as before.

## 2 December 2026: projects found one group at a time

- **The owner approved a dated change to the plan** ([`00f5aae`](new-project-check.md#change-on-2-december-2026)), which Claude suggested. The search stops once it has group 1's 5 projects, so its reviews can start sooner. Group 2's projects are found later, in the same order and only if needed, and group 1 must come out the same. The bar and the other rules are unchanged.
- **What was known:** the change was written while the search was still running at `f987996`, and no project was known to qualify. Before that search was stopped, it reported that the first Swift project, `kmgcc/Muci`, qualifies. The order is fixed, so this does not change which projects are chosen.
- **Code:** `npm run newcheck -- projects --group 1` writes `eval/newcheck/list-group1.json`. The command now checks the plan against the change's commit, and the candidate rule against the plan's first commit.

## 2 December 2026: group 1's first list, and React Native pull requests that must change the app

- **The first search for group 1 finished** at `dcfc60c`, after about 2 hours 40 minutes. It was not published. Claude looked at what the 100 pull requests would review: 2 of the 5 projects were not apps in the plan's sense, and one more was mostly web and server code. 161 of its 162 files were outside its mobile app.
- **The owner approved a second dated change** to the plan ([`cb61d86`](new-project-check.md#second-change-on-2-december-2026)), on Claude's suggestion. A React Native pull request now counts only if it changes a file inside a React Native app folder at its final commit. `scripts/app-folders.ts` finds those folders with the plan's own app test. It downloads only `package.json` files.
- **The owner's review:** Superwall-iOS (a library) and Clawdi (no React Native app) were removed, with reasons in `eval/newcheck/decisions.json`. Muci stays: it is a macOS app, and the plan does not require iOS.
- **Why the app check missed these:** it accepts a project once one target or one `package.json` passes. An SDK's example app and a test fixture both pass. The owner's review is the step meant to catch this, and it did.

## 2 December 2026: tools to run and label the new-project check

- **Built while the group 1 search ran, and before any review:** `npm run newcheck:review -- run --group 1 --batch 1`, `label` and `status`. No model was called to build or test them.
- **Running reviews:** it reuses the bug-fix test's runner. Each pull request is reviewed once with the Action's defaults. Service errors are retried up to twice. A usage limit, sign-in or start-up problem pauses the run without counting the attempt, and the run carries on from there. Reviews use the candidate rules, and the run refuses to start unless their hash is the published one. The settings and the committed review code are saved when group 1 starts, and any later batch with different ones is refused.
- **Order:** a batch starts only after the batches before it are finished, and once every finding so far has the owner's label. After a clear problem (section 6), no batch can start. Group 2 can start only after group 1 is finished, if it has fewer than 5 findings.
- **Labelling:** the owner labels each new distinct finding in their own terminal. No AI label exists. A false finding needs a cause, written before it is compared with earlier ones, and an answer about whether it is a real bug that the rule does not cover. The owner then says whether it has the same cause as an earlier false finding. Labels are added to a file and never edited.
- **Kept local until the check ends:** reviews, raw outputs and labels go in `results/runs/newcheck/`, which is git-ignored. They are published once, as section 7 says. `status` shows only counts.
- **Moved:** the plan checks are now in `scripts/newcheck-plan.ts`, shared by both commands. The search for group 1 was started at `f532152`, before this move. The rules for choosing projects are the same.

## 2 December 2026: the group 1 search stopped again

- **What happened:** after about 6.5 hours, while checking React Native projects, one request to GitHub's API timed out ("i/o timeout"). The `gh` wrapper retries some network errors, but not that one, so the search stopped. The 3 Swift projects had qualified. No list was written, and nothing was reviewed.
- **Fix:** the search now retries GitHub's API calls for pull requests (5, 20 and 60 seconds apart), as it already did for downloads. `scripts/github.ts` is unchanged, because the frozen bug-fix test uses it. The rules for choosing projects are the same, and the rerun reuses the saved GitHub answers.

## December 2026: group 1's list published

- **The search finished** at `a523245` after about 5 hours, with 3 Swift and 2 React Native projects. The owner checked each one, with its description and the folders its pull requests change, and kept all five. They are listed on the [plan page](new-project-check.md#group-1), with the list's hash.
- **Bug-fix test:** the five projects were added to the private exclusion file, as the plan says. The group 2 search now ignores exclusion entries that are projects of a published group, so that it can still choose group 1 again.
- **Plan guard:** the review tools refuse to run if the plan page changed after its last commit. Adding the list changed the page, so a separate constant now records that commit. The rules for choosing projects and pull requests did not change.

## December 2026: batch 1 of the new-project check, and a review size limit

- **Batch 1 ran** on 4 December 2026, with the owner's approval: 20 pull requests, 4 from each project of group 1, for 3.54 USD. 18 were reviewed and had no findings. 2 failed.
- **Why 2 failed:** both were Muci pull requests that change more than 40 files. The 40 files the Action chose came to about 740,000 and 870,000 characters. The Claude CLI refused each prompt as too long, before any model call and at no cost, so the retries could not help. In a real pull request, the Action would have reviewed nothing and ended neutral.
- **Why the check stopped:** a local count, with no model calls, showed that at least 7 more of Muci's pull requests would fail the same way. The plan allows at most 5 failures in 100, so group 1 could no longer meet the bar. The owner chose to stop, fix the Action, and restart the check on new projects. Fixing the review code makes these pull requests tuning data (plan, section 1).
- **Fix:** one review now reads at most 300,000 characters of rendered code. Reviews used about one token for every 2.3 to 2.5 characters, so this is about 130,000 tokens. The largest review that worked was about 348,000 characters. Files that would take a review over the limit are left out in order, listed under "Not reviewed", and picked up on a later push. Any one file fits, because files over 100 KB are already skipped.
- **Effect on group 1, counted locally:** every pull request now fits. 13 of Muci's 20 leave files out, as do 9 of the other projects' 80.
- **Not fixed here:** `npm audit` reports a new low-severity advisory in `minimatch`, used only by the lint tools. The Action's own dependencies have none.
- **Live check of the fix:** one review of Muci #30, with the owner's approval. It finished, reading 12 files and leaving 127 out for size, for 0.50 USD. It is tuning data and not counted.
- **Restart:** the plan has a dated section, [Restart on 7 December 2026](new-project-check.md#restart-on-7-december-2026). The stopped run's list, settings and per-review results are in `eval/newcheck/stopped-1/`. Its local outputs were moved to `results/runs/newcheck-stopped-1/`, so the new run starts empty. The search for the new group 1 runs next, with the old group 1 left out through the exclusion file.
- **`minimatch`:** `npm audit fix` replaced three nested copies of 11.0.9, used only by the lint tools, with one copy of 11.0.10. `npm audit` is clean again.

## 7 December 2026: the restarted search met a deleted repository

- **What happened:** after 26 minutes, with 3 Swift projects and 1 React Native project qualified, the search reached a repository in the saved search results that GitHub no longer serves. Its file list returned 404, and the search stopped. No list was written.
- **Fix:** when the app check gets a 404 and the repository itself also returns 404, the repository does not qualify, because it is no longer public (section 2). That answer is saved. A 404 for only a branch still stops the search. The rules for choosing projects are unchanged, and the rerun reuses the saved answers.

## 7 December 2026: the owner's review of the restarted group 1

- **The search finished** at `cc4913b`, run from the owner's terminal so that it would survive the Claude session ending. It found apphud/ApphudSDK, openhab/openhab-ios and callebtc/sayit for Swift, and Kaos599/Maglev and mrzmyr/pixy-mood-tracker-app for React Native.
- **Removed:** ApphudSDK, a purchases SDK. 99 of the 103 files its pull requests change are in the library, and only its example app passed the app check. The reason is in `eval/newcheck/decisions.json`. The owner kept the other four, on Claude's suggestion. The next Swift project in order takes ApphudSDK's place.
- **The replacement:** the search ran again at `312130c` and chose bilipp/Lume, a SwiftUI IPTV player. The owner kept it, and the new group 1's list was published on the [plan page](new-project-check.md#group-1-after-the-restart) with its hash. The five projects were added to the private exclusion file.

## 7 December 2026: Claude labels the findings

- **Batches 1 and 2 of the restarted group 1** ran with the owner's approval: 40 pull requests, all reviewed, no failures, 7.03 USD. Batch 2 had one distinct finding, in Kaos599/Maglev#20. The tools stopped there until it was labelled.
- **The owner decided that a person should not label the findings,** and that Claude should. Claude advised against it, because Claude would be judging a Claude model's findings. The owner chose to go ahead. The change is published in [its own dated page](new-project-check-labelling-change.md), before Claude read the finding. It is not on the plan page, because changing that page during a group stops the review tools.

## 7 December 2026: the new-project check ends

- **Batches 3 to 5** ran with the owner's approval and had no findings. Group 1: 100 pull requests reviewed, none failed, 1 distinct finding, labelled false by Claude, 17.30 USD.
- **The owner chose not to run group 2,** on Claude's suggestion, and closed the check. The result is "unclear", so there is no v1.0.0. The [Result](new-project-check.md#result) section and `eval/newcheck/results/` have everything.
- **Lesson:** the rules almost never fire on ordinary pull requests: 1 finding in 100 here, after 11 in 290 and 8 in 296 earlier. More checks of these four rules will not say much. Rules for more common bugs would.
- **v0.2.0 prepared** on the branch `release/v0.2.0`, at the owner's request: the candidate SW-RETAIN-CYCLE replaces the shipped one (the four files' hash is the tested `4c978a73…`), the version is 0.2.0, and the README, changelog and usage guide report the check and the size limit. It is tagged only after the owner approves the notes and a demo review of the exact commit passes.
- **README reorganised** at the owner's request, because it read like a test report: it now leads with what the tool catches, setup (API key or subscription), configuration and security. Accuracy is one short, plain section, and every result moved to [docs/results.md](results.md) unchanged in substance.

## 7–13 December 2026: the demo check before v0.2.0

- **The demo review of the release commit found the 3 planted bugs and the real cycle, plus a false alarm** on the safe `[weak self]` timer. Its own text said the timer was not a cycle. Repeated on the same commit, it flagged the timer in 2 of 3 reviews.
- **A worked example in the rule did not help:** 2 of 3 again. It was removed, so v0.2.0 ships exactly the rule files the new-project check measured (`4c978a73…`).
- **The comparison with v0.1.3 could not run:** the demo's subscription token hit its weekly usage limit. The failed review said only "cli-error", so the Action now logs the reason in the job log.
- **The owner had agreed to release either way,** with the false alarm in the [results](results.md) and the changelog. Lesson: one demo run is not enough to call a release clean; the release check should be at least three runs.

## 13 December 2026: a code check for the weak-self false alarm

- **What:** after grounding, a SW-RETAIN-CYCLE finding is dropped when the first closure that opens on its anchored line captures `[weak self]` or `[unowned self]`. The rule never reports such a closure, and wording in the rule did not stop the model doing it (2 of 3 demo reviews, before and after a worked example). Observer lines are left alone (clause 8), and so is a line where a strong closure opens first. The drop is recorded with the dropped findings, and it is not retried, so the model cannot move the finding to another line.
- **Checked on past data, with no model calls:** of 1,286 retain-cycle findings in earlier development runs, 1 was anchored on such a line, and it was a look-alike (`r4-observer-weak-timer`, the same shape as the demo). None of the labelled real-world findings starts that way except one labelled false, which the check keeps because a strong closure opens first on its line.
- **Not yet measured on the demo:** that needs 3 demo reviews after the subscription limit resets.
- **Demo check of v0.2.1** (`3973bf0`, with CLI 2.1.341 and the check), 13 December 2026 after the limit reset: 3 of 3 reviews caught the 3 planted bugs and the real cycle, and none posted on the safe timer. 0.134 USD. The demo pull requests first did not start because the demo's `main` had moved; a merge commit that kept the candidate fixed it.

## 13 December 2026: rule check for v0.3.0

- **Development run** of all nine rules on 224 cases: no false positives, recall 100% except SW-TASK-LIFETIME 7 of 8. 8.26 USD.
- **Real code:** group 2 of the new-project check's selection (never run before), 100 pull requests, all nine rules. 6 findings, all ERR-SWALLOWED, labelled 2 true and 4 plausible. No rule met the bar, so v0.3.0 is not released. 22.35 USD. [Write-up](rule-check-v030.md).
- **Labelling:** Claude's first labels (4 true) were committed before a blind second labelling by another Claude agent (2 true). The second cited facts the first had missed; after checking them, the first labels were revised. Lesson: a single labeller misses context that changes the label; read the called function and the surrounding pattern before calling a dropped error a bug.
- **Lesson for the rules:** narrow rules rarely fire on everyday pull requests, now measured for all nine. ERR-SWALLOWED fires but cannot tell deliberate best-effort calls from real bugs. Making it say "report only when the failure leaves the user believing it succeeded" is a candidate change, to be tested on new data.

## 14 December 2026: ERR-SWALLOWED version 2 check

- **Rule:** narrowed to failures the code hides, with purchases as an exception, and five new "Do not report" cases. Development runs: 100% recall, no false positives (2.59 USD for two runs).
- **Projects:** group 3 of the new-project selection, made with the same code with only the group limit raised. Four libraries or SDKs were removed before any review, each with a reason in `eval/rulecheck/decisions.json`. The plan, bar and list were pushed (`9389c7a`) before the first review.
- **Real code:** 100 pull requests, 22.63 USD, 8 findings. ERR-SWALLOWED found 2 and neither counts as true, so it does not ship. One shipped-rule finding (RN-ASYNC-RACE) counts as true.
- **Labelling:** two blind Claude agents this time, run in parallel, with "true" only when both agree. They agreed on 7 of 8.
- **Lesson:** narrowing removed the false alarms but also nearly all the findings. A rule that sees one diff at a time can't tell whether a failure reaches the user, because that is often decided elsewhere (here, a command bus that records failed sends). Further prompt-only narrowing of ERR-SWALLOWED is unlikely to pay off.

## 14 December 2026: context check (ADR 12)

- **Built:** `src/context.ts` picks excerpts from other files of the commit with `git grep`: definitions of what the flagged lines call, and places that use the enclosing type or component. Configuration B1X gives them to the verifier. 14 tests.
- **Trial:** 41 labelled public findings, each checked with and without excerpts, for 3.76 USD. With excerpts, SW-RETAIN-CYCLE kept all 7 true leaks and dropped 5 of 6 false ones. ERR-SWALLOWED, the target, did not improve: 4 of 5 false findings were kept.
- **Stopped as planned** before the 100-pull-request check. B1X stays in the evaluation, and the Action refuses it.
- **Process slip:** the first commit was pushed after a failed check run. The command checked the exit status of `tail`, not of the checks. The failure was a stale bundle at test time: the tests run before the bundle step rebuilds it. A rerun passed on the same tree. From now on, the push waits for the "ALL STEPS PASSED" line.
- **Lesson:** for swallowed errors, the disagreement is about what counts as hidden, not about code the reviewer cannot see.
