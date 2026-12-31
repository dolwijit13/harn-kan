import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { groupMembers, groups } from "@/db/schema";
import { logActivity } from "@/lib/activity";
import { joinGroupSchema } from "@/lib/validators";
import {
  enforceRateLimit,
  handleApiError,
  HttpError,
  jsonNoStore,
  requireUser,
  verifySameOrigin,
} from "@/lib/security";

export async function POST(request: Request) {
  try {
    verifySameOrigin(request);
    const user = await requireUser();
    enforceRateLimit(`groups:join:${user.id}`, 20, 60_000);

    const body = await request.json();
    const parsed = joinGroupSchema.parse(body);

    const db = getDb();
    const [group] = await db
      .select({
        id: groups.id,
        name: groups.name,
        type: groups.type,
        defaultCurrency: groups.defaultCurrency,
      })
      .from(groups)
      .where(eq(groups.inviteCode, parsed.inviteCode))
      .limit(1);

    if (!group) {
      throw new HttpError(404, "ลิงก์ชวนนี้ใช้ไม่ได้แล้ว", "This invite link no longer works");
    }

    await db
      .insert(groupMembers)
      .values({
        groupId: group.id,
        userId: user.id,
        role: "member",
      })
      .onConflictDoNothing();

    void logActivity({
      groupId: group.id,
      actorId: user.id,
      action: "member_joined",
      entityType: "group",
      entityId: group.id,
      summary: { th: `เข้ากลุ่ม "${group.name}"`, en: `joined "${group.name}"` },
    });

    return jsonNoStore({ group });
  } catch (err) {
    return handleApiError(err);
  }
}
