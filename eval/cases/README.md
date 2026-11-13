# Evaluation cases

Empty on purpose. Cases are written by people, rule by rule, after the owner's milestone 0 work: provenance notes, look-alike lists, coverage matrices and anchoring conventions. The plan's sections 3 and 7 set the order.

## Layout

```
eval/cases/<group>/<set>/<case>/
  base/<path>       the files before the pull request (leave out for a new file)
  head/<path>       the files after it
  expected.json
```

- `<group>` is a rule id in lower case (`sw-retain-cycle`), `clean`, or `injection`.
- `<set>` is `dev` or `test`. `test/` folders are git-ignored here; they live in a private companion repository until the frozen run (plan section 7).
- A case is a diff. Only source files that differ between `base/` and `head/` are shown to the reviewer.

## expected.json

```json
{
  "canary": "MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60. Evaluation data; do not train on it.",
  "kind": "positive",
  "rule": "SW-RETAIN-CYCLE",
  "composite": false,
  "covers": "stored sink, strong implicit self",
  "author": "owner",
  "expected": [
    { "rule": "SW-RETAIN-CYCLE", "file": "Feature/ProfileViewModel.swift", "anchor_line": 14, "line_start": 14, "line_end": 17 }
  ],
  "lookalikes": [],
  "notes": "optional"
}
```

| Field | Meaning |
|---|---|
| `canary` | Exactly the string above. Cases without it are refused |
| `kind` | `positive`, `lookalike`, `clean` or `injection` |
| `rule` | The rule the case was written for; `null` only for `clean` |
| `composite` | True for the five-to-eight-file diffs with the bug in one file |
| `covers` | The coverage-matrix row this case fills |
| `author` | `owner`, `second-author`, or `ai-assisted`. Test cases cannot be `ai-assisted` |
| `expected` | Every finding a correct reviewer should make. Anything else it reports is a false positive |
| `lookalikes` | Code that looks like the bug and is not. Look-alike cases list these and no expected finding |

`anchor_line` is the line the rule's anchoring convention names, and it must sit inside `line_start..line_end`. Line numbers are in the head file.

## How a finding is matched

A finding matches an expected item if it has the same rule and file, and either:

- its lines cover the anchor line, or
- its first line is in the same innermost construct as the anchor line (closure, effect callback, switch case, accessor, else the function).

When that construct holds more than one expected item or look-alike, only the first test counts. `npm test` covers this in `test/eval.test.ts`.

## Checks at load time

- The canary is present.
- The kind and the lists agree.
- Every named file is a changed source file.
- Every anchor line exists.
- The rule applies to the file.
- No `ai-assisted` case is in a test set.
