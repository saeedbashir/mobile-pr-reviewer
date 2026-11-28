# ERR-SWALLOWED

A write, purchase, auth or sync call fails, and the code drops the error without a trace. The app behaves as if it succeeded: the screen closes, the user believes their data is saved or their purchase restored, and nothing is logged to show otherwise.

Scope: the operation is one whose failure the user or the data must know about, such as a write, save, delete, purchase, restore, payment, sign-in, sign-out or sync call. Reads, analytics and logging are out of scope.

## Report when

1. Swift: `try?` on such a call whose failure is not handled: used as a statement, or bound or compared (`guard (try? ...) != nil else { return }`) where the failure branch neither logs nor tells the user. For example `try? context.save()`, `try? FileManager.default.removeItem(at:)` on user data, `try? await api.updateProfile(...)`, `try? keychain.set(token)`, `try? await AppStore.sync()`.
2. Swift: an empty `catch {}`, or a `catch` whose body is only a comment, around such a call.
3. TypeScript or JavaScript: a promise from such a call (a network write, a storage write, auth, a purchase), in an event handler or effect, that is not awaited inside `try`/`catch`, has no `.catch` that handles it, and is not returned. An empty `.catch(() => {})` counts as no handling. For example `api.saveDraft(draft);` in `onPress`, `AsyncStorage.setItem(...)` followed by navigating away as if saved, `signOut();`.
4. TypeScript or JavaScript: an empty `catch {}` or `catch (e) {}` around such a call.

Anchor a finding on the line with the `try?`, the `catch`, the call that floats, or the empty `.catch`.

## Do not report

- `try?` on a read with an explicit fallback: `(try? decoder.decode(...)) ?? .default`, `guard let data = try? Data(contentsOf: url) else { ... }`.
- Errors that are logged and shown to the user, or rethrown.
- `try?` on clearly non-critical cleanup: deleting a temporary or cache file, `try? await Task.sleep(...)`.
- `void promise` with a comment saying it is deliberate, where a global handler reports rejections.
- Analytics and logging calls.
- A promise returned to the caller.
- `.catch(showError)` or another `.catch` that reports the error.
- React Query or SWR mutations with `onError`.
- A `react-native-iap` or `expo-iap` purchase request whose errors arrive through a purchase error listener (`purchaseErrorListener`, `onPurchaseError`, `useIAP`'s error callback).
- A `.catch` that ignores only an `AbortError`, the expected result of cancelling a stale request.
- A `catch` that only prints. That is weak, but this rule does not report it.
- Projects with typescript-eslint's `no-floating-promises` enabled, for clause 3. The linter already reports it.

## Severity

- high: purchase, restore, payment, auth, or deleting user data.
- medium: other writes and syncs.

## Examples

Report: a save that can fail silently before the screen closes.

```swift
try? context.save()
dismiss()
```

Report: a draft save nobody waits for.

```tsx
const onDone = () => {
  api.saveDraft({ id: draftId, text });
  navigation.goBack();
};
```

Do not report: a read with a fallback.

```swift
let settings = (try? decoder.decode(Settings.self, from: data)) ?? .default
```

## Provenance

**Why it matters.** A dropped error on a write makes the app behave as if it succeeded: the user believes the data is saved or the purchase restored, and nothing is logged. In this project's second real-code round this rule produced most of the findings, mostly unchecked `try?` on database saves. React Native's default lint configuration does not enable the type-aware rule that catches unhandled promises.

**Sources.**

- [The Swift Programming Language, Error Handling](https://docs.swift.org/swift-book/documentation/the-swift-programming-language/errorhandling/): "You use `try?` to handle an error by converting it to an optional value."
- [typescript-eslint, `no-floating-promises`](https://typescript-eslint.io/rules/no-floating-promises/): Reports promises "created without any code set up to handle any errors"; it "requires type information to run".
- [React Native ESLint config, `shared.js`](https://github.com/facebook/react-native/blob/main/packages/eslint-config-react-native/shared.js): Enables no type-aware rules, and not `no-floating-promises`.

**Known gaps.** A `catch` that only prints is not reported. Errors routed to a global handler, or to a purchase error listener, are trusted. Which calls are writes is judged from names and context, so an unusual persistence API can be missed.
