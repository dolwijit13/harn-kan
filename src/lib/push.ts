import * as webpush from "web-push";
import { and, eq, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { groupMembers, pushSubscriptions, users } from "@/db/schema";
import type { LocalizedText } from "./i18n";

const SOMEONE: LocalizedText = { th: "มีคน", en: "Someone" };

export function isPushConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY
  );
}

let vapidInitialized = false;

function ensureVapid(): boolean {
  if (!isPushConfigured()) return false;
  if (!vapidInitialized) {
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT ?? "mailto:noreply@harn-kan.local",
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
      process.env.VAPID_PRIVATE_KEY!
    );
    vapidInitialized = true;
  }
  return true;
}

/**
 * Sends a push to every group member except the actor, in the language of each device.
 * Its body is the actor's name and action.
 */
export async function notifyGroupMembers(params: {
  groupId: string;
  actorId: string;
  title: LocalizedText;
  action: LocalizedText;
  url?: string;
}): Promise<void> {
  if (!ensureVapid()) return;

  try {
    const db = getDb();
    const [actor] = await db
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, params.actorId));
    const subs = await db
      .select({
        id: pushSubscriptions.id,
        endpoint: pushSubscriptions.endpoint,
        p256dh: pushSubscriptions.p256dh,
        auth: pushSubscriptions.auth,
        language: pushSubscriptions.language,
      })
      .from(groupMembers)
      .innerJoin(pushSubscriptions, eq(pushSubscriptions.userId, groupMembers.userId))
      .where(
        and(
          eq(groupMembers.groupId, params.groupId),
          ne(groupMembers.userId, params.actorId)
        )
      );

    if (subs.length === 0) return;

    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            JSON.stringify({
              title: params.title[sub.language],
              body: `${actor?.name ?? SOMEONE[sub.language]} ${params.action[sub.language]}`,
              url: params.url ?? "/",
            })
          );
        } catch (err) {
          const statusCode =
            typeof err === "object" && err !== null && "statusCode" in err
              ? Number((err as { statusCode: unknown }).statusCode)
              : 0;
          if (statusCode === 404 || statusCode === 410) {
            await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, sub.id));
          }
        }
      })
    );
  } catch (err) {
    console.error("[push] Notification dispatch failed:", err instanceof Error ? err.message : "unknown");
  }
}
