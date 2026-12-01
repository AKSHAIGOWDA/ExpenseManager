import { useMemo, useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import { useAppData } from "@/features/data/AppDataContext";
import { usePersonalFinance } from "@/features/finance/PersonalFinanceContext";
import {
  downloadPersonalFinanceCsv,
  downloadPersonalFinanceExcel,
} from "@/lib/export/personalFinanceExporters";
import { formatPaise } from "@/lib/finance/money";
import {
  computeFinancePeriodSeries,
  formatMonthKeyTitle,
  mapGroupCategoryToPersonal,
} from "@/lib/finance/personalFinance";
import { getMonthKeyIST } from "@/lib/timezone";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function MyFinanceReportsPage() {
  const { groups } = useAppData();
  const {
    selectedMonthKey,
    incomes,
    personalExpenses,
    syncedGroupTransactions,
    linkedGroupIds,
    monthlyMetrics,
  } = usePersonalFinance();

  const [granularity, setGranularity] = useState<"daily" | "weekly" | "monthly" | "annual">(
    "monthly",
  );

  const groupsById = useMemo(
    () => Object.fromEntries(groups.map((g) => [g.id, g])),
    [groups],
  );

  const periodSeries = useMemo(
    () =>
      computeFinancePeriodSeries({
        granularity,
        incomes,
        personalExpenses,
        syncedGroupTransactions,
        linkedGroupIds,
      }).slice(-12),
    [granularity, incomes, personalExpenses, syncedGroupTransactions, linkedGroupIds],
  );

  const maxPeriodPaise = useMemo(
    () =>
      Math.max(
        1,
        ...periodSeries.map((p) =>
          Math.max(p.incomePaise, p.personalPaise + p.groupSharePaise),
        ),
      ),
    [periodSeries],
  );

  const groupWiseBreakdown = useMemo(() => {
    const map = new Map<string, { sharePaise: number; paidPaise: number; count: number }>();
    for (const s of syncedGroupTransactions) {
      if (
        s.is_deleted ||
        s.source_type !== "expense" ||
        !linkedGroupIds.has(s.group_id) ||
        getMonthKeyIST(s.transaction_date) !== selectedMonthKey
      ) {
        continue;
      }
      const cur = map.get(s.group_id) ?? { sharePaise: 0, paidPaise: 0, count: 0 };
      cur.sharePaise += s.user_share_paise;
      cur.paidPaise += s.paid_by_user_paise;
      cur.count += 1;
      map.set(s.group_id, cur);
    }
    return Array.from(map.entries()).map(([groupId, v]) => ({
      groupId,
      groupName: groupsById[groupId]?.name ?? "Group",
      ...v,
    }));
  }, [syncedGroupTransactions, linkedGroupIds, selectedMonthKey, groupsById]);

  const categoryReport = useMemo(() => {
    const map = new Map<string, { personalPaise: number; groupPaise: number }>();
    for (const pe of personalExpenses) {
      if (pe.deleted_at || getMonthKeyIST(pe.expense_date) !== selectedMonthKey) continue;
      const cur = map.get(pe.category) ?? { personalPaise: 0, groupPaise: 0 };
      cur.personalPaise += pe.amount_paise;
      map.set(pe.category, cur);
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
      const cat = mapGroupCategoryToPersonal(s.category);
      const cur = map.get(cat) ?? { personalPaise: 0, groupPaise: 0 };
      cur.groupPaise += s.user_share_paise;
      map.set(cat, cur);
    }
    return Array.from(map.entries())
      .map(([category, v]) => ({
        category,
        personalPaise: v.personalPaise,
        groupPaise: v.groupPaise,
        totalPaise: v.personalPaise + v.groupPaise,
      }))
      .sort((a, b) => b.totalPaise - a.totalPaise);
  }, [personalExpenses, syncedGroupTransactions, linkedGroupIds, selectedMonthKey]);

  return (
    <div className="space-y-6 pb-20 md:pb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Personal Finance Reports</h1>
          <p className="text-sm text-muted-foreground">
            Daily, Weekly, Monthly &amp; Annual analytics for {formatMonthKeyTitle(selectedMonthKey)}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              downloadPersonalFinanceCsv(
                `my-finance-${selectedMonthKey}.csv`,
                personalExpenses,
                syncedGroupTransactions,
                incomes,
                groupsById,
              )
            }
          >
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
          <Button
            size="sm"
            onClick={() =>
              downloadPersonalFinanceExcel(
                `my-finance-report-${selectedMonthKey}.xlsx`,
                monthlyMetrics,
                personalExpenses,
                syncedGroupTransactions,
                incomes,
                groupsById,
              )
            }
          >
            <FileSpreadsheet className="h-4 w-4" />
            Export Excel
          </Button>
        </div>
      </div>

      {/* Personal vs Group & Income vs Expense Summary */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Income ({selectedMonthKey})</p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[hsl(var(--credit))]">
              {formatPaise(monthlyMetrics.totalIncomePaise)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Personal Expenses</p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[hsl(var(--debit))]">
              {formatPaise(monthlyMetrics.personalExpensesPaise)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Group Expense Share</p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums">
              {formatPaise(monthlyMetrics.groupSharePaise)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Net Savings</p>
            <p
              className={`mt-1 font-mono text-xl font-bold tabular-nums ${
                monthlyMetrics.savingsPaise >= 0
                  ? "text-[hsl(var(--credit))]"
                  : "text-[hsl(var(--debit))]"
              }`}
            >
              {formatPaise(monthlyMetrics.savingsPaise, { showSign: true })}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Granularity Chart */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">Income vs Personal &amp; Group Spending</CardTitle>
            <CardDescription>Savings trend across selected time intervals</CardDescription>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(["daily", "weekly", "monthly", "annual"] as const).map((g) => (
              <Button
                key={g}
                size="sm"
                variant={granularity === g ? "default" : "outline"}
                className="capitalize"
                onClick={() => setGranularity(g)}
              >
                {g}
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {periodSeries.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No transactions recorded yet for this interval.
            </p>
          ) : (
            periodSeries.map((p) => {
              const incW = Math.round((p.incomePaise / maxPeriodPaise) * 100);
              const perW = Math.round((p.personalPaise / maxPeriodPaise) * 100);
              const grpW = Math.round((p.groupSharePaise / maxPeriodPaise) * 100);
              return (
                <div key={p.key} className="space-y-1.5 rounded-xl border bg-muted/20 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold">{p.label}</span>
                    <span className="font-mono text-muted-foreground tabular-nums">
                      Income: {formatPaise(p.incomePaise)} · Personal: {formatPaise(p.personalPaise)} ·
                      Group: {formatPaise(p.groupSharePaise)} · Savings:{" "}
                      <strong
                        className={
                          p.savingsPaise >= 0
                            ? "text-[hsl(var(--credit))]"
                            : "text-[hsl(var(--debit))]"
                        }
                      >
                        {formatPaise(p.savingsPaise, { showSign: true })}
                      </strong>
                    </span>
                  </div>
                  <div className="space-y-1">
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-[hsl(var(--credit))]"
                        style={{ width: `${incW}%` }}
                      />
                    </div>
                    <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full bg-[hsl(var(--debit))]"
                        style={{ width: `${perW}%` }}
                      />
                      <div
                        className="h-full bg-primary"
                        style={{ width: `${grpW}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {/* Category Breakdown & Group Breakdown */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Category-wise Report ({selectedMonthKey})</CardTitle>
            <CardDescription>Personal vs Linked Group shares per category</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {categoryReport.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">No data for month.</p>
            ) : (
              categoryReport.map((c) => (
                <div
                  key={c.category}
                  className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs"
                >
                  <span className="font-medium">{c.category}</span>
                  <span className="font-mono tabular-nums">
                    Personal {formatPaise(c.personalPaise)} + Group {formatPaise(c.groupPaise)} ={" "}
                    <strong>{formatPaise(c.totalPaise)}</strong>
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Group-wise Expense Breakdown</CardTitle>
            <CardDescription>Synced Splitwise groups for {selectedMonthKey}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {groupWiseBreakdown.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No synced group expenses in {selectedMonthKey}.
              </p>
            ) : (
              groupWiseBreakdown.map((g) => (
                <div
                  key={g.groupId}
                  className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-semibold">{g.groupName}</p>
                    <p className="text-muted-foreground">{g.count} expense(s)</p>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <p className="font-semibold">Share: {formatPaise(g.sharePaise)}</p>
                    <p className="text-muted-foreground">Paid: {formatPaise(g.paidPaise)}</p>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
