/**
 * /privacy and /terms — the privacy policy and terms of use. Operator:
 * Cornea, Inc. (owner's decision), modeled on Cornea's Wildfire Explorer
 * terms but written for what Responder Brief actually does. Keep the privacy
 * policy in step with the code: a new outside service, a new kind of data,
 * or an account feature (fleet tracking) means updating it and the date.
 *
 * Lazy chunk (App.tsx): legal text never weighs on the map.
 */
import type { ReactNode } from 'react';
import {
  HREF_ACCOUNT,
  HREF_DIRECTORY,
  HREF_PRIVACY,
  HREF_SOURCES,
  HREF_TERMS,
} from '../app/router';
import { DisclaimerFooter } from './DisclaimerFooter';

const LAST_UPDATED = 'December 9, 2026';
const OPERATOR = 'Cornea, Inc.';
const ADDRESS = 'PO Box 231076, New York, NY 10023';
const INFO_EMAIL = 'info@cornea.is';
const LEGAL_EMAIL = 'legal@cornea.is';

function Mail({ to }: { to: string }) {
  return <a href={`mailto:${to}`}>{to}</a>;
}

function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rd-sources">
      <div className="rd-sources-inner rd-legal">
        <header className="rd-sources-header">
          <a href={HREF_DIRECTORY} className="rd-back">
            ← All fires
          </a>
          <h1>{title}</h1>
          <p className="rd-sources-sub">Last updated {LAST_UPDATED}</p>
        </header>
        {children}
        <DisclaimerFooter />
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rd-legal-section">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export function PrivacyView() {
  return (
    <LegalPage title="Privacy policy">
      <p>
        Responder Brief (responderbrief.com, formerly Incibrief at incibrief.com) is operated by {OPERATOR}{' '}
        (&ldquo;we&rdquo;, &ldquo;us&rdquo;). This policy explains what information we
        collect when you use the website or app, how we use it, and the choices you have.
        It is part of our <a href={HREF_TERMS}>Terms of use</a>.
      </p>

      <Section title="The short version">
        <ul>
          <li>You don't need an account to use the maps, forecasts or any other fire information.</li>
          <li>We don't show ads and we don't sell your personal information.</li>
          <li>
            We collect usage analytics to see which features help and what breaks. If you're
            signed in, they are linked to your account.
          </li>
          <li>
            Downloads for offline use, maps you add, drawings and settings stay on your device.
            They are never uploaded to us.
          </li>
          <li>
            If you create an account, we keep your email address and basic sign-in records, and
            you can delete the account at any time.
          </li>
        </ul>
      </Section>

      <Section title="Information we collect">
        <h3>Usage analytics</h3>
        <p>
          We use PostHog to understand how the service is used: pages viewed, features used,
          clicks, the website that sent you, approximate location derived from your IP address,
          and device and browser details. PostHog may also record how pages are used (session
          replay) so we can find and fix problems; text you type is masked, and the account page
          and any maps you add are excluded from recording. Analytics uses an identifier kept in
          your browser's local storage, not cookies.
        </p>
        <p>
          If you're signed in, we link your analytics to your account so we can understand how
          account features such as fleet tracking are used: PostHog receives your account ID,
          your email address, how you sign in (Google or email link), whether you've connected
          GPS Insight, and when you sign up, sign in, sign out or connect GPS Insight. If you're
          not signed in, your analytics are not linked to your name or email address.
        </p>

        <h3>Account information</h3>
        <p>
          Accounts are optional and only needed for features that require one. Sign-in is
          handled by Google Firebase Authentication, either with a one-time link sent to your
          email or with your Google account. We keep your email address, the date you created
          your account and when you last signed in. If you sign in with Google, Google also
          shares your name and profile photo. Firebase records your IP address and browser
          details to keep accounts secure and prevent abuse. Your sign-in session is stored in
          your browser until you sign out.
        </p>
        <h3>Fleet tracking (GPS Insight)</h3>
        <p>
          If you connect a GPS Insight account, we store the GPS Insight username and API app
          token you enter in your account's record in Google Firebase, where only you, signed
          in, can read it. Your browser uses them to ask GPS Insight directly for your
          vehicles' latest positions and shows those on your map. The positions are not sent
          to us or stored by us. GPS Insight's reply can also include driver names and phone
          numbers; the service discards them without showing or storing them. Disconnecting GPS
          Insight, or deleting your account, deletes the stored username and token.
        </p>
        <p>
          Before we launch other features that connect outside services to your account, we
          will update this policy to describe what they collect.
        </p>

        <h3>Your location</h3>
        <p>
          The service reads your device's location only when you ask it to, for example to show
          where you are on the map or to start directions from your position, and only with your
          browser's permission. Your location is used on your device. When you ask for directions
          or search for a place, the start point, destination or search text is sent to the
          routing or search provider that answers the request. We don't store your location.
        </p>

        <h3>Information that stays on your device</h3>
        <p>
          Fire areas you download for offline use, maps you add (such as PDF maps), marks you
          draw, your settings and your sign-in session are kept in your browser's storage on
          your device. We never receive them. Clearing this site's data in your browser removes
          them.
        </p>

        <h3>Information our providers receive</h3>
        <p>
          Like any website, the servers that deliver this site and its map and data files see
          your IP address and basic browser information when your device requests them. These
          include GitHub Pages (hosting the site), Backblaze (fire data files), Cornea's fire data
          service, map providers (CARTO, OpenFreeMap, the U.S. Geological Survey and Amazon Web
          Services terrain tiles), Open-Meteo (weather), TomTom (traffic), Esri ArcGIS services
          run by federal agencies (land ownership), and the search and routing providers you
          use (Photon by Komoot, OpenStreetMap Nominatim, OpenRouteService, TomTom, OSRM and
          FOSSGIS), Google (sign-in, when you use the account page) and GPS Insight (if you
          connect it). Each handles that information under its own privacy policy.
        </p>
      </Section>

      <Section title="How we use information">
        <ul>
          <li>To run the service and the features you choose to use.</li>
          <li>To understand which features are useful and to find and fix problems.</li>
          <li>To create and secure your account, and to prevent fraud and abuse.</li>
          <li>To send sign-in links and messages about your account or these policies.</li>
          <li>To comply with the law and protect the rights and safety of our users and others.</li>
        </ul>
      </Section>

      <Section title="How we share information">
        <p>
          We share information only with the service providers that help us run Responder Brief (such
          as Google Firebase and PostHog), who may use it only to provide their services to us;
          when the law requires it or to protect rights and safety; or as part of a merger,
          acquisition or sale of assets, in which case this policy continues to apply to your
          information. We don't sell personal information, and we don't share it for others'
          advertising or marketing.
        </p>
      </Section>

      <Section title="Email">
        <p>
          If you create an account, we send sign-in links and messages about your account or
          changes to these policies. We won't send marketing email without your consent, and you
          can unsubscribe from any optional email. Email can be delayed or go undelivered, so
          never rely on it for safety information.
        </p>
      </Section>

      <Section title="How long we keep information">
        <p>
          We keep account information until you delete your account. We delete it within 30
          days of your request, unless the law requires us to keep some of it; copies in our
          providers' backups are removed on their normal schedules. Analytics data is kept only
          as long as it is useful for understanding and improving the service.
        </p>
      </Section>

      <Section title="Your choices">
        <ul>
          <li>Use the service without an account.</li>
          <li>Decline location access in your browser; everything else keeps working.</li>
          <li>
            Block analytics with your browser's tracking protection or an extension; the service
            keeps working.
          </li>
          <li>
            Delete your account on the <a href={HREF_ACCOUNT}>Account</a> page, or email{' '}
            <Mail to={INFO_EMAIL} />.
          </li>
          <li>
            Ask us for a copy of your information, or to correct or delete it, by emailing{' '}
            <Mail to={INFO_EMAIL} />. We will respond as the law in your place of residence
            requires.
          </li>
        </ul>
      </Section>

      <Section title="Children">
        <p>
          Responder Brief is not directed to children under 13, and we don't knowingly collect their
          personal information. If you believe a child has given us information, email{' '}
          <Mail to={INFO_EMAIL} /> and we will delete it.
        </p>
      </Section>

      <Section title="Security">
        <p>
          We use reasonable safeguards, including encrypted connections (HTTPS), to protect the
          information we hold. No method of transmission or storage is completely secure, so we
          can't guarantee absolute security.
        </p>
      </Section>

      <Section title="Where information is processed">
        <p>
          Responder Brief is operated in the United States, and our providers may process information
          in the United States and other countries.
        </p>
      </Section>

      <Section title="Changes to this policy">
        <p>
          We may update this policy. We will post the new version here with a new date, and for
          significant changes we will also give notice on the site or by email.
        </p>
      </Section>

      <Section title="Contact">
        <p>
          {OPERATOR}, {ADDRESS}. Email <Mail to={INFO_EMAIL} />.
        </p>
      </Section>
    </LegalPage>
  );
}

export function TermsView() {
  return (
    <LegalPage title="Terms of use">
      <p>
        These terms govern your use of Responder Brief (responderbrief.com and its apps,
        formerly Incibrief at incibrief.com, the &ldquo;Service&rdquo;), operated by {OPERATOR} (&ldquo;we&rdquo;,
        &ldquo;us&rdquo;). By using the Service you agree to these terms and to our{' '}
        <a href={HREF_PRIVACY}>Privacy policy</a>. If you don't agree, don't use the Service.
        The Service is meant for a general audience and is not directed to children under 13.
      </p>

      <div className="rd-legal-notice" role="note">
        <strong>For information only.</strong> Responder Brief is a reference tool. It is not a
        substitute for official information from government agencies, incident management
        teams, briefings, dispatch or emergency services. Data can be incomplete, delayed or
        wrong, and forecasts are model estimates. Check official sources before making decisions
        about safety, property or operations. Don't use the Service while driving or doing
        anything else where a distraction could cause harm. In an emergency, call 911.
      </div>

      <Section title="1. Using the Service">
        <p>
          We give you a limited, personal, non-transferable, revocable license to use the
          Service, including in your work as a responder. You may not sell, republish,
          redistribute or build a competing product from the Service or substantial parts of
          it without our written permission.
        </p>
      </Section>

      <Section title="2. Data sources and ownership">
        <p>
          Much of the information in the Service comes from government agencies and other
          providers, such as the National Interagency Fire Center, InciWeb, NASA, NOAA, the
          U.S. Forest Service, PyreCast and OpenStreetMap contributors, and is subject to their
          terms and credits (see <a href={HREF_SOURCES}>Sources</a>). Information in the public domain
          stays in the public domain. We and our licensors own the Service itself, including its
          software, design and the data products we derive.
        </p>
      </Section>

      <Section title="3. Accounts">
        <p>
          You don't need an account for most of the Service. If you create one, keep access to
          your email and Google account secure; you are responsible for activity on your
          account. Creating an account means you accept these terms. You can delete your account
          at any time on the <a href={HREF_ACCOUNT}>Account</a> page, and we may suspend or close
          accounts that break these terms.
        </p>
      </Section>

      <Section title="4. Email">
        <p>
          With an account, we send sign-in links and messages about your account and these terms.
          Those can't be turned off while you have an account. We won't send marketing without
          your consent, and email may not arrive, so don't rely on it for safety information.
        </p>
      </Section>

      <Section title="5. Acceptable use">
        <p>Don't use the Service to:</p>
        <ul>
          <li>break the law or infringe anyone's rights;</li>
          <li>
            interfere with, overload or disrupt the Service, including heavy automated scraping;
          </li>
          <li>probe, scan or test its security, or access data or accounts that aren't yours;</li>
          <li>reverse engineer it, except where the law allows;</li>
          <li>impersonate anyone or misrepresent where information came from.</li>
        </ul>
      </Section>

      <Section title="6. Copyright complaints">
        <p>
          If you believe material in the Service infringes your copyright, send a notice under
          the Digital Millennium Copyright Act to our copyright agent: General Counsel,{' '}
          {OPERATOR}, {ADDRESS}, <Mail to={LEGAL_EMAIL} />.
        </p>
      </Section>

      <Section title="7. Links and other services">
        <p>
          The Service links to and uses third-party websites and services. We don't control or
          endorse them and aren't responsible for their content or practices; use them at your
          own risk.
        </p>
      </Section>

      <Section title="8. No warranty">
        <p className="rd-legal-caps">
          The Service is provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo;, without
          warranties of any kind, express or implied, including accuracy, completeness,
          timeliness, availability, fitness for a particular purpose and non-infringement.
          Information saved for offline use can go out of date. You use the Service at your own
          risk.
        </p>
      </Section>

      <Section title="9. Limitation of liability">
        <p className="rd-legal-caps">
          To the fullest extent the law allows, {OPERATOR} and its affiliates, officers,
          employees and licensors are not liable for any indirect, incidental, special,
          consequential or punitive damages, or for any loss, injury, death or property damage
          arising from your use of, or reliance on, the Service. Our total liability for any
          claim is limited to the amount you paid us for the Service in the 12 months before the
          claim.
        </p>
      </Section>

      <Section title="10. Indemnification">
        <p>
          You agree to defend and indemnify {OPERATOR} and its affiliates against claims, losses
          and expenses (including reasonable legal fees) arising from your misuse of the Service
          or your breach of these terms.
        </p>
      </Section>

      <Section title="11. Interruptions">
        <p>
          We don't guarantee the Service will be uninterrupted, error-free or free of harmful
          code, and we aren't responsible for failures of networks, devices or other things
          outside our control. Official agencies issue warnings during emergencies; follow them.
        </p>
      </Section>

      <Section title="12. Changes and termination">
        <p>
          We may change, suspend or discontinue any part of the Service at any time, and may
          block access for anyone who breaks these terms. We may update these terms by posting a
          new version here; continuing to use the Service after that means you accept them.
        </p>
      </Section>

      <Section title="13. Governing law">
        <p>
          These terms are governed by the laws of the State of Delaware, without regard to its
          conflict-of-law rules. You agree to the exclusive jurisdiction of the state and federal
          courts located in Delaware.
        </p>
      </Section>

      <Section title="14. General">
        <p>
          These terms and the Privacy policy are the entire agreement between you and us about
          the Service. If any part is found unenforceable, the rest stays in effect. Our not
          enforcing a right is not a waiver of it.
        </p>
      </Section>

      <Section title="15. Contact">
        <p>
          {OPERATOR}, {ADDRESS}. Email <Mail to={INFO_EMAIL} />.
        </p>
      </Section>
    </LegalPage>
  );
}
