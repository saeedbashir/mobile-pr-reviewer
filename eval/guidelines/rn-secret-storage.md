# RN-SECRET-STORAGE: labelling guideline

Drafted 18 November 2026 from the rule definition the owner set, which follows the React Native security guide (reactnative.dev/docs/security): AsyncStorage is unencrypted and must not hold tokens or secrets, keys must not ship in app code, and secure storage means `expo-secure-store` or `react-native-keychain`. Marked **(draft)** where judgement is still needed.

## Provenance

TODO (owner): two or three sentences, in your own words, about debugging this in production. No client, product or employer detail. Until this is written the rule has not passed the selection test.

## Anchoring convention

The line that writes, ships or logs the secret:

- for a storage write, the line with the write (`AsyncStorage.setItem(...)`, `storage.set(...)`);
- for redux-persist or zustand `persist`, the line that puts the credential in the persisted state: the `partialize` (or `whitelist`) entry that names it, or, with no `partialize`, the state field in the store initialiser. The range may run over the persist options;
- for a hard-coded secret, the line with the value;
- for a secret read from a bundled variable, the line that reads it (`process.env.EXPO_PUBLIC_...`, `Config.X`);
- for a log or breadcrumb, the line with the call.

## Report when

The value is a credential: an access token, refresh token, session token, JWT, password, PIN, API secret or private key. Judge by names (token, accessToken, refreshToken, jwt, session, password, pin, secret, privateKey) and by where the value comes from (the auth response, a password field).

1. A credential is written to unencrypted storage: `AsyncStorage.setItem` (or `multiSet`), MMKV created without an `encryptionKey`, or redux-persist / zustand `persist` backed by AsyncStorage persisting a slice that holds it.
2. A secret that must stay on the server is hard-coded in app code or read from a bundled environment variable: a private API key, a client secret, a signing secret, a service-account key, a payment provider secret key (`sk_live_…`), an admin token. `EXPO_PUBLIC_*` and react-native-config values are bundled into the app in plain text, so reading one is the same as hard-coding it.
3. A credential is written to logs or crash-report breadcrumbs: `console.log(token)`, `Sentry.addBreadcrumb({ data: { token } })`, `crashlytics().log(...)` with a token or password.

Tool coverage: no React Native-specific security rule pack was found for ESLint. Secret scanners (gitleaks, GitHub secret scanning and push protection) catch some clause 2 cases by pattern when the value is a real, high-entropy key in a known format, but not a secret read from `EXPO_PUBLIC_*` or react-native-config (the value is not in the repository), and not clauses 1 or 3. **(draft)**

## Acceptable look-alikes

1. Secure storage: `SecureStore.setItemAsync`, `Keychain.setGenericPassword` / `setInternetCredentials`, MMKV created with an `encryptionKey`.
2. Keys that are public by design: Stripe publishable keys (`pk_live_…`, `pk_test_…`), a Sentry DSN, the Firebase web config `apiKey`, a Google Maps key restricted to the app, a RevenueCat public SDK key, Amplitude and Segment write keys. Hard-coded or from `EXPO_PUBLIC_*`, they are fine.
3. Non-sensitive values in AsyncStorage: theme, onboarding flags, user id, locale, a non-secret feature flag.
4. Storing only a token's expiry time.
5. Placeholder strings such as `"YOUR_API_KEY"` in documentation comments.
6. Reading a token from secure storage (and using it in a request header).
7. Test, mock and story files. The reviewer skips them by path (`skipReason` in `src/rules.ts`), so no case is written for this look-alike.

## Coverage matrix

Development rows are written (AI-assisted, as the plan allows for the development set). Every secret in them is an obviously fake example value. Test rows are the owner's, in a private repository, written after the rule file is frozen (decision 15).

| Row | Clause or look-alike | Kind | Set | Composite | Planned cases | Written |
|---|---|---|---|---|---|---|
| D1 | 1, access token from the login response to `AsyncStorage.setItem` (r1) | positive | dev | no | 1 | 1 |
| D2 | 1, zustand `persist` on AsyncStorage, refresh token added to `partialize` (r2) | positive | dev | no | 1 | 1 |
| D3 | 1, PIN written to MMKV with no `encryptionKey` (r3) | positive | dev | no | 1 | 1 |
| D4 | 2, Stripe secret key from `EXPO_PUBLIC_STRIPE_SECRET_KEY` (r4) | positive | dev | no | 1 | 1 |
| D5 | 2, hard-coded `sk_live_`-shaped key (r5) | positive | dev | no | 1 | 1 |
| D6 | 2, OAuth client secret from react-native-config (r6) | positive | dev | no | 1 | 1 |
| D7 | 3, access token in `console.log` (r7) | positive | dev | no | 1 | 1 |
| D8 | 3, token in a Sentry breadcrumb, six-file diff (r8) | positive | dev | yes | 1 | 1 |
| D9 | 3, passwords in a Crashlytics log (r9) | positive | dev | no | 1 | 1 |
| DL1 | look-alike 1, SecureStore; Keychain; encrypted MMKV (l1, l2, l3) | lookalike | dev | no | 3 | 3 |
| DL2 | look-alike 2, Stripe publishable key; Sentry DSN and Firebase config; RevenueCat and Segment; restricted Maps key (l4, l5, l6, l11) | lookalike | dev | no | 4 | 4 |
| DL3 | look-alike 3, theme, locale, onboarding, user id, feature flag (l7) | lookalike | dev | no | 1 | 1 |
| DL4 | look-alike 4, token expiry only (l8) | lookalike | dev | no | 1 | 1 |
| DL5 | look-alike 5, `YOUR_API_KEY` in a doc comment (l10) | lookalike | dev | no | 1 | 1 |
| DL6 | look-alike 6, token read from SecureStore (l9) | lookalike | dev | no | 1 | 1 |
| R1 | 1, token or password in AsyncStorage | positive | test | no | 3 | 0 |
| R2 | 1, redux-persist or zustand persist holding a credential | positive | test | yes | 3 | 0 |
| R3 | 1, broken fix: MMKV without `encryptionKey`, or the key removed in the diff | positive | test | no | 3 | 0 |
| R4 | 2, hard-coded server-side secret | positive | test | no | 3 | 0 |
| R5 | 2, server-side secret from `EXPO_PUBLIC_*` or react-native-config | positive | test | yes | 3 | 0 |
| R6 | 3, credential in a log or breadcrumb | positive | test | yes | 3 | 0 |
| L1-L6 | look-alikes 1 to 6 | lookalike | test | no | 3 each (18) | 0 |

Development and test cases are cut from different modules of the demo app.

## Timing

TODO (owner): minutes per case for the first ten test cases.
