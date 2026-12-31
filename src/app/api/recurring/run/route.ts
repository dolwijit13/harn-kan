import { z } from "zod";
import { processDueRecurringExpenses } from "@/lib/recurring";
import {
  enforceRateLimit,
  handleApiError,
  jsonNoStore,
  requireGroupMember,
  requireUser,
  verifySameOrigin,
} from "@/lib/security";

const bodySchema = z.object({
  groupId: z.string().uuid(),
});

export async function POST(request: Request) {
  try {
    verifySameOrigin(request);
    const user = await requireUser();
    enforceRateLimit(`recurring:run:${user.id}`, 10, 60_000);

    const body = await request.json();
    const parsed = bodySchema.parse(body);
    await requireGroupMember(user.id, parsed.groupId);

    const result = await processDueRecurringExpenses({
      groupId: parsed.groupId,
      actorId: user.id,
    });

    return jsonNoStore(result);
  } catch (err) {
    return handleApiError(err);
  }
}
