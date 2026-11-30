import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDownLeft,
  ArrowUpRight,
  FolderKanban,
  Plus,
  Receipt,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { useAppData } from "@/features/data/AppDataContext";
import {
  computeCategoryBreakdown,
  computeIndividualContributions,
  computeMonthlySpending,
} from "@/lib/analytics/metrics";
import { formatPaise } from "@/lib/finance/money";
import { formatDateTimeIST } from "@/lib/timezone";
import type { Expense } from "@/types/domain";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AddEditExpenseDialog } from "@/components/expenses/AddEditExpenseDialog";
import { ExpenseDetailDialog } from "@/components/expenses/ExpenseDetailDialog";
import { CreateEditGroupDialog } from "@/components/groups/CreateEditGroupDialog";
import { GroupIcon } from "@/components/groups/GroupIcon";

export function DashboardPage({ onOpenAddExpense }: { onOpenAddExpense: () => void }) {
  const { user, profile } = useAuth();
  const {
    groups,
    expenses,
    settlements,
    activityLogs,
    profilesById,
    balancesByGroup,
    personalSummary,
  } = useAppData();

  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [viewingExpense, setViewingExpense] = useState<Expense | null>(null);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [editOpen, setEditOpen] = useState(false);

  const activeGroups = useMemo(() => groups.filter((g) => !g.is_archived), [groups]);
  const groupsById = useMemo(
    () => Object.fromEntries(groups.map((g) => [g.id, g])),
    [groups],
  );

  const totalGroupSpendingPaise = useMemo(
    () => expenses.reduce((sum, e) => sum + e.amount_paise, 0),
    [expenses],
  );

  const monthlyData = useMemo(() => computeMonthlySpending(expenses).slice(-6), [expenses]);
  const maxMonthlyPaise = useMemo(
    () => Math.max(1, ...monthlyData.map((m) => m.totalPaise)),
    [monthlyData],
  );

  const categoryData = useMemo(() => computeCategoryBreakdown(expenses).slice(0, 5), [expenses]);
  const contributions = useMemo(
    () => computeIndividualContributions(expenses, profilesById).slice(0, 6),
    [expenses, profilesById],
  );

  const recentExpenses = useMemo(() => expenses.slice(0, 6), [expenses]);
  const recentSettlements = useMemo(
    () => settlements.filter((s) => s.status === "completed").slice(0, 4),
    [settlements],
  );

  return (
    <div className="space-y-6">
      {/* Greeting + Primary Daily Action */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Hi, {profile?.full_name?.split(" ")[0] ?? "Friend"}
          </h1>
          <p className="text-sm text-muted-foreground">
            Your real-time INR balance and shared group activity across {activeGroups.length} active{" "}
            {activeGroups.length === 1 ? "group" : "groups"}.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => setCreateGroupOpen(true)}>
            New Group
          </Button>
          <Button onClick={onOpenAddExpense} className="shadow-sm">
            <Plus className="h-4 w-4" />
            Add Expense
          </Button>
        </div>
      </div>

      {/* Personal Summary KPI Grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="border-primary/25 bg-gradient-to-br from-card to-primary/5">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Net Balance</span>
              <Wallet className="h-4 w-4 text-primary" />
            </div>
            <p
              className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
                personalSummary.netBalancePaise > 0
                  ? "text-emerald-600 dark:text-emerald-400"
                  : personalSummary.netBalancePaise < 0
                    ? "text-rose-600 dark:text-rose-400"
                    : ""
              }`}
            >
              {formatPaise(personalSummary.netBalancePaise, { showSign: true })}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {personalSummary.netBalancePaise > 0
                ? "Overall owed to you"
                : personalSummary.netBalancePaise < 0
                  ? "Overall you owe"
                  : "All settled up"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Owed to You</span>
              <ArrowDownLeft className="h-4 w-4 text-emerald-500" />
            </div>
            <p className="mt-2 font-mono text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
              {formatPaise(personalSummary.owedToYouPaise)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Receivable across groups</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>You Owe</span>
              <ArrowUpRight className="h-4 w-4 text-rose-500" />
            </div>
            <p className="mt-2 font-mono text-xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
              {formatPaise(personalSummary.youOwePaise)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Payable across groups</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Total Paid</span>
              <Receipt className="h-4 w-4 text-muted-foreground" />
            </div>
            <p className="mt-2 font-mono text-xl font-bold tabular-nums">
              {formatPaise(personalSummary.totalPaidPaise)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Out-of-pocket expenses</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Your Total Share</span>
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
            </div>
            <p className="mt-2 font-mono text-xl font-bold tabular-nums">
              {formatPaise(personalSummary.totalSharePaise)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Your split consumption</p>
          </CardContent>
        </Card>
      </div>

      {/* Group Summary + Analytics */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Monthly Spending Trend</CardTitle>
              <CardDescription>
                Group spending over the last 6 active months ({formatPaise(totalGroupSpendingPaise)} total)
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {monthlyData.length === 0 ? (
              <div className="flex h-44 items-center justify-center text-sm text-muted-foreground">
                Add expenses to see monthly spending trends.
              </div>
            ) : (
              <div className="flex h-48 items-end gap-3 pt-4">
                {monthlyData.map((m) => {
                  const pct = Math.max(8, Math.round((m.totalPaise / maxMonthlyPaise) * 100));
                  return (
                    <div key={m.monthKey} className="flex flex-1 flex-col items-center gap-2">
                      <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                        {formatPaise(m.totalPaise, { omitZeroDecimals: true })}
                      </span>
                      <div className="flex h-28 w-full items-end justify-center">
                        <div
                          className="w-full max-w-[44px] rounded-t-lg bg-primary/85 transition-all hover:bg-primary"
                          style={{ height: `${pct}%` }}
                          title={`${m.label}: ${formatPaise(m.totalPaise)} (${m.count} expenses)`}
                        />
                      </div>
                      <span className="text-xs font-medium text-muted-foreground">{m.label}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Top Categories</CardTitle>
            <CardDescription>Where your groups spend the most</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {categoryData.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                No category data yet.
              </p>
            ) : (
              categoryData.map((cat) => (
                <div key={cat.category} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium">{cat.category}</span>
                    <span className="font-mono text-muted-foreground tabular-nums">
                      {formatPaise(cat.totalPaise)} ({cat.percentage}%)
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${Math.min(100, cat.percentage)}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Group Summary + Recent Transactions */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Active Groups */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <FolderKanban className="h-4 w-4 text-primary" />
                Active Groups ({activeGroups.length})
              </CardTitle>
              <CardDescription>Quick balance overview</CardDescription>
            </div>
            <Link to="/groups" className="text-xs font-medium text-primary hover:underline">
              View all
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {activeGroups.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No groups yet. Create one to begin!
              </p>
            ) : (
              activeGroups.slice(0, 5).map((g) => {
                const myBal =
                  (balancesByGroup[g.id] ?? []).find((b) => b.userId === user?.id)
                    ?.netBalancePaise ?? 0;
                return (
                  <Link
                    key={g.id}
                    to={`/groups/${g.id}`}
                    className="flex items-center justify-between rounded-xl border px-3 py-2.5 transition hover:border-primary/40 hover:bg-accent/40"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <GroupIcon icon={g.icon} className="h-4 w-4" />
                      </div>
                      <span className="truncate text-sm font-medium">{g.name}</span>
                    </div>
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums ${
                        myBal > 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : myBal < 0
                            ? "text-rose-600 dark:text-rose-400"
                            : "text-muted-foreground"
                      }`}
                    >
                      {myBal === 0 ? "Settled" : formatPaise(myBal, { showSign: true })}
                    </span>
                  </Link>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* Latest Expenses */}
        <Card>
          <CardHeader>
            <CardTitle>Recent Expenses</CardTitle>
            <CardDescription>Latest bills added across your groups</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {recentExpenses.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No expenses recorded yet.
              </p>
            ) : (
              recentExpenses.map((exp) => {
                const payer = profilesById[exp.paid_by]?.full_name ?? "Member";
                const addedBy = profilesById[exp.created_by]?.full_name ?? "Member";
                const groupName = groupsById[exp.group_id]?.name ?? "Group";
                return (
                  <button
                    key={exp.id}
                    type="button"
                    onClick={() => setViewingExpense(exp)}
                    className="flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition hover:border-primary/40 hover:bg-accent/30"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{exp.title}</p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {groupName} · Paid by {payer} · Added by {addedBy}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-xs font-semibold tabular-nums">
                      {formatPaise(exp.amount_paise)}
                    </span>
                  </button>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* Individual Contributions & Recent Settlements */}
        <Card>
          <CardHeader>
            <CardTitle>Settlements & Contributions</CardTitle>
            <CardDescription>Recent repayments and member spend</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Latest Settlements
              </p>
              {recentSettlements.length === 0 ? (
                <p className="text-xs text-muted-foreground">No completed settlements yet.</p>
              ) : (
                recentSettlements.map((st) => (
                  <div
                    key={st.id}
                    className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-xs"
                  >
                    <span className="truncate">
                      <strong>{profilesById[st.from_user_id]?.full_name ?? "Member"}</strong> →{" "}
                      <strong>{profilesById[st.to_user_id]?.full_name ?? "Member"}</strong>
                    </span>
                    <Badge variant="credit" className="font-mono tabular-nums">
                      {formatPaise(st.amount_paise)}
                    </Badge>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-2 border-t pt-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Individual Contributions
              </p>
              {contributions.length === 0 ? (
                <p className="text-xs text-muted-foreground">No contributions yet.</p>
              ) : (
                contributions.map((c) => (
                  <div key={c.userId} className="flex items-center justify-between text-xs">
                    <span className="truncate font-medium">{c.name}</span>
                    <span className="font-mono text-muted-foreground tabular-nums">
                      Paid {formatPaise(c.paidPaise, { omitZeroDecimals: true })}
                    </span>
                  </div>
                ))
              )}
            </div>

            {activityLogs.length > 0 && (
              <div className="border-t pt-2 text-[11px] text-muted-foreground">
                Latest activity: {formatDateTimeIST(activityLogs[0].created_at)} IST
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <CreateEditGroupDialog open={createGroupOpen} onOpenChange={setCreateGroupOpen} />
      <ExpenseDetailDialog
        expense={viewingExpense}
        open={Boolean(viewingExpense)}
        onOpenChange={(v) => {
          if (!v) setViewingExpense(null);
        }}
        onEdit={(exp) => {
          setEditingExpense(exp);
          setEditOpen(true);
        }}
      />
      <AddEditExpenseDialog
        open={editOpen}
        onOpenChange={(v) => {
          setEditOpen(v);
          if (!v) setEditingExpense(null);
        }}
        existingExpense={editingExpense}
      />
    </div>
  );
}
