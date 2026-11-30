import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { ExpenseCategory, ExpenseSplit, PaymentMethod, SplitType } from "@/types/domain";

export interface QueuedExpensePayload {
  group_id: string;
  client_request_id: string;
  title: string;
  description: string;
  amount_paise: number;
  category: ExpenseCategory;
  split_type: SplitType;
  paid_by: string;
  expense_date: string;
  receipt_path: string | null;
  splits: ExpenseSplit[];
}

export interface QueuedSettlementPayload {
  group_id: string;
  client_request_id: string;
  from_user_id: string;
  to_user_id: string;
  amount_paise: number;
  payment_method: PaymentMethod;
  upi_reference: string | null;
  note: string;
  settled_at: string;
}

export interface OfflineMutation {
  client_request_id: string;
  kind: "expense" | "settlement";
  payload: QueuedExpensePayload | QueuedSettlementPayload;
  created_at: string;
  attempts: number;
  last_error: string | null;
  status: "pending" | "syncing" | "failed";
}

interface OfflineDBSchema extends DBSchema {
  mutations: {
    key: string;
    value: OfflineMutation;
    indexes: { "by-created": string };
  };
}

let dbPromise: Promise<IDBPDatabase<OfflineDBSchema>> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<OfflineDBSchema>("expensemanager-offline-queue", 1, {
      upgrade(db) {
        const store = db.createObjectStore("mutations", { keyPath: "client_request_id" });
        store.createIndex("by-created", "created_at");
      },
    });
  }
  return dbPromise;
}

export async function enqueueOfflineMutation(
  kind: "expense" | "settlement",
  payload: QueuedExpensePayload | QueuedSettlementPayload,
): Promise<OfflineMutation> {
  const db = await getDb();
  const existing = await db.get("mutations", payload.client_request_id);
  if (existing) {
    // Prevent duplicate enqueueing for the same client_request_id
    return existing;
  }

  const record: OfflineMutation = {
    client_request_id: payload.client_request_id,
    kind,
    payload,
    created_at: new Date().toISOString(),
    attempts: 0,
    last_error: null,
    status: "pending",
  };
  await db.put("mutations", record);
  return record;
}

export async function listOfflineMutations(): Promise<OfflineMutation[]> {
  const db = await getDb();
  return db.getAllFromIndex("mutations", "by-created");
}

export async function updateOfflineMutation(item: OfflineMutation): Promise<void> {
  const db = await getDb();
  await db.put("mutations", item);
}

export async function removeOfflineMutation(clientRequestId: string): Promise<void> {
  const db = await getDb();
  await db.delete("mutations", clientRequestId);
}
