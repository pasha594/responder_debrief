# Firebase (user accounts)

Config for the **Responder Brief** Firebase project (`responder-brief`, under
the hangar.is Google Cloud organization). It holds user accounts only; the
site itself stays on GitHub Pages. The web config the site uses is in
`frontend/src/app/config.ts` (`FIREBASE_CONFIG`).

Deploy the Firestore rules (always name the project explicitly):

    cd firebase
    npx firebase-tools deploy --only firestore:rules --project responder-brief

Sign-in methods (console → Authentication): email link (passwordless) and
Google. Allowed domains: localhost, incibrief.com and the project's own
firebaseapp.com / web.app.

On incibrief.com the site serves Firebase's sign-in helper itself
(`frontend/scripts/fetch-auth-helper.mjs`, run by `npm run build`), so the
Google OAuth web client needs the redirect URI
`https://incibrief.com/__/auth/handler`.
