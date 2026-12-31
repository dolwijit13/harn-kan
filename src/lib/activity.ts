import { getDb } from "@/db";
import { activityLogs } from "@/db/schema";
import type { LocalizedText } from "./i18n";

export type ActivityAction =
  | "expense_created"
  | "expense_updated"
  | "expense_deleted"
  | "settlement_created"
  | "settlement_deleted"
  | "comment_added"
  | "receipt_uploaded"
  | "recurring_created"
  | "recurring_ran"
  | "member_joined"
  | "group_updated"
  | "member_left";

export async function logActivity(params: {
  groupId: string;
  actorId: string;
  action: ActivityAction;
  entityType: "expense" | "settlement" | "group" | "recurring";
  entityId: string;
  /** What the actor did, without their name. */
  summary: LocalizedText;
}): Promise<void> {
  try {
    const db = getDb();
    await db.insert(activityLogs).values({
      groupId: params.groupId,
      actorId: params.actorId,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      summary: params.summary.th,
      metadata: params.summary,
    });
  } catch (err) {
    // Audit logging must not fail the primary user action.
    console.error("[activity] Failed to log activity:", err instanceof Error ? err.message : "unknown");
  }
}
