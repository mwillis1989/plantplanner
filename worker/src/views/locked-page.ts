import type { AuthUser } from "../lib/auth";
import type { ContentLockRow } from "../lib/locks";
import { escapeHtml, renderLayout } from "./layout";

export function renderLockedPage(options: {
  user: AuthUser | null;
  path: string;
  lock: ContentLockRow;
}): string {
  const { user, path, lock } = options;
  const title = lock.label.trim() || "Subscriber-Only Tool & Guide";
  const message =
    lock.message.trim() ||
    "This page is currently reserved for West Coast Plant Project Pro & Lifetime subscribers. Join Pro to unlock full access across the site.";
  const loginHref = `/login?callbackUrl=${encodeURIComponent(path)}`;

  const body = `
    <section class="wcpp-lock-page" aria-labelledby="wcpp-lock-heading">
      <div class="wcpp-lock-card">
        <div class="wcpp-lock-badge" aria-hidden="true">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
            <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
          </svg>
        </div>
        <p class="wcpp-lock-eyebrow">Subscribers Only</p>
        <h1 id="wcpp-lock-heading" class="wcpp-lock-title">${escapeHtml(title)}</h1>
        <p class="wcpp-lock-copy">${escapeHtml(message)}</p>
        <div class="wcpp-lock-actions">
          <a class="wcpp-btn wcpp-btn-primary" href="/pricing?locked=${encodeURIComponent(path)}">Upgrade to Pro</a>
          ${
            user
              ? `<a class="wcpp-btn wcpp-btn-secondary" href="/">Back to Home</a>`
              : `<a class="wcpp-btn wcpp-btn-secondary" href="${escapeHtml(loginHref)}">Sign In</a>`
          }
        </div>
      </div>
    </section>
  `;

  const extraCss = `
    .wcpp-lock-page {
      width: 100%;
      max-width: 620px;
      margin: 3rem auto;
      padding: 0 1rem;
    }
    .wcpp-lock-card {
      background: var(--card-bg, #ffffff);
      border: 1px solid var(--border-soft, #d1e3d6);
      border-radius: 16px;
      padding: 2.25rem 2rem;
      text-align: center;
      box-shadow: var(--shadow-card, 0 10px 30px rgba(23, 82, 38, 0.08));
    }
    .wcpp-lock-badge {
      width: 56px;
      height: 56px;
      margin: 0 auto 1rem;
      border-radius: 999px;
      background: #d8f3dc;
      color: #175226;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: 1px solid #b7e4c7;
    }
    .wcpp-lock-eyebrow {
      margin: 0 0 0.4rem;
      font-size: 0.78rem;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--hdr-secondary, #2d6a4f);
    }
    .wcpp-lock-title {
      margin: 0 0 0.75rem;
      font-size: 1.65rem;
      line-height: 1.25;
      color: var(--text-main, #1b4332);
    }
    .wcpp-lock-copy {
      margin: 0 auto 1.6rem;
      max-width: 48ch;
      font-size: 1rem;
      line-height: 1.6;
      color: var(--text-muted, #374151);
    }
    html.dark-mode .wcpp-lock-badge,
    body.dark-mode .wcpp-lock-badge {
      background: rgba(34, 197, 94, 0.16);
      color: #4ade80;
      border-color: rgba(74, 222, 128, 0.35);
    }
    .wcpp-lock-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem;
      justify-content: center;
    }
    .wcpp-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0.7rem 1.35rem;
      border-radius: 10px;
      font-weight: 600;
      font-size: 0.95rem;
      text-decoration: none;
      transition: background 0.15s ease, border-color 0.15s ease;
    }
    .wcpp-btn-primary {
      background: #175226;
      color: #ffffff;
      border: 1px solid #175226;
    }
    .wcpp-btn-primary:hover {
      background: #1b4332;
    }
    .wcpp-btn-secondary {
      background: #f8faf8;
      color: #1b4332;
      border: 1px solid #cbd5e1;
    }
    .wcpp-btn-secondary:hover {
      background: #eef5f0;
    }
  `;

  return renderLayout({
    title: `${title} — West Coast Plant Project`,
    description: "Subscriber-only content on West Coast Plant Project.",
    user,
    body,
    extraCss,
    noIndex: true,
  });
}
