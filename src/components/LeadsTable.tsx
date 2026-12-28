import { Link } from "@tanstack/react-router";
import { CalendarClock, Clock } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { STAGE_COLOR, STAGE_LABEL, fmtDate } from "@/lib/crm";
import { getCallStatus } from "@/lib/call-timezone";
import type { LeadListItem } from "@/lib/lead-types";

type LeadTableRow = { lead: LeadListItem; status: ReturnType<typeof getCallStatus> };

export function LeadsTable({
  rows,
  tab,
  today,
  selected,
  onToggle,
  onToggleAll,
  onOpenCall,
  onUndoCall,
  onToggleEmail,
}: {
  rows: LeadTableRow[];
  tab: string;
  today: string;
  selected: Set<string>;
  onToggle: (id: string) => void;
  onToggleAll: (checked: boolean) => void;
  onOpenCall: (lead: LeadListItem) => void;
  onUndoCall: (lead: LeadListItem) => void;
  onToggleEmail: (lead: LeadListItem) => void;
}) {
  const allSelected = rows.length > 0 && rows.every(({ lead }) => selected.has(lead.id));
  const someSelected = rows.some(({ lead }) => selected.has(lead.id));

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1180px] text-sm">
        <thead className="bg-muted/30 text-left text-[11px] uppercase tracking-wider text-muted-foreground">
          <tr>
            <th className="w-10 px-3 py-3">
              <Checkbox
                aria-label="Select all visible leads"
                checked={allSelected ? true : someSelected ? "indeterminate" : false}
                onCheckedChange={(checked) => onToggleAll(checked === true)}
              />
            </th>
            <th className="px-3 py-3">Company</th>
            <th className="px-3 py-3">Contact</th>
            <th className="px-3 py-3">Phone</th>
            <th className="px-3 py-3">Email</th>
            <th className="px-3 py-3">Location</th>
            <th className="px-3 py-3">Batch</th>
            <th className="px-3 py-3">Stage</th>
            <th className="px-3 py-3">Follow-up</th>
            <th className="px-3 py-3 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map(({ lead: l, status: callStatus }) => {
            const fu = l.next_follow_up;
            let fuBadge: { color: string; label: string } | null = null;
            if (fu) {
              if (fu < today) fuBadge = { color: "bg-destructive/20 text-destructive", label: `Overdue · ${fmtDate(fu)}` };
              else if (fu === today) fuBadge = { color: "bg-warning/25 text-warning", label: "Due today" };
              else fuBadge = { color: "bg-primary/15 text-primary", label: `Follow up ${fmtDate(fu)}` };
            }
            const effectiveStage =
              l.deal_stage === "contacted" && !l.email_sent
                ? l.called
                  ? "called_only"
                  : "new_lead"
                : l.deal_stage;
            const stageLabel = effectiveStage === "called_only" ? "Called" : STAGE_LABEL[effectiveStage] ?? effectiveStage;
            const stageColor = effectiveStage === "called_only" ? "bg-accent text-accent-foreground" : STAGE_COLOR[effectiveStage] || "";

            return (
              <tr key={l.id} className="hover:bg-accent/20">
                <td className="px-3 py-3 align-top">
                  <Checkbox
                    aria-label={`Select ${l.company}`}
                    checked={selected.has(l.id)}
                    onCheckedChange={() => onToggle(l.id)}
                  />
                </td>
                <td className="max-w-56 px-3 py-3 align-top">
                  <Link to="/leads/$id" params={{ id: l.id }} className="block truncate font-medium hover:text-primary">
                    {l.company}
                  </Link>
                  {tab === "all" && callStatus.timezone && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      <span
                        title={
                          callStatus.source === "address"
                            ? "Couldn't confirm from the phone number (toll-free or non-US) — using the saved address instead, which may not match where the line actually rings."
                            : undefined
                        }
                        className={`text-[10px] font-semibold px-1.5 py-0.5 rounded inline-flex items-center gap-1 ${
                          callStatus.source === "address"
                            ? "bg-warning/15 text-warning border border-dashed border-warning/40"
                            : "bg-muted text-muted-foreground"
                        }`}
                      >
                        <Clock className="size-3" />
                        {callStatus.localTimeLabel}
                        {callStatus.source === "address" ? " · unverified" : ""}
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                          callStatus.isOpenNow ? "bg-emerald-500/15 text-emerald-500" : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {callStatus.isOpenNow ? "Open now" : callStatus.statusLabel}
                      </span>
                    </div>
                  )}
                  {tab === "all" && !callStatus.timezone && (
                    <span className="mt-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded inline-flex items-center gap-1 bg-muted/50 text-muted-foreground/60">
                      <Clock className="size-3" /> Unknown time
                    </span>
                  )}
                </td>
                <td className="max-w-44 px-3 py-3 align-top">
                  <div className="truncate">{l.contact_name ?? "—"}</div>
                  {l.title && <div className="truncate text-xs text-muted-foreground">{l.title}</div>}
                </td>
                <td className="px-3 py-3 align-top whitespace-nowrap stat-num">
                  {l.phone ? <a href={`tel:${l.phone}`} className="hover:text-primary">{l.phone}</a> : "—"}
                </td>
                <td className="max-w-48 px-3 py-3 align-top">
                  {l.email ? (
                    <a href={`mailto:${l.email}`} className="block truncate hover:text-primary" title={l.email}>{l.email}</a>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="max-w-40 px-3 py-3 align-top">
                  <span className="block truncate" title={l.location ?? undefined}>{l.location ?? "—"}</span>
                </td>
                <td className="max-w-40 px-3 py-3 align-top">
                  {l.batch ? <span className="block truncate text-xs" title={l.batch}>{l.batch}</span> : "—"}
                </td>
                <td className="px-3 py-3 align-top whitespace-nowrap">
                  <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${stageColor}`}>{stageLabel}</span>
                </td>
                <td className="px-3 py-3 align-top whitespace-nowrap">
                  {fuBadge ? (
                    <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded inline-flex items-center gap-1 ${fuBadge.color}`}>
                      <CalendarClock className="size-3" /> {fuBadge.label}
                    </span>
                  ) : "—"}
                </td>
                <td className="px-3 py-3 align-top">
                  <div className="flex justify-end gap-2 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => (tab === "called" && l.called ? onUndoCall(l) : onOpenCall(l))}
                      title={tab === "called" && l.called ? "Undo call — move back to All Leads" : "Go to lead and log a call"}
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full border transition-all ${
                        l.called ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-500" : "bg-muted/70 border-border text-muted-foreground hover:text-foreground hover:bg-muted"
                      }`}
                    >
                      <span className={`size-2 rounded-full shrink-0 ${l.called ? "bg-emerald-500" : "bg-muted-foreground/40"}`} /> Called
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleEmail(l)}
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full border transition-all ${
                        l.email_sent ? "bg-blue-500/10 border-blue-500/30 text-blue-400" : "bg-muted/70 border-border text-muted-foreground hover:text-foreground hover:bg-muted"
                      }`}
                    >
                      <span className={`size-2 rounded-full shrink-0 ${l.email_sent ? "bg-blue-400" : "bg-muted-foreground/40"}`} /> Emailed
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
