/**
 * Firebase Auth for the "Responder Brief" project (see FIREBASE_CONFIG).
 * Only the /account page imports this module (lazily), so the SDK never
 * rides along with the map.
 *
 * Sign-in methods (owner's choice): Google, and a passwordless email link.
 * Google uses a popup, except where the helper pages are self-hosted
 * (incibrief.com) AND the page runs as an installed home-screen app — there
 * a popup opens in a separate browser sheet, so a same-site redirect is the
 * reliable path. A blocked popup falls back to that redirect too.
 */
import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  deleteUser,
  getAuth,
  getRedirectResult,
  isSignInWithEmailLink,
  onAuthStateChanged,
  reauthenticateWithPopup,
  sendSignInLinkToEmail,
  signInWithCredential,
  signInWithEmailLink,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import { FIREBASE_CONFIG, SELF_HOSTED_AUTH_DOMAIN } from '../app/config';
import { HREF_ACCOUNT } from '../app/router';

/** The sign-in helper is served by this site itself (prod only). */
export const SELF_HOSTED = window.location.hostname === SELF_HOSTED_AUTH_DOMAIN;

let app: FirebaseApp | null = null;
/** The one Firebase app (also used by fleet/credentials.ts for Firestore). */
export function getFirebaseApp(): FirebaseApp {
  app ??= initializeApp({
    ...FIREBASE_CONFIG,
    authDomain: SELF_HOSTED ? SELF_HOSTED_AUTH_DOMAIN : FIREBASE_CONFIG.authDomain,
  });
  return app;
}

let auth: Auth | null = null;
export function getAppAuth(): Auth {
  auth ??= getAuth(getFirebaseApp());
  return auth;
}

export function watchUser(cb: (u: User | null) => void): () => void {
  return onAuthStateChanged(getAppAuth(), cb);
}

function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
}

function googleProvider(): GoogleAuthProvider {
  const p = new GoogleAuthProvider();
  p.setCustomParameters({ prompt: 'select_account' });
  return p;
}

export async function signInWithGoogle(): Promise<void> {
  const a = getAppAuth();
  if (SELF_HOSTED && isStandalone()) {
    await signInWithRedirect(a, googleProvider());
    return;
  }
  try {
    await signInWithPopup(a, googleProvider());
  } catch (e) {
    if (SELF_HOSTED && errorCode(e) === 'auth/popup-blocked') {
      await signInWithRedirect(a, googleProvider());
      return;
    }
    throw e;
  }
}

/** Google One Tap (oneTap.ts) hands over a Google ID token. */
export async function signInWithGoogleIdToken(idToken: string): Promise<void> {
  await signInWithCredential(getAppAuth(), GoogleAuthProvider.credential(idToken));
}

/** Surfaces an error from a redirect sign-in that just returned (the user
 * itself arrives through watchUser). */
export async function finishRedirect(): Promise<void> {
  await getRedirectResult(getAppAuth());
}

// The address a link was sent to, so opening the link on this device
// finishes without asking again (Firebase's recommended pattern).
const EMAIL_KEY = 'rd-auth-email';

export function accountUrl(): string {
  return new URL(HREF_ACCOUNT, window.location.origin).href;
}

export async function sendEmailLink(email: string): Promise<void> {
  await sendSignInLinkToEmail(getAppAuth(), email, {
    url: accountUrl(),
    handleCodeInApp: true,
  });
  try {
    localStorage.setItem(EMAIL_KEY, email);
  } catch {
    /* storage blocked: the link page will ask for the address */
  }
}

/** This page load is the sign-in link from the email. */
export function isEmailLinkLanding(): boolean {
  return isSignInWithEmailLink(getAppAuth(), window.location.href);
}

export function storedLinkEmail(): string | null {
  try {
    return localStorage.getItem(EMAIL_KEY);
  } catch {
    return null;
  }
}

export async function finishEmailLink(email: string): Promise<void> {
  await signInWithEmailLink(getAppAuth(), email, window.location.href);
  try {
    localStorage.removeItem(EMAIL_KEY);
  } catch {
    /* ignore */
  }
}

export async function signOutUser(): Promise<void> {
  await signOut(getAppAuth());
}

/**
 * Deletes the Firebase user. Firebase refuses unless the sign-in is recent:
 * Google accounts re-confirm in a popup and retry; email-link accounts get
 * 'auth/requires-recent-login' back (the page asks for a fresh link).
 */
export async function deleteAccount(user: User): Promise<void> {
  try {
    await deleteUser(user);
  } catch (e) {
    const google = user.providerData.some((p) => p.providerId === 'google.com');
    if (errorCode(e) === 'auth/requires-recent-login' && google) {
      await reauthenticateWithPopup(user, googleProvider());
      await deleteUser(user);
      return;
    }
    throw e;
  }
}

export function errorCode(e: unknown): string {
  return typeof e === 'object' && e && 'code' in e ? String((e as { code: unknown }).code) : '';
}

/** Firefighter-plain wording for the errors people can actually hit. */
export function describeAuthError(e: unknown): string | null {
  switch (errorCode(e)) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
    case 'auth/user-cancelled':
      return null; // they closed it: no message
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google window. Allow pop-ups for this site, or use an email link.';
    case 'auth/network-request-failed':
      return 'No connection. Sign-in needs internet; everything else keeps working offline.';
    case 'auth/invalid-email':
      return "That doesn't look like an email address.";
    case 'auth/invalid-action-code':
    case 'auth/expired-action-code':
      return 'That sign-in link has expired or was already used. Send yourself a new one.';
    case 'auth/requires-recent-login':
      return 'For your security, sign out, sign in again, then delete the account.';
    case 'auth/too-many-requests':
      return 'Too many tries. Wait a few minutes and try again.';
    case 'auth/unauthorized-domain':
    case 'auth/operation-not-allowed':
      return "Sign-in isn't set up for this address yet.";
    default:
      return `Something went wrong (${errorCode(e) || 'unknown error'}). Try again.`;
  }
}
