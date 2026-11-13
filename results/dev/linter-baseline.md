# Linter baseline on the dev set

Run 2026-11-13. SwiftLint 0.59.1 with only these rules: `capture_variable`, `class_delegate_protocol`, `discarded_notification_center_observer`, `notification_center_detachment`, `self_in_property_initialization`, `unowned_variable_capture`, `weak_delegate`. ESLint v8.57.1 with `@react-native/eslint-config` (all its rules except formatting, with the React hooks rules as errors).

A case counts as caught (or flagged) if any non-formatting diagnostic lands in the construct holding the bug (or the look-alike). That is generous to the linters: an unrelated diagnostic in the right place still counts.

| Rule | Positives caught | Look-alikes flagged | Linter rules that fired there |
|---|---|---|---|
| IAP-TXN-LIFECYCLE | 0 of 10 | 0 of 10 | none |
| RN-ASYNC-RACE | 0 of 10 | 0 of 10 | none |
| RN-EFFECT-CLEANUP | 2 of 10 | 0 of 10 | `@typescript-eslint/no-unused-vars` (3) |
| SW-RETAIN-CYCLE | 0 of 10 | 1 of 10 | `unowned_variable_capture` (1) |
## Reading

- **Retain cycles and purchases.** No linter rule exists for SW-RETAIN-CYCLE or IAP-TXN-LIFECYCLE, and none fired on a positive. SwiftLint's `unowned_variable_capture` fired once, on a look-alike (`[unowned self]`), which is a false alarm in this rule's terms.
- **RN-EFFECT-CLEANUP:** 2 of 10 positives were "caught", only because `no-unused-vars` fired on an unused listener handle. That is a hint at best: it does not say the listener leaks, and it says nothing when the handle is discarded rather than stored. The React hooks rules did not fire on any case.
- **RN-ASYNC-RACE:** nothing fired.
- **Caveat:** these are the development cases. The plan asks for this run on the test set's positives once it exists (`--set test`).

## How it was run

ESLint 8 and `@react-native/eslint-config` 0.88.1 were installed in a scratch folder outside the project. The script stops if either linter fails to run, after a first attempt showed that a silent ESLint configuration failure reads as "nothing caught".
