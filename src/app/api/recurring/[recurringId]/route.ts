import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { recurringExpenses } from "@/db/schema";
import { centsToDecimal, decimalToCents } from "@/lib/money";
import { getAnchorDay } from "@/lib/recurring";
import { updateRecurringSchema } from "@/lib/validators";
import {
  enforceRateLimit,
  handleApiError,
  HttpError,
  jsonNoStore,
  requireGroupMember,
  requireUser,
  verifySameOrigin,
} from "@/lib/security";

const idSchema = z.string().uuid("Invalid recurring ID");

export async function PATCH(
  request: Request,
  context: { params: Promise<{ recurringId: string }> }
) {
  try {
    verifySameOrigin(request);
    const user = await requireUser();
    enforceRateLimit(`recurring:patch:${user.id}`, 30, 60_000);

    const { recurringId: rawId } = await context.params;
    const recurringId = idSchema.parse(rawId);

    const db = getDb();
    const [existing] = await db
      .select({
        id: recurringExpenses.id,
        groupId: recurringExpenses.groupId,
        frequency: recurringExpenses.frequency,
        nextRunDate: recurringExpenses.nextRunDate,
      })
      .from(recurringExpenses)
      .where(eq(recurringExpenses.id, recurringId))
      .limit(1);

    if (!existing) throw new HttpError(404, "ไม่พบบิลประจำนี้", "This recurring bill doesn't exist");
    await requireGroupMember(user.id, existing.groupId);

    const body = await request.json();
    const parsed = updateRecurringSchema.parse(body);

    const updates: Partial<{
      isActive: boolean;
      nextRunDate: string;
      anchorDay: number;
      frequency: "weekly" | "biweekly" | "monthly" | "yearly";
      description: string;
      originalAmount: string;
      note: string | null;
      updatedAt: Date;
    }> = { updatedAt: new Date() };

    if (parsed.isActive !== undefined) updates.isActive = parsed.isActive;
    if (parsed.nextRunDate !== undefined) {
      updates.nextRunDate = parsed.nextRunDate;
      updates.anchorDay = getAnchorDay(parsed.nextRunDate);
    }
    if (parsed.frequency !== undefined) {
      updates.frequency = parsed.frequency;
      if (parsed.frequency !== existing.frequency && parsed.nextRunDate === undefined) {
        updates.anchorDay = getAnchorDay(existing.nextRunDate);
      }
    }
    if (parsed.description !== undefined) updates.description = parsed.description;
    if (parsed.originalAmount !== undefined) {
      updates.originalAmount = centsToDecimal(decimalToCents(parsed.originalAmount));
    }
    if (parsed.note !== undefined) updates.note = parsed.note;

    await db
      .update(recurringExpenses)
      .set(updates)
      .where(eq(recurringExpenses.id, recurringId));

    return jsonNoStore({ id: recurringId, updated: true });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ recurringId: string }> }
) {
  try {
    verifySameOrigin(request);
    const user = await requireUser();
    enforceRateLimit(`recurring:delete:${user.id}`, 30, 60_000);

    const { recurringId: rawId } = await context.params;
    const recurringId = idSchema.parse(rawId);

    const db = getDb();
    const [existing] = await db
      .select({ id: recurringExpenses.id, groupId: recurringExpenses.groupId })
      .from(recurringExpenses)
      .where(eq(recurringExpenses.id, recurringId))
      .limit(1);

    if (!existing) throw new HttpError(404, "ไม่พบบิลประจำนี้", "This recurring bill doesn't exist");
    await requireGroupMember(user.id, existing.groupId);

    await db.delete(recurringExpenses).where(eq(recurringExpenses.id, recurringId));
    return jsonNoStore({ id: recurringId, deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
