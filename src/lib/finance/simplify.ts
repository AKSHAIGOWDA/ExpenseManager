import type { Expense, Settlement, SimplifiedDebt, UserGroupBalance } from "@/types/domain";

/**
 * Simplifies group debts while preserving every member's exact net balance.
 * Never alters historical expense records.
 *
 * Uses greedy matching between largest creditors (netBalancePaise > 0)
 * and largest debtors (netBalancePaise < 0), producing at most N - 1 transfers.
 */
export function simplifyDebts(balances: UserGroupBalance[]): SimplifiedDebt[] {
  const creditors = balances
    .filter((b) => b.netBalancePaise > 0)
    .map((b) => ({ userId: b.userId, amount: b.netBalancePaise }))
    .sort((a, b) => b.amount - a.amount || a.userId.localeCompare(b.userId));

  const debtors = balances
    .filter((b) => b.netBalancePaise < 0)
    .map((b) => ({ userId: b.userId, amount: -b.netBalancePaise }))
    .sort((a, b) => b.amount - a.amount || a.userId.localeCompare(b.userId));

  const transfers: SimplifiedDebt[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const amountPaise = Math.min(debtor.amount, creditor.amount);

    if (amountPaise > 0) {
      transfers.push({
        fromUserId: debtor.userId,
        toUserId: creditor.userId,
        amountPaise,
      });
    }

    debtor.amount -= amountPaise;
    creditor.amount -= amountPaise;

    if (debtor.amount === 0) i += 1;
    if (creditor.amount === 0) j += 1;
  }

  return transfers;
}

/**
 * Computes direct pairwise debts (unsimplified) between members from group expenses
 * and completed settlements. Each unordered pair (A, B) is netted to a single direction.
 */
export function computePairwiseDebts(
  expenses: Expense[],
  settlements: Settlement[],
): SimplifiedDebt[] {
  // Keyed by `${sortedA}::${sortedB}` where positive = A owes B, negative = B owes A
  const pairNet = new Map<string, number>();

  const addDirectedDebt = (fromUserId: string, toUserId: string, amountPaise: number) => {
    if (!fromUserId || !toUserId || fromUserId === toUserId || amountPaise === 0) return;
    const [a, b] =
      fromUserId.localeCompare(toUserId) < 0 ? [fromUserId, toUserId] : [toUserId, fromUserId];
    const key = `${a}::${b}`;
    const sign = fromUserId === a ? 1 : -1;
    pairNet.set(key, (pairNet.get(key) ?? 0) + sign * amountPaise);
  };

  for (const exp of expenses) {
    if (exp.deleted_at) continue;
    for (const split of exp.expense_splits ?? []) {
      addDirectedDebt(split.user_id, exp.paid_by, split.share_paise);
    }
  }

  for (const st of settlements) {
    if (st.status !== "completed") continue;
    // from_user_id paid to_user_id, reducing what from_user_id owes to_user_id
    addDirectedDebt(st.to_user_id, st.from_user_id, st.amount_paise);
  }

  const transfers: SimplifiedDebt[] = [];
  for (const [key, net] of pairNet.entries()) {
    if (net === 0) continue;
    const [a, b] = key.split("::");
    transfers.push({
      fromUserId: net > 0 ? a : b,
      toUserId: net > 0 ? b : a,
      amountPaise: Math.abs(net),
    });
  }

  return transfers.sort(
    (x, y) =>
      y.amountPaise - x.amountPaise ||
      x.fromUserId.localeCompare(y.fromUserId) ||
      x.toUserId.localeCompare(y.toUserId),
  );
}
