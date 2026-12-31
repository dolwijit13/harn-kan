import { z } from "zod";
import { monthSchema } from "@/lib/validators";
import { getGroupAnalyticsForUser } from "@/lib/workspace-queries";
import {
  enforceRateLimit,
  handleApiError,
  jsonNoStore,
  requireUser,
} from "@/lib/security";
import { getCurrentMonthString } from "@/lib/utils";

const groupIdQuerySchema = z.string().uuid("Valid groupId is required");

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    enforceRateLimit(`analytics:get:${user.id}`, 120, 60_000);

    const { searchParams } = new URL(request.url);
    const groupId = groupIdQuerySchema.parse(searchParams.get("groupId"));
    const month = monthSchema.parse(searchParams.get("month") ?? getCurrentMonthString());
    const monthsRaw = searchParams.get("months");
    const trendMonths: 6 | 12 = monthsRaw === "12" ? 12 : 6;

    const payload = await getGroupAnalyticsForUser({
      userId: user.id,
      groupId,
      month,
      trendMonths,
    });

    return jsonNoStore(payload);
  } catch (err) {
    return handleApiError(err);
  }
}
