import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { Home, Users, Phone, Settings as SettingsIcon, LogOut } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

const links = [
  { to: "/", label: "Today", icon: Home },
  { to: "/leads", label: "Leads", icon: Users },
  { to: "/calls", label: "Calls", icon: Phone },
  { to: "/settings", label: "Settings", icon: SettingsIcon },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  async function handleSignOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }
  return (
    <div className="min-h-screen pb-20 md:pb-0 md:pl-60">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex fixed left-0 top-0 bottom-0 w-60 border-r border-border bg-[hsl(260_18%_98%)] flex-col p-4">
        <div className="mb-8 flex items-center gap-2 px-2">
          <span className="inline-flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Phone className="size-4" />
          </span>
          <span className="text-base font-bold">Sales Athlete</span>
        </div>
        <nav className="flex flex-col gap-0.5">
          {links.map((l) => {
            const active = l.to === "/" ? pathname === "/" : pathname.startsWith(l.to);
            const Icon = l.icon;
            return (
              <Link
                key={l.to}
                to={l.to}
                className={`flex h-9 items-center gap-2.5 px-3 rounded-lg text-sm transition-colors ${
                  active ? "bg-secondary text-secondary-foreground font-semibold" : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                <Icon className="size-4" />
                {l.label}
              </Link>
            );
          })}
        </nav>
        <button
          onClick={handleSignOut}
          className="mt-auto flex h-9 items-center gap-2.5 px-3 rounded-lg text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <LogOut className="size-4" />
          Sign out
        </button>
      </aside>

      {/* Mobile bottom nav */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 flex justify-center px-5 pb-6">
        <div className="w-fit mx-auto bg-card border border-border rounded-full flex items-center gap-3 px-4 py-1.5">
          {links.map((l) => {
            const active = l.to === "/" ? pathname === "/" : pathname.startsWith(l.to);
            const Icon = l.icon;
            return (
              <Link key={l.to} to={l.to} className="flex flex-col items-center justify-center">
                <span
                  className={`inline-flex flex-col items-center gap-0.5 rounded-full px-5 py-2 text-[11px] font-medium transition-colors ${
                    active ? "bg-secondary text-secondary-foreground" : "text-muted-foreground"
                  }`}
                >
                  <Icon className="size-5" />
                  {l.label}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>

      <main className="px-4 md:px-8 py-5 md:py-8 max-w-[1440px] mx-auto">{children}</main>
    </div>
  );
}
