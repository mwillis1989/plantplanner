import {
  type AdminQuickLink,
  DEFAULT_ADMIN_QUICK_LINKS,
} from "../lib/admin-ops";
import type { AuthUser } from "../lib/auth";
import { escapeHtml, renderLayout } from "./layout";

export type AdminOverviewMetrics = {
  totalUsers: number;
  activeProSubscriptions: number;
  savedPlantsCount: number;
  gardenBedDesignsCount: number;
  newsletterSubscribersCount: number;
};

export type AdminAuditLogRow = {
  id: string;
  actorEmail: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  metadataJson: string | null;
  createdAt: string;
};

export type AdminUserRow = {
  id: string;
  email: string;
  name: string | null;
  role: string;
  planId: string;
  suspendedAt: string | null;
  newsletterOptIn: boolean;
  newsletterUpdatedAt: string | null;
  createdAt: string;
  lastSignInAt: string | null;
};

export type AdminSubscriptionRow = {
  id: string;
  userEmail: string;
  planId: string;
  status: string;
  interval: string | null;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
  updatedAt: string;
};

export const ADMIN_MANIFEST_HREF = "/admin-manifest.json?v=20261206d";
export const ADMIN_ICON_HREF = "/admin-icon.svg?v=20261206d";
export const ADMIN_TOUCH_ICON_HREF = "/admin-icon-192.png?v=20261206d";

export function adminLayoutPwaOptions(isAdminOrigin: boolean) {
  if (!isAdminOrigin) return {};
  return {
    manifestHref: ADMIN_MANIFEST_HREF,
    iconHref: ADMIN_ICON_HREF,
    appleTouchIconHref: ADMIN_TOUCH_ICON_HREF,
    themeColor: "#14532d",
  };
}

export function renderAdminPwaHead(isAdminOrigin: boolean): string {
  if (!isAdminOrigin) return "";
  return `
  <meta name="application-name" content="Admin WCPP" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="default" />
  <meta name="apple-mobile-web-app-title" content="Admin WCPP" />
  <script>
    (function () {
      if ("serviceWorker" in navigator) {
        window.addEventListener("load", function () {
          navigator.serviceWorker.register("/admin-sw.js", { scope: "/" }).catch(function () {});
        });
      }
      var deferredPrompt = null;
      function isStandalone() {
        return (
          (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
          window.navigator.standalone === true
        );
      }
      function syncInstallButtons() {
        var btns = document.querySelectorAll("[data-wcpp-install-admin]");
        var installed = isStandalone();
        btns.forEach(function (btn) {
          if (installed) {
            btn.textContent = "Installed App";
            btn.classList.remove("adm-btn-primary");
            btn.classList.add("adm-btn-installed");
            btn.setAttribute("disabled", "disabled");
          }
        });
      }
      window.addEventListener("beforeinstallprompt", function (e) {
        e.preventDefault();
        deferredPrompt = e;
        syncInstallButtons();
      });
      window.addEventListener("appinstalled", function () {
        deferredPrompt = null;
        syncInstallButtons();
      });
      function openInstallHelpModal() {
        var existing = document.getElementById("wcpp-install-help-modal");
        if (existing) {
          existing.classList.add("open");
          return;
        }
        var wrap = document.createElement("div");
        wrap.id = "wcpp-install-help-modal";
        wrap.className = "nl-modal-backdrop open";
        wrap.setAttribute("role", "dialog");
        wrap.setAttribute("aria-modal", "true");
        wrap.innerHTML =
          '<div class="nl-modal" style="max-width:480px;">' +
          '<div class="nl-modal-head"><span>Install WCPP Admin App</span><button type="button" class="adm-btn" id="wcpp-install-close" style="padding:0.25rem 0.6rem;">Close</button></div>' +
          '<div class="nl-modal-body" style="line-height:1.55;font-size:0.9rem;">' +
          '<p style="margin-top:0;">Install <strong>WCPP Admin App</strong> from its isolated origin (<code>admin.plantproject.ca</code>) onto your ChromeOS shelf, desktop, or phone home screen:</p>' +
          '<ul style="padding-left:1.2rem;margin:0.5rem 0 1rem;">' +
          '<li><strong>Chrome / ChromeOS / Edge:</strong> Click the <strong>Install</strong> icon in the address bar, or open menu (&vellip;) &rarr; <em>Cast, save, and share</em> &rarr; <em>Install page as app</em>.</li>' +
          '<li><strong>Android Chrome:</strong> Tap menu (&vellip;) &rarr; <em>Add to Home screen</em> &rarr; <em>Install</em>.</li>' +
          '<li><strong>iPhone / iPad Safari:</strong> Tap <em>Share</em> &rarr; <em>Add to Home Screen</em>.</li>' +
          '</ul>' +
          '<div style="display:flex;gap:0.5rem;flex-wrap:wrap;">' +
          '<button type="button" class="adm-btn adm-btn-primary" id="wcpp-copy-admin-url">Copy admin.plantproject.ca URL</button>' +
          '<span id="wcpp-copy-admin-msg" style="font-size:0.82rem;color:var(--hdr-primary);font-weight:700;align-self:center;"></span>' +
          '</div></div></div>';
        document.body.appendChild(wrap);
        wrap.addEventListener("click", function (ev) {
          if (ev.target === wrap) wrap.classList.remove("open");
        });
        var closeBtn = document.getElementById("wcpp-install-close");
        if (closeBtn) closeBtn.addEventListener("click", function () { wrap.classList.remove("open"); });
        var copyBtn = document.getElementById("wcpp-copy-admin-url");
        if (copyBtn) {
          copyBtn.addEventListener("click", function () {
            var u = "https://admin.plantproject.ca/admin";
            if (navigator.clipboard) {
              navigator.clipboard.writeText(u).then(function () {
                var msg = document.getElementById("wcpp-copy-admin-msg");
                if (msg) msg.textContent = "Copied " + u;
              });
            }
          });
        }
      }
      document.addEventListener("DOMContentLoaded", function () {
        syncInstallButtons();
        document.querySelectorAll("[data-wcpp-install-admin]").forEach(function (btn) {
          btn.addEventListener("click", async function () {
            if (isStandalone()) return;
            if (deferredPrompt) {
              deferredPrompt.prompt();
              try {
                await deferredPrompt.userChoice;
              } catch (_e) {}
              deferredPrompt = null;
              syncInstallButtons();
            } else {
              openInstallHelpModal();
            }
          });
        });
      });
    })();
  </script>
`;
}

export const ADMIN_PWA_HEAD = renderAdminPwaHead(true);

export const ADMIN_STYLES = `<style>
  .adm-wrap { width: 100%; max-width: 1240px; margin: 0 auto; padding: 0; min-width: 0; box-sizing: border-box; }
  .adm-table-wrap { width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; }
  .adm-app-header { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.75rem; margin-bottom: 1rem; }
  .adm-nav { display: flex; gap: 0.5rem; flex-wrap: wrap; align-items: center; margin-bottom: 1.25rem; }
  .adm-nav-spacer { flex: 1 1 auto; }
  .adm-tab { display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.5rem 0.9rem; border-radius: 999px; border: 1px solid var(--border-soft); background: var(--card-bg); color: var(--text-main); text-decoration: none; font-weight: 700; font-size: 0.86rem; }
  .adm-tab:hover { border-color: #2d6a4f; }
  .adm-tab.active { background: var(--hdr-primary); color: #fff; border-color: var(--hdr-primary); }
  .adm-btn-installed { background: #d8f3dc; color: #175226; border-color: #95d5b2; cursor: default; }
  html.dark-mode .adm-btn-installed { background: rgba(34, 197, 94, 0.2); color: #86efac; border-color: rgba(34, 197, 94, 0.35); }
  .adm-alert-strip { display: flex; flex-wrap: wrap; gap: 0.55rem; align-items: center; padding: 0.75rem 1rem; margin-bottom: 1.25rem; border-radius: 14px; background: var(--card-bg); border: 1px solid var(--border-soft); box-shadow: var(--shadow-card); }
  .adm-alert-pill { display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.35rem 0.75rem; border-radius: 999px; font-size: 0.82rem; font-weight: 700; text-decoration: none; border: 1px solid var(--border-soft); background: var(--page-bg); color: var(--text-main); }
  .adm-alert-pill:hover { border-color: #2d6a4f; }
  .adm-alert-pill.warn { background: #fef3c7; color: #92400e; border-color: #f59e0b; }
  .adm-alert-pill.danger { background: rgba(185, 28, 28, 0.12); color: #b91c1c; border-color: rgba(185, 28, 28, 0.28); }
  .adm-alert-pill.ok { background: #d8f3dc; color: #175226; border-color: #95d5b2; }
  html.dark-mode .adm-alert-pill.warn { background: rgba(245, 158, 11, 0.2); color: #fcd34d; border-color: rgba(245, 158, 11, 0.45); }
  html.dark-mode .adm-alert-pill.danger { background: rgba(239, 68, 68, 0.2); color: #fca5a5; border-color: rgba(239, 68, 68, 0.35); }
  html.dark-mode .adm-alert-pill.ok { background: rgba(34, 197, 94, 0.2); color: #86efac; border-color: rgba(34, 197, 94, 0.35); }
  .adm-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 0.9rem; margin-bottom: 1.35rem; }
  .adm-stat { background: var(--card-bg); border: 1px solid var(--border-soft); border-radius: 14px; padding: 1rem 1.15rem; box-shadow: var(--shadow-card); }
  .adm-stat-label { font-size: 0.76rem; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-muted); font-weight: 700; }
  .adm-stat-val { font-size: 1.75rem; font-weight: 800; color: var(--hdr-primary); margin-top: 0.2rem; }
  .adm-stat-sub { font-size: 0.78rem; color: var(--text-muted); margin-top: 0.15rem; }
  .adm-modules-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 0.95rem; margin-bottom: 1.35rem; }
  .adm-module-card { background: var(--card-bg); border: 1px solid var(--border-soft); border-radius: 15px; padding: 1.05rem 1.15rem; box-shadow: var(--shadow-card); display: flex; flex-direction: column; gap: 0.55rem; }
  .adm-module-head { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; }
  .adm-module-title { display: inline-flex; align-items: center; gap: 0.5rem; font-weight: 800; font-size: 1rem; color: var(--hdr-primary); margin: 0; }
  .adm-module-desc { margin: 0; font-size: 0.84rem; color: var(--text-muted); line-height: 1.45; }
  .adm-module-actions { display: flex; flex-wrap: wrap; gap: 0.45rem; margin-top: auto; padding-top: 0.35rem; }
  .adm-split-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; margin-bottom: 1.35rem; }
  @media (max-width: 960px) { .adm-split-2 { grid-template-columns: 1fr; } }
  .adm-launchpad-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(225px, 1fr)); gap: 0.75rem; }
  .adm-ql-card { display: flex; flex-direction: column; gap: 0.25rem; padding: 0.85rem 0.95rem; border-radius: 12px; border: 1px solid var(--border-soft); background: var(--page-bg); text-decoration: none; color: var(--text-main); transition: border-color 0.15s ease, transform 0.12s ease; }
  .adm-ql-card:hover { border-color: #2d6a4f; transform: translateY(-1px); }
  .adm-ql-top { display: flex; align-items: center; justify-content: space-between; gap: 0.4rem; }
  .adm-ql-label { font-weight: 800; font-size: 0.9rem; color: var(--hdr-primary); }
  .adm-ql-note { font-size: 0.78rem; color: var(--text-muted); line-height: 1.35; }
  .adm-seg { display: inline-flex; border: 1px solid var(--border-soft); border-radius: 999px; overflow: hidden; background: var(--page-bg); }
  .adm-seg button { border: 0; background: transparent; color: var(--text-main); padding: 0.32rem 0.75rem; font: inherit; font-size: 0.8rem; font-weight: 700; cursor: pointer; }
  .adm-seg button.active { background: var(--hdr-primary); color: #ffffff; }
  .adm-card { background: var(--card-bg); border: 1px solid var(--border-soft); border-radius: 16px; padding: 1.25rem; box-shadow: var(--shadow-card); overflow-x: auto; margin-bottom: 1.25rem; }
  .adm-table { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
  .adm-table th, .adm-table td { text-align: left; padding: 0.6rem 0.7rem; border-bottom: 1px solid var(--border-soft); vertical-align: middle; }
  .adm-table th { font-size: 0.76rem; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-muted); }
  .adm-badge { display: inline-block; padding: 0.18rem 0.55rem; border-radius: 999px; font-size: 0.75rem; font-weight: 800; white-space: nowrap; }
  .adm-badge-green { background: #d8f3dc; color: #175226; border: 1px solid #95d5b2; }
  .adm-badge-red { background: rgba(185, 28, 28, 0.14); color: #b91c1c; border: 1px solid rgba(185, 28, 28, 0.25); }
  .adm-badge-amber { background: #fef3c7; color: #92400e; border: 1px solid #f59e0b; }
  .adm-badge-gray { background: rgba(100, 116, 139, 0.14); color: #475569; border: 1px solid rgba(100, 116, 139, 0.25); }
  html.dark-mode .adm-badge-green { background: rgba(34, 197, 94, 0.2); color: #86efac; border-color: rgba(34, 197, 94, 0.35); }
  html.dark-mode .adm-badge-red { background: rgba(239, 68, 68, 0.2); color: #fca5a5; border-color: rgba(239, 68, 68, 0.35); }
  html.dark-mode .adm-badge-amber { background: rgba(245, 158, 11, 0.2); color: #fcd34d; border-color: rgba(245, 158, 11, 0.45); }
  html.dark-mode .adm-badge-gray { background: rgba(148, 163, 184, 0.2); color: #cbd5e1; border-color: rgba(148, 163, 184, 0.35); }
  .adm-inline-select { padding: 0.3rem 0.5rem; border-radius: 8px; border: 1px solid var(--border-soft); background: var(--page-bg); color: var(--text-main); font: inherit; font-size: 0.82rem; font-weight: 600; }
  .adm-save-status { font-size: 0.78rem; font-weight: 700; margin-left: 0.4rem; }
  .adm-toolbar { display: flex; gap: 0.75rem; flex-wrap: wrap; align-items: center; justify-content: space-between; margin-bottom: 1rem; }
  .adm-search { display: flex; gap: 0.5rem; flex-wrap: wrap; align-items: center; }
  .adm-input, .adm-select { padding: 0.5rem 0.75rem; border-radius: 10px; border: 1px solid var(--border-soft); background: var(--page-bg); color: var(--text-main); font: inherit; font-size: 0.88rem; }
  .adm-btn { display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.48rem 0.85rem; border-radius: 10px; border: 1px solid var(--border-soft); background: var(--card-bg); color: var(--text-main); font: inherit; font-size: 0.84rem; font-weight: 700; text-decoration: none; cursor: pointer; }
  .adm-btn:hover { border-color: #2d6a4f; }
  .adm-btn-sm { padding: 0.3rem 0.65rem; font-size: 0.78rem; border-radius: 8px; }
  .adm-btn-primary { background: var(--hdr-primary); color: #fff; border-color: var(--hdr-primary); }
  .adm-btn-primary:hover { filter: brightness(1.06); }
  .adm-btn-danger { color: #b91c1c; border-color: rgba(185, 28, 28, 0.35); }
  .nl-select-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 0.45rem; margin-bottom: 0.85rem; padding: 0.65rem 0.85rem; border-radius: 12px; background: rgba(27, 67, 50, 0.06); border: 1px solid rgba(45, 106, 79, 0.2); }
  .nl-pill { padding: 0.35rem 0.72rem; border-radius: 999px; border: 1px solid #2d6a4f; background: var(--card-bg); color: #1b4332; font: inherit; font-size: 0.8rem; font-weight: 700; cursor: pointer; }
  .nl-pill:hover { background: #d8f3dc; }
  html.dark-mode .nl-pill { color: #b7e4c7; border-color: #52b788; }
  html.dark-mode .nl-pill:hover { background: rgba(45, 106, 79, 0.35); }
  .nl-count-badge { margin-left: auto; padding: 0.3rem 0.75rem; border-radius: 999px; background: #1b4332; color: #ecfdf5; font-size: 0.8rem; font-weight: 800; }
  .nl-studio { margin-top: 1.5rem; }
  .nl-studio-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.75rem; margin-bottom: 1rem; padding-bottom: 0.75rem; border-bottom: 1px solid var(--border-soft); }
  .nl-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.85rem 1rem; margin-bottom: 1rem; }
  @media (max-width: 640px) { .nl-grid-2 { grid-template-columns: 1fr; } }
  .nl-studio-split { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(320px, 0.95fr); gap: 1.15rem; align-items: start; }
  @media (max-width: 1080px) { .nl-studio-split { grid-template-columns: 1fr; } }
  .nl-live-pane { position: sticky; top: 4.75rem; border: 1px solid var(--border-soft); border-radius: 12px; overflow: hidden; background: var(--page-bg); }
  .nl-live-pane-head { display: flex; align-items: center; justify-content: space-between; padding: 0.55rem 0.85rem; background: #1b4332; color: #ecfdf5; font-size: 0.8rem; font-weight: 700; }
  .nl-live-frame { width: 100%; height: 470px; border: 0; background: #f4f7f5; display: block; }
  .nl-hints-bar { display: flex; flex-wrap: wrap; gap: 0.65rem; align-items: center; padding: 0.45rem 0.7rem; border: 1px solid var(--border-soft); border-top: none; border-radius: 0 0 10px 10px; background: var(--page-bg); font-size: 0.76rem; color: var(--text-muted); }
  .nl-hint-ok { color: #166534; font-weight: 700; }
  .nl-hint-warn { color: #92400e; font-weight: 700; }
  .nl-plant-picker { display: none; margin: 0.5rem 0 0.75rem; padding: 0.75rem; border-radius: 10px; border: 1px solid #2d6a4f; background: var(--page-bg); box-shadow: 0 8px 24px rgba(0,0,0,0.12); }
  .nl-plant-picker.open { display: block; }
  .nl-plant-results { max-height: 210px; overflow-y: auto; margin-top: 0.5rem; display: flex; flex-direction: column; gap: 0.35rem; }
  .nl-plant-item { display: flex; align-items: center; justify-content: space-between; gap: 0.6rem; padding: 0.45rem 0.6rem; border-radius: 8px; background: var(--card-bg); border: 1px solid var(--border-soft); font-size: 0.82rem; }
  .nl-field label { display: block; font-size: 0.78rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-muted); margin-bottom: 0.3rem; }
  .nl-field input, .nl-field select { width: 100%; box-sizing: border-box; }
  .nl-config { margin-bottom: 1rem; padding: 0.7rem 0.9rem; border-radius: 10px; border: 1px solid var(--border-soft); background: var(--page-bg); }
  .nl-config summary { cursor: pointer; font-weight: 700; font-size: 0.86rem; color: #1b4332; }
  html.dark-mode .nl-config summary { color: #b7e4c7; }
  .nl-presets { display: flex; flex-wrap: wrap; align-items: center; gap: 0.45rem; margin-bottom: 0.85rem; }
  .nl-rte-toolbar { display: flex; flex-wrap: wrap; gap: 0.35rem; padding: 0.5rem; border: 1px solid var(--border-soft); border-bottom: none; border-radius: 10px 10px 0 0; background: var(--page-bg); }
  .nl-rte-btn { padding: 0.3rem 0.55rem; border-radius: 7px; border: 1px solid var(--border-soft); background: var(--card-bg); color: var(--text-main); font: inherit; font-size: 0.8rem; font-weight: 700; cursor: pointer; }
  .nl-rte-btn:hover { background: #d8f3dc; color: #175226; border-color: #52b788; }
  .nl-rte-btn.active { background: #1b4332; color: #ecfdf5; border-color: #1b4332; }
  .nl-editor-visual { min-height: 240px; padding: 1rem; border: 1px solid var(--border-soft); border-radius: 0 0 10px 10px; background: var(--card-bg); color: var(--text-main); line-height: 1.6; outline: none; }
  .nl-editor-visual:focus { border-color: #2d6a4f; box-shadow: 0 0 0 2px rgba(45, 106, 79, 0.2); }
  .nl-editor-html { width: 100%; box-sizing: border-box; min-height: 240px; padding: 0.9rem; border: 1px solid var(--border-soft); border-radius: 0 0 10px 10px; background: var(--page-bg); color: var(--text-main); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.85rem; line-height: 1.5; }
  .nl-actions { display: flex; flex-wrap: wrap; gap: 0.65rem; align-items: center; margin-top: 1rem; }
  .nl-log { margin-top: 1rem; padding: 0.85rem; border-radius: 10px; border: 1px solid var(--border-soft); background: var(--page-bg); font-size: 0.84rem; display: none; }
  .nl-log.open { display: block; }
  .nl-modal-backdrop { position: fixed; inset: 0; background: rgba(15, 23, 42, 0.62); display: none; align-items: center; justify-content: center; z-index: 9999; padding: 1rem; }
  .nl-modal-backdrop.open { display: flex; }
  .nl-modal { background: var(--card-bg); border: 1px solid var(--border-soft); border-radius: 14px; width: 100%; max-width: 720px; max-height: 90vh; display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 20px 50px rgba(0,0,0,0.3); }
  .nl-modal-head { display: flex; align-items: center; justify-content: space-between; padding: 0.85rem 1.1rem; background: #1b4332; color: #ecfdf5; font-weight: 700; }
  .nl-modal-body { padding: 1rem; overflow-y: auto; }
  .nl-preview-frame { width: 100%; height: 520px; border: 1px solid var(--border-soft); border-radius: 8px; background: #f4f7f5; }
  .ql-edit-row { display: grid; grid-template-columns: 1.1fr 1.6fr 0.8fr 1.2fr auto; gap: 0.45rem; align-items: center; margin-bottom: 0.5rem; }
  @media (max-width: 720px) { .ql-edit-row { grid-template-columns: 1fr; padding-bottom: 0.6rem; border-bottom: 1px solid var(--border-soft); } }
</style>`;

export function renderAdminNav(
  active: "overview" | "users" | "subscriptions" | "locks" | "sitemap" | "features" | "assetmap" | "usage" | "shopstock",
  isAdminOrigin = false,
): string {
  const rightAction = isAdminOrigin
    ? `<span class="adm-badge adm-badge-green" title="Isolated admin origin with zero-cache service worker">admin.plantproject.ca</span>
    <button type="button" class="adm-btn adm-btn-primary" data-wcpp-install-admin="1" aria-label="Install WCPP Admin App">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
      Install Admin App
    </button>`
    : `<a class="adm-btn adm-btn-primary" href="/auth/admin-handoff?callbackUrl=%2Fadmin" aria-label="Open Dedicated Admin App on admin.plantproject.ca">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
      Launch Dedicated Admin App &rarr;
    </a>`;

  return `<nav class="adm-nav" aria-label="Admin App navigation">
    <a class="adm-tab${active === "overview" ? " active" : ""}" href="/admin">Command Center</a>
    <a class="adm-tab${active === "users" ? " active" : ""}" href="/admin/users">Users &amp; Newsletter</a>
    <a class="adm-tab${active === "subscriptions" ? " active" : ""}" href="/admin/subscriptions">Subscriptions</a>
    <a class="adm-tab${active === "shopstock" ? " active" : ""}" href="/admin/shop-stock">Shop Stock</a>
    <a class="adm-tab${active === "locks" ? " active" : ""}" href="/admin/locks">Access Locks</a>
    <a class="adm-tab${active === "features" ? " active" : ""}" href="/admin/plan-features">Plan Features</a>
    <a class="adm-tab${active === "sitemap" ? " active" : ""}" href="/admin/sitemap">Sitemap</a>
    <a class="adm-tab${active === "assetmap" ? " active" : ""}" href="/admin/asset-map">Asset Map</a>
    <a class="adm-tab${active === "usage" ? " active" : ""}" href="/admin/usage">AI Usage</a>
    <a class="adm-tab" href="/admin/curator">Curator &amp; Inventory &rarr;</a>
    <span class="adm-nav-spacer"></span>
    ${rightAction}
  </nav>`;
}

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return escapeHtml(iso);
  return d.toISOString().slice(0, 10);
}

export function renderAdminOverviewPage(params: {
  user: AuthUser;
  metrics: AdminOverviewMetrics;
  auditLogs: AdminAuditLogRow[];
  quickLinks?: AdminQuickLink[];
  isAdminOrigin?: boolean;
}): string {
  const { user, metrics, auditLogs } = params;
  const isAdminOrigin = Boolean(params.isAdminOrigin);
  const quickLinks = params.quickLinks?.length ? params.quickLinks : DEFAULT_ADMIN_QUICK_LINKS;
  const quickLinksJson = JSON.stringify(quickLinks).replace(/</g, "\\u003c");
  const defaultLinksJson = JSON.stringify(DEFAULT_ADMIN_QUICK_LINKS).replace(/</g, "\\u003c");

  const quickLinkCardsHtml = quickLinks
    .map(
      (ql) => `<a class="adm-ql-card" href="${escapeHtml(ql.url)}" target="_blank" rel="noopener">
        <div class="adm-ql-top">
          <span class="adm-ql-label">${escapeHtml(ql.label)}</span>
          <span class="adm-badge adm-badge-gray">${escapeHtml(ql.category)}</span>
        </div>
        ${ql.note ? `<span class="adm-ql-note">${escapeHtml(ql.note)}</span>` : ""}
      </a>`,
    )
    .join("");

  const logRows =
    auditLogs.length === 0
      ? `<tr><td colspan="4" style="color:var(--text-muted);text-align:center;padding:1.25rem;">No audit log entries yet.</td></tr>`
      : auditLogs
          .map(
            (log) => `<tr>
          <td><code>${escapeHtml(log.action)}</code></td>
          <td>${escapeHtml(log.actorEmail ?? "CLI / System")}</td>
          <td>${escapeHtml(log.targetType ?? "—")} ${log.targetId ? `<code>${escapeHtml(log.targetId.slice(0, 12))}</code>` : ""}</td>
          <td>${fmtDate(log.createdAt)}</td>
        </tr>`,
          )
          .join("");

  return renderLayout({
    title: "Admin — Command Center",
    user,
    noIndex: true,
    ...adminLayoutPwaOptions(isAdminOrigin),
    extraHead: `${renderAdminPwaHead(isAdminOrigin)}${ADMIN_STYLES}`,
    body: `<div class="adm-wrap">
      <div class="adm-app-header">
        <div>
          <h1 style="margin:0;font-size:1.65rem;color:var(--hdr-primary);">Admin — West Coast Plant Project</h1>
          <p style="margin:0.2rem 0 0 0;color:var(--text-muted);font-size:0.9rem;">Installable command center for inventory, orders, dataset edits, newsletters, sitemaps &amp; analytics.</p>
        </div>
        <div style="display:flex;gap:0.5rem;flex-wrap:wrap;align-items:center;">
          <button type="button" class="adm-btn" id="adm-refresh-ops">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
            Refresh Live Data
          </button>
          <a class="adm-btn adm-btn-primary" href="/admin/curator?dataset=orders_catalog">Open Inventory Studio</a>
        </div>
      </div>

      ${renderAdminNav("overview", isAdminOrigin)}

      <section class="adm-alert-strip" id="adm-ops-alerts" aria-label="Live inventory and order alerts" aria-live="polite">
        <span style="font-size:0.8rem;font-weight:800;text-transform:uppercase;letter-spacing:0.04em;color:var(--text-muted);">Live Alerts</span>
        <span class="adm-alert-pill" id="adm-alert-loading">Loading live inventory, orders &amp; sitemap status...</span>
      </section>

      <section class="adm-grid" aria-label="Key metrics">
        <div class="adm-stat">
          <div class="adm-stat-label">Total Users</div>
          <div class="adm-stat-val">${metrics.totalUsers}</div>
          <div class="adm-stat-sub">${metrics.activeProSubscriptions} active Pro</div>
        </div>
        <div class="adm-stat">
          <div class="adm-stat-label">Newsletter Opt-In</div>
          <div class="adm-stat-val">${metrics.newsletterSubscribersCount}</div>
          <div class="adm-stat-sub">Ready for broadcast</div>
        </div>
        <div class="adm-stat">
          <div class="adm-stat-label">Live Plant SKUs</div>
          <div class="adm-stat-val" id="adm-kpi-skus">&hellip;</div>
          <div class="adm-stat-sub" id="adm-kpi-skus-sub">Checking sheet...</div>
        </div>
        <div class="adm-stat">
          <div class="adm-stat-label">Orders &amp; Pre-Orders</div>
          <div class="adm-stat-val" id="adm-kpi-orders">&hellip;</div>
          <div class="adm-stat-sub" id="adm-kpi-orders-sub">Checking sheet...</div>
        </div>
        <div class="adm-stat">
          <div class="adm-stat-label">Sitemap URLs</div>
          <div class="adm-stat-val" id="adm-kpi-sitemap">&hellip;</div>
          <div class="adm-stat-sub" id="adm-kpi-sitemap-sub">Auditing sitemap.xml...</div>
        </div>
        <div class="adm-stat">
          <div class="adm-stat-label">Saved User Work</div>
          <div class="adm-stat-val">${metrics.savedPlantsCount + metrics.gardenBedDesignsCount}</div>
          <div class="adm-stat-sub">${metrics.savedPlantsCount} plants &middot; ${metrics.gardenBedDesignsCount} beds</div>
        </div>
      </section>

      <section class="adm-modules-grid" aria-label="Admin workspaces">
        <div class="adm-module-card">
          <div class="adm-module-head">
            <h2 class="adm-module-title">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>
              Inventory Control
            </h2>
          </div>
          <p class="adm-module-desc">Adjust live plant quantities, CAD pricing, pot formats, and pre-order toggles.</p>
          <div class="adm-module-actions">
            <a class="adm-btn adm-btn-sm adm-btn-primary" href="/admin/curator?dataset=orders_catalog">Manage Inventory</a>
            <a class="adm-btn adm-btn-sm" href="/orders.html" target="_blank" rel="noopener">View Shop</a>
          </div>
        </div>

        <div class="adm-module-card">
          <div class="adm-module-head">
            <h2 class="adm-module-title">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
              Orders &amp; Pre-Orders
            </h2>
          </div>
          <p class="adm-module-desc">Review live orders from Google Sheets and send pre-order restock emails.</p>
          <div class="adm-module-actions">
            <a class="adm-btn adm-btn-sm adm-btn-primary" href="/admin/curator?dataset=orders_log">Orders Log</a>
            <a class="adm-btn adm-btn-sm" href="/admin/curator?dataset=preorders_log">Pre-Orders</a>
          </div>
        </div>

        <div class="adm-module-card">
          <div class="adm-module-head">
            <h2 class="adm-module-title">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              Dataset &amp; Site Edits
            </h2>
          </div>
          <p class="adm-module-desc">Edit BC Native Plant profiles, blog updates, calendar tips, crops, and biocontrols.</p>
          <div class="adm-module-actions">
            <a class="adm-btn adm-btn-sm adm-btn-primary" href="/admin/curator?dataset=native_core212">Plant Profiles</a>
            <a class="adm-btn adm-btn-sm" href="/admin/curator?dataset=blog_posts">Blog</a>
            <a class="adm-btn adm-btn-sm" href="/admin/curator?dataset=site_updates">Updates</a>
          </div>
        </div>

        <div class="adm-module-card">
          <div class="adm-module-head">
            <h2 class="adm-module-title">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
              Emails &amp; Newsletters
            </h2>
          </div>
          <p class="adm-module-desc">Compose branded broadcasts via Resend or Gmail Relay, or export subscriber CSV.</p>
          <div class="adm-module-actions">
            <a class="adm-btn adm-btn-sm adm-btn-primary" href="/admin/users#newsletter-studio">Compose Email</a>
            <a class="adm-btn adm-btn-sm" href="/api/admin/newsletter/export.csv">Export CSV</a>
          </div>
        </div>

        <div class="adm-module-card">
          <div class="adm-module-head">
            <h2 class="adm-module-title">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
              Sitemap &amp; SEO
            </h2>
          </div>
          <p class="adm-module-desc">Inspect all sitemap.xml URLs, verify live HTTP 200 status, and export XML.</p>
          <div class="adm-module-actions">
            <a class="adm-btn adm-btn-sm adm-btn-primary" href="/admin/sitemap">Sitemap Inspector</a>
            <a class="adm-btn adm-btn-sm" href="/sitemap.xml" target="_blank" rel="noopener">Raw XML</a>
          </div>
        </div>

        <div class="adm-module-card">
          <div class="adm-module-head">
            <h2 class="adm-module-title">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
              Members &amp; Locks
            </h2>
          </div>
          <p class="adm-module-desc">Manage user roles, Pro plans, Stripe subscriptions, and Pro/Curator page locks.</p>
          <div class="adm-module-actions">
            <a class="adm-btn adm-btn-sm adm-btn-primary" href="/admin/locks">Access Locks</a>
            <a class="adm-btn adm-btn-sm" href="/admin/plan-features">Plan Features</a>
            <a class="adm-btn adm-btn-sm" href="/admin/users">Users</a>
            <a class="adm-btn adm-btn-sm" href="/admin/subscriptions">Subs</a>
          </div>
        </div>

        <div class="adm-module-card">
          <div class="adm-module-head">
            <h2 class="adm-module-title">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              Offline Backup &amp; Recovery
            </h2>
          </div>
          <p class="adm-module-desc">Download the offline disaster-recovery site bundle (.zip) or a live D1 configuration snapshot.</p>
          <div class="adm-module-actions">
            <a class="adm-btn adm-btn-sm adm-btn-primary" href="/api/admin/offline-bundle/snapshot.json">D1 Snapshot (.json)</a>
            <a class="adm-btn adm-btn-sm" href="/api/admin/offline-bundle">Offline Site (.zip)</a>
          </div>
        </div>
      </section>

      <section class="adm-split-2" aria-label="Live inventory and orders preview">
        <div class="adm-card" style="margin-bottom:0;">
          <div class="adm-toolbar" style="margin-bottom:0.75rem;">
            <div>
              <h2 style="margin:0;font-size:1.08rem;color:var(--hdr-primary);">Inventory Watchlist</h2>
              <span id="adm-inv-source" style="font-size:0.76rem;color:var(--text-muted);">Loading live stock...</span>
            </div>
            <div style="display:flex;gap:0.45rem;align-items:center;">
              <div class="adm-seg" role="group" aria-label="Inventory filter">
                <button type="button" id="adm-inv-tab-alerts" class="active" aria-pressed="true">Alerts</button>
                <button type="button" id="adm-inv-tab-all" aria-pressed="false">All</button>
              </div>
              <a class="adm-btn adm-btn-sm" href="/admin/shop-stock">Edit Stock</a>
            </div>
          </div>
          <div class="adm-table-wrap">
            <table class="adm-table">
              <thead><tr><th>Plant</th><th>Format</th><th>Qty</th><th>Status</th></tr></thead>
              <tbody id="adm-inv-tbody"><tr><td colspan="4" style="color:var(--text-muted);text-align:center;">Loading inventory...</td></tr></tbody>
            </table>
          </div>
        </div>

        <div class="adm-card" style="margin-bottom:0;">
          <div class="adm-toolbar" style="margin-bottom:0.75rem;">
            <div>
              <h2 style="margin:0;font-size:1.08rem;color:var(--hdr-primary);">Recent Orders &amp; Pre-Orders</h2>
              <span id="adm-ord-source" style="font-size:0.76rem;color:var(--text-muted);">Loading orders feed...</span>
            </div>
            <div style="display:flex;gap:0.45rem;align-items:center;">
              <div class="adm-seg" role="group" aria-label="Orders view">
                <button type="button" id="adm-ord-tab-orders" class="active" aria-pressed="true">Orders</button>
                <button type="button" id="adm-ord-tab-preorders" aria-pressed="false">Pre-Orders</button>
              </div>
              <a class="adm-btn adm-btn-sm" href="/admin/curator?dataset=orders_log">Open</a>
            </div>
          </div>
          <div class="adm-table-wrap">
            <table class="adm-table">
              <thead id="adm-ord-thead"><tr><th>Date</th><th>Customer</th><th>Summary</th><th>Status</th></tr></thead>
              <tbody id="adm-ord-tbody"><tr><td colspan="4" style="color:var(--text-muted);text-align:center;">Loading orders...</td></tr></tbody>
            </table>
          </div>
        </div>
      </section>

      <section class="adm-card" aria-label="Quick-Link Launchpad">
        <div class="adm-toolbar" style="margin-bottom:0.85rem;">
          <div>
            <h2 style="margin:0;font-size:1.12rem;color:var(--hdr-primary);">Quick-Link Launchpad (Analytics &amp; External Tools)</h2>
            <p style="margin:0.15rem 0 0;font-size:0.82rem;color:var(--text-muted);">One-click shortcuts saved to D1 across all your installed Admin App devices.</p>
          </div>
          <button type="button" class="adm-btn" id="adm-edit-ql-btn">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
            Customize Links
          </button>
        </div>
        <div class="adm-launchpad-grid" id="adm-ql-grid">${quickLinkCardsHtml}</div>
      </section>

      <section class="adm-card" style="margin-bottom:0;">
        <h2 style="margin:0 0 0.85rem 0;font-size:1.1rem;color:var(--hdr-primary);">Recent Audit Logs</h2>
        <div class="adm-table-wrap">
          <table class="adm-table">
            <thead><tr><th>Action</th><th>Actor</th><th>Target</th><th>Date</th></tr></thead>
            <tbody>${logRows}</tbody>
          </table>
        </div>
      </section>
    </div>

    <div class="nl-modal-backdrop" id="adm-ql-modal" role="dialog" aria-modal="true" aria-label="Customize Quick Links">
      <div class="nl-modal" style="max-width:860px;">
        <div class="nl-modal-head">
          <span>Customize Quick-Link Launchpad</span>
          <button type="button" class="adm-btn adm-btn-sm" id="adm-ql-close">Close</button>
        </div>
        <div class="nl-modal-body">
          <p style="margin:0 0 0.75rem;font-size:0.84rem;color:var(--text-muted);">Paste your exact Google Analytics property URL, Google Sheet edit URL, or add any custom admin bookmark.</p>
          <div id="adm-ql-rows"></div>
          <div style="display:flex;gap:0.5rem;flex-wrap:wrap;align-items:center;margin-top:0.85rem;">
            <button type="button" class="adm-btn" id="adm-ql-add">+ Add Link</button>
            <button type="button" class="adm-btn" id="adm-ql-reset">Reset Defaults</button>
            <span id="adm-ql-status" style="font-size:0.82rem;font-weight:700;color:var(--hdr-primary);margin-left:auto;"></span>
            <button type="button" class="adm-btn adm-btn-primary" id="adm-ql-save">Save to Cloud</button>
          </div>
        </div>
      </div>
    </div>

    <script>
      (function () {
        var quickLinks = ${quickLinksJson};
        var defaultLinks = ${defaultLinksJson};
        var opsData = null;
        var invMode = "alerts";
        var ordMode = "orders";

        function esc(str) {
          return String(str == null ? "" : str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
        }

        function renderAlerts() {
          var strip = document.getElementById("adm-ops-alerts");
          if (!strip || !opsData) return;
          var inv = opsData.inventory || {};
          var pre = opsData.preorders || {};
          var ord = opsData.orders || {};
          var sm = opsData.sitemap || {};
          var pills = [
            '<span style="font-size:0.8rem;font-weight:800;text-transform:uppercase;letter-spacing:0.04em;color:var(--text-muted);">Live Alerts</span>'
          ];
          pills.push(
            '<a class="adm-alert-pill ' + (inv.outOfStockCount > 0 ? "danger" : "ok") + '" href="/admin/curator?dataset=orders_catalog">' +
            'Out of Stock: ' + (inv.outOfStockCount || 0) + '</a>'
          );
          pills.push(
            '<a class="adm-alert-pill ' + (inv.lowStockCount > 0 ? "warn" : "ok") + '" href="/admin/curator?dataset=orders_catalog">' +
            'Low Stock (&le;3): ' + (inv.lowStockCount || 0) + '</a>'
          );
          pills.push(
            '<a class="adm-alert-pill ' + (pre.pendingCount > 0 ? "warn" : "ok") + '" href="/admin/curator?dataset=preorders_log">' +
            'Pending Pre-Orders: ' + (pre.pendingCount || 0) + '</a>'
          );
          pills.push(
            '<a class="adm-alert-pill ok" href="/admin/curator?dataset=orders_log">' +
            'Orders (7d): ' + (ord.recentCount7d || 0) + ' / ' + (ord.totalCount || 0) + ' total</a>'
          );
          pills.push(
            '<a class="adm-alert-pill ' + ((sm.duplicateCount || 0) + (sm.nonCanonicalCount || 0) > 0 ? "danger" : "ok") + '" href="/admin/sitemap">' +
            'Sitemap: ' + (sm.totalUrls || 0) + ' URLs</a>'
          );
          strip.innerHTML = pills.join("");
        }

        function renderKpis() {
          if (!opsData) return;
          var inv = opsData.inventory || {};
          var pre = opsData.preorders || {};
          var ord = opsData.orders || {};
          var sm = opsData.sitemap || {};
          var elSkus = document.getElementById("adm-kpi-skus");
          var elSkusSub = document.getElementById("adm-kpi-skus-sub");
          if (elSkus) elSkus.textContent = String(inv.totalSkus || 0);
          if (elSkusSub) elSkusSub.textContent = (inv.inStockCount || 0) + " in stock · " + (inv.lowStockCount || 0) + " low · " + (inv.outOfStockCount || 0) + " out";

          var elOrd = document.getElementById("adm-kpi-orders");
          var elOrdSub = document.getElementById("adm-kpi-orders-sub");
          if (elOrd) elOrd.textContent = String(ord.totalCount || 0);
          if (elOrdSub) elOrdSub.textContent = (ord.recentCount7d || 0) + " in last 7d · " + (pre.pendingCount || 0) + " pending pre-orders";

          var elSm = document.getElementById("adm-kpi-sitemap");
          var elSmSub = document.getElementById("adm-kpi-sitemap-sub");
          if (elSm) elSm.textContent = String(sm.totalUrls || 0);
          if (elSmSub) elSmSub.textContent = sm.latestLastmod ? "Updated " + sm.latestLastmod : "sitemap.xml";
        }

        function renderInventoryTable() {
          var tbody = document.getElementById("adm-inv-tbody");
          var srcEl = document.getElementById("adm-inv-source");
          if (!tbody || !opsData) return;
          var inv = opsData.inventory || {};
          if (srcEl) {
            var baseLabel = inv.source === "d1" ? "Live shop stock (Cloudflare)" : inv.source === "google-sheet" ? "Live Google Sheet feed" : "Catalog JSON";
            srcEl.textContent = inv.hasOverrides ? baseLabel + " + Curator overrides" : baseLabel;
          }
          var list = Array.isArray(inv.watchlist) ? inv.watchlist : [];
          var filtered = invMode === "alerts"
            ? list.filter(function (it) { return it.level === "out" || it.level === "low" || it.level === "preorder"; })
            : list;
          if (!filtered.length) {
            tbody.innerHTML = '<tr><td colspan="4" style="color:var(--text-muted);text-align:center;padding:1rem;">All plant inventory SKUs are well stocked.</td></tr>';
            return;
          }
          tbody.innerHTML = filtered.slice(0, 12).map(function (item) {
            var badgeCls = item.level === "out" ? "adm-badge-red" : item.level === "low" ? "adm-badge-amber" : item.level === "preorder" ? "adm-badge-gray" : "adm-badge-green";
            var label = item.level === "out" ? "Out of Stock" : item.level === "low" ? "Low Stock" : item.level === "preorder" ? "Pre-Order" : "In Stock";
            return "<tr>" +
              "<td><strong>" + esc(item.name) + "</strong>" + (item.price ? '<div style="font-size:0.75rem;color:var(--text-muted);">$' + esc(item.price) + " CAD</div>" : "") + "</td>" +
              "<td>" + esc(item.potSize || "—") + "</td>" +
              "<td><strong>" + esc(item.qty) + "</strong></td>" +
              '<td><span class="adm-badge ' + badgeCls + '">' + esc(label) + "</span></td>" +
              "</tr>";
          }).join("");
        }

        function renderOrdersTable() {
          var thead = document.getElementById("adm-ord-thead");
          var tbody = document.getElementById("adm-ord-tbody");
          var srcEl = document.getElementById("adm-ord-source");
          if (!tbody || !thead || !opsData) return;
          if (ordMode === "orders") {
            var ord = opsData.orders || {};
            if (srcEl) {
              var ordSuffix = ord.hasOverrides ? " (synced with Curator)" : "";
              srcEl.textContent = ord.source === "google-sheet" || ord.source === "curator"
                ? (ord.totalCount || 0) + " active orders" + ordSuffix
                : "Orders Sheet unavailable right now";
            }
            thead.innerHTML = "<tr><th>Date</th><th>Customer</th><th>Summary</th><th>Status</th></tr>";
            var items = Array.isArray(ord.items) ? ord.items : [];
            if (!items.length) {
              tbody.innerHTML = '<tr><td colspan="4" style="color:var(--text-muted);text-align:center;padding:1rem;">No orders found in sheet yet.</td></tr>';
              return;
            }
            tbody.innerHTML = items.slice(0, 10).map(function (o) {
              return "<tr>" +
                '<td style="white-space:nowrap;font-size:0.8rem;">' + esc((o.date || "—").slice(0, 10)) + "</td>" +
                "<td><strong>" + esc(o.customer) + "</strong>" + (o.email ? '<div style="font-size:0.75rem;color:var(--text-muted);">' + esc(o.email) + "</div>" : "") + "</td>" +
                '<td style="max-width:220px;font-size:0.82rem;">' + esc(o.summary || "—") + (o.total ? ' <strong>(' + esc(o.total) + ")</strong>" : "") + "</td>" +
                '<td><span class="adm-badge adm-badge-green">' + esc(o.status || "Logged") + "</span></td>" +
                "</tr>";
            }).join("");
          } else {
            var pre = opsData.preorders || {};
            if (srcEl) {
              srcEl.textContent = (pre.pendingCount || 0) + " pending of " + (pre.totalCount || 0) + " pre-orders";
            }
            thead.innerHTML = "<tr><th>Date</th><th>Customer</th><th>Plant &amp; Qty</th><th>Status</th></tr>";
            var pItems = Array.isArray(pre.items) ? pre.items : [];
            if (!pItems.length) {
              tbody.innerHTML = '<tr><td colspan="4" style="color:var(--text-muted);text-align:center;padding:1rem;">No pre-orders recorded yet.</td></tr>';
              return;
            }
            tbody.innerHTML = pItems.slice(0, 10).map(function (p) {
              var cls = p.pending ? "adm-badge-amber" : "adm-badge-green";
              return "<tr>" +
                '<td style="white-space:nowrap;font-size:0.8rem;">' + esc(p.date || "—") + "</td>" +
                "<td><strong>" + esc(p.customer) + "</strong>" + (p.city ? '<div style="font-size:0.75rem;color:var(--text-muted);">' + esc(p.city) + "</div>" : "") + "</td>" +
                "<td>" + esc(p.plantName) + " &times; " + esc(p.qty) + "</td>" +
                '<td><span class="adm-badge ' + cls + '">' + esc(p.status) + "</span></td>" +
                "</tr>";
            }).join("");
          }
        }

        async function loadOpsSummary() {
          var refreshBtn = document.getElementById("adm-refresh-ops");
          if (refreshBtn) refreshBtn.disabled = true;
          try {
            var res = await fetch("/api/admin/ops-summary", { cache: "no-store" });
            if (!res.ok) throw new Error("Failed");
            opsData = await res.json();
            renderAlerts();
            renderKpis();
            renderInventoryTable();
            renderOrdersTable();
          } catch (_e) {
            var strip = document.getElementById("adm-ops-alerts");
            if (strip) strip.innerHTML = '<span class="adm-alert-pill danger">Could not load live ops summary. Click Refresh to retry.</span>';
          } finally {
            if (refreshBtn) refreshBtn.disabled = false;
          }
        }

        var btnInvAlerts = document.getElementById("adm-inv-tab-alerts");
        var btnInvAll = document.getElementById("adm-inv-tab-all");
        if (btnInvAlerts && btnInvAll) {
          btnInvAlerts.addEventListener("click", function () {
            invMode = "alerts";
            btnInvAlerts.classList.add("active");
            btnInvAlerts.setAttribute("aria-pressed", "true");
            btnInvAll.classList.remove("active");
            btnInvAll.setAttribute("aria-pressed", "false");
            renderInventoryTable();
          });
          btnInvAll.addEventListener("click", function () {
            invMode = "all";
            btnInvAll.classList.add("active");
            btnInvAll.setAttribute("aria-pressed", "true");
            btnInvAlerts.classList.remove("active");
            btnInvAlerts.setAttribute("aria-pressed", "false");
            renderInventoryTable();
          });
        }

        var btnOrdOrders = document.getElementById("adm-ord-tab-orders");
        var btnOrdPre = document.getElementById("adm-ord-tab-preorders");
        if (btnOrdOrders && btnOrdPre) {
          btnOrdOrders.addEventListener("click", function () {
            ordMode = "orders";
            btnOrdOrders.classList.add("active");
            btnOrdOrders.setAttribute("aria-pressed", "true");
            btnOrdPre.classList.remove("active");
            btnOrdPre.setAttribute("aria-pressed", "false");
            renderOrdersTable();
          });
          btnOrdPre.addEventListener("click", function () {
            ordMode = "preorders";
            btnOrdPre.classList.add("active");
            btnOrdPre.setAttribute("aria-pressed", "true");
            btnOrdOrders.classList.remove("active");
            btnOrdOrders.setAttribute("aria-pressed", "false");
            renderOrdersTable();
          });
        }

        var refreshBtn = document.getElementById("adm-refresh-ops");
        if (refreshBtn) refreshBtn.addEventListener("click", loadOpsSummary);

        // Quick-Link Launchpad editor
        function renderQuickLinksGrid() {
          var grid = document.getElementById("adm-ql-grid");
          if (!grid) return;
          grid.innerHTML = quickLinks.map(function (ql) {
            return '<a class="adm-ql-card" href="' + esc(ql.url) + '" target="_blank" rel="noopener">' +
              '<div class="adm-ql-top"><span class="adm-ql-label">' + esc(ql.label) + '</span><span class="adm-badge adm-badge-gray">' + esc(ql.category) + '</span></div>' +
              (ql.note ? '<span class="adm-ql-note">' + esc(ql.note) + "</span>" : "") +
              "</a>";
          }).join("");
        }

        var qlModal = document.getElementById("adm-ql-modal");
        var qlRowsWrap = document.getElementById("adm-ql-rows");
        var qlStatus = document.getElementById("adm-ql-status");

        function addEditorRow(link) {
          if (!qlRowsWrap) return;
          var item = link || { label: "", url: "https://", category: "Analytics", note: "" };
          var row = document.createElement("div");
          row.className = "ql-edit-row";
          var cats = ["Analytics", "Operations", "Commerce", "Platform", "Site"];
          var catOpts = cats.map(function (c) {
            return '<option value="' + c + '"' + (item.category === c ? " selected" : "") + ">" + c + "</option>";
          }).join("");
          row.innerHTML =
            '<input type="text" class="adm-input ql-in-label" placeholder="Label (e.g. GA4)" value="' + esc(item.label) + '" />' +
            '<input type="url" class="adm-input ql-in-url" placeholder="https://..." value="' + esc(item.url) + '" />' +
            '<select class="adm-select ql-in-cat">' + catOpts + "</select>" +
            '<input type="text" class="adm-input ql-in-note" placeholder="Short note" value="' + esc(item.note || "") + '" />' +
            '<button type="button" class="adm-btn adm-btn-sm adm-btn-danger ql-in-del" aria-label="Remove link">&times;</button>';
          var delBtn = row.querySelector(".ql-in-del");
          if (delBtn) delBtn.addEventListener("click", function () { row.remove(); });
          qlRowsWrap.appendChild(row);
        }

        function openQlModal() {
          if (!qlModal || !qlRowsWrap) return;
          qlRowsWrap.innerHTML = "";
          quickLinks.forEach(addEditorRow);
          if (qlStatus) qlStatus.textContent = "";
          qlModal.classList.add("open");
        }

        var editQlBtn = document.getElementById("adm-edit-ql-btn");
        var closeQlBtn = document.getElementById("adm-ql-close");
        var addQlBtn = document.getElementById("adm-ql-add");
        var resetQlBtn = document.getElementById("adm-ql-reset");
        var saveQlBtn = document.getElementById("adm-ql-save");

        if (editQlBtn) editQlBtn.addEventListener("click", openQlModal);
        if (closeQlBtn && qlModal) closeQlBtn.addEventListener("click", function () { qlModal.classList.remove("open"); });
        if (qlModal) qlModal.addEventListener("click", function (ev) { if (ev.target === qlModal) qlModal.classList.remove("open"); });
        if (addQlBtn) addQlBtn.addEventListener("click", function () { addEditorRow(); });
        if (resetQlBtn && qlRowsWrap) {
          resetQlBtn.addEventListener("click", function () {
            qlRowsWrap.innerHTML = "";
            defaultLinks.forEach(addEditorRow);
            if (qlStatus) qlStatus.textContent = "Loaded defaults — click Save to Cloud to apply.";
          });
        }
        if (saveQlBtn && qlRowsWrap) {
          saveQlBtn.addEventListener("click", async function () {
            var rows = Array.prototype.slice.call(qlRowsWrap.querySelectorAll(".ql-edit-row"));
            var payload = rows.map(function (r, idx) {
              return {
                id: "ql-" + (idx + 1),
                label: (r.querySelector(".ql-in-label") || {}).value || "",
                url: (r.querySelector(".ql-in-url") || {}).value || "",
                category: (r.querySelector(".ql-in-cat") || {}).value || "Site",
                note: (r.querySelector(".ql-in-note") || {}).value || ""
              };
            }).filter(function (x) { return x.label.trim() && x.url.trim(); });
            saveQlBtn.disabled = true;
            if (qlStatus) qlStatus.textContent = "Saving...";
            try {
              var resp = await fetch("/api/admin/quick-links", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ links: payload })
              });
              var data = await resp.json();
              if (!resp.ok) throw new Error(data.error || "Save failed");
              quickLinks = Array.isArray(data.links) ? data.links : payload;
              renderQuickLinksGrid();
              if (qlStatus) qlStatus.textContent = "Saved!";
              setTimeout(function () { if (qlModal) qlModal.classList.remove("open"); }, 500);
            } catch (err) {
              if (qlStatus) qlStatus.textContent = err && err.message ? err.message : "Could not save.";
            } finally {
              saveQlBtn.disabled = false;
            }
          });
        }

        loadOpsSummary();
      })();
    </script>`,
  });
}

export function renderAdminUsersPage(params: {
  user: AuthUser;
  users: AdminUserRow[];
  query: string;
  newsletterFilter: string;
  isAdminOrigin?: boolean;
}): string {
  const { user, users, query, newsletterFilter } = params;
  const isAdminOrigin = Boolean(params.isAdminOrigin);
  const rows =
    users.length === 0
      ? `<tr><td colspan="8" style="color:var(--text-muted);text-align:center;padding:1.25rem;">No matching users found.</td></tr>`
      : users
          .map((u) => {
            const isSelf = u.id === user.id;
            const roleUpper = (u.role ?? "USER").toUpperCase();
            const roleBadge =
              roleUpper === "ADMIN"
                ? `<span class="adm-badge adm-badge-amber">ADMIN</span>`
                : roleUpper === "CURATOR"
                  ? `<span class="adm-badge adm-badge-green">CURATOR</span>`
                  : `<span class="adm-badge adm-badge-gray">USER</span>`;
            const planVal =
              u.planId === "pro" || u.planId === "lifetime" ? u.planId : "free";
            const statusVal = u.suspendedAt ? "suspended" : "active";
            const nlVal = u.newsletterOptIn ? "true" : "false";

            return `<tr data-user-row="${escapeHtml(u.id)}">
              <td style="width:36px;text-align:center;">
                <input type="checkbox" class="nl-row-check" aria-label="Select ${escapeHtml(u.email)}" data-user-id="${escapeHtml(u.id)}" data-email="${escapeHtml(u.email)}" data-name="${escapeHtml(u.name ?? "")}" data-plan="${planVal}" data-opted-in="${nlVal}" />
              </td>
              <td>
                <div style="font-weight:700;display:flex;align-items:center;gap:0.4rem;flex-wrap:wrap;">
                  <span>${escapeHtml(u.name ?? "—")}</span>
                  ${roleBadge}
                  ${isSelf ? `<span style="font-size:0.72rem;color:var(--text-muted);">(You)</span>` : ""}
                </div>
                <div style="font-size:0.82rem;color:var(--text-muted);">${escapeHtml(u.email)}</div>
              </td>
              <td>
                <select class="adm-inline-select" data-field="plan" aria-label="Plan for ${escapeHtml(u.email)}">
                  <option value="free"${planVal === "free" ? " selected" : ""}>Free (25 plants)</option>
                  <option value="pro"${planVal === "pro" ? " selected" : ""}>Pro / Supporter</option>
                  <option value="lifetime"${planVal === "lifetime" ? " selected" : ""}>Lifetime</option>
                </select>
              </td>
              <td>
                <select class="adm-inline-select" data-field="role" aria-label="Role for ${escapeHtml(u.email)}">
                  <option value="user"${roleUpper === "USER" ? " selected" : ""}${isSelf ? " disabled" : ""}>User</option>
                  <option value="curator"${roleUpper === "CURATOR" ? " selected" : ""}${isSelf ? " disabled" : ""}>Curator</option>
                  <option value="admin"${roleUpper === "ADMIN" ? " selected" : ""}>Admin</option>
                </select>
              </td>
              <td>
                <select class="adm-inline-select" data-field="status" aria-label="Status for ${escapeHtml(u.email)}">
                  <option value="active"${statusVal === "active" ? " selected" : ""}>Active</option>
                  <option value="suspended"${statusVal === "suspended" ? " selected" : ""}${isSelf ? " disabled" : ""}>Suspended</option>
                </select>
              </td>
              <td>
                <select class="adm-inline-select" data-field="newsletterOptIn" aria-label="Newsletter for ${escapeHtml(u.email)}">
                  <option value="true"${nlVal === "true" ? " selected" : ""}>Opted In</option>
                  <option value="false"${nlVal === "false" ? " selected" : ""}>Unsubscribed</option>
                </select>
              </td>
              <td>${fmtDate(u.createdAt)}</td>
              <td>
                <button type="button" class="adm-btn adm-btn-primary" data-save-user="${escapeHtml(u.id)}">Save</button>
                <span class="adm-save-status" data-status-for="${escapeHtml(u.id)}"></span>
              </td>
            </tr>`;
          })
          .join("");

  return renderLayout({
    title: "Users & Newsletter — WCPP Admin App",
    user,
    noIndex: true,
    ...adminLayoutPwaOptions(isAdminOrigin),
    extraHead: `${renderAdminPwaHead(isAdminOrigin)}${ADMIN_STYLES}`,
    body: `<div class="adm-wrap">
      <h1 style="margin:0 0 0.75rem 0;font-size:1.65rem;color:var(--hdr-primary);">Users &amp; Newsletter</h1>
      ${renderAdminNav("users", isAdminOrigin)}
      <section class="adm-card">
        <div class="adm-toolbar">
          <form method="GET" action="/admin/users" class="adm-search">
            <input class="adm-input" type="search" name="q" value="${escapeHtml(query)}" placeholder="Search email or name..." aria-label="Search users" />
            <select class="adm-select" name="newsletter" aria-label="Newsletter filter">
              <option value=""${newsletterFilter !== "opted_in" ? " selected" : ""}>All users</option>
              <option value="opted_in"${newsletterFilter === "opted_in" ? " selected" : ""}>Newsletter Opted-In</option>
            </select>
            <button type="submit" class="adm-btn adm-btn-primary">Filter</button>
          </form>
          <a class="adm-btn" href="/api/admin/newsletter/export.csv">Export Newsletter Subscribers CSV</a>
        </div>
        <div class="nl-select-bar" role="region" aria-label="Recipient quick selection">
          <button type="button" class="nl-pill" id="nl-quick-opted-in">Select All Opted-In</button>
          <button type="button" class="nl-pill" id="nl-quick-pro">Select Pro/Paid</button>
          <button type="button" class="nl-pill" id="nl-quick-free">Select Free Tier</button>
          <button type="button" class="nl-pill" id="nl-quick-none">Deselect All</button>
          <span class="nl-count-badge" id="nl-selected-badge">0 recipients selected</span>
        </div>
        <div class="adm-table-wrap">
          <table class="adm-table">
            <thead><tr><th style="width:36px;text-align:center;"><input type="checkbox" id="nl-select-all" aria-label="Select all visible users" /></th><th>User</th><th>Plan</th><th>Role</th><th>Status</th><th>Newsletter</th><th>Joined</th><th>Action</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </section>

      <section id="newsletter-studio" class="adm-card nl-studio" aria-label="Newsletter Composer Studio">
        <div class="nl-studio-head">
          <div>
            <h2 style="margin:0;font-size:1.25rem;color:#1b4332;">Newsletter Composer Studio</h2>
            <p style="margin:0.2rem 0 0;font-size:0.84rem;color:var(--text-muted);">Compose branded emails and deliver via Resend API or Google Apps Script Gmail Relay.</p>
          </div>
          <span class="adm-badge adm-badge-green">Dual-Provider Delivery</span>
        </div>

        <div class="nl-grid-2">
          <div class="nl-field">
            <label for="nl-subject">Subject Line</label>
            <input class="adm-input" id="nl-subject" type="text" placeholder="e.g. This Week in the Surrey Garden" />
          </div>
          <div class="nl-field">
            <label for="nl-preheader">Preheader / Preview Text</label>
            <input class="adm-input" id="nl-preheader" type="text" placeholder="Short inbox preview snippet..." />
          </div>
          <div class="nl-field">
            <label for="nl-reply-to">Reply-To</label>
            <input class="adm-input" id="nl-reply-to" type="email" value="willismdr@gmail.com" />
          </div>
          <div class="nl-field">
            <label for="nl-provider">Delivery Provider</label>
            <select class="adm-select" id="nl-provider">
              <option value="auto" selected>Auto: Resend -&gt; Gmail Relay Fallback</option>
              <option value="resend">Resend API (@plantproject.ca)</option>
              <option value="gmail_relay">Google Apps Script Gmail Relay (willismdr@gmail.com)</option>
            </select>
          </div>
        </div>

        <details class="nl-config">
          <summary>Delivery Config (Google Apps Script Relay URL Override)</summary>
          <div style="display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center;margin-top:0.65rem;">
            <input class="adm-input" id="nl-relay-url" type="url" placeholder="https://script.google.com/macros/s/.../exec" style="flex:1;min-width:260px;" />
            <button type="button" class="adm-btn adm-btn-primary" id="nl-save-relay">Save URL</button>
            <button type="button" class="adm-btn" id="nl-clear-relay">Clear</button>
            <span id="nl-relay-status" style="font-size:0.8rem;font-weight:700;color:#166534;"></span>
          </div>
        </details>

        <div class="nl-presets">
          <span style="font-size:0.78rem;font-weight:700;text-transform:uppercase;color:var(--text-muted);margin-right:0.25rem;">Template Presets:</span>
          <button type="button" class="nl-pill" data-nl-preset="surrey">This Week in the Surrey Garden</button>
          <button type="button" class="nl-pill" data-nl-preset="live-plants">New Live Plants &amp; Seasonal Pre-Orders</button>
          <button type="button" class="nl-pill" data-nl-preset="seed-library">Royal Heights Seed &amp; Book Library Update</button>
          <span id="nl-draft-badge" style="margin-left:auto;font-size:0.78rem;font-weight:700;color:var(--text-muted);"></span>
          <button type="button" class="adm-btn" id="nl-clear-draft" style="padding:0.28rem 0.65rem;font-size:0.78rem;">Clear Draft</button>
        </div>

        <div class="nl-studio-split">
          <div>
            <div class="nl-rte-toolbar" role="toolbar" aria-label="Rich text formatting">
              <button type="button" class="nl-rte-btn" data-rte-cmd="bold" title="Bold"><strong>B</strong></button>
              <button type="button" class="nl-rte-btn" data-rte-cmd="italic" title="Italic"><em>I</em></button>
              <button type="button" class="nl-rte-btn" data-rte-cmd="underline" title="Underline"><u>U</u></button>
              <button type="button" class="nl-rte-btn" data-rte-block="H2" title="Heading 2">H2</button>
              <button type="button" class="nl-rte-btn" data-rte-block="H3" title="Heading 3">H3</button>
              <button type="button" class="nl-rte-btn" data-rte-cmd="insertUnorderedList" title="Bullet List">&bull; List</button>
              <button type="button" class="nl-rte-btn" data-rte-cmd="insertOrderedList" title="Numbered List">1. List</button>
              <button type="button" class="nl-rte-btn" id="nl-insert-link" title="Insert Link">Link</button>
              <button type="button" class="nl-rte-btn" id="nl-tag-plant-btn" title="Search &amp; tag a BC native plant (or type @plant)" style="border-color:#2d6a4f;color:#1b4332;">@ Tag Plant</button>
              <button type="button" class="nl-rte-btn" id="nl-insert-callout" title="Insert Plant Spotlight Card">Spotlight</button>
              <button type="button" class="nl-rte-btn" data-nl-token="{{first_name}}" title="Insert First Name Token">{{first_name}}</button>
              <button type="button" class="nl-rte-btn" data-nl-token="{{name}}" title="Insert Full Name Token">{{name}}</button>
              <button type="button" class="nl-rte-btn" id="nl-toggle-source" style="margin-left:auto;">HTML Source</button>
            </div>

            <div id="nl-plant-picker" class="nl-plant-picker" role="region" aria-label="Tag BC Native Plant">
              <div style="display:flex;gap:0.5rem;align-items:center;">
                <input class="adm-input" id="nl-plant-search" type="search" placeholder="Search 212 BC native plants (e.g. Camas, Currant, Salal, Ribes)..." style="flex:1;padding:0.4rem 0.65rem;font-size:0.84rem;" />
                <button type="button" class="adm-btn" id="nl-plant-close" style="padding:0.3rem 0.6rem;font-size:0.78rem;">Close</button>
              </div>
              <div id="nl-plant-results" class="nl-plant-results"></div>
            </div>

            <div id="nl-visual-editor" class="nl-editor-visual" style="border-radius:0;" contenteditable="true" aria-label="Newsletter visual editor">
              <p>Hi {{first_name}},</p>
              <p>Welcome to the latest update from West Coast Plant Project in Surrey, BC. Tip: type <strong>@camas</strong> or click <strong>@ Tag Plant</strong> above to auto-link any BC native plant!</p>
            </div>
            <textarea id="nl-html-editor" class="nl-editor-html" style="display:none;border-radius:0;" aria-label="Newsletter HTML source editor"></textarea>
            <div id="nl-hints-bar" class="nl-hints-bar" aria-live="polite">
              <span id="nl-hint-subj">Subject: 0 chars</span>
              <span>&bull;</span>
              <span id="nl-hint-words">0 words</span>
              <span>&bull;</span>
              <span id="nl-hint-links">0 links</span>
              <span>&bull;</span>
              <span id="nl-hint-tokens">Personalization: OK</span>
            </div>

            <div class="nl-actions">
              <button type="button" class="adm-btn" id="nl-preview-btn">Full Preview Modal</button>
              <button type="button" class="adm-btn" id="nl-test-btn">Send Test to Myself (willismdr@gmail.com)</button>
              <button type="button" class="adm-btn adm-btn-primary" id="nl-send-btn">Send Newsletter to Selected Users (0)</button>
            </div>
            <div id="nl-send-log" class="nl-log" aria-live="polite"></div>
          </div>

          <aside class="nl-live-pane" aria-label="Live branded email preview">
            <div class="nl-live-pane-head">
              <span>Live Branded Email Preview</span>
              <span id="nl-live-subj-preview" style="font-weight:500;opacity:0.85;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"></span>
            </div>
            <iframe id="nl-live-frame" class="nl-live-frame" title="Live branded email preview"></iframe>
          </aside>
        </div>
      </section>
    </div>

    <div id="nl-preview-modal" class="nl-modal-backdrop" role="dialog" aria-modal="true" aria-label="Branded Email Preview">
      <div class="nl-modal">
        <div class="nl-modal-head">
          <span>Branded Email Preview</span>
          <button type="button" class="adm-btn" id="nl-preview-close" style="padding:0.25rem 0.6rem;">Close</button>
        </div>
        <div class="nl-modal-body">
          <div id="nl-preview-meta" style="font-size:0.84rem;margin-bottom:0.65rem;color:var(--text-muted);"></div>
          <iframe id="nl-preview-frame" class="nl-preview-frame" title="Branded email preview"></iframe>
        </div>
      </div>
    </div>

    <div id="nl-confirm-modal" class="nl-modal-backdrop" role="dialog" aria-modal="true" aria-label="Confirm Newsletter Send">
      <div class="nl-modal" style="max-width:480px;">
        <div class="nl-modal-head">
          <span>Confirm Newsletter Send</span>
          <button type="button" class="adm-btn" id="nl-confirm-cancel" style="padding:0.25rem 0.6rem;">Cancel</button>
        </div>
        <div class="nl-modal-body">
          <p id="nl-confirm-summary" style="margin:0 0 1rem;line-height:1.55;"></p>
          <div style="display:flex;justify-content:flex-end;gap:0.5rem;">
            <button type="button" class="adm-btn" id="nl-confirm-no">Cancel</button>
            <button type="button" class="adm-btn adm-btn-primary" id="nl-confirm-yes">Confirm &amp; Send</button>
          </div>
        </div>
      </div>
    </div>
    <script>
    (function () {
      document.querySelectorAll("[data-save-user]").forEach(function (btn) {
        btn.addEventListener("click", async function () {
          var id = btn.getAttribute("data-save-user");
          var row = document.querySelector('tr[data-user-row="' + CSS.escape(id) + '"]');
          var statusEl = document.querySelector('[data-status-for="' + CSS.escape(id) + '"]');
          if (!row) return;
          var plan = row.querySelector('[data-field="plan"]').value;
          var role = row.querySelector('[data-field="role"]').value;
          var status = row.querySelector('[data-field="status"]').value;
          var newsletterOptIn = row.querySelector('[data-field="newsletterOptIn"]').value === "true";
          btn.disabled = true;
          if (statusEl) { statusEl.textContent = "Saving..."; statusEl.style.color = "var(--text-muted)"; }
          try {
            var res = await fetch("/api/admin/users/" + encodeURIComponent(id), {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ plan: plan, role: role, status: status, newsletterOptIn: newsletterOptIn })
            });
            var data = await res.json().catch(function () { return {}; });
            if (!res.ok) throw new Error(data.error || "Save failed");
            if (statusEl) { statusEl.textContent = "Saved ✓"; statusEl.style.color = "#166534"; }
            var cb = row.querySelector(".nl-row-check");
            if (cb) {
              cb.setAttribute("data-plan", plan);
              cb.setAttribute("data-opted-in", newsletterOptIn ? "true" : "false");
            }
          } catch (err) {
            if (statusEl) { statusEl.textContent = err.message || "Error"; statusEl.style.color = "#b91c1c"; }
          } finally {
            btn.disabled = false;
          }
        });
      });

      // --- Newsletter Recipient Selection ---
      var masterCb = document.getElementById("nl-select-all");
      var badgeEl = document.getElementById("nl-selected-badge");
      var sendBtn = document.getElementById("nl-send-btn");

      function getRowChecks() {
        return Array.prototype.slice.call(document.querySelectorAll(".nl-row-check"));
      }
      function getSelectedRecipients() {
        return getRowChecks()
          .filter(function (cb) { return cb.checked; })
          .map(function (cb) {
            return {
              email: cb.getAttribute("data-email") || "",
              name: cb.getAttribute("data-name") || "Gardener"
            };
          });
      }
      function syncSelectionUI() {
        var checks = getRowChecks();
        var checked = checks.filter(function (c) { return c.checked; });
        var count = checked.length;
        if (badgeEl) badgeEl.textContent = count + (count === 1 ? " recipient selected" : " recipients selected");
        if (sendBtn) sendBtn.textContent = "Send Newsletter to Selected Users (" + count + ")";
        if (masterCb) {
          masterCb.checked = checks.length > 0 && count === checks.length;
          masterCb.indeterminate = count > 0 && count < checks.length;
        }
      }
      if (masterCb) {
        masterCb.addEventListener("change", function () {
          var checked = masterCb.checked;
          getRowChecks().forEach(function (cb) { cb.checked = checked; });
          syncSelectionUI();
        });
      }
      getRowChecks().forEach(function (cb) {
        cb.addEventListener("change", syncSelectionUI);
      });
      var qOpted = document.getElementById("nl-quick-opted-in");
      if (qOpted) qOpted.addEventListener("click", function () {
        getRowChecks().forEach(function (cb) { cb.checked = cb.getAttribute("data-opted-in") === "true"; });
        syncSelectionUI();
      });
      var qPro = document.getElementById("nl-quick-pro");
      if (qPro) qPro.addEventListener("click", function () {
        getRowChecks().forEach(function (cb) {
          var p = cb.getAttribute("data-plan");
          cb.checked = p === "pro" || p === "lifetime";
        });
        syncSelectionUI();
      });
      var qFree = document.getElementById("nl-quick-free");
      if (qFree) qFree.addEventListener("click", function () {
        getRowChecks().forEach(function (cb) { cb.checked = cb.getAttribute("data-plan") === "free"; });
        syncSelectionUI();
      });
      var qNone = document.getElementById("nl-quick-none");
      if (qNone) qNone.addEventListener("click", function () {
        getRowChecks().forEach(function (cb) { cb.checked = false; });
        syncSelectionUI();
      });
      syncSelectionUI();

      // --- Delivery Config (localStorage) ---
      var RELAY_KEY = "wcpp_gmail_relay_url";
      var relayInput = document.getElementById("nl-relay-url");
      var relayStatus = document.getElementById("nl-relay-status");
      if (relayInput) {
        try { relayInput.value = localStorage.getItem(RELAY_KEY) || ""; } catch (e) {}
      }
      var saveRelayBtn = document.getElementById("nl-save-relay");
      if (saveRelayBtn) saveRelayBtn.addEventListener("click", function () {
        var val = (relayInput.value || "").trim();
        try { localStorage.setItem(RELAY_KEY, val); } catch (e) {}
        if (relayStatus) relayStatus.textContent = val ? "Relay URL saved ✓" : "Cleared";
      });
      var clearRelayBtn = document.getElementById("nl-clear-relay");
      if (clearRelayBtn) clearRelayBtn.addEventListener("click", function () {
        relayInput.value = "";
        try { localStorage.removeItem(RELAY_KEY); } catch (e) {}
        if (relayStatus) relayStatus.textContent = "Cleared";
      });

      // --- Rich Text Editor & Source Toggle ---
      var visualEd = document.getElementById("nl-visual-editor");
      var htmlEd = document.getElementById("nl-html-editor");
      var toggleSrcBtn = document.getElementById("nl-toggle-source");
      var isSourceMode = false;

      function getEditorHtml() {
        return isSourceMode ? htmlEd.value : visualEd.innerHTML;
      }
      function setEditorHtml(val) {
        visualEd.innerHTML = val;
        htmlEd.value = val;
      }
      if (toggleSrcBtn) {
        toggleSrcBtn.addEventListener("click", function () {
          isSourceMode = !isSourceMode;
          if (isSourceMode) {
            htmlEd.value = visualEd.innerHTML;
            visualEd.style.display = "none";
            htmlEd.style.display = "block";
            toggleSrcBtn.classList.add("active");
            toggleSrcBtn.textContent = "Visual Editor";
          } else {
            visualEd.innerHTML = htmlEd.value;
            htmlEd.style.display = "none";
            visualEd.style.display = "block";
            toggleSrcBtn.classList.remove("active");
            toggleSrcBtn.textContent = "HTML Source";
          }
        });
      }
      function execVisual(fn) {
        if (isSourceMode) return;
        visualEd.focus();
        fn();
      }
      document.querySelectorAll("[data-rte-cmd]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var cmd = btn.getAttribute("data-rte-cmd");
          execVisual(function () { document.execCommand(cmd, false, null); });
        });
      });
      document.querySelectorAll("[data-rte-block]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var tag = btn.getAttribute("data-rte-block");
          execVisual(function () { document.execCommand("formatBlock", false, tag); });
        });
      });
      var linkBtn = document.getElementById("nl-insert-link");
      if (linkBtn) linkBtn.addEventListener("click", function () {
        var url = window.prompt("Enter link URL (https://...):", "https://www.plantproject.ca/");
        if (!url) return;
        if (isSourceMode) {
          htmlEd.value += '<a href="' + url + '" style="color:#1b4332;font-weight:600;">' + url + '</a>';
        } else {
          execVisual(function () { document.execCommand("createLink", false, url); });
        }
      });
      var calloutBtn = document.getElementById("nl-insert-callout");
      if (calloutBtn) calloutBtn.addEventListener("click", function () {
        var snippet = '<div style="margin:16px 0;padding:16px 18px;border-left:4px solid #2d6a4f;background-color:#f0f7f3;border-radius:8px;">'
          + '<h3 style="margin:0 0 6px;color:#1b4332;font-size:16px;">Plant Spotlight: Red-Flowering Currant (Ribes sanguineum)</h3>'
          + '<p style="margin:0;color:#374151;font-size:14px;">An early-spring powerhouse for hummingbirds and native bumblebees in Surrey gardens. Thrives in sun to part shade with minimal summer water once established.</p>'
          + '</div><p></p>';
        if (isSourceMode) {
          htmlEd.value += "\\n" + snippet;
        } else {
          execVisual(function () { document.execCommand("insertHTML", false, snippet); });
        }
      });
      document.querySelectorAll("[data-nl-token]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var tok = btn.getAttribute("data-nl-token");
          if (isSourceMode) {
            htmlEd.value += tok;
          } else {
            execVisual(function () { document.execCommand("insertText", false, tok); });
          }
        });
      });

      // --- Template Presets ---
      var PRESETS = {
        "surrey": {
          subject: "This Week in the Surrey Garden — Native Blooms & Pollinator Tasks",
          preheader: "What to plant, prune, and watch for in Metro Vancouver native beds this week.",
          html: '<p>Hi {{first_name}},</p>'
            + '<h2 style="color:#1b4332;margin:16px 0 8px;">This Week in the Surrey Garden</h2>'
            + '<p>Here is your quick seasonal check-in for West Coast native plant beds across Surrey and the Lower Mainland:</p>'
            + '<ul><li><strong>Pollinator Watch:</strong> Leave hollow stems and leaf litter intact for overwintering native bees.</li>'
            + '<li><strong>Moisture Check:</strong> Mulch newly planted shrubs with 2&ndash;3 inches of arborist wood chips.</li>'
            + '<li><strong>Planning Ahead:</strong> Browse our <a href="https://www.plantproject.ca/calendar.html" style="color:#1b4332;font-weight:600;">Planting Calendar</a> for this month&rsquo;s top tasks.</li></ul>'
            + '<p>Happy gardening,<br/>Mike &mdash; West Coast Plant Project</p>'
        },
        "live-plants": {
          subject: "New Live Plants & Seasonal Pre-Orders Now Open",
          preheader: "Reserve locally grown BC native perennials and shrubs for Surrey pickup.",
          html: '<p>Hi {{first_name}},</p>'
            + '<h2 style="color:#1b4332;margin:16px 0 8px;">New Live Plants &amp; Seasonal Pre-Orders</h2>'
            + '<p>Fresh stock of BC native perennials, ferns, and pollinator shrubs is now open for reservation on <a href="https://www.plantproject.ca/orders.html" style="color:#1b4332;font-weight:600;">Plant Shop</a>.</p>'
            + '<div style="margin:16px 0;padding:16px 18px;border-left:4px solid #2d6a4f;background-color:#f0f7f3;border-radius:8px;">'
            + '<h3 style="margin:0 0 6px;color:#1b4332;font-size:16px;">Featured Seasonal Picks</h3>'
            + '<p style="margin:0;color:#374151;font-size:14px;">Nodding Onion, Western Columbine, Tall Oregon Grape, and Red-Flowering Currant &mdash; locally acclimatized for Surrey gardens.</p></div>'
            + '<p>Warm regards,<br/>West Coast Plant Project</p>'
        },
        "seed-library": {
          subject: "Royal Heights Seed & Book Library Update",
          preheader: "New native seed packets and Pacific Northwest ecology guides added to the library.",
          html: '<p>Hi {{first_name}},</p>'
            + '<h2 style="color:#1b4332;margin:16px 0 8px;">Royal Heights Seed &amp; Book Library Update</h2>'
            + '<p>We have restocked the Royal Heights community seed &amp; book library with locally collected native wildflower seeds and Pacific Northwest botany field guides.</p>'
            + '<ul><li><strong>New Seeds:</strong> Sea Blush, Henderson&rsquo;s Checkermallow, and Pearly Everlasting.</li>'
            + '<li><strong>Community Tip:</strong> Use our <a href="https://www.plantproject.ca/plant-planner.html" style="color:#1b4332;font-weight:600;">BC Native Plant Field Guide</a> to match seeds to your sun and soil conditions.</li></ul>'
            + '<p>See you in the garden,<br/>West Coast Plant Project</p>'
        }
      };
      var subjectInput = document.getElementById("nl-subject");
      var preheaderInput = document.getElementById("nl-preheader");
      var replyToInput = document.getElementById("nl-reply-to");
      var providerSelect = document.getElementById("nl-provider");

      document.querySelectorAll("[data-nl-preset]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var key = btn.getAttribute("data-nl-preset");
          var p = PRESETS[key];
          if (!p) return;
          if (subjectInput) subjectInput.value = p.subject;
          if (preheaderInput) preheaderInput.value = p.preheader;
          setEditorHtml(p.html);
        });
      });

      // --- Branded Email Preview Modal ---
      var previewModal = document.getElementById("nl-preview-modal");
      var previewFrame = document.getElementById("nl-preview-frame");
      var previewMeta = document.getElementById("nl-preview-meta");
      function buildPreviewDoc(subject, preheader, bodyHtml) {
        var sampleBody = bodyHtml
          .replace(/\\{\\{\\s*first_name\\s*\\}\\}/gi, "Mike")
          .replace(/\\{\\{\\s*name\\s*\\}\\}/gi, "Mike Willis");
        return '<!DOCTYPE html><html><head><meta charset="utf-8"></head>'
          + '<body style="margin:0;padding:20px 12px;background:#f4f7f5;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;color:#1f2937;">'
          + '<div style="max-width:600px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #d8e5dd;">'
          + '<div style="background:#1b4332;padding:22px 26px;color:#ecfdf5;">'
          + '<div style="font-size:20px;font-weight:700;">West Coast Plant Project</div>'
          + '<div style="font-size:13px;color:#b7e4c7;margin-top:4px;">Surrey &amp; BC Native Plants &bull; Ecological Gardening</div>'
          + '</div>'
          + '<div style="padding:26px;font-size:15px;line-height:1.65;">' + sampleBody + '</div>'
          + '<div style="background:#f0f7f3;padding:18px 26px;border-top:1px solid #d8f3dc;font-size:12px;color:#4b5563;">'
          + '<div style="margin-bottom:8px;"><a href="https://www.plantproject.ca" style="color:#1b4332;font-weight:600;text-decoration:none;">Home</a> &bull; '
          + '<a href="https://www.plantproject.ca/plant-planner.html" style="color:#1b4332;font-weight:600;text-decoration:none;">BC Native Plant Field Guide</a> &bull; '
          + '<a href="https://www.plantproject.ca/garden.html?view=designer" style="color:#1b4332;font-weight:600;text-decoration:none;">Garden Bed Designer</a> &bull; '
          + '<a href="https://www.plantproject.ca/orders.html" style="color:#1b4332;font-weight:600;text-decoration:none;">Plant Shop</a></div>'
          + '<div>You received this email from West Coast Plant Project. <a href="https://www.plantproject.ca/dashboard/profile?unsubscribe=1" style="color:#2d6a4f;">1-Click Unsubscribe</a></div>'
          + '</div></div></body></html>';
      }
      var previewBtn = document.getElementById("nl-preview-btn");
      if (previewBtn) previewBtn.addEventListener("click", function () {
        var subj = (subjectInput.value || "(No subject)").trim();
        var pre = (preheaderInput.value || "").trim();
        if (previewMeta) {
          previewMeta.textContent = "Subject: " + subj + (pre ? " | Preheader: " + pre : "");
        }
        if (previewFrame) {
          previewFrame.srcdoc = buildPreviewDoc(subj, pre, getEditorHtml());
        }
        if (previewModal) previewModal.classList.add("open");
      });
      var previewClose = document.getElementById("nl-preview-close");
      if (previewClose) previewClose.addEventListener("click", function () {
        if (previewModal) previewModal.classList.remove("open");
      });

      // --- Send / Test Delivery & Status Log ---
      var sendLog = document.getElementById("nl-send-log");
      function renderLog(data, isError) {
        if (!sendLog) return;
        sendLog.classList.add("open");
        var html = "";
        if (isError || !data.ok) {
          html += '<div style="font-weight:700;color:#b91c1c;margin-bottom:0.4rem;">Delivery Error: ' + (data.error || "Failed to send") + '</div>';
        } else {
          html += '<div style="font-weight:700;color:#166534;margin-bottom:0.4rem;">Delivered via ' + data.providerUsed + ' (' + data.sentCount + ' sent, ' + data.failedCount + ' failed)</div>';
        }
        if (data.fallbackReason) {
          html += '<div style="font-size:0.8rem;color:#92400e;margin-bottom:0.4rem;">Note: ' + data.fallbackReason + '</div>';
        }
        if (Array.isArray(data.results) && data.results.length > 0) {
          html += '<ul style="margin:0.35rem 0 0;padding-left:1.2rem;">';
          data.results.forEach(function (r) {
            var color = r.status === "sent" ? "#166534" : "#b91c1c";
            html += '<li style="color:' + color + ';"><strong>' + r.email + '</strong> &mdash; ' + r.status + (r.error ? ' (' + r.error + ')' : '') + '</li>';
          });
          html += '</ul>';
        }
        sendLog.innerHTML = html;
      }

      async function dispatchNewsletter(recipients, isTest) {
        var subject = (subjectInput.value || "").trim();
        var preheader = (preheaderInput.value || "").trim();
        var replyTo = (replyToInput.value || "willismdr@gmail.com").trim();
        var provider = providerSelect ? providerSelect.value : "auto";
        var relayUrl = relayInput ? (relayInput.value || "").trim() : "";
        var html = getEditorHtml().trim();

        if (!subject || !html) {
          renderLog({ ok: false, error: "Please enter a Subject Line and email body before sending." }, true);
          return;
        }
        if (!recipients.length) {
          renderLog({ ok: false, error: "Please select at least one recipient from the table above." }, true);
          return;
        }
        if (sendLog) {
          sendLog.classList.add("open");
          sendLog.innerHTML = '<span style="color:var(--text-muted);font-weight:700;">Sending newsletter...</span>';
        }
        try {
          var res = await fetch("/api/admin/newsletter/send", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              subject: isTest ? "[TEST] " + subject : subject,
              preheader: preheader,
              html: html,
              replyTo: replyTo,
              provider: provider,
              relayUrl: relayUrl || undefined,
              recipients: recipients,
              isTest: Boolean(isTest)
            })
          });
          var data = await res.json().catch(function () { return { ok: false, error: "Invalid server response" }; });
          renderLog(data, !res.ok);
        } catch (err) {
          renderLog({ ok: false, error: err.message || "Network error" }, true);
        }
      }

      var testBtn = document.getElementById("nl-test-btn");
      if (testBtn) testBtn.addEventListener("click", function () {
        dispatchNewsletter([{ email: "willismdr@gmail.com", name: "Mike" }], true);
      });

      var confirmModal = document.getElementById("nl-confirm-modal");
      var confirmSummary = document.getElementById("nl-confirm-summary");
      var pendingRecipients = [];
      if (sendBtn) sendBtn.addEventListener("click", function () {
        pendingRecipients = getSelectedRecipients();
        if (!pendingRecipients.length) {
          renderLog({ ok: false, error: "Select at least one recipient in the table first." }, true);
          return;
        }
        var subj = (subjectInput.value || "(No subject)").trim();
        var prov = providerSelect ? providerSelect.options[providerSelect.selectedIndex].text : "Auto";
        if (confirmSummary) {
          confirmSummary.textContent = 'Send "' + subj + '" to ' + pendingRecipients.length + ' selected recipient(s) using ' + prov + '?';
        }
        if (confirmModal) confirmModal.classList.add("open");
      });
      function closeConfirm() {
        if (confirmModal) confirmModal.classList.remove("open");
      }
      var cCancel = document.getElementById("nl-confirm-cancel");
      var cNo = document.getElementById("nl-confirm-no");
      var cYes = document.getElementById("nl-confirm-yes");
      if (cCancel) cCancel.addEventListener("click", closeConfirm);
      if (cNo) cNo.addEventListener("click", closeConfirm);
      if (cYes) cYes.addEventListener("click", function () {
        closeConfirm();
        dispatchNewsletter(pendingRecipients, false);
      });

      // --- Live Preview, Pre-Send Hints & Draft Auto-Save ---
      var DRAFT_KEY = "wcpp_newsletter_draft_v1";
      var liveFrame = document.getElementById("nl-live-frame");
      var liveSubjPreview = document.getElementById("nl-live-subj-preview");
      var draftBadge = document.getElementById("nl-draft-badge");
      var hintSubj = document.getElementById("nl-hint-subj");
      var hintWords = document.getElementById("nl-hint-words");
      var hintLinks = document.getElementById("nl-hint-links");
      var hintTokens = document.getElementById("nl-hint-tokens");
      var syncTimer = null;

      function updateLiveAndHints(saveDraft) {
        var subj = (subjectInput && subjectInput.value || "").trim();
        var pre = (preheaderInput && preheaderInput.value || "").trim();
        var bodyHtml = getEditorHtml();
        if (liveSubjPreview) liveSubjPreview.textContent = subj || "(No subject)";
        if (liveFrame) liveFrame.srcdoc = buildPreviewDoc(subj || "(No subject)", pre, bodyHtml);

        var plain = bodyHtml.replace(/<[^>]+>/g, " ").replace(/\\s+/g, " ").trim();
        var words = plain ? plain.split(" ").length : 0;
        var links = (bodyHtml.match(/<a\\b[^>]*href=/gi) || []).length;
        var hasTok = /\\{\\{\\s*(first_name|name)\\s*\\}\\}/i.test(bodyHtml + " " + subj);

        if (hintSubj) {
          hintSubj.textContent = "Subject: " + subj.length + " chars" + (subj.length > 65 ? " (long)" : "");
          hintSubj.className = subj.length >= 15 && subj.length <= 65 ? "nl-hint-ok" : "nl-hint-warn";
        }
        if (hintWords) hintWords.textContent = words + " words";
        if (hintLinks) hintLinks.textContent = links + (links === 1 ? " link" : " links");
        if (hintTokens) {
          hintTokens.textContent = hasTok ? "Personalization: OK" : "Tip: add {{first_name}}";
          hintTokens.className = hasTok ? "nl-hint-ok" : "nl-hint-warn";
        }

        if (saveDraft) {
          try {
            localStorage.setItem(DRAFT_KEY, JSON.stringify({
              subject: subjectInput ? subjectInput.value : "",
              preheader: preheaderInput ? preheaderInput.value : "",
              replyTo: replyToInput ? replyToInput.value : "willismdr@gmail.com",
              provider: providerSelect ? providerSelect.value : "auto",
              html: bodyHtml
            }));
            if (draftBadge) draftBadge.textContent = "Draft saved";
          } catch (e) {}
        }
      }
      function scheduleSync() {
        if (syncTimer) clearTimeout(syncTimer);
        syncTimer = setTimeout(function () { updateLiveAndHints(true); }, 220);
      }

      // Restore draft on load
      try {
        var rawDraft = localStorage.getItem(DRAFT_KEY);
        if (rawDraft) {
          var d = JSON.parse(rawDraft);
          if (d.subject && subjectInput) subjectInput.value = d.subject;
          if (d.preheader && preheaderInput) preheaderInput.value = d.preheader;
          if (d.replyTo && replyToInput) replyToInput.value = d.replyTo;
          if (d.provider && providerSelect) providerSelect.value = d.provider;
          if (d.html) setEditorHtml(d.html);
          if (draftBadge) draftBadge.textContent = "Draft restored";
        }
      } catch (e) {}

      [subjectInput, preheaderInput, replyToInput, providerSelect, htmlEd].forEach(function (el) {
        if (el) el.addEventListener("input", scheduleSync);
      });
      if (visualEd) visualEd.addEventListener("input", scheduleSync);
      document.querySelectorAll("[data-nl-preset]").forEach(function (btn) {
        btn.addEventListener("click", function () { setTimeout(function () { updateLiveAndHints(true); }, 30); });
      });
      var clearDraftBtn = document.getElementById("nl-clear-draft");
      if (clearDraftBtn) clearDraftBtn.addEventListener("click", function () {
        try { localStorage.removeItem(DRAFT_KEY); } catch (e) {}
        if (subjectInput) subjectInput.value = "";
        if (preheaderInput) preheaderInput.value = "";
        setEditorHtml("<p>Hi {{first_name}},</p><p></p>");
        if (draftBadge) draftBadge.textContent = "Draft cleared";
        updateLiveAndHints(false);
      });

      // --- @Plant Tagging & Spotlight Card Picker ---
      var plantCache = null;
      var plantPicker = document.getElementById("nl-plant-picker");
      var plantSearch = document.getElementById("nl-plant-search");
      var plantResults = document.getElementById("nl-plant-results");
      var tagPlantBtn = document.getElementById("nl-tag-plant-btn");
      var plantCloseBtn = document.getElementById("nl-plant-close");

      async function loadPlants() {
        if (plantCache) return plantCache;
        try {
          var res = await fetch("/data/plants_bc_native.json");
          var data = await res.json();
          plantCache = Array.isArray(data) ? data : (data.plants || []);
        } catch (e) {
          plantCache = [];
        }
        return plantCache;
      }

      var activeAtMention = null;

      function insertHtmlAtEditor(snippet) {
        if (isSourceMode) {
          htmlEd.value += snippet;
        } else {
          visualEd.focus();
          if (activeAtMention && activeAtMention.node && activeAtMention.node.parentNode) {
            try {
              var r = document.createRange();
              r.setStart(activeAtMention.node, activeAtMention.start);
              r.setEnd(activeAtMention.node, activeAtMention.end);
              var sel = window.getSelection();
              sel.removeAllRanges();
              sel.addRange(r);
            } catch (e) {}
            activeAtMention = null;
          }
          document.execCommand("insertHTML", false, snippet);
        }
        updateLiveAndHints(true);
      }

      function renderPlantMatches(query) {
        if (!plantResults) return;
        var q = (query || "").toLowerCase().trim();
        var list = (plantCache || []).filter(function (p) {
          if (!q) return true;
          var c = String(p.Common_Name_Primary || "").toLowerCase();
          var l = String(p.Latin_Name || "").toLowerCase();
          return c.indexOf(q) !== -1 || l.indexOf(q) !== -1;
        }).slice(0, 8);

        if (!list.length) {
          plantResults.innerHTML = '<div style="font-size:0.82rem;color:var(--text-muted);padding:0.4rem;">No matching BC native plants found.</div>';
          return;
        }
        plantResults.innerHTML = list.map(function (p, idx) {
          var name = String(p.Common_Name_Primary || "Native Plant");
          var latin = String(p.Latin_Name || "");
          var meta = [p.Light_Tags, p.Moisture_Tags].filter(Boolean).join(" • ");
          return '<div class="nl-plant-item">'
            + '<div><strong>' + name + '</strong> <em style="color:var(--text-muted);">' + latin + '</em>'
            + (meta ? '<div style="font-size:0.74rem;color:var(--text-muted);">' + meta + '</div>' : '')
            + '</div>'
            + '<div style="display:flex;gap:0.35rem;flex-shrink:0;">'
            + '<button type="button" class="nl-rte-btn" data-ins-link="' + idx + '">Insert Link</button>'
            + '<button type="button" class="nl-rte-btn" data-ins-card="' + idx + '" style="background:#1b4332;color:#ecfdf5;border-color:#1b4332;">Spotlight Card</button>'
            + '</div></div>';
        }).join("");

        plantResults.querySelectorAll("[data-ins-link]").forEach(function (b) {
          b.addEventListener("click", function () {
            var p = list[Number(b.getAttribute("data-ins-link"))];
            if (!p) return;
            var slug = encodeURIComponent(p.URL_Slug || p.Common_Name_Primary || "");
            var url = "https://www.plantproject.ca/plant-planner.html?plant=" + slug;
            var html = '<a href="' + url + '" style="color:#1b4332;font-weight:700;text-decoration:underline;">'
              + (p.Common_Name_Primary || "") + (p.Latin_Name ? ' (<em>' + p.Latin_Name + '</em>)' : '') + '</a> ';
            insertHtmlAtEditor(html);
            if (plantPicker) plantPicker.classList.remove("open");
          });
        });
        plantResults.querySelectorAll("[data-ins-card]").forEach(function (b) {
          b.addEventListener("click", function () {
            var p = list[Number(b.getAttribute("data-ins-card"))];
            if (!p) return;
            var slug = encodeURIComponent(p.URL_Slug || p.Common_Name_Primary || "");
            var url = "https://www.plantproject.ca/plant-planner.html?plant=" + slug;
            var summary = String(p.Summary_Public || p.Moisture_Notes || "BC native plant well-suited to Surrey & Lower Mainland gardens.").slice(0, 220);
            var fmtList = function (v) { return String(v || "").split(/\s*;\s*/).map(function (s) { return s.trim(); }).filter(Boolean).join(", "); };
            var stats = [fmtList(p.Light_Tags), fmtList(p.Moisture_Tags), p.Bloom_Months ? "Blooms: " + fmtList(p.Bloom_Months) : ""].filter(Boolean).join(" &bull; ");
            var card = '<div style="margin:16px 0;padding:16px 18px;border-left:4px solid #2d6a4f;background-color:#f0f7f3;border-radius:10px;">'
              + '<div style="font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.05em;color:#2d6a4f;margin-bottom:4px;">BC Native Plant Spotlight</div>'
              + '<h3 style="margin:0 0 4px;color:#1b4332;font-size:17px;">' + (p.Common_Name_Primary || "") + ' <span style="font-weight:400;font-style:italic;font-size:14px;color:#4b5563;">(' + (p.Latin_Name || "") + ')</span></h3>'
              + (stats ? '<div style="font-size:12px;color:#2d6a4f;font-weight:600;margin-bottom:8px;">' + stats + '</div>' : '')
              + '<p style="margin:0 0 12px;color:#374151;font-size:14px;line-height:1.5;">' + summary + '</p>'
              + '<a href="' + url + '" style="display:inline-block;padding:8px 14px;background-color:#1b4332;color:#ecfdf5;text-decoration:none;border-radius:8px;font-size:13px;font-weight:700;">View on Plant Project &rarr;</a>'
              + '</div><p></p>';
            insertHtmlAtEditor(card);
            if (plantPicker) plantPicker.classList.remove("open");
          });
        });
      }

      async function openPlantPicker(initialQuery, shouldFocusSearch) {
        if (!plantPicker) return;
        plantPicker.classList.add("open");
        if (!plantCache && plantResults) {
          plantResults.innerHTML = '<div style="font-size:0.82rem;color:var(--text-muted);padding:0.4rem;">Loading BC native plants...</div>';
        }
        await loadPlants();
        if (plantSearch) {
          if (typeof initialQuery === "string") plantSearch.value = initialQuery;
          if (shouldFocusSearch) plantSearch.focus();
        }
        renderPlantMatches(plantSearch ? plantSearch.value : "");
      }
      if (tagPlantBtn) tagPlantBtn.addEventListener("click", function () {
        activeAtMention = null;
        openPlantPicker("", true);
      });
      if (plantCloseBtn) plantCloseBtn.addEventListener("click", function () {
        activeAtMention = null;
        if (plantPicker) plantPicker.classList.remove("open");
      });
      if (plantSearch) plantSearch.addEventListener("input", function () {
        renderPlantMatches(plantSearch.value);
      });

      function checkAtMention() {
        if (isSourceMode) return;
        var sel = window.getSelection();
        if (!sel || !sel.rangeCount) return;
        var node = sel.anchorNode;
        var offset = sel.anchorOffset;
        if (!node) return;
        if (node.nodeType === 1 && offset > 0 && node.childNodes[offset - 1] && node.childNodes[offset - 1].nodeType === 3) {
          node = node.childNodes[offset - 1];
          offset = node.textContent.length;
        }
        if (node.nodeType !== 3) return;
        var before = node.textContent.slice(0, offset);
        var match = before.match(/(?:^|\\s)@([a-zA-Z0-9\\s-]{0,24})$/);
        if (match) {
          var atPos = before.lastIndexOf("@");
          activeAtMention = { node: node, start: atPos, end: offset };
          openPlantPicker(match[1].trim(), false);
        } else if (activeAtMention) {
          activeAtMention = null;
          if (plantPicker) plantPicker.classList.remove("open");
        }
      }
      if (visualEd) {
        visualEd.addEventListener("input", checkAtMention);
        visualEd.addEventListener("keyup", checkAtMention);
      }

      updateLiveAndHints(false);
    })();
    </script>`,
  });
}

export function renderAdminSubscriptionsPage(params: {
  user: AuthUser;
  subscriptions: AdminSubscriptionRow[];
  isAdminOrigin?: boolean;
}): string {
  const { user, subscriptions } = params;
  const isAdminOrigin = Boolean(params.isAdminOrigin);
  const rows =
    subscriptions.length === 0
      ? `<tr><td colspan="6" style="color:var(--text-muted);text-align:center;padding:1.25rem;">No subscriptions recorded yet.</td></tr>`
      : subscriptions
          .map((s) => {
            const statusClass =
              s.status === "active" || s.status === "trialing"
                ? "adm-badge-green"
                : s.status === "past_due"
                  ? "adm-badge-red"
                  : "adm-badge-gray";
            return `<tr>
              <td>${escapeHtml(s.userEmail)}</td>
              <td><strong>${escapeHtml(s.planId.toUpperCase())}</strong></td>
              <td><span class="adm-badge ${statusClass}">${escapeHtml(s.status)}</span></td>
              <td>${escapeHtml(s.interval ?? "—")}</td>
              <td>${s.cancelAtPeriodEnd ? "Yes" : "No"}</td>
              <td>${fmtDate(s.currentPeriodEnd)}</td>
            </tr>`;
          })
          .join("");

  return renderLayout({
    title: "Subscriptions — WCPP Admin App",
    user,
    noIndex: true,
    ...adminLayoutPwaOptions(isAdminOrigin),
    extraHead: `${renderAdminPwaHead(isAdminOrigin)}${ADMIN_STYLES}`,
    body: `<div class="adm-wrap">
      <h1 style="margin:0 0 0.75rem 0;font-size:1.65rem;color:var(--hdr-primary);">Subscriptions</h1>
      ${renderAdminNav("subscriptions", isAdminOrigin)}
      <section class="adm-card">
        <table class="adm-table">
          <thead><tr><th>User</th><th>Plan</th><th>Status</th><th>Interval</th><th>Cancel at Period End</th><th>Period End</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </section>
    </div>`,
  });
}
