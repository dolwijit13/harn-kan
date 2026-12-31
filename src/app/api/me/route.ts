import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { updateProfileSchema } from "@/lib/validators";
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
    enforceRateLimit(`me:get:${user.id}`, 120, 60_000);

    const db = getDb();
    const [row] = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        image: users.image,
        defaultCurrency: users.defaultCurrency,
      })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);

    return jsonNoStore(
      row ?? {
        id: user.id,
        name: user.name,
        email: user.email,
        image: user.image,
        defaultCurrency: user.defaultCurrency,
      }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    verifySameOrigin(request);
    const user = await requireUser();
    enforceRateLimit(`me:patch:${user.id}`, 30, 60_000);

    const body = await request.json();
    const parsed = updateProfileSchema.parse(body);

    const updates: Partial<{ name: string; defaultCurrency: string }> = {};
    if (parsed.name !== undefined) updates.name = parsed.name;
    if (parsed.defaultCurrency !== undefined) updates.defaultCurrency = parsed.defaultCurrency;

    if (Object.keys(updates).length === 0) {
      return jsonNoStore({
        id: user.id,
        name: user.name,
        email: user.email,
        image: user.image,
        defaultCurrency: user.defaultCurrency,
      });
    }

    const db = getDb();
    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, user.id))
      .returning({
        id: users.id,
        name: users.name,
        email: users.email,
        image: users.image,
        defaultCurrency: users.defaultCurrency,
      });

    return jsonNoStore(updated);
  } catch (err) {
    return handleApiError(err);
  }
}
