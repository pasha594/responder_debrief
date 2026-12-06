/**
 * Settings gear (top right of the directory, and of the fire panel: the
 * sidebar's corner, or the bottom sheet's on phones): app theme
 * (dark/light — the machinery lived in the store all along, this is its first
 * UI) and the basemap style, keyless variants per theme (see MAP_STYLES).
 * It also links to the /account page, and says who is signed in on this
 * device (account/sessionPeek reads that without loading Firebase). The
 * address row is ph-no-capture: it never reaches analytics or replay.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { MAP_STYLES } from '../app/config';
import { HREF_ACCOUNT } from '../app/router';
import { peekSignedIn, type SignedIn } from '../account/sessionPeek';
import { useStore } from '../state/store';
import { useDismiss } from '../utils/useDismiss';

function GearIcon() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true">
      <path d="M12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7zm7.4-2.6c.04-.3.06-.6.06-.9s-.02-.6-.06-.9l2-1.6a.5.5 0 0 0 .12-.63l-1.9-3.3a.5.5 0 0 0-.6-.22l-2.4.96a7.3 7.3 0 0 0-1.55-.9l-.36-2.54a.5.5 0 0 0-.5-.42h-3.8a.5.5 0 0 0-.5.42l-.36 2.54c-.55.23-1.07.53-1.55.9l-2.4-.96a.5.5 0 0 0-.6.22l-1.9 3.3a.5.5 0 0 0 .12.63l2 1.6c-.04.3-.06.6-.06.9s.02.6.06.9l-2 1.6a.5.5 0 0 0-.12.63l1.9 3.3c.13.22.39.31.6.22l2.4-.96c.48.37 1 .67 1.55.9l.36 2.54c.04.24.25.42.5.42h3.8a.5.5 0 0 0 .5-.42l.36-2.54a7.3 7.3 0 0 0 1.55-.9l2.4.96c.21.09.47 0 .6-.22l1.9-3.3a.5.5 0 0 0-.12-.63l-2-1.6z" />
    </svg>
  );
}

/** Room the popover (~255px) needs under the gear, with the timeline strip
 *  that sits under the phone's bottom sheet. */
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
        title="Settings"
        aria-label="Settings"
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
        <GearIcon />
      </button>
      {open && (
        <div
          className={`rd-settings-panel${up ? ' rd-settings-panel--up' : ''}`}
          role="dialog"
          aria-label="Settings"
        >
          <div className="rd-settings-label">Theme</div>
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

          <div className="rd-settings-label rd-settings-label--gap">Account</div>
          {signedIn ? (
            <a
              className="rd-settings-style rd-settings-link rd-settings-account ph-no-capture"
              href={HREF_ACCOUNT}
              title={signedIn.email ?? undefined}
            >
              <span className="rd-settings-account-who">{signedIn.email ?? 'Signed in'}</span>
              <span className="rd-settings-account-sub">Account &amp; fleet tracking</span>
            </a>
          ) : (
            <a className="rd-settings-style rd-settings-link" href={HREF_ACCOUNT}>
              Sign in &amp; fleet tracking
            </a>
          )}
        </div>
      )}
    </div>
  );
}
