import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { categories, expenses, expenseSplits, groups } from "@/db/schema";
import { computeMonthlyAnalytics } from "@/lib/analytics";
import { monthSchema } from "@/lib/validators";
import {
  enforceRateLimit,
  handleApiError,
  HttpError,
  jsonNoStore,
  requireGroupMember,
  requireUser,
} from "@/lib/security";
import { getCurrentMonthString } from "@/lib/utils";

const groupIdQuerySchema = z.string().uuid("Valid groupId is required");

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    enforceRateLimit(`analytics:get:${user.id}`, 120, 60_000);

    const { searchParams } = new URL(request.url);
    const groupId = groupIdQuerySchema.parse(searchParams.get("groupId"));
    const month = monthSchema.parse(searchParams.get("month") ?? getCurrentMonthString());
    const monthsRaw = searchParams.get("months");
    const trendMonths: 6 | 12 = monthsRaw === "12" ? 12 : 6;

    await requireGroupMember(user.id, groupId);

    const db = getDb();
    const [groupRow] = await db
      .select({ defaultCurrency: groups.defaultCurrency })
      .from(groups)
      .where(eq(groups.id, groupId))
      .limit(1);
    if (!groupRow) throw new HttpError(404, "Group not found");

    const expenseRows = await db
      .select({
        id: expenses.id,
        expenseDate: expenses.expenseDate,
        baseAmount: expenses.baseAmount,
        paidBy: expenses.paidBy,
        categoryId: expenses.categoryId,
        deletedAt: expenses.deletedAt,
        categoryName: categories.name,
        categoryNameTh: categories.nameTh,
        categoryColor: categories.color,
        categoryIcon: categories.icon,
      })
      .from(expenses)
      .innerJoin(categories, eq(categories.id, expenses.categoryId))
      .where(and(eq(expenses.groupId, groupId), isNull(expenses.deletedAt)));

    const expenseIds = expenseRows.map((e) => e.id);
    const splitRows =
      expenseIds.length > 0
        ? await db
            .select({
              expenseId: expenseSplits.expenseId,
              userId: expenseSplits.userId,
              owedAmountBase: expenseSplits.owedAmountBase,
            })
            .from(expenseSplits)
            .where(inArray(expenseSplits.expenseId, expenseIds))
        : [];

    const splitsByExpense = new Map<string, Array<{ userId: string; owedAmountBase: string }>>();
    for (const s of splitRows) {
      const list = splitsByExpense.get(s.expenseId) ?? [];
      list.push({ userId: s.userId, owedAmountBase: s.owedAmountBase });
      splitsByExpense.set(s.expenseId, list);
    }

    const analytics = computeMonthlyAnalytics({
      expenses: expenseRows.map((e) => ({
        ...e,
        splits: splitsByExpense.get(e.id) ?? [],
      })),
      currentUserId: user.id,
      month,
      trendMonths,
    });

    return jsonNoStore({
      currency: groupRow.defaultCurrency,
      ...analytics,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
