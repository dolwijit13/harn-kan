import { and, eq, inArray, lte, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  expenses,
  expenseSplits,
  groups,
  recurringExpenses,
  type RecurringFrequency,
} from "@/db/schema";
import { formatMoneyFromDecimal } from "./currencies";
import { logActivity } from "./activity";
import { getExchangeRate } from "./fx";
import {
  calculateSplits,
  centsToDecimal,
  convertToBaseCents,
  decimalToCents,
} from "./money";
import { getTodayDateString } from "./utils";

export function getAnchorDay(dateStr: string): number {
  return Number(dateStr.slice(8));
}

/**
 * Returns the next run date of a recurring bill. Monthly and yearly bills run on the anchor day,
 * or on the last day of a shorter month.
 */
export function advanceRecurringDate(
  dateStr: string,
  frequency: RecurringFrequency,
  anchorDay: number
): string {
  const [yStr, mStr, dStr] = dateStr.split("-");
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;

  if (frequency === "weekly" || frequency === "biweekly") {
    const delta = frequency === "weekly" ? 7 : 14;
    const next = new Date(Date.UTC(year, monthIdx, Number(dStr) + delta));
    return next.toISOString().slice(0, 10);
  }

  if (frequency === "monthly") {
    const targetMonth = monthIdx + 1;
    const targetYear = year + Math.floor(targetMonth / 12);
    const normalizedMonth = targetMonth % 12;
    const lastDay = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
    const clampedDay = Math.min(anchorDay, lastDay);
    return `${targetYear}-${String(normalizedMonth + 1).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`;
  }

  // yearly
  const targetYear = year + 1;
  const lastDay = new Date(Date.UTC(targetYear, monthIdx + 1, 0)).getUTCDate();
  const clampedDay = Math.min(anchorDay, lastDay);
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

      // One statement claims the run and saves its expense, so two runs can't both save it.
      const nextDate = advanceRecurringDate(rec.nextRunDate, rec.frequency, rec.anchorDay);
      const note = rec.note ? `${rec.note} (บิลประจำ)` : "บันทึกจากบิลประจำ";
      const result = await db.execute<{ id: string }>(sql`
        WITH claimed AS (
          UPDATE ${recurringExpenses}
          SET "next_run_date" = ${nextDate}, "updated_at" = now()
          WHERE "id" = ${rec.id} AND "next_run_date" = ${rec.nextRunDate} AND "is_active"
          RETURNING *
        ), created AS (
          INSERT INTO ${expenses} (
            "group_id", "description", "original_amount", "original_currency", "exchange_rate",
            "base_amount", "base_currency", "paid_by", "split_type", "category_id",
            "expense_date", "note", "created_by"
          )
          SELECT
            "group_id", "description", ${rec.originalAmount}::numeric, "original_currency",
            ${exchangeRateStr}::numeric, ${centsToDecimal(baseCents)}::numeric, ${baseCurrency},
            "paid_by", "split_type", "category_id", ${rec.nextRunDate}::date, ${note},
            ${options?.actorId ?? rec.createdBy}::uuid
          FROM claimed
          RETURNING "id"
        ), saved_splits AS (
          INSERT INTO ${expenseSplits} ("expense_id", "user_id", "owed_amount_base", "share_value")
          SELECT created."id", s."userId", s."owedAmountBase", s."shareValue"
          FROM created, jsonb_to_recordset(${JSON.stringify(splits)}::jsonb)
            AS s("userId" uuid, "owedAmountBase" numeric, "shareValue" numeric)
        )
        SELECT "id" FROM created
      `);
      const created = result.rows[0];
      if (!created) {
        skippedCount += 1;
        continue;
      }

      const amount = formatMoneyFromDecimal(centsToDecimal(baseCents), baseCurrency);
      await logActivity({
        groupId: rec.groupId,
        actorId: options?.actorId ?? rec.createdBy,
        action: "recurring_ran",
        entityType: "expense",
        entityId: created.id,
        summary: {
          th: `บันทึกบิลประจำ "${rec.description}" (${amount})`,
          en: `recorded the recurring bill "${rec.description}" (${amount})`,
        },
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
