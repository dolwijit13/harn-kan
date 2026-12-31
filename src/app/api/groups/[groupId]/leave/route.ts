import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { groupMembers } from "@/db/schema";
import { logActivity } from "@/lib/activity";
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
      throw new HttpError(400, "You are the only member — delete this space instead.");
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
      summary: `${user.name ?? "A member"} left the space`,
    });

    return jsonNoStore({ id: groupId, left: true });
  } catch (err) {
    return handleApiError(err);
  }
}
