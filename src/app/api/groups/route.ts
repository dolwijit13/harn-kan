import { getDb } from "@/db";
import { groupMembers, groups } from "@/db/schema";
import { generateInviteCode } from "@/lib/bootstrap";
import { createGroupSchema } from "@/lib/validators";
import { getUserGroupsSummary } from "@/lib/workspace-queries";
import {
  enforceRateLimit,
  handleApiError,
  jsonNoStore,
  requireUser,
  verifySameOrigin,
} from "@/lib/security";

export async function GET() {
  try {
    const user = await requireUser();
    enforceRateLimit(`groups:get:${user.id}`, 120, 60_000);

    const result = await getUserGroupsSummary(user.id, user.defaultCurrency);
    return jsonNoStore({ groups: result });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    verifySameOrigin(request);
    const user = await requireUser();
    enforceRateLimit(`groups:post:${user.id}`, 20, 60_000);

    const body = await request.json();
    const parsed = createGroupSchema.parse(body);

    const db = getDb();
    const [created] = await db
      .insert(groups)
      .values({
        name: parsed.name,
        type: parsed.type,
        defaultCurrency: parsed.defaultCurrency,
        inviteCode: generateInviteCode(),
        createdBy: user.id,
      })
      .returning();

    await db.insert(groupMembers).values({
      groupId: created.id,
      userId: user.id,
      role: "owner",
    });

    return jsonNoStore(
      {
        id: created.id,
        name: created.name,
        type: created.type,
        defaultCurrency: created.defaultCurrency,
        inviteCode: created.inviteCode,
        role: "owner",
        memberCount: 1,
        myNetBalanceCents: 0,
        myNetBalanceAmount: "0.00",
      },
      201
    );
  } catch (err) {
    return handleApiError(err);
  }
}
