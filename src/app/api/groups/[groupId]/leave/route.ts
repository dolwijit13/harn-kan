import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { groupMembers, recurringExpenses } from "@/db/schema";
import { logActivity } from "@/lib/activity";
import { getGroupDetailForUser } from "@/lib/workspace-queries";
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

export async function POST(
  request: Request,
  context: { params: Promise<{ groupId: string }> }
) {
  try {
    verifySameOrigin(request);
    const user = await requireUser();
    enforceRateLimit(`group:leave:${user.id}`, 20, 60_000);

    const { groupId: rawId } = await context.params;
    const groupId = uuidParamSchema.parse(rawId);
    const role = await requireGroupMember(user.id, groupId);

    const db = getDb();
    const members = await db
      .select({
        userId: groupMembers.userId,
        role: groupMembers.role,
        joinedAt: groupMembers.joinedAt,
      })
      .from(groupMembers)
      .where(eq(groupMembers.groupId, groupId))
      .orderBy(asc(groupMembers.joinedAt));

    if (members.length <= 1) {
      throw new HttpError(
        400,
        "คุณเป็นสมาชิกคนเดียว ให้ลบกลุ่มแทน",
        "You're the only member. Delete the group instead"
      );
    }

    const [{ myNetBalanceCents }, bills] = await Promise.all([
      getGroupDetailForUser(user.id, groupId),
      db
        .select({
          paidBy: recurringExpenses.paidBy,
          participants: recurringExpenses.participants,
        })
        .from(recurringExpenses)
        .where(eq(recurringExpenses.groupId, groupId)),
    ]);
    if (myNetBalanceCents !== 0) {
      throw new HttpError(
        409,
        "เคลียร์ยอดของคุณก่อนออกจากกลุ่ม",
        "Settle your balance before you leave the group"
      );
    }
    if (
      bills.some((b) => b.paidBy === user.id || b.participants.some((p) => p.userId === user.id))
    ) {
      throw new HttpError(
        409,
        "ลบบิลประจำที่มีชื่อคุณก่อนออกจากกลุ่ม",
        "Delete the recurring bills you're in before you leave the group"
      );
    }

    const remaining = members.filter((m) => m.userId !== user.id);

    // Promote earliest remaining member if no other owner exists.
    if (role === "owner" && !remaining.some((m) => m.role === "owner")) {
      await db
        .update(groupMembers)
        .set({ role: "owner" })
        .where(
          and(
            eq(groupMembers.groupId, groupId),
            eq(groupMembers.userId, remaining[0].userId)
          )
        );
    }

    await db
      .delete(groupMembers)
      .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, user.id)));

    void logActivity({
      groupId,
      actorId: user.id,
      action: "member_left",
      entityType: "group",
      entityId: groupId,
      summary: { th: "ออกจากกลุ่ม", en: "left the group" },
    });

    return jsonNoStore({ id: groupId, left: true });
  } catch (err) {
    return handleApiError(err);
  }
}
