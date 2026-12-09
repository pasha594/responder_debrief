/**
 * Tells analytics (app/analytics.ts) who is signed in, if anyone. Called on
 * every page load from main.tsx; it reads Firebase's stored session directly
 * (sessionPeek), so the map never loads the Firebase SDK for this. The
 * Account page re-identifies on sign-in (it knows the moment it happens).
 */
import { identifyUser } from '../app/analytics';
import { peekSignedIn, type AuthProvider } from './sessionPeek';

/** The person properties every signed-in visitor carries in PostHog. */
export function accountProps(email: string | null, provider: AuthProvider): Record<string, unknown> {
  return { email, auth_provider: provider, has_account: true };
}

export function identifySignedInVisitor(): void {
  void peekSignedIn().then((s) => {
    if (s) identifyUser(s.uid, accountProps(s.email, s.provider));
  });
}
