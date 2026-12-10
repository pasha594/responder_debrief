/**
 * /account — sign in (Google button, Google One Tap, or an email link), sign
 * out, delete the account, and the integrations that need an account (GPS
 * Insight fleet tracking, GpsInsightSection). Reached from the settings gear;
 * the sign-in email links and Google redirects land here too.
 *
 * The whole page is `ph-no-capture`: nothing typed or shown here reaches
 * session replay or autocapture. Who signed in reaches PostHog only through
 * the deliberate identify call (recordSignIn; see app/analytics.ts).
 */
import { useEffect, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { HREF_ACCOUNT, HREF_DIRECTORY, HREF_PRIVACY, HREF_TERMS } from '../app/router';
import { DisclaimerFooter } from '../panels/DisclaimerFooter';
import {
  deleteAccount,
  describeAuthError,
  finishEmailLink,
  finishRedirect,
  isEmailLinkLanding,
  sendEmailLink,
  signInWithGoogle,
  signInWithGoogleIdToken,
  signOutUser,
  storedLinkEmail,
  watchUser,
  type SignInResult,
} from './auth';
import { identifyUser, resetUser, track } from '../app/analytics';
import { accountProps } from './analyticsIdentity';
import { GpsInsightSection } from './GpsInsightSection';
import { showOneTap } from './oneTap';
import { deleteCredentials } from '../fleet/credentials';
import { useFleet } from '../fleet/fleetStore';
import { MoveBanner } from '../move/MoveBanner';

function GoogleG() {
  // Google's standard multi-color "G" (sign-in branding guidelines).
  return (
    <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

/** A completed sign-in → PostHog: who it is first, then the event, so the
 * event lands on that person. New accounts count as sign-ups. */
function recordSignIn(r: SignInResult | null): void {
  if (!r) return;
  identifyUser(r.uid, accountProps(r.email, r.provider));
  track(r.isNewUser ? 'account_signed_up' : 'account_signed_in', { method: r.method });
}

/** Drop the link's one-time code from the address bar once it's been used. */
function cleanUrl() {
  history.replaceState(null, '', HREF_ACCOUNT);
}

function providerLabel(u: User): string {
  if (u.providerData.some((p) => p.providerId === 'google.com')) return 'Google';
  return 'email link';
}

export function AccountView() {
  // undefined = still restoring the saved session
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  // Opened the email link on a device/browser that didn't send it.
  const [confirmLink, setConfirmLink] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(
    () =>
      watchUser((u) => {
        setUser(u);
        setConfirmDelete(false);
      }),
    [],
  );

  useEffect(() => {
    finishRedirect()
      .then(recordSignIn)
      .catch((e) => setError(describeAuthError(e)));
    if (!isEmailLinkLanding()) return;
    const stored = storedLinkEmail();
    if (!stored) {
      setConfirmLink(true);
      return;
    }
    setBusy(true);
    finishEmailLink(stored)
      .then(recordSignIn)
      .catch((e) => setError(describeAuthError(e)))
      .finally(() => {
        setBusy(false);
        cleanUrl();
      });
  }, []);

  async function run(fn: () => Promise<void>) {
    setError(null);
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(describeAuthError(e));
    } finally {
      setBusy(false);
    }
  }

  // Google One Tap, while signed out (and not mid email-link): the in-page
  // "Continue as …" card. Signing in any other way takes it down.
  const signedOut = user === null && !confirmLink;
  useEffect(() => {
    if (!signedOut || isEmailLinkLanding()) return;
    return showOneTap((idToken) => {
      void run(async () => recordSignIn(await signInWithGoogleIdToken(idToken)));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedOut]);

  /** The saved GPS Insight connection goes first: once the Firebase user is
   * gone, nothing may touch their documents (and nothing should be left). */
  async function deleteEverything(u: User) {
    await deleteCredentials(u.uid);
    useFleet.getState().setConnected(false, { resetPref: true });
    await deleteAccount(u);
    track('account_deleted');
    resetUser(); // this device browses anonymously from here on
  }

  function onSendLink(ev: FormEvent) {
    ev.preventDefault();
    const addr = email.trim();
    if (!addr) return;
    run(async () => {
      await sendEmailLink(addr);
      track('account_email_link_sent');
      setSentTo(addr);
    });
  }

  function onConfirmLink(ev: FormEvent) {
    ev.preventDefault();
    const addr = email.trim();
    if (!addr) return;
    run(async () => {
      try {
        recordSignIn(await finishEmailLink(addr));
      } finally {
        // The link is single-use either way: back to the normal options
        // (with the error, if any, and the address still filled in).
        cleanUrl();
        setConfirmLink(false);
      }
    });
  }

  let body;
  if (user === undefined) {
    body = <p className="rd-sources-sub">Checking sign-in…</p>;
  } else if (user) {
    body = (
      <>
        <section className="rd-account-section">
          <h2 className="rd-account-h2">Signed in</h2>
          <div className="rd-account-row">
            <div>
              <div className="rd-account-who">{user.email ?? 'Signed in'}</div>
              <div className="rd-account-meta">via {providerLabel(user)}</div>
            </div>
            <button
              type="button"
              className="rd-account-btn"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await signOutUser();
                  useFleet.getState().setConnected(false); // nobody's fleet to show now
                  track('account_signed_out');
                  resetUser(); // a fresh anonymous visitor from here on
                })
              }
            >
              Sign out
            </button>
          </div>
        </section>

        <GpsInsightSection user={user} />

        <section className="rd-account-section">
          <h2 className="rd-account-h2">Delete account</h2>
          {confirmDelete ? (
            <div className="rd-account-row">
              <div className="rd-account-meta">
                This permanently deletes your account and anything connected to it.
              </div>
              <div className="rd-account-actions">
                <button
                  type="button"
                  className="rd-account-btn rd-account-btn--danger"
                  disabled={busy}
                  onClick={() => run(() => deleteEverything(user))}
                >
                  Delete permanently
                </button>
                <button
                  type="button"
                  className="rd-account-btn"
                  disabled={busy}
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="rd-account-row">
              <div className="rd-account-meta">Remove your account and its settings.</div>
              <button
                type="button"
                className="rd-account-btn rd-account-btn--danger"
                onClick={() => setConfirmDelete(true)}
              >
                Delete account
              </button>
            </div>
          )}
        </section>
      </>
    );
  } else if (confirmLink) {
    body = (
      <form className="rd-account-form" onSubmit={onConfirmLink}>
        <p className="rd-sources-sub">
          This link was opened somewhere other than where it was requested. Confirm your
          email to finish signing in.
        </p>
        <input
          className="rd-search"
          type="email"
          autoComplete="email"
          placeholder="you@agency.gov"
          aria-label="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <button type="submit" className="rd-offline-btn" disabled={busy || !email.trim()}>
          Finish signing in
        </button>
      </form>
    );
  } else {
    body = (
      <>
        <p className="rd-sources-sub">
          Sign in to connect fleet tracking. Maps, forecasts and everything else work
          without an account.
        </p>
        <button
          type="button"
          className="rd-account-google"
          disabled={busy}
          onClick={() => run(async () => recordSignIn(await signInWithGoogle()))}
        >
          <GoogleG />
          Continue with Google
        </button>
        <div className="rd-account-or">
          <span>or</span>
        </div>
        {sentTo ? (
          <div className="rd-account-sent" role="status">
            <div className="rd-account-who">Check your email</div>
            <p className="rd-account-meta">
              We sent a sign-in link to <strong>{sentTo}</strong>. Open it on this device to
              finish. It can take a minute to arrive; check spam if it doesn't.
            </p>
            <button
              type="button"
              className="rd-account-btn"
              onClick={() => {
                setSentTo(null);
                setError(null);
              }}
            >
              Use a different email
            </button>
          </div>
        ) : (
          <form className="rd-account-form" onSubmit={onSendLink}>
            <input
              className="rd-search"
              type="email"
              autoComplete="email"
              placeholder="you@agency.gov"
              aria-label="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <button type="submit" className="rd-offline-btn" disabled={busy || !email.trim()}>
              Email me a sign-in link
            </button>
          </form>
        )}
        <p className="rd-account-legal">
          By signing in you agree to the <a href={HREF_TERMS}>Terms of use</a> and{' '}
          <a href={HREF_PRIVACY}>Privacy policy</a>.
        </p>
      </>
    );
  }

  return (
    <div className="rd-sources ph-no-capture">
      <div className="rd-sources-inner">
        <header className="rd-sources-header">
          <a href={HREF_DIRECTORY} className="rd-back">
            ← All fires
          </a>
          <h1>Account</h1>
        </header>
        {body}
        <MoveBanner variant="section" />
        {error && (
          <p className="rd-account-error" role="alert">
            {error}
          </p>
        )}
        <DisclaimerFooter />
      </div>
    </div>
  );
}
