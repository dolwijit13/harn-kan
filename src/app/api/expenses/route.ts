import { and, desc, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  categories,
  expenses,
  expenseSplits,
  groupMembers,
  groups,
  users,
} from "@/db/schema";
import { getExchangeRate } from "@/lib/fx";
import {
  calculateSplits,
  centsToDecimal,
  convertToBaseCents,
  decimalToCents,
} from "@/lib/money";
import { createExpenseSchema, monthSchema } from "@/lib/validators";
import {
  enforceRateLimit,
  handleApiError,
  HttpError,
  jsonNoStore,
  requireGroupMember,
  requireUser,
  verifySameOrigin,
} from "@/lib/security";

const groupIdQuerySchema = z.string().uuid("Valid groupId is required");
const categoryFilterSchema = z.string().uuid().optional();

function getMonthDateBounds(month: string): { start: string; end: string } {
  const [yStr, mStr] = month.split("-");
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  const lastDay = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate();
  return {
    start: `${yStr}-${mStr}-01`,
    end: `${yStr}-${mStr}-${String(lastDay).padStart(2, "0")}`,
  };
}

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    enforceRateLimit(`expenses:get:${user.id}`, 120, 60_000);

    const { searchParams } = new URL(request.url);
    const groupId = groupIdQuerySchema.parse(searchParams.get("groupId"));
    const monthParam = searchParams.get("month");
    const categoryParam = searchParams.get("categoryId");

    await requireGroupMember(user.id, groupId);

    const conditions = [eq(expenses.groupId, groupId), isNull(expenses.deletedAt)];

    if (monthParam) {
      const month = monthSchema.parse(monthParam);
      const { start, end } = getMonthDateBounds(month);
      conditions.push(gte(expenses.expenseDate, start));
      conditions.push(lte(expenses.expenseDate, end));
    }

    if (categoryParam) {
      const catId = categoryFilterSchema.parse(categoryParam);
      if (catId) conditions.push(eq(expenses.categoryId, catId));
    }

    const db = getDb();
    const expenseRows = await db
      .select({
        id: expenses.id,
        groupId: expenses.groupId,
        description: expenses.description,
        originalAmount: expenses.originalAmount,
        originalCurrency: expenses.originalCurrency,
        exchangeRate: expenses.exchangeRate,
        baseAmount: expenses.baseAmount,
        baseCurrency: expenses.baseCurrency,
        paidBy: expenses.paidBy,
        splitType: expenses.splitType,
        categoryId: expenses.categoryId,
        expenseDate: expenses.expenseDate,
        note: expenses.note,
        createdAt: expenses.createdAt,
        categorySlug: categories.slug,
        categoryName: categories.name,
        categoryNameTh: categories.nameTh,
        categoryIcon: categories.icon,
        categoryColor: categories.color,
        paidByName: users.name,
      })
      .from(expenses)
      .innerJoin(categories, eq(categories.id, expenses.categoryId))
      .innerJoin(users, eq(users.id, expenses.paidBy))
      .where(and(...conditions))
      .orderBy(desc(expenses.expenseDate), desc(expenses.createdAt));

    const expenseIds = expenseRows.map((e) => e.id);
    const splitRows =
      expenseIds.length > 0
        ? await db
            .select({
              expenseId: expenseSplits.expenseId,
              userId: expenseSplits.userId,
              userName: users.name,
              owedAmountBase: expenseSplits.owedAmountBase,
              shareValue: expenseSplits.shareValue,
            })
            .from(expenseSplits)
            .innerJoin(users, eq(users.id, expenseSplits.userId))
            .where(inArray(expenseSplits.expenseId, expenseIds))
        : [];

    const splitsByExpense = new Map<string, typeof splitRows>();
    for (const s of splitRows) {
      const list = splitsByExpense.get(s.expenseId) ?? [];
      list.push(s);
      splitsByExpense.set(s.expenseId, list);
    }

    const items = expenseRows.map((e) => ({
      id: e.id,
      groupId: e.groupId,
      description: e.description,
      originalAmount: e.originalAmount,
      originalCurrency: e.originalCurrency,
      exchangeRate: e.exchangeRate,
      baseAmount: e.baseAmount,
      baseCurrency: e.baseCurrency,
      paidBy: e.paidBy,
      paidByName: e.paidByName,
      splitType: e.splitType,
      categoryId: e.categoryId,
      category: {
        id: e.categoryId,
        slug: e.categorySlug,
        name: e.categoryName,
        nameTh: e.categoryNameTh,
        icon: e.categoryIcon,
        color: e.categoryColor,
      },
      expenseDate: e.expenseDate,
      note: e.note,
      createdAt: e.createdAt.toISOString(),
      splits: (splitsByExpense.get(e.id) ?? []).map((s) => ({
        userId: s.userId,
        userName: s.userName,
        owedAmountBase: s.owedAmountBase,
        shareValue: s.shareValue,
      })),
    }));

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
    const db = getDb();

    const [groupRow] = await db
      .select({ id: groups.id, defaultCurrency: groups.defaultCurrency })
      .from(groups)
      .where(eq(groups.id, parsed.groupId))
      .limit(1);

    if (!groupRow) throw new HttpError(404, "Group not found");

    const members = await db
      .select({ userId: groupMembers.userId })
      .from(groupMembers)
      .where(eq(groupMembers.groupId, parsed.groupId));
    const memberSet = new Set(members.map((m) => m.userId));

    if (!memberSet.has(parsed.paidBy)) {
      throw new HttpError(400, "Payer must be a member of this group");
    }
    for (const p of parsed.participants) {
      if (!memberSet.has(p.userId)) {
        throw new HttpError(400, "All split participants must be members of this group");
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

    const originalCents = decimalToCents(parsed.originalAmount);
    const baseCents = convertToBaseCents(originalCents, exchangeRateStr);

    let calculatedSplits;
    try {
      calculatedSplits = calculateSplits({
        baseAmountCents: baseCents,
        splitType: parsed.splitType,
        participants: parsed.participants,
        paidByUserId: parsed.paidBy,
      });
    } catch (e) {
      throw new HttpError(400, e instanceof Error ? e.message : "Invalid split calculation");
    }

    const [categoryRow] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.id, parsed.categoryId))
      .limit(1);

    if (!categoryRow) {
      throw new HttpError(400, "Invalid category selected");
    }

    const [inserted] = await db
      .insert(expenses)
      .values({
        groupId: parsed.groupId,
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
        createdBy: user.id,
      })
      .returning({ id: expenses.id });

    await db.insert(expenseSplits).values(
      calculatedSplits.map((s) => ({
        expenseId: inserted.id,
        userId: s.userId,
        owedAmountBase: s.owedAmountBase,
        shareValue: s.shareValue,
      }))
    );

    return jsonNoStore(
      {
        id: inserted.id,
        baseAmount: centsToDecimal(baseCents),
        baseCurrency,
        exchangeRate: exchangeRateStr,
        splits: calculatedSplits.map((s) => ({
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
