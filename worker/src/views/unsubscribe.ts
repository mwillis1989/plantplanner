import type { AuthUser } from "../lib/auth";
import { escapeHtml, renderLayout } from "./layout";

export function renderUnsubscribePage(options: {
  user: AuthUser | null;
  status: "unsubscribed" | "invalid";
  email?: string;
}): string {
  const isSuccess = options.status === "unsubscribed";
  const safeEmail = options.email ? escapeHtml(options.email) : "";

  const body = isSuccess
    ? `
    <section class="wcpp-card" style="max-width: 480px;text-align:center;" aria-labelledby="unsubHeading">
      <div style="display:inline-flex;align-items:center;justify-content:center;width:48px;height:48px;border-radius:50%;background:rgba(22,101,52,0.12);color:#166534;margin-bottom:0.85rem;">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>
      </div>
      <h1 id="unsubHeading" style="margin:0 0 0.5rem;font-size:1.35rem;font-weight:800;">You've been unsubscribed</h1>
      <p style="margin:0 0 1.25rem;color:var(--text-muted);font-size:0.93rem;line-height:1.5;">
        ${safeEmail ? `<strong>${safeEmail}</strong> will no longer receive` : "You will no longer receive"} seasonal planting tips &amp; garden updates from West Coast Plant Project.
      </p>
      <div style="display:flex;flex-direction:column;gap:0.6rem;">
        <a href="/settings" class="wcpp-btn wcpp-btn-primary">Manage Email Preferences</a>
        <a href="/" class="wcpp-btn wcpp-btn-secondary">Return to Home</a>
      </div>
    </section>
  `
    : `
    <section class="wcpp-card" style="max-width: 480px;text-align:center;" aria-labelledby="unsubInvalidHeading">
      <div style="display:inline-flex;align-items:center;justify-content:center;width:48px;height:48px;border-radius:50%;background:rgba(217,119,6,0.14);color:#b45309;margin-bottom:0.85rem;">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
      </div>
      <h1 id="unsubInvalidHeading" style="margin:0 0 0.5rem;font-size:1.35rem;font-weight:800;">Invalid unsubscribe link</h1>
      <p style="margin:0 0 1.25rem;color:var(--text-muted);font-size:0.93rem;line-height:1.5;">
        This unsubscribe link is missing, malformed, or no longer valid. You can manage your email preferences anytime from your account settings.
      </p>
      <div style="display:flex;flex-direction:column;gap:0.6rem;">
        <a href="/settings" class="wcpp-btn wcpp-btn-primary">Go to Account Settings</a>
        <a href="/" class="wcpp-btn wcpp-btn-secondary">Return to Home</a>
      </div>
    </section>
  `;

  return renderLayout({
    title: isSuccess ? "Unsubscribed" : "Invalid Unsubscribe Link",
    user: options.user,
    body,
  });
}
