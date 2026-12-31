import { getExchangeRate } from "@/lib/fx";
import { currencyCodeSchema, isoDateSchema } from "@/lib/validators";
import {
  enforceRateLimit,
  handleApiError,
  HttpError,
  jsonNoStore,
  requireUser,
} from "@/lib/security";
import { getTodayDateString } from "@/lib/utils";

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    enforceRateLimit(`fx:get:${user.id}`, 60, 60_000);

    const { searchParams } = new URL(request.url);
    const fromRaw = searchParams.get("from");
    const toRaw = searchParams.get("to");
    const dateRaw = searchParams.get("date") ?? getTodayDateString();

    if (!fromRaw || !toRaw) {
      throw new HttpError(
        400,
        "ต้องระบุ from และ to",
        "Query parameters 'from' and 'to' are required"
      );
    }

    const from = currencyCodeSchema.parse(fromRaw);
    const to = currencyCodeSchema.parse(toRaw);
    const date = isoDateSchema.parse(dateRaw);

    const rate = await getExchangeRate(from, to, date);
    return jsonNoStore(rate);
  } catch (err) {
    return handleApiError(err);
  }
}
