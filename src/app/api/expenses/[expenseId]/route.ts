import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { categories, expenses, expenseSplits, groupMembers, groups } from "@/db/schema";
import { logActivity } from "@/lib/activity";
import { getExchangeRate } from "@/lib/fx";
import {
  calculateItemizedSplits,
  calculateSplits,
  centsToDecimal,
  convertToBaseCents,
  decimalToCents,
} from "@/lib/money";
import { updateExpenseSchema } from "@/lib/validators";
import {
  enforceRateLimit,
  handleApiError,
  HttpError,
  jsonNoStore,
  requireGroupMember,
  requireUser,
  verifySameOrigin,
} from "@/lib/security";

const idSchema = z.string().uuid("Invalid expense ID");

export async function PATCH(
  request: Request,
  context: { params: Promise<{ expenseId: string }> }
) {
  try {
    verifySameOrigin(request);
    const user = await requireUser();
    enforceRateLimit(`expense:patch:${user.id}`, 60, 60_000);

    const { expenseId: rawId } = await context.params;
    const expenseId = idSchema.parse(rawId);

    const db = getDb();
    const [existing] = await db
      .select({
        id: expenses.id,
        groupId: expenses.groupId,
      })
      .from(expenses)
      .where(and(eq(expenses.id, expenseId), isNull(expenses.deletedAt)))
      .limit(1);

    if (!existing) throw new HttpError(404, "Expense not found");
    await requireGroupMember(user.id, existing.groupId);

    const body = await request.json();
    const parsed = updateExpenseSchema.parse(body);

    const [groupRows, members, categoryRows] = await Promise.all([
      db
        .select({ defaultCurrency: groups.defaultCurrency })
        .from(groups)
        .where(eq(groups.id, existing.groupId))
        .limit(1),
      db
        .select({ userId: groupMembers.userId })
        .from(groupMembers)
        .where(eq(groupMembers.groupId, existing.groupId)),
      db
        .select({ id: categories.id })
        .from(categories)
        .where(eq(categories.id, parsed.categoryId))
        .limit(1),
    ]);

    const groupRow = groupRows[0];
    if (!groupRow) throw new HttpError(404, "Group not found");
    if (categoryRows.length === 0) throw new HttpError(400, "Invalid category selected");

    const memberSet = new Set(members.map((m) => m.userId));
    if (!memberSet.has(parsed.paidBy)) {
      throw new HttpError(400, "Payer must be a member of this group");
    }
    for (const p of parsed.participants) {
      if (!memberSet.has(p.userId)) {
        throw new HttpError(400, "All split participants must be members of this group");
      }
    }
    if (parsed.splitType === "itemized" && parsed.itemizedData) {
      for (const item of parsed.itemizedData.items) {
        for (const uid of item.assignedUserIds) {
          if (!memberSet.has(uid)) {
            throw new HttpError(400, "All item assignees must be members of this group");
          }
        }
      }
    }

    const baseCurrency = groupRow.defaultCurrency;
    let exchangeRateStr: string;
    if (parsed.originalCurrency === baseCurrency) {
      exchangeRateStr = "1.000000";
    } else if (parsed.exchangeRate) {
      exchangeRateStr = Number(parsed.exchangeRate).toFixed(6);
    } else {
      const fx = await getExchangeRate(parsed.originalCurrency, baseCurrency, parsed.expenseDate);
      exchangeRateStr = fx.rate;
    }

    let originalCents: number;
    let baseCents: number;
    let calculatedSplits;

    try {
      if (parsed.splitType === "itemized" && parsed.itemizedData) {
        const res = calculateItemizedSplits({
          items: parsed.itemizedData.items,
          serviceChargePct: parsed.itemizedData.serviceChargePct,
          vatPct: parsed.itemizedData.vatPct,
          exchangeRate: exchangeRateStr,
          paidByUserId: parsed.paidBy,
        });
        originalCents = res.totalOriginalCents;
        baseCents = res.baseAmountCents;
        calculatedSplits = res.splits;
      } else {
        originalCents = decimalToCents(parsed.originalAmount);
        baseCents = convertToBaseCents(originalCents, exchangeRateStr);
        calculatedSplits = calculateSplits({
          baseAmountCents: baseCents,
          splitType: parsed.splitType,
          participants: parsed.participants,
          paidByUserId: parsed.paidBy,
        });
      }
    } catch (e) {
      throw new HttpError(400, e instanceof Error ? e.message : "Invalid split calculation");
    }

    await Promise.all([
      db
        .update(expenses)
        .set({
          description: parsed.description,
          originalAmount: centsToDecimal(originalCents),
          originalCurrency: parsed.originalCurrency,
          exchangeRate: exchangeRateStr,
          baseAmount: centsToDecimal(baseCents),
          baseCurrency,
          paidBy: parsed.paidBy,
          splitType: parsed.splitType,
          categoryId: parsed.categoryId,
          expenseDate: parsed.expenseDate,
          note: parsed.note ?? null,
          itemizedData: parsed.splitType === "itemized" ? (parsed.itemizedData ?? null) : null,
          updatedAt: new Date(),
        })
        .where(eq(expenses.id, expenseId)),
      db.delete(expenseSplits).where(eq(expenseSplits.expenseId, expenseId)),
    ]);

    await db.insert(expenseSplits).values(
      calculatedSplits.map((s) => ({
        expenseId,
        userId: s.userId,
        owedAmountBase: s.owedAmountBase,
        shareValue: s.shareValue,
      }))
    );

    void logActivity({
      groupId: existing.groupId,
      actorId: user.id,
      action: "expense_updated",
      entityType: "expense",
      entityId: expenseId,
      summary: `Updated "${parsed.description}" (${centsToDecimal(baseCents)} ${baseCurrency})`,
    });

    return jsonNoStore({
      id: expenseId,
      baseAmount: centsToDecimal(baseCents),
      baseCurrency,
      exchangeRate: exchangeRateStr,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ expenseId: string }> }
) {
  try {
    verifySameOrigin(request);
    const user = await requireUser();
    enforceRateLimit(`expense:delete:${user.id}`, 60, 60_000);

    const { expenseId: rawId } = await context.params;
    const expenseId = idSchema.parse(rawId);

    const db = getDb();
    const [existing] = await db
      .select({
        id: expenses.id,
        groupId: expenses.groupId,
        description: expenses.description,
      })
      .from(expenses)
      .where(and(eq(expenses.id, expenseId), isNull(expenses.deletedAt)))
      .limit(1);

    if (!existing) throw new HttpError(404, "Expense not found");
    await requireGroupMember(user.id, existing.groupId);

    await db
      .update(expenses)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(eq(expenses.id, expenseId));

    void logActivity({
      groupId: existing.groupId,
      actorId: user.id,
      action: "expense_deleted",
      entityType: "expense",
      entityId: expenseId,
      summary: `Deleted "${existing.description}"`,
    });

    return jsonNoStore({ id: expenseId, deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
