import { Link } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { STAGE_COLOR, STAGE_LABEL, fmtDate, formatPhone } from "@/lib/crm";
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
    <div className="overflow-x-auto overscroll-x-contain">
      <table className="w-full min-w-[860px] text-sm">
        <thead className="border-b border-border text-left text-xs font-medium text-muted-foreground [&_th]:whitespace-nowrap [&_th]:font-medium">
          <tr>
            <th className="w-10 px-2.5 py-3">
              <Checkbox
                aria-label="Select all visible leads"
                checked={allSelected ? true : someSelected ? "indeterminate" : false}
                onCheckedChange={(checked) => onToggleAll(checked === true)}
              />
            </th>
            <th className="px-2.5 py-3">Company</th>
            <th className="px-2.5 py-3">Contact</th>
            <th className="px-2.5 py-3">Phone</th>
            <th className="hidden 2xl:table-cell px-2.5 py-3">Email</th>
            <th className="px-2.5 py-3">Location</th>
            <th className="hidden 2xl:table-cell px-2.5 py-3">Batch</th>
            <th className="px-2.5 py-3">Stage</th>
            <th className="px-2.5 py-3">Follow-up</th>
            <th className="px-2.5 py-3 text-right">Done</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map(({ lead: l, status: callStatus }) => {
            const fu = l.next_follow_up;
            let fuBadge: { color: string; label: string } | null = null;
            if (fu) {
              if (fu < today) fuBadge = { color: "text-destructive font-semibold", label: `Overdue · ${fmtDate(fu)}` };
              else if (fu === today) fuBadge = { color: "text-warning font-semibold", label: "Today" };
              else fuBadge = { color: "text-foreground", label: fmtDate(fu) };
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
              <tr key={l.id} className={`transition-colors ${selected.has(l.id) ? "bg-secondary/60" : "hover:bg-muted/50"}`}>
                <td className="px-2.5 py-3 align-top">
                  <Checkbox
                    aria-label={`Select ${l.company}`}
                    checked={selected.has(l.id)}
                    onCheckedChange={() => onToggle(l.id)}
                  />
                </td>
                <td className="max-w-48 px-2.5 py-3 align-top">
                  <Link to="/leads/$id" params={{ id: l.id }} className="block truncate font-medium hover:text-primary">
                    {l.company}
                  </Link>
                  {tab === "all" && (
                    <div
                      className="mt-1 flex items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground stat-num"
                      title={
                        callStatus.source === "address"
                          ? "Time comes from the saved address, not the phone number, so it may be off."
                          : undefined
                      }
                    >
                      {callStatus.timezone ? (
                        <>
                          <span className={`size-1.5 rounded-full ${callStatus.isOpenNow ? "bg-success" : "bg-muted-foreground/40"}`} />
                          <span>{callStatus.localTimeLabel}</span>
                          <span>·</span>
                          <span className={callStatus.isOpenNow ? "text-success" : undefined}>
                            {callStatus.isOpenNow ? "Open now" : callStatus.statusLabel}
                          </span>
                          {callStatus.source === "address" && <span>· from address</span>}
                        </>
                      ) : (
                        <span>Local time unknown</span>
                      )}
                    </div>
                  )}
                </td>
                <td className="max-w-28 px-2.5 py-3 align-top">
                  <div className="truncate">{l.contact_name ?? <span className="text-muted-foreground">—</span>}</div>
                  {l.title && <div className="truncate text-xs text-muted-foreground">{l.title}</div>}
                </td>
                <td className="px-2.5 py-3 align-top whitespace-nowrap stat-num">
                  {l.phone ? <a href={`tel:${l.phone}`} className="hover:text-primary transition-colors">{formatPhone(l.phone)}</a> : <span className="text-muted-foreground">—</span>}
                </td>
                <td className="hidden 2xl:table-cell max-w-40 px-2.5 py-3 align-top">
                  {l.email ? (
                    <a href={`mailto:${l.email}`} className="block truncate hover:text-primary" title={l.email}>{l.email}</a>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>
                <td className="max-w-32 px-2.5 py-3 align-top">
                  <span className="block truncate" title={l.location ?? undefined}>{l.location ?? "—"}</span>
                </td>
                <td className="hidden 2xl:table-cell max-w-40 px-2.5 py-3 align-top">
                  {l.batch ? <span className="block truncate text-muted-foreground" title={l.batch}>{l.batch}</span> : <span className="text-muted-foreground">—</span>}
                </td>
                <td className="px-2.5 py-3 align-top whitespace-nowrap">
                  <span className={`text-xs font-medium px-1.5 py-0.5 rounded-md ${stageColor}`}>{stageLabel}</span>
                </td>
                <td className="px-2.5 py-3 align-top whitespace-nowrap">
                  {fuBadge ? (
                    <span className={`text-sm stat-num ${fuBadge.color}`}>{fuBadge.label}</span>
                  ) : <span className="text-muted-foreground">—</span>}
                </td>
                <td className="px-2.5 py-2.5 align-top">
                  <div className="flex justify-end gap-1 whitespace-nowrap">
                    <Toggle
                      on={l.called}
                      label="Called"
                      title={tab === "called" && l.called ? "Undo call and move back to All leads" : "Open the lead and log a call"}
                      onClick={() => (tab === "called" && l.called ? onUndoCall(l) : onOpenCall(l))}
                    />
                    <Toggle on={l.email_sent} label="Emailed" title="Mark email sent" onClick={() => onToggleEmail(l)} />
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

function Toggle({ on, label, title, onClick }: { on: boolean; label: string; title: string; onClick: () => void }) {
  return (
    <button
      type="button"
      title={title}
      aria-pressed={on}
      onClick={onClick}
      className={`inline-flex h-7 items-center gap-1 rounded-lg border px-1.5 text-xs font-medium transition-colors ${
        on ? "border-success/30 bg-success/10 text-success" : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
      }`}
    >
      <span className={`inline-flex size-3.5 items-center justify-center rounded-[4px] border ${on ? "border-success bg-success text-success-foreground" : "border-control"}`}>
        {on && <Check className="size-2.5" strokeWidth={3} />}
      </span>
      {label}
    </button>
  );
}
