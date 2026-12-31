import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { expenses, groupMembers, groups, recurringExpenses, settlements } from "@/db/schema";
import { logActivity } from "@/lib/activity";
import { updateGroupSchema } from "@/lib/validators";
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

export async function GET(
  _request: Request,
  context: { params: Promise<{ groupId: string }> }
) {
  try {
    const user = await requireUser();
    enforceRateLimit(`group:get:${user.id}`, 120, 60_000);

    const { groupId: rawId } = await context.params;
    const groupId = uuidParamSchema.parse(rawId);

    const detail = await getGroupDetailForUser(user.id, groupId);
    return jsonNoStore(detail);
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

    if (updates.defaultCurrency !== undefined) {
      const [[current], ...usedBy] = await Promise.all([
        db
          .select({ defaultCurrency: groups.defaultCurrency })
          .from(groups)
          .where(eq(groups.id, groupId)),
        db
          .select({ id: expenses.id })
          .from(expenses)
          .where(and(eq(expenses.groupId, groupId), isNull(expenses.deletedAt)))
          .limit(1),
        db
          .select({ id: settlements.id })
          .from(settlements)
          .where(eq(settlements.groupId, groupId))
          .limit(1),
        db
          .select({ id: recurringExpenses.id })
          .from(recurringExpenses)
          .where(eq(recurringExpenses.groupId, groupId))
          .limit(1),
      ]);
      // Saved amounts have no currency conversion, so a new currency would only relabel them.
      if (
        current?.defaultCurrency !== updates.defaultCurrency &&
        usedBy.some((rows) => rows.length > 0)
      ) {
        throw new HttpError(
          409,
          "The currency can't change once the space has expenses, settlements or recurring bills."
        );
      }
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

    void logActivity({
      groupId,
      actorId: user.id,
      action: "group_updated",
      entityType: "group",
      entityId: groupId,
      summary: `Updated space settings (${updated.name}, ${updated.defaultCurrency})`,
    });

    return jsonNoStore(updated);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ groupId: string }> }
) {
  try {
    verifySameOrigin(request);
    const user = await requireUser();
    enforceRateLimit(`group:delete:${user.id}`, 20, 60_000);

    const { groupId: rawId } = await context.params;
    const groupId = uuidParamSchema.parse(rawId);
    const role = await requireGroupMember(user.id, groupId);

    const db = getDb();
    const members = await db
      .select({ userId: groupMembers.userId })
      .from(groupMembers)
      .where(eq(groupMembers.groupId, groupId));

    if (role !== "owner" && members.length > 1) {
      throw new HttpError(403, "Only the space owner can delete this space");
    }

    const deleted = await db
      .delete(groups)
      .where(eq(groups.id, groupId))
      .returning({ id: groups.id });

    if (deleted.length === 0) {
      throw new HttpError(404, "Group not found");
    }

    return jsonNoStore({ id: groupId, deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
