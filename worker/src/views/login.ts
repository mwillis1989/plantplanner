import type { AuthUser } from "../lib/auth";
import { escapeHtml, renderLayout } from "./layout";

const GOOGLE_G_SVG = `<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
</svg>`;

const FACEBOOK_F_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
  <path fill="#1877F2" d="M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073C0 18.1 4.388 23.094 10.125 24v-8.437H7.078v-3.49h3.047V9.41c0-3.025 1.792-4.697 4.533-4.697 1.312 0 2.686.236 2.686.236v2.971H15.83c-1.491 0-1.956.93-1.956 1.886v2.267h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073z"/>
</svg>`;

export function renderLoginPage(options: {
  user: AuthUser | null;
  callbackUrl: string;
  hasCallbackParam: boolean;
  isUnconfigured: boolean;
  mode?: "login" | "signup";
}): string {
  const safeCallback = escapeHtml(options.callbackUrl);
  const isSignup = options.mode === "signup";
  const heading = isSignup
    ? "Create your free account"
    : "Sign in or create an account";
  const subtitle = isSignup
    ? "Continue with Google to create your free West Coast Plant Project account in seconds."
    : "New here? Continuing with Google automatically creates your free account.";

  const continueBanner = options.hasCallbackParam
    ? `<div class="wcpp-banner wcpp-banner-info" role="status">Please sign in to continue.</div>`
    : "";

  const devBanner = options.isUnconfigured
    ? `<div class="wcpp-banner wcpp-banner-warn" role="alert"><strong>Developer Notice:</strong> Google OAuth is using placeholder credentials. Add real <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code> values in <code>.dev.vars</code> (or Cloudflare Worker secrets) to complete Google sign-in.</div>`
    : "";

  const body = `
  <section class="wcpp-card" aria-labelledby="loginHeading">
    <div style="text-align:center; margin-bottom:1.5rem;">
      <div class="wcpp-brand-badge" style="width:48px;height:48px;border-radius:14px;margin:0 auto 0.85rem;">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"></path><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"></path></svg>
      </div>
      <h1 id="loginHeading" style="margin:0 0 0.35rem; font-size:1.5rem; font-weight:800;">${heading}</h1>
      <p style="margin:0; color:var(--text-muted); font-size:0.93rem; line-height:1.45;">${subtitle}</p>
    </div>

    ${continueBanner}
    ${devBanner}

    <form id="wcppGoogleLoginForm" method="POST" action="/auth/google">
      <input type="hidden" name="callbackUrl" value="${safeCallback}" />
      <button type="submit" id="wcppGoogleBtn" class="wcpp-btn wcpp-google-btn">
        <span id="wcppGoogleBtnIcon">${GOOGLE_G_SVG}</span>
        <span id="wcppGoogleBtnText">Continue with Google</span>
      </button>
    </form>

    <form id="wcppFacebookLoginForm" method="POST" action="/auth/facebook" style="margin-top:0.65rem;">
      <input type="hidden" name="callbackUrl" value="${safeCallback}" />
      <button type="submit" id="wcppFacebookBtn" class="wcpp-btn wcpp-google-btn wcpp-facebook-btn">
        <span id="wcppFacebookBtnIcon">${FACEBOOK_F_SVG}</span>
        <span id="wcppFacebookBtnText">Continue with Facebook</span>
      </button>
    </form>

    <ul style="margin:1.15rem 0 0; padding:0.85rem 1rem 0.85rem 1.9rem; border-radius:12px; background:var(--page-bg); border:1px solid var(--border-soft); font-size:0.83rem; color:var(--text-muted); line-height:1.55;">
      <li>Save up to <strong>25 native &amp; garden plants</strong> with personal notes</li>
      <li>Cloud-sync <strong>2 raised garden bed designs</strong> across devices</li>
      <li>No separate password to remember — instant setup via Google</li>
    </ul>

    <p style="margin:1.1rem 0 0; text-align:center; font-size:0.8rem; color:var(--text-muted); line-height:1.45;">
      Sync your saved plants and raised bed designs across devices. By continuing, you agree to our
      <a href="/terms" style="color:var(--hdr-secondary); font-weight:700;">Terms</a> and
      <a href="/privacy" style="color:var(--hdr-secondary); font-weight:700;">Privacy Policy</a>.
    </p>

    <p style="margin:1.15rem 0 0; text-align:center; font-size:0.84rem; color:var(--text-muted);">
      <a href="/" style="color:var(--hdr-secondary); text-decoration:none; font-weight:700;">← Back to Home</a>
    </p>
  </section>
  <style>
    .wcpp-google-btn {
      background: #ffffff;
      color: #1f2937;
      border-color: #d1d5db;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08);
      min-height: 46px;
    }
    .wcpp-google-btn:hover {
      background: #f9fafb;
      border-color: #9ca3af;
    }
    html.dark-mode .wcpp-google-btn, body.dark-mode .wcpp-google-btn {
      background: #1f2937;
      color: #f9fafb;
      border-color: #374151;
    }
    html.dark-mode .wcpp-google-btn:hover, body.dark-mode .wcpp-google-btn:hover {
      background: #374151;
    }
    @keyframes wcpp-spin { to { transform: rotate(360deg); } }
    .wcpp-spinner {
      width: 18px; height: 18px; border-radius: 50%;
      border: 2.2px solid #d1d5db; border-top-color: #166534;
      display: inline-block; animation: wcpp-spin 0.7s linear infinite;
    }
    @media (prefers-reduced-motion: reduce) {
      .wcpp-spinner { animation: none; }
    }
  </style>
  <script>
    (function () {
      var form = document.getElementById("wcppGoogleLoginForm");
      var btn = document.getElementById("wcppGoogleBtn");
      var icon = document.getElementById("wcppGoogleBtnIcon");
      var text = document.getElementById("wcppGoogleBtnText");
      if (!form || !btn) return;
      form.addEventListener("submit", function () {
        btn.disabled = true;
        if (icon) icon.innerHTML = '<span class="wcpp-spinner" aria-hidden="true"></span>';
        if (text) text.textContent = "Connecting to Google...";
      });
      var fbForm = document.getElementById("wcppFacebookLoginForm");
      var fbBtn = document.getElementById("wcppFacebookBtn");
      var fbIcon = document.getElementById("wcppFacebookBtnIcon");
      var fbText = document.getElementById("wcppFacebookBtnText");
      if (fbForm && fbBtn) {
        fbForm.addEventListener("submit", function () {
          fbBtn.disabled = true;
          if (fbIcon) fbIcon.innerHTML = '<span class="wcpp-spinner" aria-hidden="true"></span>';
          if (fbText) fbText.textContent = "Connecting to Facebook...";
        });
      }
    })();
  </script>`;

  return renderLayout({
    title: isSignup ? "Create Account" : "Sign In",
    user: options.user,
    body,
  });
}
