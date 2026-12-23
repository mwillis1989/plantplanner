/**
 * Generates Google Calendar links (no sign-in needed) and RFC 5545 .ics calendar files
 * for plant care reminders, always branded with `· plantproject.ca`.
 */

export interface CareSnapshot {
  slug?: string;
  name?: string;
  latin?: string;
  type?: string;
  height?: string;
  light?: string;
  moisture?: string;
  moistureNotes?: string;
  soil?: string;
  soilNotes?: string;
  watering?: string;
  zone?: string;
  bloom?: string;
  sowing?: string;
  pruning?: string;
  maintenance?: string;
  pollinators?: string;
  edibility?: string;
  toxicity?: string;
  isBcNative?: boolean;
  visitors?: Array<{ latin: string; group?: string; slug?: string }>;
}

export interface CalendarEvent {
  id: string;
  title: string;
  description: string;
  startDate: string; // YYYYMMDD
  rrule?: string;
  googleUrl: string;
}

const MONTH_MAP: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function fmtYmd(d: Date): string {
  return `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}`;
}

function addDays(d: Date, days: number): Date {
  const next = new Date(d.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function nextOccurrenceOfMonth(month1Based: number, day: number, now: Date): Date {
  const y = now.getUTCFullYear();
  const cand = new Date(Date.UTC(y, month1Based - 1, day));
  if (cand.getTime() < now.getTime()) {
    return new Date(Date.UTC(y + 1, month1Based - 1, day));
  }
  return cand;
}

function parseFirstMonth(text?: string): number | null {
  if (!text) return null;
  const m = text.toLowerCase().match(/\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b/);
  return m ? (MONTH_MAP[m[1]] ?? null) : null;
}

export function buildGoogleCalendarUrl(ev: {
  title: string;
  description: string;
  startDate: string;
  rrule?: string;
}): string {
  const y = Number(ev.startDate.slice(0, 4));
  const mo = Number(ev.startDate.slice(4, 6)) - 1;
  const da = Number(ev.startDate.slice(6, 8));
  const endDate = fmtYmd(addDays(new Date(Date.UTC(y, mo, da)), 1));
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: ev.title,
    dates: `${ev.startDate}/${endDate}`,
    details: ev.description,
  });
  if (ev.rrule) {
    params.set("recur", `RRULE:${ev.rrule}`);
  }
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function buildCareCalendarEvents(params: {
  commonName: string;
  scientificName?: string;
  care?: CareSnapshot | null;
  now?: Date;
}): CalendarEvent[] {
  const now = params.now ?? new Date();
  const plantLabel = (params.commonName || params.scientificName || "Your Plant").trim();
  const care = params.care ?? {};
  const profileUrl = care.slug
    ? `https://www.plantproject.ca/plants.html?plant=${encodeURIComponent(care.slug)}`
    : "https://www.plantproject.ca/insect-id.html";
  const footer = `\n\nMore care tips: ${profileUrl}`;

  const events: CalendarEvent[] = [];

  // 1. Weekly first-summer watering reminder
  const waterStart = addDays(now, 3);
  const waterStartYmd = fmtYmd(waterStart);
  const waterTitle = `Water your ${plantLabel} · plantproject.ca`;
  const waterNote = care.watering
    ? `Summer watering: ${care.watering}. Check the top inch of soil before watering.`
    : `Check the top inch of soil and water deeply if dry, especially during its first summer.`;
  const waterDesc = `${waterNote}${footer}`;
  const waterRrule = "FREQ=WEEKLY;COUNT=12";
  events.push({
    id: "water",
    title: waterTitle,
    description: waterDesc,
    startDate: waterStartYmd,
    rrule: waterRrule,
    googleUrl: buildGoogleCalendarUrl({
      title: waterTitle,
      description: waterDesc,
      startDate: waterStartYmd,
      rrule: waterRrule,
    }),
  });

  // 2. Best planting / sowing window
  const sowMonth = parseFirstMonth(care.sowing) ?? (care.isBcNative ? 10 : 4);
  const sowDate = fmtYmd(nextOccurrenceOfMonth(sowMonth, 1, now));
  const sowTitle = `Best planting window: ${plantLabel} · plantproject.ca`;
  const sowDesc = `${care.sowing || "Good window for planting or sowing in coastal BC."}${footer}`;
  events.push({
    id: "plant",
    title: sowTitle,
    description: sowDesc,
    startDate: sowDate,
    googleUrl: buildGoogleCalendarUrl({ title: sowTitle, description: sowDesc, startDate: sowDate }),
  });

  // 3. Bloom watch (if bloom months known)
  const bloomMonth = parseFirstMonth(care.bloom);
  if (bloomMonth) {
    const bloomDate = fmtYmd(nextOccurrenceOfMonth(bloomMonth, 1, now));
    const bloomTitle = `Bloom watch: ${plantLabel} · plantproject.ca`;
    const bloomDesc = `Expected bloom window: ${care.bloom}. Watch for visiting bees and butterflies!${footer}`;
    events.push({
      id: "bloom",
      title: bloomTitle,
      description: bloomDesc,
      startDate: bloomDate,
      googleUrl: buildGoogleCalendarUrl({ title: bloomTitle, description: bloomDesc, startDate: bloomDate }),
    });
  }

  // 4. Pruning check (if pruning notes exist)
  if (care.pruning) {
    const pruneMonth = parseFirstMonth(care.pruning) ?? 2;
    const pruneDate = fmtYmd(nextOccurrenceOfMonth(pruneMonth, 15, now));
    const pruneTitle = `Prune / tidy ${plantLabel} · plantproject.ca`;
    const pruneDesc = `${care.pruning}${footer}`;
    events.push({
      id: "prune",
      title: pruneTitle,
      description: pruneDesc,
      startDate: pruneDate,
      googleUrl: buildGoogleCalendarUrl({ title: pruneTitle, description: pruneDesc, startDate: pruneDate }),
    });
  }

  return events;
}

function escapeIcs(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** RFC 5545 .ics calendar file with CRLF line endings. */
export function buildIcsFile(events: CalendarEvent[], calendarName = "Plant Project Care"): string {
  const dtstamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//West Coast Plant Project//Care Calendar//EN",
    "CALSCALE:GREGORIAN",
    `X-WR-CALNAME:${escapeIcs(calendarName)}`,
  ];

  for (const ev of events) {
    const y = Number(ev.startDate.slice(0, 4));
    const mo = Number(ev.startDate.slice(4, 6)) - 1;
    const da = Number(ev.startDate.slice(6, 8));
    const dtend = fmtYmd(addDays(new Date(Date.UTC(y, mo, da)), 1));
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${ev.id}-${ev.startDate}@plantproject.ca`);
    lines.push(`DTSTAMP:${dtstamp}`);
    lines.push(`DTSTART;VALUE=DATE:${ev.startDate}`);
    lines.push(`DTEND;VALUE=DATE:${dtend}`);
    if (ev.rrule) lines.push(`RRULE:${ev.rrule}`);
    lines.push(`SUMMARY:${escapeIcs(ev.title)}`);
    lines.push(`DESCRIPTION:${escapeIcs(ev.description)}`);
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR", "");
  return lines.join("\r\n");
}
