import { isPushConfigured } from "@/lib/push";
import { enforceRateLimit, handleApiError, jsonNoStore, requireUser } from "@/lib/security";

export async function GET() {
  try {
    const user = await requireUser();
    enforceRateLimit(`push:key:${user.id}`, 60, 60_000);

    return jsonNoStore({
      configured: isPushConfigured(),
      publicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
