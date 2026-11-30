import { describe, expect, it, vi, beforeEach } from "vitest";
import { buildExpensesCsv } from "@/lib/export/exporters";
import {
  computeCategoryBreakdown,
  computeMonthlySpending,
  filterByDateRangeAndGroup,
} from "@/lib/analytics/metrics";
import type { Expense, Group, Profile } from "@/types/domain";

const rpcMock = vi.fn();

vi.mock("@/lib/supabase", () => ({
  isSupabaseConfigured: true,
  supabase: {
    rpc: (...args: unknown[]) => rpcMock(...args),
  },
}));

describe("Analytics & CSV Export", () => {
  const groupsById: Record<string, Group> = {
    "g-1": {
      id: "g-1",
      name: "Goa Trip",
      description: "",
      category: "Travel",
      icon: "plane",
      image_url: null,
      created_by: "u-1",
      is_archived: false,
      archived_at: null,
      created_at: "2026-11-01T00:00:00Z",
      updated_at: "2026-11-01T00:00:00Z",
    },
  };

  const profilesById: Record<string, Profile> = {
    "u-1": {
      id: "u-1",
      email: "a@example.com",
      full_name: "Akshai",
      avatar_url: null,
      upi_id: null,
      role: "admin",
      is_active: true,
      created_at: "2026-11-01T00:00:00Z",
      updated_at: "2026-11-01T00:00:00Z",
    },
  };

  const sampleExpenses: Expense[] = [
    {
      id: "exp-1",
      group_id: "g-1",
      client_request_id: "req-1",
      title: 'Lunch, "Beach Shack"',
      description: "Fish thali",
      amount_paise: 150050,
      category: "Food and dining",
      split_type: "equal",
      paid_by: "u-1",
      expense_date: "2026-11-15T08:00:00Z",
      receipt_path: null,
      created_by: "u-1",
      updated_by: null,
      version: 1,
      deleted_at: null,
      deleted_by: null,
      created_at: "2026-11-15T08:00:00Z",
      updated_at: "2026-11-15T08:00:00Z",
    },
  ];

  it("escapes CSV quotes and commas cleanly", () => {
    const csv = buildExpensesCsv(sampleExpenses, groupsById, profilesById);
    expect(csv).toContain('"Lunch, ""Beach Shack"""');
    expect(csv).toContain("1500.50");
  });

  it("computes monthly and category analytics in Asia/Kolkata", () => {
    const monthly = computeMonthlySpending(sampleExpenses);
    expect(monthly).toHaveLength(1);
    expect(monthly[0].monthKey).toBe("2026-11");
    expect(monthly[0].totalPaise).toBe(150050);

    const cats = computeCategoryBreakdown(sampleExpenses);
    expect(cats[0].category).toBe("Food and dining");
    expect(cats[0].percentage).toBe(100);

    const filtered = filterByDateRangeAndGroup(sampleExpenses, (e) => e.expense_date, {
      groupId: "g-1",
      startDate: "2026-11-01",
      endDate: "2026-11-30",
    });
    expect(filtered).toHaveLength(1);
  });
});

describe("Offline Mutation Replay & Duplicate Prevention", () => {
  beforeEach(() => {
    rpcMock.mockReset();
  });

  it("replays queued expense and settlement mutations with stable client_request_id", async () => {
    const { replayOfflineMutation } = await import("@/lib/offline/sync");
    rpcMock.mockResolvedValue({ data: {}, error: null });

    await replayOfflineMutation({
      client_request_id: "uuid-idem-1",
      kind: "expense",
      created_at: "2026-11-30T10:00:00Z",
      attempts: 0,
      last_error: null,
      status: "pending",
      payload: {
        group_id: "g-1",
        client_request_id: "uuid-idem-1",
        title: "Offline Chai",
        description: "",
        amount_paise: 12000,
        category: "Food and dining",
        split_type: "equal",
        paid_by: "u-1",
        expense_date: "2026-11-30T10:00:00Z",
        receipt_path: null,
        splits: [
          { user_id: "u-1", share_paise: 6000 },
          { user_id: "u-2", share_paise: 6000 },
        ],
      },
    });

    expect(rpcMock).toHaveBeenCalledWith(
      "create_expense_tx",
      expect.objectContaining({ p_client_request_id: "uuid-idem-1", p_amount_paise: 12000 }),
    );

    await replayOfflineMutation({
      client_request_id: "uuid-idem-2",
      kind: "settlement",
      created_at: "2026-11-30T10:05:00Z",
      attempts: 0,
      last_error: null,
      status: "pending",
      payload: {
        group_id: "g-1",
        client_request_id: "uuid-idem-2",
        from_user_id: "u-2",
        to_user_id: "u-1",
        amount_paise: 6000,
        payment_method: "UPI",
        upi_reference: "UTR12345",
        note: "Settled",
        settled_at: "2026-11-30T10:05:00Z",
      },
    });

    expect(rpcMock).toHaveBeenCalledWith(
      "record_settlement_tx",
      expect.objectContaining({ p_client_request_id: "uuid-idem-2", p_amount_paise: 6000 }),
    );
  });
});
