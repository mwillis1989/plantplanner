import type { AuthUser } from "../lib/auth";
import { escapeHtml, renderLayout } from "./layout";

export function renderOnboardingPage(user: AuthUser): string {
  const displayName = escapeHtml(user.name ?? "");
  const email = escapeHtml(user.email);

  const body = `
    <section class="wcpp-card" style="max-width: 520px;" aria-labelledby="onboardingHeading">
      <div style="display:flex;align-items:center;gap:0.65rem;margin-bottom:0.75rem;">
        <span style="display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;border-radius:12px;background:rgba(22,101,52,0.12);color:#166534;">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"></path><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"></path></svg>
        </span>
        <div>
          <h1 id="onboardingHeading" style="margin:0;font-size:1.35rem;font-weight:800;">Welcome to West Coast Plant Project</h1>
          <p style="margin:0.15rem 0 0;color:var(--text-muted);font-size:0.88rem;">Signed in as ${email}</p>
        </div>
      </div>

      <p style="margin:0 0 1.25rem;color:var(--text-muted);font-size:0.93rem;line-height:1.5;">
        Confirm how you'd like to be greeted and jump straight into planning your Pacific Northwest garden.
      </p>

      <form method="POST" action="/onboarding" style="display:flex;flex-direction:column;gap:1rem;">
        <div>
          <label for="displayName" style="display:block;font-weight:700;font-size:0.9rem;margin-bottom:0.35rem;">Display name</label>
          <input
            id="displayName"
            name="displayName"
            type="text"
            maxlength="80"
            value="${displayName}"
            placeholder="Your name"
            style="width:100%;padding:0.7rem 0.85rem;border-radius:10px;border:1px solid var(--border-soft);background:var(--page-bg);color:var(--text-main);font-family:inherit;font-size:0.95rem;"
          />
        </div>

        <label style="display:flex;align-items:flex-start;gap:0.65rem;padding:0.85rem;border-radius:12px;border:1px solid var(--border-soft);background:var(--page-bg);cursor:pointer;">
          <input
            type="checkbox"
            name="newsletterOptIn"
            value="1"
            style="margin-top:0.2rem;width:18px;height:18px;accent-color:#166534;flex-shrink:0;"
          />
          <span style="font-size:0.9rem;line-height:1.45;color:var(--text-main);">
            Send me seasonal planting tips &amp; garden updates <span style="color:var(--text-muted);">(unsubscribe anytime)</span>
          </span>
        </label>

        <div style="display:flex;flex-direction:column;gap:0.6rem;margin-top:0.25rem;">
          <button type="submit" name="next" value="/garden.html" class="wcpp-btn wcpp-btn-primary">
            Open Garden Bed Designer
          </button>
          <button type="submit" name="next" value="/plant-planner.html" class="wcpp-btn wcpp-btn-secondary">
            Explore Plant Catalog
          </button>
          <button type="submit" name="action" value="skip" class="wcpp-btn wcpp-btn-secondary" style="border-style:dashed;color:var(--text-muted);">
            Skip to Dashboard
          </button>
        </div>
      </form>
    </section>
  `;

  return renderLayout({
    title: "Welcome",
    user,
    body,
  });
}
