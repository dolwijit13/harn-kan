import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { activityLogs, users } from "@/db/schema";
import {
  enforceRateLimit,
  handleApiError,
  jsonNoStore,
  requireGroupMember,
  requireUser,
} from "@/lib/security";

const groupIdQuerySchema = z.string().uuid("Valid groupId is required");

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    enforceRateLimit(`activity:get:${user.id}`, 120, 60_000);

    const { searchParams } = new URL(request.url);
    const groupId = groupIdQuerySchema.parse(searchParams.get("groupId"));
    await requireGroupMember(user.id, groupId);

    const db = getDb();
    const rows = await db
      .select({
        id: activityLogs.id,
        groupId: activityLogs.groupId,
        actorId: activityLogs.actorId,
        actorName: users.name,
        action: activityLogs.action,
        entityType: activityLogs.entityType,
        entityId: activityLogs.entityId,
        summary: activityLogs.summary,
        metadata: activityLogs.metadata,
        createdAt: activityLogs.createdAt,
      })
      .from(activityLogs)
      .innerJoin(users, eq(users.id, activityLogs.actorId))
      .where(eq(activityLogs.groupId, groupId))
      .orderBy(desc(activityLogs.createdAt))
      .limit(50);

    return jsonNoStore({
      logs: rows.map(({ metadata, ...r }) => ({
        ...r,
        summary: metadata ?? { th: r.summary, en: r.summary },
        createdAt: r.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
