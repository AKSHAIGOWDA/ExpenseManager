import { useMemo, useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import { useAppData } from "@/features/data/AppDataContext";
import {
  computeCategoryBreakdown,
  computeGroupSpendingSummary,
  computeIndividualContributions,
  computeMonthlySpending,
  filterByDateRangeAndGroup,
} from "@/lib/analytics/metrics";
import { downloadCsvReport, downloadExcelReport } from "@/lib/export/exporters";
import { formatPaise } from "@/lib/finance/money";
import { formatDateIST } from "@/lib/timezone";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ReportsPage() {
  const { groups, expenses, settlements, profilesById } = useAppData();

  const [groupId, setGroupId] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const groupsById = useMemo(
    () => Object.fromEntries(groups.map((g) => [g.id, g])),
    [groups],
  );
  const groupNamesById = useMemo(
    () => Object.fromEntries(groups.map((g) => [g.id, g.name])),
    [groups],
  );

  const filteredExpenses = useMemo(
    () =>
      filterByDateRangeAndGroup(expenses, (e) => e.expense_date, {
        groupId,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      }),
    [expenses, groupId, startDate, endDate],
  );

  const filteredSettlements = useMemo(
    () =>
      filterByDateRangeAndGroup(settlements, (s) => s.settled_at, {
        groupId,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      }),
    [settlements, groupId, startDate, endDate],
  );

  const monthly = useMemo(() => computeMonthlySpending(filteredExpenses), [filteredExpenses]);
  const categories = useMemo(
    () => computeCategoryBreakdown(filteredExpenses),
    [filteredExpenses],
  );
  const byGroup = useMemo(
    () => computeGroupSpendingSummary(filteredExpenses, filteredSettlements, groupNamesById),
    [filteredExpenses, filteredSettlements, groupNamesById],
  );
  const byMember = useMemo(
    () => computeIndividualContributions(filteredExpenses, profilesById),
    [filteredExpenses, profilesById],
  );

  const totalPaise = filteredExpenses.reduce((acc, e) => acc + e.amount_paise, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Reports & Exports</h1>
          <p className="text-sm text-muted-foreground">
            Filter by group and date range, then export clean CSV or multi-sheet Excel workbooks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            onClick={() =>
              downloadCsvReport(
                `expensemanager-expenses-${new Date().toISOString().slice(0, 10)}.csv`,
                filteredExpenses,
                groupsById,
                profilesById,
              )
            }
          >
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
          <Button
            onClick={() =>
              downloadExcelReport(
                `expensemanager-report-${new Date().toISOString().slice(0, 10)}.xlsx`,
                filteredExpenses,
                filteredSettlements,
                groupsById,
                profilesById,
              )
            }
          >
            <FileSpreadsheet className="h-4 w-4" />
            Export Excel (.xlsx)
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="rep-group">Group</Label>
            <select
              id="rep-group"
              value={groupId}
              onChange={(e) => setGroupId(e.target.value)}
              className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
            >
              <option value="all">All groups</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rep-start">Start Date (IST)</Label>
            <Input
              id="rep-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rep-end">End Date (IST)</Label>
            <Input
              id="rep-end"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
          <div className="flex items-end justify-between rounded-xl bg-muted/50 px-3.5 py-2">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Filtered Total
              </p>
              <p className="font-mono text-lg font-bold tabular-nums">{formatPaise(totalPaise)}</p>
            </div>
            <Badge variant="secondary">{filteredExpenses.length} items</Badge>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Monthly Report */}
        <Card>
          <CardHeader>
            <CardTitle>Monthly Report</CardTitle>
            <CardDescription>Spending aggregated by calendar month (IST)</CardDescription>
          </CardHeader>
          <CardContent>
            {monthly.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No expenses in range.</p>
            ) : (
              <div className="space-y-2">
                {monthly.map((m) => (
                  <div
                    key={m.monthKey}
                    className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm"
                  >
                    <span>
                      {m.label}{" "}
                      <span className="text-xs text-muted-foreground">({m.count} expenses)</span>
                    </span>
                    <span className="font-mono font-semibold tabular-nums">
                      {formatPaise(m.totalPaise)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Category Breakdown */}
        <Card>
          <CardHeader>
            <CardTitle>Category Breakdown</CardTitle>
            <CardDescription>Share of spend by category</CardDescription>
          </CardHeader>
          <CardContent>
            {categories.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No expenses in range.</p>
            ) : (
              <div className="space-y-2">
                {categories.map((c) => (
                  <div
                    key={c.category}
                    className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm"
                  >
                    <span>
                      {c.category}{" "}
                      <span className="text-xs text-muted-foreground">({c.percentage}%)</span>
                    </span>
                    <span className="font-mono font-semibold tabular-nums">
                      {formatPaise(c.totalPaise)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Group-wise Report */}
        <Card>
          <CardHeader>
            <CardTitle>Group-wise Summary</CardTitle>
            <CardDescription>Expenses and completed settlements per group</CardDescription>
          </CardHeader>
          <CardContent>
            {byGroup.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No group activity.</p>
            ) : (
              <div className="space-y-2">
                {byGroup.map((g) => (
                  <div
                    key={g.groupId}
                    className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm"
                  >
                    <div>
                      <p className="font-medium">{g.groupName}</p>
                      <p className="text-xs text-muted-foreground">
                        Settled: {formatPaise(g.settlementTotalPaise)}
                      </p>
                    </div>
                    <span className="font-mono font-semibold tabular-nums">
                      {formatPaise(g.expenseTotalPaise)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Individual Expense Report */}
        <Card>
          <CardHeader>
            <CardTitle>Individual Expense Report</CardTitle>
            <CardDescription>Paid vs split share per member</CardDescription>
          </CardHeader>
          <CardContent>
            {byMember.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No member activity.</p>
            ) : (
              <div className="space-y-2">
                {byMember.map((m) => (
                  <div
                    key={m.userId}
                    className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm"
                  >
                    <div>
                      <p className="font-medium">{m.name}</p>
                      <p className="text-xs text-muted-foreground">
                        Paid {formatPaise(m.paidPaise)} · Share {formatPaise(m.sharePaise)}
                      </p>
                    </div>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        m.netPaise > 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : m.netPaise < 0
                            ? "text-rose-600 dark:text-rose-400"
                            : ""
                      }`}
                    >
                      {formatPaise(m.netPaise, { showSign: true })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Settlement Report */}
      <Card>
        <CardHeader>
          <CardTitle>Settlement Report</CardTitle>
          <CardDescription>All repayments and reversals within the selected filters</CardDescription>
        </CardHeader>
        <CardContent>
          {filteredSettlements.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No settlements in selected range.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-xs uppercase text-muted-foreground">
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 pr-3">Group</th>
                    <th className="py-2 pr-3">From</th>
                    <th className="py-2 pr-3">To</th>
                    <th className="py-2 pr-3">Method</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredSettlements.map((s) => (
                    <tr key={s.id}>
                      <td className="py-2.5 pr-3 text-xs text-muted-foreground">
                        {formatDateIST(s.settled_at)}
                      </td>
                      <td className="py-2.5 pr-3">{groupsById[s.group_id]?.name ?? "Group"}</td>
                      <td className="py-2.5 pr-3">
                        {profilesById[s.from_user_id]?.full_name ?? "Member"}
                      </td>
                      <td className="py-2.5 pr-3">
                        {profilesById[s.to_user_id]?.full_name ?? "Member"}
                      </td>
                      <td className="py-2.5 pr-3 text-xs">
                        {s.payment_method}
                        {s.upi_reference ? ` (${s.upi_reference})` : ""}
                      </td>
                      <td className="py-2.5 pr-3">
                        <Badge variant={s.status === "completed" ? "credit" : "destructive"}>
                          {s.status}
                        </Badge>
                      </td>
                      <td className="py-2.5 text-right font-mono font-semibold tabular-nums">
                        {formatPaise(s.amount_paise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
