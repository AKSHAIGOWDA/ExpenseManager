import type {
  Expense,
  PersonalSummary,
  Settlement,
  UserGroupBalance,
} from "@/types/domain";

/**
 * Computes exact integer-paise balances for every member of a group.
 *
 * Net balance contribution per active expense:
 *   paid_by receives +amount_paise
 *   each participant owes -share_paise
 *
 * Net balance contribution per completed settlement (from -> to):
 *   from_user gets +amount_paise (debt reduced)
 *   to_user gets -amount_paise (credit settled)
 *
 * Invariant: sum of netBalancePaise across all members in a group === 0.
 */
export function calculateGroupBalances(
  memberIds: string[],
  expenses: Expense[],
  settlements: Settlement[],
): UserGroupBalance[] {
  const map = new Map<string, UserGroupBalance>();

  const ensure = (userId: string): UserGroupBalance => {
    let entry = map.get(userId);
    if (!entry) {
      entry = {
        userId,
        paidPaise: 0,
        sharePaise: 0,
        settlementsSentPaise: 0,
        settlementsReceivedPaise: 0,
        netBalancePaise: 0,
      };
      map.set(userId, entry);
    }
    return entry;
  };

  for (const id of memberIds) {
    ensure(id);
  }

  for (const exp of expenses) {
    if (exp.deleted_at !== null) continue;
    const payer = ensure(exp.paid_by);
    payer.paidPaise += exp.amount_paise;
    payer.netBalancePaise += exp.amount_paise;

    for (const split of exp.expense_splits ?? []) {
      const participant = ensure(split.user_id);
      participant.sharePaise += split.share_paise;
      participant.netBalancePaise -= split.share_paise;
    }
  }

  for (const st of settlements) {
    if (st.status !== "completed") continue;
    const sender = ensure(st.from_user_id);
    const receiver = ensure(st.to_user_id);

    sender.settlementsSentPaise += st.amount_paise;
    sender.netBalancePaise += st.amount_paise;

    receiver.settlementsReceivedPaise += st.amount_paise;
    receiver.netBalancePaise -= st.amount_paise;
  }

  return Array.from(map.values());
}

/**
 * Verifies the zero-sum conservation invariant across a group's balances.
 */
export function assertGroupZeroSum(balances: UserGroupBalance[]): void {
  const total = balances.reduce((acc, b) => acc + b.netBalancePaise, 0);
  if (total !== 0) {
    throw new Error(`Financial invariant violated: group balance sum is ${total} paise (expected 0)`);
  }
}

/**
 * Aggregates a user's personal financial summary across all groups.
 */
export function calculatePersonalSummary(
  userId: string,
  perGroupBalances: UserGroupBalance[][],
): PersonalSummary {
  let totalPaidPaise = 0;
  let totalSharePaise = 0;
  let owedToYouPaise = 0;
  let youOwePaise = 0;
  let netBalancePaise = 0;

  for (const groupList of perGroupBalances) {
    const mine = groupList.find((b) => b.userId === userId);
    if (!mine) continue;
    totalPaidPaise += mine.paidPaise;
    totalSharePaise += mine.sharePaise;
    netBalancePaise += mine.netBalancePaise;
    if (mine.netBalancePaise > 0) {
      owedToYouPaise += mine.netBalancePaise;
    } else if (mine.netBalancePaise < 0) {
      youOwePaise += Math.abs(mine.netBalancePaise);
    }
  }

  return {
    totalPaidPaise,
    totalSharePaise,
    owedToYouPaise,
    youOwePaise,
    netBalancePaise,
  };
}
