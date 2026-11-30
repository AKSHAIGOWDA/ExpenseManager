import { describe, expect, it } from "vitest";
import {
  formatPaise,
  paiseToInputString,
  parsePercentToBps,
  parseRupeesToPaise,
} from "@/lib/finance/money";
import {
  splitCustomShares,
  splitEqual,
  splitExact,
  splitPercentage,
} from "@/lib/finance/splits";
import {
  assertGroupZeroSum,
  calculateGroupBalances,
  calculatePersonalSummary,
} from "@/lib/finance/balances";
import { simplifyDebts } from "@/lib/finance/simplify";
import type { Expense, Settlement } from "@/types/domain";

function makeExpense(overrides: Partial<Expense>): Expense {
  return {
    id: overrides.id ?? "exp-1",
    group_id: "grp-1",
    client_request_id: null,
    title: "Test expense",
    description: "",
    amount_paise: 10000,
    category: "Food and dining",
    split_type: "equal",
    paid_by: "u1",
    expense_date: "2026-11-30T10:00:00Z",
    receipt_path: null,
    created_by: "u1",
    updated_by: null,
    version: 1,
    deleted_at: null,
    deleted_by: null,
    created_at: "2026-11-30T10:00:00Z",
    updated_at: "2026-11-30T10:00:00Z",
    expense_splits: [],
    ...overrides,
  };
}

function makeSettlement(overrides: Partial<Settlement>): Settlement {
  return {
    id: overrides.id ?? "set-1",
    group_id: "grp-1",
    client_request_id: null,
    from_user_id: "u2",
    to_user_id: "u1",
    amount_paise: 5000,
    payment_method: "UPI",
    upi_reference: null,
    note: "",
    settled_at: "2026-11-30T12:00:00Z",
    status: "completed",
    created_by: "u2",
    cancelled_at: null,
    cancelled_by: null,
    cancellation_reason: null,
    created_at: "2026-11-30T12:00:00Z",
    updated_at: "2026-11-30T12:00:00Z",
    ...overrides,
  };
}

describe("Integer Paise Money Engine (Zero Floating-Point Errors)", () => {
  it("parses INR strings to exact integer paise without float drift", () => {
    expect(parseRupeesToPaise("19.99")).toBe(1999);
    expect(parseRupeesToPaise("₹1,25,000.50")).toBe(12500050);
    expect(parseRupeesToPaise("500.5")).toBe(50050);
    expect(parseRupeesToPaise("0")).toBe(0);
    expect(() => parseRupeesToPaise("12.345")).toThrow();
    expect(() => parseRupeesToPaise("-10")).toThrow();
  });

  it("formats paise in Indian grouping correctly", () => {
    expect(formatPaise(12500050)).toBe("₹1,25,000.50");
    expect(formatPaise(-50000, { showSign: true })).toBe("-₹500.00");
    expect(formatPaise(50000, { showSign: true })).toBe("+₹500.00");
    expect(paiseToInputString(10005)).toBe("100.05");
  });

  it("parses percentages into integer basis points", () => {
    expect(parsePercentToBps("33.33")).toBe(3333);
    expect(parsePercentToBps("100")).toBe(10000);
    expect(() => parsePercentToBps("101")).toThrow();
  });
});

describe("Expense Splitting Methods", () => {
  it("handles equal splitting with deterministic remainder paise", () => {
    const splits = splitEqual(10000, ["u3", "u1", "u2"]);
    expect(splits.map((s) => s.share_paise)).toEqual([3334, 3333, 3333]);
    expect(splits.reduce((a, s) => a + s.share_paise, 0)).toBe(10000);
  });

  it("handles exact splitting and rejects mismatched totals", () => {
    const splits = splitExact(50000, { u1: 20000, u2: 30000 });
    expect(splits.reduce((a, s) => a + s.share_paise, 0)).toBe(50000);
    expect(() => splitExact(50000, { u1: 20000, u2: 29999 })).toThrow();
  });

  it("handles percentage splitting via Largest Remainder Method", () => {
    const splits = splitPercentage(10001, { u1: 3333, u2: 3333, u3: 3334 });
    expect(splits.reduce((a, s) => a + s.share_paise, 0)).toBe(10001);
    expect(() => splitPercentage(10000, { u1: 5000, u2: 4999 })).toThrow();
  });

  it("handles custom unequal share weights and rounding differences", () => {
    const splits = splitCustomShares(10000, { u1: 1, u2: 2, u3: 4 });
    expect(splits.reduce((a, s) => a + s.share_paise, 0)).toBe(10000);
    expect(() => splitCustomShares(10000, { u1: 0, u2: 0 })).toThrow();
  });
});

describe("Balance Engine, Edits, Deletions, Settlements & Debt Simplification", () => {
  it("handles multiple participants and a payer who is not a participant", () => {
    const exp = makeExpense({
      paid_by: "u1",
      amount_paise: 90000,
      expense_splits: splitEqual(90000, ["u2", "u3", "u4"]),
    });

    const balances = calculateGroupBalances(["u1", "u2", "u3", "u4"], [exp], []);
    assertGroupZeroSum(balances);

    const map = Object.fromEntries(balances.map((b) => [b.userId, b.netBalancePaise]));
    expect(map.u1).toBe(90000);
    expect(map.u2).toBe(-30000);
    expect(map.u3).toBe(-30000);
    expect(map.u4).toBe(-30000);
  });

  it("recalculates balances on expense edit and soft deletion without losing zero-sum", () => {
    const exp1 = makeExpense({
      id: "e1",
      paid_by: "u1",
      amount_paise: 60000,
      expense_splits: splitEqual(60000, ["u1", "u2", "u3"]),
    });
    const exp2Edited = makeExpense({
      id: "e2",
      paid_by: "u2",
      amount_paise: 30000,
      version: 2,
      expense_splits: splitExact(30000, { u1: 10000, u3: 20000 }),
    });
    const exp3Deleted = makeExpense({
      id: "e3",
      paid_by: "u3",
      amount_paise: 50000,
      deleted_at: "2026-11-30T11:00:00Z",
      expense_splits: splitEqual(50000, ["u1", "u2"]),
    });

    const balances = calculateGroupBalances(
      ["u1", "u2", "u3"],
      [exp1, exp2Edited, exp3Deleted],
      [],
    );
    assertGroupZeroSum(balances);
    const map = Object.fromEntries(balances.map((b) => [b.userId, b.netBalancePaise]));
    // u1: +60000 - 20000 - 10000 = +30000
    // u2: -20000 + 30000 = +10000
    // u3: -20000 - 20000 = -40000
    expect(map).toEqual({ u1: 30000, u2: 10000, u3: -40000 });
  });

  it("accounts for partial settlement, full settlement, and settlement cancellation", () => {
    const exp = makeExpense({
      paid_by: "u1",
      amount_paise: 100000,
      expense_splits: splitEqual(100000, ["u1", "u2"]),
    });

    // Partial settlement of ₹300 (30000 paise)
    const partial = makeSettlement({
      id: "s1",
      from_user_id: "u2",
      to_user_id: "u1",
      amount_paise: 30000,
      status: "completed",
    });
    let balances = calculateGroupBalances(["u1", "u2"], [exp], [partial]);
    assertGroupZeroSum(balances);
    expect(balances.find((b) => b.userId === "u1")?.netBalancePaise).toBe(20000);
    expect(balances.find((b) => b.userId === "u2")?.netBalancePaise).toBe(-20000);

    // Remaining full settlement of ₹200 (20000 paise)
    const full = makeSettlement({
      id: "s2",
      from_user_id: "u2",
      to_user_id: "u1",
      amount_paise: 20000,
      status: "completed",
    });
    balances = calculateGroupBalances(["u1", "u2"], [exp], [partial, full]);
    assertGroupZeroSum(balances);
    expect(balances.every((b) => b.netBalancePaise === 0)).toBe(true);

    // Cancel s2 -> u2 owes ₹200 again, historical expense unchanged
    const cancelledFull = { ...full, status: "cancelled" as const };
    balances = calculateGroupBalances(["u1", "u2"], [exp], [partial, cancelledFull]);
    assertGroupZeroSum(balances);
    expect(balances.find((b) => b.userId === "u1")?.netBalancePaise).toBe(20000);
    expect(balances.find((b) => b.userId === "u2")?.netBalancePaise).toBe(-20000);
  });

  it("simplifies cyclic debts while preserving exact net balances (Prompt Example)", () => {
    // A owes B ₹500 (50000)
    // B owes C ₹500 (50000)
    // C owes A ₹200 (20000)
    // Net: A = -30000, B = 0, C = +30000
    const expenses = [
      makeExpense({
        id: "e1",
        paid_by: "B",
        amount_paise: 50000,
        expense_splits: [{ user_id: "A", share_paise: 50000 }],
      }),
      makeExpense({
        id: "e2",
        paid_by: "C",
        amount_paise: 50000,
        expense_splits: [{ user_id: "B", share_paise: 50000 }],
      }),
      makeExpense({
        id: "e3",
        paid_by: "A",
        amount_paise: 20000,
        expense_splits: [{ user_id: "C", share_paise: 20000 }],
      }),
    ];

    const balances = calculateGroupBalances(["A", "B", "C"], expenses, []);
    assertGroupZeroSum(balances);

    const simplified = simplifyDebts(balances);
    expect(simplified).toEqual([{ fromUserId: "A", toUserId: "C", amountPaise: 30000 }]);

    // Verify applying simplified transfers settles every member to 0
    const settledCheck = calculateGroupBalances(
      ["A", "B", "C"],
      expenses,
      simplified.map((d, idx) =>
        makeSettlement({
          id: `sim-${idx}`,
          from_user_id: d.fromUserId,
          to_user_id: d.toUserId,
          amount_paise: d.amountPaise,
        }),
      ),
    );
    expect(settledCheck.every((b) => b.netBalancePaise === 0)).toBe(true);
  });

  it("aggregates personal summary across multiple groups accurately", () => {
    const g1 = calculateGroupBalances(
      ["u1", "u2"],
      [
        makeExpense({
          id: "g1-e1",
          paid_by: "u1",
          amount_paise: 100000,
          expense_splits: splitEqual(100000, ["u1", "u2"]),
        }),
      ],
      [],
    );
    const g2 = calculateGroupBalances(
      ["u1", "u3"],
      [
        makeExpense({
          id: "g2-e1",
          paid_by: "u3",
          amount_paise: 40000,
          expense_splits: splitEqual(40000, ["u1", "u3"]),
        }),
      ],
      [],
    );

    const summary = calculatePersonalSummary("u1", [g1, g2]);
    expect(summary).toEqual({
      totalPaidPaise: 100000,
      totalSharePaise: 70000,
      owedToYouPaise: 50000,
      youOwePaise: 20000,
      netBalancePaise: 30000,
    });
  });
});
