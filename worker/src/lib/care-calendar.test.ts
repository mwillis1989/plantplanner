import { describe, expect, it } from "vitest";
import { buildCareCalendarEvents, buildIcsFile } from "./care-calendar";

describe("care-calendar", () => {
  it("builds Google Calendar links and ICS events branded with plantproject.ca", () => {
    const events = buildCareCalendarEvents({
      commonName: "Nootka Rose",
      scientificName: "Rosa nutkana",
      care: {
        slug: "rosa-nutkana",
        watering: "Weekly in first summer, then drought-tolerant",
        bloom: "May–July",
        sowing: "Fall planting preferred (October)",
        pruning: "Late winter (February) remove dead canes",
        isBcNative: true,
      },
      now: new Date("2026-04-01T12:00:00Z"),
    });

    expect(events.length).toBe(4);
    for (const ev of events) {
      expect(ev.title).toContain("· plantproject.ca");
      expect(ev.description).toContain("https://www.plantproject.ca/plants.html?plant=rosa-nutkana");
      expect(ev.googleUrl).toContain("https://calendar.google.com/calendar/render?");
    }

    const ics = buildIcsFile(events);
    expect(ics).toContain("BEGIN:VCALENDAR\r\n");
    expect(ics).toContain("RRULE:FREQ=WEEKLY;COUNT=12\r\n");
    expect(ics).toContain("SUMMARY:Water your Nootka Rose · plantproject.ca\r\n");
    expect(ics).toContain("END:VCALENDAR\r\n");
  });
});
