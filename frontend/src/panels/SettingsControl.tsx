/**
 * The account button (top right of the directory, and of the fire panel: the
 * sidebar's corner, or the bottom sheet's on phones) and its menu:
 *
 *   Account   who is signed in on this device, linking to /account
 *             (account/sessionPeek reads that without loading Firebase), or
 *             the way in when nobody is. The address is ph-no-capture: it
 *             never reaches analytics or replay.
 *   Theme     a folded section holding the app theme (dark/light) and the
 *             basemap style, keyless variants per theme (see MAP_STYLES).
 *
 * It began as the settings gear; the class names keep that (`rd-settings*`).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { MAP_STYLES } from '../app/config';
import { HREF_ACCOUNT } from '../app/router';
import { peekSignedIn, type SignedIn } from '../account/sessionPeek';
import { useStore } from '../state/store';
import { useDismiss } from '../utils/useDismiss';

/** An account circle: outlined while signed out, solid amber once signed in
 * (state only — no initial or address, so nothing personal sits on the button). */
function AccountIcon({ signedIn }: { signedIn: boolean }) {
  if (signedIn) {
    return (
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <circle cx="12" cy="12" r="10" style={{ fill: 'var(--color-accent)' }} />
        <circle cx="12" cy="9.5" r="3.3" fill="#1a1218" />
        <path d="M5.2 17.9C6.6 15.6 9.1 14.4 12 14.4s5.4 1.2 6.8 3.5A9 9 0 0 1 5.2 17.9z" fill="#1a1218" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.3" />
      <circle cx="12" cy="9.6" r="3.1" />
      <path d="M5.9 18.6c1.3-2.5 3.5-3.7 6.1-3.7s4.8 1.2 6.1 3.7" />
    </svg>
  );
}

/** Room the menu needs under the button with Theme unfolded (~300px), with the
 *  timeline strip that sits under the phone's bottom sheet. */
const PANEL_ROOM = 330;

export function SettingsControl() {
  const theme = useStore((s) => s.ui.theme);
  const mapStyle = useStore((s) => s.ui.mapStyle);
  const actions = useStore((s) => s.actions);
  const [open, setOpen] = useState(false);
  // low on the screen (the phone's sheet at its peek) it opens upward
  const [up, setUp] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  // Known before the first open (no flicker), refreshed on every open.
  const [signedIn, setSignedIn] = useState<SignedIn | null>(null);
  useEffect(() => {
    let live = true;
    void peekSignedIn().then((s) => live && setSignedIn(s));
    return () => {
      live = false;
    };
  }, [open]);
  useDismiss(rootRef, open, close);

  return (
    <div className="rd-settings" ref={rootRef}>
      <button
        type="button"
        className="rd-mini-btn rd-settings-gear"
        title={signedIn ? 'Account and settings (signed in)' : 'Account and settings'}
        aria-label={signedIn ? 'Account and settings, signed in' : 'Account and settings'}
        aria-expanded={open}
        onClick={(e) => {
          if (!open) {
            const r = e.currentTarget.getBoundingClientRect();
            const below = window.innerHeight - r.bottom;
            setUp(below < PANEL_ROOM && r.top > below);
          }
          setOpen(!open);
        }}
      >
        <AccountIcon signedIn={!!signedIn} />
      </button>
      {open && (
        <div
          className={`rd-settings-panel${up ? ' rd-settings-panel--up' : ''}`}
          role="dialog"
          aria-label="Account and settings"
        >
          <div className="rd-settings-label">Account</div>
          {signedIn ? (
            <a
              className="rd-settings-style rd-settings-link rd-settings-account ph-no-capture"
              href={HREF_ACCOUNT}
              title={signedIn.email ?? undefined}
            >
              {signedIn.email ?? 'Signed in'}
            </a>
          ) : (
            <a className="rd-settings-style rd-settings-link" href={HREF_ACCOUNT}>
              Sign in &amp; fleet tracking
            </a>
          )}

          <details className="rd-settings-theme">
            <summary className="rd-settings-style rd-settings-theme-summary">
              <span>Theme</span>
              <span className="rd-settings-theme-now">{theme === 'dark' ? 'Dark' : 'Light'}</span>
              <svg className="rd-settings-theme-chevron" viewBox="0 0 10 10" aria-hidden="true">
                <path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </summary>
            <div className="rd-settings-theme-body">
              <div className="rd-settings-segment" role="group" aria-label="App theme">
                {(['dark', 'light'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={`rd-settings-seg${theme === t ? ' rd-settings-seg--on' : ''}`}
                    aria-pressed={theme === t}
                    onClick={() => actions.setTheme(t)}
                  >
                    {t === 'dark' ? 'Dark' : 'Light'}
                  </button>
                ))}
              </div>

              <div className="rd-settings-label">Map style</div>
              <div role="radiogroup" aria-label="Map style">
                {MAP_STYLES[theme].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    role="radio"
                    aria-checked={mapStyle[theme] === s.id}
                    className={`rd-settings-style${mapStyle[theme] === s.id ? ' rd-settings-style--on' : ''}`}
                    onClick={() => actions.setMapStyle(theme, s.id)}
                  >
                    <span className="rd-settings-swatch" style={{ background: s.swatch }} />
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </details>
        </div>
      )}
    </div>
  );
}
