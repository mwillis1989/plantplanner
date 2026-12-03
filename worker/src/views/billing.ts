import { PLANS } from "../config/plans";
import type { AuthUser } from "../lib/auth";
import type { UserEntitlements } from "../lib/entitlements";
import { escapeHtml, renderAccountShell, renderLayout } from "./layout";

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
}): string {
  const { entitlements, usage } = options;
  const plan = PLANS[entitlements.effectivePlanId];
  const pill = getStatusPill(entitlements);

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
    ? `<div class="wcpp-banner wcpp-banner-info" role="status">
        <strong>Thank you for upgrading!</strong> Your payment was received by Stripe. Subscription status updates automatically via webhook — if your plan still shows Free, <a href="/settings/billing" style="color:inherit;font-weight:800;">refresh status</a> in a moment.
      </div>`
    : "";

  const pastDueBanner =
    entitlements.status === "past_due" && entitlements.inGracePeriod
      ? `<div class="wcpp-banner wcpp-banner-warn" role="alert">
          <strong>Payment past due:</strong> You are in a 3-day grace period (until ${escapeHtml(formatDate(entitlements.gracePeriodEndsAt))}). Please update your payment method in the Stripe Billing Portal to keep Pro access uninterrupted.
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
      </dl>

      <div class="wcpp-billing-actions">
        <button type="button" class="wcpp-btn wcpp-btn-primary" id="wcppPortalBtn">
          Manage Subscription &amp; Invoices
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
  </div>
  <script>
    (function () {
      var portalBtn = document.getElementById("wcppPortalBtn");
      var errEl = document.getElementById("wcppPortalErr");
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
