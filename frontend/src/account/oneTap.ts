/**
 * Google One Tap: Google's in-page "Continue as …" card for people already
 * signed in to Google in this browser — no popup, no leaving the page. It
 * hands back a Google ID token, which auth.ts trades for the same Firebase
 * account the "Continue with Google" button gives.
 *
 * Google's script is loaded from accounts.google.com (they don't support
 * self-hosting it) and only on the account page while signed out. If it is
 * blocked, or the visitor has no Google session, nothing shows and the
 * button and email link remain. Needs this site's origin under the OAuth
 * client's "Authorized JavaScript origins" (owner added responderbrief.com,
 * incibrief.com, the staging address and
 * localhost).
 */
import { GOOGLE_OAUTH_CLIENT_ID } from '../app/config';

const GSI_SRC = 'https://accounts.google.com/gsi/client';

interface GsiId {
  initialize(config: Record<string, unknown>): void;
  prompt(): void;
  cancel(): void;
}

function gsi(): GsiId | undefined {
  return (window as unknown as { google?: { accounts?: { id?: GsiId } } }).google?.accounts?.id;
}

let loading: Promise<void> | null = null;
function loadScript(): Promise<void> {
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = GSI_SRC;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      loading = null; // blocked or offline: a later visit may retry
      s.remove();
      reject(new Error('Google sign-in script unavailable'));
    };
    document.head.appendChild(s);
  });
  return loading;
}

/** Shows the card if Google has someone to offer. Returns a function that
 * takes it down again (sign-in happened another way, or the page moved on). */
export function showOneTap(onIdToken: (idToken: string) => void): () => void {
  let cancelled = false;
  loadScript()
    .then(() => {
      const id = gsi();
      if (cancelled || !id) return;
      id.initialize({
        client_id: GOOGLE_OAUTH_CLIENT_ID,
        callback: (res: { credential?: string }) => {
          if (res.credential) onIdToken(res.credential);
        },
        auto_select: false,
        cancel_on_tap_outside: false,
        context: 'signin',
        use_fedcm_for_prompt: true,
        itp_support: true,
      });
      id.prompt();
    })
    .catch(() => {
      /* no One Tap: the button and email link still work */
    });
  return () => {
    cancelled = true;
    try {
      gsi()?.cancel();
    } catch {
      /* script half-loaded */
    }
  };
}
