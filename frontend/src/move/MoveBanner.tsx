/**
 * "Bring my data" from the old domain (see protocol.ts). Two forms:
 *  - banner: on the fire directory, for a device with nothing saved on this
 *    domain yet, until the user moves or closes it;
 *  - section: on the Account page, always, for anyone who closed the banner.
 * Renders nothing except on a receiving origin (responderbrief.com).
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { track } from '../app/analytics';
import { formatBytes, LEGACY_ORIGIN } from './protocol';
import {
  dismissMove,
  hasLocalData,
  isMoveReceiver,
  moveSettled,
  startMove,
  type MoveState,
} from './receiver';

const OLD_HOST = new URL(LEGACY_ORIGIN).host;

function summaryText(s: MoveState['summary']): string {
  if (!s) return '';
  const parts = [
    s.drawings && `drawings on ${s.drawings} ${s.drawings === 1 ? 'fire' : 'fires'}`,
    s.maps && `${s.maps} added ${s.maps === 1 ? 'map file' : 'map files'}`,
    s.packs && `${s.packs} offline ${s.packs === 1 ? 'fire' : 'fires'}`,
    s.settings && 'settings',
  ].filter(Boolean);
  return parts.join(', ');
}

export function MoveBanner({ variant }: { variant: 'banner' | 'section' }) {
  const receiver = isMoveReceiver();
  const [visible, setVisible] = useState(false);
  const [state, setState] = useState<MoveState>({ phase: 'idle', sent: 0, total: 0 });
  const stop = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!receiver) return;
    if (variant === 'section') {
      setVisible(true);
      return;
    }
    if (moveSettled()) return;
    let live = true;
    void hasLocalData().then((has) => live && setVisible(!has));
    return () => {
      live = false;
    };
  }, [receiver, variant]);

  useEffect(() => () => stop.current?.(), []);

  useEffect(() => {
    if (state.phase === 'done') {
      const s = state.summary;
      track('data_move_finished', { ...s });
      // Reload so offline fires, maps and drawings load from storage.
      if (s && (s.drawings || s.maps || s.packs || s.settings)) {
        const t = setTimeout(() => location.reload(), 1500);
        return () => clearTimeout(t);
      }
    }
    if (state.phase === 'error') track('data_move_failed', { error: state.error });
  }, [state.phase, state.summary, state.error]);

  if (!receiver || !visible) return null;

  const begin = () => {
    stop.current?.();
    track('data_move_started', { from: variant });
    stop.current = startMove(setState);
  };

  let line: ReactNode;
  let actions: ReactNode = null;
  switch (state.phase) {
    case 'waiting':
      line = `Choose what to copy in the ${OLD_HOST} window.`;
      break;
    case 'copying': {
      const pct = Math.floor((state.sent / Math.max(1, state.total)) * 100);
      line = state.total
        ? `Copying from ${OLD_HOST}… ${pct}% (${formatBytes(state.sent)} of ${formatBytes(state.total)})`
        : `Copying from ${OLD_HOST}…`;
      break;
    }
    case 'done': {
      const what = summaryText(state.summary);
      line = what ? `Done: copied ${what}. Reloading…` : `Nothing to copy was found on ${OLD_HOST}.`;
      break;
    }
    case 'error':
      line = `The move stopped: ${state.error} Nothing was lost.`;
      actions = (
        <button type="button" className="rd-move-btn" onClick={begin}>
          Try again
        </button>
      );
      break;
    default:
      line =
        variant === 'banner'
          ? `Used ${OLD_HOST} on this device? Bring your offline fires, added maps and drawings over.`
          : `Copy the offline fires, added maps, drawings and settings saved on this device at ${OLD_HOST}.`;
      actions = (
        <button type="button" className="rd-move-btn" onClick={begin} data-testid="rd-move-start">
          Bring my data
        </button>
      );
  }

  const body = (
    <div className="rd-move-body" role="status" data-phase={state.phase}>
      <span className="rd-move-line">{line}</span>
      {actions}
    </div>
  );

  if (variant === 'section') {
    return (
      <section className="rd-account-section">
        <h2 className="rd-account-h2">Data from {OLD_HOST}</h2>
        {body}
      </section>
    );
  }
  return (
    <div className="rd-move-banner">
      {body}
      {state.phase === 'idle' && (
        <button
          type="button"
          className="rd-move-close"
          aria-label="Close"
          title="Close"
          onClick={() => {
            dismissMove();
            setVisible(false);
          }}
        >
          ×
        </button>
      )}
    </div>
  );
}
