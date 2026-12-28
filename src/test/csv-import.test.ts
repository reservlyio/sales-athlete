import { describe, expect, it } from "vitest";
import { autoMatchCsvHeader, buildCsvLead, deduplicateCsvLeads, parseCsv } from "@/lib/csv-import";
import { countDialsToday, countOwnerConversations } from "@/lib/daily-numbers";
import { tbilisiTodayISO, tbilisiWeekStartISO } from "@/lib/tbilisi";

describe("CSV import", () => {
  it("parses quoted cells and escaped quotes", () => {
    expect(parseCsv('Practice,Notes\r\n"Smile, LLC","said ""yes"""\r\n')).toEqual([
      ["Practice", "Notes"],
      ["Smile, LLC", 'said "yes"'],
    ]);
  });

  it("auto-matches the Notion-style headers and combines city with state", () => {
    const headers = ["Practice", "Doctor / owner", "Phone", "Website", "City", "State"];
    const mapping = headers.map(autoMatchCsvHeader);
    expect(mapping).toEqual(["company", "contact_name", "phone", "website", "location", "location"]);
    expect(buildCsvLead(["Smile Dental", "Dr. Adams", "(404) 555-0100", "example.com", "Atlanta", "GA"], mapping)).toMatchObject({
      company: "Smile Dental",
      contact_name: "Dr. Adams",
      location: "Atlanta, GA",
    });
  });

  it("skips existing and in-file duplicates by phone digits, including formatted numbers", () => {
    const existing = new Set(["4045550100"]);
    const leads = [
      { company: "Existing", phone: "404-555-0100" },
      { company: "First", phone: "+1 (212) 555-0199" },
      { company: "Duplicate", phone: "212.555.0199" },
      { company: "No phone", phone: null },
    ].map((lead) => ({ ...buildCsvLead([lead.company, lead.phone ?? ""], ["company", "phone"])!, ...lead }));
    const result = deduplicateCsvLeads(leads, existing);
    expect(result.toInsert.map((lead) => lead.company)).toEqual(["First", "No phone"]);
    expect(result.skippedDuplicates).toBe(2);
  });
});

describe("Tbilisi daily numbers", () => {
  it("uses Tbilisi's calendar date and a Monday-start week", () => {
    expect(tbilisiTodayISO(new Date("2026-12-28T22:30:00Z"))).toBe("2026-12-29");
    expect(tbilisiWeekStartISO("2026-12-30")).toBe("2026-12-28");
  });

  it("counts dials and owner conversations with the requested results", () => {
    const calls = [
      { call_date: "2026-12-28", result: "Transferred" },
      { call_date: "2026-12-29", result: "Talked to owner" },
      { call_date: "2026-12-29", result: "Voicemail" },
      { call_date: "2026-12-27", result: "Talked to owner" },
    ];
    expect(countDialsToday(calls, "2026-12-29")).toBe(2);
    expect(countOwnerConversations(calls, "2026-12-28", "2026-12-29")).toBe(2);
  });
});
