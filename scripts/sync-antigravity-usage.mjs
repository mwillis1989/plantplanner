#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const BRAIN_DIR = process.env.AGY_BRAIN_DIR || path.join(os.homedir(), ".gemini", "antigravity", "brain");
const ENDPOINT = process.env.WCPP_USAGE_URL || "https://www.plantproject.ca/api/admin/usage/push";
const TOKEN = process.env.WCPP_USAGE_TOKEN || "";
const HOST_LABEL = process.env.WCPP_HOST_LABEL || os.hostname() || "local";
const WATCH = process.argv.includes("--watch");
const DRY_RUN = process.argv.includes("--dry-run");

function scanBrain() {
  const nowSec = Math.floor(Date.now() / 1000);
  const cutoff24h = nowSec - 86400;
  const todayStr = new Date().toISOString().slice(0, 10);

  const dailyMap = new Map();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    dailyMap.set(d, { date: d, turns: 0, tokens: 0 });
  }

  const toolCounts = new Map();
  const sessions = [];
  let totalTurns = 0;
  let totalToolCalls = 0;
  let totalBytes = 0;
  let turns24h = 0;
  let conversations24h = 0;
  let activeToday = 0;
  let scannedFiles = 0;

  if (!fs.existsSync(BRAIN_DIR)) {
    return {
      summary: { totalConversations: 0, activeToday: 0, totalTurns: 0, estimatedTokens: 0, totalToolCalls: 0, uniqueTools: 0, turns24h: 0, conversations24h: 0, totalBytes: 0, scannedFiles: 0 },
      daily: Array.from(dailyMap.values()),
      topTools: [],
      recentSessions: [],
    };
  }

  const entries = fs.readdirSync(BRAIN_DIR, { withFileTypes: true });
  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const convId = ent.name;
    const transcriptPath = path.join(BRAIN_DIR, convId, ".system_generated", "logs", "transcript.jsonl");
    if (!fs.existsSync(transcriptPath)) continue;

    let stat;
    try {
      stat = fs.statSync(transcriptPath);
    } catch {
      continue;
    }
    scannedFiles++;
    const bytes = stat.size || 0;
    totalBytes += bytes;
    const updatedAt = Math.floor((stat.mtimeMs || Date.now()) / 1000);
    const updatedDay = new Date(updatedAt * 1000).toISOString().slice(0, 10);
    if (updatedDay === todayStr) activeToday++;
    if (updatedAt >= cutoff24h) conversations24h++;

    let turns = 0;
    let toolCalls = 0;
    let title = "";

    try {
      const raw = fs.readFileSync(transcriptPath, "utf8");
      const lines = raw.split("\n");
      for (const line of lines) {
        if (!line.trim()) continue;
        turns++;
        let obj;
        try {
          obj = JSON.parse(line);
        } catch {
          continue;
        }
        const tsStr = obj.timestamp || obj.created_at || obj.time || "";
        const lineDay = typeof tsStr === "string" && tsStr.length >= 10 ? tsStr.slice(0, 10) : updatedDay;
        const lineTs = typeof tsStr === "string" && tsStr ? Math.floor(Date.parse(tsStr) / 1000) : updatedAt;
        const estLineTok = Math.round(line.length / 4);
        if (dailyMap.has(lineDay)) {
          const bucket = dailyMap.get(lineDay);
          bucket.turns += 1;
          bucket.tokens += estLineTok;
        }
        if (lineTs >= cutoff24h) turns24h++;

        if (!title && obj.role === "user" && typeof obj.content === "string") {
          const cleaned = obj.content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
          if (cleaned) title = cleaned.slice(0, 72);
        }
        const calls = obj.tool_calls || obj.toolCalls || (obj.tool_name ? [{ name: obj.tool_name }] : []);
        if (Array.isArray(calls)) {
          for (const tc of calls) {
            const name = tc?.name || tc?.function?.name;
            if (name) {
              toolCalls++;
              toolCounts.set(name, (toolCounts.get(name) || 0) + 1);
            }
          }
        }
      }
    } catch {
      // ignore unreadable file
    }

    totalTurns += turns;
    totalToolCalls += toolCalls;
    sessions.push({
      id: convId,
      title: title || convId.slice(0, 12),
      updatedAt,
      turns,
      toolCalls,
      estimatedTokens: Math.round(bytes / 4),
      bytes,
    });
  }

  sessions.sort((a, b) => b.updatedAt - a.updatedAt);
  const topTools = Array.from(toolCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([name, count]) => ({ name, count }));

  return {
    summary: {
      totalConversations: sessions.length,
      activeToday,
      totalTurns,
      estimatedTokens: Math.round(totalBytes / 4),
      totalToolCalls,
      uniqueTools: toolCounts.size,
      turns24h,
      conversations24h,
      totalBytes,
      scannedFiles,
    },
    daily: Array.from(dailyMap.values()),
    topTools,
    recentSessions: sessions.slice(0, 25),
  };
}

async function pushOnce() {
  const payload = scanBrain();
  if (DRY_RUN) {
    console.log(JSON.stringify(payload.summary, null, 2));
    return;
  }
  if (!TOKEN) {
    console.error("Missing WCPP_USAGE_TOKEN. Open https://www.plantproject.ca/admin/usage -> Sync Setup to copy it.");
    process.exit(1);
  }
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${TOKEN}`,
    },
    body: JSON.stringify({ hostLabel: HOST_LABEL, payload }),
  });
  const text = await res.text();
  if (!res.ok) {
    console.error(`[usage-sync] HTTP ${res.status}: ${text}`);
    return;
  }
  console.log(`[usage-sync] Pushed ${payload.summary.totalConversations} conversations (${payload.summary.totalTurns} turns) -> OK`);
}

await pushOnce();
if (WATCH) {
  console.log("[usage-sync] Watching every 60s… (Ctrl+C to stop)");
  setInterval(() => {
    pushOnce().catch((err) => console.error("[usage-sync] Error:", err.message));
  }, 60000);
}
