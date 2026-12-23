import { PLANS } from "../config/plans";
import type { AuthUser } from "../lib/auth";
import type { UserEntitlements } from "../lib/entitlements";
import {
  DEFAULT_PLAY_PACKAGE_NAME,
  DEFAULT_PLAY_PRODUCT_PRO_MONTHLY,
  DEFAULT_PLAY_PRODUCT_PRO_YEARLY,
  type PlayCatalogConfig,
} from "../lib/google-play";
import { AUTH_ASSET_VERSION, escapeHtml, renderLayout } from "./layout";

function formatLimit(limit: number): string {
  return Number.isFinite(limit) ? String(limit) : "Unlimited";
}

const CHECK_ICON =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';

const MINUS_ICON =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"></line></svg>';

export function renderPricingPage(options: {
  user: AuthUser | null;
  entitlements: UserEntitlements | null;
  checkoutCanceled: boolean;
  playConfig?: PlayCatalogConfig;
}): string {
  const freePlan = PLANS.free;
  const proPlan = PLANS.pro;
  const playConfig: PlayCatalogConfig = options.playConfig ?? {
    packageName: DEFAULT_PLAY_PACKAGE_NAME,
    products: {
      month: DEFAULT_PLAY_PRODUCT_PRO_MONTHLY,
      year: DEFAULT_PLAY_PRODUCT_PRO_YEARLY,
    },
    manageUrl: `https://play.google.com/store/account/subscriptions?package=${DEFAULT_PLAY_PACKAGE_NAME}`,
    configured: false,
  };
  const isSignedIn = Boolean(options.user);
  const currentPlanId = options.entitlements?.effectivePlanId ?? "free";
  const isPro = Boolean(options.entitlements?.isPro);
  const billingProvider = options.entitlements?.billingProvider ?? null;

  const freeBadge =
    isSignedIn && currentPlanId === "free"
      ? '<span class="wcpp-plan-badge">Current Plan</span>'
      : "";
  const proBadge =
    isSignedIn && isPro
      ? `<span class="wcpp-plan-badge wcpp-plan-badge-pro">${billingProvider === "google_play" ? "Current Plan (Google Play)" : billingProvider === "lifetime" ? "Lifetime Access" : "Current Plan"}</span>`
      : '<span class="wcpp-plan-badge wcpp-plan-badge-accent">Best for Active Gardeners</span>';

  const canceledBanner = options.checkoutCanceled
    ? `<div class="wcpp-banner wcpp-banner-info" role="status">
        Checkout was canceled — no charges were made. You can upgrade whenever you're ready.
      </div>`
    : "";

  const proCtaHtml = !isSignedIn
    ? `<a class="wcpp-btn wcpp-btn-primary" href="/login?callbackUrl=%2Fpricing">Sign in to Upgrade</a>`
    : isPro
      ? billingProvider === "google_play"
        ? `<a class="wcpp-btn wcpp-btn-secondary" href="${escapeHtml(playConfig.manageUrl)}" target="_blank" rel="noopener noreferrer">Manage in Google Play</a>`
        : `<a class="wcpp-btn wcpp-btn-secondary" href="/settings/billing">Manage Subscription</a>`
      : `<button type="button" class="wcpp-btn wcpp-btn-primary" id="wcppCheckoutBtn" data-plan-id="${escapeHtml(proPlan.id)}">Upgrade to ${escapeHtml(proPlan.name)}</button>
         <button type="button" class="wcpp-btn wcpp-btn-secondary" id="wcppPlayRestoreBtn" style="display:none;margin-top:0.55rem;">Restore Google Play Purchase</button>`;

  const freeCtaHtml = !isSignedIn
    ? `<a class="wcpp-btn wcpp-btn-secondary" href="/login?callbackUrl=%2Fpricing">Get Started Free</a>`
    : currentPlanId === "free"
      ? `<a class="wcpp-btn wcpp-btn-secondary" href="/settings/billing">View Usage &amp; Billing</a>`
      : `<a class="wcpp-btn wcpp-btn-secondary" href="/settings/billing">Manage Plan</a>`;

  const extraHead = `<style>
    .wcpp-pricing-wrap { width: 100%; max-width: 920px; margin: 0 auto; }
    .wcpp-pricing-hero { text-align: center; margin-bottom: 1.75rem; }
    .wcpp-pricing-mascot {
      position: absolute;
      top: -48px;
      right: 18px;
      width: 78px;
      height: 78px;
      object-fit: contain;
      pointer-events: none;
      filter: drop-shadow(0 6px 14px rgba(22, 101, 52, 0.18));
    }
    .wcpp-pricing-hero h1 { margin: 0 0 0.5rem; font-size: 2rem; font-weight: 800; letter-spacing: -0.02em; }
    .wcpp-pricing-hero p { margin: 0 auto; max-width: 600px; color: var(--text-muted); font-size: 1rem; line-height: 1.5; }
    .wcpp-interval-wrap { display: flex; justify-content: center; margin: 1.5rem 0 2rem; }
    .wcpp-interval-toggle {
      display: inline-flex; align-items: center; gap: 0.35rem;
      background: var(--card-bg); border: 1px solid var(--border-soft);
      border-radius: 999px; padding: 0.35rem; box-shadow: var(--shadow-card);
    }
    .wcpp-interval-btn {
      border: 0; background: transparent; color: var(--text-muted);
      font: inherit; font-size: 1rem; font-weight: 800;
      padding: 0.68rem 1.45rem; border-radius: 999px; cursor: pointer;
      display: inline-flex; align-items: center; gap: 0.5rem;
      transition: background 0.15s ease, color 0.15s ease;
    }
    .wcpp-interval-btn[aria-pressed="true"] {
      background: #166534; color: #ffffff;
    }
    .wcpp-save-pill {
      font-size: 0.72rem; font-weight: 800; padding: 0.15rem 0.45rem;
      border-radius: 999px; background: rgba(22, 101, 52, 0.14); color: var(--hdr-primary);
    }
    .wcpp-interval-btn[aria-pressed="true"] .wcpp-save-pill {
      background: rgba(255, 255, 255, 0.22); color: #ffffff;
    }
    .wcpp-pricing-grid {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
      gap: 1.5rem; align-items: stretch;
    }
    .wcpp-plan-card {
      background: var(--card-bg); border: 1px solid var(--border-soft);
      border-radius: 16px; padding: 1.75rem; box-shadow: var(--shadow-card);
      display: flex; flex-direction: column; justify-content: space-between;
    }
    .wcpp-plan-card.pro {
      position: relative;
      border-color: var(--hdr-primary);
      box-shadow: 0 14px 36px rgba(22, 101, 52, 0.14);
    }
    .wcpp-plan-top { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; margin-bottom: 0.75rem; }
    .wcpp-plan-name { margin: 0; font-size: 1.25rem; font-weight: 800; }
    .wcpp-plan-badge {
      font-size: 0.74rem; font-weight: 800; padding: 0.22rem 0.6rem;
      border-radius: 999px; background: rgba(15, 118, 110, 0.12); color: var(--hdr-secondary);
      white-space: nowrap;
    }
    .wcpp-plan-badge-pro { background: rgba(22, 101, 52, 0.15); color: var(--hdr-primary); }
    .wcpp-plan-badge-accent { background: rgba(22, 101, 52, 0.14); color: var(--hdr-primary); }
    .wcpp-plan-price { display: flex; align-items: baseline; gap: 0.35rem; margin: 0.5rem 0 0.25rem; }
    .wcpp-plan-amount { font-size: 2.15rem; font-weight: 800; letter-spacing: -0.02em; }
    .wcpp-plan-period { color: var(--text-muted); font-size: 0.92rem; font-weight: 600; }
    .wcpp-plan-sub { margin: 0 0 1.25rem; color: var(--text-muted); font-size: 0.88rem; min-height: 1.3rem; }
    .wcpp-feat-list { list-style: none; padding: 0; margin: 0 0 1.5rem; display: flex; flex-direction: column; gap: 0.7rem; }
    .wcpp-feat-item { display: flex; align-items: center; gap: 0.6rem; font-size: 0.93rem; }
    .wcpp-feat-item.muted { color: var(--text-muted); }
    .wcpp-feat-icon { color: var(--hdr-primary); display: inline-flex; flex-shrink: 0; }
    .wcpp-feat-item.muted .wcpp-feat-icon { color: var(--text-muted); opacity: 0.65; }
    .wcpp-checkout-err { margin-top: 0.75rem; color: #dc2626; font-size: 0.86rem; font-weight: 700; display: none; }
    .wcpp-faq {
      margin-top: 2.5rem; background: var(--card-bg); border: 1px solid var(--border-soft);
      border-radius: 16px; padding: 1.5rem 1.75rem; box-shadow: var(--shadow-card);
    }
    .wcpp-faq h2 { margin: 0 0 1rem; font-size: 1.2rem; font-weight: 800; }
    .wcpp-faq-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 1.15rem; }
    .wcpp-faq-item h3 { margin: 0 0 0.35rem; font-size: 0.96rem; font-weight: 800; }
    .wcpp-faq-item p { margin: 0; color: var(--text-muted); font-size: 0.88rem; line-height: 1.5; }
  </style>`;

  const body = `<div class="wcpp-pricing-wrap">
    ${canceledBanner}
    <div class="wcpp-pricing-hero">
      <h1>Simple Canadian Pricing for Pacific Northwest Gardeners</h1>
      <p>Start free with generous local garden planning tools, or upgrade to ${escapeHtml(proPlan.name)} for unlimited plants &amp; beds, the Greenhouse Simulator, real-time sensor tracking, and an ad-free experience.</p>
    </div>

    <div class="wcpp-interval-wrap">
      <div class="wcpp-interval-toggle" role="group" aria-label="Billing interval">
        <button type="button" class="wcpp-interval-btn" id="wcppIntervalMonth" data-interval="month" aria-pressed="true">Monthly</button>
        <button type="button" class="wcpp-interval-btn" id="wcppIntervalYear" data-interval="year" aria-pressed="false">
          Yearly <span class="wcpp-save-pill">Save ~${escapeHtml(String(proPlan.yearlySavingsPercent))}%</span>
        </button>
      </div>
    </div>

    <div class="wcpp-pricing-grid">
      <section class="wcpp-plan-card" aria-label="${escapeHtml(freePlan.name)} plan">
        <div>
          <div class="wcpp-plan-top">
            <h2 class="wcpp-plan-name">${escapeHtml(freePlan.name)}</h2>
            ${freeBadge}
          </div>
          <div class="wcpp-plan-price">
            <span class="wcpp-plan-amount">${escapeHtml(freePlan.monthlyPriceDisplay)}</span>
            <span class="wcpp-plan-period">${escapeHtml(freePlan.currency)} / forever</span>
          </div>
          <p class="wcpp-plan-sub">Everything you need to start planning your garden.</p>
          <ul class="wcpp-feat-list">
            <li class="wcpp-feat-item"><span class="wcpp-feat-icon">${CHECK_ICON}</span><span>Up to <strong>${escapeHtml(formatLimit(freePlan.entitlements.maxSavedPlants))}</strong> Saved Plants</span></li>
            <li class="wcpp-feat-item"><span class="wcpp-feat-icon">${CHECK_ICON}</span><span>Up to <strong>${escapeHtml(formatLimit(freePlan.entitlements.maxSavedGardenBeds))}</strong> Saved Garden Beds</span></li>
            <li class="wcpp-feat-item"><span class="wcpp-feat-icon">${CHECK_ICON}</span><span><strong>${freePlan.entitlements.dailyIdentifyLimit} / day</strong> Insect &amp; Plant Photo Identifications (Shop Matches, Care Profile, Calendar Reminders &amp; Share Cards)</span></li>
            <li class="wcpp-feat-item"><span class="wcpp-feat-icon">${CHECK_ICON}</span><span>My Plants with weather-smart watering dates</span></li>
            <li class="wcpp-feat-item muted"><span class="wcpp-feat-icon">${MINUS_ICON}</span><span>Personal Photo Field Log with Badges &amp; Public Sighting Links (25/Day)</span></li>
            <li class="wcpp-feat-item muted"><span class="wcpp-feat-icon">${MINUS_ICON}</span><span>Weekly Care Reminder Emails</span></li>
            <li class="wcpp-feat-item muted"><span class="wcpp-feat-icon">${MINUS_ICON}</span><span>Solar &amp; Shade Mapping</span></li>
            <li class="wcpp-feat-item muted"><span class="wcpp-feat-icon">${MINUS_ICON}</span><span>Greenhouse Simulator (Live DLI, VPD &amp; LED Physics)</span></li>
            <li class="wcpp-feat-item muted"><span class="wcpp-feat-icon">${MINUS_ICON}</span><span>Real-Time Sensor &amp; Device Tracking</span></li>
            <li class="wcpp-feat-item muted"><span class="wcpp-feat-icon">${MINUS_ICON}</span><span>Ad-Free Experience</span></li>
            <li class="wcpp-feat-item muted"><span class="wcpp-feat-icon">${MINUS_ICON}</span><span>One-Click Bed Duplication &amp; Printable Exports</span></li>
            <li class="wcpp-feat-item muted"><span class="wcpp-feat-icon">${MINUS_ICON}</span><span>Early Access &amp; Priority Support</span></li>
          </ul>
        </div>
        <div>${freeCtaHtml}</div>
      </section>

      <section class="wcpp-plan-card pro" aria-label="${escapeHtml(proPlan.name)} plan">
        <picture>
          <source srcset="/assets/mascots/spot_order_bee.webp" type="image/webp" />
          <img src="/assets/mascots/spot_order_bee.svg" alt="" class="wcpp-pricing-mascot" width="78" height="78" decoding="async" aria-hidden="true" />
        </picture>
        <div>
          <div class="wcpp-plan-top">
            <h2 class="wcpp-plan-name">${escapeHtml(proPlan.name)}</h2>
            ${proBadge}
          </div>
          <div class="wcpp-plan-price">
            <span class="wcpp-plan-amount" id="wcppProAmount" data-month="${escapeHtml(proPlan.monthlyPriceDisplay)}" data-year="${escapeHtml(proPlan.yearlyPriceDisplay)}">${escapeHtml(proPlan.monthlyPriceDisplay)}</span>
            <span class="wcpp-plan-period" id="wcppProPeriod">/ month</span>
          </div>
          <p class="wcpp-plan-sub" id="wcppProSub"><strong>Try Pro free for 7 days</strong> — no payment due today. Reminder 2 days before trial ends. Cancel anytime.</p>
          <ul class="wcpp-feat-list">
            <li class="wcpp-feat-item"><span class="wcpp-feat-icon">${CHECK_ICON}</span><span><strong>${escapeHtml(formatLimit(proPlan.entitlements.maxSavedPlants))}</strong> Saved Plants &amp; <strong>${escapeHtml(formatLimit(proPlan.entitlements.maxSavedGardenBeds))}</strong> Garden Beds</span></li>
            <li class="wcpp-feat-item"><span class="wcpp-feat-icon">${CHECK_ICON}</span><span><strong>${proPlan.entitlements.dailyIdentifyLimit} / day</strong> Insect &amp; Plant Photo Identifications + Saved Field Log with Photos &amp; Badges</span></li>
            <li class="wcpp-feat-item"><span class="wcpp-feat-icon">${CHECK_ICON}</span><span>Weekly Care Reminder Emails &amp; Public Sighting Links</span></li>
            <li class="wcpp-feat-item"><span class="wcpp-feat-icon">${CHECK_ICON}</span><span>My Plants with weather-smart watering dates</span></li>
            <li class="wcpp-feat-item"><span class="wcpp-feat-icon">${CHECK_ICON}</span><span>Solar &amp; Shade Mapping in Bed Designer</span></li>
            <li class="wcpp-feat-item"><span class="wcpp-feat-icon">${CHECK_ICON}</span><span>Greenhouse Simulator (Live DLI, VPD &amp; LED Physics)</span></li>
            <li class="wcpp-feat-item"><span class="wcpp-feat-icon">${CHECK_ICON}</span><span>Real-Time Sensor &amp; Device Tracking</span></li>
            <li class="wcpp-feat-item"><span class="wcpp-feat-icon">${CHECK_ICON}</span><span>Ad-Free Experience across all guides &amp; tools</span></li>
            <li class="wcpp-feat-item"><span class="wcpp-feat-icon">${CHECK_ICON}</span><span>One-Click Bed Duplication &amp; Printable Exports</span></li>
            <li class="wcpp-feat-item"><span class="wcpp-feat-icon">${CHECK_ICON}</span><span>Early Access &amp; Priority Support</span></li>
            <li class="wcpp-feat-item"><span class="wcpp-feat-icon">${CHECK_ICON}</span><span><strong>Supports our free Community Seed &amp; Book Library</strong></span></li>
          </ul>
        </div>
        <div>
          ${proCtaHtml}
          <div class="wcpp-checkout-err" id="wcppCheckoutErr" role="alert"></div>
        </div>
      </section>
    </div>

    <section aria-label="Refer a friend" style="margin:1.75rem 0 0;padding:1.25rem 1.5rem;border-radius:16px;border:1px solid rgba(22,101,52,0.28);background:linear-gradient(135deg,rgba(22,101,52,0.09) 0%,rgba(15,118,110,0.07) 100%);display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;">
      <div style="display:flex;align-items:center;gap:0.85rem;min-width:0;flex:1 1 300px;">
        <span style="width:40px;height:40px;border-radius:12px;background:#1b4332;color:#ecfdf5;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 12 20 22 4 22 4 12"></polyline><rect x="2" y="7" width="20" height="5"></rect><line x1="12" y1="22" x2="12" y2="7"></line><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z"></path><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"></path></svg>
        </span>
        <div>
          <h2 style="margin:0;font-size:1.05rem;font-weight:800;line-height:1.25;">Already a Pro member? Cut your bill in half.</h2>
          <p style="margin:0.2rem 0 0;font-size:0.86rem;line-height:1.45;color:var(--text-muted);">Refer a friend for a <strong>$3 CAD credit</strong> when they subscribe on the web—stack two for a free month, or bank credits toward your annual renewal.</p>
        </div>
      </div>
      <a href="/settings/billing#referrals" class="wcpp-btn wcpp-btn-primary" style="width:auto;padding:0.65rem 1.2rem;font-size:0.88rem;white-space:nowrap;">Refer a Friend &rarr;</a>
    </section>

    <section class="wcpp-faq" aria-label="Billing FAQ">
      <h2>Gardening Billing FAQ</h2>
      <div class="wcpp-faq-grid">
        <div class="wcpp-faq-item">
          <h3>Does Pro work on both Android and Web?</h3>
          <p>Yes — subscribe on Google Play in the Android app or via Stripe on www.plantproject.ca, and your Pro access travels automatically whenever you sign in with the same Google account.</p>
        </div>
        <div class="wcpp-faq-item">
          <h3>What happens to my plants if I cancel?</h3>
          <p>Nothing is ever deleted. You keep full read and edit access to all existing saved plants and beds; Free limits only apply when creating new items.</p>
        </div>
        <div class="wcpp-faq-item">
          <h3>Can I switch or cancel anytime?</h3>
          <p>Yes. Visit Settings &rarr; Billing anytime to manage your Stripe or Google Play subscription, switch intervals, or cancel without losing your data.</p>
        </div>
      </div>
    </section>
  </div>
  <div id="footer-container" style="width:100%;margin-top:2.5rem;"></div>
  <script src="/js/wcpp-play-billing.js?v=${AUTH_ASSET_VERSION}"></script>
  <script>
    (function () {
      var footerHost = document.getElementById("footer-container");
      if (footerHost) {
        fetch("/footer.html").then(function (r) { return r.ok ? r.text() : ""; }).then(function (html) {
          if (html) footerHost.innerHTML = html;
        }).catch(function () {});
      }
      var selectedInterval = "month";
      var btnMonth = document.getElementById("wcppIntervalMonth");
      var btnYear = document.getElementById("wcppIntervalYear");
      var amountEl = document.getElementById("wcppProAmount");
      var periodEl = document.getElementById("wcppProPeriod");
      var subEl = document.getElementById("wcppProSub");
      var checkoutBtn = document.getElementById("wcppCheckoutBtn");
      var restoreBtn = document.getElementById("wcppPlayRestoreBtn");
      var errEl = document.getElementById("wcppCheckoutErr");
      var playSkus = ${JSON.stringify(playConfig.products)};
      var playBilling = window.WCPPPlayBilling || null;
      var inTwa = Boolean(playBilling && playBilling.isTwa());
      var playReady = false;
      var playPrices = {};

      function showErr(msg) {
        if (!errEl) return;
        if (!msg) {
          errEl.style.display = "none";
          errEl.textContent = "";
        } else {
          errEl.textContent = msg;
          errEl.style.display = "block";
        }
      }

      function updateInterval(next) {
        selectedInterval = next;
        if (btnMonth) btnMonth.setAttribute("aria-pressed", next === "month" ? "true" : "false");
        if (btnYear) btnYear.setAttribute("aria-pressed", next === "year" ? "true" : "false");
        var sku = next === "month" ? playSkus.month : playSkus.year;
        var localized = playPrices[sku];
        if (amountEl) {
          amountEl.textContent = localized || (next === "month" ? amountEl.getAttribute("data-month") : amountEl.getAttribute("data-year"));
        }
        if (periodEl) periodEl.textContent = next === "month" ? "/ month" : "/ year";
        if (subEl) {
          if (inTwa || playReady) {
            subEl.textContent = next === "month"
              ? "Billed monthly via Google Play. Unlocks Pro on Android & web."
              : "Billed annually via Google Play. Unlocks Pro on Android & web.";
          } else {
            subEl.textContent = next === "month"
              ? "Billed monthly in ${escapeHtml(proPlan.currency)}. Cancel anytime."
              : "Billed annually in ${escapeHtml(proPlan.currency)} (save ~${escapeHtml(String(proPlan.yearlySavingsPercent))}% vs monthly).";
          }
        }
      }

      if (btnMonth) btnMonth.addEventListener("click", function () { updateInterval("month"); });
      if (btnYear) btnYear.addEventListener("click", function () { updateInterval("year"); });

      if (playBilling) {
        playBilling.loadCatalog(playSkus).then(function (cat) {
          if (cat && cat.available) {
            playReady = true;
            Object.keys(cat.details || {}).forEach(function (k) {
              if (cat.details[k] && cat.details[k].priceText) {
                playPrices[k] = cat.details[k].priceText;
              }
            });
            if (checkoutBtn) checkoutBtn.textContent = "Subscribe via Google Play";
            if (restoreBtn) restoreBtn.style.display = "inline-flex";
            updateInterval(selectedInterval);
          } else if (inTwa) {
            if (checkoutBtn) checkoutBtn.textContent = "Subscribe via Google Play";
            updateInterval(selectedInterval);
          }
        }).catch(function () {});
      }

      if (restoreBtn && playBilling) {
        restoreBtn.addEventListener("click", async function () {
          showErr("");
          var orig = restoreBtn.textContent;
          restoreBtn.disabled = true;
          restoreBtn.textContent = "Checking Google Play...";
          try {
            var res = await playBilling.restorePurchases();
            if (res && res.entitlements && res.entitlements.isPro) {
              window.location.href = "/settings/billing?checkout=success&provider=google_play";
              return;
            }
            showErr("No active Google Play subscription was found for this Google account.");
          } catch (err) {
            showErr(err && err.message ? err.message : "Could not restore Google Play purchase.");
          } finally {
            restoreBtn.disabled = false;
            restoreBtn.textContent = orig;
          }
        });
      }

      if (checkoutBtn) {
        checkoutBtn.addEventListener("click", async function () {
          showErr("");
          var origText = checkoutBtn.textContent;
          checkoutBtn.disabled = true;

          // Inside Android Play Store TWA: ALWAYS use Google Play Billing (never Stripe)
          if (playReady || inTwa) {
            checkoutBtn.textContent = "Opening Google Play...";
            try {
              if (!playBilling) {
                throw new Error("Google Play Billing is unavailable in this browser.");
              }
              await playBilling.subscribe(selectedInterval, playSkus);
              window.location.href = "/settings/billing?checkout=success&provider=google_play";
            } catch (err) {
              checkoutBtn.disabled = false;
              checkoutBtn.textContent = origText;
              if (err && err.name === "AbortError") {
                return;
              }
              showErr(err && err.message ? err.message : "Google Play checkout did not complete.");
            }
            return;
          }

          checkoutBtn.textContent = "Redirecting to Stripe...";
          try {
            var res = await fetch("/api/billing/checkout", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ planId: checkoutBtn.getAttribute("data-plan-id") || "pro", interval: selectedInterval })
            });
            var data = await res.json().catch(function () { return {}; });
            if (!res.ok || !data.url) {
              throw new Error(data.error || "Unable to start checkout. Please try again.");
            }
            window.location.href = data.url;
          } catch (err) {
            checkoutBtn.disabled = false;
            checkoutBtn.textContent = origText;
            showErr(err && err.message ? err.message : "Checkout failed.");
          }
        });
      }
    })();
  </script>`;

  return renderLayout({
    title: "Pricing & Pro Plans",
    description:
      "Compare Free and Pro plans for West Coast Plant Project: BC native plant guides, unlimited saved plants, garden bed designs, and greenhouse simulations.",
    canonicalUrl: "https://www.plantproject.ca/pricing",
    jsonLd: {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "WebPage",
          "@id": "https://www.plantproject.ca/pricing#webpage",
          url: "https://www.plantproject.ca/pricing",
          name: "Pricing & Pro Plans — West Coast Plant Project",
          description:
            "Compare Free and Pro plans for West Coast Plant Project: BC native plant guides, saved plants, garden bed designs, and greenhouse simulations.",
          inLanguage: "en-CA",
          isPartOf: { "@id": "https://www.plantproject.ca/#website" },
        },
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            {
              "@type": "ListItem",
              position: 1,
              name: "Home",
              item: "https://www.plantproject.ca/",
            },
            {
              "@type": "ListItem",
              position: 2,
              name: "Pricing",
              item: "https://www.plantproject.ca/pricing",
            },
          ],
        },
      ],
    },
    user: options.user,
    body,
    extraHead,
    enableAnalytics: true,
  });
}
