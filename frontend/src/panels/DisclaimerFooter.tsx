/** Site-wide disclaimer + sources, release-notes and legal links, rendered at the foot of every
 * page (the directory's copy is the home-page privacy link Google's brand verification needs). */
import {
  HREF_PRIVACY,
  HREF_RELEASE_NOTES,
  HREF_SOURCES,
  HREF_TERMS,
  parseLocation,
} from '../app/router';

export function DisclaimerFooter() {
  const page = typeof window !== 'undefined' ? parseLocation().name : null;
  return (
    <footer className="rd-site-disclaimer">
      Incibrief is for informational purposes only. It is not a replacement for
      official government sources. It is currently in development and makes no
      guarantees about data accuracy or uptime.
      {page !== 'sources' && (
        <>
          {' '}
          <a href={HREF_SOURCES} className="rd-sources-footlink">
            Sources
          </a>
        </>
      )}
      {page !== 'release_notes' && (
        <>
          {' '}
          <a href={HREF_RELEASE_NOTES} className="rd-sources-footlink">
            Release notes
          </a>
        </>
      )}
      {page !== 'privacy' && (
        <>
          {' '}
          <a href={HREF_PRIVACY} className="rd-sources-footlink">
            Privacy
          </a>
        </>
      )}
      {page !== 'terms' && (
        <>
          {' '}
          <a href={HREF_TERMS} className="rd-sources-footlink">
            Terms
          </a>
        </>
      )}
    </footer>
  );
}
