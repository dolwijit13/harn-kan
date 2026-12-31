import { desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { groupMembers, groups, settlements, users } from "@/db/schema";
import { logActivity } from "@/lib/activity";
import { centsToDecimal, decimalToCents } from "@/lib/money";
import { notifyGroupMembers } from "@/lib/push";
import { createSettlementSchema } from "@/lib/validators";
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

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    enforceRateLimit(`settlements:get:${user.id}`, 120, 60_000);

    const { searchParams } = new URL(request.url);
    const groupId = groupIdQuerySchema.parse(searchParams.get("groupId"));
    await requireGroupMember(user.id, groupId);

    const db = getDb();
    const rows = await db
      .select({
        id: settlements.id,
        groupId: settlements.groupId,
        fromUserId: settlements.fromUserId,
        toUserId: settlements.toUserId,
        amountBase: settlements.amountBase,
        currency: settlements.currency,
        settledAt: settlements.settledAt,
        note: settlements.note,
      })
      .from(settlements)
      .where(eq(settlements.groupId, groupId))
      .orderBy(desc(settlements.settledAt));

    const userIds = Array.from(
      new Set(rows.flatMap((r) => [r.fromUserId, r.toUserId]))
    );
    const userRows =
      userIds.length > 0
        ? await db
            .select({ id: users.id, name: users.name })
            .from(users)
            .where(inArray(users.id, userIds))
        : [];
    const nameMap = new Map(userRows.map((u) => [u.id, u.name]));

    return jsonNoStore({
      settlements: rows.map((r) => ({
        ...r,
        fromUserName: nameMap.get(r.fromUserId) ?? null,
        toUserName: nameMap.get(r.toUserId) ?? null,
        settledAt: r.settledAt.toISOString(),
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    verifySameOrigin(request);
    const user = await requireUser();
    enforceRateLimit(`settlements:post:${user.id}`, 30, 60_000);

    const body = await request.json();
    const parsed = createSettlementSchema.parse(body);
    await requireGroupMember(user.id, parsed.groupId);

    const db = getDb();
    const [groupRows, members] = await Promise.all([
      db
        .select({ defaultCurrency: groups.defaultCurrency })
        .from(groups)
        .where(eq(groups.id, parsed.groupId))
        .limit(1),
      db
        .select({ userId: groupMembers.userId })
        .from(groupMembers)
        .where(eq(groupMembers.groupId, parsed.groupId)),
    ]);

    const groupRow = groupRows[0];
    if (!groupRow) throw new HttpError(404, "Group not found");
    const memberSet = new Set(members.map((m) => m.userId));

    if (!memberSet.has(parsed.fromUserId) || !memberSet.has(parsed.toUserId)) {
      throw new HttpError(400, "Both users must be members of this group");
    }

    const amountCents = decimalToCents(parsed.amountBase);
    const [created] = await db
      .insert(settlements)
      .values({
        groupId: parsed.groupId,
        fromUserId: parsed.fromUserId,
        toUserId: parsed.toUserId,
        amountBase: centsToDecimal(amountCents),
        currency: groupRow.defaultCurrency,
        settledAt: parsed.settledAt ? new Date(parsed.settledAt) : new Date(),
        note: parsed.note ?? null,
        createdBy: user.id,
      })
      .returning();

    void logActivity({
      groupId: parsed.groupId,
      actorId: user.id,
      action: "settlement_created",
      entityType: "settlement",
      entityId: created.id,
      summary: `Recorded settlement of ${created.amountBase} ${created.currency}`,
    });

    void notifyGroupMembers({
      groupId: parsed.groupId,
      excludeUserId: user.id,
      title: "Settlement Recorded",
      body: `${user.name ?? "Someone"} recorded a settlement of ${created.amountBase} ${created.currency}`,
      url: "/expenses",
    });

    return jsonNoStore(
      {
        id: created.id,
        groupId: created.groupId,
        fromUserId: created.fromUserId,
        toUserId: created.toUserId,
        amountBase: created.amountBase,
        currency: created.currency,
        settledAt: created.settledAt.toISOString(),
        note: created.note,
      },
      201
    );
  } catch (err) {
    return handleApiError(err);
  }
}
