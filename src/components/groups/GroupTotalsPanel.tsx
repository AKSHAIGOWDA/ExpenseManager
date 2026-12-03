import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, HelpCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { computeMonthlyGroupTotalsWindow, shiftMonthKey } from "@/lib/finance/groupTotals";
import { formatPaise } from "@/lib/finance/money";
import { getMonthKeyIST } from "@/lib/timezone";
import { cn } from "@/lib/utils";
import type { Expense } from "@/types/domain";

interface GroupTotalsPanelProps {
  groupName: string;
  expenses: Expense[];
  userId?: string;
}

export function GroupTotalsPanel({ groupName, expenses, userId }: GroupTotalsPanelProps) {
  const currentMonthKey = useMemo(() => getMonthKeyIST(new Date()), []);
  const [windowEndMonth, setWindowEndMonth] = useState<string>(currentMonthKey);
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(currentMonthKey);
  const [showHelp, setShowHelp] = useState(false);

  const months = useMemo(
    () => computeMonthlyGroupTotalsWindow(expenses, userId, windowEndMonth, 3),
    [expenses, userId, windowEndMonth],
  );

  const selected = useMemo(
    () => months.find((m) => m.monthKey === selectedMonthKey) ?? months[months.length - 1],
    [months, selectedMonthKey],
  );

  const maxTotalPaise = useMemo(
    () => Math.max(...months.map((m) => m.totalSpentPaise), 0),
    [months],
  );

  const allTimeTotals = useMemo(() => {
    let totalSpentPaise = 0;
    let mySharePaise = 0;
    let myPaidPaise = 0;
    for (const exp of expenses) {
      totalSpentPaise += exp.amount_paise;
      if (userId && exp.paid_by === userId) {
        myPaidPaise += exp.amount_paise;
      }
      if (userId) {
        const split = exp.expense_splits?.find((s) => s.user_id === userId);
        mySharePaise += split?.share_paise ?? 0;
      }
    }
    return { totalSpentPaise, mySharePaise, myPaidPaise };
  }, [expenses, userId]);

  const handleShiftWindow = (delta: number) => {
    const nextEnd = shiftMonthKey(windowEndMonth, delta);
    setWindowEndMonth(nextEnd);
    setSelectedMonthKey(shiftMonthKey(selectedMonthKey, delta));
  };

  const canShiftForward = windowEndMonth < currentMonthKey;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {/* Left Card: Monthly Spending Chart */}
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
          <div>
            <CardTitle>{selected.fullLabel} group spending</CardTitle>
            <CardDescription className="mt-1">
              {groupName} · Tap any month bar to inspect its totals.
            </CardDescription>
          </div>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Previous months"
              onClick={() => handleShiftWindow(-1)}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Next months"
              disabled={!canShiftForward}
              onClick={() => handleShiftWindow(1)}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant={showHelp ? "secondary" : "ghost"}
              size="icon"
              aria-label="Totals help"
              aria-expanded={showHelp}
              onClick={() => setShowHelp((v) => !v)}
            >
              <HelpCircle className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>

        <CardContent>
          {showHelp && (
            <div className="mb-4 rounded-xl border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
              <p>
                <span className="font-semibold text-foreground">Total spent</span> is the sum of all
                group expenses recorded in the selected month.
              </p>
              <p className="mt-1">
                <span className="font-semibold text-foreground">Your share</span> is your portion of
                those group expenses based on each expense split.
              </p>
            </div>
          )}

          <div className="relative mt-2 h-48">
            {/* Dashed Horizontal Gridlines */}
            <div className="pointer-events-none absolute inset-x-0 top-0 bottom-8 flex flex-col justify-between">
              <div className="border-t border-dashed border-border" />
              <div className="border-t border-dashed border-border" />
              <div className="border-t border-dashed border-border" />
              <div className="border-t border-dashed border-border" />
            </div>

            {/* 3-Month Pill Bars */}
            <div className="relative z-10 grid h-full grid-cols-3 items-end gap-4 px-2 sm:px-6">
              {months.map((m) => {
                const isSelected = m.monthKey === selected.monthKey;
                const hasSpend = m.totalSpentPaise > 0 && maxTotalPaise > 0;
                const outerPct = hasSpend
                  ? Math.max(18, Math.round((m.totalSpentPaise / maxTotalPaise) * 100))
                  : 0;
                const shareRatio =
                  m.totalSpentPaise > 0
                    ? Math.min(
                        100,
                        Math.max(0, Math.round((m.mySharePaise / m.totalSpentPaise) * 100)),
                      )
                    : 0;

                return (
                  <button
                    key={m.monthKey}
                    type="button"
                    onClick={() => setSelectedMonthKey(m.monthKey)}
                    aria-label={`Select ${m.fullLabel}`}
                    aria-pressed={isSelected}
                    className="group flex h-full flex-col items-center justify-end focus:outline-none"
                  >
                    <div className="flex h-40 w-full items-end justify-center pb-2">
                      {hasSpend ? (
                        <div
                          style={{ height: `${outerPct}%` }}
                          className={cn(
                            "relative flex w-14 items-end overflow-hidden rounded-xl border-2 p-0.5 transition-all duration-300 sm:w-16",
                            isSelected
                              ? "border-primary bg-primary/20 shadow-sm"
                              : "border-border bg-muted/70 group-hover:border-primary/50 group-hover:bg-muted",
                          )}
                        >
                          {m.mySharePaise > 0 && (
                            <div
                              style={{ height: `${Math.max(16, shareRatio)}%` }}
                              className={cn(
                                "w-full rounded-[9px] transition-all duration-300",
                                isSelected
                                  ? "bg-primary"
                                  : "bg-muted-foreground/35 group-hover:bg-muted-foreground/50",
                              )}
                            />
                          )}
                        </div>
                      ) : (
                        <div
                          className={cn(
                            "h-2 w-14 rounded-full transition-colors sm:w-16",
                            isSelected
                              ? "bg-primary"
                              : "bg-muted-foreground/25 group-hover:bg-muted-foreground/45",
                          )}
                        />
                      )}
                    </div>

                    <span
                      className={cn(
                        "mt-1 text-xs tracking-wider transition-colors",
                        isSelected
                          ? "font-bold text-foreground"
                          : "font-semibold text-muted-foreground group-hover:text-foreground",
                      )}
                    >
                      {m.shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Right Column: Monthly Breakdown + All-Time Summary */}
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>{selected.fullLabel} Breakdown</CardTitle>
            <CardDescription>
              {selected.expenseCount} {selected.expenseCount === 1 ? "expense" : "expenses"} in{" "}
              {selected.fullLabel}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between rounded-xl border bg-muted/30 px-4 py-3">
              <div className="flex items-center gap-3">
                <span className="h-7 w-1.5 rounded-full bg-primary/40" />
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Total spent</p>
                  <p className="font-mono text-2xl font-bold tabular-nums text-foreground">
                    {formatPaise(selected.totalSpentPaise)}
                  </p>
                </div>
              </div>
              <span className="text-xs text-muted-foreground">Group total</span>
            </div>

            <div className="flex items-center justify-between rounded-xl border bg-muted/30 px-4 py-3">
              <div className="flex items-center gap-3">
                <span className="h-7 w-1.5 rounded-full bg-primary" />
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Your share</p>
                  <p className="font-mono text-2xl font-bold tabular-nums text-primary">
                    {formatPaise(selected.mySharePaise)}
                  </p>
                </div>
              </div>
              <span className="text-xs font-medium text-muted-foreground">
                {selected.sharePercent}% of group spending
              </span>
            </div>

            <div className="flex items-center justify-between px-1 text-xs text-muted-foreground">
              <span>You paid in {selected.fullLabel}</span>
              <span className="font-mono font-semibold tabular-nums text-foreground">
                {formatPaise(selected.myPaidPaise)}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">All-Time Group Totals</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border px-3 py-2.5">
              <p className="text-[11px] text-muted-foreground">Group total</p>
              <p className="mt-1 font-mono text-sm font-bold tabular-nums sm:text-base">
                {formatPaise(allTimeTotals.totalSpentPaise)}
              </p>
            </div>
            <div className="rounded-xl border px-3 py-2.5">
              <p className="text-[11px] text-muted-foreground">You paid</p>
              <p className="mt-1 font-mono text-sm font-bold tabular-nums text-[hsl(var(--credit))] sm:text-base">
                {formatPaise(allTimeTotals.myPaidPaise)}
              </p>
            </div>
            <div className="rounded-xl border px-3 py-2.5">
              <p className="text-[11px] text-muted-foreground">Your share</p>
              <p className="mt-1 font-mono text-sm font-bold tabular-nums text-[hsl(var(--debit))] sm:text-base">
                {formatPaise(allTimeTotals.mySharePaise)}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
