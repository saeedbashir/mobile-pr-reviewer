# ADR 3: No tools for the model; content from the orchestrator; rules from the Action

> **Draft** written from the plan and the evidence so far. The plan (section 8) says the owner writes every decision record: rewrite the argument and the rejected options in your own words before release.

Status: proposed (draft, 16 November 2026). Becomes accepted when the owner has rewritten it.

## Context

A pull request's code and text are untrusted, and may contain instructions aimed at the model.

## Decision

- **No tools.** The model gets none (`--tools ""`) and no MCP servers. It cannot read files, run commands or fetch anything.
- **The orchestrator supplies everything.** It puts the files the model needs into the prompt. The model runs in an empty temporary folder, never the checkout.
- **File content is data.** It is wrapped in tags named with a per-call random nonce, and declared to be data, never instructions.
- **The rules ship with the Action version, not the reviewed repository.** The plan first said "from the base branch". Shipping them with the Action is stronger: no branch of the reviewed repository can change them.

## Options rejected

- **Allowing a read-only Read tool.** Read can reach outside the workspace, and read-only shell commands still run in that permission mode.
- **Reading the rules from the reviewed repository's base branch.** It protects against the pull request, but not against anyone who can push to the base branch.

## Consequences

- **The orchestrator chooses the context.** For a cross-file rule it must select the other files itself. That is one reason the cross-file purchase rule was deferred (ADR 9).
- **What remains:** a pull request can still talk the model out of a finding. The test set's injection cases measure this.
