/**
 * /release_notes content: what shipped each day, written for wildland
 * firefighters rather than developers.
 *
 * Adding a day: put a new entry at the TOP (newest first), dated in
 * YYYY-MM-DD by the day the changes reached main. Each note is a short title
 * plus one plain-language line saying what changed for the user. Leave out
 * anything a user wouldn't notice (analytics, tests, build and review
 * tooling, pipeline internals); pipeline work stays when users feel it, like
 * maps arriving faster. Days with no user-facing change get no entry.
 * Spell out uncommon acronyms. Mark bug fixes with `fix: true`, listed last.
 * Use firefighter terms: satellite detections are "hotspots", not "heat".
 */

export interface ReleaseNote {
  title: string;
  summary: string;
  /** A user-visible bug fix rather than something new. */
  fix?: boolean;
}

export interface ReleaseDay {
  /** YYYY-MM-DD, the day the changes shipped. */
  date: string;
  notes: ReleaseNote[];
}

export const RELEASE_NOTES: ReleaseDay[] = [
  {
    date: '2026-12-11',
    notes: [
      {
        title: 'Incibrief is now Responder Brief, at responderbrief.com',
        summary:
          'Old incibrief.com links, bookmarks and QR codes still work and open the same page. On the new address, sign in once, allow location once, and download offline fires and add your maps again.',
      },
      {
        title: 'No more white patches on Satellite near the border',
        summary:
          'The detailed satellite imagery covers only the United States. Across the Canadian or Mexican border the map used to show blank white. It now shows coarser imagery there instead.',
        fix: true,
      },
    ],
  },
  {
    date: '2026-12-09',
    notes: [
      {
        title: 'Privacy policy update',
        summary:
          "If you're signed in, the site's usage statistics are now linked to your account (your account ID and email address) so we can see how fleet tracking and other account features are used. Signed out, nothing changes. Details on the Privacy page.",
      },
    ],
  },
  {
    date: '2026-12-07',
    notes: [
      {
        title: 'Fleet vehicles show on every device you sign in on',
        summary:
          "Once GPS Insight is connected on your account, your vehicles appear on every fire map on any phone or computer where you're signed in, with nothing to turn on. To hide them on one device, turn off Fleet vehicles in the Layers tab.",
      },
    ],
  },
  {
    date: '2026-12-06',
    notes: [
      {
        title: 'Your GPS Insight vehicles on the map',
        summary:
          "Connect a GPS Insight account on the new Account page, then turn on Fleet vehicles in a fire's Layers tab. Moving vehicles show as blue arrows pointing the way they're headed, stopped ones as dots, and any that haven't reported in 30 minutes turn grey. Tap one for its speed, last report and address. Positions refresh every minute.",
      },
      {
        title: 'Optional accounts',
        summary:
          'Sign in from the account button at the top right with Google or a link sent to your email. An account is only needed for fleet tracking; maps, forecasts and everything else work without one, and you can delete your account at any time.',
      },
    ],
  },
  {
    date: '2026-12-04',
    notes: [
      {
        title: 'Privacy policy and terms of use',
        summary:
          'New Privacy and Terms pages, linked at the bottom of every page, explain what the site collects (anonymous usage statistics; downloads, added maps and drawings stay on your device) and the terms for using it.',
      },
    ],
  },
  {
    date: '2026-11-09',
    notes: [
      {
        title: 'Browse inactive fires with incident maps',
        summary:
          'A new Inactive button on the fire list shows fires that are no longer active but still have incident maps, newest maps first. Every filter button now shows how many fires it holds, and the counts follow your search.',
      },
    ],
  },
  {
    date: '2026-11-04',
    notes: [
      {
        title: 'Search finds fires that are no longer active',
        summary:
          'A search now also lists matching fires that are no longer active, below the active ones, newest first. Open one for its last perimeter; fires that went out since early October keep their incident maps and hotspots too.',
      },
      {
        title: 'Every active fire is listed',
        summary:
          'The fire list stopped at 500 fires, and with many prescribed burns active, the fires updated longest ago were left off, wildfires among them. All active fires are listed again.',
        fix: true,
      },
    ],
  },
  {
    date: '2026-10-16',
    notes: [
      {
        title: 'Your own PDF maps',
        summary:
          'In Maps, Add PDF map lays a georeferenced PDF, like an incident map, on the map. It stays on your device: no account, no upload.',
      },
    ],
  },
  {
    date: '2026-10-08',
    notes: [
      {
        title: 'Fire forecast source',
        summary:
          'The Fire Forecast heading in the Forecast tab now carries the Pyregence logo. Tap it to visit pyregence.org, the fire science group behind the spread forecasts.',
      },
      {
        title: 'Relief map style',
        summary:
          'A new dark map style in Settings: shaded terrain on a slate ground, with no roads or place names, so ridges, drainages and slopes stand out. Pick Map (not Topo or Satellite) on the map to see it.',
      },
      {
        title: 'Better trail joins for walking routes outside the routing area',
        summary:
          'A pin off the trails used to join whichever trail was closest, even straight down a cliff. Walk now joins the trail with the shortest total trip over the terrain, and the cross-country part and the climb count in the time. If every way to a trail crosses a cliff, the straight line is marked and left out of the time; rivers and lakes on it aren’t checked.',
        fix: true,
      },
      {
        title: 'Hotspot activity counts only this fire',
        summary:
          'The hotspot activity line under the timeline could show a busy fire when the map had no hotspots. A fire sharing its name with an earlier fire picked up that fire’s hotspots, sometimes from states away, and nearby fires and other hot spots counted too. The line now counts only hotspots within 3 miles of the latest perimeter, or of the fire’s origin before there is one.',
        fix: true,
      },
      {
        title: 'Spread forecasts stay with their own fire',
        summary:
          'A new fire could show the spread forecast of an older fire with a similar name, from weeks earlier or 100 miles away. Those no longer carry over. A fire with forecasts filed under two names now shows its newest one.',
        fix: true,
      },
      {
        title: 'Incident maps and sit report numbers stay with their own fire',
        summary:
          'A fire sharing its name with another fire could show that fire’s incident maps, and two fires with the same name in one state could trade sit report numbers or forecasts. Each fire now shows only its own.',
        fix: true,
      },
      {
        title: 'Offline downloads of same-name fires stay separate',
        summary:
          'Downloading two fires with the same name for offline use saved both into one copy, so the second download replaced the first. Each fire now keeps its own offline copy, and copies already on your device keep working.',
        fix: true,
      },
      {
        title: 'Blank map thumbnails restored',
        summary:
          'When a team posted one fire’s maps in another fire’s folder, those maps showed blank thumbnails and drew nothing on the map, and the other fire went without them. They now load, and each sheet shows on the fire it belongs to: Grasshopper and Austin each list their own maps, and Bobcat Lakes has its maps for the first time.',
        fix: true,
      },
    ],
  },
  {
    date: '2026-09-28',
    notes: [
      {
        title: 'One key for everything on the map',
        summary:
          'The Key pill now lists every layer on the map: hotspot age, perimeters, historic perimeters, trails, vegetation, land ownership, weather, the fire forecast and IR. It works from any tab; with many layers on, it scrolls.',
      },
      {
        title: 'Overview stays put',
        summary:
          "On narrower phones the Overview tab slid sideways under your thumb. The crew, engine, helicopter and personnel counts now fit, with a long personnel label taking two lines.",
        fix: true,
      },
      {
        title: 'Missing incident maps',
        summary:
          'A map with an "&" in its file name held up every new map for that fire; Slough Canyon’s Aug 27 operations, orthophoto and IAP maps are now in. Open PDF also works for maps with "&" or "#" in the name, like one of Sinlahekin’s.',
        fix: true,
      },
    ],
  },
  {
    date: '2026-09-25',
    notes: [
      {
        title: 'Trails on the map',
        summary:
          'Forest Service, BLM and Park Service trails in the Layers tab. Tap a trail for its name, number and allowed uses. Downloaded fires keep their trails offline.',
      },
      {
        title: 'Walking directions over trails and cross-country',
        summary:
          'Walk now follows real trails, goes cross-country where it has to, and stays out of the latest fire perimeter, timed at a loaded crew’s pace. It works with no signal on downloaded fires. Starting with Sisi, rolling out to every active fire.',
      },
      {
        title: 'Vegetation layer',
        summary:
          'Shows the grass, brush, timber and slash a cross-country walk goes through, from the same data the walking directions use.',
      },
      {
        title: 'Land ownership layer',
        summary:
          "Land ownership in the Layers tab shades the land around the fire by agency (Forest Service, Park Service, BLM, state, tribal and more) from the National Interagency Fire Center's jurisdiction data, with private land left clear. With it on, a dropped pin names the unit and its ID, like Okanogan-Wenatchee National Forest, WA-OWF. Needs a connection.",
      },
      {
        title: 'Names on historic perimeters',
        summary: 'Each old fire scar now shows its name and year in its middle, no tap needed.',
      },
      {
        title: 'Infrared (IR) flights on the map for more fires',
        summary:
          'Nightly IR heat now shows on the map for fires whose teams publish only a KMZ, like Sisi, drawn with the same symbols and legend as the IR PDF. Flights sit under their day in the Maps tab with a thumbnail of the IR PDF and when the plane flew.',
      },
      {
        title: 'Tidier map corners',
        summary:
          'The legend moved to the bottom-left. The scale sits beside the info button, with the compass above it, and the map credits fold into that button after five seconds. An IR flight and an incident map now replace each other on the map instead of stacking.',
      },
      {
        title: 'Map key folds away',
        summary:
          "The map's key now sits folded as a small Key pill in the bottom-left corner, so it no longer covers the map; tap it to open, and it stays the way you left it. Every layer's key also shows under its row in the Layers tab, now including hotspot age and the perimeter line.",
      },
      {
        title: 'Map buttons on one line',
        summary:
          "Back, basemap, 3D, QR, search and locate now share one line of compact buttons across the top of the map on every screen, with the Draw tools under them on the left. On phones the settings gear moved into the fire panel's top corner.",
      },
      {
        title: 'Bigger layer rows',
        summary:
          'Every layer in the Layers tab is now a full-height row you can tap anywhere on to turn it on or off. The HRRR weather layers lost their Legend button: the legend shows under the layer whenever it is on.',
      },
      {
        title: 'Share by QR code',
        summary:
          'The QR button beside 3D shows your map view, layers, incident map, drawings, directions and dropped pin as a code. Another phone scans it with Scan code, no signal needed if both phones downloaded the fire.',
      },
      {
        title: 'Historic perimeter dates',
        summary:
          'Tapping an old fire scar showed the date its record was last edited, not when it burned. It now shows the year of the fire.',
        fix: true,
      },
    ],
  },
  {
    date: '2026-09-24',
    notes: [
      {
        title: 'Flames on fresh hotspots',
        summary:
          'Hotspots from the last 12 hours show 3D flames that lean with the wind at the selected time.',
      },
      {
        title: 'Drop a pin',
        summary:
          'Tap anywhere on the map for its coordinates, nearest street address, and directions to that spot.',
      },
      {
        title: 'Official NWCG symbols in Draw',
        summary:
          'The Draw tab now has the full National Wildfire Coordinating Group (NWCG) set: 50 point symbols and 32 line styles.',
      },
      {
        title: 'Draw tools on the map',
        summary:
          'Erase, undo, redo and clear now sit on the map while you draw, and directional lines can be flipped.',
      },
      {
        title: 'Terrain labels',
        summary:
          'The Map background now labels peaks with elevations, ridges, passes, creeks, lakes, and forest and wilderness names.',
      },
      {
        title: 'Compass dial',
        summary: 'A compass sits above the scale bar. Tap it to face north, or drag it to rotate the map.',
      },
      {
        title: 'Topo by default',
        summary: 'Fire maps now open on the USGS topographic map. You can still switch to Map or Satellite.',
      },
      {
        title: 'Compact controls on phones',
        summary: 'On phones, the map buttons fold into smaller ones, leaving more of the screen for the map.',
      },
      {
        title: 'Map labels stay visible',
        summary: 'Place names no longer disappear after the map moves to a new spot on its own.',
        fix: true,
      },
    ],
  },
  {
    date: '2026-09-18',
    notes: [
      {
        title: 'Scale bar',
        summary: 'A scale bar in the map corner shows distance in miles and kilometers (feet and meters up close).',
      },
      {
        title: 'Newest maps first',
        summary: 'The fire list now opens sorted by the most recently posted incident maps.',
      },
      {
        title: 'Right maps for look-alike names',
        summary:
          "Fires with similar names no longer show another fire's old maps (Corrals, NM had been showing Corral, AZ's April maps).",
        fix: true,
      },
      {
        title: 'Draw tool turns off when you leave Draw',
        summary: 'Switching away from the Draw tab no longer leaves a symbol or line tool active on the map.',
        fix: true,
      },
    ],
  },
  {
    date: '2026-09-16',
    notes: [
      {
        title: '3D button',
        summary: 'A new 3D button tilts the map for a terrain view. Tap it again to flatten.',
      },
      {
        title: 'Tap a map to show it',
        summary: 'Tapping anywhere on an incident map in the Maps tab now lays it on the map.',
      },
    ],
  },
  {
    date: '2026-09-10',
    notes: [
      {
        title: 'Weather over incident maps',
        summary:
          'Weather and fire forecast layers now draw on top of incident maps, so an ops map no longer hides the smoke.',
      },
      {
        title: 'Tablet layout',
        summary: 'On iPads, the search bar no longer covers the fire panel.',
        fix: true,
      },
    ],
  },
  {
    date: '2026-09-01',
    notes: [
      {
        title: 'Link previews',
        summary: 'Responder Brief links shared by text or chat now show a title, description and image.',
      },
    ],
  },
  {
    date: '2026-08-31',
    notes: [
      {
        title: 'Offline fires',
        summary:
          "Download a fire from its Overview tab to use it with no signal: perimeters, hotspots, forecast, incident maps and 12 hours of weather.",
      },
      {
        title: 'Install as an app',
        summary: "Add Responder Brief to your phone's home screen. It opens even with no connection.",
      },
      {
        title: 'Incident map dates',
        summary: 'Maps with typos in their file names no longer show impossible dates.',
        fix: true,
      },
    ],
  },
  {
    date: '2026-08-28',
    notes: [
      {
        title: 'Your location',
        summary: 'Show your live position on the map, and use it as the start or end of directions.',
      },
      {
        title: 'Drive, engine and walk times',
        summary: 'Directions show Drive, Apparatus and Walk times side by side. Tap one to switch.',
      },
      {
        title: 'Fires near a town',
        summary: 'Type a city into the fire list search to see fires within 200 miles, closest first.',
      },
      {
        title: 'Light mode and map styles',
        summary: 'A settings gear lets you switch between dark and light mode and pick from six map styles.',
      },
    ],
  },
  {
    date: '2026-08-27',
    notes: [
      {
        title: 'More incident maps in the South and East',
        summary: 'Incident maps now load for more fires in the Southern and Eastern Areas.',
      },
    ],
  },
  {
    date: '2026-08-25',
    notes: [
      {
        title: 'Place search',
        summary: 'Search for a place or paste coordinates to jump there on the map.',
      },
      {
        title: 'Directions',
        summary:
          'Get directions between any two points. Tap the map to set the start and end, and drag the pins to adjust.',
      },
      {
        title: 'Engine-safe routes',
        summary:
          "The Apparatus option finds routes suited to engines and water tenders, and tells you when there isn't one.",
      },
      {
        title: 'Drive-time rings',
        summary: 'Show 15, 30 and 60-minute drive-time rings around your starting point.',
      },
      {
        title: 'Road closures and traffic',
        summary: 'New layers show road closures, incidents and live traffic near the fire, refreshed every 2 minutes.',
      },
    ],
  },
  {
    date: '2026-08-24',
    notes: [
      {
        title: 'No more "Not Secure" warning',
        summary: 'Browsers no longer occasionally flag the site as "Not Secure".',
        fix: true,
      },
    ],
  },
  {
    date: '2026-08-21',
    notes: [
      {
        title: 'Historic fire perimeters',
        summary:
          'A new layer shows fire scars from the last 10 years around the fire. Tap one for its name, year and acres.',
      },
      {
        title: 'Update times in the fire list',
        summary: 'The perimeter, forecast and FTP columns show how long ago each was last updated.',
      },
      {
        title: 'Search by state name',
        summary: 'Search the fire list by full state name, like "Oregon".',
      },
      {
        title: 'Map opens on the fire',
        summary: 'Fire maps now open zoomed to fit the newest perimeter.',
      },
      {
        title: 'Smoother scrubbing',
        summary: 'Dragging the timeline through hotspot and perimeter history is faster and smoother.',
      },
      {
        title: 'Sources page',
        summary: "A new page lists every official source behind Responder Brief's data.",
      },
      {
        title: 'Newest hotspots on long fires',
        summary: 'Long-running fires no longer lose their most recent hotspots.',
        fix: true,
      },
    ],
  },
  {
    date: '2026-08-20',
    notes: [
      {
        title: 'Incident map versions',
        summary: 'Pin every version of an incident map to the timeline, then scrub to watch it change day to day.',
      },
      {
        title: 'Faster incident maps',
        summary:
          'New incident maps appear within about an hour of being posted, and can go on the map about 15 minutes later.',
      },
      {
        title: 'More maps line up on terrain',
        summary:
          'Maps without built-in location data can now be placed on the map using the lat/long labels around their edges.',
      },
      {
        title: 'IR from KMZ files',
        summary: 'Infrared (IR) flight data posted only as Google Earth (KMZ) files now shows on the map.',
      },
      {
        title: 'Layers tab',
        summary: 'The Forecast tab is now Layers, with hotspot and perimeter switches at the top.',
      },
      {
        title: 'Shareable links',
        summary:
          'The web address now names the fire and keeps your view (layers, maps, time), so a copied link opens what you see.',
      },
      {
        title: 'Smoother playback',
        summary: 'Timeline playback glides at a faster speed, without the perimeter flickering.',
      },
      {
        title: 'Weather forecast range',
        summary:
          'The timeline marks how far ahead the HRRR (High-Resolution Rapid Refresh) weather forecast reaches.',
      },
      {
        title: 'Missing incident maps',
        summary: 'Fires with maps in more than one folder, like Bear Trap, now show all of them.',
        fix: true,
      },
    ],
  },
  {
    date: '2026-08-18',
    notes: [
      {
        title: 'Draw tab',
        summary: 'Mark up the map with incident map symbols and lines, with erase and undo. Drawings stay on your device.',
      },
      {
        title: 'Resources and sit report',
        summary:
          "The Overview tab shows crews, engines, helicopters, personnel, cost and structures lost from the National Interagency Fire Center's daily situation report.",
      },
      {
        title: 'Weather on the timeline',
        summary:
          'A strip on the timeline shows conditions, temperature and wind at the fire, past and forecast. On phones, swipe up to see it.',
      },
      {
        title: 'Drag-through timeline',
        summary: 'The timeline slides under a fixed center line. Drag it to move through time, with 10 days in view.',
      },
      {
        title: 'Wind arrows',
        summary: 'Arrows show wind direction over the wind speed and gust layers, and follow the timeline.',
      },
      {
        title: '3D terrain',
        summary: 'Fire maps now show terrain in 3D.',
      },
      {
        title: 'Satellite and topo backgrounds',
        summary: 'Switch the map background between Map, Satellite and Topo.',
      },
      {
        title: 'Incident map upload times',
        summary: "Each incident map shows when it was uploaded, in the fire's local time.",
      },
      {
        title: 'Sharper incident maps',
        summary: 'Incident maps laid on the map are now twice as sharp.',
      },
      {
        title: 'Readable place names',
        summary: 'Place names stay readable over weather layers and incident maps.',
      },
      {
        title: 'Weather layers',
        summary:
          'Temperature no longer shows the whole country as freezing, and weather layers no longer go blank between updates.',
        fix: true,
      },
    ],
  },
  {
    date: '2026-08-17',
    notes: [
      {
        title: 'First release',
        summary: 'Active fires, perimeters, satellite hotspots, spread forecasts, weather and incident maps on one map.',
      },
      {
        title: 'Fire list',
        summary:
          "A sortable list of active fires with size, start date, and how fresh each fire's perimeter, forecast and maps are.",
      },
      {
        title: 'Fire arrival forecast',
        summary: 'See at a glance when the spread forecast expects fire to reach each area, and when the model last ran.',
      },
      {
        title: 'Incident maps by day',
        summary:
          "Maps posted by incident teams are grouped by date, ops maps first. Maps that can't go on the map open in a viewer.",
      },
      {
        title: 'Hotspots by age',
        summary: 'Hotspots fade from yellow to orange to purple over two days, and hide after three.',
      },
      {
        title: 'Timeline markers',
        summary: 'The timeline marks perimeter updates and forecast releases, with a graph of hotspot activity.',
      },
    ],
  },
];

const DAY_FORMAT = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

/** '2026-09-24' → 'Thu, Sep 24, 2026'. Read as a calendar day (UTC midnight),
 * so the viewer's time zone can't shift it to the day before. */
export function formatReleaseDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return DAY_FORMAT.format(new Date(Date.UTC(y, m - 1, d)));
}
