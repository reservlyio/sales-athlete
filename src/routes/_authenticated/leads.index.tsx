import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/AppShell";
import { STAGE_COLOR, STAGE_LABEL, STAGE_DOT, DEAL_STAGES, todayISO, fmtDate } from "@/lib/crm";
import { CsvImportDialog } from "@/components/CsvImportDialog";
import { LeadsTable } from "@/components/LeadsTable";
import { FilterMenu, type FilterField } from "@/components/FilterMenu";
import { MenuSelect } from "@/components/MenuSelect";
import { US_STATES } from "@/lib/us-states";
import type { LeadListItem } from "@/lib/lead-types";
import { importFromNotion } from "@/lib/notion-import.functions";
import { analyzeObjections, generateCoaching } from "@/lib/analytics.functions";
import { getCallStatus } from "@/lib/call-timezone";
import { useServerFn } from "@tanstack/react-start";
import { Search, Plus, Phone, Mail, CalendarClock, Clock, Sparkles, BarChart3, ChevronDown, Archive, FileUp, X, Layers, CircleDot, MapPin, User } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/leads/")({
  head: () => ({ meta: [{ title: "Leads — Sales Command Center" }] }),
  validateSearch: (search: Record<string, unknown>): { q?: string } => ({
    q: typeof search.q === "string" ? search.q : undefined,
  }),
  component: LeadsPage,
});

type Tab = "all" | "followups" | "analytics";
type Range = "day" | "week" | "month";

type Lead = LeadListItem;
type CalledFilter = "any" | "called" | "not_called";
type YesNo = "any" | "yes" | "no";
type Filters = { batch: string; stage: string; called: CalledFilter; state: string; hasEmail: YesNo; hasOwner: YesNo };
const NO_FILTERS: Filters = { batch: "", stage: "", called: "any", state: "", hasEmail: "any", hasOwner: "any" };

// Applies the batch / stage / called / state filters to any leads query.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function applyFilters<Q extends { eq: (...a: any[]) => Q; ilike: (...a: any[]) => Q; is: (...a: any[]) => Q; not: (...a: any[]) => Q }>(q: Q, f: Filters): Q {
  let out = q;
  if (f.batch) out = out.eq("batch", f.batch);
  if (f.stage) out = out.eq("deal_stage", f.stage);
  if (f.called === "called") out = out.eq("called", true);
  if (f.called === "not_called") out = out.eq("called", false);
  if (f.state) out = out.ilike("location", `%, ${f.state}%`);
  if (f.hasEmail === "yes") out = out.not("email", "is", null);
  if (f.hasEmail === "no") out = out.is("email", null);
  if (f.hasOwner === "yes") out = out.not("contact_name", "is", null);
  if (f.hasOwner === "no") out = out.is("contact_name", null);
  return out;
}

const TABS: { id: Tab; label: string }[] = [
  { id: "all", label: "All leads" },
  { id: "followups", label: "Follow-ups" },
  { id: "analytics", label: "Analytics" },
];

function LeadsPage() {
  const qc = useQueryClient();
  const nav = useNavigate();
  const { q } = Route.useSearch();
  const search = q ?? "";
  const [tab, setTab] = useState<Tab>("all");
  const [limit, setLimit] = useState(50);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [importOpen, setImportOpen] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const setFilter = <K extends keyof Filters>(key: K, value: Filters[K]) =>
    setFilters((f) => ({ ...f, [key]: value }));

  // A selection only makes sense for the rows on screen: clear it when the view changes.
  useEffect(() => {
    setSelected(new Set());
    setConfirmArchive(false);
  }, [tab, filters, search, limit]);

  const batchesQ = useQuery({
    queryKey: ["lead-batches"],
    queryFn: async () => {
      const found = new Set<string>();
      const PAGE = 1000;
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase
          .from("leads")
          .select("batch")
          .is("deleted_at", null)
          .not("batch", "is", null)
          .order("id")
          .range(from, from + PAGE - 1);
        if (error) throw error;
        for (const r of data ?? []) found.add(r.batch as string);
        if (!data || data.length < PAGE) break;
      }
      return Array.from(found).sort();
    },
  });
  const setSearch = (value: string) =>
    nav({ to: "/leads", search: { q: value || undefined }, replace: true });

  const totalQ = useQuery({
    queryKey: ["leads-total"],
    queryFn: async () => {
      const { count } = await supabase.from("leads").select("*", { count: "exact", head: true }).is("deleted_at", null);
      return count ?? 0;
    },
  });

  const dueCountQ = useQuery({
    queryKey: ["leads-due-count"],
    queryFn: async () => {
      const t = todayISO();
      const { count } = await supabase
        .from("leads")
        .select("*", { count: "exact", head: true })
        .is("deleted_at", null)
        .lte("next_follow_up", t)
        .neq("deal_stage", "lost")
        .neq("deal_stage", "client");
      return count ?? 0;
    },
  });

  const today = todayISO();

  const listQ = useQuery({
    queryKey: ["leads-list", tab, limit, search, filters],
    enabled: tab !== "analytics",
    queryFn: async (): Promise<Lead[]> => {
      const cols =
        "id,company,contact_name,title,phone,email,location,batch,deal_stage,called,email_sent,next_follow_up,last_contact_date,created_at,updated_at";

      // All leads with no Called/Stage filter is the call queue: not called yet, plus follow-ups due.
      // Once Called or Stage is filtered, show exactly what the filter asks for.
      const queueMode = tab === "all" && filters.called === "any" && !filters.stage;
      if (queueMode) {
        const base = supabase
          .from("leads")
          .select(cols)
          .is("deleted_at", null)
          .eq("called", false)
          .neq("deal_stage", "lost")
          .neq("deal_stage", "client")
          .order("created_at", { ascending: true });
        const followups = supabase
          .from("leads")
          .select(cols)
          .is("deleted_at", null)
          .lte("next_follow_up", today)
          .neq("deal_stage", "client")
          .neq("deal_stage", "lost")
          .order("next_follow_up", { ascending: true });

        let bq = applyFilters(base, filters).limit(limit);
        let fq = applyFilters(followups, filters).limit(100);
        if (search.trim()) {
          const s = `%${search.trim()}%`;
          bq = bq.or(`company.ilike.${s},contact_name.ilike.${s},phone.ilike.${s},email.ilike.${s},location.ilike.${s}`);
          fq = fq.or(`company.ilike.${s},contact_name.ilike.${s},phone.ilike.${s},email.ilike.${s},location.ilike.${s}`);
        }
        const [b, f] = await Promise.all([bq, fq]);
        if (b.error) throw b.error;
        if (f.error) throw f.error;
        const seen = new Set<string>();
        const merged: Lead[] = [];
        for (const l of (f.data ?? []) as Lead[]) {
          if (!seen.has(l.id)) { seen.add(l.id); merged.push(l); }
        }
        for (const l of (b.data ?? []) as Lead[]) {
          if (!seen.has(l.id)) { seen.add(l.id); merged.push(l); }
        }
        return merged;
      }

      let q = supabase.from("leads").select(cols).is("deleted_at", null);
      if (tab === "followups") {
        q = q
          .not("next_follow_up", "is", null)
          .neq("deal_stage", "lost")
          .neq("deal_stage", "client")
          .order("next_follow_up", { ascending: true });
      } else if (filters.called === "called") {
        q = q.order("updated_at", { ascending: false });
      } else {
        q = q.order("created_at", { ascending: true });
      }
      q = applyFilters(q, filters);
      if (search.trim()) {
        const s = `%${search.trim()}%`;
        q = q.or(`company.ilike.${s},contact_name.ilike.${s},phone.ilike.${s},email.ilike.${s},location.ilike.${s}`);
      }
      const { data, error } = await q.limit(limit);
      if (error) throw error;
      return (data ?? []) as Lead[];
    },
  });

  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const displayList = useMemo(() => {
    const rows = listQ.data ?? [];
    const withStatus = rows.map((l) => ({ lead: l, status: getCallStatus(l.location, l.phone, new Date(nowTick)) }));
    if (tab !== "all") return withStatus;

    const sourceRank = { area_code: 0, address: 1, unknown: 2 } as const;
    const isDue = (l: Lead) => !!l.next_follow_up && l.next_follow_up <= today;
    return withStatus.sort((a, b) => {
      const aDue = isDue(a.lead);
      const bDue = isDue(b.lead);
      if (aDue !== bDue) return aDue ? -1 : 1;
      if (a.status.sortMinutes !== b.status.sortMinutes) return a.status.sortMinutes - b.status.sortMinutes;
      return sourceRank[a.status.source] - sourceRank[b.status.source];
    });
  }, [listQ.data, tab, nowTick, today]);

  const runImport = useServerFn(importFromNotion);
  const importMut = useMutation({
    mutationFn: async () => runImport(),
    onSuccess: (r) => {
      toast.success(`Imported ${r.imported} leads from Notion`);
      qc.invalidateQueries();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const quickToggle = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<Lead> }) => {
      const { error } = await supabase.from("leads").update(patch).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leads-list"] });
      qc.invalidateQueries({ queryKey: ["leads-total"] });
      qc.invalidateQueries({ queryKey: ["leads-due-count"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const undoCall = useMutation({
    mutationFn: async (l: Lead) => {
      const { error: delErr } = await supabase.from("call_logs").delete().eq("lead_id", l.id);
      if (delErr) throw delErr;
      const { error } = await supabase
        .from("leads")
        .update({
          called: false,
          last_contact_date: null,
          last_call_result: null,
          next_follow_up: null,
          follow_up_source: null,
          deal_stage: l.email_sent ? "contacted" : "new_lead",
        })
        .eq("id", l.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Moved back to All leads");
      qc.invalidateQueries({ queryKey: ["leads-list"] });
      qc.invalidateQueries({ queryKey: ["leads-total"] });
      qc.invalidateQueries({ queryKey: ["leads-due-count"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const bulkUpdate = useMutation({
    mutationFn: async (patch: Partial<Lead> & { deleted_at?: string }) => {
      const ids = Array.from(selected);
      for (let i = 0; i < ids.length; i += 200) {
        const { error } = await supabase.from("leads").update(patch).in("id", ids.slice(i, i + 200));
        if (error) throw error;
      }
      return ids.length;
    },
    onSuccess: (n) => {
      toast.success(`Updated ${n} lead${n === 1 ? "" : "s"}`);
      setSelected(new Set());
      qc.invalidateQueries({ queryKey: ["leads-list"] });
      qc.invalidateQueries({ queryKey: ["leads-total"] });
      qc.invalidateQueries({ queryKey: ["leads-due-count"] });
      qc.invalidateQueries({ queryKey: ["lead-batches"] });
      qc.invalidateQueries({ queryKey: ["leads-left-to-call"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const toggleOne = (id: string) =>
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleAll = (checked: boolean) =>
    setSelected(checked ? new Set(displayList.map((r) => r.lead.id)) : new Set());

  const empty = (totalQ.data ?? 0) === 0;
  const filterFields: FilterField[] = [
    { key: "batch", label: "Batch", icon: Layers, empty: "", options: (batchesQ.data ?? []).map((b) => ({ value: b, label: b })) },
    { key: "stage", label: "Stage", icon: CircleDot, empty: "", options: DEAL_STAGES.map((st) => ({ value: st.value, label: st.label, dot: STAGE_DOT[st.value] })) },
    { key: "called", label: "Called", icon: Phone, empty: "any", options: [{ value: "not_called", label: "Not called", dot: "bg-muted-foreground/50" }, { value: "called", label: "Called", dot: "bg-success" }] },
    { key: "state", label: "State", icon: MapPin, empty: "", options: US_STATES.map((st) => ({ value: st.value, label: st.label })) },
    { key: "hasEmail", label: "Email", icon: Mail, empty: "any", options: [{ value: "yes", label: "Has email", dot: "bg-success" }, { value: "no", label: "No email", dot: "bg-muted-foreground/50" }] },
    { key: "hasOwner", label: "Owner name", icon: User, empty: "any", options: [{ value: "yes", label: "Has owner name", dot: "bg-success" }, { value: "no", label: "No owner name", dot: "bg-muted-foreground/50" }] },
  ];

  const barBtn = "h-8 rounded-lg px-3 text-sm text-background transition-colors hover:bg-background/10 disabled:opacity-50";

  const selectCls =
    "appearance-none bg-card border border-border rounded-md pl-3 pr-7 py-2 text-sm focus:outline-none focus:border-primary";

  return (
    <AppShell>
      <header className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold">Leads</h1>
          <p className="text-xs text-muted-foreground stat-num">
            {totalQ.data == null ? "…" : totalQ.data.toLocaleString("en-US")} leads
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-1.5 bg-primary text-primary-foreground rounded-md px-3 py-2 text-sm font-semibold"
          >
            <FileUp className="size-4" /> Import CSV
          </button>
          <Link
            to="/leads/archived"
            title="Archived leads"
            aria-label="Archived leads"
            className="inline-flex items-center justify-center bg-card border border-border rounded-md size-11 hover:border-primary"
          >
            <Archive className="size-5" />
          </Link>
          <Link
            to="/leads/new"
            className="inline-flex items-center gap-1 bg-card border border-border rounded-md px-3 py-2 text-sm font-semibold hover:border-primary"
          >
            <Plus className="size-4" /> Add
          </Link>
        </div>
      </header>

      <div className="flex gap-6 mb-6 border-b border-border overflow-x-auto no-scrollbar">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`-mb-px whitespace-nowrap border-b-2 py-3 text-sm transition-colors ${
              tab === t.id
                ? "border-primary font-semibold text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {t.id === "analytics" ? (
              <span className="inline-flex items-center gap-1"><BarChart3 className="size-3.5" /> {t.label}</span>
            ) : t.id === "followups" ? (
              <span className="inline-flex items-center gap-1.5">
                {t.label}
                {(dueCountQ.data ?? 0) > 0 && (
                  <span className={`text-xs stat-num font-semibold rounded-md px-1.5 py-0.5 ${tab === t.id ? "bg-secondary text-secondary-foreground" : "bg-destructive/10 text-destructive"}`}>
                    {dueCountQ.data}
                  </span>
                )}
              </span>
            ) : (
              t.label
            )}
          </button>
        ))}
      </div>

      {tab === "analytics" ? (
        <AnalyticsView />
      ) : (
        <>
          <div className="flex flex-wrap items-start gap-2 mb-3">
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search"
                className="w-full bg-card border border-border rounded-lg pl-9 pr-3 py-1.5 text-sm focus:outline-none focus:border-primary"
              />
            </div>
            <div className="flex-1">
              <FilterMenu
                fields={filterFields}
                values={filters as unknown as Record<string, string>}
                onChange={(key, value) => setFilter(key as keyof Filters, value as never)}
                onClear={() => setFilters(NO_FILTERS)}
              />
            </div>
            <MenuSelect
              align="end"
              label={<span><span className="text-muted-foreground">Rows</span> <b className="font-semibold stat-num">{limit}</b></span>}
              options={[25, 50, 100, 200].map((n) => ({ value: String(n), label: `${n} rows` }))}
              value={String(limit)}
              onPick={(v) => setLimit(Number(v))}
              triggerClassName="h-8 rounded-lg border border-border bg-card px-3 text-sm hover:bg-muted"
            />
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mb-3 text-xs text-muted-foreground stat-num">
            <span>Total <b className="text-foreground">{totalQ.data == null ? "…" : totalQ.data.toLocaleString("en-US")}</b></span>
            <span>Showing <b className="text-foreground">{displayList.length.toLocaleString("en-US")}</b></span>
            <span>Selected <b className="text-foreground">{selected.size}</b></span>
          </div>

          {selected.size > 0 && (
            <div className="fixed inset-x-0 bottom-24 z-40 flex justify-center px-4 md:bottom-6 md:left-60 animate-in fade-in slide-in-from-bottom-2 duration-200">
              <div className="flex flex-wrap items-center gap-0.5 rounded-xl bg-foreground p-1.5 text-sm text-background shadow-[0_8px_24px_rgba(20,19,21,0.18)]">
                <span className="pl-2.5 pr-1 font-semibold stat-num">{selected.size} selected</span>
                <button
                  onClick={() => setSelected(new Set())}
                  aria-label="Clear selection"
                  className="inline-flex size-7 items-center justify-center rounded-md text-background/60 transition-colors hover:bg-background/10 hover:text-background"
                >
                  <X className="size-4" />
                </button>
                <span className="mx-1 h-5 w-px bg-background/20" />
                {confirmArchive ? (
                  <span className="inline-flex items-center gap-1 pl-1.5">
                    Archive {selected.size}? You can restore them later
                    <button
                      disabled={bulkUpdate.isPending}
                      onClick={() => {
                        bulkUpdate.mutate({ deleted_at: new Date().toISOString() });
                        setConfirmArchive(false);
                      }}
                      className="ml-1.5 h-8 rounded-lg bg-destructive px-3 font-semibold text-destructive-foreground transition-colors hover:bg-destructive/90"
                    >
                      Archive
                    </button>
                    <button onClick={() => setConfirmArchive(false)} className={barBtn}>
                      Cancel
                    </button>
                  </span>
                ) : (
                  <>
                    <MenuSelect
                      side="top"
                      label="Set stage"
                      title={`Change the stage of ${selected.size} lead${selected.size === 1 ? "" : "s"} to`}
                      options={DEAL_STAGES.map((st) => ({ value: st.value, label: st.label, dot: STAGE_DOT[st.value] }))}
                      onPick={(v) => bulkUpdate.mutate({ deal_stage: v })}
                      disabled={bulkUpdate.isPending}
                      triggerClassName={barBtn}
                    />
                    <MenuSelect
                      side="top"
                      label="Mark"
                      title={`Mark ${selected.size} lead${selected.size === 1 ? "" : "s"} as`}
                      options={[
                        { value: "yes", label: "Called", dot: "bg-success" },
                        { value: "no", label: "Not called", dot: "bg-muted-foreground/50" },
                      ]}
                      onPick={(v) => bulkUpdate.mutate({ called: v === "yes" })}
                      disabled={bulkUpdate.isPending}
                      triggerClassName={barBtn}
                    />
                    <MenuSelect
                      side="top"
                      label="Move to batch"
                      title={`Move ${selected.size} lead${selected.size === 1 ? "" : "s"} to`}
                      options={(batchesQ.data ?? []).map((b) => ({ value: b, label: b }))}
                      search="Find or name a batch"
                      createLabel={(t) => `New batch "${t}"`}
                      onPick={(v) => bulkUpdate.mutate({ batch: v })}
                      disabled={bulkUpdate.isPending}
                      triggerClassName={barBtn}
                    />
                    <span className="mx-1 h-5 w-px bg-background/20" />
                    <button
                      disabled={bulkUpdate.isPending}
                      onClick={() => setConfirmArchive(true)}
                      className="h-8 rounded-lg px-3 text-red-300 transition-colors hover:bg-background/10"
                    >
                      Archive
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          <div className={`hidden md:block bg-card rounded-xl border border-border overflow-hidden ${selected.size > 0 ? "mb-24" : ""}`}>
            {listQ.isLoading ? (
              <div className="p-6 text-sm text-muted-foreground">Loading…</div>
            ) : displayList.length === 0 ? (
              <div className="p-10 text-center text-sm text-muted-foreground">
                {empty ? "No leads yet. Import a CSV above or add one manually." : "Nothing here."}
              </div>
            ) : (
              <LeadsTable
                rows={displayList}
                tab={tab}
                today={today}
                selected={selected}
                onToggle={toggleOne}
                onToggleAll={toggleAll}
                onOpenCall={(l) => nav({ to: "/leads/$id", params: { id: l.id }, search: { logCall: "1" } })}
                onUndoCall={(l) => {
                  if (confirm("Undo this call? This clears its call history and moves it back to All leads.")) {
                    undoCall.mutate(l);
                  }
                }}
                onToggleEmail={(l) =>
                  quickToggle.mutate({
                    id: l.id,
                    patch: {
                      email_sent: !l.email_sent,
                      deal_stage: !l.email_sent && l.deal_stage === "new_lead" ? "contacted" : l.deal_stage,
                    },
                  })
                }
              />
            )}
          </div>

          <div className="md:hidden bg-card rounded-xl border border-border overflow-hidden">
            {listQ.isLoading ? (
              <div className="p-6 text-sm text-muted-foreground">Loading…</div>
            ) : displayList.length === 0 ? (
              <div className="p-10 text-center text-sm text-muted-foreground">
                {empty ? "No leads yet. Import your Notion CRM above or add one manually." : "Nothing here."}
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {displayList.map(({ lead: l, status: callStatus }) => {
                  const fu = l.next_follow_up;
                  let fuBadge: { color: string; label: string } | null = null;
                  if (fu) {
                    if (fu < today) fuBadge = { color: "bg-destructive/20 text-destructive", label: `Overdue · ${fmtDate(fu)}` };
                    else if (fu === today) fuBadge = { color: "bg-warning/25 text-warning", label: "Due today" };
                    else fuBadge = { color: "bg-primary/15 text-primary", label: `Follow up ${fmtDate(fu)}` };
                  }
                  const showFuBadge = fuBadge && (tab === "all" || tab === "followups");
                  return (
                    <li key={l.id}>
                      <div className="flex items-center gap-3 md:gap-2 px-4 py-4 md:px-3 md:py-2.5 hover:bg-accent/30">
                        <Link to="/leads/$id" params={{ id: l.id }} className="min-w-0 flex-1">
                          <div className="flex flex-col gap-1.5">
                            <span className="font-medium truncate">{l.company}</span>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {(() => {
                                const effectiveStage =
                                  l.deal_stage === "contacted" && !l.email_sent && l.called ? "called_only" : l.deal_stage;
                                const label = effectiveStage === "called_only" ? "Called" : (STAGE_LABEL[effectiveStage] ?? effectiveStage);
                                const color = effectiveStage === "called_only" ? "bg-accent text-accent-foreground" : (STAGE_COLOR[effectiveStage] || "");
                                return (
                                  <span className={`text-[11px] font-semibold px-1.5 py-0.5 rounded ${color}`}>{label}</span>
                                );
                              })()}
                              {showFuBadge && fuBadge && (
                                <span className={`text-[11px] font-semibold px-1.5 py-0.5 rounded inline-flex items-center gap-1 ${fuBadge.color}`}>
                                  <CalendarClock className="size-3" /> {fuBadge.label}
                                </span>
                              )}
                              {tab === "all" && callStatus.timezone && (
                                <>
                                  <span
                                    title={
                                      callStatus.source === "address"
                                        ? "Couldn't confirm from the phone number (toll-free or non-US) — using the saved address instead, which may not match where the line actually rings."
                                        : undefined
                                    }
                                    className={`text-[11px] font-semibold px-1.5 py-0.5 rounded inline-flex items-center gap-1 ${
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
                                    className={`text-[11px] font-semibold px-1.5 py-0.5 rounded ${
                                      callStatus.isOpenNow ? "bg-success/10 text-success" : "bg-muted text-muted-foreground"
                                    }`}
                                  >
                                    {callStatus.isOpenNow ? "Open now" : callStatus.statusLabel}
                                  </span>
                                </>
                              )}
                              {tab === "all" && !callStatus.timezone && (
                                <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded inline-flex items-center gap-1 bg-muted/50 text-muted-foreground/60">
                                  <Clock className="size-3" /> Unknown time
                                </span>
                              )}
                            </div>
                          </div>
                        </Link>
                        <div className="flex flex-col md:flex-row gap-3 shrink-0">
                          <button
                            onClick={(e) => {
                              e.preventDefault();
                              if (l.called) {
                                if (confirm("Undo this call? This clears its call history and moves it back to All leads.")) {
                                  undoCall.mutate(l);
                                }
                                return;
                              }
                              nav({ to: "/leads/$id", params: { id: l.id }, search: { logCall: "1" } });
                            }}
                            title={l.called ? "Undo call and move back to All leads" : "Go to lead and log a call"}
                            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 md:px-4 md:py-2 rounded-full border transition-colors select-none ${
                              l.called ? "bg-success/10 border-success/30 text-success" : "bg-muted/70 border-border text-muted-foreground hover:text-foreground hover:bg-muted"
                            }`}
                          >
                            <span className={`size-2 rounded-full shrink-0 ${l.called ? "bg-success" : "bg-muted-foreground/40"}`} /> Called
                          </button>
                          <button
                            onClick={(e) => {
                              e.preventDefault();
                              quickToggle.mutate({
                                id: l.id,
                                patch: {
                                  email_sent: !l.email_sent,
                                  deal_stage: !l.email_sent && l.deal_stage === "new_lead" ? "contacted" : l.deal_stage,
                                },
                              });
                            }}
                            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 md:px-4 md:py-2 rounded-full border transition-colors ${
                              l.email_sent ? "bg-blue-600/10 border-blue-600/30 text-blue-700" : "bg-muted/70 border-border text-muted-foreground hover:text-foreground hover:bg-muted"
                            }`}
                          >
                            <span className={`size-2 rounded-full shrink-0 ${l.email_sent ? "bg-blue-600" : "bg-muted-foreground/40"}`} /> Emailed
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      )}
      <CsvImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={() => {
          qc.invalidateQueries({ queryKey: ["leads-list"] });
          qc.invalidateQueries({ queryKey: ["leads-total"] });
          qc.invalidateQueries({ queryKey: ["lead-batches"] });
          qc.invalidateQueries({ queryKey: ["leads-left-to-call"] });
        }}
      />
    </AppShell>
  );
}

function rangeStart(r: Range): string {
  const d = new Date();
  if (r === "day") return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  if (r === "week") d.setDate(d.getDate() - 6);
  else d.setDate(d.getDate() - 29);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function AnalyticsView() {
  const [range, setRange] = useState<Range>("week");
  const start = rangeStart(range);

  const callsQ = useQuery({
    queryKey: ["analytics-calls", range],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("call_logs")
        .select("id,call_date,result,notes,objection_source")
        .gte("call_date", start)
        .order("call_date", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  const runObjections = useServerFn(analyzeObjections);
  const runCoaching = useServerFn(generateCoaching);

  const coachingM = useMutation({
    mutationFn: async (objections: { label: string; count: number }[]) =>
      runCoaching({ data: { objections, totalCalls: total, transfers, meetings, voicemails } }),
    onError: (e: Error) => toast.error(e.message),
  });

  const objectionsM = useMutation({
    mutationFn: async () => {
      const entries = (callsQ.data ?? []).map((c) =>
        [c.result, c.objection_source, c.notes].filter(Boolean).join(" | ")
      ).filter((e) => e.trim().length > 0);
      return runObjections({ data: { entries } });
    },
    onSuccess: (data) => {
      if (data.objections.length > 0) coachingM.mutate(data.objections);
    },

    onError: (e: Error) => toast.error(e.message),
  });

  const calls = callsQ.data ?? [];
  const total = calls.length;
  const transfers = calls.filter((c) => c.result === "Transferred").length;
  const voicemails = calls.filter((c) => c.result === "Voicemail").length;
  const meetings = calls.filter((c) => c.result === "Meeting Booked").length;

  const agentVoicemails: [string, number][] = [];
  const rangeLabel = range === "day" ? "Today" : range === "week" ? "This week" : "This month";

  return (
    <div className="space-y-6">
      <div className="flex gap-0.5 bg-muted rounded-full px-2 py-1 w-fit mt-8">
        {(["day", "week", "month"] as Range[]).map((r) => (
          <button
            key={r}
            onClick={() => setRange(r)}
            className={`whitespace-nowrap px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
              range === r ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground hover:bg-muted-foreground/10"
            }`}
          >
            {r === "day" ? "Today" : r === "week" ? "This week" : "This month"}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label={`Total calls (${rangeLabel.toLowerCase()})`} value={total} />
        <Stat label="Transfers to DM" value={transfers} accent="primary" />
        <Stat label="Voicemails left" value={voicemails} />
        <Stat label="Meetings booked" value={meetings} accent="success" />
      </div>

      {agentVoicemails.length > 1 && (
        <section className="bg-card border border-border rounded-xl p-5">
          <h3 className="font-semibold text-sm mb-3">Voicemails by agent</h3>
          <ul className="space-y-2">
            {agentVoicemails.map(([agent, count]) => (
              <li key={agent} className="flex items-center gap-3 text-sm">
                <span className="w-32 truncate text-muted-foreground">{agent}</span>
                <div className="flex-1 bg-muted rounded-full h-2">
                  <div className="bg-primary h-2 rounded-full" style={{ width: `${(count / voicemails) * 100}%` }} />
                </div>
                <span className="stat-num font-semibold text-xs w-6 text-right">{count}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="bg-card border border-border rounded-xl p-5">
        <h3 className="font-semibold text-sm mb-3">Call outcomes — {rangeLabel.toLowerCase()}</h3>
        {callsQ.isLoading ? (
          <div className="text-sm text-muted-foreground">Loading…</div>
        ) : total === 0 ? (
          <p className="text-xs text-muted-foreground">No calls logged {rangeLabel.toLowerCase()}.</p>
        ) : (
          <ul className="space-y-3">
            {([
              { label: "No answer", count: calls.filter((c) => c.result === "No Answer").length, key: false },
              { label: "Voicemail left", count: voicemails, key: false },
              { label: "Objection — Gatekeeper", count: calls.filter((c) => c.result === "Objection/Not Interested" && c.objection_source === "gatekeeper").length, key: false },
              { label: "Objection — Decision Maker", count: calls.filter((c) => c.result === "Objection/Not Interested" && c.objection_source === "decision_maker").length, key: false },
              { label: "Transferred to owner", count: transfers, key: false },
              { label: "Meeting booked", count: meetings, key: true },
            ] as { label: string; count: number; key: boolean }[])
              .filter((o) => o.count > 0)
              .map((o) => (
                <li key={o.label} className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-muted-foreground">{o.label}</span>
                    <span className="stat-num text-xs font-semibold">{o.count}</span>
                  </div>
                  <div className="bg-muted rounded-full h-2">
                    <div className={`h-2 rounded-full transition-[width] duration-300 ${o.key ? "bg-primary" : "bg-foreground/30"}`} style={{ width: `${(o.count / total) * 100}%` }} />
                  </div>
                </li>
              ))}
          </ul>
        )}
      </section>

      <section className="bg-card border border-border rounded-xl p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-semibold text-sm inline-flex items-center gap-1.5">
            <Sparkles className="size-4 text-primary" /> Top objections from call notes
          </h3>
          <button
            onClick={() => objectionsM.mutate()}
            disabled={objectionsM.isPending || calls.length === 0}
            className="text-xs bg-primary text-primary-foreground rounded px-2.5 py-1 font-semibold disabled:opacity-40"
          >
            {objectionsM.isPending ? "Analyzing…" : objectionsM.data ? "Re-analyze" : "Analyze"}
          </button>
        </div>
        {!objectionsM.data ? (
          <p className="text-xs text-muted-foreground">
            {total} call{total === 1 ? "" : "s"} {rangeLabel.toLowerCase()} — click Analyze to cluster call patterns with AI.
          </p>
        ) : objectionsM.data.error ? (
          <p className="text-xs text-destructive">{objectionsM.data.error}</p>
        ) : objectionsM.data.objections.length === 0 ? (
          <p className="text-xs text-muted-foreground">No patterns detected — try a wider time range.</p>
        ) : (
          <ul className="space-y-2">
            {objectionsM.data.objections.map((o) => {
              const maxCount = Math.max(...objectionsM.data!.objections.map((x) => x.count));
              return (
                <li key={o.label} className="space-y-1">
                  <div className="flex items-center justify-between text-sm">
                    <span className="truncate">{o.label}</span>
                    <span className="stat-num text-xs font-semibold text-primary ml-2">×{o.count}</span>
                  </div>
                  <div className="bg-muted rounded-full h-1.5">
                    <div className="bg-primary h-1.5 rounded-full" style={{ width: `${(o.count / maxCount) * 100}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {(coachingM.isPending || coachingM.data) && (
        <section className="bg-card border border-border rounded-xl p-5">
          <h3 className="font-semibold text-sm inline-flex items-center gap-1.5 mb-3">
            <Sparkles className="size-4 text-primary" /> AI coach
          </h3>
          {coachingM.isPending ? (
            <p className="text-xs text-muted-foreground">Reading your calls…</p>
          ) : coachingM.data?.error ? (
            <p className="text-xs text-destructive">{coachingM.data.error}</p>
          ) : (
            <div className="space-y-4">
              {coachingM.data!.summary && (
                <p className="text-sm text-muted-foreground leading-relaxed">{coachingM.data!.summary}</p>
              )}
              <div className="space-y-3">
                {coachingM.data!.tips.map((tip, i) => (
                  <div key={i} className="flex gap-3">
                    <span className="mt-0.5 size-5 rounded-full bg-primary/10 text-primary text-[11px] font-bold flex items-center justify-center shrink-0">{i + 1}</span>
                    <p className="text-sm text-foreground/90 leading-relaxed">{tip}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function Stat({ label, value, accent }: { label: string; value: number; accent?: "primary" | "success" }) {
  const color = accent === "primary" ? "text-primary" : accent === "success" ? "text-success" : "text-foreground";
  return (
    <div className="bg-card border border-border rounded-xl p-4">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-2xl font-bold stat-num mt-1 ${color}`}>{value}</div>
    </div>
  );
}
