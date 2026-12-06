# Google & Apple sign-in — setup

Written for: whoever owns the JOBJOB Google Cloud and Apple Developer accounts.

The code is finished and tested. What remains is registering JOBJOB with Google
and Apple, then pasting the resulting IDs into two config files. Nothing works
until both sides have the same IDs, because the API checks that every identity
token was issued *for your app* and not someone else's.

Social sign-in creates **candidate** accounts only. Employers and admins keep
email and password.

---

## 1. Google

### 1.1 Create the project and consent screen

1. Go to <https://console.cloud.google.com/> and create a project called `JOBJOB`.
2. **APIs & Services → OAuth consent screen**
   - User type: **External**
   - App name `JOBJOB`, your support email, your logo
   - Scopes: `email`, `profile`, `openid` — nothing more
   - Publish the app when you are ready for real users; while it is in *Testing*
     only accounts you list can sign in.

### 1.2 Create three OAuth client IDs

**APIs & Services → Credentials → Create credentials → OAuth client ID.**
You need all three, even if you only ship one platform today.

| Type | Field to fill | Value |
|---|---|---|
| **iOS** | Bundle ID | `uk.co.jobjob.app` |
| **Android** | Package name | `uk.co.jobjob.app` |
| | SHA-1 fingerprint | see below |
| **Web** | Authorised redirect URIs | `https://auth.expo.io/@<your-expo-username>/jobjob` |

Get the Android SHA-1 from your EAS credentials:

```bash
cd jobjob-app
eas credentials          # Android → Keystore → show fingerprint
```

Use the **debug** keystore fingerprint for development builds and the
**production** one before you ship. Both can be added to the same client.

### 1.3 Paste the IDs in

**App** — `jobjob-app/app.json`, under `expo.extra`:

```json
"googleIosClientId":     "1234-abc.apps.googleusercontent.com",
"googleAndroidClientId": "1234-def.apps.googleusercontent.com",
"googleWebClientId":     "1234-ghi.apps.googleusercontent.com"
```

**API** — `jobjob-api/.env`, all three, comma-separated, no spaces:

```
GOOGLE_CLIENT_IDS=1234-abc.apps.googleusercontent.com,1234-def.apps.googleusercontent.com,1234-ghi.apps.googleusercontent.com
```

The API rejects any token whose audience is not in that list, so every client ID
your app might present must appear here.

---

## 2. Apple

Apple requires this. **App Store Review Guideline 4.8**: an app offering any
third-party social login must also offer Sign in with Apple. Shipping Google on
iOS without it gets the build rejected.

1. <https://developer.apple.com/account/resources/identifiers>
2. Select your App ID `uk.co.jobjob.app` → tick **Sign In with Apple** → Save.
3. For the web build only, create a **Services ID** (for example
   `uk.co.jobjob.web`), enable Sign In with Apple on it, and set the return URL.

Then in `jobjob-api/.env`:

```
APPLE_CLIENT_IDS=uk.co.jobjob.app
```

Add the Services ID too if you support web sign-in:

```
APPLE_CLIENT_IDS=uk.co.jobjob.app,uk.co.jobjob.web
```

`app.json` is already set: `ios.usesAppleSignIn: true` and the
`expo-apple-authentication` plugin.

---

## 3. Build and test

Social sign-in **does not work in Expo Go** — it needs the native modules in a
development build:

```bash
cd jobjob-app
eas build --profile development --platform android   # or ios
```

Install that build, run `npx expo start --dev-client`, and the buttons appear.

The buttons are hidden until the server reports a provider as configured, so if
you only set up Google, only Google shows. Check what the server thinks:

```bash
curl https://your-api/api/auth/providers
# {"google":true,"apple":false}
```

### Verify the backend without any real credentials

`test-social.js` mints its own signed tokens against a local key server, so it
tests the whole verification path offline:

```bash
cd jobjob-api
# in one terminal
SOCIAL_AUTH_TEST_JWKS_URL=http://127.0.0.1:4555/jwks \
GOOGLE_CLIENT_IDS=test-google-client APPLE_CLIENT_IDS=test-apple-client \
node server.js

# in another
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD=yourpassword node test-social.js
```

40 checks, and it deletes every account it creates.

`SOCIAL_AUTH_TEST_JWKS_URL` is refused when `NODE_ENV=production`, so it cannot
weaken a live server by accident.

---

## 4. How accounts are decided

When a verified token arrives, the API takes one of three paths:

1. **Known provider ID** → sign that person in. Matching is on the provider's
   stable subject ID, never on email alone, so a changed email cannot hijack an
   account.
2. **Known email, candidate account** → link the provider to it, keeping their
   existing CV and applications. Only if the provider says the email is
   verified; otherwise it is refused.
3. **New email** → create a candidate.

Refused cases:

| Situation | Response |
|---|---|
| Email belongs to an employer or admin | `409 WRONG_ROLE` — sign in with a password |
| Account is suspended | `403 SUSPENDED` |
| Provider has not verified the email | `409` — cannot link |
| Apple sends no email and the ID is unknown | `400` — nothing safe to match on |

A linked account keeps its password: both routes work afterwards. An account
created through Google or Apple has no password, so password login returns
`409 USE_SOCIAL` telling the app which button to show instead.

Apple sends a person's name **only on their first authorisation**, so the app
forwards it with that first request. If it is missing, the part of the email
before the `@` is used, and the candidate can correct it in their CV.

Apple's private relay addresses (`@privaterelay.appleid.com`) work normally —
employers emailing one reach the candidate through Apple's forwarding.
