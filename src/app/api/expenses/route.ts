import { eq } from "drizzle-orm";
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
import { notifyGroupMembers } from "@/lib/push";
import { createExpenseSchema, currencyCodeSchema, monthSchema } from "@/lib/validators";
import { getGroupExpensesForUser } from "@/lib/workspace-queries";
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
    const db = getDb();

    const [groupRows, members, categoryRows] = await Promise.all([
      db
        .select({ id: groups.id, defaultCurrency: groups.defaultCurrency, name: groups.name })
        .from(groups)
        .where(eq(groups.id, parsed.groupId))
        .limit(1),
      db
        .select({ userId: groupMembers.userId })
        .from(groupMembers)
        .where(eq(groupMembers.groupId, parsed.groupId)),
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
        itemizedData: parsed.splitType === "itemized" ? (parsed.itemizedData ?? null) : null,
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

    void logActivity({
      groupId: parsed.groupId,
      actorId: user.id,
      action: "expense_created",
      entityType: "expense",
      entityId: inserted.id,
      summary: `Added "${parsed.description}" (${centsToDecimal(baseCents)} ${baseCurrency})`,
    });

    void notifyGroupMembers({
      groupId: parsed.groupId,
      excludeUserId: user.id,
      title: `${groupRow.name} · New Expense`,
      body: `${user.name ?? "Someone"} added "${parsed.description}" (${centsToDecimal(baseCents)} ${baseCurrency})`,
      url: "/expenses",
    });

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
