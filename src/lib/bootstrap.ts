import crypto from "crypto";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { groupMembers, groups } from "@/db/schema";
import { ensureDefaultCategories } from "@/db/seed";

export function generateInviteCode(): string {
  return crypto.randomBytes(12).toString("base64url");
}

/**
 * Ensure default categories exist and that the signed-in user has at least one Couple Space.
 */
export async function ensureUserWorkspace(userId: string, defaultCurrency: string): Promise<void> {
  const db = getDb();
  await ensureDefaultCategories(db);

  const existing = await db
    .select({ groupId: groupMembers.groupId })
    .from(groupMembers)
    .where(eq(groupMembers.userId, userId))
    .limit(1);

  if (existing.length > 0) return;

  const [createdGroup] = await db
    .insert(groups)
    .values({
      name: "Couple Space",
      type: "couple",
      defaultCurrency,
      inviteCode: generateInviteCode(),
      createdBy: userId,
    })
    .returning({ id: groups.id });

  await db.insert(groupMembers).values({
    groupId: createdGroup.id,
    userId,
    role: "owner",
  });
}
