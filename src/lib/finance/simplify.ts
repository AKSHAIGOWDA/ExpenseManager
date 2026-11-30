import type { SimplifiedDebt, UserGroupBalance } from "@/types/domain";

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
