# Tier B codebase candidates

Milestone 0 input for the owner's choice (plan section 7). The choice is made on tune-window yield only, and it is the owner's.

## Swift: openedx/openedx-app-ios, spiked on 13 November 2026

**Licence and activity:** Apache-2.0, not archived. The GitHub search `repo:openedx/openedx-app-ios is:pr is:merged merged:>=2026-05-13` returned 25 merged pull requests in the six months to 13 November 2026. Of the 50 Swift pull requests in `spike-prs.json`, 17 were merged after 13 May 2026.

**Opening commits** (`spike-prs.json`). For 50 merged Swift pull requests, created from December 2024 to October 2026:

| Method | Count |
|---|---|
| Estimated from commit dates (last commit dated before the pull request opened) | 38 |
| Estimated from the "before" commit of the first force-push | 7 |
| Not recovered | 5 |

- **These are estimates, not verified opening commits.** Commit dates are set by authors. A commit created before opening but pushed later would be misattributed. The force-push method assumes no ordinary push happened before the first force-push.
- **"Fetchable" means the commit still exists, not that it is the right one.** All 45 estimated commits are still fetchable, and 27 of them differ from the merged head.
- **GH Archive's record of each pull request being opened was not checked.** It is the way to validate these estimates. It needs no model, but it does need about 50 hourly archive downloads, roughly 50 to 150 MB each.

**Yield** (`spike-yield-merged.json`): configuration B0, run once on each merged head with `claude-sonnet-5-5`.

How this run was set up, which limits what it shows:

- **Not the planned pipeline.** B0 has no criteria and reviews the whole pull request in one call.
- **Truncated.** 15 of the 50 pull requests were cut at 40 files or 300,000 characters.
- **An older prompt.** It still told the model to report only bugs the pull request introduced. Since removed, so the code's change filter decides. That sentence is the likely reason no pre-existing finding was recorded.
- **Merged heads only.** The opening-commit run was not done.

| Rule | Findings in changed constructs | Distinct | Rate per pull request (95% interval) | Pull requests for 20, at that rate |
|---|---|---|---|---|
| SW-RETAIN-CYCLE | 4 | 3 (two pull requests touched the same closure) | 0.08 (0.02 to 0.20) | about 250 (roughly 100 to 900) |
| IAP-TXN-LIFECYCLE | 0 | 0 | at most 0.06 | at least 334 |
| IAP-UNVERIFIED-UNLOCK | 0 | 0 | at most 0.06 | at least 334 |

- **Intervals.** The interval for 4 events is the exact Poisson interval (1.1 to 10.2 events in 50 pull requests). The zero rows use the rule of three.
- **All 4 findings came from truncated pull requests** (#665, #653 twice, #577). Truncation lowers the count; it does not raise it.
- **Cost:** about 4.1 million input tokens. The CLI's reported cost ($30.64) uses an unknown cost basis for this model; `src/cost.ts` now computes cost from tokens instead.
- **Tier B deduplication:** the same finding appeared in two pull requests that touched the same code. Findings need deduplicating by fingerprint across pull requests, not only between the opening commit and the merged head of one pull request.
- **What this suggests, for the owner to weigh:** at this repository's pace, 20 findings for one rule could take years of history. Re-running with the per-file pass and without truncation would give a better estimate before deciding.

## React Native: bluesky-social/social-app, spiked on 15 November 2026

- **Pull requests:** 30 merged pull requests touching TypeScript, created 7 to 13 November 2026 (`spike-prs.json`). For 26 of them the opening commit was estimated, and is still fetchable; 16 differ from the merged head.
- **Yield** (`spike-yield-merged.json`): B0, one call per pull request, at merged heads, with `claude-sonnet-5-5`.
  - 27 pull requests were reviewed. 3 failed on network resets from GitHub that persisted through retries.
  - **No findings for any rule.** By the rule of three, that is fewer than 0.11 per pull request, so at least about 180 pull requests would be needed for 20 findings.
  - About 700,000 input tokens.
  - That run's B0 prompt also listed the deferred IAP-UNVERIFIED-UNLOCK; later runs use the version 1 rules only.
- **Reading:** Bluesky merges about 200 pull requests a month, so volume is not the problem; the bug classes are rare here. The plan's earlier note stands: its data fetching goes through React Query, which RN-ASYNC-RACE stays silent on.

## React Native: bluesky-social/social-app, earlier notes

- **Licence and activity:** MIT, not archived. 1,261 merged pull requests in the six months to 13 November 2026, by the same search.
- **Fit:** the plan already notes it has no purchase code and leans on React Query, which RN-ASYNC-RACE stays silent on.
- **To run:**

```bash
npm run spike:fetch -- --repo bluesky-social/social-app --count 50 --lang tsx
MPR_AUTH_MODE=subscription npm run spike:yield -- --repo bluesky-social/social-app --limit 50
```

## Purchase code: candidates from a GitHub code search, not yet checked

- **Search:** Swift files mentioning `Transaction.updates`, `finishTransaction`, `Transaction.currentEntitlements` or `AppStore.sync`.
- **Filter:** a permissive licence, not archived, and at least 20 merged pull requests in the six months to 13 November 2026.
- **Not checked:** how much purchase code each has, whether it is raw StoreKit or wrapped, and who writes the pull requests.

| Repository | Licence | Merged PRs, 6 months | Notes |
|---|---|---|---|
| kmworks/kmreader | MIT | 460 | Komga reader app; nearly all recent pull requests by one author |
| hyodotdev/openiap | MIT | 335 | A purchase library and specification, not an app. Library code is a different population from app code |
| security-union/remote-shutter | Apache-2.0 | 145 | Camera remote app; one author plus automation |
| kylebshr/luka-ios | MIT | 83 | One author |
| louiskl/Earnote | MIT | 46 | |
| mtxmiller/LyrPlay | MIT | 40 | One author |

**Checked on 15 November 2026:**

- **Code search was unusable.** GitHub's code search was rate-limited and returned nothing, so each candidate's latest snapshot was cloned and searched locally.
- **Unstable network.** It cut off most clones despite three attempts each, so four of the six could not be checked.
- **`kylebshr/luka-ios`** (99 Swift files) has 1 file with raw StoreKit code and no SDK. That is too little purchase code to yield 20 findings.
- **`hyodotdev/openiap`** is a library, not app code, as noted above.

**No suitable purchase codebase has been found.** By plan section 7, the two purchase rules therefore rest on:

- the development cases;
- injected bugs;
- the company pilot.

They ship switched off by default until they have 20 labelled real findings. The four unchecked candidates can be rechecked on a stable connection with `git clone --depth 1` and a search for `finishTransaction`, `Transaction.updates` or `SKPaymentQueue`.

**Caution:** a high count of merged pull requests from a single author can mean pull requests written by an agent. Their bugs would be a different population from human-written code. Check this before choosing.

To spike one:

```bash
npm run spike:fetch -- --repo <owner/name> --count 50 --lang swift
MPR_AUTH_MODE=subscription npm run spike:yield -- --repo <owner/name> --limit 50
```
