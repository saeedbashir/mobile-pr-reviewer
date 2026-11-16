# ADR 1: The Claude Code CLI behind an orchestrator

> **Draft** written from the plan and the evidence so far. The plan (section 8) says the owner writes every decision record: rewrite the argument and the rejected options in your own words before release.

Status: proposed (draft, 16 November 2026). Becomes accepted when the owner has rewritten it.

## Context

A review needs deterministic steps between model calls: grounding, the change filter, deduplication, and verification of each finding. One prompt through a ready-made action cannot hold those steps.

## Decision

A TypeScript orchestrator calls the Claude Code CLI headless (`claude -p`), once per review step, with structured output. Everything that is not judgement is plain code with unit tests.

## Options rejected

- **The official Claude Code Action with one prompt.** It is simpler, and it is the honest baseline for a team that wants AI review. But a single prompt cannot hold deterministic steps between passes, and the action has no trust boundary of its own. The plan's reference run compares against it.
- **The Messages API directly.** With no tools and a replaced system prompt, the CLI is close to an expensive HTTP client, and the API would be cheaper and simpler. The CLI was chosen for two reasons. It lets a developer use their own Claude subscription instead of an API key, which was a stated requirement. And headless Claude Code in a pipeline is what the certification examines.
- **Anthropic's managed Code Review.** It already verifies findings and reads a `REVIEW.md`. It is not open, and it cannot publish a per-rule evaluation.

## Consequences

- **Overhead per call.** Measured over the 2,295 development calls as the CLI's reported total time minus its API time: a median of 38 ms and a 95th percentile of 90 ms, against a median call of about 2.4 s. That is under 2% of a call.
- **Start-up and exit,** which the CLI's timer leaves out, measured on 16 November 2026 as spawn-to-exit time minus the CLI's reported duration over three calls: about 230 ms when warm, and about 870 ms for the first, cold call. That is the larger part of the CLI's overhead, and still about 10 to 15% of a short call.
- **Token overhead.** An isolated call carries about 1,000 input tokens of its own: the system prompt it is given, plus the structured-output tool (ADR 2).
- CLI behaviour can change between versions. The version is pinned, and a contract test runs on each change (ADR 2).
