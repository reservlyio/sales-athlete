import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/AppShell";
import { todayISO, fmtDate } from "@/lib/crm";
import { Flame, Trophy, Phone, UserCheck, ListTodo } from "lucide-react";
import { tbilisiTodayISO, tbilisiWeekStartISO } from "@/lib/tbilisi";
import { countDialsToday, countOwnerConversations } from "@/lib/daily-numbers";

export const Route = createFileRoute("/_authenticated/")({
  head: () => ({ meta: [{ title: "Today · Sales Athlete" }] }),
  component: Dashboard,
});

type CallRow = { call_date: string; result: string };

const OWNER_TALKS_WEEKLY_GOAL = 40;
type Lead = { id: string; company: string; phone: string | null; next_follow_up: string | null };
type Settings = { daily_goal: number; work_days: number[] };

function startOfWeek(d: Date) {
  const x = new Date(d);
  const day = (x.getDay() + 6) % 7; // Mon=0
  x.setDate(x.getDate() - day);
  x.setHours(0, 0, 0, 0);
  return x;
}
function toISO(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function computeStreak(byDay: Map<string, number>, goal: number, workDays: number[]) {
  const isWork = (d: Date) => workDays.includes(d.getDay());
  let streak = 0;
  const cur = new Date();
  // If today is work day and not yet hit, start from yesterday
  const todayCount = byDay.get(toISO(cur)) ?? 0;
  if (isWork(cur) && todayCount < goal) cur.setDate(cur.getDate() - 1);
  while (true) {
    if (!isWork(cur)) {
      cur.setDate(cur.getDate() - 1);
      if (streak > 365) break;
      continue;
    }
    const c = byDay.get(toISO(cur)) ?? 0;
    if (c >= goal) {
      streak++;
      cur.setDate(cur.getDate() - 1);
    } else break;
    if (streak > 365) break;
  }
  return streak;
}

function Dashboard() {
  const today = todayISO();

  const settingsQ = useQuery({
    queryKey: ["settings"],
    queryFn: async (): Promise<Settings> => {
      const { data, error } = await supabase.from("app_settings").select("*").eq("id", 1).single();
      if (error) throw error;
      return data as Settings;
    },
  });
  const goal = settingsQ.data?.daily_goal ?? 50;
  const workDays = settingsQ.data?.work_days ?? [1, 2, 3, 4, 5];

  const callsQ = useQuery({
    queryKey: ["calls-90"],
    queryFn: async (): Promise<CallRow[]> => {
      const from = new Date();
      from.setDate(from.getDate() - 90);
      const { data, error } = await supabase
        .from("call_logs")
        .select("call_date,result")
        .gte("call_date", toISO(from));
      if (error) throw error;
      return data as CallRow[];
    },
  });

  const followupsQ = useQuery({
    queryKey: ["followups-today", today],
    queryFn: async (): Promise<Lead[]> => {
      const { data, error } = await supabase
        .from("leads")
        .select("id,company,phone,next_follow_up")
        .is("deleted_at", null)
        .lte("next_follow_up", today)
        .neq("deal_stage", "client")
        .neq("deal_stage", "lost")
        .order("next_follow_up", { ascending: true })
        .limit(50);
      if (error) throw error;
      return (data ?? []) as Lead[];
    },
  });

  const leftToCallQ = useQuery({
    queryKey: ["leads-left-to-call"],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("leads")
        .select("*", { count: "exact", head: true })
        .is("deleted_at", null)
        .eq("called", false)
        .neq("deal_stage", "lost")
        .neq("deal_stage", "client");
      if (error) throw error;
      return count ?? 0;
    },
  });

  const tbilisiToday = tbilisiTodayISO();
  const weekStart = tbilisiWeekStartISO(tbilisiToday);
  const calls = callsQ.data ?? [];
  const dialsToday = countDialsToday(calls, tbilisiToday);
  const ownerTalks = countOwnerConversations(calls, weekStart, tbilisiToday);
  const ownerPct = Math.min(100, Math.round((ownerTalks / OWNER_TALKS_WEEKLY_GOAL) * 100));

  const stats = useMemo(() => {
    const byDay = new Map<string, number>();
    (callsQ.data ?? []).forEach((r) => byDay.set(r.call_date, (byDay.get(r.call_date) ?? 0) + 1));
    const todayCalls = byDay.get(today) ?? 0;
    const sow = startOfWeek(new Date());
    const lastSow = new Date(sow);
    lastSow.setDate(lastSow.getDate() - 7);
    let thisWeek = 0,
      lastWeek = 0;
    byDay.forEach((c, d) => {
      const dd = new Date(d + "T00:00:00");
      if (dd >= sow) thisWeek += c;
      else if (dd >= lastSow && dd < sow) lastWeek += c;
    });
    const streak = computeStreak(byDay, goal, workDays);
    return { todayCalls, thisWeek, lastWeek, streak };
  }, [callsQ.data, goal, workDays, today]);

  const pct = Math.min(100, Math.round((dialsToday / goal) * 100));
  const diff = stats.thisWeek - stats.lastWeek;
  const newRecord = stats.thisWeek > stats.lastWeek && stats.thisWeek > 0;

  const fmt = (n: number) => n.toLocaleString("en-US");
  const ticks = Math.min(goal, 200);
  const filled = Math.min(ticks, Math.round((dialsToday / Math.max(goal, 1)) * ticks));

  return (
    <AppShell>
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">
            {new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}
          </p>
          <h1 className="mt-1 text-3xl md:text-4xl font-bold">Today</h1>
        </div>
        <Link
          to="/leads"
          className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground transition-[transform,background-color] duration-150 hover:bg-primary/90 active:scale-[0.97]"
        >
          <Phone className="size-4" /> Start calling
        </Link>
      </header>

      {/* The one moment: today's dials as a call sheet of {goal} marks */}
      <section className="mb-4 rounded-2xl border border-border bg-card p-6 md:p-8">
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>Calls today</span>
          <Link to="/settings" className="hover:text-foreground transition-colors">
            Goal {fmt(goal)}
          </Link>
        </div>
        <div className="mt-4 flex items-baseline gap-2">
          <span className="stat-num text-6xl md:text-7xl font-bold text-primary">{fmt(dialsToday)}</span>
          <span className="stat-num text-2xl text-muted-foreground">of {fmt(goal)}</span>
          <span className="ml-auto stat-num text-sm text-muted-foreground">{pct}%</span>
        </div>
        <div
          className="mt-6 grid gap-1"
          style={{ gridTemplateColumns: `repeat(${Math.min(ticks, 50)}, minmax(0, 1fr))` }}
          role="progressbar"
          aria-valuenow={dialsToday}
          aria-valuemax={goal}
          aria-label="Calls today"
        >
          {Array.from({ length: ticks }, (_, i) => (
            <span key={i} className={`h-4 rounded-[2px] ${i < filled ? "bg-primary" : "bg-muted"}`} />
          ))}
        </div>
        {dialsToday >= goal && <p className="mt-4 text-sm font-semibold text-success">Goal reached. The streak continues.</p>}
      </section>

      {/* Compact numbers */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat icon={UserCheck} label="Owner conversations" value={fmt(ownerTalks)} meta={`of ${OWNER_TALKS_WEEKLY_GOAL} this week`}>
          <div className="progress-track mt-4 !h-1.5">
            <div className="h-full rounded-full bg-foreground/70" style={{ width: `${ownerPct}%` }} />
          </div>
        </Stat>
        <Stat icon={ListTodo} label="Left to call" value={leftToCallQ.data == null ? "…" : fmt(leftToCallQ.data)}>
          <Link to="/leads" className="mt-1 inline-block text-sm text-muted-foreground hover:text-foreground transition-colors">
            Open leads →
          </Link>
        </Stat>
        <Stat icon={Flame} label="Streak" value={fmt(stats.streak)} meta={stats.streak === 1 ? "day at goal" : "days at goal"} />
        <Stat
          icon={Trophy}
          label="Calls this week"
          value={fmt(stats.thisWeek)}
          meta={
            diff === 0
              ? `Same as last week (${fmt(stats.lastWeek)})`
              : `${diff > 0 ? "+" : "−"}${fmt(Math.abs(diff))} vs last week${newRecord ? " · best so far" : ""}`
          }
          metaTone={diff > 0 ? "text-success" : diff < 0 ? "text-destructive" : undefined}
        />
      </div>
    </AppShell>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
  meta,
  metaTone,
  children,
}: {
  icon: typeof Flame;
  label: string;
  value: string;
  meta?: string;
  metaTone?: string;
  children?: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-border bg-card p-5">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Icon className="size-4" /> {label}
      </div>
      <div className="mt-3 stat-num text-3xl font-bold">{value}</div>
      {meta && <p className={`mt-1 text-sm stat-num ${metaTone ?? "text-muted-foreground"}`}>{meta}</p>}
      {children}
    </section>
  );
}
