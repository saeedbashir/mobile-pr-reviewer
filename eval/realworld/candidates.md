# Tier B codebase candidates

Milestone 0 input for the owner's choice (plan section 7). The choice is made on tune-window yield only.

## Swift: openedx/openedx-app-ios, spiked on 13 November 2026

- **Licence and activity:** Apache-2.0, not archived. It merged 25 pull requests in the last six months.
- **Opening commits:** 50 merged Swift pull requests, spanning December 2024 to October 2026. For 45 of them the opening commit was recovered and is still fetchable; 27 of those differ from the merged head (`spike-prs.json`).
- **Yield** (`spike-yield-merged.json`): configuration B0, which has no criteria, run once on each merged head with `claude-sonnet-5-5`.

| Rule | Findings in changed constructs | Per pull request | Pull requests for 20 |
|---|---|---|---|
| SW-RETAIN-CYCLE | 4 (3 distinct: two pull requests touched the same closure) | 0.08 | about 250 |
| IAP-TXN-LIFECYCLE | 0 | 0 | at least 334 (rule of three) |
| IAP-UNVERIFIED-UNLOCK | 0 | 0 | at least 334 |

- **Cost of the run:** 15 of the 50 pull requests were truncated at 40 files or 300,000 characters. The run used about 4.1 million input tokens. The CLI's reported cost ($30.64) uses an unknown cost basis for this model and should not be relied on.
- **Reading:** these are unlabelled findings from a prompt without criteria, so they are an upper bound on real ones. Even so, at this repository's pace, 20 findings for SW-RETAIN-CYCLE would need several years of history. **This codebase cannot carry the Swift rules alone.** It can stay as one of two or three, and the legacy edX app is the other already named.
- **Observation for tier B:** the same finding can appear in successive pull requests that touch the same code. Deduplication by fingerprint across pull requests, not only between the first commit and merged head of one pull request, is needed before counting toward the thresholds.

## React Native: bluesky-social/social-app, not spiked

- **Licence and activity:** MIT, not archived. It merged 1,261 pull requests in the last six months, so volume is not the issue.
- **Fit:** the plan already notes it has no purchase code and leans on React Query, which RN-ASYNC-RACE stays silent on.
- **Cost:** its pull requests are large, so a 50-pull-request spike will use more tokens than the Swift one.
- **To run:**

```bash
npm run spike:fetch -- --repo bluesky-social/social-app --count 50 --lang tsx
MPR_AUTH_MODE=subscription npm run spike:yield -- --repo bluesky-social/social-app --limit 50
```

## Purchase code: candidates from a GitHub code search, not yet checked

- **Search:** Swift files mentioning `Transaction.updates`, `finishTransaction`, `Transaction.currentEntitlements` or `AppStore.sync`.
- **Filter:** a permissive licence, not archived, and at least 20 merged pull requests in the six months before 13 November 2026.
- **Not checked:** how much purchase code each has, whether it is raw StoreKit or wrapped, and who writes the pull requests.

| Repository | Licence | Merged PRs, 6 months | Notes |
|---|---|---|---|
| kmworks/kmreader | MIT | 460 | Komga reader app; nearly all recent pull requests by one author |
| hyodotdev/openiap | MIT | 335 | A purchase library and specification, not an app. Library code is a different population from app code |
| security-union/remote-shutter | Apache-2.0 | 145 | Camera remote app; one author plus automation |
| kylebshr/luka-ios | MIT | 83 | One author |
| louiskl/Earnote | MIT | 46 | |
| mtxmiller/LyrPlay | MIT | 40 | One author |

**Caution:** a high count of merged pull requests from a single author can mean pull requests written by an agent. Their bugs would be a different population from human-written code. Check this before choosing.

To spike one:

```bash
npm run spike:fetch -- --repo <owner/name> --count 50 --lang swift
MPR_AUTH_MODE=subscription npm run spike:yield -- --repo <owner/name> --limit 50
```
