# ADR 10: Synchronous calls, not batches

> **Draft** written from the plan and the evidence so far. The plan (section 8) says the owner writes every decision record: rewrite the argument and the rejected options in your own words before release.

Status: proposed (draft, 16 November 2026). Becomes accepted when the owner has rewritten it.

## Context

The Batches API halves the price, but results can take up to 24 hours.

## Decision

Every call is synchronous.

## Why

- **The review is a pre-merge check, and a developer waits for it.** Measured per run, development cases took a median of 2 to 4 seconds. The 95th percentile was under 15 seconds for most runs, but 15.4 s and 25.4 s for two C3 runs. The run files are local (`results/runs/`, not committed); the committed scores in `results/dev/` give the medians and 95th percentiles per run. The plan's targets are a 3-minute median and an 8-minute 95th percentile per pull request.
- **Batches are not open to this route.** The CLI is the transport (ADR 1), and it does not expose batches.

## Options rejected

- **Batches for the evaluation harness only.** It would roughly halve the cost of the frozen run. But it would evaluate a transport the product never uses, so it is left out.

## Consequences

- **Cost is controlled other ways:** by the per-review token budget, by deduplication before verification, and by re-reviewing only changed and pending files.
