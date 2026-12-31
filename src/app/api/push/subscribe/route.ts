import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { pushSubscriptions } from "@/db/schema";
import { getLanguage } from "@/lib/language";
import { isPushConfigured } from "@/lib/push";
import { pushSubscriptionSchema, pushUnsubscribeSchema } from "@/lib/validators";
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
    enforceRateLimit(`push:sub:${user.id}`, 20, 60_000);

    if (!isPushConfigured()) {
      throw new HttpError(
        503,
        "เซิร์ฟเวอร์ยังไม่ได้เปิดแจ้งเตือน",
        "The server has no notifications set up"
      );
    }

    const body = await request.json();
    const parsed = pushSubscriptionSchema.parse(body);

    const language = await getLanguage();

    const db = getDb();
    await db
      .insert(pushSubscriptions)
      .values({
        userId: user.id,
        endpoint: parsed.endpoint,
        p256dh: parsed.keys.p256dh,
        auth: parsed.keys.auth,
        language,
      })
      .onConflictDoUpdate({
        target: pushSubscriptions.endpoint,
        set: {
          userId: user.id,
          p256dh: parsed.keys.p256dh,
          auth: parsed.keys.auth,
          language,
        },
      });

    return jsonNoStore({ subscribed: true }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    verifySameOrigin(request);
    const user = await requireUser();
    enforceRateLimit(`push:unsub:${user.id}`, 20, 60_000);

    const body = await request.json();
    const parsed = pushUnsubscribeSchema.parse(body);

    const db = getDb();
    await db
      .delete(pushSubscriptions)
      .where(
        and(
          eq(pushSubscriptions.userId, user.id),
          eq(pushSubscriptions.endpoint, parsed.endpoint)
        )
      );

    return jsonNoStore({ unsubscribed: true });
  } catch (err) {
    return handleApiError(err);
  }
}
