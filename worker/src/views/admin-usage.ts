import type { AuthUser } from "../lib/auth";
import { renderLayout } from "./layout";
import { ADMIN_STYLES, renderAdminNav } from "./admin";

export function renderAdminUsagePage(opts: {
  user: AuthUser;
  isAdminOrigin?: boolean;
}): string {
  const styles = `${ADMIN_STYLES}
<style>
  .um-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 0.9rem; margin-bottom: 1.25rem; }
  .um-kpi { background: var(--card-bg); border: 1px solid var(--border-soft); border-radius: 14px; padding: 1rem 1.1rem; box-shadow: 0 2px 8px rgba(0,0,0,0.03); }
  .um-kpi-label { font-size: 0.78rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-muted); margin-bottom: 0.3rem; }
  .um-kpi-val { font-size: 1.6rem; font-weight: 800; color: #1b4332; line-height: 1.15; font-variant-numeric: tabular-nums; }
  .um-kpi-sub { font-size: 0.78rem; color: var(--text-muted); margin-top: 0.25rem; }
  .um-two-col { display: grid; grid-template-columns: 1.4fr 1fr; gap: 1rem; margin-bottom: 1.25rem; }
  @media (max-width: 900px) { .um-two-col { grid-template-columns: 1fr; } }
  .um-card { background: var(--card-bg); border: 1px solid var(--border-soft); border-radius: 14px; padding: 1.1rem 1.2rem; margin-bottom: 1.1rem; }
  .um-card-head { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; margin-bottom: 0.85rem; flex-wrap: wrap; }
  .um-card-title { font-size: 1rem; font-weight: 800; color: #1b4332; margin: 0; }
  .um-bars { display: flex; align-items: flex-end; gap: 6px; height: 140px; padding-top: 0.5rem; }
  .um-bar-col { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 4px; min-width: 0; height: 100%; justify-content: flex-end; }
  .um-bar { width: 100%; max-width: 28px; border-radius: 6px 6px 2px 2px; background: linear-gradient(180deg, #2d6a4f, #52b788); transition: height 0.25s ease; min-height: 3px; }
  .um-bar-lbl { font-size: 0.68rem; color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
  .um-bar-val { font-size: 0.68rem; font-weight: 700; color: #1b4332; font-variant-numeric: tabular-nums; }
  .um-list { display: flex; flex-direction: column; gap: 0.55rem; }
  .um-list-row { display: flex; align-items: center; gap: 0.6rem; font-size: 0.84rem; }
  .um-list-name { width: 140px; flex-shrink: 0; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .um-list-track { flex: 1; height: 9px; background: #e8f0eb; border-radius: 999px; overflow: hidden; }
  .um-list-fill { height: 100%; background: #2d6a4f; border-radius: 999px; }
  .um-list-num { width: 64px; text-align: right; font-weight: 700; font-variant-numeric: tabular-nums; color: var(--text-muted); }
  .um-code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.8rem; background: #f3f7f4; border: 1px solid #d5e3da; border-radius: 8px; padding: 0.65rem 0.85rem; overflow-x: auto; white-space: pre-wrap; word-break: break-all; color: #1b4332; }
  .um-toolbar { display: flex; align-items: center; gap: 0.55rem; flex-wrap: wrap; }
  .um-status-dot { width: 9px; height: 9px; border-radius: 50%; display: inline-block; background: #9ca3af; }
  .um-status-dot.live { background: #10b981; box-shadow: 0 0 0 3px rgba(16,185,129,0.2); }
  .um-table-wrap { overflow-x: auto; }
  .um-table { width: 100%; border-collapse: collapse; font-size: 0.84rem; }
  .um-table th, .um-table td { text-align: left; padding: 0.55rem 0.65rem; border-bottom: 1px solid var(--border-soft); }
  .um-table th { font-size: 0.74rem; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-muted); font-weight: 700; }
  .um-mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.78rem; }
</style>`;

  const body = `
<div class="adm-wrap">
  ${renderAdminNav("usage", opts.isAdminOrigin)}

  <div class="adm-header" style="display:flex;align-items:flex-start;justify-content:space-between;gap:1rem;flex-wrap:wrap;margin-bottom:1.1rem;">
    <div>
      <h1 style="margin:0 0 0.25rem;font-family:var(--wcpp-serif);color:#1b4332;">Antigravity AI Usage Monitor</h1>
      <p style="margin:0;color:var(--text-muted);font-size:0.9rem;">
        <span id="umStatusDot" class="um-status-dot"></span>
        <span id="umSyncStatus" style="margin-left:0.35rem;">Loading latest snapshot…</span>
      </p>
    </div>
    <div class="um-toolbar">
      <button type="button" class="adm-btn" id="umRefreshBtn">Refresh</button>
      <button type="button" class="adm-btn" id="umAutoBtn" aria-pressed="false">Auto-refresh: Off</button>
      <button type="button" class="adm-btn adm-btn-primary" id="umSetupToggleBtn" aria-pressed="false">Sync Setup</button>
    </div>
  </div>

  <div id="umSetupCard" class="um-card" style="display:none;">
    <div class="um-card-head">
      <h2 class="um-card-title">Local Sync Setup (Crostini / Desktop &rarr; Admin)</h2>
      <div class="um-toolbar">
        <button type="button" class="adm-btn adm-btn-sm" id="umRevealTokenBtn">Reveal Token</button>
        <button type="button" class="adm-btn adm-btn-sm" id="umCopyCmdBtn">Copy Command</button>
        <button type="button" class="adm-btn adm-btn-sm" id="umRotateTokenBtn">Rotate Token</button>
      </div>
    </div>
    <p style="margin:0 0 0.65rem;font-size:0.86rem;color:var(--text-muted);">
      Run this command on your machine to scan <code>~/.gemini/antigravity/brain</code> and push live usage stats here (add <code>--watch</code> to sync every 60s):
    </p>
    <div id="umSyncCmd" class="um-code">Loading sync token…</div>
  </div>

  <div class="um-grid" id="umKpiGrid">
    <div class="um-kpi"><div class="um-kpi-label">Conversations</div><div class="um-kpi-val" id="umKpiConv">—</div><div class="um-kpi-sub" id="umKpiConvSub">Total tracked</div></div>
    <div class="um-kpi"><div class="um-kpi-label">Est. Tokens (All)</div><div class="um-kpi-val" id="umKpiTok">—</div><div class="um-kpi-sub" id="umKpiTokSub">Transcript volume</div></div>
    <div class="um-kpi"><div class="um-kpi-label">Tool Calls</div><div class="um-kpi-val" id="umKpiTools">—</div><div class="um-kpi-sub" id="umKpiToolsSub">Across sessions</div></div>
    <div class="um-kpi"><div class="um-kpi-label">Last 24h Activity</div><div class="um-kpi-val" id="umKpi24h">—</div><div class="um-kpi-sub" id="umKpi24hSub">Sessions &amp; turns</div></div>
    <div class="um-kpi"><div class="um-kpi-label">Storage Used</div><div class="um-kpi-val" id="umKpiSize">—</div><div class="um-kpi-sub" id="umKpiSizeSub">~/.gemini/antigravity/brain</div></div>
  </div>

  <div class="um-two-col">
    <div class="um-card">
      <div class="um-card-head">
        <h2 class="um-card-title">Daily Activity (Last 14 Days)</h2>
        <span style="font-size:0.78rem;color:var(--text-muted);" id="umChartHint">Turns per day</span>
      </div>
      <div class="um-bars" id="umDailyBars">
        <div style="color:var(--text-muted);font-size:0.85rem;">No snapshots synced yet. Click <strong>Sync Setup</strong> to push your first snapshot.</div>
      </div>
    </div>

    <div class="um-card">
      <div class="um-card-head">
        <h2 class="um-card-title">Top Tools Used</h2>
        <span style="font-size:0.78rem;color:var(--text-muted);">Recent sessions</span>
      </div>
      <div class="um-list" id="umToolList">
        <div style="color:var(--text-muted);font-size:0.85rem;">No tool data yet.</div>
      </div>
    </div>
  </div>

  <div class="um-card">
    <div class="um-card-head">
      <h2 class="um-card-title">Recent Conversations</h2>
      <span style="font-size:0.78rem;color:var(--text-muted);" id="umSessCount"></span>
    </div>
    <div class="um-table-wrap">
      <table class="um-table">
        <thead>
          <tr>
            <th>Conversation</th>
            <th>Last Active</th>
            <th>Turns</th>
            <th>Tool Calls</th>
            <th>Est. Tokens</th>
            <th>Size</th>
          </tr>
        </thead>
        <tbody id="umSessBody">
          <tr><td colspan="6" style="color:var(--text-muted);">Waiting for data…</td></tr>
        </tbody>
      </table>
    </div>
  </div>
</div>

<script>
(function() {
  var syncToken = "";
  var tokenRevealed = false;
  var autoTimer = null;

  function fmtNum(n) {
    if (n == null || isNaN(n)) return "—";
    if (n >= 1000000) return (n / 1000000).toFixed(2) + "M";
    if (n >= 1000) return (n / 1000).toFixed(1) + "k";
    return String(n);
  }
  function fmtBytes(b) {
    if (!b) return "0 B";
    if (b >= 1073741824) return (b / 1073741824).toFixed(2) + " GB";
    if (b >= 1048576) return (b / 1048576).toFixed(1) + " MB";
    if (b >= 1024) return (b / 1024).toFixed(1) + " KB";
    return b + " B";
  }
  function fmtRel(tsSec) {
    if (!tsSec) return "—";
    var diff = Math.max(0, Math.floor(Date.now() / 1000) - tsSec);
    if (diff < 60) return diff + "s ago";
    if (diff < 3600) return Math.floor(diff / 60) + "m ago";
    if (diff < 86400) return Math.floor(diff / 3600) + "h ago";
    return Math.floor(diff / 86400) + "d ago";
  }
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderSyncCmd() {
    var el = document.getElementById("umSyncCmd");
    if (!el) return;
    if (!syncToken) {
      el.textContent = "Click 'Rotate Token' to generate a sync token.";
      return;
    }
    var shown = tokenRevealed ? syncToken : syncToken.slice(0, 8) + "••••••••" + syncToken.slice(-4);
    el.textContent = "WCPP_USAGE_TOKEN=" + shown + " node /home/willismdr/plantplanner/scripts/sync-antigravity-usage.mjs --watch";
  }

  function renderSnapshot(data) {
    var dot = document.getElementById("umStatusDot");
    var status = document.getElementById("umSyncStatus");
    if (!data || !data.latest) {
      dot.className = "um-status-dot";
      status.textContent = "No usage snapshot pushed yet.";
      return;
    }
    var snap = data.latest;
    var p = snap.payload || {};
    var sum = p.summary || {};
    var age = Math.floor(Date.now() / 1000) - (snap.created_at || 0);
    dot.className = "um-status-dot" + (age < 3600 ? " live" : "");
    status.textContent = "Synced " + fmtRel(snap.created_at) + " from " + (snap.host_label || "local");

    document.getElementById("umKpiConv").textContent = fmtNum(sum.totalConversations || 0);
    document.getElementById("umKpiConvSub").textContent = (sum.activeToday || 0) + " active today";
    document.getElementById("umKpiTok").textContent = fmtNum(sum.estimatedTokens || 0);
    document.getElementById("umKpiTokSub").textContent = fmtNum(sum.totalTurns || 0) + " total turns";
    document.getElementById("umKpiTools").textContent = fmtNum(sum.totalToolCalls || 0);
    document.getElementById("umKpiToolsSub").textContent = (sum.uniqueTools || 0) + " distinct tools";
    document.getElementById("umKpi24h").textContent = fmtNum(sum.turns24h || 0) + " turns";
    document.getElementById("umKpi24hSub").textContent = (sum.conversations24h || 0) + " conversations in 24h";
    document.getElementById("umKpiSize").textContent = fmtBytes(sum.totalBytes || 0);
    document.getElementById("umKpiSizeSub").textContent = (sum.scannedFiles || 0) + " transcript files";

    var daily = Array.isArray(p.daily) ? p.daily : [];
    var barsEl = document.getElementById("umDailyBars");
    if (!daily.length) {
      barsEl.innerHTML = "<div style=\\"color:var(--text-muted);font-size:0.85rem;\\">No daily breakdown yet.</div>";
    } else {
      var maxV = Math.max.apply(null, daily.map(function(d) { return d.turns || 0; }).concat([1]));
      barsEl.innerHTML = daily.map(function(d) {
        var h = Math.max(4, Math.round(((d.turns || 0) / maxV) * 100));
        return "<div class=\\"um-bar-col\\" title=\\"" + esc(d.date + ": " + d.turns + " turns, " + fmtNum(d.tokens) + " est. tokens") + "\\">" +
          "<div class=\\"um-bar-val\\">" + (d.turns || 0) + "</div>" +
          "<div class=\\"um-bar\\" style=\\"height:" + h + "px;\\"></div>" +
          "<div class=\\"um-bar-lbl\\">" + esc((d.date || "").slice(5)) + "</div>" +
        "</div>";
      }).join("");
    }

    var tools = Array.isArray(p.topTools) ? p.topTools : [];
    var toolEl = document.getElementById("umToolList");
    if (!tools.length) {
      toolEl.innerHTML = "<div style=\\"color:var(--text-muted);font-size:0.85rem;\\">No tool calls recorded.</div>";
    } else {
      var maxT = Math.max.apply(null, tools.map(function(t) { return t.count || 0; }).concat([1]));
      toolEl.innerHTML = tools.slice(0, 10).map(function(t) {
        var pct = Math.max(4, Math.round(((t.count || 0) / maxT) * 100));
        return "<div class=\\"um-list-row\\">" +
          "<div class=\\"um-list-name um-mono\\" title=\\"" + esc(t.name) + "\\">" + esc(t.name) + "</div>" +
          "<div class=\\"um-list-track\\"><div class=\\"um-list-fill\\" style=\\"width:" + pct + "%;\\"></div></div>" +
          "<div class=\\"um-list-num\\">" + fmtNum(t.count) + "</div>" +
        "</div>";
      }).join("");
    }

    var sessions = Array.isArray(p.recentSessions) ? p.recentSessions : [];
    document.getElementById("umSessCount").textContent = sessions.length + " most recent";
    var tbody = document.getElementById("umSessBody");
    if (!sessions.length) {
      tbody.innerHTML = "<tr><td colspan=\\"6\\" style=\\"color:var(--text-muted);\\">No sessions found.</td></tr>";
    } else {
      tbody.innerHTML = sessions.map(function(s) {
        return "<tr>" +
          "<td><div style=\\"font-weight:700;color:#1b4332;\\">" + esc(s.title || s.id) + "</div><div class=\\"um-mono\\" style=\\"color:var(--text-muted);\\">" + esc((s.id || "").slice(0, 12)) + "</div></td>" +
          "<td>" + esc(fmtRel(s.updatedAt)) + "</td>" +
          "<td>" + fmtNum(s.turns) + "</td>" +
          "<td>" + fmtNum(s.toolCalls) + "</td>" +
          "<td>" + fmtNum(s.estimatedTokens) + "</td>" +
          "<td>" + fmtBytes(s.bytes) + "</td>" +
        "</tr>";
      }).join("");
    }
  }

  async function loadUsage() {
    try {
      var res = await fetch("/api/admin/usage", { credentials: "same-origin" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      var data = await res.json();
      syncToken = data.syncToken || "";
      renderSyncCmd();
      renderSnapshot(data);
    } catch (err) {
      document.getElementById("umSyncStatus").textContent = "Failed to load: " + err.message;
    }
  }

  document.getElementById("umRefreshBtn").addEventListener("click", loadUsage);
  document.getElementById("umSetupToggleBtn").addEventListener("click", function() {
    var card = document.getElementById("umSetupCard");
    var open = card.style.display === "none";
    card.style.display = open ? "block" : "none";
    this.setAttribute("aria-pressed", open ? "true" : "false");
  });
  document.getElementById("umRevealTokenBtn").addEventListener("click", function() {
    tokenRevealed = !tokenRevealed;
    this.textContent = tokenRevealed ? "Hide Token" : "Reveal Token";
    renderSyncCmd();
  });
  document.getElementById("umCopyCmdBtn").addEventListener("click", function() {
    if (!syncToken) return;
    var cmd = "WCPP_USAGE_TOKEN=" + syncToken + " node /home/willismdr/plantplanner/scripts/sync-antigravity-usage.mjs --watch";
    navigator.clipboard.writeText(cmd).then(function() {
      var b = document.getElementById("umCopyCmdBtn");
      b.textContent = "Copied!";
      setTimeout(function() { b.textContent = "Copy Command"; }, 1800);
    });
  });
  document.getElementById("umRotateTokenBtn").addEventListener("click", async function() {
    var res = await fetch("/api/admin/usage/token", { method: "POST", credentials: "same-origin" });
    if (res.ok) {
      var d = await res.json();
      syncToken = d.syncToken || "";
      tokenRevealed = true;
      document.getElementById("umRevealTokenBtn").textContent = "Hide Token";
      renderSyncCmd();
    }
  });
  document.getElementById("umAutoBtn").addEventListener("click", function() {
    if (autoTimer) {
      clearInterval(autoTimer);
      autoTimer = null;
      this.textContent = "Auto-refresh: Off";
      this.setAttribute("aria-pressed", "false");
    } else {
      autoTimer = setInterval(loadUsage, 30000);
      this.textContent = "Auto-refresh: 30s";
      this.setAttribute("aria-pressed", "true");
    }
  });

  loadUsage();
})();
</script>`;

  return renderLayout({
    title: "AI Usage Monitor — WCPP Admin",
    user: opts.user,
    extraHead: styles,
    body,
  });
}
