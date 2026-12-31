import { eq } from "drizzle-orm";
import type { z } from "zod";
import { getDb } from "@/db";
import { categories, expenseSplits, groupMembers, groups } from "@/db/schema";
import { getExchangeRate } from "./fx";
import {
  calculateItemizedSplits,
  calculateSplits,
  centsToDecimal,
  convertToBaseCents,
  decimalToCents,
  type CalculatedSplit,
} from "./money";
import { HttpError } from "./security";
import type { updateExpenseSchema } from "./validators";

/**
 * Checks an expense against its group and calculates the column values and splits to save.
 */
export async function prepareExpense(
  groupId: string,
  input: z.infer<typeof updateExpenseSchema>
) {
  const db = getDb();

  const [groupRows, members, categoryRows] = await Promise.all([
    db
      .select({ defaultCurrency: groups.defaultCurrency, name: groups.name })
      .from(groups)
      .where(eq(groups.id, groupId))
      .limit(1),
    db
      .select({ userId: groupMembers.userId })
      .from(groupMembers)
      .where(eq(groupMembers.groupId, groupId)),
    db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.id, input.categoryId))
      .limit(1),
  ]);

  const groupRow = groupRows[0];
  if (!groupRow) throw new HttpError(404, "ไม่พบกลุ่มนี้", "This group doesn't exist");
  if (categoryRows.length === 0)
    throw new HttpError(400, "หมวดหมู่นี้ใช้ไม่ได้", "This category can't be used");

  const memberSet = new Set(members.map((m) => m.userId));
  if (!memberSet.has(input.paidBy)) {
    throw new HttpError(400, "คนจ่ายต้องอยู่ในกลุ่มนี้", "The payer must be in this group");
  }
  for (const p of input.participants) {
    if (!memberSet.has(p.userId)) {
      throw new HttpError(
        400,
        "คนที่หารต้องอยู่ในกลุ่มนี้ทุกคน",
        "Everyone who shares the cost must be in this group"
      );
    }
  }

  const itemizedData = input.splitType === "itemized" ? (input.itemizedData ?? null) : null;
  for (const item of itemizedData?.items ?? []) {
    for (const uid of item.assignedUserIds) {
      if (!memberSet.has(uid)) {
        throw new HttpError(
          400,
          "คนที่หารแต่ละรายการต้องอยู่ในกลุ่มนี้",
          "Everyone who shares an item must be in this group"
        );
      }
    }
  }

  const baseCurrency = groupRow.defaultCurrency;
  let exchangeRate: string;
  if (input.originalCurrency === baseCurrency) {
    exchangeRate = "1.000000";
  } else if (input.exchangeRate) {
    exchangeRate = Number(input.exchangeRate).toFixed(6);
  } else {
    const fx = await getExchangeRate(input.originalCurrency, baseCurrency, input.expenseDate);
    exchangeRate = fx.rate;
  }

  let originalCents: number;
  let baseCents: number;
  let splits: CalculatedSplit[];

  if (itemizedData) {
    const res = calculateItemizedSplits({
      items: itemizedData.items,
      serviceChargePct: itemizedData.serviceChargePct,
      vatPct: itemizedData.vatPct,
      exchangeRate,
      paidByUserId: input.paidBy,
    });
    originalCents = res.totalOriginalCents;
    baseCents = res.baseAmountCents;
    splits = res.splits;
  } else {
    originalCents = decimalToCents(input.originalAmount);
    baseCents = convertToBaseCents(originalCents, exchangeRate);
    splits = calculateSplits({
      baseAmountCents: baseCents,
      splitType: input.splitType,
      participants: input.participants,
      paidByUserId: input.paidBy,
    });
  }

  return {
    groupName: groupRow.name,
    values: {
      description: input.description,
      originalAmount: centsToDecimal(originalCents),
      originalCurrency: input.originalCurrency,
      exchangeRate,
      baseAmount: centsToDecimal(baseCents),
      baseCurrency,
      paidBy: input.paidBy,
      splitType: input.splitType,
      categoryId: input.categoryId,
      expenseDate: input.expenseDate,
      note: input.note ?? null,
      itemizedData,
    },
    splits,
  };
}

/** Returns the insert statement for the splits of one expense, to run in the batch that saves it. */
export function insertSplits(expenseId: string, splits: CalculatedSplit[]) {
  return getDb()
    .insert(expenseSplits)
    .values(
      splits.map((s) => ({
        expenseId,
        userId: s.userId,
        owedAmountBase: s.owedAmountBase,
        shareValue: s.shareValue,
      }))
    );
}
