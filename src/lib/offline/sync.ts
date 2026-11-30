import { supabase } from "@/lib/supabase";
import {
  listOfflineMutations,
  removeOfflineMutation,
  updateOfflineMutation,
  type OfflineMutation,
  type QueuedExpensePayload,
  type QueuedSettlementPayload,
} from "./db";

export function isLikelyNetworkError(err: unknown): boolean {
  if (!navigator.onLine) return true;
  if (err instanceof TypeError && /fetch|network/i.test(err.message)) return true;
  if (typeof err === "object" && err !== null && "message" in err) {
    const msg = String((err as { message: unknown }).message);
    return /Failed to fetch|NetworkError|Load failed|ERR_INTERNET_DISCONNECTED/i.test(msg);
  }
  return false;
}

export async function replayOfflineMutation(item: OfflineMutation): Promise<void> {
  if (item.kind === "expense") {
    const p = item.payload as QueuedExpensePayload;
    const { error } = await supabase.rpc("create_expense_tx", {
      p_group_id: p.group_id,
      p_client_request_id: p.client_request_id,
      p_title: p.title,
      p_description: p.description,
      p_amount_paise: p.amount_paise,
      p_category: p.category,
      p_split_type: p.split_type,
      p_paid_by: p.paid_by,
      p_expense_date: p.expense_date,
      p_receipt_path: p.receipt_path,
      p_splits: p.splits,
    });
    if (error) throw error;
    return;
  }

  const p = item.payload as QueuedSettlementPayload;
  const { error } = await supabase.rpc("record_settlement_tx", {
    p_group_id: p.group_id,
    p_client_request_id: p.client_request_id,
    p_from_user_id: p.from_user_id,
    p_to_user_id: p.to_user_id,
    p_amount_paise: p.amount_paise,
    p_payment_method: p.payment_method,
    p_upi_reference: p.upi_reference,
    p_note: p.note,
    p_settled_at: p.settled_at,
  });
  if (error) throw error;
}

export async function flushOfflineQueue(): Promise<{ synced: number; failed: number }> {
  if (!navigator.onLine) {
    return { synced: 0, failed: 0 };
  }

  const pending = await listOfflineMutations();
  let synced = 0;
  let failed = 0;

  for (const item of pending) {
    try {
      await updateOfflineMutation({ ...item, status: "syncing" });
      await replayOfflineMutation(item);
      await removeOfflineMutation(item.client_request_id);
      synced += 1;
    } catch (err) {
      failed += 1;
      await updateOfflineMutation({
        ...item,
        status: isLikelyNetworkError(err) ? "pending" : "failed",
        attempts: item.attempts + 1,
        last_error: err instanceof Error ? err.message : "Sync failed",
      });
    }
  }

  return { synced, failed };
}
