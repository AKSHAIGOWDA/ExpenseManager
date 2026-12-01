import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  computeBudgetUtilizations,
  computeMonthlyFinanceChain,
  computeNextRunDate,
} from "@/lib/finance/personalFinance";
import type {
  IncomeTransaction,
  MonthlyBudget,
  PersonalExpense,
  SyncedGroupTransaction,
  UserFinancialProfile,
} from "@/types/personalFinance";

describe("Personal Finance Engine", () => {
  const profile: UserFinancialProfile = {
    user_id: "u1",
    opening_balance_paise: 100000, // ₹1,000.00
    opening_balance_month: "2026-11",
    carry_forward_enabled: true,
    monthly_savings_goal_paise: 0,
    created_at: "2026-11-01T00:00:00Z",
    updated_at: "2026-11-01T00:00:00Z",
  };

  const incomes: IncomeTransaction[] = [
    {
      id: "inc-1",
      user_id: "u1",
      amount_paise: 500000, // ₹5,000.00
      source: "Monthly salary",
      credit_date: "2026-11-05T10:00:00+05:30",
      description: "Nov Salary",
      is_recurring: true,
      created_at: "2026-11-05T10:00:00Z",
      updated_at: "2026-11-05T10:00:00Z",
    },
  ];

  const personalExpenses: PersonalExpense[] = [
    {
      id: "pe-1",
      user_id: "u1",
      amount_paise: 120000, // ₹1,200.00
      description: "Groceries",
      category: "Groceries",
      expense_date: "2026-11-10T12:00:00+05:30",
      payment_method: "UPI",
      notes: "",
      recurring_transaction_id: null,
      deleted_at: null,
      created_at: "2026-11-10T12:00:00Z",
      updated_at: "2026-11-10T12:00:00Z",
    },
  ];

  const syncedGroupTransactions: SyncedGroupTransaction[] = [
    {
      id: "sgt-1",
      user_id: "u1",
      group_id: "g1",
      source_type: "expense",
      source_expense_id: "exp-1",
      source_settlement_id: null,
      title: "Group Dinner",
      category: "Food and dining",
      transaction_date: "2026-11-12T20:00:00+05:30",
      total_amount_paise: 200000, // ₹2,000 total
      paid_by_user_paise: 200000, // User paid ₹2,000 cash
      user_share_paise: 100000, // User's share is ₹1,000
      owed_to_user_paise: 100000, // Friends owe user ₹1,000
      user_owes_paise: 0,
      settlement_direction: "none",
      is_deleted: false,
      created_at: "2026-11-12T20:00:00Z",
      updated_at: "2026-11-12T20:00:00Z",
    },
    {
      id: "sgt-2",
      user_id: "u1",
      group_id: "g1",
      source_type: "settlement",
      source_expense_id: null,
      source_settlement_id: "set-1",
      title: "Settlement Received",
      category: "Settlement",
      transaction_date: "2026-11-15T14:00:00+05:30",
      total_amount_paise: 40000, // Friend settled ₹400 back
      paid_by_user_paise: 0,
      user_share_paise: 0,
      owed_to_user_paise: 0,
      user_owes_paise: 0,
      settlement_direction: "received",
      is_deleted: false,
      created_at: "2026-11-15T14:00:00Z",
      updated_at: "2026-11-15T14:00:00Z",
    },
  ];

  it("separates cash balance from group share and accounts for settlements", () => {
    const nov = computeMonthlyFinanceChain({
      targetMonthKey: "2026-11",
      profile,
      incomes,
      personalExpenses,
      syncedGroupTransactions,
      linkedGroupIds: new Set(["g1"]),
    });

    expect(nov.openingBalancePaise).toBe(100000);
    expect(nov.totalIncomePaise).toBe(500000);
    expect(nov.personalExpensesPaise).toBe(120000);
    expect(nov.groupSharePaise).toBe(100000);
    expect(nov.actualGroupPaidPaise).toBe(200000);
    expect(nov.settlementsReceivedPaise).toBe(40000);

    // Cash = 1000 + 5000 - 1200 - 2000 (paid) + 400 (received) = 3200 (320000 paise)
    expect(nov.availableCashBalancePaise).toBe(320000);

    // Net receivable = 1000 - 400 = 600 (60000 paise)
    expect(nov.receivablePaise).toBe(60000);
    expect(nov.payablePaise).toBe(0);

    // Net savings (income - personal - group share) = 5000 - 1200 - 1000 = 2800 (280000 paise)
    expect(nov.savingsPaise).toBe(280000);
  });

  it("carries forward closing balance to the next month", () => {
    const dec = computeMonthlyFinanceChain({
      targetMonthKey: "2026-12",
      profile,
      incomes,
      personalExpenses,
      syncedGroupTransactions,
      linkedGroupIds: new Set(["g1"]),
    });

    expect(dec.openingBalancePaise).toBe(320000);
    expect(dec.availableCashBalancePaise).toBe(320000);
  });

  it("computes budget utilization and alert thresholds accurately", () => {
    const budgets: MonthlyBudget[] = [
      {
        id: "b1",
        user_id: "u1",
        category: "Food",
        month_key: "2026-11",
        limit_paise: 100000, // ₹1,000 limit; ₹1,000 group food share => 100% exceeded
        created_at: "2026-11-01T00:00:00Z",
        updated_at: "2026-11-01T00:00:00Z",
      },
      {
        id: "b2",
        user_id: "u1",
        category: "Groceries",
        month_key: "2026-11",
        limit_paise: 140000, // ₹1,400 limit; ₹1,200 spent => 86% warning
        created_at: "2026-11-01T00:00:00Z",
        updated_at: "2026-11-01T00:00:00Z",
      },
    ];

    const utils = computeBudgetUtilizations({
      monthKey: "2026-11",
      budgets,
      personalExpenses,
      syncedGroupTransactions,
      linkedGroupIds: new Set(["g1"]),
    });

    const food = utils.find((u) => u.budget.category === "Food")!;
    const groceries = utils.find((u) => u.budget.category === "Groceries")!;

    expect(food.spentPaise).toBe(100000);
    expect(food.status).toBe("exceeded");
    expect(groceries.spentPaise).toBe(120000);
    expect(groceries.status).toBe("warning");
  });

  it("advances recurring dates for monthly, weekly, and custom intervals", () => {
    expect(computeNextRunDate("2026-11-05", "monthly")).toBe("2026-12-05");
    expect(computeNextRunDate("2026-11-05", "weekly")).toBe("2026-11-12");
    expect(computeNextRunDate("2026-11-05", "custom", 10)).toBe("2026-11-15");
  });

  it("enforces strict per-user RLS and unique group sync constraints in migration 0006", () => {
    const sqlPath = path.resolve(
      process.cwd(),
      "supabase/migrations/0006_personal_finance.sql",
    );
    const sql = fs.readFileSync(sqlPath, "utf8");

    expect(sql).toContain("ALTER TABLE public.user_financial_profiles ENABLE ROW LEVEL SECURITY;");
    expect(sql).toContain("ALTER TABLE public.personal_expenses ENABLE ROW LEVEL SECURITY;");
    expect(sql).toContain("ALTER TABLE public.income_transactions ENABLE ROW LEVEL SECURITY;");
    expect(sql).toContain("ALTER TABLE public.synced_group_transactions ENABLE ROW LEVEL SECURITY;");
    expect(sql).toContain("user_id = auth.uid()");
    expect(sql).toContain("UNIQUE (user_id, source_expense_id)");
    expect(sql).toContain("UNIQUE (user_id, source_settlement_id)");
  });
});
