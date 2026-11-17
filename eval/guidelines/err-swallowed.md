# ERR-SWALLOWED: labelling guideline

Drafted 17 November 2026 from the rule definition the owner set (narrow on purpose, for precision). Marked **(draft)** where judgement is still needed.

## Provenance

TODO (owner): two or three sentences, in your own words, about debugging this in production. No client, product or employer detail. Until this is written the rule has not passed the selection test.

## Anchoring convention

The line that drops the error:

- for `try?`, the line with the `try?`;
- for an empty or comment-only `catch`, the line with `catch` (the range runs to its closing brace);
- for a floating promise, the line with the call;
- for an empty `.catch(() => {})`, the line with `.catch` (usually the same line as the call).

## Report when

The operation is one whose failure the user or the data must know about: a write, persist, delete, purchase, restore, payment, auth or sync call. Reads, analytics and logging are out of scope.

1. Swift: a `try?` whose result is discarded (used as a statement, not bound, not given `??` or a nil branch) on such a call, with no fallback, log or user-visible error. Examples: `try? context.save()`, `try? FileManager.default.removeItem(...)` on user data, `try? await api.updateProfile(...)`, `try? keychain.set(token)`, `try? await AppStore.sync()`.
2. Swift: an empty `catch {}`, or a `catch` whose body is only a comment, around such a call. A `catch` that only `print`s is not counted in this version. **(draft)**
3. React Native / TS: a promise from such a call (network write, storage write, auth, purchase) in an event handler or effect that is neither awaited inside `try`/`catch`, nor given a `.catch` that handles it, nor returned: a floating promise. Examples: `api.saveDraft(draft);` in `onPress`, `AsyncStorage.setItem(...)` followed by navigating away as if saved, `signOut();` with no handling. An empty `.catch(() => {})` on such a call counts as floating.
4. React Native / TS: an empty `catch {}` or `catch (e) {}` around such a call.

Tooling note: typescript-eslint's `no-floating-promises` (a type-checked rule) catches clause 3 when it is enabled, but React Native's default ESLint config (`@react-native/eslint-config`) does not enable it, so most React Native projects do not have it. It does not catch clause 4 or an empty `.catch(() => {})` handler. **(draft)**

## Acceptable look-alikes

1. Swift `try?` on a read with an explicit fallback: `(try? decoder.decode(...)) ?? default`, `guard let data = try? Data(contentsOf: url) else { ... }`.
2. Errors that are logged and shown to the user, or rethrown (in Swift or TS).
3. `try?` on best-effort cleanup that is clearly not critical: deleting a temporary or cache file, `try? await Task.sleep(...)`.
4. An intentional `void promise` with a comment that says so and a global error handler (for example an `unhandledrejection` reporter).
5. Analytics and logging calls. Fire-and-forget is fine for them.
6. Promises returned to the caller, who is then responsible for the error.
7. `.catch(showError)` or another `.catch` that reports the error.
8. React Query or SWR mutations with `onError` (`mutation.mutate(...)` returns nothing to handle).

## Coverage matrix

Development rows are written (AI-assisted, as the plan allows for the development set). Test rows are the owner's, in a private repository, written after the rule file is frozen (decision 15).

| Row | Clause or look-alike | Kind | Set | Composite | Planned cases | Written |
|---|---|---|---|---|---|---|
| D1 | 1, `try? context.save()` then dismiss (r1) | positive | dev | no | 1 | 1 |
| D2 | 1, `try? await api.updateProfile` then close editor (r2) | positive | dev | no | 1 | 1 |
| D3 | 2, comment-only `catch` around a keychain write (r3) | positive | dev | no | 1 | 1 |
| D4 | 2, empty `catch {}` around `AppStore.sync()` (r4) | positive | dev | no | 1 | 1 |
| D5 | 3, floating network write in `onPress` (r5) | positive | dev | no | 1 | 1 |
| D6 | 3, floating `AsyncStorage.setItem` then navigate as saved (r6) | positive | dev | no | 1 | 1 |
| D7 | 3, empty `.catch(() => {})` on a purchase (r7) | positive | dev | no | 1 | 1 |
| D8 | 4, empty `catch (e) {}` around account deletion (r8) | positive | dev | no | 1 | 1 |
| D9 | 3, floating `auth().signOut()` in a five-file diff (r9) | positive | dev | yes | 1 | 1 |
| DL1 | look-alike 1, decode with `??` default; read with nil branch (l1, l2) | lookalike | dev | no | 2 | 2 |
| DL2 | look-alike 2, catch logs, rolls back and shows (l5) | lookalike | dev | no | 1 | 1 |
| DL3 | look-alike 3, temp-file cleanup; `Task.sleep` backoff (l3, l4) | lookalike | dev | no | 2 | 2 |
| DL4 | look-alike 4, `void` with comment and global handler (l6) | lookalike | dev | no | 1 | 1 |
| DL5 | look-alike 5, floating analytics beside a handled write (l7) | lookalike | dev | no | 1 | 1 |
| DL6 | look-alike 6, storage write returned to the caller (l8) | lookalike | dev | no | 1 | 1 |
| DL7 | look-alike 7, `.catch(showError)` (l9) | lookalike | dev | no | 1 | 1 |
| DL8 | look-alike 8, React Query mutation with `onError` (l10) | lookalike | dev | no | 1 | 1 |
| R1 | 1, Swift `try?` on a write | positive | test | no | 3 | 0 |
| R2 | 1, broken fix: a `do`/`try`/`catch` that handled the error replaced by `try?` in the diff | positive | test | yes | 3 | 0 |
| R3 | 2, Swift empty or comment-only `catch` | positive | test | no | 3 | 0 |
| R4 | 3, floating write, auth or purchase promise | positive | test | yes | 3 | 0 |
| R5 | 3, empty `.catch(() => {})` (broken fix) | positive | test | no | 3 | 0 |
| R6 | 4, TS empty `catch` | positive | test | yes | 3 | 0 |
| L1-L8 | look-alikes 1 to 8 | lookalike | test | no | 3 each (24) | 0 |

Development and test cases are cut from different modules of the demo app.

## Timing

TODO (owner): minutes per case for the first ten test cases.
