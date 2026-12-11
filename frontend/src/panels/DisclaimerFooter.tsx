/** Site-wide disclaimer, then the site links on their own line (Sources |
 * Release notes | Privacy | Terms), rendered at the foot of every page. The
 * page you are on is left out of the links. The directory's copy is the
 * home-page privacy link Google's brand verification needs. */
import { Fragment } from 'react';
import {
  HREF_PRIVACY,
  HREF_RELEASE_NOTES,
  HREF_SOURCES,
  HREF_TERMS,
  parseLocation,
} from '../app/router';

const LINKS = [
  { page: 'sources', href: HREF_SOURCES, label: 'Sources' },
  { page: 'release_notes', href: HREF_RELEASE_NOTES, label: 'Release notes' },
  { page: 'privacy', href: HREF_PRIVACY, label: 'Privacy' },
  { page: 'terms', href: HREF_TERMS, label: 'Terms' },
] as const;

export function DisclaimerFooter() {
  const page = typeof window !== 'undefined' ? parseLocation().name : null;
  const links = LINKS.filter((l) => l.page !== page);
  return (
    <footer className="rd-site-disclaimer">
      <div>
        Responder Brief is for informational purposes only. It is not a replacement for
        official government sources. It is currently in development and makes no
        guarantees about data accuracy or uptime.
      </div>
      <nav className="rd-site-links" aria-label="Site">
        {links.map((l, i) => (
          <Fragment key={l.page}>
            {i > 0 && (
              <span className="rd-site-links-sep" aria-hidden="true">
                |
              </span>
            )}
            <a href={l.href}>{l.label}</a>
          </Fragment>
        ))}
      </nav>
    </footer>
  );
}
