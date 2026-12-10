# SEO plan: getting Responder Brief (incibrief.com) ranking (draft, December 2026)

Status: **draft for review. Nothing here is implemented.** Updated 10 Dec 2026 with the decisions below.
Audience: primarily wildland fire professionals (crews, hotshots, IMTs (Incident Management Teams), FBANs (Fire Behavior Analysts), dispatch); secondarily people who watch fires for work (utilities, real estate, insurance, emergency management).
Constraints: one developer plus Claude does the work; goals are active users and sign-ups, a paid product later, and credibility with agencies. Capturing broad public traffic is **not** a goal.

**Decisions (10 Dec 2026):**
- **Brand:** the product is **Responder Brief**. `incibrief.com` stays the main domain, and `responderbrief.com` (being purchased) redirects to it (0.3).
- **Hosting:** move off GitHub Pages to Cloudflare (1.1).
- **Code:** the app goes into a **private** repo. The data jobs (fire catalogs, incident-map mirror, routing, tiles, trails) stay in a **public** repo, where GitHub Actions minutes are free. Expected cost about $0–5 a month (1.0).
- **Wildfire Explorer (fires.cornea.is):** a sister product. In about 4 months (around April 2027) the two share Firebase sign-in and Stripe billing: users pay on Wildfire Explorer and arrive at Responder Brief signed in to a paid account (0.5, 5.5).
- **Keyword focus:** professional intent, as in section 5. Approved.

Sizing scale (one developer plus Claude): **S** ≤ 2 days · **M** 3–7 days · **L** 1–3 weeks · **XL** > 3 weeks.
Impact scale: **Critical** (nothing else works without it) · **Very high** (the largest single sources of traffic or authority) · **High** · **Medium** · **Low**.

---

## 1. TL;DR

1. **Google can index almost nothing today.** Every fire page returns HTTP **404**, there is no `robots.txt` or sitemap, the fire list has no crawlable links, and every URL has the same title. Until this is fixed, content and link work cannot pay off. Fixing it is about 3–4 weeks of work (Phase 1).
2. **Compete for the professional layer of wildfire search, not the public one.** Public per-fire search is crowded by Watch Duty, InciWeb and at least five server-rendered aggregators. Professional per-fire searches ("[fire] IAP map", "[fire] IR map") currently land on raw FTP directory listings and filename-titled PDFs, because nothing better exists. Responder Brief already has what those searchers want: incident-team PDF maps (IAP (Incident Action Plan), operations, briefing, evacuation, IR (infrared)), spread forecasts, sit-report resource numbers, and an archive of about 2,900 maps across about 84 fires. Target queries where the searcher wants that ("[fire] IAP map", "[fire] IR map", "[fire] progression map", "[fire] spread forecast", "IMSR", "NWCG map symbols", "offline fire maps"). Do not fight InciWeb, news sites, Watch Duty or Wildfire Explorer for "[fire] map" and "[state] fire map".
3. **Copy a playbook that has already worked in this organization.** Wildfire Explorer (fires.cornea.is), the sister product, launched in June 2026. It earned about 755,000 organic search sessions from June to November with server-rendered state and fire pages, unique titles, sitemaps and daily AI summaries. Responder Brief should reuse those mechanics and aim at different keywords, and a contextual link from each Wildfire Explorer fire page to the matching Responder Brief page is the cheapest authority win available.
4. **Timing matters more than usual.** Organic traffic in this niche is about 40× higher in July than in November. Ship the foundations December–February so pages are indexed and trusted before the Southwest season (April–May) and the West's peak (June–October).
5. **Brand:** standardize on **Responder Brief** everywhere, with `responderbrief.com` redirecting to `incibrief.com`. Today the site uses four names.
6. **Cost:** Cloudflare hosting plus a private app repo and a public data-jobs repo comes to about $0–5 a month.

---

## 2. Method and limits

- **Repo review:** frontend router, head tags, directory markup, build and deploy workflow, worker catalogs.
- **Live site:** HTTP status checks, plus rendering in headless Chromium with a Googlebot smartphone user agent (`/` and `/fire/hagen-or-2026-07-17`).
- **Data:** the B2 (Backblaze B2 storage) catalogs (`catalog.json`, `inactive.json`, `imsr.json`) and the fire API, to size the content inventory.
- **Analytics:** PostHog. I found no incibrief.com sessions in either project I can access (see finding A11). The fires.cornea.is project gave a benchmark for this niche.
- **Competitors and keywords:** web research (section 4). **I had no paid keyword-volume tool**, so demand figures are relative estimates (High/Medium/Low) inferred from search results, autocomplete, forums and the Wildfire Explorer benchmark. Treat the numbers as directional.

---

## 3. Audit: where the site stands today

| # | Finding | Evidence | Severity |
|---|---|---|---|
| A1 | **Fire pages return HTTP 404.** Deep links are served by GitHub Pages' `404.html` copy of the app. Browsers show the page, but Google drops any URL that answers 404. `/sources` and `/release_notes` do the same. Only `/`, `/privacy`, `/terms` and `/account` return 200. | `curl` of `/fire/hagen-or-2026-07-17` → 404; `deploy-pages.yml` "SPA fallback" step | **Critical** |
| A2 | **No crawlable links to fires.** Directory rows are `role="button"` elements with click handlers, not `<a href>`. The rendered home page has 4 links (sources, release notes, privacy, terms) and 0 links to `/fire/…`. Google discovers URLs through links and sitemaps, so it has neither. | `directory/DirectoryRow.tsx`; headless render | **Critical** |
| A3 | **No `robots.txt` and no sitemap.** Both return 404. | `curl` | High |
| A4 | **Every URL has the same `<title>` ("Responder Brief") and description.** No canonical tag, no JSON-LD (structured data). On the fire page the fire name is an `<h2>` and there is no `<h1>`. | headless render; `index.html`; no `document.title` writes in `src/` | High |
| A5 | **All content is rendered in the browser.** The served HTML is an empty `<div id="root">`. Google renders JavaScript later, on a budget. Bing and AI crawlers (GPTBot, ClaudeBot, PerplexityBot) mostly do not run it at all. | `home.html` | High |
| A6 | **Heavy first load:** the main bundle is 1.9 MB (603 KB gzipped) on every route, including PDF.js, QR, GeoTIFF and Firebase code that most landings don't need. First paint is fine on desktop. Mobile LCP (Largest Contentful Paint) on a 4G connection will suffer once pages are indexable. | asset sizes from live site | Medium |
| A7 | **Four names for one product:** domain `incibrief.com`; manifest "Incibrief"; `<title>`/`og:title` "Responder Brief"; repo/README "Responder Debrief". This splits brand searches and confuses Google's entity understanding. | `index.html`, `manifest.webmanifest`, README | Medium |
| A8 | **Thin-page risk once fire pages become indexable.** Of 396 active records today, **320 are prescribed burns** (many are pile burns with no acreage). Indexing all of them would flood the site with near-empty pages. | fire API `prescribedCount: 320` | Medium (latent) |
| A9 | **Valuable content is invisible to search:** per-fire AI summaries; cause, fuel, county, behavior and complexity; IMSR (Incident Management Situation Report) resources (crews, engines, helicopters, personnel, cost); **485 incident maps on 12 active fires plus 2,398 on 72 inactive fires**, typed (Operations, Briefing, IAP, Air Ops, Evacuation, Transportation, Suppression Repair and others) by `PRODUCT_LABELS`; IR products; perimeter history; spread-forecast runs; NWCG symbols; travel-rate model. | catalogs; `worker/responder_worker/config.py` | — (this is the opportunity) |
| A10 | **Link previews use the app icon on every URL** rather than a per-fire image. This matters for clicks when links are shared in crew group chats and Slack. | `og:image` = `icon-512.png` | Low–Medium |
| A11 | **No usable traffic baseline.** The live bundle includes a PostHog key, but the "Responder Brief" PostHog project shows no ingested events, and Wildfire Explorer's PostHog project ("Cornea") has no incibrief.com sessions. Either the key points at a project I can't see or capture isn't arriving. There is no evidence of Google Search Console either. | PostHog queries | High (can't measure) |
| A12 | **Not even ranking for its own name.** incibrief.com does not appear for "incibrief" or "Responder Brief" (checked 9–10 Dec 2026). The domain starts with effectively no authority. | search results check | High |

**What is already good:** HTTPS with the `www`→apex 301 in place; readable, stable fire slugs (`/fire/hagen-or-2026-07-17`); a network-first service worker (compatible with server-rendered HTML); fast first paint; an AI summary per fire; legal pages; a large set of attribution-worthy data sources.

---

## 4. Competitors and keyword landscape

Sources: two research passes on 9 December 2026, one on competitors and one on keywords. They used live Google autocomplete (about 250 seed phrases), Semrush's public domain-overview pages (US, October 2026), search results, and fetched HTML. Google Trends and Reddit blocked automated access. Search positions are indicative, not live rank tracking.

### 4.1 Who competes, and how

| Competitor | Audience | Indexable per-fire pages? | Strength | Weakness Responder Brief can use |
|---|---|---|---|---|
| **Watch Duty** | Public, pros (Pro tier ~$79–99/yr), utilities, insurers | **Mostly no.** App pages (`app.watchduty.org/i/…`) are a JavaScript shell with no title; a handful of hand-built `/incident/…` pages | Huge authority: TIME100, NPR/Bloomberg coverage, .gov "recommended app" pages, #1 in the App Store. One thin hand-built page ranked #1 for "Ross Fire map Texas". | No IAP/ops/IR maps, no spread forecasts, no crew workflows; blog is mostly press reposts; titles and meta descriptions are weak |
| **InciWeb** | Public, media, pros | Yes (server-rendered, .gov) | Official source; maps-gallery sub-pages rank for "[fire] IAP map" | Titles like "Orprd Rowe Creek Complex Information \| InciWeb"; generic H1; no structured data; gallery is images, not a map |
| **CAL FIRE** | Californians | Yes | State authority, facts in the HTML | California only; duplicate tracking-parameter URLs. Its new public app AwareCA (by Intterra) is an app shell with no SEO |
| **fires.cornea.is** | Public | Yes (~5,000 fire pages, state and near-city pages) | See 4.4. #1 for "minnesota wildfires" | Public intent only. Same organization: coordinate with it, don't compete |
| **currentwildfires.com, morethanjustparks.com, firerisk.ai** | Public, homeowners | Yes, programmatic, with Place/NewsArticle/FAQ markup | Rank for "[fire] map / acres / containment" | Nothing for professionals; firerisk.ai shows quality bugs ("Sinlahekin Fire Fire") |
| **ftp.wildfire.gov** | Pros | Folders and PDFs only | .gov; raw PDFs and "Index of /public/incident_specific_maps/…" listings rank for IAP, IR and map queries | Filenames as titles, no dates or context. **This is the result Responder Brief should replace.** |
| **NIFC / NASA FIRMS** | Pros, scientists | No | .gov; IMSR PDFs rank for fire names | JavaScript maps; PDFs only |
| **Pyrecast / Pyregence** | Utilities, FBANs | **No:** a client-only app | The forecast source | No per-fire forecast ranks anywhere for "wildfire spread forecast" |
| **IGNIS (Bridger Aerospace)** | Crews | No (app stores only) | Closest crew competitor: GeoPDFs, offline, mesh networking | No web presence for search |
| **Topo Fire, Avenza, CalTopo** | Crews | No | App-store listings; CalTopo has a good "wildland fire information" guide | Avenza is now paywalled for GeoPDF imports (2026 report) |
| **FireWhat, FireMappers** | (formerly crews) | — | — | **Gone:** firewhat.com now serves casino spam, and FireMappers is a bare ArcGIS page. Their former audience has nowhere to land. |
| **Technosylva, Intterra, Pano, Overstory, Genasys, Perimeter** | Agencies, utilities | No | Enterprise brand and partner pages | Rank only for their own brand names |
| **First Street, Redfin, Zillow, Verisk FireLine** | Real estate, insurance | No (address risk scores) | Dominate "wildfire risk by address" | Static risk scores, not live incidents |

### 4.2 Where professional searches land today

These professional queries currently land on poor results. The weak results are the opportunity:

| Query | What ranks now |
|---|---|
| "Park Fire IAP map" | InciWeb gallery pages only |
| "Big Grass Fire map", "Rowe Creek Complex IAP/IR" | Raw FTP directory listings ("Index of /public/incident_specific_maps/…") |
| "incident action plan wildfire IAP download" | Raw PDFs titled by filename ("8.25 Spring Creek IAP Final.pdf") |
| "wildfire spread forecast map" | NPR, NWS outlooks, USGS WFSP, Windy; **no per-fire forecast** |
| "best apps for wildland firefighters" | A 2016 cheat sheet listing dead apps; app-store pages |
| "avenza alternative free", "geopdf viewer" | Forum threads and blog posts |
| "how to get IAP from ftp" | Old GACC PDFs from 2008–2014 |
| "escape routes wildland fire", "fuel model 9" | Research papers; static early-2000s GACC pages |

Timely change: **since June 2026, full IAPs under `incident_specific_data` need a FAMAuth login (PIV card or Login.gov), while `incident_specific_maps` stays public.** Crews will search for a way round that friction. Responder Brief's pages should promise "IAP maps", which is accurate, and a guide explaining the change has almost no competition.

### 4.3 Keyword clusters

Volumes: **V** = Semrush US monthly estimate (verified); otherwise relative estimates from autocomplete depth and search-results makeup.

| Cluster | Examples | Demand | Difficulty | Fit | Page that targets it |
|---|---|---|---|---|---|
| Per-incident, public | "[fire] fire", "[fire] fire map", "[fire] evacuation map" | Very high, spiky ("aspen acres fire" 60.5k V; "spokane fires" 90.5k V) | Very hard (Watch Duty, InciWeb, CAL FIRE, TV, Newsweek, Google's own fire box) | Partial | Not targeted; fire pages link to official evacuation sources |
| **Per-incident, professional** | "[fire] IAP map", "[fire] ops/briefing map", "[fire] IR map", "[fire] progression map", "which way is [fire] moving", "[fire] spread map", "[fire] perimeter shapefile", "structures destroyed in [fire]" | Low per fire (tens to hundreds a month) × hundreds of fires; progression maps searched for years | **Low–Medium** | **Strong** | 2.1 fire pages, 2.2 map libraries |
| FTP and IAP access | "nifc ftp", "ftp.wildfire.gov", "famauth", "iap fire map", "nirops", "infrared fire map" | Low–Medium ("inciweb" 18.1k V, "nifc" 5.4k V as adjacent navigation) | Low | Strong | 3.3 guide #1, 2.2 |
| Crew apps and tools | "best apps for wildland firefighters", "avenza alternative free", "geopdf viewer", "caltopo fire layer", "watch duty alternative", "safety zone calculator app" | Low–Medium ("avenza" 1.6k V) | Low–Medium | Strong | 3.1 feature pages, 3.3 guide #2 |
| Spread modeling | "elmfire", "fire spread model", "wildfire forecast map", "rate of spread chains per hour" | Low–Medium | Medium | Strong | 3.1, 3.3, per-fire forecast sections |
| Fire weather | "hrrr smoke map", "red flag warning map", "haines index today" | High for smoke and red flag; Low–Medium for HRRR, Haines, ERC | Hard (NWS, AirNow) / Medium (HRRR) | Partial | 3.3 explainers only; not red-flag head terms |
| Professional reference | "anderson 13 fuel models", "fuel model 9", "LCES", "escape routes wildland fire", "what does percent containment mean", "nwcg map symbols", "irpg 2026" | Medium for containment and the 10/18 orders; Low otherwise | Hard for 10/18 (NWCG, Quizlet); **Low** for fuel models and escape routes | Strong when linked to a live layer | 3.3, 3.4 |
| National and area | "IMSR", "NIFC sit report", "national preparedness level", "[GACC] incidents" | Low–Medium, in season | Low–Medium (IMSR PDFs rank) | Strong | 2.3, 2.4 |
| Geographic, public | "wildfire map" (301k V), "fires near me" (74k V), "oregon fire map" (27.1k V), "colorado fires" (40.5k V) | Very high | Head terms very hard; state terms winnable (Frontline, Wildfire Explorer, WFCA rank #1) | Strong on data, weak on difference | Leave to Wildfire Explorer (2.6 optional) |
| Utilities | "psps map", "wildfire situational awareness for utilities" | High but navigational to utilities / Low | Hard / vendor results | Weak / Partial | `/for/utilities` landing page only |
| Real estate and insurance | "wildfire risk by address", "fire hazard severity zone map" | High | Hard (First Street, CAL FIRE, Redfin) | Weak (static risk) | Not targeted; 5.2 history lookup and structure exposure instead |

Seasonality is steep: October traffic fell 24–43% from September across Watch Duty, wildfire.gov and wfca.com, and Wildfire Explorer fell ~40× from July to November.

### 4.4 Benchmark: Wildfire Explorer (fires.cornea.is)

| Metric (June–early December 2026) | Value |
|---|---|
| Organic search sessions | ~755,000 (Google ~96%, Bing ~2%) |
| Share by page type | `/state/*` **80%** (606k) · `/fire/*` **19%** (143k) · home 1% |
| Top landing pages | `/state/colorado` 198k · `/state/minnesota` 179k · `/state/utah` 78k · top fire page 17k |
| Seasonality | Jul 467k → Aug 85k → Sep 34k → Oct 18k → Nov 11k |
| AI-assistant referrals | ~5,200 sessions (ChatGPT, Gemini, Copilot, Claude, Perplexity) |
| Notable professional referrers | `sizeup.firstduesizeup.com` (fire-department software), `experience.arcgis.com`, Microsoft Teams |
| How it's built | Astro, server-rendered; unique titles (`Colorado Fires Map \| Wildfire Explorer`, `Wild River Fire (November 2026) Map \| Coos, New Hampshire \| Wildfire Explorer`); canonical; BreadcrumbList + WebPage JSON-LD; `robots.txt` → sitemap index; a daily AI "Wildfire Report" per state |

Lessons:
- **A new domain can rank fast for fire queries.** Wildfire Explorer's first sessions were 12 June 2026, and it had 467k organic sessions by July. Every new fire is a fresh results page where Google favors new, specific, current content, so domain age matters less than usual.
- **State pages ("[state] fire map") are the volume, but that is Wildfire Explorer's territory and public intent.** Responder Brief should take the professional slice and link with Wildfire Explorer rather than compete with it.

### 4.5 What this means

1. **Public per-fire search is crowded.** At least five server-rendered aggregators plus Watch Duty's authority compete for it. **Professional per-fire search is effectively unserved:** raw FTP listings and PDFs rank because nothing better exists.
2. **Nobody indexes spread forecasts.** Pyrecast is a client-only app, so per-fire forecast summaries would be unique content.
3. **The crew-app space has gaps in search.** FireWhat is gone, IGNIS and Topo Fire exist only in app stores, and Avenza's paywall pushes users to look for alternatives.
4. **Structured data is a cheap edge.** No government site uses it.
5. **Watch Duty is the benchmark for authority, not for SEO technique.** Its links come from press, awards and county "recommended apps" pages. Responder Brief can copy that last tactic (project 4.2).

---

## 5. Strategy

**Positioning:** "The responder's briefing for every fire": the maps the IMT posted, the IR from last night's flight, the spread forecast and the sit-report numbers, on one page that works offline.

**Keyword focus, by priority:**
1. **Per-incident, professional intent** (spiky, seasonal, highest value): `[fire] IAP map`, `[fire] operations map`, `[fire] IR map` / `heat perimeter`, `[fire] spread forecast` / `which way is [fire] moving`, `[fire] progression map`, `[fire] briefing map`, `[fire] perimeter shapefile`. Long tail across hundreds of fires a season; weak, messy results pages (FTP listings, PDFs, InciWeb sub-pages).
2. **Professional reference and tools** (evergreen, lower volume, high conversion): IMSR / national sit report / preparedness level, GACC (Geographic Area Coordination Center) incident lists, NWCG map symbols, IR product types, ELMFIRE/time of arrival, HRRR smoke, escape routes and safety zones, GeoPDF on phone / Avenza alternative, offline maps for deployment, wildland firefighter apps.
3. **Secondary audiences** (later, tied to the paid product): wildfire monitoring for utilities, wildfire history at an address, structure exposure.
4. **Brand:** `responder brief`, `responderbrief`, `incibrief`.

**Explicitly not targeting:** `[state] fire map`, `fires near me`, `[fire] fire` (news intent); `[fire] evacuation map`, `psps map`, `red flag warning` (official sources should answer these, so fire pages link to them); `wildfire risk by address` (static risk scores, which the app doesn't model). Leave public intent to Wildfire Explorer and InciWeb, and earn the professional click with links from those pages.

**Brand: "Responder Brief" on incibrief.com (decided).**
- **No product competes for the name.** A search for "Responder Brief" today returns generic material: ArcGIS "Responder" help pages, legal "brief of respondent" pages, and NIFC/NWCG briefing documents for "Responder Brief wildfire". That's because the site has no authority yet, and consistent branding fixes it. (An earlier draft said the name "would compete with NWCG briefing documents for good". That overstated a single search result.)
- **Use it consistently:** every title suffix, `og:site_name`, the manifest `name`, the home `<h1>`, the About page and the Organization JSON-LD (`name` "Responder Brief", `url` `https://incibrief.com`, `alternateName` "Incibrief").
- **responderbrief.com** 301-redirects every path to the same path on incibrief.com. People who hear the name and type it land in the right place, and any links to it pass their value on (project 1.7).
- **Domain:** incibrief.com stays canonical. If you ever want the domain to match the name, switch before Phase 1 ships: nothing is indexed yet, and a move after indexing costs weeks of rankings.
- **Optional, once the integration is public:** "Responder Brief by Wildfire Explorer" on the About page, and `parentOrganization`/`brand` in structured data, ties the two products together for credibility.
- Keep "Responder Debrief" as the internal repo name only.

---

## 6. Projects

### 6.0 At a glance

| ID | Project | Size | Impact | Phase |
|---|---|---|---|---|
| 0.1 | Google Search Console + Bing Webmaster Tools | S | Critical (measurement) | 0 |
| 0.2 | Working analytics baseline and SEO dashboard | S | High | 0 |
| 0.3 | Consolidate the brand on "Responder Brief"; redirect responderbrief.com | S | Medium | 0 |
| 0.4 | Agree the keyword split and links with Wildfire Explorer (fires.cornea.is) | S | Very high (unlocks 4.1) | 0 |
| 0.5 | Choose the shared Firebase project now, before more accounts exist | S | High (avoids a bigger migration) | 0 |
| 1.0 | Split the repo: app private, data jobs public | S–M | High (privacy at ~$0) | 1 |
| 1.1 | Move hosting to Cloudflare (Pages + Workers) | M | **Critical** | 1 |
| 1.2 | Server-rendered fire pages at the edge (200 status, unique head, HTML content) | L | **Critical** | 1 |
| 1.3 | Crawlable `<a href>` links everywhere | S | **Critical** | 1 |
| 1.4 | `robots.txt`, sitemaps, IndexNow | S | High | 1 |
| 1.5 | Index policy for prescribed burns and thin records | S | High | 1 |
| 1.6 | Update head tags on client-side navigation | S | Medium | 1 |
| 1.7 | URL hygiene: redirects, canonicals, noindex for utility routes | S | Medium | 1 |
| 1.8 | Structured data (JSON-LD) | S | Medium | 1 |
| 1.9 | Per-fire link-preview images | M | Medium | 1 |
| 1.10 | Performance budget for landing routes (code splitting) | M | Medium | 1 |
| 1.11 | Reliable data refresh (data jobs triggered on time) | S | High | 1 |
| 2.1 | Fire pages as professional briefings, kept as archives after the fire | M | **Very high** | 2 |
| 2.2 | Incident-map library pages, with PDFs canonicalized to them | M | High | 2 |
| 2.3 | National daily brief (sit report) | M | High (in season) | 2 |
| 2.4 | GACC hubs | M | Medium–High | 2 |
| 2.5 | Internal linking graph | S | Medium | 2 |
| 2.6 | State pages (only by agreement with Wildfire Explorer) | M | Low–Medium | 2 |
| 3.1 | Feature landing pages (8–10) | M | High | 3 |
| 3.2 | Audience pages (crews, IMT, dispatch, utilities, real estate, insurance) | M | Medium | 3 |
| 3.3 | Professional reference guides, reviewed by a fire professional | L + ongoing | Medium–High | 3 |
| 3.4 | Glossary that links into the app | M | Medium | 3 |
| 3.5 | Season data pieces | M each | Medium | 3 |
| 3.6 | Trust pages (About, Methodology, Sources, Changelog) | S | Medium | 3 |
| 4.1 | Contextual links from fires.cornea.is | S | **Very high** | 4 |
| 4.2 | Data-partner and integration listings | S each | Medium–High | 4 |
| 4.3 | Community presence (forums, Reddit, crew groups) | M ongoing | High | 4 |
| 4.4 | Trade media and podcasts | M | Medium–High | 4 |
| 4.5 | App-store listings (Android TWA, later iOS) | M / L | Medium–High | 4 |
| 4.6 | Training courses and academia | M | Medium | 4 |
| 4.7 | Embeddable fire widget | M | Medium–High | 4 |
| 4.8 | In-season digital PR | S per fire | High at peak | 4 |
| 4.9 | Directories and comparison sites | S | Low–Medium | 4 |
| 5.1 | Watch an area + alerts | L | High (conversion) | 5 |
| 5.2 | Wildfire history lookup by address | L | Medium–High | 5 |
| 5.3 | Utility layer and page (transmission lines vs forecast) | L | Medium | 5 |
| 5.4 | Structure exposure section per fire | S | Medium | 5 |
| 5.5 | Shared sign-in and billing with Wildfire Explorer (~April 2027) | L | High (paid conversion) | 5 |
| 6.1 | Contextual sign-up prompts on landing pages | S | High (conversion) | 6 |
| 6.2 | KPI reviews (monthly off-season, weekly in season) | S | High | 6 |

### Phase 0 — Measure and decide (week 1)

**0.1 Google Search Console + Bing Webmaster Tools** · S · Critical for measurement
Verify the domain property by DNS TXT record and submit sitemaps once 1.4 ships. Bing matters more than its search share suggests, because several AI assistants draw on its index. Before Phase 1 ships, use URL Inspection to record how Google sees `/` and a fire page today.

**0.2 Working analytics baseline** · S · High
Find out which PostHog project the production key writes to (A11), and confirm events arrive. Build one dashboard: organic sessions by page family (fire, maps, hub, guide, feature), landing page → sign-up conversion, web vitals by route, plus GSC clicks and impressions by page family (exported or via the Search Console API).

**0.3 Consolidate the brand on "Responder Brief"** · S · Medium
- Change every place that uses "Incibrief" as a product name: the manifest `name`/`short_name`, the release-notes text ("Incibrief links…") and any UI copy. The title template, `og:site_name` and home `<h1>` already say "Responder Brief".
- Add Organization JSON-LD (`name` "Responder Brief", alternate name "Incibrief", `url` https://incibrief.com, `sameAs` social and app-store profiles).
- Claim matching social handles where available.
- Point responderbrief.com and www.responderbrief.com at Cloudflare with a path-preserving 301 to incibrief.com (a free redirect rule; part of 1.7). Never serve the same pages on both domains.
- Keep "Responder Debrief" only as the repo name.

**0.4 Agree the split with Wildfire Explorer (fires.cornea.is)** · S (a conversation) · Very high
Confirmed as a sister product. Agree that Wildfire Explorer owns public intent (`[state] fire map`, `fires near me`, `[fire] fire`) and checkout, that Responder Brief owns professional intent, and that the sites link to each other contextually (4.1). Same fire API, same organization: without this agreement the two sites end up competing with each other.

**0.5 Choose the shared Firebase project now** · S (a decision, plus a short migration) · High
- **Why now:** sign-in and Firestore security rules work only within one Firebase project. Responder Brief has its own (`responder-brief`), and Wildfire Explorer appears to run on a separate one. Sharing sign-in in April (5.5) needs one project, and Responder Brief accounts launched only on 6 December 2026, so moving them now is small. Every sign-up makes it bigger.
- **Recommendation:** Wildfire Explorer's project becomes the shared home, since it's where people pay. Move Responder Brief's accounts with Firebase's export/import (user IDs are kept), along with their `users/{uid}` settings and GPS Insight connections.
- **Then configure it once, for the new hosting (1.1):**
  - authorized domains: incibrief.com (a redirect-only domain like responderbrief.com doesn't need adding);
  - the OAuth redirect URI `https://incibrief.com/__/auth/handler`;
  - One Tap's JavaScript origins.
- **Brand on Google's sign-in screen:** the shared project's app name appears there, so pick a name that suits both products.
- **Privacy policy and terms:** both sites need updating to say accounts are shared.

### Phase 1 — Make the site indexable (weeks 1–4)

**1.0 Split the repo: app private, data jobs public** · S–M · High (privacy at about $0)
- **Why:** public repos get GitHub Actions minutes free; private repos pay. The data jobs used about 18,500 billable minutes in the last 30 days, about $100 a month if private. They only process public data, and their code is already public, so they stay public. The app (frontend, Cloudflare Workers, Firebase config, later billing code, and docs like this plan) goes private.
- **How:**
  1. **Create a new public data-jobs repo** from this one, keeping only the pipeline's history (e.g. `git filter-repo`):
     - `worker/`;
     - the pipeline workflows: `catalogs.yml`, `mirror.yml`, `routing.yml`, `tile.yml`, `trails.yml`, `maint.yml`;
     - the pipeline docs: `spec-backend`, `spec-frames`, `spec-hrrr`, `spec-archives`, `trails-routing/`.

     None of these workflows uses `frontend/`, so the split is clean. Re-create the Actions secrets (`B2_KEY_ID`, `B2_APP_KEY`) and variables (`B2_S3_ENDPOINT`, `FRAME_BUDGET`, `PRIORITY_FIRES`) there. Run each workflow once with `dry_run`, then disable those workflows in this repo.
  2. **Make this repo private** rather than creating a new private one. Its whole history goes private with it, including the app code and this plan, which are public today.
  3. **Keep the site up through the switch.** On GitHub Free, Pages stops serving a site once its repo is private. Either finish the Cloudflare move (1.1) first, or pay for GitHub Pro ($4 a month) for the overlap and cancel it after the move. Pro is the faster route to privacy.
  4. **Protect the data contract.** The app reads the data-jobs repo's B2 catalogs, so keep the `schema_version` fields, bump them on breaking changes, and add a small check in the app repo's CI that fetches the live catalogs and validates them.
- **Cost after the split:** Cloudflare $0 (free plan) or $5 a month (Workers Paid); GitHub $0; Backblaze unchanged. Cloudflare delivery also makes B2 downloads free.

**1.1 Move hosting to Cloudflare (Pages + Workers)** · M · **Critical**
- *Why:* real HTTP status codes (200/301/404/410), redirects, response headers (`X-Robots-Tag`, caching, a real CSP), and edge code for server-rendered HTML, all on a free tier. Bonus: Backblaze B2 → Cloudflare egress is free (Bandwidth Alliance), so data and PDFs can be served under `incibrief.com/…` paths (needed for 2.2).
- *Deploys from the private app repo:* through Cloudflare's GitHub integration, or a `wrangler deploy` step in the app repo's Actions (about 1–2 minutes per deploy, well inside the 2,000 free private minutes). The Worker also hosts the server-side pieces that GitHub Pages couldn't: sitemaps, PDF proxying (2.2), and later the sign-in handoff and paid-feature checks (5.5).
- *Watch-outs:* the Firebase Auth helper pages under `/__/auth/*` rely on `/x` being served from `x.html`. Cloudflare Pages does the same, but test Google sign-in, One Tap and redirect sign-in in Safari. Check the service worker scope. Cut DNS over with a low TTL and keep GitHub Pages deployable as a rollback for two weeks.
- *Alternatives:* Netlify is equivalent. Vercel's free Hobby tier is limited to non-commercial use, which conflicts with the paid-product goal. Staying on GitHub Pages and prerendering HTML hourly fixes the 200s, but can't do 301/410, headers or fresh HTML between builds. Not recommended.

**1.2 Server-rendered fire pages at the edge** · L · **Critical**
- A Worker answers `/fire/{slug}`. It resolves the slug against the fires index (cached about 5 minutes at the edge), fetches fire detail plus the catalog entries, and uses `HTMLRewriter` to inject into the SPA's `index.html`:
  - a unique `<title>`, description, canonical, Open Graph and Twitter tags, and JSON-LD;
  - a server-rendered briefing block inside `#root`: `<h1>`, key stats, AI summary, incident-map list and links (content in 2.1). React mounts as it does today and replaces the block.
- Status codes: 200 for known fires (active **or** archived); 301 from GUID URLs and old slug forms to the canonical slug; 404 for unknown slugs. HTML is edge-cached 5–10 minutes with stale-while-revalidate.
- This also fixes visibility for Bing and AI crawlers that don't run JavaScript.
- *Why not rewrite in a server-rendering framework now:* injection keeps one app and ships in weeks. Content pages (Phase 3) can use Astro, the same stack as Wildfire Explorer.

**1.3 Crawlable links everywhere** · S · **Critical**
Make directory rows real `<a href="/fire/{slug}">` links (keep the click handler for in-app navigation). The server-rendered home lists active fires as links. Fire pages link to nearby fires, their GACC hub and the national brief. Add a footer with hubs and guides, and breadcrumbs.

**1.4 `robots.txt`, sitemaps, IndexNow** · S · High
- The Worker generates a sitemap index: active fires, archived fires, hubs, and static and content pages. A fire's `lastmod` also moves when the mirror job (scheduled hourly; see 1.11) picks up new incident maps or IR. The first IAP maps appear when a team takes over, which is exactly when professional searches start, so the page should be recrawled within hours.
- Ping IndexNow (Bing, Yandex, Naver, Seznam) for new and changed fire URLs, either from the catalogs job or from the cron Worker in 1.11, which keeps the SEO logic in the private repo. Google doesn't use IndexNow, so it relies on the sitemap `lastmod`.
- `robots.txt` allows everything except utility routes and points to the sitemap index.

**1.5 Index policy for thin records** · S · High
Index wildfires. Index prescribed burns only if they have acreage of about 100 or more, or incident maps, a perimeter or a forecast. Everything else gets `noindex, follow` and stays out of the sitemaps. Keep archived wildfire pages indexed. Revisit the thresholds after about 8 weeks of GSC data. This protects sitewide quality signals from roughly 300 near-empty pile-burn pages.

**1.6 Head tags on client-side navigation** · S · Medium
Update the title, description and canonical when the SPA route changes. This helps browser tabs, bookmarks, shares and Google's renderer.

**1.7 URL hygiene** · S · Medium
- 301 the duplicates (`/release-notes`, `/privacy-policy`, `/terms-of-use`, trailing slashes).
- 301 `responderbrief.com/*` and `www.responderbrief.com/*` to the same path on `incibrief.com`.
- Canonical URLs drop share-state query strings.
- `noindex` on `/s` (QR share landing), `/account` and `/health`.

**1.8 Structured data** · S · Medium
- Home: `Organization` and `WebSite`.
- Fire pages: `WebPage` + `BreadcrumbList` + `Place` (geo coordinates), with `dateModified`.
- Feature pages: `SoftwareApplication` (`WebApplication`, price 0).
- Incident-map archive: `Dataset`, which makes it eligible for Google Dataset Search (researchers, agencies).
- Do **not** mark fires up as `Event` or `SpecialAnnouncement`. That misuses the types and risks a manual action.

**1.9 Per-fire link-preview images** · M · Medium
A 1200×630 card: perimeter on the basemap, name, acres, containment, and "IAP · IR · Forecast" badges for what exists. Render hourly in the worker (it already renders frames to B2) or on demand in the Worker. This raises click-through when links are shared in crew group chats, Slack and Teams (Wildfire Explorer sees Teams as a referrer).

**1.10 Performance budget for landing routes** · M · Medium
Lazy-load PDF.js, zxing (QR scanning), geotiff, Firebase and the routing worker. Put the server-rendered briefing text above the map so LCP is text, not the map canvas. Targets: LCP < 2.5 s and INP (Interaction to Next Paint) < 200 ms on mobile, at the 75th percentile. Monitor with PostHog web vitals.

**1.11 Reliable data refresh** · S · High
- **Problem:** the catalog and mirror jobs are scheduled hourly, but over the last 30 days they ran about 85 times each, roughly every 6–14 hours. GitHub drops scheduled runs under load. Fire pages, sitemap `lastmod` dates and "updated" lines in titles are only as fresh as these jobs, and per-fire searches peak in the first hours of an incident.
- **Fix:** a Cloudflare Cron Trigger (free) in the app's Cloudflare account calls GitHub's `workflow_dispatch` API for the catalogs and mirror workflows on time. Keep the cron schedules as a fallback; the existing shared concurrency group prevents overlapping writes.
- The Worker needs a fine-grained GitHub token with Actions write access to the data-jobs repo only, stored as a Worker secret.

### Phase 2 — Programmatic page families (weeks 3–10)

**2.1 Fire pages as professional briefings, kept as archives** · M (on top of 1.2) · **Very high**, the main traffic engine
- **Title** (list only what exists): `Hagen Fire (OR): IAP Maps, IR, Progression & Spread Forecast | Responder Brief`. Google shows about 60 characters, so when a title runs long drop the brand suffix first, then the lowest-value term. Say "IAP maps", not "IAP": since June 2026 the full IAP documents on the federal FTP need a FAMAuth login, and only the maps are public. Promising "IAP" would mislead.
- **Description** generated from facts: acres, containment, county, latest map date, latest IR date.
- **Sections:**
  - status strip: acres, containment, personnel, crews, engines and helicopters, and cost, from the IMSR;
  - dated AI summary;
  - latest incident map of each type, with dates, linking to the library (2.2);
  - latest IR flight;
  - spread forecast: latest run, percentiles, and a plain-language answer to "which way is it moving and how fast" (people search exactly that: "which way is the hawk fire moving", "how fast is hawk fire spreading");
  - HRRR weather outlook;
  - perimeter history table (date, acres), i.e. a **progression map**: "[fire] progression map" keeps being searched for years after a fire, and still autocompletes for 2018's Camp Fire;
  - perimeter download (KMZ / GeoJSON / shapefile) for GIS staff and analysts, who search "[fire] perimeter shapefile";
  - cause, fuel, complexity and behavior; land ownership; structure exposure (5.4);
  - nearby towns and fires; official links (InciWeb, the agency);
  - a short Q&A ("Where are the Hagen Fire IAP maps?", "When was the last IR flight?"). Use it as content only; Google now limits FAQ rich results to government and health sites.
- **Archive:** when a fire goes out, its page stays up (200) with "Contained {date}" and the full map archive. These pages keep serving evergreen searches: progression maps, after-action reviews, research, real estate. Responder Brief already holds 72 such archives with 2,398 maps.

**2.2 Incident-map library pages** · M · High
- `/fire/{slug}/maps` lists every PDF by type and date: thumbnail, page count, georeferenced yes or no, "open on map", and download.
- Title: `Hagen Fire IAP Maps, Ops & IR Maps (77 maps, updated Nov 23) | Responder Brief`.
- The current competition for these queries is InciWeb gallery pages and raw FTP "Index of /public/incident_specific_maps/…" directory listings, which a clean, dated page should beat.
- Serve PDFs from `incibrief.com/…` paths (a Worker proxy over B2, cached) with an HTTP header `Link: <https://incibrief.com/fire/{slug}/maps>; rel="canonical"`. Search credit then goes to the HTML page, not to B2 or FTP copies.
- Credit the IMT and link the NWCG FTP source on every page.

**2.3 National daily brief** (`/sitrep`) · M · High in season
- Content: national preparedness level, totals, new large fires, top incidents by personnel, resource changes from the IMSR (already parsed into `imsr.json`), red-flag counts, and a dated AI paragraph.
- Daily archive pages (`/sitrep/2027-07-15`).
- Targets "NIFC sit report", "IMSR today", "national preparedness level" and "wildfire situation report". Fresh every day and linked from home.

**2.4 GACC hubs** (`/gacc/northwest`, `/gacc/northern-california`, … 10 areas) · M · Medium–High
Each hub lists active incidents with maps and forecast badges, the area's preparedness level, and links to that GACC's Predictive Services. Dispatch-center sub-hubs can come later (the fire API has `dispatch_center`). This is professional taxonomy with little competition, and it doesn't overlap Wildfire Explorer's state pages.

**2.5 Internal linking graph** · S · Medium
Link fire ↔ GACC ↔ national. Add "nearby incidents" and earlier fires in the same area. Link guides from the relevant sections (the IR section → "How to read NIROPS IR products").

**2.6 State pages** · M · Low–Medium
Build only by agreement with Wildfire Explorer. If built, make them professional ("Oregon wildfire incident maps & IAPs") and link to Wildfire Explorer's public state map. Default: skip.

### Phase 3 — Product and content pages (weeks 4–16, then ongoing)

Build these as static pages in the same Cloudflare project (Astro or plain prerendered HTML) under `/features`, `/for` and `/guides`.

**3.1 Feature landing pages (8–10)** · M total (S each) · High (they convert, rank for tool queries and earn partner links)
- Topics:
  - incident maps and IAPs on one map;
  - spread forecasts (ELMFIRE);
  - fire weather and smoke (HRRR);
  - offline maps for deployments;
  - your own GeoPDFs: a **free Avenza alternative for fire maps**. Build this page first: a 2026 report says Avenza now needs a paid plan to import GeoPDFs, and crews have used Avenza for incident maps for over a decade. "avenza alternative free" and "geopdf viewer" have weak, forum-only results;
  - walk-out and escape-route planning (LANDFIRE fuels, Sullivan 2020 travel rates);
  - QR sharing with no signal;
  - Draw with NWCG symbols;
  - GPS Insight fleet tracking;
  - trails and land status.
- Each page has a short screen recording, screenshots, data sources, a Q&A and a sign-up prompt.

**3.2 Audience pages** · M total · Medium
`/for/crews`, `/for/imt`, `/for/dispatch`, `/for/utilities`, `/for/real-estate`, `/for/insurance`, `/for/emergency-managers`. Each covers what that role gets, the relevant features and data, and a sign-up or contact prompt (the paid tier later).

**3.3 Professional reference guides** · L to start, then about one day per article · Medium–High, compounding
- Start with 12, then add about 2 a month. The first three have the weakest results and the most timely demand:
  1. **How to get IAP maps from ftp.wildfire.gov after the 2026 FAMAuth change** (the pages ranking now are 2008–2014 PDFs)
  2. **Best apps for wildland firefighters (2027)**: honest, listing competitors too (the top result today is a 2016 cheat sheet of dead apps)
  3. **What "percent containment" means and how it's calculated** (many search variants, spikes with every fire in the news)
  4. How to read an IAP map
  5. NIROPS IR products explained (heat perimeter, intense, scattered and isolated heat)
  6. ELMFIRE and time-of-arrival forecasts (with P50 vs P90 percentiles)
  7. HRRR smoke and fire-weather forecasts
  8. NWCG map symbols: a visual reference tied to the Draw tool
  9. Escape routes, safety zones, trigger points and travel rates (only research papers rank today)
  10. The Haines Index and what replaced it (NWCG dropped it, people still search "haines index today")
  11. GACCs, preparedness levels and how to read the IMSR
  12. Offline-maps checklist before a deployment
- Then a **fuel-model set**: one page per Anderson 13 model plus the Scott & Burgan 40, each linked to the LANDFIRE fuels layer. The current results are static early-2000s GACC pages.
- Claude drafts; **a working fire professional reviews and bylines each guide.** This is E-E-A-T (experience, expertise, authoritativeness, trust): Google's quality raters weigh it heavily for safety topics, and it is also what earns agency credibility. Unreviewed AI articles at scale risk Google's "scaled content abuse" policy.

**3.4 Glossary** · M · Medium
100–200 terms, each linking to where it appears in the app (e.g. "heat perimeter" → the IR legend). The NWCG glossary already ranks, so compete with visuals and context, not definitions alone.

**3.5 Season data pieces** · M each · Medium (earns links)
For example "The 2026 fire season in incident maps: N maps, M IR flights, largest fires", built from Responder Brief's own catalogs. Monthly in season. Linkable for press, agencies and researchers.

**3.6 Trust pages** · S · Medium
About (who builds it, why, contact), Methodology and data sources (expand `/sources` and make it indexable), an indexable changelog, and an accuracy and disclaimer page. These support E-E-A-T and credibility with agencies.

### Phase 4 — Authority and distribution (from week 2, ongoing)

**4.1 Contextual links from Wildfire Explorer (fires.cornea.is)** · S · **Very high**
- **Timing:** planned with the integration in about April 2027. If the links can ship earlier, every extra month of link authority before the June season helps.
- **How the links work:** they're plain, crawlable `<a href>` links to Responder Brief's normal page URLs. The sign-in handoff (5.5) is added only when a signed-in user clicks, so search engines never see sign-in codes.
- **What to link:** each Wildfire Explorer fire page links to the matching Responder Brief page ("Incident maps, IR & spread forecast for responders →"), and state pages link to GACC hubs. Use natural, varied anchor text, not a sitewide footer. This is the strongest authority and referral source available (a site with ~1M organic sessions a year in the same niche).

**4.2 Data-partner, integration and "recommended tools" listings** · S each · Medium–High
- Data and integration partners: Pyrecast/Pyregence (the consortium's downstream-users list, or a "built with" page), the GPS Insight partner or marketplace listing (a link plus a fleet and utility audience), OpenFreeMap, LANDFIRE and USGS user galleries, Geofabrik.
- "Recommended apps and resources" pages on county fire and OES sites, GACC and dispatch-center link pages, and agency crew-resource pages. Watch Duty earns many of its .gov links this way.

**4.3 Community presence** · M ongoing · High
r/wildlandfire, the wildlandfire.com forum, wildland Facebook groups, crew supervisors. Post useful things ("every IAP for the X Fire, offline, one link") rather than ads. This builds real users, brand searches and natural links.

**4.4 Trade media and podcasts** · M · Medium–High
Wildfire Today, Fire Aviation, IAWF's *Wildfire* magazine, FireRescue1, and crew-focused podcasts. Angle: a free tool that puts IMT maps and forecasts offline in your pocket.

**4.5 App-store listings** · M (Android) / L (iOS) · Medium–High
Package the existing PWA for Google Play as a TWA (Trusted Web Activity), with iOS later. Store listings rank for "wildland fire app" and bring brand searches and reviews.

**4.6 Training courses and academia** · M · Medium
Offer classroom use to NWCG fire-behavior course cadres (S-190, S-290, S-390), university fire-science programs and academies. Brings .edu and .gov links and credibility with agencies.

**4.7 Embeddable fire widget** (`/embed/fire/{slug}`) · M · Medium–High
For news sites, county OES (Office of Emergency Services) pages and utilities, with an attribution link. Earns links at scale during the season.

**4.8 In-season digital PR** · S per fire · High at peak
During large fires, offer journalists IR and progression visuals with attribution.

**4.9 Directories and comparison sites** · S · Low–Medium
Product Hunt; AlternativeTo (as an alternative to Avenza, CalTopo, IGNIS, Topo Fire, Watch Duty and the defunct FireWhat); later G2, Capterra and GovTech directories for the paid tier.

### Phase 5 — Secondary audiences (product-led SEO)

**5.1 Watch an area + alerts** · L · High (conversion)
Save a fire or draw an area, and get an email or push notification when the perimeter, IR or forecast changes. This is the sign-up engine and the seed of the paid tier; utilities and real estate both want it. It helps SEO indirectly through return visits and brand searches.

**5.2 Wildfire history lookup by address** · L · Medium–High
"Has this place burned before?": historic NIFC perimeters by address (`frontend/src/api/nifcHistory.ts` already exists), as a tool page. Serves due-diligence intent from real estate and insurance. Don't generate thin per-city pages from it.

**5.3 Utility layer and page** · L · Medium
Public transmission lines (HIFLD, Homeland Infrastructure Foundation-Level Data) plus "lines inside the forecast time of arrival", with the `/for/utilities` page. Supports the paid tier.

**5.4 Structure exposure section per fire** · S (part of 2.1) · Medium
The data already exists. Serves "structures threatened [fire]" queries and insurers.

**5.5 Shared sign-in and billing with Wildfire Explorer** (~April 2027) · L · High (paid conversion)
- **Flow:** users pay on Wildfire Explorer (Stripe Checkout) → Stripe notifies Wildfire Explorer's server → the server marks the account as paid on the user's Firebase login record or in a Firestore document. Firebase's Stripe extension does this out of the box. Responder Brief reads the paid status from the user's login and refreshes it straight after checkout, so it shows up immediately rather than within the hour.
- **Signed in on arrival:** both sites use the shared Firebase project (0.5), but fires.cornea.is and incibrief.com are different domains, and each keeps its own sign-in session. Two ways to carry it over:
  - **Version 1 (cheap):** both sites use the same Google sign-in client, and Responder Brief turns on Google One Tap's automatic sign-in. Google users then usually arrive signed in with no click. Email-link users sign in once.
  - **Version 2 (everyone):** when a signed-in user clicks over, Wildfire Explorer adds a one-time code to the link that expires within a minute. Responder Brief's Worker swaps it for a Firebase sign-in token, the page signs in with it and removes the code from the address bar. Never put tokens themselves in URLs, because URLs leak into history, logs and analytics.
- **SEO rules:**
  - Pages meant to rank (fire briefings, map libraries, hubs, guides) stay public. Charge for tools instead: alerts (5.1), offline downloads, fleet tracking and advanced layers.
  - Paid checks happen in the Worker. Today all data is public on B2, so hiding a button alone doesn't protect anything.
  - Pages carrying a sign-in code are `noindex`, and their canonical points to the clean URL.
- **Analytics:** both sites identify signed-in users by the same Firebase user ID in PostHog, so the funnel from paying on Wildfire Explorer to using Responder Brief can be measured.

### Phase 6 — Conversion and measurement (continuous)

**6.1 Contextual sign-up prompts** · S · High
Ask at the moment of value: save this fire, download it for offline use, get alerts. Organic visitors are anonymous until then.

**6.2 KPI reviews** · S · High
Monthly off-season and weekly in season. Track indexed pages by family, GSC clicks and impressions, rankings for the target keywords, organic sign-ups, brand searches and referring domains.

---

## 7. Roadmap

Assumes about 60–70% of one developer's time on SEO through May, then less in season.

| When | Ship | Why then |
|---|---|---|
| **Dec – mid-Jan** | 0.1–0.5, 1.0, 1.1, 1.3, 1.4, 1.5, 1.7, 1.11 | Split the repo and choose the shared Firebase project before anything else builds on them. Unblock indexing. Off-season is the safe time to move hosting. |
| **mid-Jan – Feb** | 1.2 + 2.1 (together), 1.6, 1.8, 3.6 | Fire pages become real pages. Archived fires give Google about 70 strong pages to index straight away. |
| **Feb – Mar** | 2.2, 2.5, 3.1, 1.9, 1.10, 6.1 | Map libraries, feature pages and conversion prompts, before anyone searches in volume. |
| **Mar – Apr** | 2.3, 2.4, 3.2, first 6 guides (3.3), 4.2, 4.5 (Android), **5.5 + 4.1 (Wildfire Explorer integration and links)** | Southwest and Southern Plains seasons start. Hubs and the daily brief need weeks to be crawled and trusted. The integration lands about 2 months before the western peak. |
| **May – Jun** | remaining guides, 3.4, 4.3, 4.4, 4.6, 4.7, 5.1 | Community launch timed to the western season; alerts drive sign-ups. |
| **Jul – Oct** | 4.8 per large fire, 3.5 monthly, 2.6 if agreed, 5.2–5.4 | Run the playbook in season. Build secondary-audience features with in-season feedback. |
| **Nov – Dec 2027** | Review: prune or merge pages that don't perform, refresh guides, plan year 2 | Off-season clean-up. |

Critical path: **1.0/1.1 → 1.2/2.1 → 1.4 → 0.1 sitemap submission**, then **0.5 → 5.5 → 4.1** for the integration. Everything else can slip without blocking the rest.

---

## 8. Targets and KPIs

Confidence is low: there is no current baseline (A11) and no paid keyword data. Use these as review checkpoints, not commitments.

| Checkpoint | Target |
|---|---|
| End of Feb 2027 | GSC verified; 100% of indexable fire URLs return 200 with unique titles; sitemaps submitted; ≥ 300 pages indexed; #1 for "responder brief" and "incibrief" |
| End of May 2027 | ≥ 1,000 pages indexed; first non-brand clicks from archives, guides and feature pages; 500–2,000 organic sessions a month |
| Peak (Jul–Aug 2027) | **10,000–50,000 organic sessions a month.** Upper end assumes Phase 2 is live before June and the Wildfire Explorer links (4.1) are live by about April; without 4.1, expect the lower third. For scale: Wildfire Explorer's fire pages alone drew ~143k organic sessions over the 2026 season, for broader public intent. |
| Conversion | 1–3% of organic sessions sign up (with 6.1 and 5.1), about 100–1,500 sign-ups a month at peak |
| Authority | 30+ referring domains by the end of the season (partners, media, .edu, embeds) |

Leading indicators to watch weekly in season: indexed fire pages vs eligible; average time from fire creation to Google indexing (aim for < 24 h); impressions for `[fire] IAP` and `[fire] IR` patterns; click-through rate on fire pages (title quality); LCP p75 on `/fire/*`.

---

## 9. Risks and mitigations

| Risk | Mitigation |
|---|---|
| **Scaled AI content** (thousands of pages with AI summaries) is treated as low-value | Every indexed page carries unique data (maps, IR, forecast, IMSR numbers); thin records are `noindex` (1.5); guides are reviewed and bylined by a fire professional (3.3). |
| **Competing with fires.cornea.is** on the same data and organization | Agree the keyword split and linking first (0.4). Responder Brief titles lead with professional terms (IAP, IR, forecast), not "map". |
| **Duplicating government content** (mirrored PDFs) | HTML library pages add the index, dates, georeferencing and map view. PDFs carry `rel=canonical` to them (2.2). Credit the IMT and NWCG FTP. Keep the polite crawl behavior already in place. |
| **Operational-safety and liability perception** (evacuations, forecasts) | Keep "not operational guidance" disclaimers; link official sources on every fire page; date every AI summary and forecast. |
| **Repo split breaks the data contract** (the app reads catalogs the public repo writes) | `schema_version` fields, bumped on breaking changes; a CI check in the app repo against the live catalogs (1.0). |
| **The site goes down when the repo turns private** (GitHub Free doesn't serve Pages from private repos) | Move hosting to Cloudflare first, or pay for GitHub Pro ($4 a month) for the overlap (1.0). |
| **Shared accounts get harder to merge later** | Choose the shared Firebase project now (0.5), while Responder Brief has few accounts. |
| **Hosting move breaks sign-in or offline mode** | Staging domain first; test the Firebase redirect and One Tap, the service worker and offline downloads; low-TTL DNS cutover; GitHub Pages rollback for 2 weeks. |
| **Data-provider terms** (Pyrecast forecasts on public, indexed pages) | Confirm with Pyrecast/Pyregence that indexed pages showing their forecasts are fine, and ask for a showcase link (4.2). |
| **Seasonality**: shipping late wastes a year | Critical path done by the end of February; hubs and the daily brief by April. |
| **One developer** | Phases 1–2 are mostly code and automate themselves. Content (Phase 3) is the most cuttable part. Phase 4 is mostly short, recurring tasks. |

---

## 10. Open questions for you

1. **Paid plan packaging:** is Responder Brief part of Wildfire Explorer's paid plan, or a separate product or add-on? This decides how paid status is recorded (5.5).
2. **Shared Firebase project:** OK to make Wildfire Explorer's project the shared one and move Responder Brief's accounts into it now (0.5)?
3. **Earlier links:** can Wildfire Explorer link to Responder Brief fire pages before the April integration (4.1)?
4. **A fire-professional reviewer:** is there someone who could review and byline guides (3.3) and appear on the About page?
5. **Pyrecast:** is there an existing relationship to ask about indexed forecast pages and a showcase link?
