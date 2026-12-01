export type IncomeSource =
  | "Monthly salary"
  | "Bonus"
  | "Incentives"
  | "Freelance income"
  | "Other income";

export const INCOME_SOURCES: IncomeSource[] = [
  "Monthly salary",
  "Bonus",
  "Incentives",
  "Freelance income",
  "Other income",
];

export type PersonalPaymentMethod = "UPI" | "Cash" | "Card" | "Bank transfer" | "Other";

export const PERSONAL_PAYMENT_METHODS: PersonalPaymentMethod[] = [
  "UPI",
  "Cash",
  "Card",
  "Bank transfer",
  "Other",
];

export const DEFAULT_PERSONAL_CATEGORIES = [
  "Food",
  "Groceries",
  "Transport",
  "Petrol",
  "Shopping",
  "Rent",
  "Bills",
  "Utilities",
  "Entertainment",
  "Health",
  "Fitness",
  "Travel",
  "Education",
  "Miscellaneous",
] as const;

export type RecurrenceInterval = "monthly" | "weekly" | "custom";

export interface UserFinancialProfile {
  user_id: string;
  opening_balance_paise: number;
  opening_balance_month: string;
  carry_forward_enabled: boolean;
  monthly_savings_goal_paise: number;
  created_at: string;
  updated_at: string;
}

export interface ExpenseCategoryItem {
  id: string;
  user_id: string | null;
  name: string;
  icon: string;
  is_default: boolean;
  created_at: string;
}

export interface IncomeTransaction {
  id: string;
  user_id: string;
  amount_paise: number;
  source: IncomeSource;
  credit_date: string;
  description: string;
  is_recurring: boolean;
  created_at: string;
  updated_at: string;
}

export interface PersonalExpense {
  id: string;
  user_id: string;
  amount_paise: number;
  description: string;
  category: string;
  expense_date: string;
  payment_method: PersonalPaymentMethod;
  notes: string;
  recurring_transaction_id: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MonthlyBudget {
  id: string;
  user_id: string;
  category: string;
  month_key: string;
  limit_paise: number;
  created_at: string;
  updated_at: string;
}

export interface RecurringTransaction {
  id: string;
  user_id: string;
  kind: "income" | "expense";
  title: string;
  category_or_source: string;
  amount_paise: number;
  payment_method: PersonalPaymentMethod;
  interval_type: RecurrenceInterval;
  custom_interval_days: number | null;
  next_run_date: string; // YYYY-MM-DD
  last_run_date: string | null;
  is_active: boolean;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface LinkedFinanceGroup {
  id: string;
  user_id: string;
  group_id: string;
  is_active: boolean;
  linked_at: string;
}

export interface SyncedGroupTransaction {
  id: string;
  user_id: string;
  group_id: string;
  source_type: "expense" | "settlement";
  source_expense_id: string | null;
  source_settlement_id: string | null;
  title: string;
  category: string;
  transaction_date: string;
  total_amount_paise: number;
  paid_by_user_paise: number;
  user_share_paise: number;
  owed_to_user_paise: number;
  user_owes_paise: number;
  settlement_direction: "received" | "paid" | "none";
  is_deleted: boolean;
  created_at: string;
  updated_at: string;
}

export interface MonthlyFinanceMetrics {
  monthKey: string;
  openingBalancePaise: number;
  totalIncomePaise: number;
  personalExpensesPaise: number;
  groupSharePaise: number;
  totalCombinedExpenseSharePaise: number;
  actualGroupPaidPaise: number;
  settlementsPaidPaise: number;
  settlementsReceivedPaise: number;
  receivablePaise: number;
  payablePaise: number;
  savingsPaise: number;
  availableCashBalancePaise: number;
  closingBalancePaise: number;
}

export interface BudgetUtilization {
  budget: MonthlyBudget;
  spentPaise: number;
  remainingPaise: number;
  percentUsed: number;
  status: "ok" | "warning" | "exceeded";
}
