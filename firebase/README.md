# Firebase (user accounts)

Config for the **Responder Brief** Firebase project (`responder-brief`, under
the hangar.is Google Cloud organization). It holds user accounts only; the
site itself stays on GitHub Pages. The web config the site uses is in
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
site's origins under the OAuth client's Authorized JavaScript origins). Allowed domains: localhost, incibrief.com and the project's own
firebaseapp.com / web.app.

On incibrief.com the site serves Firebase's sign-in helper itself
(`frontend/scripts/fetch-auth-helper.mjs`, run by `npm run build`), so the
Google OAuth web client needs the redirect URI
`https://incibrief.com/__/auth/handler`.
