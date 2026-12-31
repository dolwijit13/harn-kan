import type { SplitType } from "@/db/schema";

const DECIMAL_PATTERN = /^(-?)(\d+)(?:\.(\d+))?$/;
const SCALE_6 = 1_000_000n;
const SCALE_4 = 10_000n;

/**
 * Parse a decimal string (or number) into integer cents (1/100 unit) without floating-point arithmetic.
 * Rounds half-away-from-zero when more than 2 fractional digits are supplied.
 */
export function decimalToCents(input: string | number): number {
  const raw = (typeof input === "number" ? input.toFixed(6) : input).trim();
  const match = DECIMAL_PATTERN.exec(raw);
  if (!match) {
    throw new Error(`Invalid decimal value: "${raw}"`);
  }

  const sign = match[1] === "-" ? -1n : 1n;
  const whole = BigInt(match[2]);
  const frac = match[3] ?? "";
  const padded = (frac + "000").slice(0, 3);
  let cents = whole * 100n + BigInt(padded.slice(0, 2));
  if (Number(padded[2]) >= 5) {
    cents += 1n;
  }
  return Number(sign * cents);
}

/**
 * Parse a decimal string into a scaled BigInt (e.g., scale=6 for FX rates, scale=4 for share values).
 */
export function decimalToScaled(input: string | number, decimals: number): bigint {
  const raw = (typeof input === "number" ? input.toFixed(decimals + 1) : input).trim();
  const match = DECIMAL_PATTERN.exec(raw);
  if (!match) {
    throw new Error(`Invalid decimal value: "${raw}"`);
  }
  const sign = match[1] === "-" ? -1n : 1n;
  const whole = BigInt(match[2]);
  const frac = match[3] ?? "";
  const padded = (frac + "0".repeat(decimals + 1)).slice(0, decimals + 1);
  const scaleFactor = 10n ** BigInt(decimals);
  let value = whole * scaleFactor + BigInt(padded.slice(0, decimals));
  if (Number(padded[decimals]) >= 5) {
    value += 1n;
  }
  return sign * value;
}

/**
 * Format integer cents to a fixed 2-decimal string suitable for PostgreSQL NUMERIC(14, 2).
 */
export function centsToDecimal(cents: number): string {
  const rounded = Math.round(cents);
  const sign = rounded < 0 ? "-" : "";
  const abs = Math.abs(rounded);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, "0");
  return `${sign}${whole}.${frac}`;
}

/**
 * Convert original currency cents to base currency cents using exact BigInt FX math.
 * Rounds half-away-from-zero to nearest cent.
 */
export function convertToBaseCents(originalCents: number, exchangeRate: string | number): number {
  const orig = BigInt(Math.round(originalCents));
  const rateScaled = decimalToScaled(exchangeRate, 6);
  if (rateScaled <= 0n) {
    throw new Error("Exchange rate must be greater than zero.");
  }
  const product = orig * rateScaled;
  const half = SCALE_6 / 2n;
  const rounded = product >= 0n ? (product + half) / SCALE_6 : (product - half) / SCALE_6;
  return Number(rounded);
}

/**
 * Distribute integer cents proportionally across weighted BigInt entries using largest-remainder
 * with deterministic tie-breaking (payer first, then original order).
 */
function distributeProportionally(
  totalCents: number,
  entries: Array<{ userId: string; weight: bigint }>,
  payerFirstId: string
): Map<string, number> {
  const totalWeight = entries.reduce((sum, e) => sum + e.weight, 0n);
  if (totalWeight <= 0n) {
    throw new Error("Total split weight must be greater than zero.");
  }

  const totalBig = BigInt(totalCents);
  const allocations = entries.map((entry, idx) => {
    const numerator = totalBig * entry.weight;
    const floor = numerator / totalWeight;
    const remainder = numerator % totalWeight;
    const isPayer = entry.userId === payerFirstId ? 1 : 0;
    return { userId: entry.userId, idx, floor, remainder, isPayer };
  });

  const assigned = allocations.reduce((sum, a) => sum + a.floor, 0n);
  const leftover = Number(totalBig - assigned);

  // Sort copy for deterministic remainder distribution: largest remainder first, then payer, then index.
  const order = [...allocations].sort((a, b) => {
    if (b.remainder !== a.remainder) return b.remainder > a.remainder ? 1 : -1;
    if (b.isPayer !== a.isPayer) return b.isPayer - a.isPayer;
    return a.idx - b.idx;
  });

  for (let i = 0; i < leftover; i++) {
    order[i % order.length].floor += 1n;
  }

  const result = new Map<string, number>();
  for (const a of allocations) {
    result.set(a.userId, Number(a.floor));
  }
  return result;
}

export interface SplitParticipantInput {
  userId: string;
  /** Used by exact (money amount), percentage (0..100), or shares (>0). */
  value?: string;
}

export interface CalculatedSplit {
  userId: string;
  owedCents: number;
  owedAmountBase: string;
  shareValue: string | null;
}

export function calculateSplits(params: {
  baseAmountCents: number;
  splitType: SplitType;
  participants: SplitParticipantInput[];
  paidByUserId: string;
}): CalculatedSplit[] {
  const { baseAmountCents, splitType, participants, paidByUserId } = params;

  if (baseAmountCents <= 0) {
    throw new Error("Expense amount must be greater than zero.");
  }
  if (participants.length === 0) {
    throw new Error("At least one split participant is required.");
  }

  const uniqueIds = new Set(participants.map((p) => p.userId));
  if (uniqueIds.size !== participants.length) {
    throw new Error("Duplicate participants are not allowed.");
  }

  // Deterministic ordering: payer first (for predictable remainder cent allocation), then userId asc.
  const sorted = [...participants].sort((a, b) => {
    if (a.userId === paidByUserId && b.userId !== paidByUserId) return -1;
    if (b.userId === paidByUserId && a.userId !== paidByUserId) return 1;
    return a.userId.localeCompare(b.userId);
  });

  if (splitType === "equal") {
    const weights = sorted.map((p) => ({ userId: p.userId, weight: 1n }));
    const allocated = distributeProportionally(baseAmountCents, weights, paidByUserId);
    return sorted.map((p) => {
      const owed = allocated.get(p.userId) ?? 0;
      return {
        userId: p.userId,
        owedCents: owed,
        owedAmountBase: centsToDecimal(owed),
        shareValue: "1.0000",
      };
    });
  }

  if (splitType === "exact") {
    let sumCents = 0;
    const rows = sorted.map((p) => {
      const cents = decimalToCents(p.value ?? "0");
      if (cents < 0) {
        throw new Error("Exact split amounts cannot be negative.");
      }
      sumCents += cents;
      return { userId: p.userId, owedCents: cents };
    });

    if (sumCents !== baseAmountCents) {
      throw new Error(
        `Exact split amounts (${centsToDecimal(sumCents)}) must equal total (${centsToDecimal(baseAmountCents)}).`
      );
    }

    return rows.map((r) => ({
      userId: r.userId,
      owedCents: r.owedCents,
      owedAmountBase: centsToDecimal(r.owedCents),
      shareValue: null,
    }));
  }

  if (splitType === "percentage") {
    const weights = sorted.map((p) => {
      const pctScaled = decimalToScaled(p.value ?? "0", 4);
      if (pctScaled < 0n) {
        throw new Error("Percentage values cannot be negative.");
      }
      return { userId: p.userId, weight: pctScaled, raw: p.value ?? "0" };
    });

    const totalPct = weights.reduce((sum, w) => sum + w.weight, 0n);
    const hundredPct = 100n * SCALE_4;
    if (totalPct !== hundredPct) {
      throw new Error("Split percentages must add up to exactly 100%.");
    }

    const allocated = distributeProportionally(baseAmountCents, weights, paidByUserId);
    return weights.map((w) => {
      const owed = allocated.get(w.userId) ?? 0;
      const normalizedShare = `${(Number(w.weight) / Number(SCALE_4)).toFixed(4)}`;
      return {
        userId: w.userId,
        owedCents: owed,
        owedAmountBase: centsToDecimal(owed),
        shareValue: normalizedShare,
      };
    });
  }

  if (splitType === "shares") {
    const weights = sorted.map((p) => {
      const shareScaled = decimalToScaled(p.value ?? "0", 4);
      if (shareScaled <= 0n) {
        throw new Error("Shares must be greater than zero.");
      }
      return { userId: p.userId, weight: shareScaled };
    });

    const allocated = distributeProportionally(baseAmountCents, weights, paidByUserId);
    return weights.map((w) => {
      const owed = allocated.get(w.userId) ?? 0;
      return {
        userId: w.userId,
        owedCents: owed,
        owedAmountBase: centsToDecimal(owed),
        shareValue: (Number(w.weight) / Number(SCALE_4)).toFixed(4),
      };
    });
  }

  // splitType === "full_owed" | "itemized" fallback: non-payer(s) owe 100% (if single target selected, they owe 100%).
  const targets = sorted.filter((p) => p.userId !== paidByUserId);
  const effectiveTargets = targets.length > 0 ? targets : sorted;
  const allocated = distributeProportionally(
    baseAmountCents,
    effectiveTargets.map((t) => ({ userId: t.userId, weight: 1n })),
    effectiveTargets[0].userId
  );

  return effectiveTargets.map((t) => {
    const owed = allocated.get(t.userId) ?? 0;
    return {
      userId: t.userId,
      owedCents: owed,
      owedAmountBase: centsToDecimal(owed),
      shareValue: "100.0000",
    };
  });
}

export interface ItemizedCalcItem {
  name: string;
  amount: string;
  assignedUserIds: string[];
}

export interface ItemizedCalcResult {
  subtotalOriginalCents: number;
  serviceChargeOriginalCents: number;
  vatOriginalCents: number;
  totalOriginalCents: number;
  baseAmountCents: number;
  splits: CalculatedSplit[];
}

/**
 * Exact integer-cent itemized split with proportional Service Charge & VAT distribution.
 * Always guarantees sum(splits.owedCents) === baseAmountCents.
 */
export function calculateItemizedSplits(params: {
  items: ItemizedCalcItem[];
  serviceChargePct: string;
  vatPct: string;
  exchangeRate: string;
  paidByUserId: string;
}): ItemizedCalcResult {
  const { items, serviceChargePct, vatPct, exchangeRate, paidByUserId } = params;

  if (items.length === 0) {
    throw new Error("Add at least one bill item.");
  }

  const scScaled = decimalToScaled(serviceChargePct || "0", 4);
  const vatScaled = decimalToScaled(vatPct || "0", 4);
  if (scScaled < 0n || scScaled > 100n * SCALE_4) {
    throw new Error("Service charge % must be between 0 and 100.");
  }
  if (vatScaled < 0n || vatScaled > 100n * SCALE_4) {
    throw new Error("VAT % must be between 0 and 100.");
  }

  const userSubtotalCents = new Map<string, number>();
  let subtotalOriginalCents = 0;

  for (const item of items) {
    const amountCents = decimalToCents(item.amount);
    if (amountCents <= 0) {
      throw new Error(`Item "${item.name || "Untitled"}" must have an amount greater than zero.`);
    }
    const uniqueUsers = Array.from(new Set(item.assignedUserIds));
    if (uniqueUsers.length === 0) {
      throw new Error(`Assign at least one member to "${item.name || "Untitled"}".`);
    }

    subtotalOriginalCents += amountCents;
    const itemWeights = uniqueUsers
      .sort((a, b) => {
        if (a === paidByUserId && b !== paidByUserId) return -1;
        if (b === paidByUserId && a !== paidByUserId) return 1;
        return a.localeCompare(b);
      })
      .map((userId) => ({ userId, weight: 1n }));

    const allocatedItem = distributeProportionally(amountCents, itemWeights, paidByUserId);
    for (const [uid, cents] of allocatedItem.entries()) {
      userSubtotalCents.set(uid, (userSubtotalCents.get(uid) ?? 0) + cents);
    }
  }

  const hundredScaled = 100n * SCALE_4;
  const subBig = BigInt(subtotalOriginalCents);
  const scBig = (subBig * scScaled + hundredScaled / 2n) / hundredScaled;
  const preVatBig = subBig + scBig;
  const vatBig = (preVatBig * vatScaled + hundredScaled / 2n) / hundredScaled;

  const serviceChargeOriginalCents = Number(scBig);
  const vatOriginalCents = Number(vatBig);
  const totalOriginalCents = subtotalOriginalCents + serviceChargeOriginalCents + vatOriginalCents;
  const baseAmountCents = convertToBaseCents(totalOriginalCents, exchangeRate);

  const entries = Array.from(userSubtotalCents.entries())
    .sort(([a], [b]) => {
      if (a === paidByUserId && b !== paidByUserId) return -1;
      if (b === paidByUserId && a !== paidByUserId) return 1;
      return a.localeCompare(b);
    })
    .map(([userId, cents]) => ({ userId, weight: BigInt(cents), origSubtotal: cents }));

  const allocatedBase = distributeProportionally(baseAmountCents, entries, paidByUserId);
  const splits: CalculatedSplit[] = entries.map((e) => {
    const owed = allocatedBase.get(e.userId) ?? 0;
    return {
      userId: e.userId,
      owedCents: owed,
      owedAmountBase: centsToDecimal(owed),
      shareValue: centsToDecimal(e.origSubtotal),
    };
  });

  return {
    subtotalOriginalCents,
    serviceChargeOriginalCents,
    vatOriginalCents,
    totalOriginalCents,
    baseAmountCents,
    splits,
  };
}

export interface SimplifiedDebt {
  fromUserId: string;
  toUserId: string;
  amountCents: number;
  amountBase: string;
}

/**
 * Greedy min-cash-flow simplification for groups with >2 members.
 * Input net balances: positive = owed to user, negative = user owes others.
 */
export function simplifyDebts(memberNetBalances: Record<string, number>): SimplifiedDebt[] {
  const creditors: Array<{ userId: string; amount: number }> = [];
  const debtors: Array<{ userId: string; amount: number }> = [];

  for (const [userId, raw] of Object.entries(memberNetBalances)) {
    const cents = Math.round(raw);
    if (cents > 0) creditors.push({ userId, amount: cents });
    else if (cents < 0) debtors.push({ userId, amount: -cents });
  }

  creditors.sort((a, b) => b.amount - a.amount || a.userId.localeCompare(b.userId));
  debtors.sort((a, b) => b.amount - a.amount || a.userId.localeCompare(b.userId));

  const transfers: SimplifiedDebt[] = [];
  let ci = 0;
  let di = 0;

  while (ci < creditors.length && di < debtors.length) {
    const creditor = creditors[ci];
    const debtor = debtors[di];
    const settle = Math.min(creditor.amount, debtor.amount);

    if (settle > 0) {
      transfers.push({
        fromUserId: debtor.userId,
        toUserId: creditor.userId,
        amountCents: settle,
        amountBase: centsToDecimal(settle),
      });
    }

    creditor.amount -= settle;
    debtor.amount -= settle;
    if (creditor.amount === 0) ci += 1;
    if (debtor.amount === 0) di += 1;
  }

  return transfers;
}

export interface BalanceExpenseInput {
  paidBy: string;
  deletedAt: Date | string | null;
  splits: Array<{
    userId: string;
    owedAmountBase: string;
  }>;
}

export interface BalanceSettlementInput {
  fromUserId: string;
  toUserId: string;
  amountBase: string;
}

/**
 * Compute per-user net balance (positive = others owe this user, negative = this user owes others).
 * Soft-deleted expenses are strictly excluded.
 */
export function calculateMemberNetBalances(
  expenses: BalanceExpenseInput[],
  settlements: BalanceSettlementInput[],
  memberIds: string[]
): Record<string, number> {
  const net: Record<string, number> = {};
  for (const id of memberIds) net[id] = 0;

  for (const expense of expenses) {
    if (expense.deletedAt !== null) continue;
    for (const split of expense.splits) {
      if (split.userId === expense.paidBy) continue;
      const cents = decimalToCents(split.owedAmountBase);
      net[expense.paidBy] = (net[expense.paidBy] ?? 0) + cents;
      net[split.userId] = (net[split.userId] ?? 0) - cents;
    }
  }

  for (const s of settlements) {
    const cents = decimalToCents(s.amountBase);
    // fromUser pays back toUser, reducing fromUser's debt (+) and reducing what toUser is owed (-).
    net[s.fromUserId] = (net[s.fromUserId] ?? 0) + cents;
    net[s.toUserId] = (net[s.toUserId] ?? 0) - cents;
  }

  return net;
}

/**
 * Compute pairwise balances from currentUser's perspective.
 * Positive value for partnerId => partner owes currentUser.
 * Negative value for partnerId => currentUser owes partner.
 */
export function calculatePairwiseBalances(
  expenses: BalanceExpenseInput[],
  settlements: BalanceSettlementInput[],
  currentUserId: string
): Record<string, number> {
  const pair: Record<string, number> = {};

  for (const expense of expenses) {
    if (expense.deletedAt !== null) continue;
    for (const split of expense.splits) {
      if (split.userId === expense.paidBy) continue;
      const cents = decimalToCents(split.owedAmountBase);
      if (expense.paidBy === currentUserId) {
        pair[split.userId] = (pair[split.userId] ?? 0) + cents;
      } else if (split.userId === currentUserId) {
        pair[expense.paidBy] = (pair[expense.paidBy] ?? 0) - cents;
      }
    }
  }

  for (const s of settlements) {
    const cents = decimalToCents(s.amountBase);
    if (s.fromUserId === currentUserId) {
      // I paid partner back -> my debt shrinks (+cents toward partner).
      pair[s.toUserId] = (pair[s.toUserId] ?? 0) + cents;
    } else if (s.toUserId === currentUserId) {
      // Partner paid me back -> what partner owes me shrinks (-cents).
      pair[s.fromUserId] = (pair[s.fromUserId] ?? 0) - cents;
    }
  }

  return pair;
}
