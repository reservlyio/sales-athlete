export const CALL_RESULTS = [
  "No Answer",
  "Voicemail",
  "Objection/Not Interested",
  "Transferred",
  "Talked to owner",
  "Meeting Booked",
] as const;

export const OBJECTION_SOURCES = [
  { value: "gatekeeper", label: "Gatekeeper" },
  { value: "decision_maker", label: "Decision maker" },
] as const;

export const DEAL_STAGES = [
  { value: "new_lead", label: "New lead" },
  { value: "contacted", label: "Contacted" },
  { value: "follow_up", label: "Follow-up" },
  { value: "meeting_booked", label: "Meeting booked" },
  { value: "client", label: "Client" },
  { value: "lost", label: "Lost" },
] as const;

export const STAGE_LABEL: Record<string, string> = Object.fromEntries(
  DEAL_STAGES.map((s) => [s.value, s.label]),
);

export const STAGE_COLOR: Record<string, string> = {
  new_lead: "bg-muted text-muted-foreground",
  contacted: "bg-blue-600/10 text-blue-700",
  follow_up: "bg-amber-500/15 text-amber-800",
  meeting_booked: "bg-secondary text-secondary-foreground",
  client: "bg-success/10 text-success",
  lost: "bg-destructive/10 text-destructive",
};

export const STAGE_DOT: Record<string, string> = {
  new_lead: "bg-muted-foreground/50",
  contacted: "bg-blue-600",
  follow_up: "bg-amber-500",
  meeting_booked: "bg-primary",
  client: "bg-success",
  lost: "bg-destructive",
};

export function dateToISO(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function todayISO() {
  return dateToISO(new Date());
}

export function fmtDate(s: string | null | undefined) {
  if (!s) return "—";
  const d = new Date(s + (s.length === 10 ? "T00:00:00" : ""));
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** Show US numbers one way: (610) 692-4440. Anything else is left as it was saved. */
export function formatPhone(raw: string | null): string {
  if (!raw) return "";
  const d = raw.replace(/\D/g, "");
  const ten = d.length === 11 && d.startsWith("1") ? d.slice(1) : d.length === 10 ? d : null;
  return ten ? `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}` : raw;
}
