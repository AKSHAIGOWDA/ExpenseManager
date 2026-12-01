import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useAuth } from "@/features/auth/AuthContext";
import { useAppData } from "@/features/data/AppDataContext";
import {
  computeBudgetUtilizations,
  computeMonthlyFinanceChain,
  computeNextRunDate,
  getTodayYmdIST,
} from "@/lib/finance/personalFinance";
import { getMonthKeyIST } from "@/lib/timezone";
import { supabase } from "@/lib/supabase";
import {
  DEFAULT_PERSONAL_CATEGORIES,
  type BudgetUtilization,
  type ExpenseCategoryItem,
  type IncomeSource,
  type IncomeTransaction,
  type LinkedFinanceGroup,
  type MonthlyBudget,
  type MonthlyFinanceMetrics,
  type PersonalExpense,
  type PersonalPaymentMethod,
  type RecurrenceInterval,
  type RecurringTransaction,
  type SyncedGroupTransaction,
  type UserFinancialProfile,
} from "@/types/personalFinance";

interface PersonalFinanceContextValue {
  loading: boolean;
  selectedMonthKey: string;
  setSelectedMonthKey: (mk: string) => void;
  selectedGroupFilterId: string | "all";
  setSelectedGroupFilterId: (id: string | "all") => void;
  financialProfile: UserFinancialProfile | null;
  categories: ExpenseCategoryItem[];
  allCategoryNames: string[];
  incomes: IncomeTransaction[];
  personalExpenses: PersonalExpense[];
  budgets: MonthlyBudget[];
  recurringTransactions: RecurringTransaction[];
  linkedGroups: LinkedFinanceGroup[];
  linkedGroupIds: Set<string>;
  syncedGroupTransactions: SyncedGroupTransaction[];
  monthlyMetrics: MonthlyFinanceMetrics;
  budgetUtilizations: BudgetUtilization[];
  refreshFinance: () => Promise<void>;
  updateFinancialProfile: (input: {
    openingBalancePaise: number;
    openingBalanceMonth: string;
    carryForwardEnabled: boolean;
    monthlySavingsGoalPaise?: number;
  }) => Promise<void>;
  addIncome: (input: {
    amountPaise: number;
    source: IncomeSource;
    creditDate: string;
    description: string;
    isRecurring: boolean;
  }) => Promise<void>;
  deleteIncome: (id: string) => Promise<void>;
  addPersonalExpense: (input: {
    amountPaise: number;
    description: string;
    category: string;
    expenseDate: string;
    paymentMethod: PersonalPaymentMethod;
    notes?: string;
  }) => Promise<void>;
  deletePersonalExpense: (id: string) => Promise<void>;
  addCustomCategory: (name: string) => Promise<void>;
  upsertBudget: (input: {
    category: string;
    monthKey: string;
    limitPaise: number;
  }) => Promise<void>;
  deleteBudget: (id: string) => Promise<void>;
  addRecurringTransaction: (input: {
    kind: "income" | "expense";
    title: string;
    categoryOrSource: string;
    amountPaise: number;
    paymentMethod: PersonalPaymentMethod;
    intervalType: RecurrenceInterval;
    customIntervalDays?: number | null;
    nextRunDate: string;
    notes?: string;
  }) => Promise<void>;
  toggleRecurringTransaction: (id: string, isActive: boolean) => Promise<void>;
  deleteRecurringTransaction: (id: string) => Promise<void>;
  processDueRecurringTransactions: () => Promise<number>;
  linkGroup: (groupId: string) => Promise<void>;
  unlinkGroup: (groupId: string) => Promise<void>;
  syncAllLinkedGroups: () => Promise<void>;
}

const PersonalFinanceContext = createContext<PersonalFinanceContextValue | undefined>(undefined);

export function PersonalFinanceProvider({ children }: { children: React.ReactNode }) {
  const { user, configured } = useAuth();
  const { expenses: groupExpenses, settlements: groupSettlements } = useAppData();

  const [loading, setLoading] = useState(true);
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(() =>
    getMonthKeyIST(new Date()),
  );
  const [selectedGroupFilterId, setSelectedGroupFilterId] = useState<string | "all">("all");

  const [financialProfile, setFinancialProfile] = useState<UserFinancialProfile | null>(null);
  const [categories, setCategories] = useState<ExpenseCategoryItem[]>([]);
  const [incomes, setIncomes] = useState<IncomeTransaction[]>([]);
  const [personalExpenses, setPersonalExpenses] = useState<PersonalExpense[]>([]);
  const [budgets, setBudgets] = useState<MonthlyBudget[]>([]);
  const [recurringTransactions, setRecurringTransactions] = useState<RecurringTransaction[]>([]);
  const [linkedGroups, setLinkedGroups] = useState<LinkedFinanceGroup[]>([]);
  const [syncedGroupTransactions, setSyncedGroupTransactions] = useState<SyncedGroupTransaction[]>(
    [],
  );

  const refreshFinance = useCallback(async () => {
    if (!user || !configured) {
      setLoading(false);
      return;
    }

    const [
      profRes,
      catRes,
      incRes,
      peRes,
      budRes,
      recRes,
      linkRes,
      syncRes,
    ] = await Promise.all([
      supabase
        .from("user_financial_profiles")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase.from("expense_categories").select("*").order("is_default", { ascending: false }),
      supabase
        .from("income_transactions")
        .select("*")
        .eq("user_id", user.id)
        .order("credit_date", { ascending: false }),
      supabase
        .from("personal_expenses")
        .select("*")
        .eq("user_id", user.id)
        .is("deleted_at", null)
        .order("expense_date", { ascending: false }),
      supabase.from("monthly_budgets").select("*").eq("user_id", user.id),
      supabase
        .from("recurring_transactions")
        .select("*")
        .eq("user_id", user.id)
        .order("next_run_date", { ascending: true }),
      supabase.from("linked_finance_groups").select("*").eq("user_id", user.id),
      supabase
        .from("synced_group_transactions")
        .select("*")
        .eq("user_id", user.id)
        .eq("is_deleted", false)
        .order("transaction_date", { ascending: false }),
    ]);

    if (!profRes.error) {
      setFinancialProfile((profRes.data as UserFinancialProfile | null) ?? null);
    }
    if (!catRes.error && catRes.data) {
      setCategories(catRes.data as ExpenseCategoryItem[]);
    }
    if (!incRes.error && incRes.data) {
      setIncomes(incRes.data as IncomeTransaction[]);
    }
    if (!peRes.error && peRes.data) {
      setPersonalExpenses(peRes.data as PersonalExpense[]);
    }
    if (!budRes.error && budRes.data) {
      setBudgets(budRes.data as MonthlyBudget[]);
    }
    if (!recRes.error && recRes.data) {
      setRecurringTransactions(recRes.data as RecurringTransaction[]);
    }
    if (!linkRes.error && linkRes.data) {
      setLinkedGroups(linkRes.data as LinkedFinanceGroup[]);
    }
    if (!syncRes.error && syncRes.data) {
      setSyncedGroupTransactions(syncRes.data as SyncedGroupTransaction[]);
    }

    setLoading(false);
  }, [user, configured]);

  useEffect(() => {
    refreshFinance();
  }, [refreshFinance]);

  // Realtime subscription for all Personal Finance tables
  useEffect(() => {
    if (!user || !configured) return;

    const channel = supabase
      .channel(`personal-finance-${user.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "income_transactions", filter: `user_id=eq.${user.id}` },
        () => refreshFinance(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "personal_expenses", filter: `user_id=eq.${user.id}` },
        () => refreshFinance(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "monthly_budgets", filter: `user_id=eq.${user.id}` },
        () => refreshFinance(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "recurring_transactions", filter: `user_id=eq.${user.id}` },
        () => refreshFinance(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "linked_finance_groups", filter: `user_id=eq.${user.id}` },
        () => refreshFinance(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "synced_group_transactions", filter: `user_id=eq.${user.id}` },
        () => refreshFinance(),
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, configured, refreshFinance]);

  // Re-fetch synced transactions whenever upstream Splitwise group expenses/settlements update
  useEffect(() => {
    if (!user || !configured) return;
    if (linkedGroups.some((g) => g.is_active)) {
      refreshFinance();
    }
  }, [groupExpenses.length, groupSettlements.length, user, configured]); // eslint-disable-line react-hooks/exhaustive-deps

  const linkedGroupIds = useMemo(
    () => new Set(linkedGroups.filter((g) => g.is_active).map((g) => g.group_id)),
    [linkedGroups],
  );

  const allCategoryNames = useMemo(() => {
    const set = new Set<string>(DEFAULT_PERSONAL_CATEGORIES);
    for (const c of categories) {
      set.add(c.name);
    }
    return Array.from(set);
  }, [categories]);

  const monthlyMetrics = useMemo(
    () =>
      computeMonthlyFinanceChain({
        targetMonthKey: selectedMonthKey,
        profile: financialProfile,
        incomes,
        personalExpenses,
        syncedGroupTransactions,
        linkedGroupIds,
        selectedGroupFilterId,
      }),
    [
      selectedMonthKey,
      financialProfile,
      incomes,
      personalExpenses,
      syncedGroupTransactions,
      linkedGroupIds,
      selectedGroupFilterId,
    ],
  );

  const budgetUtilizations = useMemo(
    () =>
      computeBudgetUtilizations({
        monthKey: selectedMonthKey,
        budgets,
        personalExpenses,
        syncedGroupTransactions,
        linkedGroupIds,
      }),
    [selectedMonthKey, budgets, personalExpenses, syncedGroupTransactions, linkedGroupIds],
  );

  const updateFinancialProfile: PersonalFinanceContextValue["updateFinancialProfile"] = async (
    input,
  ) => {
    if (!user) throw new Error("Not authenticated");
    const { error } = await supabase.from("user_financial_profiles").upsert(
      {
        user_id: user.id,
        opening_balance_paise: input.openingBalancePaise,
        opening_balance_month: input.openingBalanceMonth,
        carry_forward_enabled: input.carryForwardEnabled,
        monthly_savings_goal_paise: input.monthlySavingsGoalPaise ?? 0,
      },
      { onConflict: "user_id" },
    );
    if (error) throw new Error(error.message);
    await refreshFinance();
  };

  const addIncome: PersonalFinanceContextValue["addIncome"] = async (input) => {
    if (!user) throw new Error("Not authenticated");
    const { error } = await supabase.from("income_transactions").insert({
      user_id: user.id,
      amount_paise: input.amountPaise,
      source: input.source,
      credit_date: input.creditDate,
      description: input.description,
      is_recurring: input.isRecurring,
    });
    if (error) throw new Error(error.message);

    if (input.isRecurring) {
      const creditYmd = input.creditDate.slice(0, 10);
      await supabase.from("recurring_transactions").insert({
        user_id: user.id,
        kind: "income",
        title: input.description || input.source,
        category_or_source: input.source,
        amount_paise: input.amountPaise,
        payment_method: "Bank transfer",
        interval_type: "monthly",
        next_run_date: computeNextRunDate(creditYmd, "monthly"),
        last_run_date: creditYmd,
        is_active: true,
      });
    }

    await refreshFinance();
  };

  const deleteIncome = async (id: string) => {
    const { error } = await supabase.from("income_transactions").delete().eq("id", id);
    if (error) throw new Error(error.message);
    await refreshFinance();
  };

  const addPersonalExpense: PersonalFinanceContextValue["addPersonalExpense"] = async (input) => {
    if (!user) throw new Error("Not authenticated");
    const { error } = await supabase.from("personal_expenses").insert({
      user_id: user.id,
      amount_paise: input.amountPaise,
      description: input.description,
      category: input.category,
      expense_date: input.expenseDate,
      payment_method: input.paymentMethod,
      notes: input.notes ?? "",
    });
    if (error) throw new Error(error.message);
    await refreshFinance();
  };

  const deletePersonalExpense = async (id: string) => {
    const { error } = await supabase
      .from("personal_expenses")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id);
    if (error) throw new Error(error.message);
    await refreshFinance();
  };

  const addCustomCategory = async (name: string) => {
    if (!user) throw new Error("Not authenticated");
    const trimmed = name.trim();
    if (!trimmed) throw new Error("Category name is required");
    const { error } = await supabase.from("expense_categories").insert({
      user_id: user.id,
      name: trimmed,
      icon: "tag",
      is_default: false,
    });
    if (error) throw new Error(error.message);
    await refreshFinance();
  };

  const upsertBudget: PersonalFinanceContextValue["upsertBudget"] = async (input) => {
    if (!user) throw new Error("Not authenticated");
    const { error } = await supabase.from("monthly_budgets").upsert(
      {
        user_id: user.id,
        category: input.category,
        month_key: input.monthKey,
        limit_paise: input.limitPaise,
      },
      { onConflict: "user_id,category,month_key" },
    );
    if (error) throw new Error(error.message);
    await refreshFinance();
  };

  const deleteBudget = async (id: string) => {
    const { error } = await supabase.from("monthly_budgets").delete().eq("id", id);
    if (error) throw new Error(error.message);
    await refreshFinance();
  };

  const addRecurringTransaction: PersonalFinanceContextValue["addRecurringTransaction"] = async (
    input,
  ) => {
    if (!user) throw new Error("Not authenticated");
    const { error } = await supabase.from("recurring_transactions").insert({
      user_id: user.id,
      kind: input.kind,
      title: input.title,
      category_or_source: input.categoryOrSource,
      amount_paise: input.amountPaise,
      payment_method: input.paymentMethod,
      interval_type: input.intervalType,
      custom_interval_days: input.customIntervalDays ?? null,
      next_run_date: input.nextRunDate,
      is_active: true,
      notes: input.notes ?? "",
    });
    if (error) throw new Error(error.message);
    await refreshFinance();
  };

  const toggleRecurringTransaction = async (id: string, isActive: boolean) => {
    const { error } = await supabase
      .from("recurring_transactions")
      .update({ is_active: isActive })
      .eq("id", id);
    if (error) throw new Error(error.message);
    await refreshFinance();
  };

  const deleteRecurringTransaction = async (id: string) => {
    const { error } = await supabase.from("recurring_transactions").delete().eq("id", id);
    if (error) throw new Error(error.message);
    await refreshFinance();
  };

  const processDueRecurringTransactions = async (): Promise<number> => {
    if (!user) return 0;
    const today = getTodayYmdIST();
    const due = recurringTransactions.filter((r) => r.is_active && r.next_run_date <= today);
    let processed = 0;

    for (const r of due) {
      const isoDate = `${r.next_run_date}T09:00:00+05:30`;
      if (r.kind === "income") {
        await supabase.from("income_transactions").insert({
          user_id: user.id,
          amount_paise: r.amount_paise,
          source: r.category_or_source,
          credit_date: isoDate,
          description: `${r.title} (Recurring)`,
          is_recurring: true,
        });
      } else {
        await supabase.from("personal_expenses").insert({
          user_id: user.id,
          amount_paise: r.amount_paise,
          description: r.title,
          category: r.category_or_source,
          expense_date: isoDate,
          payment_method: r.payment_method,
          notes: r.notes || "Auto-logged recurring expense",
          recurring_transaction_id: r.id,
        });
      }

      const nextDate = computeNextRunDate(
        r.next_run_date,
        r.interval_type,
        r.custom_interval_days,
      );
      await supabase
        .from("recurring_transactions")
        .update({ last_run_date: r.next_run_date, next_run_date: nextDate })
        .eq("id", r.id);

      processed++;
    }

    if (processed > 0) {
      await refreshFinance();
    }
    return processed;
  };

  const linkGroup = async (groupId: string) => {
    const { error } = await supabase.rpc("sync_user_linked_group_tx", {
      p_group_id: groupId,
    });
    if (error) throw new Error(error.message);
    await refreshFinance();
  };

  const unlinkGroup = async (groupId: string) => {
    if (!user) throw new Error("Not authenticated");
    const { error } = await supabase
      .from("linked_finance_groups")
      .update({ is_active: false })
      .eq("user_id", user.id)
      .eq("group_id", groupId);
    if (error) throw new Error(error.message);
    if (selectedGroupFilterId === groupId) {
      setSelectedGroupFilterId("all");
    }
    await refreshFinance();
  };

  const syncAllLinkedGroups = async () => {
    for (const gid of linkedGroupIds) {
      await supabase.rpc("sync_user_linked_group_tx", { p_group_id: gid });
    }
    await refreshFinance();
  };

  return (
    <PersonalFinanceContext.Provider
      value={{
        loading,
        selectedMonthKey,
        setSelectedMonthKey,
        selectedGroupFilterId,
        setSelectedGroupFilterId,
        financialProfile,
        categories,
        allCategoryNames,
        incomes,
        personalExpenses,
        budgets,
        recurringTransactions,
        linkedGroups,
        linkedGroupIds,
        syncedGroupTransactions,
        monthlyMetrics,
        budgetUtilizations,
        refreshFinance,
        updateFinancialProfile,
        addIncome,
        deleteIncome,
        addPersonalExpense,
        deletePersonalExpense,
        addCustomCategory,
        upsertBudget,
        deleteBudget,
        addRecurringTransaction,
        toggleRecurringTransaction,
        deleteRecurringTransaction,
        processDueRecurringTransactions,
        linkGroup,
        unlinkGroup,
        syncAllLinkedGroups,
      }}
    >
      {children}
    </PersonalFinanceContext.Provider>
  );
}

export function usePersonalFinance() {
  const ctx = useContext(PersonalFinanceContext);
  if (!ctx) throw new Error("usePersonalFinance must be used within PersonalFinanceProvider");
  return ctx;
}
