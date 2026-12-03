export type GroupCategory = "Friends" | "Travel" | "Home" | "Events" | "Custom";

export type ExpenseCategory =
  | "Food and dining"
  | "Groceries"
  | "Fruits & Vegetables"
  | "Transportation"
  | "Shopping"
  | "Accommodation"
  | "Entertainment"
  | "Utilities"
  | "Travel"
  | "Other";

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  "Food and dining",
  "Groceries",
  "Fruits & Vegetables",
  "Transportation",
  "Shopping",
  "Accommodation",
  "Entertainment",
  "Utilities",
  "Travel",
  "Other",
];

export const GROUP_CATEGORIES: GroupCategory[] = [
  "Friends",
  "Travel",
  "Home",
  "Events",
  "Custom",
];

export type SplitType = "equal" | "exact" | "percentage" | "custom";

export type PaymentMethod = "UPI" | "Cash" | "Bank transfer" | "Other";

export const PAYMENT_METHODS: PaymentMethod[] = ["UPI", "Cash", "Bank transfer", "Other"];

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  upi_id: string | null;
  role: "admin" | "member";
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Group {
  id: string;
  name: string;
  description: string;
  category: GroupCategory;
  icon: string;
  image_url: string | null;
  created_by: string;
  simplify_debts?: boolean;
  is_archived: boolean;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface GroupMember {
  id: string;
  group_id: string;
  user_id: string;
  role: "creator" | "admin" | "member";
  status: "active" | "removed" | "left";
  invited_by: string | null;
  joined_at: string;
  left_at: string | null;
  profile?: Profile;
}

export interface Invitation {
  id: string;
  invite_type: "platform" | "group";
  group_id: string | null;
  email: string | null;
  invited_by: string;
  status: "pending" | "accepted" | "expired" | "revoked";
  expires_at: string;
  accepted_by: string | null;
  accepted_at: string | null;
  created_at: string;
}

export interface ExpenseSplit {
  id?: string;
  expense_id?: string;
  user_id: string;
  share_paise: number;
  percentage_bps?: number | null;
  share_weight?: number | null;
}

export interface Expense {
  id: string;
  group_id: string;
  client_request_id: string | null;
  title: string;
  description: string;
  amount_paise: number;
  category: ExpenseCategory;
  split_type: SplitType;
  paid_by: string;
  expense_date: string;
  receipt_path: string | null;
  created_by: string;
  updated_by: string | null;
  version: number;
  deleted_at: string | null;
  deleted_by: string | null;
  created_at: string;
  updated_at: string;
  expense_splits?: ExpenseSplit[];
}

export interface ExpenseComment {
  id: string;
  expense_id: string;
  user_id: string;
  body: string;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Settlement {
  id: string;
  group_id: string;
  client_request_id: string | null;
  from_user_id: string;
  to_user_id: string;
  amount_paise: number;
  payment_method: PaymentMethod;
  upi_reference: string | null;
  note: string;
  settled_at: string;
  status: "completed" | "cancelled";
  created_by: string;
  cancelled_at: string | null;
  cancelled_by: string | null;
  cancellation_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface ActivityLog {
  id: string;
  group_id: string | null;
  actor_id: string;
  action: string;
  entity_type: string;
  entity_id: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  group_id: string | null;
  actor_id: string | null;
  activity_id: string | null;
  type: string;
  title: string;
  body: string;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface UserGroupBalance {
  userId: string;
  paidPaise: number;
  sharePaise: number;
  settlementsSentPaise: number;
  settlementsReceivedPaise: number;
  netBalancePaise: number;
}

export interface SimplifiedDebt {
  fromUserId: string;
  toUserId: string;
  amountPaise: number;
}

export interface PersonalSummary {
  totalPaidPaise: number;
  totalSharePaise: number;
  owedToYouPaise: number;
  youOwePaise: number;
  netBalancePaise: number;
}
