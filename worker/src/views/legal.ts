import type { AuthUser } from "../lib/auth";
import { renderLayout } from "./layout";

const LEGAL_STYLE = `<style>
  .wcpp-legal-card { max-width: 820px; margin: 1.5rem auto; }
  .wcpp-legal-card h1 { margin: 0 0 0.35rem 0; color: var(--hdr-primary); font-size: 1.75rem; }
  .wcpp-legal-card h2 { margin: 1.5rem 0 0.5rem 0; color: var(--hdr-secondary); font-size: 1.15rem; }
  .wcpp-legal-card p, .wcpp-legal-card li { line-height: 1.65; color: var(--text-main); font-size: 0.96rem; }
  .wcpp-legal-meta { color: var(--text-muted); font-size: 0.9rem; margin-bottom: 1.25rem; }
  .wcpp-legal-card a { color: var(--hdr-secondary); font-weight: 600; }
  .wcpp-legal-card ul { padding-left: 1.25rem; }
</style>`;

export function renderPrivacyPage(user: AuthUser | null): string {
  return renderLayout({
    title: "Privacy Policy",
    description:
      "Privacy policy for West Coast Plant Project (plantproject.ca): accounts, billing, analytics, plant orders, data retention, and your privacy choices under BC PIPA and PIPEDA.",
    canonicalUrl: "https://www.plantproject.ca/privacy.html",
    user,
    extraHead: LEGAL_STYLE,
    enableAnalytics: true,
    body: `<article class="wcpp-card wcpp-legal-card">
      <h1>Privacy Policy</h1>
      <p class="wcpp-legal-meta"><em>Last updated: December 6, 2026</em></p>
      <p>
        This policy explains how <strong>West Coast Plant Project</strong> ("Surrey Royal Heights Seed &amp; Book Library", "we", "us") collects, uses, and protects information on <strong>www.plantproject.ca</strong> and the West Coast Plant Project mobile app. We operate from Surrey, British Columbia, and handle personal information in line with British Columbia's <em>Personal Information Protection Act</em> (PIPA) and Canada's <em>PIPEDA</em>.
      </p>

      <h2>1. Accounts &amp; Google OAuth Sign-In</h2>
      <p>
        When you sign in with Google, we receive your Google account identifier, verified email address, display name, and profile photo URL. We store this information in our Cloudflare D1 database to maintain your session, sync your saved plants and garden bed designs, and display your account profile. We never receive or store your Google password.
      </p>

      <h2>2. Subscriptions &amp; Stripe Billing</h2>
      <p>
        Paid Pro subscriptions are processed securely by <strong>Stripe</strong>. We store your Stripe customer ID, subscription ID, plan status, and billing interval so we can manage your Pro entitlements. Credit card numbers and payment method details are handled directly by Stripe and never touch our servers. You can manage or cancel your subscription at any time from <a href="/settings/billing">Billing Settings</a>.
      </p>

      <h2>3. Newsletter &amp; Email Consent</h2>
      <p>
        Our seasonal planting newsletter is strictly opt-in (unchecked by default during onboarding and in <a href="/settings">Account Settings</a>). If you opt in, we store your opt-in status and timestamp. Every newsletter email includes a one-click unsubscribe link (<code>/unsubscribe</code>) that immediately opts you out without requiring you to sign in.
      </p>

      <h2>4. Website Analytics</h2>
      <p>
        We use Google Analytics 4 and Google Tag Manager to understand how visitors use the site, such as which plants, filters, search terms, calculators, and pages are popular, how far pages are scrolled, and how fast pages load. Text typed into personal fields (names, emails, phone numbers, notes) is automatically replaced with <code>[REDACTED_PII]</code> before any analytics event is sent.
      </p>
      <p>
        Where enabled, Google Signals may associate activity across devices for visitors signed in to a Google account who have allowed ad personalization. You can control this at <a href="https://adssettings.google.com" target="_blank" rel="noopener noreferrer">Google My Ad Center</a>.
      </p>

      <h2>5. Advertising</h2>
      <p>
        We may show ads served by Google (Google AdSense) and may advertise the site using Google Ads. Google and its partners use cookies to serve ads based on your prior visits. You can opt out of personalized advertising at <a href="https://adssettings.google.com" target="_blank" rel="noopener noreferrer">Google My Ad Center</a> or <a href="https://www.aboutads.info/choices/" target="_blank" rel="noopener noreferrer">aboutads.info</a>.
      </p>

      <h2>6. Consent &amp; Regional Choices</h2>
      <p>
        For visitors in the European Economic Area, the United Kingdom, and Switzerland, analytics and advertising cookies are off by default unless you agree through a consent message. For visitors in Quebec, advertising cookies are off by default.
      </p>

      <h2>7. Plant Orders &amp; Pre-Orders</h2>
      <p>
        If you place a nursery order or pre-order, we collect the name, contact email or phone number, and pickup notes you provide, along with the plants ordered. This is used solely to confirm your order and arrange pickup in British Columbia. It is never sent to Google Analytics or used for advertising. All live plant sales are final.
      </p>

      <h2>8. Data Retention &amp; Account Deletion</h2>
      <p>
        Detailed Google Analytics event data is kept for up to 14 months. Account data (profile, saved plants, garden bed designs, and greenhouse layouts) is kept while your account is active. You can permanently delete your account at any time from <a href="/settings">Account Settings</a> or follow the instructions on our <a href="/delete-account">Account Deletion page</a>, which cancels any active Stripe subscription and permanently removes your account data from our database.
      </p>

      <h2>9. Service Providers</h2>
      <p>
        We use Cloudflare (Workers, Static Assets, D1), Google (OAuth, Analytics, Tag Manager, Search Console, Sheets, Fonts), and Stripe (billing and payment processing).
      </p>

      <h2>10. Your Choices &amp; Contact</h2>
      <ul>
        <li>Manage newsletter preferences or delete your account in <a href="/settings">Account Settings</a> (or visit <a href="/delete-account">/delete-account</a>).</li>
        <li>Install the <a href="https://tools.google.com/dlpage/gaoptout" target="_blank" rel="noopener noreferrer">Google Analytics opt-out browser add-on</a> or block cookies in your browser.</li>
        <li>Questions or privacy requests: <a href="mailto:willismdr@gmail.com">willismdr@gmail.com</a>, West Coast Plant Project, 11531 97 Ave, Surrey, BC V3V 2B5, Canada.</li>
      </ul>
    </article>`,
  });
}

export function renderTermsPage(user: AuthUser | null): string {
  return renderLayout({
    title: "Terms of Service",
    description:
      "Terms of Service for West Coast Plant Project (plantproject.ca): accounts, Pro subscriptions, local BC live plant orders, and botanical information disclaimer.",
    canonicalUrl: "https://www.plantproject.ca/terms",
    user,
    extraHead: LEGAL_STYLE,
    enableAnalytics: true,
    body: `<article class="wcpp-card wcpp-legal-card">
      <h1>Terms of Service</h1>
      <p class="wcpp-legal-meta"><em>Last updated: December 6, 2026</em></p>
      <p>
        By accessing or using <strong>www.plantproject.ca</strong> and the West Coast Plant Project app ("the Service"), operated by <strong>West Coast Plant Project</strong> ("we", "us"), you agree to these Terms of Service.
      </p>

      <h2>1. Accounts &amp; Eligibility</h2>
      <p>
        You may browse public plant guides without an account. To save plants, store garden bed designs, or subscribe to Pro features, you must sign in with a valid Google account. You are responsible for activity under your account. We reserve the right to suspend or terminate accounts that violate these terms or abuse the Service.
      </p>

      <h2>2. Pro Subscriptions &amp; Billing</h2>
      <p>
        Pro plans are billed in Canadian dollars (CAD) on a monthly or annual cycle through Stripe. Subscriptions renew automatically unless canceled before the end of the current billing period via <a href="/settings/billing">Billing Settings</a>. If you cancel, you retain Pro access until the end of your paid period, after which your account reverts to the Free tier without deleting your existing saved plants or bed designs.
      </p>

      <h2>3. Live Plant Orders</h2>
      <p>
        Live plant orders and pre-orders are available for local pickup in British Columbia only. Because live plants are perishable, all live plant sales are final once picked up.
      </p>

      <h2>4. Botanical Information Disclaimer</h2>
      <p>
        Plant profiles, planting calendars, toxicity notes, and garden calculators are provided for educational and planning purposes. Always verify plant identification and safety (especially regarding edible plants, pets, and livestock) from authoritative sources before consumption or planting.
      </p>

      <h2>5. Acceptable Use</h2>
      <p>
        You agree not to scrape, overload, reverse-engineer, or attempt unauthorized access to the Service, its APIs, or its administrative interfaces.
      </p>

      <h2>6. Limitation of Liability</h2>
      <p>
        The Service is provided "as is" without warranties of any kind. To the maximum extent permitted by British Columbia and Canadian law, West Coast Plant Project is not liable for indirect, incidental, or consequential damages arising from your use of the Service.
      </p>

      <h2>7. Governing Law &amp; Contact</h2>
      <p>
        These terms are governed by the laws of the Province of British Columbia and the federal laws of Canada applicable therein. Questions? Contact <a href="mailto:willismdr@gmail.com">willismdr@gmail.com</a> or visit our <a href="/contact">Contact page</a>.
      </p>
    </article>`,
  });
}

export function renderContactPage(user: AuthUser | null): string {
  return renderLayout({
    title: "Contact Us",
    description:
      "Contact West Coast Plant Project in Surrey, BC for questions about BC native plants, the Royal Heights Seed & Book Library, plant orders, or Pro accounts.",
    canonicalUrl: "https://www.plantproject.ca/contact",
    user,
    extraHead: LEGAL_STYLE,
    enableAnalytics: true,
    body: `<article class="wcpp-card wcpp-legal-card">
      <h1>Contact Us</h1>
      <p class="wcpp-legal-meta">West Coast Plant Project &bull; Surrey, British Columbia</p>
      <p>
        Have a question about BC native plants, the Surrey Royal Heights Seed &amp; Book Library, your account, or a Pro subscription? We'd love to hear from you.
      </p>

      <h2>Email</h2>
      <p>
        General inquiries, privacy requests, and account support:
        <a href="mailto:willismdr@gmail.com">willismdr@gmail.com</a>
      </p>

      <h2>Location</h2>
      <p>
        <strong>West Coast Plant Project</strong><br />
        11531 97 Ave, Surrey, BC V3V 2B5, Canada
      </p>

      <h2>Self-Service Account &amp; Billing</h2>
      <ul>
        <li>Manage your profile, newsletter opt-in, or account deletion in <a href="/settings">Account Settings</a> (or see <a href="/delete-account">Account Deletion</a>).</li>
        <li>Update payment methods, download invoices, or cancel a Pro subscription in <a href="/settings/billing">Billing Settings</a>.</li>
        <li>Read our <a href="/privacy">Privacy Policy</a> and <a href="/terms">Terms of Service</a>.</li>
      </ul>
    </article>`,
  });
}

export function renderDeleteAccountPage(user: AuthUser | null): string {
  const actionBlock = user
    ? `<p><a class="wcpp-btn wcpp-btn-primary" href="/settings#deleteHeading" style="display:inline-flex;align-items:center;gap:0.4rem;text-decoration:none;">Go to Account Settings to Delete Account</a></p>`
    : `<p><a class="wcpp-btn wcpp-btn-primary" href="/login?returnTo=%2Fsettings%23deleteHeading" style="display:inline-flex;align-items:center;gap:0.4rem;text-decoration:none;">Sign In to Delete Your Account</a></p>`;

  return renderLayout({
    title: "Delete Account & Data",
    description:
      "How to permanently delete your West Coast Plant Project account and associated data.",
    canonicalUrl: "https://www.plantproject.ca/delete-account",
    user,
    extraHead: LEGAL_STYLE,
    enableAnalytics: true,
    body: `<article class="wcpp-card wcpp-legal-card">
      <h1>Delete Your Account &amp; Data</h1>
      <p class="wcpp-legal-meta">West Coast Plant Project &bull; www.plantproject.ca</p>
      <p>
        You can permanently delete your West Coast Plant Project account at any time from the website or the Android app.
      </p>

      <h2>How to Delete Your Account Immediately</h2>
      <ol>
        <li>Sign in to your account and open <a href="/settings#deleteHeading">Account Settings</a>.</li>
        <li>Scroll to the <strong>Delete Account</strong> section.</li>
        <li>Type <code>DELETE</code> to confirm and select <strong>Delete My Account</strong>.</li>
      </ol>
      ${actionBlock}

      <h2>What Data Is Permanently Deleted</h2>
      <ul>
        <li>Your account profile (name, email address, Google sign-in link, and avatar URL).</li>
        <li>All active sessions and newsletter preferences.</li>
        <li>All saved BC native plants, garden bed designs, and greenhouse studio layouts stored in your account.</li>
        <li>Any active Stripe Pro subscription is canceled automatically before deletion completes.</li>
      </ul>

      <h2>What Data May Be Retained</h2>
      <p>
        Billing records required by law for completed transactions (such as Stripe invoices and tax receipts) and live nursery order fulfillment records may be retained as required under Canadian tax and accounting regulations.
      </p>

      <h2>Need Help?</h2>
      <p>
        If you cannot sign in and want us to delete your account manually, email
        <a href="mailto:willismdr@gmail.com">willismdr@gmail.com</a> from the email address associated with your account and we will complete your request within 7 days.
      </p>
    </article>`,
  });
}
