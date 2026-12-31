import crypto from "crypto";
import { processDueRecurringExpenses } from "@/lib/recurring";
import { handleApiError, HttpError, jsonNoStore } from "@/lib/security";

function verifyCronSecret(request: Request): void {
  const configured = process.env.CRON_SECRET;
  if (!configured) {
    throw new HttpError(503, "ยังไม่ได้ตั้งค่า CRON_SECRET", "CRON_SECRET is not configured");
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${configured}`;
  const a = Buffer.from(authHeader);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new HttpError(401, "ไม่มีสิทธิ์เรียก cron", "Unauthorized cron invocation");
  }
}

export async function GET(request: Request) {
  try {
    verifyCronSecret(request);
    const result = await processDueRecurringExpenses();
    return jsonNoStore({ ok: true, ...result });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  return GET(request);
}
