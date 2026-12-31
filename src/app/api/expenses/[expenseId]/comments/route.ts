import { and, asc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { expenseComments, expenses, users } from "@/db/schema";
import { logActivity } from "@/lib/activity";
import { createCommentSchema } from "@/lib/validators";
import {
  enforceRateLimit,
  handleApiError,
  HttpError,
  jsonNoStore,
  requireGroupMember,
  requireUser,
  verifySameOrigin,
} from "@/lib/security";

const idSchema = z.string().uuid("Invalid expense ID");

export async function GET(
  _request: Request,
  context: { params: Promise<{ expenseId: string }> }
) {
  try {
    const user = await requireUser();
    enforceRateLimit(`comments:get:${user.id}`, 120, 60_000);

    const { expenseId: rawId } = await context.params;
    const expenseId = idSchema.parse(rawId);

    const db = getDb();
    const [exp] = await db
      .select({ id: expenses.id, groupId: expenses.groupId })
      .from(expenses)
      .where(and(eq(expenses.id, expenseId), isNull(expenses.deletedAt)))
      .limit(1);

    if (!exp) throw new HttpError(404, "ไม่พบรายการนี้", "This expense doesn't exist");
    await requireGroupMember(user.id, exp.groupId);

    const rows = await db
      .select({
        id: expenseComments.id,
        expenseId: expenseComments.expenseId,
        userId: expenseComments.userId,
        userName: users.name,
        body: expenseComments.body,
        createdAt: expenseComments.createdAt,
      })
      .from(expenseComments)
      .innerJoin(users, eq(users.id, expenseComments.userId))
      .where(eq(expenseComments.expenseId, expenseId))
      .orderBy(asc(expenseComments.createdAt));

    return jsonNoStore({
      comments: rows.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ expenseId: string }> }
) {
  try {
    verifySameOrigin(request);
    const user = await requireUser();
    enforceRateLimit(`comments:post:${user.id}`, 60, 60_000);

    const { expenseId: rawId } = await context.params;
    const expenseId = idSchema.parse(rawId);

    const db = getDb();
    const [exp] = await db
      .select({
        id: expenses.id,
        groupId: expenses.groupId,
        description: expenses.description,
      })
      .from(expenses)
      .where(and(eq(expenses.id, expenseId), isNull(expenses.deletedAt)))
      .limit(1);

    if (!exp) throw new HttpError(404, "ไม่พบรายการนี้", "This expense doesn't exist");
    await requireGroupMember(user.id, exp.groupId);

    const body = await request.json();
    const parsed = createCommentSchema.parse(body);

    const [created] = await db
      .insert(expenseComments)
      .values({
        expenseId,
        userId: user.id,
        body: parsed.body,
      })
      .returning();

    void logActivity({
      groupId: exp.groupId,
      actorId: user.id,
      action: "comment_added",
      entityType: "expense",
      entityId: expenseId,
      summary: {
        th: `คอมเมนต์ใน "${exp.description}"`,
        en: `commented on "${exp.description}"`,
      },
    });

    return jsonNoStore(
      {
        id: created.id,
        expenseId: created.expenseId,
        userId: created.userId,
        userName: user.name,
        body: created.body,
        createdAt: created.createdAt.toISOString(),
      },
      201
    );
  } catch (err) {
    return handleApiError(err);
  }
}
