import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  BarChart3,
  Bell,
  Download,
  FolderKanban,
  LayoutDashboard,
  ListOrdered,
  Moon,
  PiggyBank,
  Plus,
  ReceiptText,
  RefreshCw,
  Sun,
  UserCircle2,
  Wallet,
  WifiOff,
  X,
} from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { useAppData } from "@/features/data/AppDataContext";
import { useTheme } from "@/app/ThemeProvider";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const SPLITWISE_NAV = [
  { to: "/", label: "Dashboard", Icon: LayoutDashboard },
  { to: "/groups", label: "Groups", Icon: FolderKanban },
  { to: "/activity", label: "Activity", Icon: Bell },
  { to: "/reports", label: "Reports", Icon: BarChart3 },
  { to: "/profile", label: "Profile", Icon: UserCircle2 },
];

const FINANCE_NAV = [
  { to: "/finance", label: "Overview", Icon: Wallet },
  { to: "/finance/transactions", label: "Transactions", Icon: ListOrdered },
  { to: "/finance/budgets", label: "Budgets", Icon: PiggyBank },
  { to: "/finance/reports", label: "Reports", Icon: BarChart3 },
];

export function AppShell({
  onOpenAddExpense,
  onOpenAddPersonalExpense,
}: {
  onOpenAddExpense: () => void;
  onOpenAddPersonalExpense: () => void;
}) {
  const { profile } = useAuth();
  const { isOnline, pendingMutations, unreadCount, syncNow, dismissFailedMutation } = useAppData();
  const { resolvedTheme, setTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();

  const isFinanceMode = location.pathname.startsWith("/finance");
  const isGroupDetailRoute = /^\/groups\/[^/]+$/.test(location.pathname);

  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const handleInstall = async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    await installEvent.userChoice;
    setInstallEvent(null);
  };

  const navItems = isFinanceMode ? FINANCE_NAV : SPLITWISE_NAV;
  const handlePrimaryAdd = isFinanceMode ? onOpenAddPersonalExpense : onOpenAddExpense;

  return (
    <div className="flex min-h-screen bg-background">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r bg-card/60 p-4 md:flex">
        <div className="flex items-center justify-between px-2 py-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-teal-400 ring-1 ring-teal-500/30">
              <span className="text-base font-bold">₹</span>
            </div>
            <div>
              <p className="text-sm font-bold tracking-tight">ExpenseManager</p>
              <p className="text-[11px] text-muted-foreground">
                {isFinanceMode ? "My Finance" : "Splitwise"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
            aria-label="Toggle theme"
          >
            {resolvedTheme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>

        {/* Module Switcher */}
        <div className="mt-3 grid grid-cols-2 gap-1 rounded-xl border bg-background p-1">
          <button
            type="button"
            onClick={() => navigate("/groups")}
            className={cn(
              "rounded-lg px-2 py-1.5 text-xs font-semibold transition",
              !isFinanceMode
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            Splitwise
          </button>
          <button
            type="button"
            onClick={() => navigate("/finance")}
            className={cn(
              "rounded-lg px-2 py-1.5 text-xs font-semibold transition",
              isFinanceMode
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            My Finance
          </button>
        </div>

        <div className="mt-4">
          <Button onClick={handlePrimaryAdd} className="w-full justify-center shadow-sm">
            <Plus className="h-4 w-4" />
            {isFinanceMode ? "Add Personal Expense" : "Add Group Expense"}
          </Button>
        </div>

        <nav className="mt-6 flex-1 space-y-1">
          {navItems.map(({ to, label, Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/" || to === "/finance"}
              className={({ isActive }) =>
                cn(
                  "flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition",
                  isActive
                    ? "bg-primary/12 text-primary"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground",
                )
              }
            >
              <span className="flex items-center gap-3">
                <Icon className="h-4 w-4" />
                {label}
              </span>
              {!isFinanceMode && label === "Activity" && unreadCount > 0 && (
                <Badge className="px-1.5 py-0 text-[10px]">{unreadCount}</Badge>
              )}
            </NavLink>
          ))}
        </nav>

        {installEvent && (
          <Button variant="outline" size="sm" className="mb-3 w-full" onClick={handleInstall}>
            <Download className="h-4 w-4" />
            Install App (PWA)
          </Button>
        )}

        <div className="flex items-center gap-2.5 rounded-xl border bg-background p-2.5">
          <Avatar name={profile?.full_name ?? "User"} size="sm" />
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold">{profile?.full_name ?? "Member"}</p>
            <p className="truncate text-[11px] text-muted-foreground">{profile?.email}</p>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 md:pb-0">
        {/* Mobile Top Bar (hidden on GroupDetail so hero banner sits flush) */}
        {!isGroupDetailRoute && (
          <header className="sticky top-0 z-30 flex items-center justify-between border-b bg-card/90 px-3 py-2.5 backdrop-blur md:hidden">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-teal-400">
                <span className="text-sm font-bold">₹</span>
              </div>
              <div className="flex items-center rounded-lg border bg-background p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => navigate("/groups")}
                  className={cn(
                    "rounded-md px-2 py-1 transition",
                    !isFinanceMode
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  Splitwise
                </button>
                <button
                  type="button"
                  onClick={() => navigate("/finance")}
                  className={cn(
                    "rounded-md px-2 py-1 transition",
                    isFinanceMode
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  My Finance
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1">
              {installEvent && (
                <Button variant="outline" size="sm" onClick={handleInstall}>
                  <Download className="h-3.5 w-3.5" />
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
                aria-label="Toggle theme"
              >
                {resolvedTheme === "dark" ? (
                  <Sun className="h-4 w-4" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </Button>
              <NavLink to="/profile" aria-label="Profile">
                <Avatar name={profile?.full_name ?? "User"} size="sm" />
              </NavLink>
            </div>
          </header>
        )}

        {/* Offline / Sync Queue Banner */}
        {(!isOnline || pendingMutations.length > 0) && (
          <div className="border-b bg-amber-500/10 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <WifiOff className="h-4 w-4 shrink-0" />
                <span>
                  {!isOnline
                    ? "You are offline. Cached data is shown and new expenses/settlements will queue safely without duplicates."
                    : `${pendingMutations.length} offline ${
                        pendingMutations.length === 1 ? "item" : "items"
                      } waiting to sync.`}
                </span>
              </div>
              {isOnline && pendingMutations.length > 0 && (
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="outline" onClick={syncNow}>
                    <RefreshCw className="h-3.5 w-3.5" />
                    Sync Now
                  </Button>
                  {pendingMutations
                    .filter((m) => m.status === "failed")
                    .map((m) => (
                      <button
                        key={m.client_request_id}
                        type="button"
                        onClick={() => dismissFailedMutation(m.client_request_id)}
                        className="inline-flex items-center gap-1 rounded bg-destructive/15 px-2 py-1 text-[11px] text-destructive"
                        title={m.last_error ?? "Dismiss failed item"}
                      >
                        Failed ({m.last_error?.slice(0, 28)}) <X className="h-3 w-3" />
                      </button>
                    ))}
                </div>
              )}
            </div>
          </div>
        )}

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
          <Outlet />
        </main>
      </div>

      {/* Mobile Floating Add Expense Pill */}
      {!isGroupDetailRoute && (
        <button
          type="button"
          onClick={handlePrimaryAdd}
          className="fixed bottom-20 right-4 z-30 flex items-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-xl transition hover:brightness-110 active:scale-95 md:hidden"
          aria-label="Add expense"
        >
          <ReceiptText className="h-4 w-4" />
          {isFinanceMode ? "Add personal" : "Add expense"}
        </button>
      )}

      {/* Mobile Bottom Navigation */}
      {isFinanceMode ? (
        <nav className="fixed bottom-0 left-0 right-0 z-40 flex items-center justify-around border-t bg-card/95 px-2 py-2 backdrop-blur md:hidden">
          {FINANCE_NAV.map(({ to, label, Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/finance"}
              className={({ isActive }) =>
                cn(
                  "flex flex-col items-center gap-0.5 rounded-lg px-3 py-1 text-[11px] font-medium",
                  isActive ? "text-primary" : "text-muted-foreground",
                )
              }
            >
              <Icon className="h-5 w-5" />
              {label}
            </NavLink>
          ))}
        </nav>
      ) : (
        <nav className="fixed bottom-0 left-0 right-0 z-40 flex items-center justify-around border-t bg-card/95 px-2 py-2 backdrop-blur md:hidden">
          <NavLink
            to="/groups"
            className={({ isActive }) =>
              cn(
                "flex flex-col items-center gap-0.5 rounded-lg px-3 py-1 text-[11px] font-medium",
                isActive ? "text-primary" : "text-muted-foreground",
              )
            }
          >
            <FolderKanban className="h-5 w-5" />
            Groups
          </NavLink>

          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              cn(
                "flex flex-col items-center gap-0.5 rounded-lg px-3 py-1 text-[11px] font-medium",
                isActive ? "text-primary" : "text-muted-foreground",
              )
            }
          >
            <LayoutDashboard className="h-5 w-5" />
            Overview
          </NavLink>

          <NavLink
            to="/activity"
            className={({ isActive }) =>
              cn(
                "relative flex flex-col items-center gap-0.5 rounded-lg px-3 py-1 text-[11px] font-medium",
                isActive ? "text-primary" : "text-muted-foreground",
              )
            }
          >
            <Bell className="h-5 w-5" />
            Activity
            {unreadCount > 0 && (
              <span className="absolute right-2.5 top-0.5 h-2 w-2 rounded-full bg-[hsl(var(--debit))]" />
            )}
          </NavLink>

          <NavLink
            to="/profile"
            className={({ isActive }) =>
              cn(
                "flex flex-col items-center gap-0.5 rounded-lg px-3 py-1 text-[11px] font-medium",
                isActive ? "text-primary" : "text-muted-foreground",
              )
            }
          >
            <Avatar name={profile?.full_name ?? "User"} size="sm" className="h-5 w-5 text-[9px]" />
            Account
          </NavLink>
        </nav>
      )}
    </div>
  );
}
