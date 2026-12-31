import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { categories, groupMembers, recurringExpenses, users } from "@/db/schema";
import { formatMoneyFromDecimal } from "@/lib/currencies";
import { logActivity } from "@/lib/activity";
import { centsToDecimal, decimalToCents } from "@/lib/money";
import { getAnchorDay } from "@/lib/recurring";
import { createRecurringSchema } from "@/lib/validators";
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
    enforceRateLimit(`recurring:get:${user.id}`, 120, 60_000);

    const { searchParams } = new URL(request.url);
    const groupId = groupIdQuerySchema.parse(searchParams.get("groupId"));
    await requireGroupMember(user.id, groupId);

    const db = getDb();
    const rows = await db
      .select({
        id: recurringExpenses.id,
        groupId: recurringExpenses.groupId,
        description: recurringExpenses.description,
        originalAmount: recurringExpenses.originalAmount,
        originalCurrency: recurringExpenses.originalCurrency,
        paidBy: recurringExpenses.paidBy,
        paidByName: users.name,
        splitType: recurringExpenses.splitType,
        participants: recurringExpenses.participants,
        categoryId: recurringExpenses.categoryId,
        frequency: recurringExpenses.frequency,
        nextRunDate: recurringExpenses.nextRunDate,
        note: recurringExpenses.note,
        isActive: recurringExpenses.isActive,
        categorySlug: categories.slug,
        categoryName: categories.name,
        categoryNameTh: categories.nameTh,
        categoryIcon: categories.icon,
        categoryColor: categories.color,
      })
      .from(recurringExpenses)
      .innerJoin(categories, eq(categories.id, recurringExpenses.categoryId))
      .innerJoin(users, eq(users.id, recurringExpenses.paidBy))
      .where(eq(recurringExpenses.groupId, groupId))
      .orderBy(asc(recurringExpenses.nextRunDate));

    return jsonNoStore({
      recurring: rows.map((r) => ({
        id: r.id,
        groupId: r.groupId,
        description: r.description,
        originalAmount: r.originalAmount,
        originalCurrency: r.originalCurrency,
        paidBy: r.paidBy,
        paidByName: r.paidByName,
        splitType: r.splitType,
        participants: r.participants,
        categoryId: r.categoryId,
        category: {
          id: r.categoryId,
          slug: r.categorySlug,
          name: r.categoryName,
          nameTh: r.categoryNameTh,
          icon: r.categoryIcon,
          color: r.categoryColor,
        },
        frequency: r.frequency,
        nextRunDate: r.nextRunDate,
        note: r.note,
        isActive: r.isActive,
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
    enforceRateLimit(`recurring:post:${user.id}`, 30, 60_000);

    const body = await request.json();
    const parsed = createRecurringSchema.parse(body);
    await requireGroupMember(user.id, parsed.groupId);

    const db = getDb();
    const [members, categoryRows] = await Promise.all([
      db
        .select({ userId: groupMembers.userId })
        .from(groupMembers)
        .where(eq(groupMembers.groupId, parsed.groupId)),
      db
        .select({ id: categories.id })
        .from(categories)
        .where(eq(categories.id, parsed.categoryId))
        .limit(1),
    ]);

    if (categoryRows.length === 0)
      throw new HttpError(400, "หมวดหมู่นี้ใช้ไม่ได้", "This category can't be used");
    const memberSet = new Set(members.map((m) => m.userId));
    if (!memberSet.has(parsed.paidBy)) {
      throw new HttpError(400, "คนจ่ายต้องอยู่ในกลุ่มนี้", "The payer must be in this group");
    }
    for (const p of parsed.participants) {
      if (!memberSet.has(p.userId)) {
        throw new HttpError(
          400,
          "คนที่หารต้องอยู่ในกลุ่มนี้ทุกคน",
          "Everyone who shares the cost must be in this group"
        );
      }
    }

    const amountStr = centsToDecimal(decimalToCents(parsed.originalAmount));
    const [created] = await db
      .insert(recurringExpenses)
      .values({
        groupId: parsed.groupId,
        description: parsed.description,
        originalAmount: amountStr,
        originalCurrency: parsed.originalCurrency,
        paidBy: parsed.paidBy,
        splitType: parsed.splitType,
        participants: parsed.participants,
        categoryId: parsed.categoryId,
        frequency: parsed.frequency,
        nextRunDate: parsed.nextRunDate,
        anchorDay: getAnchorDay(parsed.nextRunDate),
        note: parsed.note ?? null,
        isActive: true,
        createdBy: user.id,
      })
      .returning();

    void logActivity({
      groupId: parsed.groupId,
      actorId: user.id,
      action: "recurring_created",
      entityType: "recurring",
      entityId: created.id,
      summary: {
        th: `เพิ่มบิลประจำ "${parsed.description}" (${formatMoneyFromDecimal(amountStr, parsed.originalCurrency)})`,
        en: `added the recurring bill "${parsed.description}" (${formatMoneyFromDecimal(amountStr, parsed.originalCurrency)})`,
      },
    });

    return jsonNoStore({ id: created.id }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
