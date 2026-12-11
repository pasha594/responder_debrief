/**
 * Firebase Auth for the "Responder Brief" project (see FIREBASE_CONFIG).
 * Only the /account page imports this module (lazily), so the SDK never
 * rides along with the map.
 *
 * Sign-in methods (owner's choice): Google, and a passwordless email link.
 * Google uses a popup, except where the helper pages are self-hosted
 * (responderbrief.com) AND the page runs as an installed home-screen app — there
 * a popup opens in a separate browser sheet, so a same-site redirect is the
 * reliable path. A blocked popup falls back to that redirect too.
 */
import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  deleteUser,
  getAdditionalUserInfo,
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
  type UserCredential,
} from 'firebase/auth';
import { providerOf, type AuthProvider } from './sessionPeek';
import { FIREBASE_CONFIG, SELF_HOSTED_AUTH_DOMAINS } from '../app/config';
import { HREF_ACCOUNT } from '../app/router';

/** The sign-in helper is served by this site itself (prod only). */
export const SELF_HOSTED = SELF_HOSTED_AUTH_DOMAINS.includes(window.location.hostname);

let app: FirebaseApp | null = null;
/** The one Firebase app (also used by fleet/credentials.ts for Firestore). */
export function getFirebaseApp(): FirebaseApp {
  app ??= initializeApp({
    ...FIREBASE_CONFIG,
    authDomain: SELF_HOSTED ? window.location.hostname : FIREBASE_CONFIG.authDomain,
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

export type SignInMethod = 'google' | 'google_one_tap' | 'email_link';

/** What a completed sign-in tells analytics (AccountView records it). */
export interface SignInResult {
  uid: string;
  email: string | null;
  provider: AuthProvider;
  method: SignInMethod;
  /** First sign-in ever: Firebase just created the account. */
  isNewUser: boolean;
}

function resultOf(cred: UserCredential, method: SignInMethod): SignInResult {
  return {
    uid: cred.user.uid,
    email: cred.user.email,
    provider: providerOf(cred.user.providerData),
    method,
    isNewUser: getAdditionalUserInfo(cred)?.isNewUser ?? false,
  };
}

/** Null when the page is leaving for Google (redirect): the result then
 * arrives through finishRedirect on the way back. */
export async function signInWithGoogle(): Promise<SignInResult | null> {
  const a = getAppAuth();
  if (SELF_HOSTED && isStandalone()) {
    await signInWithRedirect(a, googleProvider());
    return null;
  }
  try {
    return resultOf(await signInWithPopup(a, googleProvider()), 'google');
  } catch (e) {
    if (SELF_HOSTED && errorCode(e) === 'auth/popup-blocked') {
      await signInWithRedirect(a, googleProvider());
      return null;
    }
    throw e;
  }
}

/** Google One Tap (oneTap.ts) hands over a Google ID token. */
export async function signInWithGoogleIdToken(idToken: string): Promise<SignInResult> {
  const cred = await signInWithCredential(getAppAuth(), GoogleAuthProvider.credential(idToken));
  return resultOf(cred, 'google_one_tap');
}

/** A redirect sign-in that just returned (null when this load isn't one);
 * throws its error, if any. */
export async function finishRedirect(): Promise<SignInResult | null> {
  const cred = await getRedirectResult(getAppAuth());
  return cred ? resultOf(cred, 'google') : null;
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

export async function finishEmailLink(email: string): Promise<SignInResult> {
  const cred = await signInWithEmailLink(getAppAuth(), email, window.location.href);
  try {
    localStorage.removeItem(EMAIL_KEY);
  } catch {
    /* ignore */
  }
  return resultOf(cred, 'email_link');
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
