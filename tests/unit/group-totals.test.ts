import { describe, expect, it } from "vitest";
import { computeMonthlyGroupTotalsWindow, shiftMonthKey } from "@/lib/finance/groupTotals";
import type { Expense } from "@/types/domain";

function makeExpense(overrides: Partial<Expense>): Expense {
  return {
    id: "e1",
    group_id: "g1",
    client_request_id: null,
    title: "Dinner",
    description: "",
    amount_paise: 10000,
    category: "Food and dining",
    split_type: "equal",
    paid_by: "u1",
    expense_date: "2026-11-15T12:00:00Z",
    receipt_path: null,
    created_by: "u1",
    updated_by: null,
    version: 1,
    deleted_at: null,
    deleted_by: null,
    created_at: "2026-11-15T12:00:00Z",
    updated_at: "2026-11-15T12:00:00Z",
    expense_splits: [
      { user_id: "u1", share_paise: 5000 },
      { user_id: "u2", share_paise: 5000 },
    ],
    ...overrides,
  };
}

describe("Monthly Group Totals", () => {
  it("computes a 3-month window with total spent, user share, and share percentage", () => {
    const expenses: Expense[] = [
      makeExpense({
        id: "oct-1",
        amount_paise: 50000,
        paid_by: "u2",
        expense_date: "2026-10-10T10:00:00Z",
        expense_splits: [
          { user_id: "u1", share_paise: 15000 },
          { user_id: "u2", share_paise: 35000 },
        ],
      }),
      makeExpense({
        id: "nov-1",
        amount_paise: 71800,
        paid_by: "u1",
        expense_date: "2026-11-20T10:00:00Z",
        expense_splits: [
          { user_id: "u1", share_paise: 31233 },
          { user_id: "u2", share_paise: 40567 },
        ],
      }),
    ];

    const window = computeMonthlyGroupTotalsWindow(expenses, "u1", "2026-12", 3);
    expect(window).toHaveLength(3);
    expect(window.map((m) => m.shortLabel)).toEqual(["OCT", "NOV", "DEC"]);

    expect(window[0]).toMatchObject({
      monthKey: "2026-10",
      fullLabel: "October 2026",
      totalSpentPaise: 50000,
      mySharePaise: 15000,
      myPaidPaise: 0,
      sharePercent: 30,
    });

    expect(window[1]).toMatchObject({
      monthKey: "2026-11",
      fullLabel: "November 2026",
      totalSpentPaise: 71800,
      mySharePaise: 31233,
      myPaidPaise: 71800,
      sharePercent: 43,
    });

    expect(window[2]).toMatchObject({
      monthKey: "2026-12",
      fullLabel: "December 2026",
      totalSpentPaise: 0,
      mySharePaise: 0,
      sharePercent: 0,
    });
  });

  it("shifts month keys accurately across year boundaries", () => {
    expect(shiftMonthKey("2026-01", -1)).toBe("2025-12");
    expect(shiftMonthKey("2026-12", 1)).toBe("2027-01");
  });
});
