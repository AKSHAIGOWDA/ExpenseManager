import { useMemo, useState } from "react";
import { CategoryIconBadge } from "@/components/expenses/CategoryIconBadge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatPaise } from "@/lib/finance/money";
import { formatFullMonthLabelIST, getMonthKeyIST } from "@/lib/timezone";
import type { Expense, ExpenseCategory } from "@/types/domain";

interface GroupCategoriesPanelProps {
  groupName: string;
  expenses: Expense[];
  userId?: string;
}

interface CategoryBreakdownRow {
  category: ExpenseCategory;
  totalSpentPaise: number;
  mySharePaise: number;
  expenseCount: number;
  percent: number;
}

export function GroupCategoriesPanel({
  groupName,
  expenses,
  userId,
}: GroupCategoriesPanelProps) {
  const [monthFilter, setMonthFilter] = useState<string>("all");

  const monthOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const exp of expenses) {
      const key = getMonthKeyIST(exp.expense_date);
      if (!map.has(key)) {
        map.set(key, formatFullMonthLabelIST(exp.expense_date));
      }
    }
    return Array.from(map.entries()).sort(([a], [b]) => b.localeCompare(a));
  }, [expenses]);

  const filteredExpenses = useMemo(() => {
    if (monthFilter === "all") return expenses;
    return expenses.filter((e) => getMonthKeyIST(e.expense_date) === monthFilter);
  }, [expenses, monthFilter]);

  const { rows, grandTotalPaise, myGrandSharePaise } = useMemo(() => {
    const byCat = new Map<
      ExpenseCategory,
      { totalSpentPaise: number; mySharePaise: number; expenseCount: number }
    >();

    let grandTotal = 0;
    let myGrandShare = 0;

    for (const exp of filteredExpenses) {
      grandTotal += exp.amount_paise;
      const mySplit = userId
        ? exp.expense_splits?.find((s) => s.user_id === userId)?.share_paise ?? 0
        : 0;
      myGrandShare += mySplit;

      const cur = byCat.get(exp.category) ?? {
        totalSpentPaise: 0,
        mySharePaise: 0,
        expenseCount: 0,
      };
      cur.totalSpentPaise += exp.amount_paise;
      cur.mySharePaise += mySplit;
      cur.expenseCount += 1;
      byCat.set(exp.category, cur);
    }

    const list: CategoryBreakdownRow[] = Array.from(byCat.entries())
      .map(([category, agg]) => ({
        category,
        totalSpentPaise: agg.totalSpentPaise,
        mySharePaise: agg.mySharePaise,
        expenseCount: agg.expenseCount,
        percent: grandTotal > 0 ? Math.round((agg.totalSpentPaise / grandTotal) * 100) : 0,
      }))
      .sort((a, b) => b.totalSpentPaise - a.totalSpentPaise || a.category.localeCompare(b.category));

    return { rows: list, grandTotalPaise: grandTotal, myGrandSharePaise: myGrandShare };
  }, [filteredExpenses, userId]);

  const periodLabel =
    monthFilter === "all"
      ? "All-time"
      : (monthOptions.find(([k]) => k === monthFilter)?.[1] ?? monthFilter);

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle>Category-wise Spending</CardTitle>
          <CardDescription>
            {groupName} · {periodLabel} total:{" "}
            <span className="font-mono font-semibold text-foreground">
              {formatPaise(grandTotalPaise)}
            </span>
            {userId && (
              <>
                {" "}
                · Your share:{" "}
                <span className="font-mono font-semibold text-primary">
                  {formatPaise(myGrandSharePaise)}
                </span>
              </>
            )}
          </CardDescription>
        </div>

        <select
          aria-label="Filter category spending by month"
          value={monthFilter}
          onChange={(e) => setMonthFilter(e.target.value)}
          className="h-9 rounded-lg border border-input bg-card px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        >
          <option value="all">All time</option>
          {monthOptions.map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </CardHeader>

      <CardContent>
        {rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            No expenses recorded for {periodLabel.toLowerCase()}.
          </p>
        ) : (
          <div className="space-y-3">
            {rows.map((row) => (
              <div
                key={row.category}
                className="rounded-xl border bg-muted/20 p-3.5 transition hover:bg-muted/35"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <CategoryIconBadge category={row.category} />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">
                        {row.category}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {row.expenseCount} {row.expenseCount === 1 ? "expense" : "expenses"}
                        {userId ? ` · Your share ${formatPaise(row.mySharePaise)}` : ""}
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <p className="font-mono text-sm font-bold tabular-nums text-foreground sm:text-base">
                      {formatPaise(row.totalSpentPaise)}
                    </p>
                    <p className="text-xs font-medium text-muted-foreground">{row.percent}%</p>
                  </div>
                </div>

                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    style={{ width: `${Math.max(2, row.percent)}%` }}
                    className="h-full rounded-full bg-primary transition-all duration-300"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
