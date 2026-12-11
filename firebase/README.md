# Firebase (user accounts)

Config for the **Responder Brief** Firebase project (`responder-brief`, under
the hangar.is Google Cloud organization). It holds user accounts only; the
site itself is served by Cloudflare at responderbrief.com. The web config the site uses is in
`frontend/src/app/config.ts` (`FIREBASE_CONFIG`).

Deploy the Firestore rules (always name the project explicitly):

    cd firebase
    npx firebase-tools deploy --only firestore:rules --project responder-brief

Data: `users/{uid}` (a user's own settings) and
`users/{uid}/integrations/gpsinsight` (their GPS Insight username + API app
token). Both are readable and writable only by that signed-in user. The
project is on the free plan with no server function, so the user's own browser
reads the token back and calls GPS Insight directly
(`frontend/src/fleet/`).

Sign-in methods (console → Authentication): email link (passwordless) and
Google (button, redirect on installed apps, and One Tap — which needs the
site's origins under the OAuth client's Authorized JavaScript origins).

Authorized domains: localhost, responderbrief.com, incibrief.com (until the
old domain is retired, SEO plan step F), the staging address
`responder-brief-staging.pasha-c0e.workers.dev`, and the project's own
firebaseapp.com / web.app.

On the hosts in `SELF_HOSTED_AUTH_DOMAINS` (`frontend/src/app/config.ts`:
responderbrief.com, and incibrief.com until step F) the site serves
Firebase's sign-in helper itself (`frontend/scripts/fetch-auth-helper.mjs`,
run by `npm run build`), so the Google OAuth web client needs each host's
redirect URI, e.g. `https://responderbrief.com/__/auth/handler`. Other hosts
(staging, localhost) use the helper on responder-brief.firebaseapp.com.
