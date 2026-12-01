import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Link2,
  PiggyBank,
  Plus,
  Settings2,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { useAppData } from "@/features/data/AppDataContext";
import { usePersonalFinance } from "@/features/finance/PersonalFinanceContext";
import { formatPaise, paiseToInputString, parseRupeesToPaise } from "@/lib/finance/money";
import {
  addMonthsToMonthKey,
  computeFinancePeriodSeries,
  formatMonthKeyTitle,
  mapGroupCategoryToPersonal,
} from "@/lib/finance/personalFinance";
import { formatDateTimeIST, getMonthKeyIST } from "@/lib/timezone";
import { AddIncomeDialog } from "@/components/finance/AddIncomeDialog";
import { AddPersonalExpenseDialog } from "@/components/finance/AddPersonalExpenseDialog";
import { LinkGroupsDialog } from "@/components/finance/LinkGroupsDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";

export function MyFinanceDashboardPage() {
  const { groups } = useAppData();
  const {
    selectedMonthKey,
    setSelectedMonthKey,
    selectedGroupFilterId,
    setSelectedGroupFilterId,
    financialProfile,
    incomes,
    personalExpenses,
    linkedGroupIds,
    syncedGroupTransactions,
    monthlyMetrics,
    budgetUtilizations,
    updateFinancialProfile,
    processDueRecurringTransactions,
    recurringTransactions,
  } = usePersonalFinance();
  const { toast } = useToast();

  const [addExpenseOpen, setAddExpenseOpen] = useState(false);
  const [addIncomeOpen, setAddIncomeOpen] = useState(false);
  const [linkGroupsOpen, setLinkGroupsOpen] = useState(false);
  const [openingDialogOpen, setOpeningDialogOpen] = useState(false);

  const [openingInput, setOpeningInput] = useState("0");
  const [openingMonthInput, setOpeningMonthInput] = useState(selectedMonthKey);
  const [carryForwardInput, setCarryForwardInput] = useState(true);

  const groupsById = useMemo(
    () => Object.fromEntries(groups.map((g) => [g.id, g])),
    [groups],
  );

  const linkedGroupsList = useMemo(
    () => groups.filter((g) => linkedGroupIds.has(g.id)),
    [groups, linkedGroupIds],
  );

  const budgetAlerts = useMemo(
    () => budgetUtilizations.filter((b) => b.status !== "ok"),
    [budgetUtilizations],
  );

  const monthlySeries = useMemo(
    () =>
      computeFinancePeriodSeries({
        granularity: "monthly",
        incomes,
        personalExpenses,
        syncedGroupTransactions,
        linkedGroupIds,
      }).slice(-6),
    [incomes, personalExpenses, syncedGroupTransactions, linkedGroupIds],
  );

  const maxTrendPaise = useMemo(
    () =>
      Math.max(
        1,
        ...monthlySeries.map((m) =>
          Math.max(m.incomePaise, m.personalPaise + m.groupSharePaise),
        ),
      ),
    [monthlySeries],
  );

  // Category-wise breakdown for selected month (personal + linked group shares)
  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, { personalPaise: number; groupPaise: number }>();

    for (const pe of personalExpenses) {
      if (pe.deleted_at || getMonthKeyIST(pe.expense_date) !== selectedMonthKey) continue;
      const entry = map.get(pe.category) ?? { personalPaise: 0, groupPaise: 0 };
      entry.personalPaise += pe.amount_paise;
      map.set(pe.category, entry);
    }

    for (const s of syncedGroupTransactions) {
      if (
        s.is_deleted ||
        s.source_type !== "expense" ||
        !linkedGroupIds.has(s.group_id) ||
        getMonthKeyIST(s.transaction_date) !== selectedMonthKey
      ) {
        continue;
      }
      if (selectedGroupFilterId !== "all" && s.group_id !== selectedGroupFilterId) continue;
      const cat = mapGroupCategoryToPersonal(s.category);
      const entry = map.get(cat) ?? { personalPaise: 0, groupPaise: 0 };
      entry.groupPaise += s.user_share_paise;
      map.set(cat, entry);
    }

    return Array.from(map.entries())
      .map(([category, v]) => ({
        category,
        personalPaise: v.personalPaise,
        groupPaise: v.groupPaise,
        totalPaise: v.personalPaise + v.groupPaise,
      }))
      .sort((a, b) => b.totalPaise - a.totalPaise)
      .slice(0, 6);
  }, [
    personalExpenses,
    syncedGroupTransactions,
    linkedGroupIds,
    selectedMonthKey,
    selectedGroupFilterId,
  ]);

  // Unified recent transactions feed (Personal + Income + Synced Group, zero duplication)
  const recentFeed = useMemo(() => {
    type FeedItem = {
      id: string;
      kind: "personal" | "income" | "group";
      title: string;
      subtitle: string;
      date: string;
      amountPaise: number;
      groupName?: string;
    };

    const items: FeedItem[] = [];

    for (const pe of personalExpenses) {
      if (pe.deleted_at) continue;
      items.push({
        id: `pe-${pe.id}`,
        kind: "personal",
        title: pe.description,
        subtitle: `${pe.category} · ${pe.payment_method}`,
        date: pe.expense_date,
        amountPaise: -pe.amount_paise,
      });
    }

    for (const inc of incomes) {
      items.push({
        id: `inc-${inc.id}`,
        kind: "income",
        title: inc.description || inc.source,
        subtitle: inc.source,
        date: inc.credit_date,
        amountPaise: inc.amount_paise,
      });
    }

    for (const s of syncedGroupTransactions) {
      if (s.is_deleted || !linkedGroupIds.has(s.group_id)) continue;
      if (selectedGroupFilterId !== "all" && s.group_id !== selectedGroupFilterId) continue;
      items.push({
        id: `grp-${s.id}`,
        kind: "group",
        title: s.title,
        subtitle:
          s.source_type === "settlement"
            ? `Settlement (${s.settlement_direction})`
            : `Your share ${formatPaise(s.user_share_paise)} · Total ${formatPaise(s.total_amount_paise)}`,
        date: s.transaction_date,
        amountPaise:
          s.source_type === "settlement"
            ? s.settlement_direction === "received"
              ? s.total_amount_paise
              : -s.total_amount_paise
            : -s.user_share_paise,
        groupName: groupsById[s.group_id]?.name ?? "Group",
      });
    }

    return items
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 10);
  }, [
    personalExpenses,
    incomes,
    syncedGroupTransactions,
    linkedGroupIds,
    selectedGroupFilterId,
    groupsById,
  ]);

  const handleOpenBalanceEdit = () => {
    setOpeningInput(
      financialProfile ? paiseToInputString(financialProfile.opening_balance_paise) : "0.00",
    );
    setOpeningMonthInput(financialProfile?.opening_balance_month ?? selectedMonthKey);
    setCarryForwardInput(financialProfile?.carry_forward_enabled ?? true);
    setOpeningDialogOpen(true);
  };

  const handleSaveOpeningBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const paise = openingInput.trim().startsWith("-")
        ? -parseRupeesToPaise(openingInput.trim().slice(1))
        : parseRupeesToPaise(openingInput || "0");
      await updateFinancialProfile({
        openingBalancePaise: paise,
        openingBalanceMonth: openingMonthInput,
        carryForwardEnabled: carryForwardInput,
      });
      toast({ title: "Opening balance updated", variant: "success" });
      setOpeningDialogOpen(false);
    } catch (err) {
      toast({
        title: "Update failed",
        description: err instanceof Error ? err.message : "Error",
        variant: "error",
      });
    }
  };

  const dueRecurringCount = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return recurringTransactions.filter((r) => r.is_active && r.next_run_date <= today).length;
  }, [recurringTransactions]);

  const handleProcessRecurring = async () => {
    const count = await processDueRecurringTransactions();
    toast({
      title: count > 0 ? `Posted ${count} recurring transaction(s)` : "No due recurring items",
      variant: count > 0 ? "success" : "default",
    });
  };

  return (
    <div className="space-y-6 pb-20 md:pb-6">
      {/* Header & Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">My Finance</h1>
            <Badge variant="secondary">Private Ledger</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Personal income, daily expenses, budgets, and synced Splitwise group shares.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setLinkGroupsOpen(true)}>
            <Link2 className="h-4 w-4" />
            Link Groups ({linkedGroupIds.size})
          </Button>
          <Button variant="outline" size="sm" onClick={() => setAddIncomeOpen(true)}>
            <ArrowDownLeft className="h-4 w-4 text-[hsl(var(--credit))]" />
            Add Income
          </Button>
          <Button size="sm" onClick={() => setAddExpenseOpen(true)}>
            <Plus className="h-4 w-4" />
            Quick Expense
          </Button>
        </div>
      </div>

      {/* Month & Linked Group Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3">
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setSelectedMonthKey(addMonthsToMonthKey(selectedMonthKey, -1))}
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="min-w-[140px] text-center text-sm font-semibold">
            {formatMonthKeyTitle(selectedMonthKey)}
          </span>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setSelectedMonthKey(addMonthsToMonthKey(selectedMonthKey, 1))}
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedGroupFilterId}
            onChange={(e) => setSelectedGroupFilterId(e.target.value)}
            className="h-9 rounded-lg border border-input bg-background px-3 text-xs font-medium"
          >
            <option value="all">All Linked Groups ({linkedGroupsList.length})</option>
            {linkedGroupsList.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>

          <Button variant="outline" size="sm" onClick={handleOpenBalanceEdit}>
            <Settings2 className="h-3.5 w-3.5" />
            Opening: {formatPaise(monthlyMetrics.openingBalancePaise)}
          </Button>
        </div>
      </div>

      {/* Budget & Recurring Alerts */}
      {(budgetAlerts.length > 0 || dueRecurringCount > 0) && (
        <div className="space-y-2">
          {budgetAlerts.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
              <div className="flex items-center gap-2 text-amber-300">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  Budget alert:{" "}
                  {budgetAlerts
                    .map((b) => `${b.budget.category} (${b.percentUsed}%)`)
                    .join(", ")}
                </span>
              </div>
              <Link to="/finance/budgets" className="font-semibold text-primary hover:underline">
                Review Budgets
              </Link>
            </div>
          )}

          {dueRecurringCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/40 bg-primary/10 p-3 text-xs">
              <span>
                You have <strong>{dueRecurringCount}</strong> due recurring transaction(s) ready to
                post.
              </span>
              <Button size="sm" variant="secondary" onClick={handleProcessRecurring}>
                Post Due Items
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Monthly Income</span>
              <ArrowDownLeft className="h-4 w-4 text-[hsl(var(--credit))]" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[hsl(var(--credit))]">
              {formatPaise(monthlyMetrics.totalIncomePaise)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Salary &amp; credits</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Personal Expenses</span>
              <ArrowUpRight className="h-4 w-4 text-[hsl(var(--debit))]" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[hsl(var(--debit))]">
              {formatPaise(monthlyMetrics.personalExpensesPaise)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Non-group spending</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Group Share</span>
              <Users className="h-4 w-4 text-primary" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
              {formatPaise(monthlyMetrics.groupSharePaise)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Cash paid: {formatPaise(monthlyMetrics.actualGroupPaidPaise)}
            </p>
          </CardContent>
        </Card>

        <Card className="border-primary/30 bg-gradient-to-br from-card to-primary/5">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Available Cash</span>
              <Wallet className="h-4 w-4 text-primary" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
              {formatPaise(monthlyMetrics.availableCashBalancePaise)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Incl. opening &amp; settlements
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Monthly Savings</span>
              <PiggyBank className="h-4 w-4 text-[hsl(var(--credit))]" />
            </div>
            <p
              className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
                monthlyMetrics.savingsPaise >= 0
                  ? "text-[hsl(var(--credit))]"
                  : "text-[hsl(var(--debit))]"
              }`}
            >
              {formatPaise(monthlyMetrics.savingsPaise, { showSign: true })}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Rec: {formatPaise(monthlyMetrics.receivablePaise)} · Pay:{" "}
              {formatPaise(monthlyMetrics.payablePaise)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Quick Sub-navigation Cards */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Link
          to="/finance/transactions"
          className="flex items-center justify-between rounded-xl border bg-card p-4 transition hover:border-primary/50"
        >
          <div>
            <p className="text-sm font-semibold">Transactions &amp; Recurring</p>
            <p className="text-xs text-muted-foreground">
              Personal, Income, Synced Groups, EMIs
            </p>
          </div>
          <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
        </Link>
        <Link
          to="/finance/budgets"
          className="flex items-center justify-between rounded-xl border bg-card p-4 transition hover:border-primary/50"
        >
          <div>
            <p className="text-sm font-semibold">Monthly Budgets</p>
            <p className="text-xs text-muted-foreground">
              {budgetUtilizations.length} category limits configured
            </p>
          </div>
          <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
        </Link>
        <Link
          to="/finance/reports"
          className="flex items-center justify-between rounded-xl border bg-card p-4 transition hover:border-primary/50"
        >
          <div>
            <p className="text-sm font-semibold">Reports &amp; Exports</p>
            <p className="text-xs text-muted-foreground">
              Daily/Weekly/Monthly/Annual + CSV &amp; Excel
            </p>
          </div>
          <BarChart3 className="h-4 w-4 text-muted-foreground" />
        </Link>
      </div>

      {/* Trends + Category Breakdown */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingUp className="h-4 w-4 text-primary" />
              Monthly Income vs Spending Trend
            </CardTitle>
            <CardDescription>Last 6 active months (Personal + Group Share)</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {monthlySeries.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">
                Add income or expenses to see monthly trends.
              </p>
            ) : (
              monthlySeries.map((m) => {
                const incPct = Math.round((m.incomePaise / maxTrendPaise) * 100);
                const expTotal = m.personalPaise + m.groupSharePaise;
                const expPct = Math.round((expTotal / maxTrendPaise) * 100);
                return (
                  <div key={m.key} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium">{m.label}</span>
                      <span className="font-mono text-muted-foreground tabular-nums">
                        In {formatPaise(m.incomePaise)} · Out {formatPaise(expTotal)}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-[hsl(var(--credit))]"
                          style={{ width: `${incPct}%` }}
                        />
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-[hsl(var(--debit))]"
                          style={{ width: `${expPct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Category-wise Breakdown</CardTitle>
            <CardDescription>
              Combined Personal + Group Share for {formatMonthKeyTitle(selectedMonthKey)}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {categoryBreakdown.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">
                No expenses recorded for this month yet.
              </p>
            ) : (
              categoryBreakdown.map((c) => {
                const maxCat = categoryBreakdown[0].totalPaise || 1;
                const pct = Math.round((c.totalPaise / maxCat) * 100);
                return (
                  <div key={c.category} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium">{c.category}</span>
                      <span className="font-mono tabular-nums">
                        {formatPaise(c.totalPaise)}
                        {c.groupPaise > 0 && (
                          <span className="ml-1.5 text-[10px] text-muted-foreground">
                            (Grp {formatPaise(c.groupPaise)})
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Transactions */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base">Recent Transactions</CardTitle>
            <CardDescription>
              Clear separation of Personal expenses, Income, and Synced Group shares
            </CardDescription>
          </div>
          <Link to="/finance/transactions" className="text-xs font-medium text-primary hover:underline">
            View all
          </Link>
        </CardHeader>
        <CardContent>
          {recentFeed.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No transactions yet. Add an expense, record income, or link a Splitwise group.
            </p>
          ) : (
            <div className="divide-y divide-border/50">
              {recentFeed.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 py-3 text-sm"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate font-medium">{item.title}</p>
                      {item.kind === "personal" && (
                        <Badge variant="outline" className="text-[10px]">
                          Personal
                        </Badge>
                      )}
                      {item.kind === "income" && (
                        <Badge variant="credit" className="text-[10px]">
                          Income
                        </Badge>
                      )}
                      {item.kind === "group" && (
                        <Badge variant="secondary" className="text-[10px]">
                          Group: {item.groupName}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {item.subtitle} · {formatDateTimeIST(item.date)}
                    </p>
                  </div>

                  <p
                    className={`shrink-0 font-mono text-sm font-semibold tabular-nums ${
                      item.amountPaise >= 0
                        ? "text-[hsl(var(--credit))]"
                        : "text-[hsl(var(--debit))]"
                    }`}
                  >
                    {formatPaise(item.amountPaise, { showSign: true })}
                  </p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Dialogs */}
      <AddPersonalExpenseDialog open={addExpenseOpen} onOpenChange={setAddExpenseOpen} />
      <AddIncomeDialog open={addIncomeOpen} onOpenChange={setAddIncomeOpen} />
      <LinkGroupsDialog open={linkGroupsOpen} onOpenChange={setLinkGroupsOpen} />

      <Dialog open={openingDialogOpen} onOpenChange={setOpeningDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Opening Balance &amp; Carry Forward</DialogTitle>
            <DialogDescription>
              Set your starting bank/cash balance and choose whether closing balances carry forward
              automatically across months.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveOpeningBalance} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="op-bal">Opening Balance (₹)</Label>
              <Input
                id="op-bal"
                type="number"
                step="0.01"
                value={openingInput}
                onChange={(e) => setOpeningInput(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="op-month">Starting Month</Label>
              <Input
                id="op-month"
                type="month"
                value={openingMonthInput}
                onChange={(e) => setOpeningMonthInput(e.target.value)}
                required
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={carryForwardInput}
                onChange={(e) => setCarryForwardInput(e.target.checked)}
                className="h-4 w-4 rounded border-input"
              />
              Carry forward closing balance to next month
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpeningDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Save</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
