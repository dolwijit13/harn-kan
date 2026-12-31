import { z } from "zod";
import { getDb } from "@/db";
import { expenses } from "@/db/schema";
import { formatMoneyFromDecimal } from "@/lib/currencies";
import { logActivity } from "@/lib/activity";
import { insertSplits, prepareExpense } from "@/lib/expense-write";
import { notifyGroupMembers } from "@/lib/push";
import { createExpenseSchema, currencyCodeSchema, monthSchema } from "@/lib/validators";
import { getGroupExpensesForUser } from "@/lib/workspace-queries";
import {
  enforceRateLimit,
  handleApiError,
  jsonNoStore,
  requireGroupMember,
  requireUser,
  verifySameOrigin,
} from "@/lib/security";

const groupIdQuerySchema = z.string().uuid("Valid groupId is required");
const categoryFilterSchema = z.string().uuid().optional();
const limitQuerySchema = z.coerce.number().int().min(1).max(200).optional();

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    enforceRateLimit(`expenses:get:${user.id}`, 120, 60_000);

    const { searchParams } = new URL(request.url);
    const groupId = groupIdQuerySchema.parse(searchParams.get("groupId"));
    const monthParam = searchParams.get("month");
    const categoryParam = searchParams.get("categoryId");
    const currencyParam = searchParams.get("currency");
    const searchParam = searchParams.get("search");
    const limitParam = searchParams.get("limit");

    const month = monthParam ? monthSchema.parse(monthParam) : undefined;
    const categoryId = categoryParam ? categoryFilterSchema.parse(categoryParam) : undefined;
    const currency = currencyParam ? currencyCodeSchema.parse(currencyParam) : undefined;
    const search = searchParam ? searchParam.slice(0, 80) : undefined;
    const limit = limitParam ? limitQuerySchema.parse(limitParam) : undefined;

    const items = await getGroupExpensesForUser({
      userId: user.id,
      groupId,
      month,
      categoryId,
      currency,
      search,
      limit,
    });

    return jsonNoStore({ expenses: items });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    verifySameOrigin(request);
    const user = await requireUser();
    enforceRateLimit(`expenses:post:${user.id}`, 60, 60_000);

    const body = await request.json();
    const parsed = createExpenseSchema.parse(body);

    await requireGroupMember(user.id, parsed.groupId);
    const { groupName, values, splits } = await prepareExpense(parsed.groupId, parsed);

    const db = getDb();
    const expenseId = crypto.randomUUID();
    await db.batch([
      db
        .insert(expenses)
        .values({ id: expenseId, groupId: parsed.groupId, createdBy: user.id, ...values }),
      insertSplits(expenseId, splits),
    ]);

    const amount = formatMoneyFromDecimal(values.baseAmount, values.baseCurrency);
    const summary = {
      th: `เพิ่ม "${parsed.description}" (${amount})`,
      en: `added "${parsed.description}" (${amount})`,
    };

    void logActivity({
      groupId: parsed.groupId,
      actorId: user.id,
      action: "expense_created",
      entityType: "expense",
      entityId: expenseId,
      summary,
    });

    void notifyGroupMembers({
      groupId: parsed.groupId,
      actorId: user.id,
      title: {
        th: `${groupName} · รายการใหม่`,
        en: `${groupName} · New expense`,
      },
      action: summary,
      url: "/expenses",
    });

    return jsonNoStore(
      {
        id: expenseId,
        baseAmount: values.baseAmount,
        baseCurrency: values.baseCurrency,
        exchangeRate: values.exchangeRate,
        splits: splits.map((s) => ({
          userId: s.userId,
          owedAmountBase: s.owedAmountBase,
          shareValue: s.shareValue,
        })),
      },
      201
    );
  } catch (err) {
    return handleApiError(err);
  }
}
