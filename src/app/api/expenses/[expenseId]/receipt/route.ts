import { NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { expenseReceipts, expenses } from "@/db/schema";
import { logActivity } from "@/lib/activity";
import { validateReceiptUpload } from "@/lib/upload-security";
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
    enforceRateLimit(`receipt:get:${user.id}`, 60, 60_000);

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

    const [receipt] = await db
      .select({
        mimeType: expenseReceipts.mimeType,
        storageKey: expenseReceipts.storageKey,
        dataBase64: expenseReceipts.dataBase64,
      })
      .from(expenseReceipts)
      .where(eq(expenseReceipts.expenseId, expenseId))
      .limit(1);

    if (!receipt) throw new HttpError(404, "รายการนี้ไม่มีสลิป", "This expense has no receipt");

    const bytes = Buffer.from(receipt.dataBase64, "base64");
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": receipt.mimeType,
        "Content-Disposition": `attachment; filename="${receipt.storageKey}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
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
    enforceRateLimit(`receipt:post:${user.id}`, 20, 60_000);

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

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw new HttpError(400, "กรุณาเลือกรูปสลิป", "Pick a photo of the receipt");
    }

    const arrayBuf = await file.arrayBuffer();
    const validated = validateReceiptUpload({
      buffer: Buffer.from(arrayBuf),
      originalName: file.name,
    });

    await db.delete(expenseReceipts).where(eq(expenseReceipts.expenseId, expenseId));
    await db.insert(expenseReceipts).values({
      expenseId,
      mimeType: validated.mimeType,
      fileSize: validated.fileSize,
      originalName: validated.sanitizedOriginalName,
      storageKey: validated.storageKey,
      dataBase64: validated.dataBase64,
      uploadedBy: user.id,
    });

    await db
      .update(expenses)
      .set({ hasReceipt: true, updatedAt: new Date() })
      .where(eq(expenses.id, expenseId));

    void logActivity({
      groupId: exp.groupId,
      actorId: user.id,
      action: "receipt_uploaded",
      entityType: "expense",
      entityId: expenseId,
      summary: {
        th: `แนบสลิปใน "${exp.description}"`,
        en: `added a receipt to "${exp.description}"`,
      },
    });

    return jsonNoStore(
      {
        expenseId,
        hasReceipt: true,
        mimeType: validated.mimeType,
        fileSize: validated.fileSize,
      },
      201
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ expenseId: string }> }
) {
  try {
    verifySameOrigin(request);
    const user = await requireUser();
    enforceRateLimit(`receipt:delete:${user.id}`, 30, 60_000);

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

    await db.delete(expenseReceipts).where(eq(expenseReceipts.expenseId, expenseId));
    await db
      .update(expenses)
      .set({ hasReceipt: false, updatedAt: new Date() })
      .where(eq(expenses.id, expenseId));

    return jsonNoStore({ expenseId, hasReceipt: false });
  } catch (err) {
    return handleApiError(err);
  }
}
