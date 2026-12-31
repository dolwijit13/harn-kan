import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { expenses, expenseSplits, groups } from "@/db/schema";
import { formatMoneyFromDecimal } from "@/lib/currencies";
import { logActivity } from "@/lib/activity";
import { insertSplits, prepareExpense } from "@/lib/expense-write";
import { notifyGroupMembers } from "@/lib/push";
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

    if (!existing) throw new HttpError(404, "ไม่พบรายการนี้", "This expense doesn't exist");
    await requireGroupMember(user.id, existing.groupId);

    const body = await request.json();
    const parsed = updateExpenseSchema.parse(body);

    const { groupName, values, splits } = await prepareExpense(existing.groupId, parsed);

    // The update comes first: its row lock makes a concurrent edit wait before it deletes splits.
    await db.batch([
      db
        .update(expenses)
        .set({ ...values, updatedAt: new Date() })
        .where(eq(expenses.id, expenseId)),
      db.delete(expenseSplits).where(eq(expenseSplits.expenseId, expenseId)),
      insertSplits(expenseId, splits),
    ]);

    const amount = formatMoneyFromDecimal(values.baseAmount, values.baseCurrency);
    const summary = {
      th: `แก้ไข "${parsed.description}" (${amount})`,
      en: `edited "${parsed.description}" (${amount})`,
    };

    void logActivity({
      groupId: existing.groupId,
      actorId: user.id,
      action: "expense_updated",
      entityType: "expense",
      entityId: expenseId,
      summary,
    });

    void notifyGroupMembers({
      groupId: existing.groupId,
      actorId: user.id,
      title: {
        th: `${groupName} · แก้ไขรายการ`,
        en: `${groupName} · Expense edited`,
      },
      action: summary,
      url: "/expenses",
    });

    return jsonNoStore({
      id: expenseId,
      baseAmount: values.baseAmount,
      baseCurrency: values.baseCurrency,
      exchangeRate: values.exchangeRate,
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
        baseAmount: expenses.baseAmount,
        baseCurrency: expenses.baseCurrency,
        groupName: groups.name,
      })
      .from(expenses)
      .innerJoin(groups, eq(groups.id, expenses.groupId))
      .where(and(eq(expenses.id, expenseId), isNull(expenses.deletedAt)))
      .limit(1);

    if (!existing) throw new HttpError(404, "ไม่พบรายการนี้", "This expense doesn't exist");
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
      summary: { th: `ลบ "${existing.description}"`, en: `deleted "${existing.description}"` },
    });

    void notifyGroupMembers({
      groupId: existing.groupId,
      actorId: user.id,
      title: {
        th: `${existing.groupName} · ลบรายการ`,
        en: `${existing.groupName} · Expense deleted`,
      },
      action: {
        th: `ลบ "${existing.description}" (${formatMoneyFromDecimal(existing.baseAmount, existing.baseCurrency)})`,
        en: `deleted "${existing.description}" (${formatMoneyFromDecimal(existing.baseAmount, existing.baseCurrency)})`,
      },
      url: "/expenses",
    });

    return jsonNoStore({ id: expenseId, deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
