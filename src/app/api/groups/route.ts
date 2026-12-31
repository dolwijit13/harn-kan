import { eq, inArray, isNull, and } from "drizzle-orm";
import { getDb } from "@/db";
import { expenses, expenseSplits, groupMembers, groups, settlements } from "@/db/schema";
import { ensureUserWorkspace, generateInviteCode } from "@/lib/bootstrap";
import { calculateMemberNetBalances, centsToDecimal } from "@/lib/money";
import { createGroupSchema } from "@/lib/validators";
import {
  enforceRateLimit,
  handleApiError,
  jsonNoStore,
  requireUser,
  verifySameOrigin,
} from "@/lib/security";

export async function GET() {
  try {
    const user = await requireUser();
    enforceRateLimit(`groups:get:${user.id}`, 120, 60_000);

    await ensureUserWorkspace(user.id, user.defaultCurrency);
    const db = getDb();

    const memberships = await db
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
      .where(eq(groupMembers.userId, user.id));

    if (memberships.length === 0) {
      return jsonNoStore({ groups: [] });
    }

    const groupIds = memberships.map((m) => m.groupId);

    const [allMembers, activeExpenses, allSettlements] = await Promise.all([
      db
        .select({ groupId: groupMembers.groupId, userId: groupMembers.userId })
        .from(groupMembers)
        .where(inArray(groupMembers.groupId, groupIds)),
      db
        .select({
          id: expenses.id,
          groupId: expenses.groupId,
          paidBy: expenses.paidBy,
          deletedAt: expenses.deletedAt,
        })
        .from(expenses)
        .where(and(inArray(expenses.groupId, groupIds), isNull(expenses.deletedAt))),
      db
        .select({
          groupId: settlements.groupId,
          fromUserId: settlements.fromUserId,
          toUserId: settlements.toUserId,
          amountBase: settlements.amountBase,
        })
        .from(settlements)
        .where(inArray(settlements.groupId, groupIds)),
    ]);

    const expenseIds = activeExpenses.map((e) => e.id);
    const allSplits =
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
    for (const s of allSplits) {
      const list = splitsByExpense.get(s.expenseId) ?? [];
      list.push({ userId: s.userId, owedAmountBase: s.owedAmountBase });
      splitsByExpense.set(s.expenseId, list);
    }

    const result = memberships.map((m) => {
      const memberIds = allMembers.filter((am) => am.groupId === m.groupId).map((am) => am.userId);
      const groupExpenses = activeExpenses
        .filter((e) => e.groupId === m.groupId)
        .map((e) => ({
          paidBy: e.paidBy,
          deletedAt: e.deletedAt,
          splits: splitsByExpense.get(e.id) ?? [],
        }));
      const groupSettlements = allSettlements.filter((s) => s.groupId === m.groupId);
      const net = calculateMemberNetBalances(groupExpenses, groupSettlements, memberIds);
      const myNetBalanceCents = net[user.id] ?? 0;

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

    // Keep Couple Space first for quick access.
    result.sort((a, b) => {
      if (a.type !== b.type) return a.type === "couple" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    return jsonNoStore({ groups: result });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    verifySameOrigin(request);
    const user = await requireUser();
    enforceRateLimit(`groups:post:${user.id}`, 20, 60_000);

    const body = await request.json();
    const parsed = createGroupSchema.parse(body);

    const db = getDb();
    const [created] = await db
      .insert(groups)
      .values({
        name: parsed.name,
        type: parsed.type,
        defaultCurrency: parsed.defaultCurrency,
        inviteCode: generateInviteCode(),
        createdBy: user.id,
      })
      .returning();

    await db.insert(groupMembers).values({
      groupId: created.id,
      userId: user.id,
      role: "owner",
    });

    return jsonNoStore(
      {
        id: created.id,
        name: created.name,
        type: created.type,
        defaultCurrency: created.defaultCurrency,
        inviteCode: created.inviteCode,
        role: "owner",
        memberCount: 1,
        myNetBalanceCents: 0,
        myNetBalanceAmount: "0.00",
      },
      201
    );
  } catch (err) {
    return handleApiError(err);
  }
}
