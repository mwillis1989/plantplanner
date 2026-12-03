import type { AuthUser } from "../lib/auth";
import { escapeHtml, renderLayout } from "./layout";

function formatUpdatedDate(iso: string | null): string {
  if (!iso) return "Never updated";
  try {
    return new Date(iso).toLocaleDateString("en-CA", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

export function renderSettingsPage(user: AuthUser): string {
  const safeName = escapeHtml(user.name ?? "");
  const safeEmail = escapeHtml(user.email);
  const statusText = user.newsletterOptIn ? "Subscribed" : "Not subscribed";
  const updatedText = escapeHtml(formatUpdatedDate(user.newsletterUpdatedAt));

  const body = `
    <div style="width:100%;max-width:720px;display:flex;flex-direction:column;gap:1.25rem;">
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0.75rem;">
        <div>
          <h1 style="margin:0;font-size:1.55rem;font-weight:800;">Account Settings</h1>
          <p style="margin:0.2rem 0 0;color:var(--text-muted);font-size:0.9rem;">Manage your profile, newsletter preferences, and account security.</p>
        </div>
        <div style="display:flex;gap:0.5rem;">
          <a href="/dashboard" class="wcpp-btn wcpp-btn-secondary" style="width:auto;padding:0.5rem 0.9rem;font-size:0.86rem;">Dashboard</a>
          <a href="/settings/billing" class="wcpp-btn wcpp-btn-secondary" style="width:auto;padding:0.5rem 0.9rem;font-size:0.86rem;">Billing</a>
        </div>
      </div>

      <section class="wcpp-card" style="max-width:none;padding:1.5rem;" aria-labelledby="profileHeading">
        <h2 id="profileHeading" style="margin:0 0 1rem;font-size:1.15rem;font-weight:800;">Profile</h2>
        <form id="wcppProfileForm" style="display:flex;flex-direction:column;gap:0.95rem;">
          <div>
            <label for="settingsDisplayName" style="display:block;font-weight:700;font-size:0.88rem;margin-bottom:0.35rem;">Display name</label>
            <input
              id="settingsDisplayName"
              name="name"
              type="text"
              maxlength="80"
              required
              value="${safeName}"
              style="width:100%;padding:0.65rem 0.85rem;border-radius:10px;border:1px solid var(--border-soft);background:var(--page-bg);color:var(--text-main);font-family:inherit;font-size:0.95rem;"
            />
          </div>
          <div>
            <label style="display:block;font-weight:700;font-size:0.88rem;margin-bottom:0.35rem;">Verified Google Email</label>
            <div style="display:flex;align-items:center;justify-content:space-between;padding:0.65rem 0.85rem;border-radius:10px;border:1px solid var(--border-soft);background:var(--page-bg);color:var(--text-muted);font-size:0.92rem;">
              <span>${safeEmail}</span>
              <span style="font-size:0.75rem;font-weight:800;padding:0.15rem 0.55rem;border-radius:999px;background:rgba(22,101,52,0.12);color:#166534;">Verified</span>
            </div>
          </div>
          <div>
            <button type="submit" id="wcppProfileSaveBtn" class="wcpp-btn wcpp-btn-primary" style="width:auto;padding:0.6rem 1.15rem;">Save Display Name</button>
          </div>
        </form>
      </section>

      <section class="wcpp-card" style="max-width:none;padding:1.5rem;" aria-labelledby="newsletterHeading">
        <div style="display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:1rem;">
          <div style="flex:1;min-width:220px;">
            <h2 id="newsletterHeading" style="margin:0 0 0.35rem;font-size:1.15rem;font-weight:800;">Email &amp; Newsletter Preferences</h2>
            <p style="margin:0 0 0.5rem;color:var(--text-muted);font-size:0.9rem;line-height:1.45;">
              Receive seasonal Pacific Northwest planting tips and garden updates. You can unsubscribe with one click anytime.
            </p>
            <div style="display:flex;flex-wrap:wrap;gap:0.75rem;align-items:center;font-size:0.84rem;">
              <span id="wcppNewsletterStatus" style="font-weight:800;padding:0.2rem 0.65rem;border-radius:999px;background:${user.newsletterOptIn ? "rgba(22,101,52,0.14)" : "rgba(148,163,184,0.18)"};color:${user.newsletterOptIn ? "#166534" : "var(--text-muted)"};">${statusText}</span>
              <span style="color:var(--text-muted);">Last updated: <strong id="wcppNewsletterUpdated">${updatedText}</strong></span>
            </div>
          </div>
          <label style="display:inline-flex;align-items:center;gap:0.55rem;cursor:pointer;font-weight:700;font-size:0.9rem;">
            <input
              id="wcppNewsletterToggle"
              type="checkbox"
              role="switch"
              ${user.newsletterOptIn ? "checked" : ""}
              style="width:20px;height:20px;accent-color:#166534;cursor:pointer;"
            />
            <span>Receive updates</span>
          </label>
        </div>
      </section>

      <section class="wcpp-card" style="max-width:none;padding:1.5rem;" aria-labelledby="securityHeading">
        <h2 id="securityHeading" style="margin:0 0 0.75rem;font-size:1.15rem;font-weight:800;">Security &amp; Sessions</h2>
        <p style="margin:0 0 1rem;color:var(--text-muted);font-size:0.9rem;line-height:1.45;">
          Connected via Google OAuth (<strong>${safeEmail}</strong>). Sign out of all browsers and devices if you used a shared computer.
        </p>
        <button type="button" id="wcppLogoutAllBtn" class="wcpp-btn wcpp-btn-secondary" style="width:auto;padding:0.6rem 1.15rem;">
          Sign out of all devices
        </button>
      </section>

      <section class="wcpp-card" style="max-width:none;padding:1.5rem;border-color:rgba(220,38,38,0.35);" aria-labelledby="deleteHeading">
        <h2 id="deleteHeading" style="margin:0 0 0.5rem;font-size:1.15rem;font-weight:800;color:#dc2626;">Delete Account</h2>
        <p style="margin:0 0 1rem;color:var(--text-muted);font-size:0.9rem;line-height:1.45;">
          Permanently delete your account, cancel any active Stripe subscription, and erase all saved plants and garden bed designs. This cannot be undone.
        </p>
        <form id="wcppDeleteForm" style="display:flex;flex-wrap:wrap;gap:0.75rem;align-items:center;">
          <input
            id="wcppDeleteConfirm"
            name="confirmation"
            type="text"
            placeholder='Type "DELETE" to confirm'
            autocomplete="off"
            style="flex:1;min-width:200px;padding:0.65rem 0.85rem;border-radius:10px;border:1px solid rgba(220,38,38,0.4);background:var(--page-bg);color:var(--text-main);font-family:inherit;font-size:0.92rem;"
          />
          <button type="submit" id="wcppDeleteBtn" class="wcpp-btn" style="width:auto;padding:0.65rem 1.15rem;background:#dc2626;color:#ffffff;border-color:#dc2626;">
            Delete Account
          </button>
        </form>
      </section>
    </div>

    <script>
      (function () {
        function toast(msg, type) {
          if (window.WCPPToast && typeof window.WCPPToast.show === "function") {
            window.WCPPToast.show(msg, type || "success");
          }
        }

        var profileForm = document.getElementById("wcppProfileForm");
        if (profileForm) {
          profileForm.addEventListener("submit", async function (e) {
            e.preventDefault();
            var input = document.getElementById("settingsDisplayName");
            var btn = document.getElementById("wcppProfileSaveBtn");
            if (!input || !btn) return;
            btn.disabled = true;
            try {
              var res = await fetch("/api/account/profile", {
                method: "PATCH",
                headers: { "Content-Type": "application/json", Accept: "application/json" },
                body: JSON.stringify({ name: input.value })
              });
              var data = await res.json();
              if (!res.ok) throw new Error(data.error || "Could not update profile.");
              toast("Display name updated", "success");
            } catch (err) {
              toast(err.message || "Could not update profile.", "error");
            } finally {
              btn.disabled = false;
            }
          });
        }

        var toggle = document.getElementById("wcppNewsletterToggle");
        if (toggle) {
          toggle.addEventListener("change", async function () {
            var nextVal = Boolean(toggle.checked);
            toggle.disabled = true;
            try {
              var res = await fetch("/api/account/newsletter", {
                method: "PATCH",
                headers: { "Content-Type": "application/json", Accept: "application/json" },
                body: JSON.stringify({ newsletterOptIn: nextVal })
              });
              var data = await res.json();
              if (!res.ok) throw new Error(data.error || "Could not update newsletter.");
              var badge = document.getElementById("wcppNewsletterStatus");
              var updated = document.getElementById("wcppNewsletterUpdated");
              if (badge) {
                badge.textContent = data.newsletterOptIn ? "Subscribed" : "Not subscribed";
                badge.style.background = data.newsletterOptIn ? "rgba(22,101,52,0.14)" : "rgba(148,163,184,0.18)";
                badge.style.color = data.newsletterOptIn ? "#166534" : "var(--text-muted)";
              }
              if (updated && data.newsletterUpdatedAt) {
                updated.textContent = new Date(data.newsletterUpdatedAt).toLocaleDateString("en-CA", {
                  month: "short", day: "numeric", year: "numeric"
                });
              }
              toast("Newsletter preferences updated", "success");
            } catch (err) {
              toggle.checked = !nextVal;
              toast(err.message || "Could not update newsletter.", "error");
            } finally {
              toggle.disabled = false;
            }
          });
        }

        var logoutAllBtn = document.getElementById("wcppLogoutAllBtn");
        if (logoutAllBtn) {
          logoutAllBtn.addEventListener("click", async function () {
            logoutAllBtn.disabled = true;
            try {
              var res = await fetch("/api/account/logout-all", {
                method: "POST",
                headers: { Accept: "application/json" }
              });
              if (!res.ok) throw new Error("Failed to sign out of all devices.");
              location.href = "/";
            } catch (err) {
              toast(err.message || "Failed to sign out.", "error");
              logoutAllBtn.disabled = false;
            }
          });
        }

        var deleteForm = document.getElementById("wcppDeleteForm");
        if (deleteForm) {
          deleteForm.addEventListener("submit", async function (e) {
            e.preventDefault();
            var input = document.getElementById("wcppDeleteConfirm");
            var btn = document.getElementById("wcppDeleteBtn");
            if (!input || !btn) return;
            btn.disabled = true;
            try {
              var res = await fetch("/api/account/delete", {
                method: "POST",
                headers: { "Content-Type": "application/json", Accept: "application/json" },
                body: JSON.stringify({ confirmation: input.value })
              });
              var data = await res.json();
              if (!res.ok) throw new Error(data.error || "Could not delete account.");
              location.href = data.redirectTo || "/?deleted=1";
            } catch (err) {
              toast(err.message || "Could not delete account.", "error");
              btn.disabled = false;
            }
          });
        }
      })();
    </script>
  `;

  return renderLayout({
    title: "Account Settings",
    user,
    body,
  });
}
