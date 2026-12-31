import { and, eq, inArray, lte } from "drizzle-orm";
import { getDb } from "@/db";
import {
  expenses,
  expenseSplits,
  groups,
  recurringExpenses,
  type RecurringFrequency,
} from "@/db/schema";
import { logActivity } from "./activity";
import { getExchangeRate } from "./fx";
import {
  calculateSplits,
  centsToDecimal,
  convertToBaseCents,
  decimalToCents,
} from "./money";
import { getTodayDateString } from "./utils";

/**
 * Pure date advancement for recurring bills with month-end clamping (e.g. Jan 31 -> Feb 28).
 */
export function advanceRecurringDate(
  dateStr: string,
  frequency: RecurringFrequency
): string {
  const [yStr, mStr, dStr] = dateStr.split("-");
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  const day = Number(dStr);

  if (frequency === "weekly" || frequency === "biweekly") {
    const delta = frequency === "weekly" ? 7 : 14;
    const next = new Date(Date.UTC(year, monthIdx, day + delta));
    return next.toISOString().slice(0, 10);
  }

  if (frequency === "monthly") {
    const targetMonth = monthIdx + 1;
    const targetYear = year + Math.floor(targetMonth / 12);
    const normalizedMonth = targetMonth % 12;
    const lastDay = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
    const clampedDay = Math.min(day, lastDay);
    return `${targetYear}-${String(normalizedMonth + 1).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`;
  }

  // yearly
  const targetYear = year + 1;
  const lastDay = new Date(Date.UTC(targetYear, monthIdx + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDay);
  return `${targetYear}-${String(monthIdx + 1).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`;
}

export async function processDueRecurringExpenses(options?: {
  groupId?: string;
  asOfDate?: string;
  actorId?: string;
}): Promise<{ createdCount: number; skippedCount: number }> {
  const db = getDb();
  const today = options?.asOfDate ?? getTodayDateString();

  const conditions = [
    eq(recurringExpenses.isActive, true),
    lte(recurringExpenses.nextRunDate, today),
  ];
  if (options?.groupId) {
    conditions.push(eq(recurringExpenses.groupId, options.groupId));
  }

  const dueRows = await db
    .select()
    .from(recurringExpenses)
    .where(and(...conditions));

  if (dueRows.length === 0) {
    return { createdCount: 0, skippedCount: 0 };
  }

  const groupIds = Array.from(new Set(dueRows.map((r) => r.groupId)));
  const groupRows = await db
    .select({ id: groups.id, defaultCurrency: groups.defaultCurrency })
    .from(groups)
    .where(inArray(groups.id, groupIds));
  const currencyMap = new Map(groupRows.map((g) => [g.id, g.defaultCurrency]));

  let createdCount = 0;
  let skippedCount = 0;

  for (const rec of dueRows) {
    const baseCurrency = currencyMap.get(rec.groupId);
    if (!baseCurrency) {
      skippedCount += 1;
      continue;
    }

    try {
      let exchangeRateStr = "1.000000";
      if (rec.originalCurrency !== baseCurrency) {
        const fx = await getExchangeRate(rec.originalCurrency, baseCurrency, rec.nextRunDate);
        exchangeRateStr = fx.rate;
      }

      const originalCents = decimalToCents(rec.originalAmount);
      const baseCents = convertToBaseCents(originalCents, exchangeRateStr);
      const splits = calculateSplits({
        baseAmountCents: baseCents,
        splitType: rec.splitType,
        participants: rec.participants,
        paidByUserId: rec.paidBy,
      });

      const [inserted] = await db
        .insert(expenses)
        .values({
          groupId: rec.groupId,
          description: rec.description,
          originalAmount: centsToDecimal(originalCents),
          originalCurrency: rec.originalCurrency,
          exchangeRate: exchangeRateStr,
          baseAmount: centsToDecimal(baseCents),
          baseCurrency,
          paidBy: rec.paidBy,
          splitType: rec.splitType,
          categoryId: rec.categoryId,
          expenseDate: rec.nextRunDate,
          note: rec.note ? `${rec.note} (auto-recurring)` : "Auto-generated recurring bill",
          createdBy: options?.actorId ?? rec.createdBy,
        })
        .returning({ id: expenses.id });

      await db.insert(expenseSplits).values(
        splits.map((s) => ({
          expenseId: inserted.id,
          userId: s.userId,
          owedAmountBase: s.owedAmountBase,
          shareValue: s.shareValue,
        }))
      );

      const nextDate = advanceRecurringDate(rec.nextRunDate, rec.frequency);
      await db
        .update(recurringExpenses)
        .set({ nextRunDate: nextDate, updatedAt: new Date() })
        .where(eq(recurringExpenses.id, rec.id));

      await logActivity({
        groupId: rec.groupId,
        actorId: options?.actorId ?? rec.createdBy,
        action: "recurring_ran",
        entityType: "expense",
        entityId: inserted.id,
        summary: `Auto-logged recurring bill "${rec.description}" (${centsToDecimal(baseCents)} ${baseCurrency})`,
      });

      createdCount += 1;
    } catch (err) {
      console.error(
        `[recurring] Failed to run ${rec.id}:`,
        err instanceof Error ? err.message : "unknown"
      );
      skippedCount += 1;
    }
  }

  return { createdCount, skippedCount };
}
