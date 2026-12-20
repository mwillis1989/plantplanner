# Google Play Store Submission Kit — West Coast Plant Project

## 1. Ready-to-Upload Store Assets
- **App Icon (512×512 PNG):** `play-store/play-store-icon-512.png`
- **Feature Graphic (1024×500 PNG):** `play-store/feature-graphic-1024x500.png`
- **Package ID:** `ca.plantproject.app`
- **Canonical URL:** `https://www.plantproject.ca/`

## 2. Store Listing Copy
- **App Name (≤30 chars):** `West Coast Plant Project`
- **Short Description (≤80 chars):**
  `BC native plants, flora & fauna explorer, bed designer, greenhouse & VPD tools.`
- **Category:** `House & Home` (or `Education`)
- **Full Description:**
  Plan, grow, and restore with British Columbia's practical botanical guide and interactive garden toolkit.

  - **BC Flora & Fauna Explorer (40,090+ Records):** Browse 21,372 plants and 18,718 BC fauna, fungi, algae, bryophytes, and slime molds with clickable traits, bloom calendars, Coast Salish names, and bidirectional host-plant & pollinator links.
  - **BC Native Plant Field Guide & Matchmaker:** Search and compare BC native plants by sun, moisture, soil, deer resistance, wildlife value, and coastal hardiness.
  - **Garden Bed Designer & Companion Planner:** Lay out raised beds, check companion compatibility, spacing, and succession planting.
  - **Greenhouse Studio:** Model greenhouse layouts, lighting (PPFD/DLI), climate (VPD), and airflow.
  - **Beneficials & Biocontrol Guide:** Match common greenhouse and garden pests with biological controls.
  - **Coastal Planting Calendar & Grower Calculators:** Metro Vancouver & Fraser Valley weekly planting guidance, fertilizer EC/PPM, VPD, and irrigation calculators.
  - **Cloud Sync:** Optional Google Sign-In to save plants, bed layouts, and greenhouse projects across devices.

## 3. Required Policy URLs (Live on plantproject.ca)
- **Privacy Policy URL:** `https://www.plantproject.ca/privacy`
- **Terms of Service URL:** `https://www.plantproject.ca/terms`
- **Delete Account URL (Data Safety):** `https://www.plantproject.ca/delete-account`
- **Support / Contact URL:** `https://www.plantproject.ca/contact`
- **Support Email:** `willismdr@gmail.com`

## 4. Google Play Billing Setup (Option B — Cross-Platform Sync)
Subscriptions travel automatically between the Android Play Store app and `www.plantproject.ca` whenever a user signs in with the same Google account.

1. **Create 2 Subscriptions in Google Play Console** (**Monetize → Products → Subscriptions**):
   - Product ID `pro_monthly` — Monthly base plan (`$6.00 CAD`)
   - Product ID `pro_yearly` — Yearly base plan (`$49.00 CAD`)
2. **Enable Play Billing in PWABuilder / Bubblewrap:**
   - In PWABuilder (**Package For Stores → Android → All Settings**), enable **Google Play Billing** (already enabled in `play-store/twa-manifest.json` via `"playBilling": { "enabled": true }`).
3. **Add Service Account Secret to Cloudflare Worker** (for server-side purchase verification & acknowledgement):
   - In Google Cloud Console, enable **Google Play Android Developer API** and create a Service Account JSON key.
   - In Play Console (**Users and permissions**), grant that service account **View financial data, orders, and cancellation survey responses** + **Manage orders and subscriptions**.
   - Upload the JSON key to Cloudflare:
     ```bash
     npx wrangler secret put GOOGLE_PLAY_SERVICE_ACCOUNT_JSON
     ```
4. **Enable Real-Time Developer Notifications (RTDN)** (so cancellations & renewals in Google Play sync to the website automatically):
   - Set a webhook secret in Cloudflare:
     ```bash
     npx wrangler secret put GOOGLE_PLAY_WEBHOOK_SECRET
     ```
   - In Google Cloud Pub/Sub, create a push subscription pointing to:
     `https://www.plantproject.ca/api/webhooks/google-play?token=<YOUR_GOOGLE_PLAY_WEBHOOK_SECRET>`
   - Link that Pub/Sub topic under **Play Console → Monetize → Monetization setup → Real-time developer notifications**.

## 5. Build Your Signed Android App Bundle (`.aab`)
### Fastest Option (No Local Android SDK Needed): PWABuilder
1. Open `https://www.pwabuilder.com`, enter `https://www.plantproject.ca`, and click **Start**.
2. Click **Package For Stores** → **Android** → **Generate Package**.
3. Set Package ID to `ca.plantproject.app`, App Name `West Coast Plant Project`, Version `1.0.0` (code `1`), and download the ZIP (contains `.aab`, signing keystore, and `assetlinks.json`).

### CLI Option (Bubblewrap — requires JDK 17+ & Android SDK)
```bash
cd /home/willismdr/plantplanner/play-store
npx @bubblewrap/cli build
```

## 6. Remove the Chrome Address Bar (Digital Asset Links)
1. Upload the `.aab` to **Google Play Console → Testing → Internal testing** (and let Google manage **Play App Signing**).
2. In Play Console, open **Test and release → Setup → App signing** and copy the **App signing key certificate → SHA-256 certificate fingerprint**.
3. Paste that SHA-256 fingerprint into `.well-known/assetlinks.json` (replacing `REPLACE_WITH_GOOGLE_PLAY_APP_SIGNING_SHA256_FINGERPRINT`) and run `npm run deploy`.
4. Verify live at `https://www.plantproject.ca/.well-known/assetlinks.json` (must return HTTP 200 JSON).

## 7. Data Safety Form Quick Answers
- **Collects or shares user data?** Yes (optional account & analytics)
- **Data encrypted in transit?** Yes (HTTPS/TLS)
- **Users can request account/data deletion?** Yes (`https://www.plantproject.ca/delete-account` + in-app `/settings`)
- **Data types collected (optional/user-initiated):**
  - Personal info: Name, Email address (Google OAuth sign-in, optional)
  - Financial info: Purchase history (handled via Stripe for Pro/plant orders)
  - App activity / Diagnostics: Analytics via Google Analytics 4 / GTM
- **Ads:** Yes (if Google AdSense is enabled on the site; declare "Contains ads" accurately in Play Console).
- **Target Audience:** 13+ (or 18+ if keeping compliance simplest; do not target children under 13).

## 8. Pre-Verified Readiness & Day-1 D-U-N-S Unlock Runbook
### Already Verified (Ready Now)
- **Live Policy & TWA URLs:** All 9 return HTTP `200` (`/.well-known/assetlinks.json`, `/manifest.json`, `/app.html?source=twa`, `/privacy`, `/terms`, `/delete-account`, `/contact`, `/icon-512.png`, `/icon-512-maskable.png`).
- **Signed Bundle:** `play-store/build/extracted/West Coast Plant Project.aab` (2.2 MB) bundles **Google Play Billing Library `8.3.0`** for `ca.plantproject.app`.
- **Cloudflare Worker Secrets:** `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` and `GOOGLE_PLAY_WEBHOOK_SECRET` are already configured; `js/wcpp-play-billing.js`, `worker/src/views/pricing.ts`, and `worker/src/views/billing.ts` route digital subscriptions to Google Play inside TWA.
- **TWA Payments Policy Guard:** `js/site.js` hides external donation/`Support` links (`#desktop-nav a.cta-button[href="/support.html"]`, `#mobile-drawer a[href="/support.html"]`) when running inside Android TWA (`?source=twa` or `android-app://` referrer). Physical live plant orders (`/orders.html`) remain accessible as physical goods.
- **Store Assets:** `play-store-icon-512.png` (512×512), `feature-graphic-1024x500.png` (1024×500), 6 fresh `1080×1920` phone screenshots in `play-store/screenshots/store/`, 4 `1200×1920` 7-inch tablet screenshots in `play-store/screenshots/tablet-7/`, and 4 `2560×1600` 10-inch tablet screenshots in `play-store/screenshots/tablet-10/`.

### Day-1 Runbook (Once D-U-N-S Verification Clears)
1. **Create App in Play Console:** Package ID `ca.plantproject.app`, App Name `West Coast Plant Project`, Free, default language `en-CA` (or `en-US`).
2. **Upload `.aab` to Internal Testing:** Upload `play-store/build/extracted/West Coast Plant Project.aab` (keep `signing.keystore` backed up safely off-repo).
3. **Confirm Digital Asset Links SHA-256:** In Play Console → **Test and release → Setup → App signing**, compare the **App signing key certificate SHA-256** with `.well-known/assetlinks.json` (`DE:0C:C7:5E:DF:11:0C:23:95:1B:3B:D3:65:D3:06:D6:41:59:01:2C:59:79:23:05:E4:F1:BA:36:70:C3:A1:A2`). Update & run `npm run deploy` if it differs.
4. **Create Subscriptions:** In **Monetize → Products → Subscriptions**, create `pro_monthly` (`$6.00 CAD`) and `pro_yearly` (`$49.00 CAD`).
5. **Link RTDN Pub/Sub Topic:** Under **Monetize → Monetization setup → Real-time developer notifications**, attach the `play-billing-rtdn` topic pointing to `/api/webhooks/google-play`.
6. **Complete Store Listing & Forms:** Upload icon, feature graphic, and the 6 PNGs from `play-store/screenshots/store/`, paste Section 2 copy, Section 3 URLs, and Section 7 Data Safety answers.
7. **Release:** Test subscription flow on an Android device via Internal Testing, then promote to Production (organization accounts bypass the 14-day/12-tester personal-account closed testing gate).
