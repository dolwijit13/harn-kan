import { and, asc, desc, eq, gte, ilike, inArray, isNull, lte, ne, or } from "drizzle-orm";
import { getDb } from "@/db";
import {
  categories,
  expenses,
  expenseSplits,
  groupMembers,
  groups,
  settlements,
  users,
} from "@/db/schema";
import { ensureDefaultCategories } from "@/db/seed";
import { computeMonthlyAnalytics, type MonthlyAnalyticsResult } from "./analytics";
import { ensureUserWorkspace } from "./bootstrap";
import {
  calculateMemberNetBalances,
  centsToDecimal,
  simplifyDebts,
} from "./money";
import { HttpError, requireGroupMember } from "./security";
import type {
  CategoryDTO,
  ExpenseDTO,
  GroupDetailDTO,
  GroupSummaryDTO,
  SimplifiedDebtDTO,
} from "./types";
import { shiftMonth } from "./utils";

/** Number of latest expenses that teach a group its categories. */
const PAST_CATEGORY_EXPENSES = 500;

const CATEGORIES_TTL_MS = 10 * 60_000;
let cachedCategories: { rows: CategoryDTO[]; expiresAt: number } | null = null;

export async function getCachedCategories(): Promise<CategoryDTO[]> {
  if (cachedCategories && Date.now() < cachedCategories.expiresAt) {
    return cachedCategories.rows;
  }
  const db = getDb();
  await ensureDefaultCategories(db);
  const rows = await db
    .select({
      id: categories.id,
      slug: categories.slug,
      name: categories.name,
      nameTh: categories.nameTh,
      icon: categories.icon,
      color: categories.color,
    })
    .from(categories)
    .orderBy(asc(categories.name));

  cachedCategories = {
    rows,
    expiresAt: Date.now() + CATEGORIES_TTL_MS,
  };
  return rows;
}

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "***";
  const prefix = local.slice(0, 2);
  return `${prefix}***@${domain}`;
}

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

export async function getUserGroupsSummary(
  userId: string,
  defaultCurrency: string
): Promise<GroupSummaryDTO[]> {
  const db = getDb();

  let memberships = await db
    .select({
      groupId: groups.id,
      name: groups.name,
      type: groups.type,
      defaultCurrency: groups.defaultCurrency,
      inviteCode: groups.inviteCode,
      role: groupMembers.role,
    })
    .from(groupMembers)
    .innerJoin(groups, eq(groups.id, groupMembers.groupId))
    .where(eq(groupMembers.userId, userId));

  if (memberships.length === 0) {
    await ensureUserWorkspace(userId, defaultCurrency);
    memberships = await db
      .select({
        groupId: groups.id,
        name: groups.name,
        type: groups.type,
        defaultCurrency: groups.defaultCurrency,
        inviteCode: groups.inviteCode,
        role: groupMembers.role,
      })
      .from(groupMembers)
      .innerJoin(groups, eq(groups.id, groupMembers.groupId))
      .where(eq(groupMembers.userId, userId));
  }

  if (memberships.length === 0) return [];

  const groupIds = memberships.map((m) => m.groupId);

  const [allMembers, expenseWithSplitsRows, allSettlements] = await Promise.all([
    db
      .select({ groupId: groupMembers.groupId, userId: groupMembers.userId })
      .from(groupMembers)
      .where(inArray(groupMembers.groupId, groupIds)),
    db
      .select({
        expenseId: expenses.id,
        groupId: expenses.groupId,
        paidBy: expenses.paidBy,
        deletedAt: expenses.deletedAt,
        splitUserId: expenseSplits.userId,
        owedAmountBase: expenseSplits.owedAmountBase,
      })
      .from(expenses)
      .leftJoin(expenseSplits, eq(expenseSplits.expenseId, expenses.id))
      .where(and(inArray(expenses.groupId, groupIds), isNull(expenses.deletedAt))),
    db
      .select({
        groupId: settlements.groupId,
        fromUserId: settlements.fromUserId,
        toUserId: settlements.toUserId,
        amountBase: settlements.amountBase,
      })
      .from(settlements)
      .where(and(inArray(settlements.groupId, groupIds), isNull(settlements.deletedAt))),
  ]);

  const expensesByGroup = new Map<
    string,
    Map<string, { paidBy: string; deletedAt: Date | null; splits: Array<{ userId: string; owedAmountBase: string }> }>
  >();

  for (const row of expenseWithSplitsRows) {
    let groupMap = expensesByGroup.get(row.groupId);
    if (!groupMap) {
      groupMap = new Map();
      expensesByGroup.set(row.groupId, groupMap);
    }
    let exp = groupMap.get(row.expenseId);
    if (!exp) {
      exp = { paidBy: row.paidBy, deletedAt: row.deletedAt, splits: [] };
      groupMap.set(row.expenseId, exp);
    }
    if (row.splitUserId && row.owedAmountBase !== null) {
      exp.splits.push({ userId: row.splitUserId, owedAmountBase: row.owedAmountBase });
    }
  }

  const result: GroupSummaryDTO[] = memberships.map((m) => {
    const memberIds = allMembers.filter((am) => am.groupId === m.groupId).map((am) => am.userId);
    const groupExpenses = Array.from(expensesByGroup.get(m.groupId)?.values() ?? []);
    const groupSettlements = allSettlements.filter((s) => s.groupId === m.groupId);
    const net = calculateMemberNetBalances(groupExpenses, groupSettlements, memberIds);
    const myNetBalanceCents = net[userId] ?? 0;

    return {
      id: m.groupId,
      name: m.name,
      type: m.type,
      defaultCurrency: m.defaultCurrency,
      inviteCode: m.inviteCode,
      role: m.role,
      memberCount: memberIds.length,
      myNetBalanceCents,
      myNetBalanceAmount: centsToDecimal(myNetBalanceCents),
    };
  });

  result.sort((a, b) => {
    if (a.type !== b.type) return a.type === "couple" ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return result;
}

export async function getGroupDetailForUser(
  userId: string,
  groupId: string
): Promise<GroupDetailDTO> {
  const db = getDb();

  const [groupRow] = await db
    .select({
      id: groups.id,
      name: groups.name,
      type: groups.type,
      defaultCurrency: groups.defaultCurrency,
      inviteCode: groups.inviteCode,
      role: groupMembers.role,
    })
    .from(groupMembers)
    .innerJoin(groups, eq(groups.id, groupMembers.groupId))
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)))
    .limit(1);

  if (!groupRow) {
    throw new HttpError(403, "คุณไม่ได้อยู่ในกลุ่มนี้", "You aren't in this group");
  }

  const [
    memberRows,
    expenseWithSplitsRows,
    groupSettlements,
    categoryRows,
    categorizedRows,
  ] = await Promise.all([
    db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        image: users.image,
        role: groupMembers.role,
      })
      .from(groupMembers)
      .innerJoin(users, eq(users.id, groupMembers.userId))
      .where(eq(groupMembers.groupId, groupId)),
    db
      .select({
        expenseId: expenses.id,
        paidBy: expenses.paidBy,
        deletedAt: expenses.deletedAt,
        splitUserId: expenseSplits.userId,
        owedAmountBase: expenseSplits.owedAmountBase,
      })
      .from(expenses)
      .leftJoin(expenseSplits, eq(expenseSplits.expenseId, expenses.id))
      .where(and(eq(expenses.groupId, groupId), isNull(expenses.deletedAt))),
    db
      .select({
        fromUserId: settlements.fromUserId,
        toUserId: settlements.toUserId,
        amountBase: settlements.amountBase,
      })
      .from(settlements)
      .where(and(eq(settlements.groupId, groupId), isNull(settlements.deletedAt))),
    getCachedCategories(),
    db
      .select({ description: expenses.description, categoryId: expenses.categoryId })
      .from(expenses)
      .innerJoin(categories, eq(categories.id, expenses.categoryId))
      .where(
        and(
          eq(expenses.groupId, groupId),
          isNull(expenses.deletedAt),
          ne(categories.slug, "other")
        )
      )
      .orderBy(desc(expenses.updatedAt))
      .limit(PAST_CATEGORY_EXPENSES),
  ]);

  const expenseMap = new Map<
    string,
    { paidBy: string; deletedAt: Date | null; splits: Array<{ userId: string; owedAmountBase: string }> }
  >();
  for (const row of expenseWithSplitsRows) {
    let exp = expenseMap.get(row.expenseId);
    if (!exp) {
      exp = { paidBy: row.paidBy, deletedAt: row.deletedAt, splits: [] };
      expenseMap.set(row.expenseId, exp);
    }
    if (row.splitUserId && row.owedAmountBase !== null) {
      exp.splits.push({ userId: row.splitUserId, owedAmountBase: row.owedAmountBase });
    }
  }

  const balanceExpenses = Array.from(expenseMap.values());
  const memberIds = memberRows.map((m) => m.id);
  const netMap = calculateMemberNetBalances(balanceExpenses, groupSettlements, memberIds);
  const nameMap = new Map(memberRows.map((m) => [m.id, m.name]));

  const members = memberRows.map((m) => {
    const netBalanceCents = netMap[m.id] ?? 0;
    return {
      ...m,
      email: m.id === userId ? m.email : maskEmail(m.email),
      netBalanceCents,
      netBalanceAmount: centsToDecimal(netBalanceCents),
    };
  });

  const simplifiedDebts: SimplifiedDebtDTO[] = simplifyDebts(netMap).map((d) => ({
    ...d,
    fromUserName: nameMap.get(d.fromUserId) ?? null,
    toUserName: nameMap.get(d.toUserId) ?? null,
  }));

  const myNetBalanceCents = netMap[userId] ?? 0;

  return {
    id: groupRow.id,
    name: groupRow.name,
    type: groupRow.type,
    defaultCurrency: groupRow.defaultCurrency,
    inviteCode: groupRow.inviteCode,
    role: groupRow.role,
    myNetBalanceCents,
    myNetBalanceAmount: centsToDecimal(myNetBalanceCents),
    members,
    categories: categoryRows,
    pastCategories: categorizedRows.filter(
      (row, index) => categorizedRows.findIndex((r) => r.description === row.description) === index
    ),
    simplifiedDebts,
  };
}

export async function getGroupExpensesForUser(params: {
  userId: string;
  groupId: string;
  month?: string;
  categoryId?: string;
  currency?: string;
  search?: string;
  limit?: number;
}): Promise<ExpenseDTO[]> {
  const { userId, groupId, month, categoryId, currency, search, limit } = params;
  await requireGroupMember(userId, groupId);

  const conditions = [eq(expenses.groupId, groupId), isNull(expenses.deletedAt)];

  if (month) {
    const { start, end } = getMonthDateBounds(month);
    conditions.push(gte(expenses.expenseDate, start));
    conditions.push(lte(expenses.expenseDate, end));
  }
  if (categoryId) {
    conditions.push(eq(expenses.categoryId, categoryId));
  }
  if (currency) {
    conditions.push(eq(expenses.originalCurrency, currency.toUpperCase()));
  }
  if (search && search.trim().length > 0) {
    const escaped = search.trim().replace(/[%_\\]/g, "\\$&");
    const pattern = `%${escaped}%`;
    const searchCondition = or(ilike(expenses.description, pattern), ilike(expenses.note, pattern));
    if (searchCondition) conditions.push(searchCondition);
  }

  const db = getDb();
  const baseQuery = db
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
      hasReceipt: expenses.hasReceipt,
      itemizedData: expenses.itemizedData,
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

  const expenseRows = limit ? await baseQuery.limit(limit) : await baseQuery;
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

  return expenseRows.map((e) => ({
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
    hasReceipt: e.hasReceipt,
    itemizedData: e.itemizedData,
    createdAt: e.createdAt.toISOString(),
    splits: (splitsByExpense.get(e.id) ?? []).map((s) => ({
      userId: s.userId,
      userName: s.userName,
      owedAmountBase: s.owedAmountBase,
      shareValue: s.shareValue,
    })),
  }));
}

export async function getGroupAnalyticsForUser(params: {
  userId: string;
  groupId: string;
  month: string;
  trendMonths: 6 | 12;
}): Promise<MonthlyAnalyticsResult & { currency: string }> {
  const { userId, groupId, month, trendMonths } = params;
  const db = getDb();

  const [groupRow] = await db
    .select({ defaultCurrency: groups.defaultCurrency })
    .from(groupMembers)
    .innerJoin(groups, eq(groups.id, groupMembers.groupId))
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)))
    .limit(1);

  if (!groupRow) {
    throw new HttpError(403, "คุณไม่ได้อยู่ในกลุ่มนี้", "You aren't in this group");
  }

  const earliestMonth = shiftMonth(month, -(trendMonths - 1));
  const windowStart = `${earliestMonth}-01`;
  const { end: windowEnd } = getMonthDateBounds(month);

  const rows = await db
    .select({
      expenseId: expenses.id,
      expenseDate: expenses.expenseDate,
      baseAmount: expenses.baseAmount,
      paidBy: expenses.paidBy,
      categoryId: expenses.categoryId,
      deletedAt: expenses.deletedAt,
      categoryName: categories.name,
      categoryNameTh: categories.nameTh,
      categoryColor: categories.color,
      categoryIcon: categories.icon,
      splitUserId: expenseSplits.userId,
      owedAmountBase: expenseSplits.owedAmountBase,
    })
    .from(expenses)
    .innerJoin(categories, eq(categories.id, expenses.categoryId))
    .leftJoin(expenseSplits, eq(expenseSplits.expenseId, expenses.id))
    .where(
      and(
        eq(expenses.groupId, groupId),
        isNull(expenses.deletedAt),
        gte(expenses.expenseDate, windowStart),
        lte(expenses.expenseDate, windowEnd)
      )
    );

  const expenseMap = new Map<
    string,
    {
      expenseDate: string;
      baseAmount: string;
      paidBy: string;
      categoryId: string;
      deletedAt: Date | null;
      categoryName: string;
      categoryNameTh: string;
      categoryColor: string;
      categoryIcon: string;
      splits: Array<{ userId: string; owedAmountBase: string }>;
    }
  >();

  for (const r of rows) {
    let exp = expenseMap.get(r.expenseId);
    if (!exp) {
      exp = {
        expenseDate: r.expenseDate,
        baseAmount: r.baseAmount,
        paidBy: r.paidBy,
        categoryId: r.categoryId,
        deletedAt: r.deletedAt,
        categoryName: r.categoryName,
        categoryNameTh: r.categoryNameTh,
        categoryColor: r.categoryColor,
        categoryIcon: r.categoryIcon,
        splits: [],
      };
      expenseMap.set(r.expenseId, exp);
    }
    if (r.splitUserId && r.owedAmountBase !== null) {
      exp.splits.push({ userId: r.splitUserId, owedAmountBase: r.owedAmountBase });
    }
  }

  const analytics = computeMonthlyAnalytics({
    expenses: Array.from(expenseMap.values()),
    currentUserId: userId,
    month,
    trendMonths,
  });

  return {
    currency: groupRow.defaultCurrency,
    ...analytics,
  };
}
