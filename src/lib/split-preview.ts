import type { SplitType } from "@/db/schema";
import { formatMoneyFromCents } from "./currencies";
import { LocalizedError, type LocalizedText } from "./i18n";
import {
  calculateItemizedSplits,
  calculateSplits,
  convertToBaseCents,
  decimalToCents,
  type CalculatedSplit,
  type ItemizedCalcItem,
  type SplitParticipantInput,
} from "./money";

/** Amounts of an unsaved expense. `splits` is null until the form has all it needs. */
export interface SplitPreview {
  baseCents: number;
  originalCents: number;
  splits: CalculatedSplit[] | null;
  error: LocalizedText | null;
}

interface SplitDraft {
  splitType: SplitType;
  amount: string;
  /** Empty while the rate is unknown. */
  exchangeRate: string;
  baseCurrency: string;
  paidBy: string;
  participants: SplitParticipantInput[];
  items: ItemizedCalcItem[];
  serviceChargePct: string;
  vatPct: string;
}

const EMPTY: SplitPreview = { baseCents: 0, originalCents: 0, splits: null, error: null };

/** Calculates what the form shows, with an error text when the parts don't add up. */
export function previewSplit(draft: SplitDraft): SplitPreview {
  try {
    return draft.splitType === "itemized" ? previewItems(draft) : previewAmount(draft);
  } catch (err) {
    if (err instanceof LocalizedError) return { ...EMPTY, error: err.text };
    throw err;
  }
}

function previewItems(draft: SplitDraft): SplitPreview {
  const items = draft.items.filter((item) => Number(item.amount) > 0);
  if (items.length === 0) {
    return {
      ...EMPTY,
      error: { th: "ใส่ราคารายการเพื่อดูยอดหาร", en: "Enter item prices to see the split" },
    };
  }
  const hasRate = Number(draft.exchangeRate) > 0;
  const result = calculateItemizedSplits({
    items,
    serviceChargePct: draft.serviceChargePct || "0",
    vatPct: draft.vatPct || "0",
    exchangeRate: hasRate ? draft.exchangeRate : "1",
    paidByUserId: draft.paidBy,
  });
  return {
    baseCents: hasRate ? result.baseAmountCents : 0,
    originalCents: result.totalOriginalCents,
    splits: hasRate ? result.splits : null,
    error: null,
  };
}

function previewAmount(draft: SplitDraft): SplitPreview {
  if (!(Number(draft.amount) > 0)) return EMPTY;
  const originalCents = decimalToCents(draft.amount);
  if (!(Number(draft.exchangeRate) > 0)) return { ...EMPTY, originalCents };
  const baseCents = convertToBaseCents(originalCents, draft.exchangeRate);

  const error = getMismatch(draft, baseCents);
  if (error) return { baseCents, originalCents, splits: null, error };

  const splits = calculateSplits({
    baseAmountCents: baseCents,
    splitType: draft.splitType,
    participants: draft.participants,
    paidByUserId: draft.paidBy,
  });
  return { baseCents, originalCents, splits, error: null };
}

/** Returns how far typed amounts or percentages are from the total, or null when they match. */
function getMismatch(
  { splitType, participants, baseCurrency }: SplitDraft,
  baseCents: number
): LocalizedText | null {
  if (splitType === "exact") {
    const leftCents =
      baseCents - participants.reduce((sum, p) => sum + decimalToCents(p.value ?? "0"), 0);
    if (leftCents === 0) return null;
    const left = formatMoneyFromCents(Math.abs(leftCents), baseCurrency);
    return leftCents > 0
      ? { th: `เหลืออีก ${left}`, en: `${left} left` }
      : { th: `เกินมา ${left}`, en: `${left} too much` };
  }
  if (splitType === "percentage") {
    const total = Number(participants.reduce((sum, p) => sum + Number(p.value), 0).toFixed(4));
    if (total === 100) return null;
    return { th: `รวม ${total}% ต้องครบ 100%`, en: `The total is ${total}%. It must be 100%` };
  }
  return null;
}
