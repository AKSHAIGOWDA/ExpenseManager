import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useAuth } from "@/features/auth/AuthContext";
import {
  calculateGroupBalances,
  calculatePersonalSummary,
} from "@/lib/finance/balances";
import { computePairwiseDebts, simplifyDebts } from "@/lib/finance/simplify";
import { hasVapidPublicKey, syncPushSubscription } from "@/lib/notifications/webPush";
import {
  enqueueOfflineMutation,
  listOfflineMutations,
  removeOfflineMutation,
  type OfflineMutation,
  type QueuedExpensePayload,
  type QueuedSettlementPayload,
} from "@/lib/offline/db";
import { flushOfflineQueue, isLikelyNetworkError } from "@/lib/offline/sync";
import { supabase } from "@/lib/supabase";
import type {
  ActivityLog,
  Expense,
  ExpenseCategory,
  ExpenseSplit,
  Group,
  GroupCategory,
  GroupMember,
  NotificationItem,
  PaymentMethod,
  PersonalSummary,
  Profile,
  Settlement,
  SimplifiedDebt,
  SplitType,
  UserGroupBalance,
} from "@/types/domain";
import { useToast } from "@/components/ui/toast";

interface CreateExpenseInput {
  groupId: string;
  title: string;
  description: string;
  amountPaise: number;
  category: ExpenseCategory;
  splitType: SplitType;
  paidBy: string;
  expenseDate: string;
  receiptFile?: File | null;
  receiptPath?: string | null;
  splits: ExpenseSplit[];
}

interface UpdateExpenseInput extends CreateExpenseInput {
  expenseId: string;
  expectedVersion: number;
}

interface RecordSettlementInput {
  groupId: string;
  fromUserId: string;
  toUserId: string;
  amountPaise: number;
  paymentMethod: PaymentMethod;
  upiReference?: string;
  note?: string;
  settledAt?: string;
}

interface AppDataContextValue {
  loading: boolean;
  isOnline: boolean;
  pendingMutations: OfflineMutation[];
  groups: Group[];
  membersByGroup: Record<string, GroupMember[]>;
  profilesById: Record<string, Profile>;
  expenses: Expense[];
  settlements: Settlement[];
  activityLogs: ActivityLog[];
  notifications: NotificationItem[];
  unreadCount: number;
  balancesByGroup: Record<string, UserGroupBalance[]>;
  simplifiedByGroup: Record<string, SimplifiedDebt[]>;
  personalSummary: PersonalSummary;
  refreshAll: () => Promise<void>;
  syncNow: () => Promise<void>;
  dismissFailedMutation: (clientRequestId: string) => Promise<void>;
  createGroup: (input: {
    name: string;
    description: string;
    category: GroupCategory;
    icon: string;
  }) => Promise<Group>;
  updateGroup: (
    groupId: string,
    input: {
      name: string;
      description: string;
      category: GroupCategory;
      icon: string;
      simplify_debts?: boolean;
    },
  ) => Promise<void>;
  toggleSimplifyDebts: (groupId: string, enabled: boolean) => Promise<void>;
  archiveGroup: (groupId: string, archived: boolean) => Promise<void>;
  deleteGroup: (groupId: string) => Promise<void>;
  removeMember: (groupId: string, userId: string) => Promise<void>;
  createExpense: (input: CreateExpenseInput) => Promise<{ queuedOffline: boolean }>;
  updateExpense: (input: UpdateExpenseInput) => Promise<void>;
  deleteExpense: (expenseId: string) => Promise<void>;
  recordSettlement: (input: RecordSettlementInput) => Promise<{ queuedOffline: boolean }>;
  cancelSettlement: (settlementId: string, reason: string) => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
}

const SIMPLIFY_PREFS_KEY = "khataflow_simplify_debts_prefs";

function readSimplifyDebtsPrefs(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(SIMPLIFY_PREFS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

function writeSimplifyDebtsPref(groupId: string, enabled: boolean): void {
  try {
    const prefs = readSimplifyDebtsPrefs();
    prefs[groupId] = enabled;
    localStorage.setItem(SIMPLIFY_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

const AppDataContext = createContext<AppDataContextValue | undefined>(undefined);

export function AppDataProvider({ children }: { children: React.ReactNode }) {
  const { user, profile, configured } = useAuth();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [pendingMutations, setPendingMutations] = useState<OfflineMutation[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [membersByGroup, setMembersByGroup] = useState<Record<string, GroupMember[]>>({});
  const [profilesById, setProfilesById] = useState<Record<string, Profile>>({});
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const reloadOfflineQueue = useCallback(async () => {
    try {
      const items = await listOfflineMutations();
      setPendingMutations(items);
    } catch {
      setPendingMutations([]);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    if (!user || !configured) {
      setGroups([]);
      setMembersByGroup({});
      setExpenses([]);
      setSettlements([]);
      setActivityLogs([]);
      setNotifications([]);
      setLoading(false);
      return;
    }

    try {
      const [
        groupsRes,
        membersRes,
        profilesRes,
        expensesRes,
        settlementsRes,
        activityRes,
        notificationsRes,
      ] = await Promise.all([
        supabase.from("groups").select("*").order("created_at", { ascending: false }),
        supabase.from("group_members").select("*").eq("status", "active"),
        supabase.from("profiles").select("*"),
        supabase
          .from("expenses")
          .select("*, expense_splits(*)")
          .is("deleted_at", null)
          .order("expense_date", { ascending: false }),
        supabase
          .from("settlements")
          .select("*")
          .order("settled_at", { ascending: false }),
        supabase
          .from("activity_logs")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(100),
        supabase
          .from("notifications")
          .select("*")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(60),
      ]);

      const profMap: Record<string, Profile> = {};
      for (const p of (profilesRes.data ?? []) as Profile[]) {
        profMap[p.id] = p;
      }
      if (profile) profMap[profile.id] = profile;

      const memberMap: Record<string, GroupMember[]> = {};
      for (const m of (membersRes.data ?? []) as GroupMember[]) {
        const enriched = { ...m, profile: profMap[m.user_id] };
        if (!memberMap[m.group_id]) memberMap[m.group_id] = [];
        memberMap[m.group_id].push(enriched);
      }

      setProfilesById(profMap);
      setMembersByGroup(memberMap);
      const localPrefs = readSimplifyDebtsPrefs();
      const loadedGroups = ((groupsRes.data ?? []) as Group[]).map((g) => ({
        ...g,
        simplify_debts:
          typeof g.simplify_debts === "boolean"
            ? g.simplify_debts
            : (localPrefs[g.id] ?? true),
      }));
      setGroups(loadedGroups);
      setExpenses((expensesRes.data ?? []) as Expense[]);
      setSettlements((settlementsRes.data ?? []) as Settlement[]);
      setActivityLogs((activityRes.data ?? []) as ActivityLog[]);
      setNotifications((notificationsRes.data ?? []) as NotificationItem[]);
    } catch (err) {
      if (!isLikelyNetworkError(err)) {
        toast({
          title: "Could not refresh data",
          description: err instanceof Error ? err.message : "Unknown error",
          variant: "error",
        });
      }
    } finally {
      setLoading(false);
    }
  }, [user, profile, configured, toast]);

  const syncNow = useCallback(async () => {
    if (!user || !configured || !navigator.onLine) return;
    const { synced, failed } = await flushOfflineQueue();
    await reloadOfflineQueue();
    if (synced > 0) {
      toast({
        title: `Synced ${synced} offline ${synced === 1 ? "item" : "items"}`,
        variant: "success",
      });
      await refreshAll();
    } else if (failed > 0) {
      toast({
        title: "Some offline items need attention",
        description: "Open the offline queue banner to review.",
        variant: "error",
      });
    }
  }, [user, configured, reloadOfflineQueue, refreshAll, toast]);

  useEffect(() => {
    reloadOfflineQueue();
    const handleOnline = () => {
      setIsOnline(true);
      syncNow();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [reloadOfflineQueue, syncNow]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  // Sync Web Push subscription automatically if user already granted permission
  useEffect(() => {
    if (!user || !configured) return;
    syncPushSubscription(user.id).catch(() => {
      // Ignore if migration 0009 or VAPID key is not yet configured
    });
  }, [user, configured]);

  // Real-time cross-device sync
  useEffect(() => {
    if (!user || !configured) return;

    const channel = supabase
      .channel(`expensemanager-realtime-${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "expenses" }, () => {
        refreshAll();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "expense_splits" }, () => {
        refreshAll();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "settlements" }, () => {
        refreshAll();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "groups" }, () => {
        refreshAll();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "group_members" }, () => {
        refreshAll();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "activity_logs" }, () => {
        refreshAll();
      })
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${user.id}` },
        (payload) => {
          if (payload.eventType === "INSERT" && payload.new) {
            const n = payload.new as NotificationItem;
            toast({
              title: n.title || "New group activity",
              description: n.body || undefined,
            });
            if (
              !hasVapidPublicKey() &&
              typeof window !== "undefined" &&
              "Notification" in window &&
              Notification.permission === "granted"
            ) {
              const opts = {
                body: n.body || undefined,
                icon: "/icons/icon-192.svg",
                tag: n.id,
              };
              if ("serviceWorker" in navigator) {
                navigator.serviceWorker.ready
                  .then((reg) => reg.showNotification(n.title || "KhataFlow", opts))
                  .catch(() => {
                    try {
                      new Notification(n.title || "KhataFlow", opts);
                    } catch {
                      // ignore
                    }
                  });
              } else {
                try {
                  new Notification(n.title || "KhataFlow", opts);
                } catch {
                  // ignore
                }
              }
            }
          }
          refreshAll();
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, configured, refreshAll, toast]);

  const balancesByGroup = useMemo(() => {
    const out: Record<string, UserGroupBalance[]> = {};
    for (const group of groups) {
      const memberIds = (membersByGroup[group.id] ?? []).map((m) => m.user_id);
      const groupExpenses = expenses.filter((e) => e.group_id === group.id);
      const groupSettlements = settlements.filter((s) => s.group_id === group.id);
      out[group.id] = calculateGroupBalances(memberIds, groupExpenses, groupSettlements);
    }
    return out;
  }, [groups, membersByGroup, expenses, settlements]);

  const simplifiedByGroup = useMemo(() => {
    const out: Record<string, SimplifiedDebt[]> = {};
    for (const group of groups) {
      const simplifyEnabled = group.simplify_debts !== false;
      if (simplifyEnabled) {
        out[group.id] = simplifyDebts(balancesByGroup[group.id] ?? []);
      } else {
        const groupExpenses = expenses.filter((e) => e.group_id === group.id);
        const groupSettlements = settlements.filter((s) => s.group_id === group.id);
        out[group.id] = computePairwiseDebts(groupExpenses, groupSettlements);
      }
    }
    return out;
  }, [groups, balancesByGroup, expenses, settlements]);

  const personalSummary = useMemo(() => {
    if (!user) {
      return {
        totalPaidPaise: 0,
        totalSharePaise: 0,
        owedToYouPaise: 0,
        youOwePaise: 0,
        netBalancePaise: 0,
      };
    }
    return calculatePersonalSummary(user.id, Object.values(balancesByGroup));
  }, [user, balancesByGroup]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications],
  );

  const dismissFailedMutation = async (clientRequestId: string) => {
    await removeOfflineMutation(clientRequestId);
    await reloadOfflineQueue();
  };

  const createGroup = async (input: {
    name: string;
    description: string;
    category: GroupCategory;
    icon: string;
  }) => {
    const { data, error } = await supabase.rpc("create_group_tx", {
      p_name: input.name,
      p_description: input.description,
      p_category: input.category,
      p_icon: input.icon,
    });
    if (error) throw error;
    await refreshAll();
    return data as Group;
  };

  const updateGroup = async (
    groupId: string,
    input: {
      name: string;
      description: string;
      category: GroupCategory;
      icon: string;
      simplify_debts?: boolean;
    },
  ) => {
    const patch: Record<string, unknown> = {
      name: input.name.trim(),
      description: input.description.trim(),
      category: input.category,
      icon: input.icon,
    };
    if (typeof input.simplify_debts === "boolean") {
      patch.simplify_debts = input.simplify_debts;
      writeSimplifyDebtsPref(groupId, input.simplify_debts);
    }
    const { error } = await supabase.from("groups").update(patch).eq("id", groupId);
    if (error) {
      // Fallback if 0007_group_simplify_debts.sql migration is not yet applied
      if (
        typeof input.simplify_debts === "boolean" &&
        error.message?.toLowerCase().includes("simplify_debts")
      ) {
        const { error: retryErr } = await supabase
          .from("groups")
          .update({
            name: input.name.trim(),
            description: input.description.trim(),
            category: input.category,
            icon: input.icon,
          })
          .eq("id", groupId);
        if (retryErr) throw retryErr;
      } else {
        throw error;
      }
    }
    await refreshAll();
  };

  const toggleSimplifyDebts = async (groupId: string, enabled: boolean) => {
    const prev = groups.find((g) => g.id === groupId)?.simplify_debts;
    setGroups((cur) =>
      cur.map((g) => (g.id === groupId ? { ...g, simplify_debts: enabled } : g)),
    );
    const { error } = await supabase
      .from("groups")
      .update({ simplify_debts: enabled })
      .eq("id", groupId);
    if (error) {
      // Revert optimistic update so admin isn't misled into thinking it synced
      setGroups((cur) =>
        cur.map((g) => (g.id === groupId ? { ...g, simplify_debts: prev } : g)),
      );
      if (error.message?.toLowerCase().includes("simplify_debts")) {
        throw new Error(
          "Database column 'simplify_debts' is missing. Run supabase/migrations/0007_group_simplify_debts.sql in Supabase SQL Editor.",
        );
      }
      throw error;
    }
    writeSimplifyDebtsPref(groupId, enabled);
    await refreshAll();
  };

  const archiveGroup = async (groupId: string, archived: boolean) => {
    const { error } = await supabase.rpc("archive_group_tx", {
      p_group_id: groupId,
      p_archived: archived,
    });
    if (error) throw error;
    await refreshAll();
  };

  const deleteGroup = async (groupId: string) => {
    const { error } = await supabase.rpc("delete_group_tx", {
      p_group_id: groupId,
    });
    if (error) throw error;
    setGroups((prev) => prev.filter((g) => g.id !== groupId));
    await refreshAll();
  };

  const removeMember = async (groupId: string, userId: string) => {
    const { error } = await supabase.rpc("remove_group_member_tx", {
      p_group_id: groupId,
      p_target_user_id: userId,
    });
    if (error) throw error;
    await refreshAll();
  };

  const uploadReceiptIfAny = async (
    groupId: string,
    file?: File | null,
  ): Promise<string | null> => {
    if (!file) return null;
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const objectPath = `${groupId}/${crypto.randomUUID()}_${safeName}`;
    const { error } = await supabase.storage.from("receipts").upload(objectPath, file, {
      upsert: false,
      contentType: file.type,
    });
    if (error) throw error;
    return objectPath;
  };

  const createExpense = async (
    input: CreateExpenseInput,
  ): Promise<{ queuedOffline: boolean }> => {
    const clientRequestId = crypto.randomUUID();

    if (!navigator.onLine) {
      const payload: QueuedExpensePayload = {
        group_id: input.groupId,
        client_request_id: clientRequestId,
        title: input.title.trim(),
        description: input.description.trim(),
        amount_paise: input.amountPaise,
        category: input.category,
        split_type: input.splitType,
        paid_by: input.paidBy,
        expense_date: input.expenseDate,
        receipt_path: null,
        splits: input.splits,
      };
      await enqueueOfflineMutation("expense", payload);
      await reloadOfflineQueue();
      return { queuedOffline: true };
    }

    try {
      const uploadedPath =
        input.receiptPath ?? (await uploadReceiptIfAny(input.groupId, input.receiptFile));
      const { error } = await supabase.rpc("create_expense_tx", {
        p_group_id: input.groupId,
        p_client_request_id: clientRequestId,
        p_title: input.title.trim(),
        p_description: input.description.trim(),
        p_amount_paise: input.amountPaise,
        p_category: input.category,
        p_split_type: input.splitType,
        p_paid_by: input.paidBy,
        p_expense_date: input.expenseDate,
        p_receipt_path: uploadedPath,
        p_splits: input.splits,
      });
      if (error) throw error;
      await refreshAll();
      return { queuedOffline: false };
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        const payload: QueuedExpensePayload = {
          group_id: input.groupId,
          client_request_id: clientRequestId,
          title: input.title.trim(),
          description: input.description.trim(),
          amount_paise: input.amountPaise,
          category: input.category,
          split_type: input.splitType,
          paid_by: input.paidBy,
          expense_date: input.expenseDate,
          receipt_path: null,
          splits: input.splits,
        };
        await enqueueOfflineMutation("expense", payload);
        await reloadOfflineQueue();
        return { queuedOffline: true };
      }
      throw err;
    }
  };

  const updateExpense = async (input: UpdateExpenseInput) => {
    const uploadedPath =
      input.receiptFile
        ? await uploadReceiptIfAny(input.groupId, input.receiptFile)
        : input.receiptPath ?? null;

    const { error } = await supabase.rpc("update_expense_tx", {
      p_expense_id: input.expenseId,
      p_expected_version: input.expectedVersion,
      p_title: input.title.trim(),
      p_description: input.description.trim(),
      p_amount_paise: input.amountPaise,
      p_category: input.category,
      p_split_type: input.splitType,
      p_paid_by: input.paidBy,
      p_expense_date: input.expenseDate,
      p_receipt_path: uploadedPath,
      p_splits: input.splits,
    });
    if (error) throw error;
    await refreshAll();
  };

  const deleteExpense = async (expenseId: string) => {
    const { error } = await supabase.rpc("delete_expense_tx", {
      p_expense_id: expenseId,
    });
    if (error) throw error;
    await refreshAll();
  };

  const recordSettlement = async (
    input: RecordSettlementInput,
  ): Promise<{ queuedOffline: boolean }> => {
    const clientRequestId = crypto.randomUUID();
    const settledAt = input.settledAt || new Date().toISOString();

    if (!navigator.onLine) {
      const payload: QueuedSettlementPayload = {
        group_id: input.groupId,
        client_request_id: clientRequestId,
        from_user_id: input.fromUserId,
        to_user_id: input.toUserId,
        amount_paise: input.amountPaise,
        payment_method: input.paymentMethod,
        upi_reference: input.upiReference?.trim() || null,
        note: input.note?.trim() || "",
        settled_at: settledAt,
      };
      await enqueueOfflineMutation("settlement", payload);
      await reloadOfflineQueue();
      return { queuedOffline: true };
    }

    try {
      const { error } = await supabase.rpc("record_settlement_tx", {
        p_group_id: input.groupId,
        p_client_request_id: clientRequestId,
        p_from_user_id: input.fromUserId,
        p_to_user_id: input.toUserId,
        p_amount_paise: input.amountPaise,
        p_payment_method: input.paymentMethod,
        p_upi_reference: input.upiReference?.trim() || null,
        p_note: input.note?.trim() || "",
        p_settled_at: settledAt,
      });
      if (error) throw error;
      await refreshAll();
      return { queuedOffline: false };
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        const payload: QueuedSettlementPayload = {
          group_id: input.groupId,
          client_request_id: clientRequestId,
          from_user_id: input.fromUserId,
          to_user_id: input.toUserId,
          amount_paise: input.amountPaise,
          payment_method: input.paymentMethod,
          upi_reference: input.upiReference?.trim() || null,
          note: input.note?.trim() || "",
          settled_at: settledAt,
        };
        await enqueueOfflineMutation("settlement", payload);
        await reloadOfflineQueue();
        return { queuedOffline: true };
      }
      throw err;
    }
  };

  const cancelSettlement = async (settlementId: string, reason: string) => {
    const { error } = await supabase.rpc("cancel_settlement_tx", {
      p_settlement_id: settlementId,
      p_reason: reason.trim() || "Cancelled by user",
    });
    if (error) throw error;
    await refreshAll();
  };

  const markNotificationRead = async (id: string) => {
    const { error } = await supabase
      .from("notifications")
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq("id", id);
    if (!error) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true, read_at: new Date().toISOString() } : n)),
      );
    }
  };

  const markAllNotificationsRead = async () => {
    if (!user) return;
    const now = new Date().toISOString();
    const { error } = await supabase
      .from("notifications")
      .update({ is_read: true, read_at: now })
      .eq("user_id", user.id)
      .eq("is_read", false);
    if (!error) {
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true, read_at: now })));
    }
  };

  return (
    <AppDataContext.Provider
      value={{
        loading,
        isOnline,
        pendingMutations,
        groups,
        membersByGroup,
        profilesById,
        expenses,
        settlements,
        activityLogs,
        notifications,
        unreadCount,
        balancesByGroup,
        simplifiedByGroup,
        personalSummary,
        refreshAll,
        syncNow,
        dismissFailedMutation,
        createGroup,
        updateGroup,
        toggleSimplifyDebts,
        archiveGroup,
        deleteGroup,
        removeMember,
        createExpense,
        updateExpense,
        deleteExpense,
        recordSettlement,
        cancelSettlement,
        markNotificationRead,
        markAllNotificationsRead,
      }}
    >
      {children}
    </AppDataContext.Provider>
  );
}

export function useAppData() {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error("useAppData must be used within AppDataProvider");
  return ctx;
}
