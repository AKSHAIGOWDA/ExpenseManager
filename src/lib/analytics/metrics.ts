import { formatMonthLabelIST, getMonthKeyIST } from "@/lib/timezone";
import type { Expense, ExpenseCategory, Profile, Settlement } from "@/types/domain";

export interface MonthlySpendPoint {
  monthKey: string;
  label: string;
  totalPaise: number;
  count: number;
}

export interface CategoryBreakdownPoint {
  category: ExpenseCategory;
  totalPaise: number;
  count: number;
  percentage: number;
}

export interface IndividualContribution {
  userId: string;
  name: string;
  paidPaise: number;
  sharePaise: number;
  netPaise: number;
}

export function filterByDateRangeAndGroup<T extends { group_id: string }>(
  items: T[],
  getDate: (item: T) => string,
  options: { groupId?: string; startDate?: string; endDate?: string },
): T[] {
  const startMs = options.startDate
    ? new Date(`${options.startDate}T00:00:00+05:30`).getTime()
    : null;
  const endMs = options.endDate
    ? new Date(`${options.endDate}T23:59:59.999+05:30`).getTime()
    : null;

  return items.filter((item) => {
    if (options.groupId && options.groupId !== "all" && item.group_id !== options.groupId) {
      return false;
    }
    const ms = new Date(getDate(item)).getTime();
    if (startMs !== null && ms < startMs) return false;
    if (endMs !== null && ms > endMs) return false;
    return true;
  });
}

export function computeMonthlySpending(expenses: Expense[]): MonthlySpendPoint[] {
  const map = new Map<string, MonthlySpendPoint>();
  for (const exp of expenses) {
    if (exp.deleted_at !== null) continue;
    const key = getMonthKeyIST(exp.expense_date);
    const cur = map.get(key) ?? {
      monthKey: key,
      label: formatMonthLabelIST(exp.expense_date),
      totalPaise: 0,
      count: 0,
    };
    cur.totalPaise += exp.amount_paise;
    cur.count += 1;
    map.set(key, cur);
  }
  return Array.from(map.values()).sort((a, b) => a.monthKey.localeCompare(b.monthKey));
}

export function computeCategoryBreakdown(expenses: Expense[]): CategoryBreakdownPoint[] {
  const map = new Map<ExpenseCategory, { totalPaise: number; count: number }>();
  let grandTotal = 0;

  for (const exp of expenses) {
    if (exp.deleted_at !== null) continue;
    grandTotal += exp.amount_paise;
    const cur = map.get(exp.category) ?? { totalPaise: 0, count: 0 };
    cur.totalPaise += exp.amount_paise;
    cur.count += 1;
    map.set(exp.category, cur);
  }

  return Array.from(map.entries())
    .map(([category, v]) => ({
      category,
      totalPaise: v.totalPaise,
      count: v.count,
      percentage: grandTotal > 0 ? Math.round((v.totalPaise * 1000) / grandTotal) / 10 : 0,
    }))
    .sort((a, b) => b.totalPaise - a.totalPaise);
}

export function computeIndividualContributions(
  expenses: Expense[],
  profilesById: Record<string, Profile>,
): IndividualContribution[] {
  const map = new Map<string, { paidPaise: number; sharePaise: number }>();

  const ensure = (uid: string) => {
    let entry = map.get(uid);
    if (!entry) {
      entry = { paidPaise: 0, sharePaise: 0 };
      map.set(uid, entry);
    }
    return entry;
  };

  for (const exp of expenses) {
    if (exp.deleted_at !== null) continue;
    ensure(exp.paid_by).paidPaise += exp.amount_paise;
    for (const s of exp.expense_splits ?? []) {
      ensure(s.user_id).sharePaise += s.share_paise;
    }
  }

  return Array.from(map.entries())
    .map(([userId, v]) => ({
      userId,
      name: profilesById[userId]?.full_name ?? "Member",
      paidPaise: v.paidPaise,
      sharePaise: v.sharePaise,
      netPaise: v.paidPaise - v.sharePaise,
    }))
    .sort((a, b) => b.paidPaise - a.paidPaise);
}

export function computeGroupSpendingSummary(
  expenses: Expense[],
  settlements: Settlement[],
  groupNamesById: Record<string, string>,
) {
  const map = new Map<
    string,
    { groupId: string; groupName: string; expenseTotalPaise: number; settlementTotalPaise: number; count: number }
  >();

  for (const exp of expenses) {
    if (exp.deleted_at !== null) continue;
    const cur = map.get(exp.group_id) ?? {
      groupId: exp.group_id,
      groupName: groupNamesById[exp.group_id] ?? "Group",
      expenseTotalPaise: 0,
      settlementTotalPaise: 0,
      count: 0,
    };
    cur.expenseTotalPaise += exp.amount_paise;
    cur.count += 1;
    map.set(exp.group_id, cur);
  }

  for (const st of settlements) {
    if (st.status !== "completed") continue;
    const cur = map.get(st.group_id) ?? {
      groupId: st.group_id,
      groupName: groupNamesById[st.group_id] ?? "Group",
      expenseTotalPaise: 0,
      settlementTotalPaise: 0,
      count: 0,
    };
    cur.settlementTotalPaise += st.amount_paise;
    map.set(st.group_id, cur);
  }

  return Array.from(map.values()).sort((a, b) => b.expenseTotalPaise - a.expenseTotalPaise);
}
