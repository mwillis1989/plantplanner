# Google Play Store Submission Kit — West Coast Plant Project

## 1. Ready-to-Upload Store Assets
- **App Icon (512×512 PNG):** `play-store/play-store-icon-512.png`
- **Feature Graphic (1024×500 PNG):** `play-store/feature-graphic-1024x500.png`
- **Package ID:** `ca.plantproject.app`
- **Canonical URL:** `https://www.plantproject.ca/`

## 2. Store Listing Copy
- **App Name (≤30 chars):** `West Coast Plant Project`
- **Short Description (≤80 chars):**
  `BC native plant guide, garden bed designer, greenhouse studio & calculators.`
- **Category:** `House & Home` (or `Education`)
- **Full Description:**
  Plan, grow, and restore with British Columbia's practical botanical guide and interactive garden toolkit.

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
