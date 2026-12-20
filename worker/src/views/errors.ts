import type { AuthUser } from "../lib/auth";
import { renderLayout } from "./layout";

export function renderForbiddenPage(
  user: AuthUser | null,
  reason: "forbidden" | "suspended" = "forbidden",
): string {
  const isSuspended = reason === "suspended";
  const title = isSuspended ? "Account Suspended" : "Access Forbidden";
  const heading = isSuspended
    ? "Your account has been suspended"
    : "Admin access required";
  const message = isSuspended
    ? "Your West Coast Plant Project account is currently suspended. If you believe this is a mistake, please contact us."
    : "You do not have permission to view this page. Administrator privileges are required.";

  return renderLayout({
    title,
    user,
    body: `<section class="wcpp-card" style="max-width:560px;margin:2rem auto;text-align:center;">
      <div style="font-size:2.5rem;font-weight:800;color:var(--hdr-primary);line-height:1.1;margin-bottom:0.5rem;">403</div>
      <h1 style="margin:0 0 0.75rem 0;font-size:1.5rem;">${heading}</h1>
      <p style="color:var(--text-muted);margin:0 0 1.5rem 0;line-height:1.6;">${message}</p>
      <div style="display:flex;gap:0.75rem;justify-content:center;flex-wrap:wrap;">
        <a href="/" class="wcpp-btn wcpp-btn-primary">Return Home</a>
        <a href="/contact" class="wcpp-btn wcpp-btn-secondary">Contact Support</a>
      </div>
    </section>`,
  });
}

export function renderNotFoundPage(user: AuthUser | null): string {
  return renderLayout({
    title: "Page Not Found (404)",
    user,
    body: `<section class="wcpp-card" style="max-width:640px;margin:2rem auto;text-align:center;">
      <div style="font-size:3rem;font-weight:800;color:var(--hdr-primary);line-height:1.1;margin-bottom:0.5rem;">404</div>
      <h1 style="margin:0 0 0.75rem 0;font-size:1.6rem;">This plant isn't in our garden</h1>
      <p style="color:var(--text-muted);margin:0 0 1.5rem 0;line-height:1.6;">
        The page you requested could not be found on West Coast Plant Project. It may have been moved, renamed, or removed.
      </p>
      <div style="display:flex;gap:0.75rem;justify-content:center;flex-wrap:wrap;margin-bottom:1.5rem;">
        <a href="/" class="wcpp-btn wcpp-btn-primary">Back to Home</a>
        <a href="/plant-planner.html" class="wcpp-btn wcpp-btn-secondary">Native Plant Explorer</a>
        <a href="/plant-planner.html?mode=compare" class="wcpp-btn wcpp-btn-secondary">BC Native Plant Comparison</a>
      </div>
      <p style="font-size:0.88rem;color:var(--text-muted);margin:0;">
        Looking for your saved plants or beds? <a href="/dashboard" style="color:var(--hdr-secondary);font-weight:700;">Open Dashboard</a>
      </p>
    </section>`,
  });
}

export function renderServerErrorPage(user: AuthUser | null): string {
  return renderLayout({
    title: "Something Went Wrong (500)",
    user,
    body: `<section class="wcpp-card" style="max-width:560px;margin:2rem auto;text-align:center;">
      <div style="font-size:3rem;font-weight:800;color:#b91c1c;line-height:1.1;margin-bottom:0.5rem;">500</div>
      <h1 style="margin:0 0 0.75rem 0;font-size:1.55rem;">Something went wrong</h1>
      <p style="color:var(--text-muted);margin:0 0 1.5rem 0;line-height:1.6;">
        We hit an unexpected snag while loading this page. Please try again in a moment, or head back to the home page.
      </p>
      <div style="display:flex;gap:0.75rem;justify-content:center;flex-wrap:wrap;">
        <a href="/" class="wcpp-btn wcpp-btn-primary">Return Home</a>
        <a href="/contact" class="wcpp-btn wcpp-btn-secondary">Report an Issue</a>
      </div>
    </section>`,
  });
}
