import { PLANS } from "../config/plans";
import type { AuthUser } from "../lib/auth";
import type { UserEntitlements } from "../lib/entitlements";
import {
  DEFAULT_PLAY_PACKAGE_NAME,
  DEFAULT_PLAY_PRODUCT_PRO_MONTHLY,
  DEFAULT_PLAY_PRODUCT_PRO_YEARLY,
  type PlayCatalogConfig,
} from "../lib/google-play";
import {
  AUTH_ASSET_VERSION,
  escapeHtml,
  renderAccountShell,
  renderLayout,
} from "./layout";

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-CA", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function getStatusPill(entitlements: UserEntitlements): {
  label: string;
  tone: "ok" | "warn" | "muted";
} {
  if (entitlements.status === "past_due") {
    if (entitlements.inGracePeriod) {
      return { label: "Past due — grace period", tone: "warn" };
    }
    return { label: "Past due", tone: "warn" };
  }
  if (entitlements.cancelAtPeriodEnd && entitlements.currentPeriodEnd) {
    return {
      label: `Cancels on ${formatDate(entitlements.currentPeriodEnd)}`,
      tone: "warn",
    };
  }
  if (entitlements.status === "active") {
    return { label: "Active", tone: "ok" };
  }
  if (entitlements.status === "trialing") {
    return { label: "Trialing", tone: "ok" };
  }
  if (entitlements.status === "canceled") {
    return { label: "Canceled", tone: "muted" };
  }
  return { label: "Free Plan", tone: "muted" };
}

function renderUsageBar(label: string, current: number, limit: number): string {
  const isUnlimited = !Number.isFinite(limit);
  const limitLabel = isUnlimited ? "Unlimited" : String(limit);
  const pct = isUnlimited
    ? 0
    : Math.min(
        100,
        Math.round((Math.max(0, current) / Math.max(1, limit)) * 100),
      );
  const atLimit = !isUnlimited && current >= limit;

  return `<div class="wcpp-usage-row">
    <div class="wcpp-usage-hdr">
      <span class="wcpp-usage-label">${escapeHtml(label)}</span>
      <span class="wcpp-usage-val">${escapeHtml(String(current))} / ${escapeHtml(limitLabel)}</span>
    </div>
    <div class="wcpp-usage-track" role="progressbar" aria-label="${escapeHtml(label)}" aria-valuenow="${escapeHtml(String(current))}" aria-valuemin="0"${isUnlimited ? "" : ` aria-valuemax="${escapeHtml(String(limit))}"`}>
      <div class="wcpp-usage-fill${atLimit ? " warn" : ""}" style="width:${isUnlimited ? "100%" : `${pct}%`};${isUnlimited ? "opacity:0.25;" : ""}"></div>
    </div>
  </div>`;
}

export function renderBillingPage(options: {
  user: AuthUser;
  entitlements: UserEntitlements;
  usage: { savedPlants: number; savedGardenBeds: number };
  checkoutSuccess: boolean;
  checkoutProvider?: string | null;
  playConfig?: PlayCatalogConfig;
}): string {
  const { entitlements, usage } = options;
  const playConfig: PlayCatalogConfig = options.playConfig ?? {
    packageName: DEFAULT_PLAY_PACKAGE_NAME,
    products: {
      month: DEFAULT_PLAY_PRODUCT_PRO_MONTHLY,
      year: DEFAULT_PLAY_PRODUCT_PRO_YEARLY,
    },
    manageUrl: `https://play.google.com/store/account/subscriptions?package=${DEFAULT_PLAY_PACKAGE_NAME}`,
    configured: false,
  };
  const plan = PLANS[entitlements.effectivePlanId];
  const pill = getStatusPill(entitlements);
  const isGooglePlaySub = entitlements.billingProvider === "google_play";
  const isLifetime = entitlements.billingProvider === "lifetime";

  const providerLabel = isGooglePlaySub
    ? "Google Play (Android & Web Synced)"
    : isLifetime
      ? "Lifetime Member"
      : entitlements.hasStripeCustomer ||
          entitlements.billingProvider === "stripe"
        ? "Stripe (Web & Android Synced)"
        : "—";

  const renewalLabel = entitlements.cancelAtPeriodEnd
    ? "Pro Access Until"
    : "Next Renewal";
  const renewalValue = entitlements.currentPeriodEnd
    ? formatDate(entitlements.currentPeriodEnd)
    : "—";

  const intervalLabel =
    entitlements.interval === "year"
      ? `Yearly (${plan.yearlyPriceDisplay})`
      : entitlements.interval === "month"
        ? `Monthly (${plan.monthlyPriceDisplay})`
        : plan.monthlyPriceDisplay;

  const successBanner = options.checkoutSuccess
    ? options.checkoutProvider === "google_play"
      ? `<div class="wcpp-banner wcpp-banner-info" role="status">
          <strong>Thank you for upgrading via Google Play!</strong> Your Plant Project Pro subscription is now active on both the Android app and www.plantproject.ca.
        </div>`
      : `<div class="wcpp-banner wcpp-banner-info" role="status">
          <strong>Thank you for upgrading!</strong> Your payment was received by Stripe. Subscription status updates automatically via webhook — if your plan still shows Free, <a href="/settings/billing" style="color:inherit;font-weight:800;">refresh status</a> in a moment.
        </div>`
    : "";

  const pastDueBanner =
    entitlements.status === "past_due" && entitlements.inGracePeriod
      ? `<div class="wcpp-banner wcpp-banner-warn" role="alert">
          <strong>Payment past due:</strong> You are in a 3-day grace period (until ${escapeHtml(formatDate(entitlements.gracePeriodEndsAt))}). Please update your payment method in ${isGooglePlaySub ? "Google Play" : "the Stripe Billing Portal"} to keep Pro access uninterrupted.
        </div>`
      : "";

  const extraHead = `<style>
    .wcpp-billing-wrap { width: 100%; display: flex; flex-direction: column; gap: 1.25rem; }
    .wcpp-billing-card {
      background: var(--card-bg); border: 1px solid var(--border-soft);
      border-radius: 16px; padding: 1.75rem; box-shadow: var(--shadow-card);
    }
    .wcpp-billing-top {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
      gap: 0.75rem; margin-bottom: 1.25rem;
    }
    .wcpp-billing-top h1 { margin: 0; font-size: 1.5rem; font-weight: 800; }
    .wcpp-pill {
      display: inline-flex; align-items: center; gap: 0.35rem;
      padding: 0.28rem 0.75rem; border-radius: 999px; font-size: 0.8rem; font-weight: 800;
    }
    .wcpp-pill.ok { background: rgba(22, 101, 52, 0.14); color: var(--hdr-primary); }
    .wcpp-pill.warn { background: rgba(217, 119, 6, 0.16); color: #b45309; }
    html.dark-mode .wcpp-pill.warn, body.dark-mode .wcpp-pill.warn { color: #fbbf24; }
    .wcpp-pill.muted { background: rgba(148, 163, 184, 0.2); color: var(--text-muted); }
    .wcpp-ref-card { padding: 0; overflow: hidden; }
    .wcpp-ref-hero {
      padding: 1.5rem 1.75rem 1.35rem;
      background: linear-gradient(135deg, rgba(22, 101, 52, 0.1) 0%, rgba(15, 118, 110, 0.08) 100%);
      border-bottom: 1px solid var(--border-soft);
    }
    html.dark-mode .wcpp-ref-hero, body.dark-mode .wcpp-ref-hero {
      background: linear-gradient(135deg, rgba(22, 101, 52, 0.28) 0%, rgba(15, 118, 110, 0.2) 100%);
    }
    .wcpp-ref-hero-top {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
      gap: 0.65rem; margin-bottom: 0.55rem;
    }
    .wcpp-ref-title-wrap { display: inline-flex; align-items: center; gap: 0.55rem; }
    .wcpp-ref-icon {
      width: 34px; height: 34px; border-radius: 10px; flex-shrink: 0;
      display: inline-flex; align-items: center; justify-content: center;
      background: #1b4332; color: #ecfdf5;
    }
    .wcpp-ref-hero h2 {
      margin: 0; font-family: var(--wcpp-serif, Fraunces, Georgia, serif);
      font-size: 1.25rem; font-weight: 800; line-height: 1.25;
    }
    .wcpp-ref-desc { margin: 0; font-size: 0.88rem; line-height: 1.55; color: var(--text-muted); max-width: 62ch; }
    .wcpp-ref-inner { padding: 1.4rem 1.75rem 1.6rem; display: flex; flex-direction: column; gap: 1.2rem; }
    .wcpp-ref-kpis {
      display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.75rem;
    }
    .wcpp-ref-kpi {
      padding: 0.85rem 0.95rem; border-radius: 12px;
      background: var(--page-bg); border: 1px solid var(--border-soft);
    }
    .wcpp-ref-kpi-label {
      font-size: 0.72rem; font-weight: 800; text-transform: uppercase;
      letter-spacing: 0.04em; color: var(--text-muted); margin-bottom: 0.25rem;
    }
    .wcpp-ref-kpi-val { font-size: 1.25rem; font-weight: 800; color: var(--text-main); line-height: 1.2; }
    .wcpp-ref-kpi-val.accent { color: var(--hdr-primary, #166534); }
    .wcpp-ref-progress-box {
      padding: 0.95rem 1.1rem; border-radius: 12px;
      background: var(--page-bg); border: 1px solid var(--border-soft);
    }
    .wcpp-ref-progress-hdr {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
      gap: 0.4rem; margin-bottom: 0.55rem; font-size: 0.84rem; font-weight: 700;
    }
    .wcpp-ref-progress-sub { font-size: 0.78rem; font-weight: 600; color: var(--text-muted); }
    .wcpp-ref-track {
      height: 10px; border-radius: 999px; background: var(--border-soft); overflow: hidden;
    }
    .wcpp-ref-fill {
      height: 100%; width: 0%; border-radius: 999px;
      background: linear-gradient(90deg, #166534 0%, #0f766e 100%);
      transition: width 0.35s ease;
    }
    .wcpp-ref-link-row {
      display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: stretch;
    }
    .wcpp-ref-input {
      flex: 1 1 240px; min-width: 0; padding: 0.6rem 0.85rem;
      border: 1px solid var(--border-soft); border-radius: 10px;
      background: var(--page-bg); color: var(--text-main);
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.84rem;
    }
    .wcpp-ref-btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 0.4rem;
      padding: 0.6rem 1rem; border-radius: 10px; cursor: pointer;
      font-family: inherit; font-weight: 700; font-size: 0.84rem;
      transition: filter 0.15s ease, background 0.15s ease; white-space: nowrap;
    }
    .wcpp-ref-btn.primary {
      border: 1px solid #166534;
      background: linear-gradient(135deg, #166534 0%, #0f766e 100%);
      color: #fff;
    }
    .wcpp-ref-btn.primary:hover { filter: brightness(1.06); }
    .wcpp-ref-btn.secondary {
      border: 1px solid var(--border-soft); background: var(--card-bg); color: var(--text-main);
    }
    .wcpp-ref-btn.secondary:hover { background: var(--page-bg); }
    .wcpp-ref-steps {
      display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.75rem;
      padding-top: 1rem; border-top: 1px solid var(--border-soft);
    }
    .wcpp-ref-step { display: flex; align-items: flex-start; gap: 0.55rem; }
    .wcpp-ref-step-num {
      width: 22px; height: 22px; border-radius: 999px; flex-shrink: 0;
      display: inline-flex; align-items: center; justify-content: center;
      background: rgba(22, 101, 52, 0.14); color: var(--hdr-primary, #166534);
      font-size: 0.74rem; font-weight: 800; margin-top: 1px;
    }
    .wcpp-ref-step strong { display: block; font-size: 0.82rem; font-weight: 800; margin-bottom: 0.12rem; }
    .wcpp-ref-step span { display: block; font-size: 0.78rem; line-height: 1.4; color: var(--text-muted); }
    .wcpp-ref-status { font-size: 0.86rem; color: var(--text-muted); margin: 0; }
    .wcpp-ref-status.err { color: #b91c1c; }
    html.dark-mode .wcpp-ref-status.err, body.dark-mode .wcpp-ref-status.err { color: #fca5a5; }
    @media (max-width: 640px) {
      .wcpp-ref-hero, .wcpp-ref-inner { padding-left: 1.15rem; padding-right: 1.15rem; }
      .wcpp-ref-kpis, .wcpp-ref-steps { grid-template-columns: 1fr; }
    }
    .wcpp-meta-grid {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
      gap: 1rem; padding: 1rem; border-radius: 12px;
      background: var(--page-bg); border: 1px solid var(--border-soft); margin-bottom: 1.25rem;
    }
    .wcpp-meta-item dt { font-size: 0.76rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-muted); margin-bottom: 0.25rem; }
    .wcpp-meta-item dd { margin: 0; font-size: 1rem; font-weight: 800; }
    .wcpp-billing-actions { display: flex; flex-wrap: wrap; gap: 0.75rem; }
    .wcpp-billing-actions .wcpp-btn { width: auto; flex: 1 1 220px; }
    .wcpp-usage-title { margin: 0 0 1rem; font-size: 1.15rem; font-weight: 800; }
    .wcpp-usage-row { margin-bottom: 1rem; }
    .wcpp-usage-row:last-child { margin-bottom: 0; }
    .wcpp-usage-hdr { display: flex; justify-content: space-between; font-size: 0.9rem; font-weight: 700; margin-bottom: 0.4rem; }
    .wcpp-usage-val { color: var(--text-muted); }
    .wcpp-usage-track { height: 10px; border-radius: 999px; background: var(--border-soft); overflow: hidden; }
    .wcpp-usage-fill { height: 100%; border-radius: 999px; background: var(--hdr-primary); transition: width 0.2s ease; }
    .wcpp-usage-fill.warn { background: #d97706; }
    .wcpp-portal-err { margin-top: 0.75rem; color: #dc2626; font-size: 0.86rem; font-weight: 700; display: none; }
  </style>`;

  const body = `<div class="wcpp-billing-wrap">
    ${successBanner}
    ${pastDueBanner}

    <section class="wcpp-billing-card" aria-label="Subscription overview">
      <div class="wcpp-billing-top">
        <h1>Billing &amp; Subscription</h1>
        <span class="wcpp-pill ${pill.tone}">${escapeHtml(pill.label)}</span>
      </div>

      <dl class="wcpp-meta-grid">
        <div class="wcpp-meta-item">
          <dt>Current Plan</dt>
          <dd>${escapeHtml(plan.name)}</dd>
        </div>
        <div class="wcpp-meta-item">
          <dt>Billing Rate</dt>
          <dd>${escapeHtml(intervalLabel)}</dd>
        </div>
        <div class="wcpp-meta-item">
          <dt>${escapeHtml(renewalLabel)}</dt>
          <dd>${escapeHtml(renewalValue)}</dd>
        </div>
        <div class="wcpp-meta-item">
          <dt>Billing Provider</dt>
          <dd>${escapeHtml(providerLabel)}</dd>
        </div>
      </dl>

      <div class="wcpp-billing-actions">
        ${
          isGooglePlaySub
            ? `<a class="wcpp-btn wcpp-btn-primary" href="${escapeHtml(playConfig.manageUrl)}" target="_blank" rel="noopener noreferrer">Manage Subscription in Google Play</a>`
            : `<button type="button" class="wcpp-btn wcpp-btn-primary" id="wcppPortalBtn">Manage Subscription &amp; Invoices</button>`
        }
        <button type="button" class="wcpp-btn wcpp-btn-secondary" id="wcppBillingPlaySyncBtn" style="display:none;">
          Sync Google Play Purchase
        </button>
        ${
          entitlements.isPro
            ? `<a class="wcpp-btn wcpp-btn-secondary" href="/pricing">View Plan Details</a>`
            : `<a class="wcpp-btn wcpp-btn-secondary" href="/pricing">Upgrade to ${escapeHtml(PLANS.pro.name)}</a>`
        }
      </div>
      <div class="wcpp-portal-err" id="wcppPortalErr" role="alert"></div>
    </section>

    <section class="wcpp-billing-card" aria-label="Plan usage">
      <h2 class="wcpp-usage-title">Current Garden Usage</h2>
      ${renderUsageBar("Saved Plants", usage.savedPlants, plan.entitlements.maxSavedPlants)}
      ${renderUsageBar("Saved Garden Beds", usage.savedGardenBeds, plan.entitlements.maxSavedGardenBeds)}
    </section>

    <section class="wcpp-billing-card wcpp-ref-card" id="referrals" aria-labelledby="wcppRefHeading">
      <div class="wcpp-ref-hero">
        <div class="wcpp-ref-hero-top">
          <div class="wcpp-ref-title-wrap">
            <span class="wcpp-ref-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 12 20 22 4 22 4 12"></polyline><rect x="2" y="7" width="20" height="5"></rect><line x1="12" y1="22" x2="12" y2="7"></line><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z"></path><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"></path></svg>
            </span>
            <h2 id="wcppRefHeading">Share Plant Project Pro — Earn $3 CAD</h2>
          </div>
          <span class="wcpp-pill ok">$3 CAD / referral · Stackable</span>
        </div>
        <p class="wcpp-ref-desc">
          Invite fellow BC gardeners to Plant Project Pro. When a friend subscribes on the web, you automatically earn a <strong>$3 CAD credit</strong> (50% off a month). Stack two for a free month, or bank credits toward your annual renewal.
        </p>
      </div>

      <div class="wcpp-ref-inner">
        <div id="wcppRefLoading" class="wcpp-ref-status" role="status">Loading your referral link…</div>
        <div id="wcppRefError" class="wcpp-ref-status err" role="alert" style="display:none;"></div>

        <div id="wcppRefBody" style="display:none;flex-direction:column;gap:1.15rem;">
          <div class="wcpp-ref-kpis" aria-live="polite">
            <div class="wcpp-ref-kpi">
              <div class="wcpp-ref-kpi-label">Friends Signed Up</div>
              <div class="wcpp-ref-kpi-val" id="wcppRefSignedUp">0</div>
            </div>
            <div class="wcpp-ref-kpi">
              <div class="wcpp-ref-kpi-label">Paid Referrals</div>
              <div class="wcpp-ref-kpi-val" id="wcppRefCredited">0</div>
            </div>
            <div class="wcpp-ref-kpi">
              <div class="wcpp-ref-kpi-label">Credits Earned</div>
              <div class="wcpp-ref-kpi-val accent" id="wcppRefTotalCad">$0.00 CAD</div>
            </div>
          </div>

          <div class="wcpp-ref-progress-box">
            <div class="wcpp-ref-progress-hdr">
              <span id="wcppRefProgressTitle">Next free month: 0 of 2 paid referrals</span>
              <span class="wcpp-ref-progress-sub" id="wcppRefProgressSub">$6.00 CAD = 1 free month</span>
            </div>
            <div class="wcpp-ref-track" role="progressbar" aria-label="Progress toward a free month" aria-valuemin="0" aria-valuemax="2" aria-valuenow="0" id="wcppRefTrack">
              <div class="wcpp-ref-fill" id="wcppRefFill"></div>
            </div>
          </div>

          <div>
            <label for="wcppRefLinkInput" style="display:block;font-size:0.78rem;font-weight:800;text-transform:uppercase;letter-spacing:0.04em;color:var(--text-muted);margin-bottom:0.4rem;">Your Personal Referral Link</label>
            <div class="wcpp-ref-link-row">
              <input id="wcppRefLinkInput" class="wcpp-ref-input" type="text" readonly aria-label="Your personal referral link" value="" />
              <button id="wcppRefCopyBtn" type="button" class="wcpp-ref-btn primary">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                <span id="wcppRefCopyLabel">Copy link</span>
              </button>
              <button id="wcppRefShareBtn" type="button" class="wcpp-ref-btn secondary">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line></svg>
                <span id="wcppRefShareLabel">Share</span>
              </button>
              <button id="wcppRefMsgBtn" type="button" class="wcpp-ref-btn secondary">
                <span id="wcppRefMsgLabel">Copy message</span>
              </button>
            </div>
          </div>

          <div class="wcpp-ref-steps" aria-label="How referrals work">
            <div class="wcpp-ref-step">
              <span class="wcpp-ref-step-num">1</span>
              <div><strong>Share your link</strong><span>Send to a friend by text, email, or gardening group.</span></div>
            </div>
            <div class="wcpp-ref-step">
              <span class="wcpp-ref-step-num">2</span>
              <div><strong>Friend joins Pro</strong><span>They sign up with your link and subscribe to Pro.</span></div>
            </div>
            <div class="wcpp-ref-step">
              <span class="wcpp-ref-step-num">3</span>
              <div><strong>Earn $3 CAD credit</strong><span>Applied automatically to your Web (Stripe) bill.</span></div>
            </div>
          </div>
        </div>
      </div>
    </section>
  </div>
  <script src="/js/wcpp-play-billing.js?v=${AUTH_ASSET_VERSION}"></script>
  <script>
    (function () {
      var refLoading = document.getElementById("wcppRefLoading");
      var refError = document.getElementById("wcppRefError");
      var refBody = document.getElementById("wcppRefBody");
      var refInput = document.getElementById("wcppRefLinkInput");
      var refCopyBtn = document.getElementById("wcppRefCopyBtn");
      var refCopyLabel = document.getElementById("wcppRefCopyLabel");
      var refShareBtn = document.getElementById("wcppRefShareBtn");
      var refMsgBtn = document.getElementById("wcppRefMsgBtn");
      var refMsgLabel = document.getElementById("wcppRefMsgLabel");
      var elSignedUp = document.getElementById("wcppRefSignedUp");
      var elCredited = document.getElementById("wcppRefCredited");
      var elTotalCad = document.getElementById("wcppRefTotalCad");
      var elProgTitle = document.getElementById("wcppRefProgressTitle");
      var elProgSub = document.getElementById("wcppRefProgressSub");
      var elTrack = document.getElementById("wcppRefTrack");
      var elFill = document.getElementById("wcppRefFill");

      function formatCad(cents) {
        var amount = (Number(cents) || 0) / 100;
        return "$" + amount.toFixed(2) + " CAD";
      }

      function copyText(text, labelEl, idleText) {
        if (!text) return;
        var done = function () {
          if (labelEl) labelEl.textContent = "Copied!";
          setTimeout(function () {
            if (labelEl) labelEl.textContent = idleText;
          }, 2000);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(done).catch(function () {
            if (refInput) { refInput.select(); try { document.execCommand("copy"); } catch (_) {} }
            done();
          });
        } else {
          if (refInput) { refInput.select(); try { document.execCommand("copy"); } catch (_) {} }
          done();
        }
      }

      if (refBody && refInput) {
        fetch("/api/account/referrals", { credentials: "same-origin" })
          .then(function (res) {
            if (!res.ok) throw new Error("Unable to load referral details right now.");
            return res.json();
          })
          .then(function (data) {
            var code = data && typeof data.referralCode === "string" ? data.referralCode.trim() : "";
            if (!code) throw new Error("Referral link is not available yet.");
            var shareUrl = window.location.origin + "/?ref=" + encodeURIComponent(code);
            refInput.value = shareUrl;

            var credited = Number(data.creditedCount) || 0;
            var signedUp = Number(data.signedUpCount) || 0;
            var totalCents = Number(data.totalCreditedCents) || 0;

            if (elSignedUp) elSignedUp.textContent = String(signedUp);
            if (elCredited) elCredited.textContent = String(credited);
            if (elTotalCad) elTotalCad.textContent = formatCad(totalCents);

            var freeMonths = Math.floor(credited / 2);
            var stepInCycle = credited % 2;
            var pct = credited > 0 && stepInCycle === 0 ? 100 : stepInCycle * 50;
            if (elFill) elFill.style.width = pct + "%";
            if (elTrack) elTrack.setAttribute("aria-valuenow", String(stepInCycle));
            if (elProgTitle) {
              if (credited === 0) {
                elProgTitle.textContent = "Next free month: 0 of 2 paid referrals";
              } else if (stepInCycle === 0) {
                elProgTitle.textContent = freeMonths + " free " + (freeMonths === 1 ? "month" : "months") + " earned! Keep stacking credits.";
              } else {
                elProgTitle.textContent = "1 more paid referral for your next free month!";
              }
            }
            if (elProgSub) {
              elProgSub.textContent = freeMonths > 0
                ? formatCad(totalCents) + " banked total"
                : "$6.00 CAD = 1 free month";
            }

            if (refLoading) refLoading.style.display = "none";
            refBody.style.display = "flex";
          })
          .catch(function (err) {
            if (refLoading) refLoading.style.display = "none";
            if (refError) {
              refError.textContent = (err && err.message) ? err.message : "Referral summary is temporarily unavailable.";
              refError.style.display = "block";
            }
          });
      }

      if (refCopyBtn && refInput) {
        refCopyBtn.addEventListener("click", function () {
          copyText(refInput.value, refCopyLabel, "Copy link");
        });
      }

      if (refMsgBtn && refInput) {
        refMsgBtn.addEventListener("click", function () {
          if (!refInput.value) return;
          var msg = "I've been using West Coast Plant Project to plan my BC garden — check it out with my invite link: " + refInput.value;
          copyText(msg, refMsgLabel, "Copy message");
        });
      }

      if (refShareBtn && refInput) {
        refShareBtn.addEventListener("click", function () {
          var url = refInput.value;
          if (!url) return;
          var text = "Plan your BC garden with West Coast Plant Project:";
          if (navigator.share) {
            navigator.share({ title: "West Coast Plant Project", text: text, url: url }).catch(function () {});
          } else {
            window.location.href = "mailto:?subject=" + encodeURIComponent("Join me on West Coast Plant Project") + "&body=" + encodeURIComponent(text + " " + url);
          }
        });
      }
    })();

    (function () {
      var portalBtn = document.getElementById("wcppPortalBtn");
      var syncBtn = document.getElementById("wcppBillingPlaySyncBtn");
      var errEl = document.getElementById("wcppPortalErr");
      var playBilling = window.WCPPPlayBilling || null;

      if (playBilling) {
        if (playBilling.isTwa() && portalBtn && !${JSON.stringify(entitlements.hasStripeCustomer)}) {
          portalBtn.style.display = "none";
        }
        playBilling.isPlayBillingAvailable().then(function (ok) {
          if (ok && syncBtn) {
            syncBtn.style.display = "inline-flex";
          }
        }).catch(function () {});
      }

      if (syncBtn && playBilling) {
        syncBtn.addEventListener("click", async function () {
          if (errEl) { errEl.style.display = "none"; errEl.textContent = ""; }
          var orig = syncBtn.textContent;
          syncBtn.disabled = true;
          syncBtn.textContent = "Syncing with Google Play...";
          try {
            await playBilling.restorePurchases();
            window.location.reload();
          } catch (err) {
            syncBtn.disabled = false;
            syncBtn.textContent = orig;
            if (errEl) {
              errEl.textContent = err && err.message ? err.message : "Could not sync Google Play purchase.";
              errEl.style.display = "block";
            }
          }
        });
      }

      if (!portalBtn) return;

      portalBtn.addEventListener("click", async function () {
        if (errEl) { errEl.style.display = "none"; errEl.textContent = ""; }
        var origText = portalBtn.textContent;
        portalBtn.disabled = true;
        portalBtn.textContent = "Opening Stripe Portal...";
        try {
          var res = await fetch("/api/billing/portal", {
            method: "POST",
            headers: { "Content-Type": "application/json" }
          });
          var data = await res.json().catch(function () { return {}; });
          if (!res.ok || !data.url) {
            throw new Error(data.error || "Unable to open billing portal.");
          }
          window.location.href = data.url;
        } catch (err) {
          portalBtn.disabled = false;
          portalBtn.textContent = origText;
          if (errEl) {
            errEl.textContent = err && err.message ? err.message : "Failed to open billing portal.";
            errEl.style.display = "block";
          }
        }
      });
    })();
  </script>`;

  return renderLayout({
    title: "Billing & Subscription",
    user: options.user,
    body: renderAccountShell({
      user: options.user,
      activeNav: "billing",
      content: body,
    }),
    extraHead,
  });
}
