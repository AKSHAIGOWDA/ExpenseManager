import { APP_TIMEZONE, getMonthKeyIST } from "@/lib/timezone";
import type { Expense } from "@/types/domain";

export interface MonthlyGroupTotal {
  monthKey: string; // YYYY-MM
  shortLabel: string; // e.g. "OCT"
  fullLabel: string; // e.g. "October 2026"
  totalSpentPaise: number;
  mySharePaise: number;
  myPaidPaise: number;
  sharePercent: number;
  expenseCount: number;
}

const shortMonthFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: APP_TIMEZONE,
  month: "short",
});

const fullMonthYearFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: APP_TIMEZONE,
  month: "long",
  year: "numeric",
});

/**
 * Parses a YYYY-MM key into a UTC Date representing the 15th of that month in IST
 * so formatting in Asia/Kolkata never drifts across month boundaries.
 */
function dateFromMonthKey(monthKey: string): Date {
  const [y, m] = monthKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 15, 6, 30, 0));
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + deltaMonths, 15, 6, 30, 0));
  return getMonthKeyIST(d);
}

export function formatMonthKeyShort(monthKey: string): string {
  return shortMonthFormatter.format(dateFromMonthKey(monthKey)).toUpperCase();
}

export function formatMonthKeyFull(monthKey: string): string {
  return fullMonthYearFormatter.format(dateFromMonthKey(monthKey));
}

/**
 * Computes monthly totals for a group across a contiguous window of `windowSize` months
 * ending at `endMonthKey` (defaults to current IST month).
 */
export function computeMonthlyGroupTotalsWindow(
  expenses: Expense[],
  userId: string | undefined,
  endMonthKey: string = getMonthKeyIST(new Date()),
  windowSize = 3,
): MonthlyGroupTotal[] {
  const byMonth = new Map<
    string,
    { totalSpentPaise: number; mySharePaise: number; myPaidPaise: number; expenseCount: number }
  >();

  for (const exp of expenses) {
    const key = getMonthKeyIST(exp.expense_date);
    const current = byMonth.get(key) ?? {
      totalSpentPaise: 0,
      mySharePaise: 0,
      myPaidPaise: 0,
      expenseCount: 0,
    };
    current.totalSpentPaise += exp.amount_paise;
    if (userId && exp.paid_by === userId) {
      current.myPaidPaise += exp.amount_paise;
    }
    if (userId) {
      const split = exp.expense_splits?.find((s) => s.user_id === userId);
      current.mySharePaise += split?.share_paise ?? 0;
    }
    current.expenseCount += 1;
    byMonth.set(key, current);
  }

  const result: MonthlyGroupTotal[] = [];
  for (let offset = -(windowSize - 1); offset <= 0; offset += 1) {
    const monthKey = shiftMonthKey(endMonthKey, offset);
    const agg = byMonth.get(monthKey);
    const totalSpentPaise = agg?.totalSpentPaise ?? 0;
    const mySharePaise = agg?.mySharePaise ?? 0;
    const myPaidPaise = agg?.myPaidPaise ?? 0;
    const sharePercent =
      totalSpentPaise > 0 ? Math.round((mySharePaise / totalSpentPaise) * 100) : 0;

    result.push({
      monthKey,
      shortLabel: formatMonthKeyShort(monthKey),
      fullLabel: formatMonthKeyFull(monthKey),
      totalSpentPaise,
      mySharePaise,
      myPaidPaise,
      sharePercent,
      expenseCount: agg?.expenseCount ?? 0,
    });
  }

  return result;
}
