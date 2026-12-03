import { useEffect, useMemo, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ChevronLeft, ChevronRight, HelpCircle, X } from "lucide-react";
import { Dialog, DialogOverlay, DialogPortal } from "@/components/ui/dialog";
import { formatPaise } from "@/lib/finance/money";
import { computeMonthlyGroupTotalsWindow, shiftMonthKey } from "@/lib/finance/groupTotals";
import { getMonthKeyIST } from "@/lib/timezone";
import { cn } from "@/lib/utils";
import type { Expense } from "@/types/domain";

interface GroupTotalsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groupName: string;
  expenses: Expense[];
  userId?: string;
}

export function GroupTotalsDialog({
  open,
  onOpenChange,
  groupName,
  expenses,
  userId,
}: GroupTotalsDialogProps) {
  const currentMonthKey = useMemo(() => getMonthKeyIST(new Date()), []);
  const [windowEndMonth, setWindowEndMonth] = useState<string>(currentMonthKey);
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(currentMonthKey);
  const [showHelp, setShowHelp] = useState(false);

  // Reset to current month whenever the dialog opens
  useEffect(() => {
    if (open) {
      const nowKey = getMonthKeyIST(new Date());
      setWindowEndMonth(nowKey);
      setSelectedMonthKey(nowKey);
      setShowHelp(false);
    }
  }, [open]);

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
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPortal>
        <DialogOverlay className="bg-black/75 backdrop-blur-sm" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed left-[50%] top-[50%] z-50 flex max-h-[92vh] w-[calc(100%-1.5rem)] max-w-md translate-x-[-50%] translate-y-[-50%] flex-col overflow-y-auto rounded-3xl border border-white/10 bg-[#15181c] p-6 text-white shadow-2xl duration-200 focus:outline-none"
        >
          <DialogPrimitive.Title className="sr-only">
            {groupName} group spending totals
          </DialogPrimitive.Title>

          {/* Top bar: Close (X) & Help (?) */}
          <div className="flex items-center justify-between">
            <DialogPrimitive.Close
              aria-label="Close totals"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-white transition hover:bg-white/15 focus:outline-none focus:ring-2 focus:ring-[#3b9ae1]"
            >
              <X className="h-5 w-5" />
            </DialogPrimitive.Close>

            <button
              type="button"
              aria-label="Totals help"
              aria-expanded={showHelp}
              onClick={() => setShowHelp((v) => !v)}
              className={cn(
                "flex h-10 w-10 items-center justify-center rounded-full border border-white/15 transition focus:outline-none focus:ring-2 focus:ring-[#3b9ae1]",
                showHelp ? "bg-[#3b9ae1]/25 text-[#5cb3f5]" : "bg-white/[0.06] text-white hover:bg-white/15",
              )}
            >
              <HelpCircle className="h-5 w-5" />
            </button>
          </div>

          {/* Group Name & Month Subtitle */}
          <div className="mt-6">
            <h2 className="text-2xl font-bold tracking-tight text-white">{groupName}</h2>
            <p className="mt-1 text-base font-medium text-slate-300">
              {selected.fullLabel} group spending
            </p>
          </div>

          {/* Optional Help Banner */}
          {showHelp && (
            <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.05] p-3.5 text-xs leading-relaxed text-slate-300">
              <p>
                <span className="font-semibold text-[#5cb3f5]">Total spent</span> is the sum of all
                group expenses recorded in the selected month.
              </p>
              <p className="mt-1.5">
                <span className="font-semibold text-[#3b89c9]">Your share</span> is your portion of
                those group expenses based on each expense split. Tap any month bar to inspect it.
              </p>
            </div>
          )}

          {/* 3-Month Bar Chart */}
          <div className="relative mt-8 px-2">
            {/* Window Navigation Arrows */}
            <div className="mb-2 flex items-center justify-between">
              <button
                type="button"
                aria-label="Previous months"
                onClick={() => handleShiftWindow(-1)}
                className="flex h-7 w-7 items-center justify-center rounded-full text-slate-400 transition hover:bg-white/10 hover:text-white"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Next months"
                disabled={!canShiftForward}
                onClick={() => handleShiftWindow(1)}
                className="flex h-7 w-7 items-center justify-center rounded-full text-slate-400 transition hover:bg-white/10 hover:text-white disabled:pointer-events-none disabled:opacity-25"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="relative h-48">
              {/* Dashed Horizontal Gridlines */}
              <div className="pointer-events-none absolute inset-x-0 top-0 bottom-8 flex flex-col justify-between">
                <div className="border-t border-dashed border-white/15" />
                <div className="border-t border-dashed border-white/15" />
                <div className="border-t border-dashed border-white/15" />
                <div className="border-t border-dashed border-white/15" />
              </div>

              {/* Bars */}
              <div className="relative z-10 grid h-full grid-cols-3 items-end gap-4 px-4">
                {months.map((m) => {
                  const isSelected = m.monthKey === selected.monthKey;
                  const hasSpend = m.totalSpentPaise > 0 && maxTotalPaise > 0;
                  const outerPct = hasSpend
                    ? Math.max(18, Math.round((m.totalSpentPaise / maxTotalPaise) * 100))
                    : 0;
                  const shareRatio =
                    m.totalSpentPaise > 0
                      ? Math.min(100, Math.max(0, Math.round((m.mySharePaise / m.totalSpentPaise) * 100)))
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
                      {/* Bar Area */}
                      <div className="flex h-40 w-full items-end justify-center pb-2">
                        {hasSpend ? (
                          <div
                            style={{ height: `${outerPct}%` }}
                            className={cn(
                              "relative flex w-14 items-end overflow-hidden rounded-xl border-2 p-0.5 transition-all duration-300 sm:w-16",
                              isSelected
                                ? "border-[#63b8f6] bg-[#3b9ae1]/90 shadow-[0_0_20px_rgba(59,154,225,0.28)]"
                                : "border-[#eef2f6] bg-[#eef2f6] group-hover:border-white group-hover:bg-white",
                            )}
                          >
                            {m.mySharePaise > 0 && (
                              <div
                                style={{ height: `${Math.max(16, shareRatio)}%` }}
                                className={cn(
                                  "w-full rounded-[9px] transition-all duration-300",
                                  isSelected
                                    ? "bg-[#195a8e]"
                                    : "border border-[#7b90a6]/60 bg-[#9eb1c4]",
                                )}
                              />
                            )}
                          </div>
                        ) : (
                          <div
                            className={cn(
                              "h-2 w-14 rounded-full transition-colors sm:w-16",
                              isSelected
                                ? "bg-[#3b9ae1]"
                                : "bg-white/20 group-hover:bg-white/35",
                            )}
                          />
                        )}
                      </div>

                      {/* Month Label */}
                      <span
                        className={cn(
                          "mt-1 text-xs tracking-wider transition-colors",
                          isSelected
                            ? "font-bold text-white"
                            : "font-semibold text-slate-400 group-hover:text-slate-200",
                        )}
                      >
                        {m.shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Totals Breakdown */}
          <div className="mt-8 space-y-6">
            <div>
              <button
                type="button"
                onClick={() => setShowHelp((v) => !v)}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-white/95 hover:text-white"
              >
                <span>Total spent</span>
                <HelpCircle className="h-4 w-4 text-slate-300" />
              </button>
              <div className="mt-2 flex items-center gap-3">
                <span className="h-7 w-1.5 rounded-full bg-[#3b9ae1]" />
                <span className="font-mono text-3xl font-bold tabular-nums tracking-tight text-[#3b9ae1]">
                  {formatPaise(selected.totalSpentPaise)}
                </span>
              </div>
            </div>

            <div>
              <button
                type="button"
                onClick={() => setShowHelp((v) => !v)}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-white/95 hover:text-white"
              >
                <span>Your share</span>
                <HelpCircle className="h-4 w-4 text-slate-300" />
              </button>
              <div className="mt-2 flex items-center gap-3">
                <span className="h-7 w-1.5 rounded-full bg-[#24689e]" />
                <span className="font-mono text-3xl font-bold tabular-nums tracking-tight text-[#2b77b3]">
                  {formatPaise(selected.mySharePaise)}
                </span>
              </div>
              <p className="mt-2.5 text-sm text-slate-300">
                {selected.sharePercent}% of total group spending
              </p>
            </div>
          </div>

          {/* All-time summary footer */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 text-xs text-slate-400">
            <span>All-time group: {formatPaise(allTimeTotals.totalSpentPaise)}</span>
            <span>You paid: {formatPaise(allTimeTotals.myPaidPaise)}</span>
          </div>
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  );
}
