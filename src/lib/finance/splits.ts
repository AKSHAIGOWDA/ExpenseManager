import type { ExpenseSplit } from "@/types/domain";
import { formatPaise } from "./money";

function assertPositiveInt(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${label} must be a positive integer`);
  }
}

function assertNonNegativeInt(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${label} must be a non-negative integer`);
  }
}

/**
 * A. Equal Split
 * Divides totalPaise equally across selected participants.
 * Remainder paise are distributed +1 deterministically in sorted userId order.
 */
export function splitEqual(totalPaise: number, userIds: string[]): ExpenseSplit[] {
  assertPositiveInt(totalPaise, "Total amount (paise)");
  const uniqueIds = Array.from(new Set(userIds)).sort((a, b) => a.localeCompare(b));
  if (uniqueIds.length === 0) {
    throw new Error("Select at least one participant");
  }

  const count = uniqueIds.length;
  const base = Math.floor(totalPaise / count);
  const remainder = totalPaise % count;

  return uniqueIds.map((userId, index) => ({
    user_id: userId,
    share_paise: base + (index < remainder ? 1 : 0),
  }));
}

/**
 * B. Exact Split
 * Validates that every share is non-negative and the sum equals totalPaise exactly.
 */
export function splitExact(totalPaise: number, sharesByUser: Record<string, number>): ExpenseSplit[] {
  assertPositiveInt(totalPaise, "Total amount (paise)");
  const entries = Object.entries(sharesByUser).sort(([a], [b]) => a.localeCompare(b));
  if (entries.length === 0) {
    throw new Error("At least one participant is required");
  }

  let sum = 0;
  const result: ExpenseSplit[] = [];
  for (const [userId, share] of entries) {
    assertNonNegativeInt(share, `Exact share for ${userId}`);
    sum += share;
    result.push({ user_id: userId, share_paise: share });
  }

  if (sum !== totalPaise) {
    const diff = Math.abs(totalPaise - sum);
    const diffNote = sum < totalPaise ? `${formatPaise(diff)} left` : `${formatPaise(diff)} over`;
    throw new Error(
      `Exact shares (${formatPaise(sum)}) must equal total expense (${formatPaise(totalPaise)}) · ${diffNote}`,
    );
  }
  return result;
}

/**
 * Shared Largest-Remainder (Hamilton) allocator using BigInt integer math.
 * Guarantees sum(share_paise) === totalPaise with minimal rounding error.
 */
function allocateByWeights(
  totalPaise: number,
  items: Array<{ userId: string; weight: number }>,
  totalWeight: number,
): Map<string, number> {
  const totalBig = BigInt(totalPaise);
  const denomBig = BigInt(totalWeight);

  const computed = items.map((item) => {
    const num = totalBig * BigInt(item.weight);
    const floorShare = Number(num / denomBig);
    const remainder = num % denomBig;
    return { userId: item.userId, floorShare, remainder };
  });

  let allocated = computed.reduce((acc, item) => acc + item.floorShare, 0);
  let remaining = totalPaise - allocated;

  const byRemainder = [...computed].sort((a, b) => {
    if (b.remainder !== a.remainder) {
      return b.remainder > a.remainder ? 1 : -1;
    }
    return a.userId.localeCompare(b.userId);
  });

  const shareMap = new Map<string, number>();
  for (const row of computed) {
    shareMap.set(row.userId, row.floorShare);
  }

  let idx = 0;
  while (remaining > 0) {
    const target = byRemainder[idx % byRemainder.length];
    shareMap.set(target.userId, (shareMap.get(target.userId) ?? 0) + 1);
    remaining -= 1;
    idx += 1;
  }

  allocated = Array.from(shareMap.values()).reduce((a, b) => a + b, 0);
  if (allocated !== totalPaise) {
    throw new Error("Allocation invariant failed");
  }
  return shareMap;
}

/**
 * C. Percentage Split
 * Accepts basis points (100% = 10000 bps). Rejects if total != 10000 bps.
 */
export function splitPercentage(
  totalPaise: number,
  bpsByUser: Record<string, number>,
): ExpenseSplit[] {
  assertPositiveInt(totalPaise, "Total amount (paise)");
  const entries = Object.entries(bpsByUser).sort(([a], [b]) => a.localeCompare(b));
  if (entries.length === 0) {
    throw new Error("At least one participant is required");
  }

  let sumBps = 0;
  const items: Array<{ userId: string; weight: number }> = [];
  for (const [userId, bps] of entries) {
    assertNonNegativeInt(bps, `Percentage basis points for ${userId}`);
    sumBps += bps;
    items.push({ userId, weight: bps });
  }

  if (sumBps !== 10000) {
    throw new Error(`Percentages must sum to 100.00% (currently ${(sumBps / 100).toFixed(2)}%)`);
  }

  const shareMap = allocateByWeights(totalPaise, items, 10000);
  return items.map((item) => ({
    user_id: item.userId,
    share_paise: shareMap.get(item.userId) ?? 0,
    percentage_bps: item.weight,
  }));
}

/**
 * D. Custom Share Split
 * Allocates proportionally by positive integer share weights (e.g. 2 shares, 1 share, 1 share).
 */
export function splitCustomShares(
  totalPaise: number,
  weightsByUser: Record<string, number>,
): ExpenseSplit[] {
  assertPositiveInt(totalPaise, "Total amount (paise)");
  const entries = Object.entries(weightsByUser).sort(([a], [b]) => a.localeCompare(b));
  if (entries.length === 0) {
    throw new Error("At least one participant is required");
  }

  let totalWeight = 0;
  const items: Array<{ userId: string; weight: number }> = [];
  for (const [userId, weight] of entries) {
    assertNonNegativeInt(weight, `Share weight for ${userId}`);
    totalWeight += weight;
    items.push({ userId, weight });
  }

  if (totalWeight <= 0) {
    throw new Error("Total shares must be greater than zero");
  }

  const shareMap = allocateByWeights(totalPaise, items, totalWeight);
  return items.map((item) => ({
    user_id: item.userId,
    share_paise: shareMap.get(item.userId) ?? 0,
    share_weight: item.weight,
  }));
}
