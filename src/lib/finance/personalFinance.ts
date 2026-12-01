import { getMonthKeyIST, APP_TIMEZONE } from "@/lib/timezone";
import type {
  BudgetUtilization,
  IncomeTransaction,
  MonthlyBudget,
  MonthlyFinanceMetrics,
  PersonalExpense,
  RecurrenceInterval,
  SyncedGroupTransaction,
  UserFinancialProfile,
} from "@/types/personalFinance";

export function addMonthsToMonthKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function formatMonthKeyTitle(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1, 15));
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(d);
}

/**
 * Computes monthly metrics for a target month while respecting opening balance
 * and carry-forward across months.
 *
 * Cash formula (actual bank/cash out-of-pocket, NOT subtracting group shares):
 *   Available Cash = Opening + Income - PersonalExpenses - ActualGroupPaid - SettlementsPaid + SettlementsReceived
 *
 * Net Savings formula (true consumption basis):
 *   Savings = Income - (PersonalExpenses + GroupShare)
 */
export function computeMonthlyFinanceChain(params: {
  targetMonthKey: string;
  profile: UserFinancialProfile | null;
  incomes: IncomeTransaction[];
  personalExpenses: PersonalExpense[];
  syncedGroupTransactions: SyncedGroupTransaction[];
  linkedGroupIds: Set<string>;
  selectedGroupFilterId?: string | "all";
}): MonthlyFinanceMetrics {
  const {
    targetMonthKey,
    profile,
    incomes,
    personalExpenses,
    syncedGroupTransactions,
    linkedGroupIds,
    selectedGroupFilterId = "all",
  } = params;

  const activeSynced = syncedGroupTransactions.filter(
    (t) =>
      !t.is_deleted &&
      linkedGroupIds.has(t.group_id) &&
      (selectedGroupFilterId === "all" || t.group_id === selectedGroupFilterId),
  );

  const activePersonal = personalExpenses.filter((e) => !e.deleted_at);

  // Collect all relevant months from profile.opening_balance_month up to targetMonthKey
  const startMonth = profile?.opening_balance_month || targetMonthKey;
  const carryForward = profile?.carry_forward_enabled ?? true;

  const monthsToCompute: string[] = [];
  if (carryForward && startMonth <= targetMonthKey) {
    let cursor = startMonth;
    let safety = 0;
    while (cursor <= targetMonthKey && safety < 120) {
      monthsToCompute.push(cursor);
      cursor = addMonthsToMonthKey(cursor, 1);
      safety++;
    }
  } else {
    monthsToCompute.push(targetMonthKey);
  }

  let runningOpening = profile?.opening_balance_paise ?? 0;
  let lastMetrics: MonthlyFinanceMetrics | null = null;

  for (const mk of monthsToCompute) {
    const monthIncomes = incomes.filter((i) => getMonthKeyIST(i.credit_date) === mk);
    const monthPersonal = activePersonal.filter((e) => getMonthKeyIST(e.expense_date) === mk);
    const monthSyncedExp = activeSynced.filter(
      (t) => t.source_type === "expense" && getMonthKeyIST(t.transaction_date) === mk,
    );
    const monthSyncedSettle = activeSynced.filter(
      (t) => t.source_type === "settlement" && getMonthKeyIST(t.transaction_date) === mk,
    );

    const totalIncomePaise = monthIncomes.reduce((s, i) => s + i.amount_paise, 0);
    const personalExpensesPaise = monthPersonal.reduce((s, e) => s + e.amount_paise, 0);
    const groupSharePaise = monthSyncedExp.reduce((s, t) => s + t.user_share_paise, 0);
    const actualGroupPaidPaise = monthSyncedExp.reduce((s, t) => s + t.paid_by_user_paise, 0);

    const settlementsPaidPaise = monthSyncedSettle
      .filter((t) => t.settlement_direction === "paid")
      .reduce((s, t) => s + t.total_amount_paise, 0);
    const settlementsReceivedPaise = monthSyncedSettle
      .filter((t) => t.settlement_direction === "received")
      .reduce((s, t) => s + t.total_amount_paise, 0);

    // Net receivable & payable across linked groups (accounted separately from cash)
    const grossOwedToUser = monthSyncedExp.reduce((s, t) => s + t.owed_to_user_paise, 0);
    const grossUserOwes = monthSyncedExp.reduce((s, t) => s + t.user_owes_paise, 0);
    const netPosition = grossOwedToUser - grossUserOwes - settlementsReceivedPaise + settlementsPaidPaise;
    const receivablePaise = netPosition > 0 ? netPosition : 0;
    const payablePaise = netPosition < 0 ? Math.abs(netPosition) : 0;

    const totalCombinedExpenseSharePaise = personalExpensesPaise + groupSharePaise;
    const savingsPaise = totalIncomePaise - totalCombinedExpenseSharePaise;

    const openingBalancePaise =
      mk === startMonth || !carryForward ? (profile?.opening_balance_paise ?? 0) : runningOpening;

    const availableCashBalancePaise =
      openingBalancePaise +
      totalIncomePaise -
      personalExpensesPaise -
      actualGroupPaidPaise -
      settlementsPaidPaise +
      settlementsReceivedPaise;

    lastMetrics = {
      monthKey: mk,
      openingBalancePaise,
      totalIncomePaise,
      personalExpensesPaise,
      groupSharePaise,
      totalCombinedExpenseSharePaise,
      actualGroupPaidPaise,
      settlementsPaidPaise,
      settlementsReceivedPaise,
      receivablePaise,
      payablePaise,
      savingsPaise,
      availableCashBalancePaise,
      closingBalancePaise: availableCashBalancePaise,
    };

    runningOpening = availableCashBalancePaise;
  }

  return lastMetrics!;
}

/**
 * Computes category-wise budget utilization combining personal expenses
 * and the user's share of synced group expenses for the month.
 */
export function computeBudgetUtilizations(params: {
  monthKey: string;
  budgets: MonthlyBudget[];
  personalExpenses: PersonalExpense[];
  syncedGroupTransactions: SyncedGroupTransaction[];
  linkedGroupIds: Set<string>;
}): BudgetUtilization[] {
  const { monthKey, budgets, personalExpenses, syncedGroupTransactions, linkedGroupIds } = params;
  const monthBudgets = budgets.filter((b) => b.month_key === monthKey);

  const spentByCategory = new Map<string, number>();

  for (const e of personalExpenses) {
    if (e.deleted_at || getMonthKeyIST(e.expense_date) !== monthKey) continue;
    const key = e.category.trim().toLowerCase();
    spentByCategory.set(key, (spentByCategory.get(key) ?? 0) + e.amount_paise);
  }

  for (const t of syncedGroupTransactions) {
    if (
      t.is_deleted ||
      t.source_type !== "expense" ||
      !linkedGroupIds.has(t.group_id) ||
      getMonthKeyIST(t.transaction_date) !== monthKey
    ) {
      continue;
    }
    // Map group categories nicely to personal categories where applicable
    const mapped = mapGroupCategoryToPersonal(t.category).toLowerCase();
    spentByCategory.set(mapped, (spentByCategory.get(mapped) ?? 0) + t.user_share_paise);
  }

  return monthBudgets.map((budget) => {
    const spentPaise = spentByCategory.get(budget.category.trim().toLowerCase()) ?? 0;
    const remainingPaise = budget.limit_paise - spentPaise;
    const percentUsed = budget.limit_paise > 0 ? Math.round((spentPaise / budget.limit_paise) * 100) : 0;
    const status: BudgetUtilization["status"] =
      percentUsed >= 100 ? "exceeded" : percentUsed >= 80 ? "warning" : "ok";

    return {
      budget,
      spentPaise,
      remainingPaise,
      percentUsed,
      status,
    };
  });
}

export function mapGroupCategoryToPersonal(groupCategory: string): string {
  switch (groupCategory) {
    case "Food and dining":
      return "Food";
    case "Transportation":
      return "Transport";
    case "Accommodation":
      return "Rent";
    case "Other":
      return "Miscellaneous";
    default:
      return groupCategory;
  }
}

export function computeNextRunDate(
  currentDateYmd: string,
  interval: RecurrenceInterval,
  customDays?: number | null,
): string {
  const [y, m, d] = currentDateYmd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (interval === "monthly") {
    dt.setUTCMonth(dt.getUTCMonth() + 1);
  } else if (interval === "weekly") {
    dt.setUTCDate(dt.getUTCDate() + 7);
  } else {
    dt.setUTCDate(dt.getUTCDate() + Math.max(1, customDays ?? 30));
  }
  return dt.toISOString().slice(0, 10);
}

export function getTodayYmdIST(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export interface PeriodBucket {
  key: string;
  label: string;
  incomePaise: number;
  personalPaise: number;
  groupSharePaise: number;
  savingsPaise: number;
}

export function computeFinancePeriodSeries(params: {
  granularity: "daily" | "weekly" | "monthly" | "annual";
  incomes: IncomeTransaction[];
  personalExpenses: PersonalExpense[];
  syncedGroupTransactions: SyncedGroupTransaction[];
  linkedGroupIds: Set<string>;
}): PeriodBucket[] {
  const { granularity, incomes, personalExpenses, syncedGroupTransactions, linkedGroupIds } = params;
  const buckets = new Map<string, PeriodBucket>();

  const toKeyAndLabel = (iso: string): { key: string; label: string } => {
    const dt = new Date(iso);
    if (granularity === "daily") {
      const key = new Intl.DateTimeFormat("en-CA", {
        timeZone: APP_TIMEZONE,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(dt);
      const label = new Intl.DateTimeFormat("en-IN", {
        timeZone: APP_TIMEZONE,
        day: "2-digit",
        month: "short",
      }).format(dt);
      return { key, label };
    }
    if (granularity === "weekly") {
      const ymd = new Intl.DateTimeFormat("en-CA", {
        timeZone: APP_TIMEZONE,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(dt);
      const [yy, mm, dd] = ymd.split("-").map(Number);
      const d = new Date(Date.UTC(yy, mm - 1, dd));
      const day = d.getUTCDay();
      const diffToMonday = (day + 6) % 7;
      d.setUTCDate(d.getUTCDate() - diffToMonday);
      const wkKey = d.toISOString().slice(0, 10);
      return { key: wkKey, label: `Wk ${wkKey.slice(5)}` };
    }
    if (granularity === "annual") {
      const key = new Intl.DateTimeFormat("en-CA", {
        timeZone: APP_TIMEZONE,
        year: "numeric",
      }).format(dt);
      return { key, label: key };
    }
    const key = getMonthKeyIST(dt);
    const label = new Intl.DateTimeFormat("en-IN", {
      timeZone: APP_TIMEZONE,
      month: "short",
      year: "2-digit",
    }).format(dt);
    return { key, label };
  };

  const ensure = (key: string, label: string): PeriodBucket => {
    let b = buckets.get(key);
    if (!b) {
      b = { key, label, incomePaise: 0, personalPaise: 0, groupSharePaise: 0, savingsPaise: 0 };
      buckets.set(key, b);
    }
    return b;
  };

  for (const inc of incomes) {
    const { key, label } = toKeyAndLabel(inc.credit_date);
    ensure(key, label).incomePaise += inc.amount_paise;
  }

  for (const pe of personalExpenses) {
    if (pe.deleted_at) continue;
    const { key, label } = toKeyAndLabel(pe.expense_date);
    ensure(key, label).personalPaise += pe.amount_paise;
  }

  for (const s of syncedGroupTransactions) {
    if (s.is_deleted || s.source_type !== "expense" || !linkedGroupIds.has(s.group_id)) continue;
    const { key, label } = toKeyAndLabel(s.transaction_date);
    ensure(key, label).groupSharePaise += s.user_share_paise;
  }

  return Array.from(buckets.values())
    .map((b) => ({
      ...b,
      savingsPaise: b.incomePaise - (b.personalPaise + b.groupSharePaise),
    }))
    .sort((a, b) => a.key.localeCompare(b.key));
}
