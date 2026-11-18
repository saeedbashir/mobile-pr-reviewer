# RN-SECRET-STORAGE

A token, password or secret key stored, shipped or logged where anyone with the device, the app bundle or the crash reports can read it. AsyncStorage is unencrypted, and everything bundled into a React Native app, including `EXPO_PUBLIC_*` and react-native-config values, can be extracted from it. A leaked refresh token or server key outlives the session it came from.

Scope: TypeScript and JavaScript in React Native apps.

A credential is an access token, refresh token, session token, JWT, password, PIN, API secret or private key. Judge by names (token, accessToken, refreshToken, jwt, session, password, pin, secret, privateKey) and by where the value comes from (an auth response, a password field).

## Report when

1. A credential is written to unencrypted storage: `AsyncStorage.setItem` or `multiSet`, an MMKV instance created without an `encryptionKey`, or redux-persist or zustand `persist` backed by AsyncStorage that persists the part of the state holding it.
2. A secret that must stay on a server is hard-coded in app code, or read from a bundled environment variable (`process.env.EXPO_PUBLIC_*`, `Config.*` from react-native-config): a private API key, a client secret, a signing secret, a service-account key, a payment provider's secret key (`sk_live_…`), an admin token.
3. A credential is written to logs or crash-report breadcrumbs: `console.log` of a token, `Sentry.addBreadcrumb` with a token in its data, `crashlytics().log` with a token or password.

Anchor a finding on the line that writes, ships or logs the secret. For a persisted store, anchor on the `partialize` or `whitelist` entry that names it, or on the state field when there is none.

## Do not report

- Secure storage: `SecureStore.setItemAsync`, `Keychain.setGenericPassword` or `setInternetCredentials`, MMKV created with an `encryptionKey`.
- Keys that are public by design, hard-coded or from `EXPO_PUBLIC_*`: Stripe publishable keys (`pk_live_…`, `pk_test_…`), a Sentry DSN, the Firebase web config `apiKey`, a Google Maps key restricted to the app, a RevenueCat public SDK key, Amplitude or Segment write keys.
- Non-sensitive values in AsyncStorage: theme, onboarding flags, a user id, locale, a feature flag.
- Storing only a token's expiry time.
- Placeholder strings such as `"YOUR_API_KEY"` in comments.
- Reading a token from secure storage and sending it in a request header.

## Severity

- high: a refresh token, password, PIN, or a server-side secret key.
- medium: a short-lived access token, or a credential in logs.

## Examples

Report: a token in AsyncStorage.

```ts
await AsyncStorage.setItem("accessToken", response.accessToken);
```

Report: a server secret bundled into the app.

```ts
headers: { Authorization: `Bearer ${process.env.EXPO_PUBLIC_STRIPE_SECRET_KEY}` }
```

Do not report: secure storage.

```ts
await SecureStore.setItemAsync("refreshToken", tokens.refreshToken);
```

## Provenance

TODO (owner): two or three sentences, in your own words, about debugging this in production. No client detail.
