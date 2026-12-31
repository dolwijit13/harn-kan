import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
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
import {
  calculateMemberNetBalances,
  calculatePairwiseBalances,
  centsToDecimal,
} from "@/lib/money";
import { updateGroupSchema } from "@/lib/validators";
import {
  enforceRateLimit,
  handleApiError,
  HttpError,
  jsonNoStore,
  requireGroupMember,
  requireUser,
  verifySameOrigin,
} from "@/lib/security";

const uuidParamSchema = z.string().uuid("Invalid group ID");

export async function GET(
  _request: Request,
  context: { params: Promise<{ groupId: string }> }
) {
  try {
    const user = await requireUser();
    enforceRateLimit(`group:get:${user.id}`, 120, 60_000);

    const { groupId: rawId } = await context.params;
    const groupId = uuidParamSchema.parse(rawId);
    const role = await requireGroupMember(user.id, groupId);

    const db = getDb();
    await ensureDefaultCategories(db);

    const [groupRow] = await db
      .select({
        id: groups.id,
        name: groups.name,
        type: groups.type,
        defaultCurrency: groups.defaultCurrency,
        inviteCode: groups.inviteCode,
      })
      .from(groups)
      .where(eq(groups.id, groupId))
      .limit(1);

    if (!groupRow) {
      throw new HttpError(404, "Group not found");
    }

    const [memberRows, activeExpenses, groupSettlements, categoryRows] = await Promise.all([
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
          id: expenses.id,
          paidBy: expenses.paidBy,
          deletedAt: expenses.deletedAt,
        })
        .from(expenses)
        .where(and(eq(expenses.groupId, groupId), isNull(expenses.deletedAt))),
      db
        .select({
          fromUserId: settlements.fromUserId,
          toUserId: settlements.toUserId,
          amountBase: settlements.amountBase,
        })
        .from(settlements)
        .where(eq(settlements.groupId, groupId)),
      db
        .select({
          id: categories.id,
          slug: categories.slug,
          name: categories.name,
          nameTh: categories.nameTh,
          icon: categories.icon,
          color: categories.color,
        })
        .from(categories)
        .orderBy(asc(categories.name)),
    ]);

    const expenseIds = activeExpenses.map((e) => e.id);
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

    const balanceExpenses = activeExpenses.map((e) => ({
      paidBy: e.paidBy,
      deletedAt: e.deletedAt,
      splits: splitsByExpense.get(e.id) ?? [],
    }));

    const memberIds = memberRows.map((m) => m.id);
    const netMap = calculateMemberNetBalances(balanceExpenses, groupSettlements, memberIds);
    const pairwiseMap = calculatePairwiseBalances(balanceExpenses, groupSettlements, user.id);

    const members = memberRows.map((m) => {
      const netBalanceCents = netMap[m.id] ?? 0;
      const pairwiseBalanceCents = m.id === user.id ? 0 : (pairwiseMap[m.id] ?? 0);
      return {
        ...m,
        // Mask email slightly in member payloads to avoid exposing full PII unnecessarily.
        email: m.id === user.id ? m.email : maskEmail(m.email),
        netBalanceCents,
        netBalanceAmount: centsToDecimal(netBalanceCents),
        pairwiseBalanceCents,
        pairwiseBalanceAmount: centsToDecimal(pairwiseBalanceCents),
      };
    });

    const myNetBalanceCents = netMap[user.id] ?? 0;

    return jsonNoStore({
      ...groupRow,
      role,
      myNetBalanceCents,
      myNetBalanceAmount: centsToDecimal(myNetBalanceCents),
      members,
      categories: categoryRows,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ groupId: string }> }
) {
  try {
    verifySameOrigin(request);
    const user = await requireUser();
    enforceRateLimit(`group:patch:${user.id}`, 30, 60_000);

    const { groupId: rawId } = await context.params;
    const groupId = uuidParamSchema.parse(rawId);
    await requireGroupMember(user.id, groupId);

    const body = await request.json();
    const parsed = updateGroupSchema.parse(body);

    const updates: Partial<{ name: string; defaultCurrency: string }> = {};
    if (parsed.name !== undefined) updates.name = parsed.name;
    if (parsed.defaultCurrency !== undefined) updates.defaultCurrency = parsed.defaultCurrency;

    const db = getDb();
    if (Object.keys(updates).length === 0) {
      throw new HttpError(400, "No fields to update");
    }

    const [updated] = await db
      .update(groups)
      .set(updates)
      .where(eq(groups.id, groupId))
      .returning({
        id: groups.id,
        name: groups.name,
        type: groups.type,
        defaultCurrency: groups.defaultCurrency,
        inviteCode: groups.inviteCode,
      });

    if (!updated) throw new HttpError(404, "Group not found");
    return jsonNoStore(updated);
  } catch (err) {
    return handleApiError(err);
  }
}

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "***";
  const prefix = local.slice(0, 2);
  return `${prefix}***@${domain}`;
}
