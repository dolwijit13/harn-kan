import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { groupMembers, settlements, users } from "@/db/schema";
import { logActivity } from "@/lib/activity";
import { notifyGroupMembers } from "@/lib/push";
import {
  enforceRateLimit,
  handleApiError,
  HttpError,
  jsonNoStore,
  requireGroupMember,
  requireUser,
  verifySameOrigin,
} from "@/lib/security";

const idSchema = z.string().uuid("Invalid settlement ID");

export async function DELETE(
  request: Request,
  context: { params: Promise<{ settlementId: string }> }
) {
  try {
    verifySameOrigin(request);
    const user = await requireUser();
    enforceRateLimit(`settlement:delete:${user.id}`, 60, 60_000);

    const { settlementId: rawId } = await context.params;
    const settlementId = idSchema.parse(rawId);

    const db = getDb();
    const [existing] = await db
      .select()
      .from(settlements)
      .where(and(eq(settlements.id, settlementId), isNull(settlements.deletedAt)))
      .limit(1);

    if (!existing) throw new HttpError(404, "Settlement not found");
    await requireGroupMember(user.id, existing.groupId);

    if (user.id !== existing.createdBy && user.id !== existing.toUserId) {
      throw new HttpError(
        403,
        "Only the person who recorded this settlement or the person who was paid can undo it."
      );
    }

    const members = await db
      .select({ id: users.id, name: users.name })
      .from(groupMembers)
      .innerJoin(users, eq(users.id, groupMembers.userId))
      .where(
        and(
          eq(groupMembers.groupId, existing.groupId),
          inArray(groupMembers.userId, [existing.fromUserId, existing.toUserId])
        )
      );
    const payer = members.find((m) => m.id === existing.fromUserId);
    const receiver = members.find((m) => m.id === existing.toUserId);
    if (!payer || !receiver) {
      throw new HttpError(409, "This settlement can't be undone, because one of the two has left.");
    }

    const undone = await db
      .update(settlements)
      .set({ deletedAt: new Date() })
      .where(and(eq(settlements.id, settlementId), isNull(settlements.deletedAt)))
      .returning({ id: settlements.id });
    if (undone.length === 0) throw new HttpError(404, "Settlement not found");

    const amount = `${existing.amountBase} ${existing.currency}`;
    const action =
      user.id === existing.createdBy
        ? `undid the settlement of ${amount} from ${payer.name ?? "Member"} to ${receiver.name ?? "Member"}`
        : `didn't receive ${amount} from ${payer.name ?? "Member"}, so the debt is open again`;

    void logActivity({
      groupId: existing.groupId,
      actorId: user.id,
      action: "settlement_deleted",
      entityType: "settlement",
      entityId: settlementId,
      summary: action,
    });

    void notifyGroupMembers({
      groupId: existing.groupId,
      actorId: user.id,
      title: "Settlement Undone",
      action,
      url: "/expenses?tab=settlements",
    });

    return jsonNoStore({ id: settlementId, deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
