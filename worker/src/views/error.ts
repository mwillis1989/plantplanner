import type { AuthUser } from "../lib/auth";
import { escapeHtml, renderLayout } from "./layout";

type ErrorCopy = {
  title: string;
  message: string;
};

const ERROR_MAP: Record<string, ErrorCopy> = {
  access_denied: {
    title: "Sign-in was canceled",
    message:
      "You canceled the sign-in request. No changes were made to your account — you can try again whenever you're ready.",
  },
  OAuthAccountNotLinked: {
    title: "Account could not be linked",
    message:
      "An account with that email address already exists under a different sign-in method. For your security, we don't automatically merge accounts.",
  },
  Configuration: {
    title: "Sign-in is temporarily unavailable",
    message:
      "Our sign-in service is currently being configured. Please try again in a few minutes.",
  },
  Verification: {
    title: "Email verification required",
    message:
      "Your account email address must be verified before you can sign in to West Coast Plant Project.",
  },
  FacebookEmailRequired: {
    title: "Email address required",
    message:
      "Facebook did not share an email address for your account. We need your email to create or link your West Coast Plant Project account.",
  },
};

const DEFAULT_ERROR: ErrorCopy = {
  title: "We couldn't complete your sign-in",
  message:
    "Something went wrong while verifying your sign-in session. Please try signing in again.",
};

export function renderAuthErrorPage(options: {
  user: AuthUser | null;
  errorCode: string | undefined;
  reason?: string | undefined;
  callbackUrl: string | null;
}): string {
  const copy =
    (options.errorCode && ERROR_MAP[options.errorCode]) || DEFAULT_ERROR;
  const tryAgainHref = options.callbackUrl
    ? `/login?callbackUrl=${encodeURIComponent(options.callbackUrl)}`
    : "/login";
  const rerequestHref = options.callbackUrl
    ? `/auth/facebook/start?auth_type=rerequest&scope=email&callbackUrl=${encodeURIComponent(options.callbackUrl)}`
    : "/auth/facebook/start?auth_type=rerequest&scope=email";
  const primaryActionHtml =
    options.errorCode === "FacebookEmailRequired"
      ? `<a href="${escapeHtml(rerequestHref)}" class="wcpp-btn wcpp-btn-primary">Share Email with Facebook</a>
      <a href="${escapeHtml(tryAgainHref)}" class="wcpp-btn wcpp-btn-secondary">Other Sign-In Options</a>`
      : `<a href="${escapeHtml(tryAgainHref)}" class="wcpp-btn wcpp-btn-primary">Try Again</a>`;

  const body = `
  <section class="wcpp-card" aria-labelledby="authErrorHeading">
    <div style="text-align:center;margin-bottom:1.25rem;">
      <div style="width:48px;height:48px;border-radius:14px;margin:0 auto 0.85rem;background:rgba(185,28,28,0.12);color:#dc2626;display:inline-flex;align-items:center;justify-content:center;">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
      </div>
      <h1 id="authErrorHeading" style="margin:0 0 0.5rem;font-size:1.4rem;font-weight:800;">${escapeHtml(copy.title)}</h1>
      <p style="margin:0;color:var(--text-muted);font-size:0.94rem;line-height:1.55;">${escapeHtml(copy.message)}</p>
      ${options.reason ? `<p style="margin:0.65rem 0 0;font-size:0.78rem;color:var(--text-muted);font-family:monospace;">Ref: ${escapeHtml(options.errorCode ?? "error")} (${escapeHtml(options.reason)})</p>` : ""}
    </div>

    <div style="display:flex;flex-direction:column;gap:0.65rem;margin-top:1.5rem;">
      ${primaryActionHtml}
      <a href="/" class="wcpp-btn wcpp-btn-secondary">Back to Home</a>
    </div>
  </section>`;

  return renderLayout({
    title: "Sign-In Issue",
    user: options.user,
    body,
  });
}
