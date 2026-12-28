const TBILISI_TIME_ZONE = "Asia/Tbilisi";

export function tbilisiTodayISO(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TBILISI_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value ?? "0000";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  const day = parts.find((part) => part.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export function shiftISODate(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Monday-start week for the Tbilisi calendar date supplied as YYYY-MM-DD. */
export function tbilisiWeekStartISO(today = tbilisiTodayISO()): string {
  const day = new Date(`${today}T00:00:00Z`).getUTCDay();
  return shiftISODate(today, -((day + 6) % 7));
}
