from __future__ import annotations

from typing import Dict, Iterable, List, Tuple


def split_equal(total_paise: int, user_ids: Iterable[int]) -> Dict[int, int]:
    ids = list(user_ids)
    if not ids:
        return {}
    per_person = total_paise // len(ids)
    remainder = total_paise % len(ids)
    result = {uid: per_person for uid in ids}
    for i in range(remainder):
        result[ids[i]] += 1
    return result


def split_exact(total_paise: int, shares: Dict[int, int]) -> Dict[int, int]:
    if sum(shares.values()) != total_paise:
        raise ValueError("Exact split totals must equal the expense amount")
    return dict(shares)


def split_percentage(total_paise: int, percentages: Dict[int, float]) -> Dict[int, int]:
    total_pct = sum(percentages.values())
    if abs(total_pct - 100.0) > 1e-9:
        raise ValueError("Percentages must add to 100%")
    result = {}
    running_total = 0
    for uid, pct in percentages.items():
        val = int(round(total_paise * pct / 100.0))
        result[uid] = val
        running_total += val
    diff = total_paise - running_total
    if diff:
        keys = list(percentages.keys())
        idx = 0
        while diff != 0:
            result[keys[idx % len(keys)]] += 1 if diff > 0 else -1
            diff = total_paise - sum(result.values())
            idx += 1
    return result


def split_shares(total_paise: int, shares: Dict[int, int]) -> Dict[int, int]:
    total_shares = sum(shares.values())
    if total_shares <= 0:
        raise ValueError("Shares must be positive")
    result = {}
    running_total = 0
    for uid, count in shares.items():
        val = int(round(total_paise * count / total_shares))
        result[uid] = val
        running_total += val
    diff = total_paise - running_total
    keys = list(shares.keys())
    idx = 0
    while diff != 0:
        result[keys[idx % len(keys)]] += 1 if diff > 0 else -1
        diff = total_paise - sum(result.values())
        idx += 1
    return result


def calculate_balances(expenses: List[dict]) -> Dict[int, int]:
    balances: Dict[int, int] = {}
    for expense in expenses:
        paid_by = expense["paid_by"]
        amount = expense["amount"]
        splits = expense.get("splits", {})
        balances[paid_by] = balances.get(paid_by, 0) + amount
        for user_id, share in splits.items():
            balances[user_id] = balances.get(user_id, 0) - share
    return balances


def simplify_debts(balances: Dict[int, int]) -> List[Tuple[int, int, int]]:
    """Return simplified debt transactions.

    The algorithm tracks creditors (positive balances) and debtors (negative balances),
    then greedily matches the largest debtor to the largest creditor until all balances are
    resolved. This yields the minimum number of transactions while preserving total debt.
    """
    creditors = [[uid, amount] for uid, amount in balances.items() if amount > 0]
    debtors = [[uid, -amount] for uid, amount in balances.items() if amount < 0]
    creditors.sort(key=lambda x: x[1], reverse=True)
    debtors.sort(key=lambda x: x[1], reverse=True)

    i = j = 0
    transactions: List[Tuple[int, int, int]] = []
    while i < len(debtors) and j < len(creditors):
        debtor_id, debtor_amount = debtors[i]
        creditor_id, creditor_amount = creditors[j]
        transfer = min(debtor_amount, creditor_amount)
        if transfer > 0:
            transactions.append((debtor_id, creditor_id, transfer))
        debtor_amount -= transfer
        creditor_amount -= transfer
        if debtor_amount <= 0:
            i += 1
        else:
            debtors[i][1] = debtor_amount
        if creditor_amount <= 0:
            j += 1
        else:
            creditors[j][1] = creditor_amount
    return transactions
