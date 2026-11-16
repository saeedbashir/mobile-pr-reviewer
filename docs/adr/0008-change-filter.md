# ADR 8: A finding is kept when the pull request changed its construct

> **Draft** for the owner to rewrite in their own words (plan section 8). Approved in substance as plan decision 14, 13 November 2026.

Status: proposed (draft, 16 November 2026). Becomes accepted when the owner has rewritten it.

## Context

A reviewer that reports every old bug in a touched file is noise, and teams mute noisy tools. So a finding is kept only if the pull request is responsible for it. Two cases make "responsible" harder than "the flagged line changed":

- A pull request adds `self.count += 1` inside an existing stored closure. The flagged line, the one that creates the closure, is unchanged.
- A pull request deletes `return () => sub.remove()` from an effect. No line in the new file changed at all.

## Decision

- **The rule.** The change filter works on constructs, not lines. A finding is kept if the pull request added, changed or removed any line inside the innermost construct holding the finding's first line. A construct is a closure, an effect callback, a switch case or an accessor, or else the function.
- **One extension, for removals only.** Sometimes that innermost construct starts on the finding's line: the line creates a closure, such as a listener callback that spans several lines. In that case, a line purely removed (with nothing added in its place) from the code that owns the closure also counts.
- **Why the extension exists.** It keeps a deleted cleanup return in an effect whose listener callback spans lines.
- **Why it is limited to removals.** An unrelated edit elsewhere in the enclosing function does not count, so old closures are not reported as new.
- **Shared code.** The pipeline and the scorer use the same function (`keepFinding` in `src/diff.ts`), so a rescore applies the current rule.

## Options rejected

- **The anchor line only.** It misses both cases above.
- **The whole enclosing function** (an earlier version of the code). It reported old bugs whenever anything else in the function changed. The independent review caught this.
- **Any change anywhere in the file.** Too broad. It is what the filter exists to prevent.

## Consequences

- **Old bugs can still be reported.** An old bug in a construct the pull request merely touched is reported. Tier B measures how often, and the README states it.
- **Expected findings must survive the filter.** The case loader refuses an expected finding the filter would drop, so a case cannot expect what the product can never report.
