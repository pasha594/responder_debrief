/**
 * Fleet tracking in the Layers tab: the toggle, its key and where things
 * stand (loading, N vehicles, or what to do on the Account page). Prototype —
 * renders only behind ?accounts=1 (app/flags.ts).
 */
import { ACCOUNTS_ENABLED } from '../../app/flags';
import { HREF_ACCOUNT } from '../../app/router';
import {
  FLEET_COLOR,
  FLEET_STALE_COLOR,
  fleetStatusNote,
  useFleet,
} from '../../fleet/fleetStore';
import { LayerRow } from './LayerRow';

function Mark({ kind }: { kind: 'moving' | 'stopped' | 'stale' }) {
  const fill = kind === 'stale' ? FLEET_STALE_COLOR : FLEET_COLOR;
  return (
    <svg viewBox="0 0 14 14" width="13" height="13" aria-hidden="true">
      {kind === 'moving' ? (
        <path d="M7 1.2 11.3 12 7 9.6 2.7 12Z" fill={fill} stroke="#fff" strokeWidth="1" strokeLinejoin="round" />
      ) : (
        <circle cx="7" cy="7" r="4" fill={fill} stroke="#fff" strokeWidth="1" />
      )}
    </svg>
  );
}

/** The fleet layer's key (Layers tab row and the map's Key). */
export function FleetLegend() {
  return (
    <div className="rd-land-legend" aria-hidden="true">
      <span className="rd-land-key">
        <Mark kind="moving" /> moving
      </span>
      <span className="rd-land-key">
        <Mark kind="stopped" /> stopped
      </span>
      <span className="rd-land-key">
        <Mark kind="stale" /> no report in 30 min
      </span>
    </div>
  );
}

export function FleetSection() {
  const visible = useFleet((s) => s.visible);
  const status = useFleet((s) => s.status);
  const count = useFleet((s) => s.vehicles?.features.length ?? 0);
  const setVisible = useFleet((s) => s.setVisible);
  if (!ACCOUNTS_ENABLED) return null;
  const note = visible ? fleetStatusNote(status, count) : null;
  const needsAccount =
    status === 'signed-out' || status === 'not-connected' || status === 'auth-error';
  return (
    <section className="rd-section">
      <h3 className="rd-section-title">Fleet</h3>
      <LayerRow
        label="Fleet vehicles"
        meta="GPS Insight · online"
        checked={visible}
        onChange={setVisible}
      >
        {visible && (
          <>
            {status === 'ok' && <FleetLegend />}
            {note && (
              <div className="rd-fleet-note">
                {note}
                {needsAccount && (
                  <>
                    {' '}
                    <a href={HREF_ACCOUNT}>Open Account</a>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </LayerRow>
    </section>
  );
}
