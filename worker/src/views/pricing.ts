import { PLANS } from "../config/plans";
import type { AuthUser } from "../lib/auth";
import type { UserEntitlements } from "../lib/entitlements";
import { escapeHtml, renderLayout } from "./layout";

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
}): string {
  const freePlan = PLANS.free;
  const proPlan = PLANS.pro;
  const isSignedIn = Boolean(options.user);
  const currentPlanId = options.entitlements?.effectivePlanId ?? "free";
  const isPro = Boolean(options.entitlements?.isPro);

  const freeBadge =
    isSignedIn && currentPlanId === "free"
      ? '<span class="wcpp-plan-badge">Current Plan</span>'
      : "";
  const proBadge =
    isSignedIn && isPro
      ? '<span class="wcpp-plan-badge wcpp-plan-badge-pro">Current Plan</span>'
      : '<span class="wcpp-plan-badge wcpp-plan-badge-accent">Best for Active Gardeners</span>';

  const canceledBanner = options.checkoutCanceled
    ? `<div class="wcpp-banner wcpp-banner-info" role="status">
        Checkout was canceled — no charges were made. You can upgrade whenever you're ready.
      </div>`
    : "";

  const proCtaHtml = !isSignedIn
    ? `<a class="wcpp-btn wcpp-btn-primary" href="/login?callbackUrl=%2Fpricing">Sign in to Upgrade</a>`
    : isPro
      ? `<a class="wcpp-btn wcpp-btn-secondary" href="/settings/billing">Manage Subscription</a>`
      : `<button type="button" class="wcpp-btn wcpp-btn-primary" id="wcppCheckoutBtn" data-plan-id="${escapeHtml(proPlan.id)}">Upgrade to ${escapeHtml(proPlan.name)}</button>`;

  const freeCtaHtml = !isSignedIn
    ? `<a class="wcpp-btn wcpp-btn-secondary" href="/login?callbackUrl=%2Fpricing">Get Started Free</a>`
    : currentPlanId === "free"
      ? `<a class="wcpp-btn wcpp-btn-secondary" href="/settings/billing">View Usage &amp; Billing</a>`
      : `<a class="wcpp-btn wcpp-btn-secondary" href="/settings/billing">Manage Plan</a>`;

  const extraHead = `<style>
    .wcpp-pricing-wrap { width: 100%; max-width: 920px; margin: 0 auto; }
    .wcpp-pricing-hero { text-align: center; margin-bottom: 1.75rem; }
    .wcpp-pricing-hero h1 { margin: 0 0 0.5rem; font-size: 2rem; font-weight: 800; letter-spacing: -0.02em; }
    .wcpp-pricing-hero p { margin: 0 auto; max-width: 580px; color: var(--text-muted); font-size: 1rem; line-height: 1.5; }
    .wcpp-interval-wrap { display: flex; justify-content: center; margin: 1.5rem 0 2rem; }
    .wcpp-interval-toggle {
      display: inline-flex; align-items: center; gap: 0.25rem;
      background: var(--card-bg); border: 1px solid var(--border-soft);
      border-radius: 999px; padding: 0.25rem; box-shadow: var(--shadow-card);
    }
    .wcpp-interval-btn {
      border: 0; background: transparent; color: var(--text-muted);
      font: inherit; font-size: 0.9rem; font-weight: 700;
      padding: 0.5rem 1.05rem; border-radius: 999px; cursor: pointer;
      display: inline-flex; align-items: center; gap: 0.45rem;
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
      <p>Start free with generous local garden planning tools, or upgrade to ${escapeHtml(proPlan.name)} for unlimited saved plants, beds, duplication, and printable exports.</p>
    </div>

    <div class="wcpp-interval-wrap">
      <div class="wcpp-interval-toggle" role="group" aria-label="Billing interval">
        <button type="button" class="wcpp-interval-btn" id="wcppIntervalMonth" data-interval="month" aria-pressed="false">Monthly</button>
        <button type="button" class="wcpp-interval-btn" id="wcppIntervalYear" data-interval="year" aria-pressed="true">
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
            <li class="wcpp-feat-item muted"><span class="wcpp-feat-icon">${MINUS_ICON}</span><span>Garden Bed Duplication</span></li>
            <li class="wcpp-feat-item muted"><span class="wcpp-feat-icon">${MINUS_ICON}</span><span>Garden Plan Export</span></li>
          </ul>
        </div>
        <div>${freeCtaHtml}</div>
      </section>

      <section class="wcpp-plan-card pro" aria-label="${escapeHtml(proPlan.name)} plan">
        <div>
          <div class="wcpp-plan-top">
            <h2 class="wcpp-plan-name">${escapeHtml(proPlan.name)}</h2>
            ${proBadge}
          </div>
          <div class="wcpp-plan-price">
            <span class="wcpp-plan-amount" id="wcppProAmount" data-month="${escapeHtml(proPlan.monthlyPriceDisplay)}" data-year="${escapeHtml(proPlan.yearlyPriceDisplay)}">${escapeHtml(proPlan.yearlyPriceDisplay)}</span>
            <span class="wcpp-plan-period" id="wcppProPeriod">/ year</span>
          </div>
          <p class="wcpp-plan-sub" id="wcppProSub">Billed annually in ${escapeHtml(proPlan.currency)} (save ~${escapeHtml(String(proPlan.yearlySavingsPercent))}% vs monthly).</p>
          <ul class="wcpp-feat-list">
            <li class="wcpp-feat-item"><span class="wcpp-feat-icon">${CHECK_ICON}</span><span><strong>${escapeHtml(formatLimit(proPlan.entitlements.maxSavedPlants))}</strong> Saved Plants</span></li>
            <li class="wcpp-feat-item"><span class="wcpp-feat-icon">${CHECK_ICON}</span><span><strong>${escapeHtml(formatLimit(proPlan.entitlements.maxSavedGardenBeds))}</strong> Saved Garden Beds</span></li>
            <li class="wcpp-feat-item"><span class="wcpp-feat-icon">${CHECK_ICON}</span><span>One-Click Garden Bed Duplication</span></li>
            <li class="wcpp-feat-item"><span class="wcpp-feat-icon">${CHECK_ICON}</span><span>Full Garden Plan Export</span></li>
          </ul>
        </div>
        <div>
          ${proCtaHtml}
          <div class="wcpp-checkout-err" id="wcppCheckoutErr" role="alert"></div>
        </div>
      </section>
    </div>

    <section class="wcpp-faq" aria-label="Billing FAQ">
      <h2>Gardening Billing FAQ</h2>
      <div class="wcpp-faq-grid">
        <div class="wcpp-faq-item">
          <h3>What happens to my plants if I cancel?</h3>
          <p>Nothing is ever deleted. You keep full read and edit access to all existing saved plants and beds; Free limits only apply when creating new items.</p>
        </div>
        <div class="wcpp-faq-item">
          <h3>Are prices in Canadian Dollars?</h3>
          <p>Yes — all ${escapeHtml(proPlan.name)} subscriptions are billed in ${escapeHtml(proPlan.currency)} through Stripe.</p>
        </div>
        <div class="wcpp-faq-item">
          <h3>Can I switch or cancel anytime?</h3>
          <p>Yes. Visit Settings &rarr; Billing anytime to open the Stripe Billing Portal, download invoices, switch intervals, or cancel with one click.</p>
        </div>
      </div>
    </section>
  </div>
  <script>
    (function () {
      var selectedInterval = "year";
      var btnMonth = document.getElementById("wcppIntervalMonth");
      var btnYear = document.getElementById("wcppIntervalYear");
      var amountEl = document.getElementById("wcppProAmount");
      var periodEl = document.getElementById("wcppProPeriod");
      var subEl = document.getElementById("wcppProSub");
      var checkoutBtn = document.getElementById("wcppCheckoutBtn");
      var errEl = document.getElementById("wcppCheckoutErr");

      function updateInterval(next) {
        selectedInterval = next;
        if (btnMonth) btnMonth.setAttribute("aria-pressed", next === "month" ? "true" : "false");
        if (btnYear) btnYear.setAttribute("aria-pressed", next === "year" ? "true" : "false");
        if (amountEl) amountEl.textContent = next === "month" ? amountEl.getAttribute("data-month") : amountEl.getAttribute("data-year");
        if (periodEl) periodEl.textContent = next === "month" ? "/ month" : "/ year";
        if (subEl) {
          subEl.textContent = next === "month"
            ? "Billed monthly in ${escapeHtml(proPlan.currency)}. Cancel anytime."
            : "Billed annually in ${escapeHtml(proPlan.currency)} (save ~${escapeHtml(String(proPlan.yearlySavingsPercent))}% vs monthly).";
        }
      }

      if (btnMonth) btnMonth.addEventListener("click", function () { updateInterval("month"); });
      if (btnYear) btnYear.addEventListener("click", function () { updateInterval("year"); });

      if (checkoutBtn) {
        checkoutBtn.addEventListener("click", async function () {
          if (errEl) { errEl.style.display = "none"; errEl.textContent = ""; }
          var origText = checkoutBtn.textContent;
          checkoutBtn.disabled = true;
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
            if (errEl) {
              errEl.textContent = err && err.message ? err.message : "Checkout failed.";
              errEl.style.display = "block";
            }
          }
        });
      }
    })();
  </script>`;

  return renderLayout({
    title: "Pricing",
    user: options.user,
    body,
    extraHead,
  });
}
